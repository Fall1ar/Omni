// plugin_manager.rs — Реестр плагинов: discover → spawn → track → communicate
//
// PluginManager хранит состояние всех плагинов и управляет их жизненным циклом.
// Каждый плагин — это дочерний Python-процесс, общение через stdin/stdout (JSON-lines).

use crate::ipc::{IpcIncoming, IpcRequest, ParsedMessage};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::{mpsc, watch, Mutex};
use tokio::time::{Duration, Instant};

// ── Manifest — контракт плагина ───────────────────────────────────────────────

/// Содержимое manifest.json плагина.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginManifest {
    /// Идентификатор плагина (должен совпадать с именем папки в plugins/).
    pub name: String,
    /// Человекочитаемое имя для вкладок/UI (опционально).
    #[serde(default)]
    pub display_name: String,
    pub version: String,
    #[serde(default)]
    pub description: String,
    /// Тип плагина: `service`, `app`, `tool` или `daemon`.
    #[serde(rename = "type", default = "default_plugin_type")]
    pub plugin_type: String,
    pub entrypoint: String,
    #[serde(default)]
    pub python: String,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub auto_start: bool,
    #[serde(default = "default_idle_timeout")]
    pub idle_timeout_sec: u64,
    /// Опциональная схема UI для динамической формы на фронтенде.
    #[serde(default)]
    pub ui_schema: Option<serde_json::Value>,
}

fn default_idle_timeout() -> u64 {
    300
}

fn default_plugin_type() -> String {
    "service".to_string()
}

fn collection_relative_path(name: &str) -> Result<PathBuf, String> {
    if name.trim().is_empty() || name.starts_with(['/', '\\']) || name.contains(':') {
        return Err("Invalid collection path".to_string());
    }
    let mut relative = PathBuf::new();
    for segment in name.split(['/', '\\']) {
        if segment.is_empty()
            || segment == "."
            || segment == ".."
            || segment.chars().any(char::is_control)
        {
            return Err("Invalid collection path".to_string());
        }
        relative.push(segment);
    }
    Ok(relative)
}

fn validate_plugin_name(name: &str) -> Result<(), String> {
    if name.is_empty()
        || name.starts_with('.')
        || !name.chars().all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.')
        })
    {
        return Err(
            "Invalid plugin name: use letters, numbers, '.', '-' or '_' and do not start with '.'"
                .to_string(),
        );
    }
    Ok(())
}

fn plugin_entrypoint_relative_path(entrypoint: &str) -> Result<PathBuf, String> {
    let segments = entrypoint.split(['/', '\\']).collect::<Vec<_>>();
    if entrypoint.is_empty()
        || entrypoint.contains(':')
        || segments.iter().any(|segment| {
            segment.is_empty()
                || *segment == "."
                || *segment == ".."
                || segment.chars().any(char::is_control)
        })
    {
        return Err(
            "Invalid plugin entrypoint: path must stay inside the plugin folder".to_string(),
        );
    }

    let relative = segments.iter().collect::<PathBuf>();
    if !relative
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("py"))
    {
        return Err("Invalid plugin entrypoint: expected a Python file ending in .py".to_string());
    }
    Ok(relative)
}

fn resolve_plugin_entrypoint(plugin_dir: &Path, entrypoint: &str) -> Result<PathBuf, String> {
    let relative = plugin_entrypoint_relative_path(entrypoint)?;
    let canonical_plugin_dir = plugin_dir
        .canonicalize()
        .map_err(|error| error.to_string())?;
    let candidate = canonical_plugin_dir.join(relative);
    let canonical_entrypoint = candidate
        .canonicalize()
        .map_err(|_| format!("Entrypoint not found: {}", candidate.display()))?;

    if !canonical_entrypoint.starts_with(&canonical_plugin_dir) {
        return Err(
            "Invalid plugin entrypoint: resolved file is outside the plugin folder".to_string(),
        );
    }
    if !canonical_entrypoint.is_file() {
        return Err(format!(
            "Entrypoint is not a file: {}",
            canonical_entrypoint.display()
        ));
    }

    Ok(canonical_entrypoint)
}

fn read_plugin_manifest(
    source: &Path,
    require_folder_name: bool,
) -> Result<(PathBuf, PluginManifest), String> {
    let source = source.canonicalize().map_err(|e| e.to_string())?;
    let manifest_path = source.join("manifest.json");
    if !source.is_dir() || !manifest_path.is_file() {
        return Err("Source must be a plugin folder with manifest.json".to_string());
    }
    let content = std::fs::read_to_string(&manifest_path).map_err(|e| e.to_string())?;
    let manifest: PluginManifest = serde_json::from_str(&content).map_err(|e| e.to_string())?;
    validate_plugin_name(&manifest.name)?;
    resolve_plugin_entrypoint(&source, &manifest.entrypoint)?;
    if require_folder_name
        && source.file_name().and_then(|name| name.to_str()) != Some(manifest.name.as_str())
    {
        return Err(format!(
            "Invalid plugin manifest: name '{}' must match folder name",
            manifest.name
        ));
    }
    Ok((source, manifest))
}

fn copy_dir(source: &PathBuf, destination: &PathBuf) -> Result<(), String> {
    std::fs::create_dir_all(destination).map_err(|e| e.to_string())?;
    for entry in std::fs::read_dir(source).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let from = entry.path();
        let to = destination.join(entry.file_name());
        if from.is_dir() {
            copy_dir(&from, &to)?;
        } else {
            std::fs::copy(&from, &to).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

// ── Состояние плагина ─────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum PluginState {
    Discovered,
    Spawned,
    Ready,
    Dead,
}

/// Информация о плагине для отправки на фронтенд.
#[derive(Debug, Clone, Serialize)]
pub struct PluginInfo {
    pub name: String,
    pub display_name: String,
    pub version: String,
    pub description: String,
    /// Тип плагина: `service`, `app`, `tool` или `daemon`.
    #[serde(rename = "type")]
    pub plugin_type: String,
    pub state: PluginState,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pid: Option<u32>,
    pub permissions: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ui_schema: Option<serde_json::Value>,
}

// ── PluginHandle — управление одним процессом ─────────────────────────────────

/// Держит дочерний процесс и канал записи в stdin.
struct PluginHandle {
    child: Child,
    stdin_tx: mpsc::Sender<String>,
    activity_tx: watch::Sender<Instant>,
    /// Задачи чтения stdout/stderr (для отмены при kill).
    /// Тип — JoinHandle runtime Tauri (не tokio::task::JoinHandle).
    _reader_handle: tauri::async_runtime::JoinHandle<()>,
    _stderr_handle: tauri::async_runtime::JoinHandle<()>,
    _idle_handle: tauri::async_runtime::JoinHandle<()>,
}

// ── PluginManager ─────────────────────────────────────────────────────────────

pub struct PluginManager {
    /// Каталог plugins/
    plugins_dir: PathBuf,
    /// Каталог shared/ (для PYTHONPATH)
    shared_dir: PathBuf,
    /// Манифесты обнаруженных плагинов: имя → манифест
    manifests: HashMap<String, PluginManifest>,
    plugin_paths: HashMap<String, PathBuf>,
    /// Текущее состояние плагинов
    states: HashMap<String, PluginState>,
    /// Активные процессы
    handles: HashMap<String, PluginHandle>,
    /// Канал для событий от плагинов → Tauri (для emit в UI)
    event_tx: mpsc::Sender<PluginEvent>,
}

/// Событие от плагина, которое PluginManager отправляет наружу.
#[derive(Debug, Clone, Serialize)]
pub struct PluginEvent {
    pub plugin: String,
    pub event_type: String, // "ready", "response", "error", "log", "state_changed"
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<serde_json::Value>,
}

impl PluginManager {
    pub fn new(
        plugins_dir: PathBuf,
        shared_dir: PathBuf,
        event_tx: mpsc::Sender<PluginEvent>,
    ) -> Self {
        Self {
            plugins_dir,
            shared_dir,
            manifests: HashMap::new(),
            plugin_paths: HashMap::new(),
            states: HashMap::new(),
            handles: HashMap::new(),
            event_tx,
        }
    }

    // ── discover: сканирует plugins/ и загружает манифесты ────────────────

    pub fn discover(&mut self) -> Result<Vec<PluginInfo>, String> {
        self.manifests.clear();
        self.plugin_paths.clear();
        // Не трогаем states/handles тех, кто уже запущен

        let mut pending = vec![self.plugins_dir.clone()];
        while let Some(directory) = pending.pop() {
            let entries = std::fs::read_dir(&directory).map_err(|e| {
                format!("Cannot read plugins directory {}: {e}", directory.display())
            })?;
            for entry in entries {
                let entry = entry.map_err(|e| e.to_string())?;
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }

                let manifest_path = path.join("manifest.json");
                if manifest_path.is_file() {
                    let (_, manifest) = read_plugin_manifest(&path, true).map_err(|error| {
                        format!("Invalid manifest {}: {error}", manifest_path.display())
                    })?;
                    let name = manifest.name.clone();
                    if self.manifests.contains_key(&name) {
                        return Err(format!("Duplicate plugin name '{name}'"));
                    }
                    self.plugin_paths.insert(name.clone(), path);
                    self.manifests.insert(name.clone(), manifest);
                    if !self.handles.contains_key(&name) {
                        self.states.insert(name, PluginState::Discovered);
                    }
                } else {
                    pending.push(path);
                }
            }
        }

        Ok(self.list())
    }

    // ── list: возвращает информацию обо всех плагинах ─────────────────────

    pub fn list(&self) -> Vec<PluginInfo> {
        self.manifests
            .iter()
            .map(|(name, manifest)| {
                let state = self
                    .states
                    .get(name)
                    .cloned()
                    .unwrap_or(PluginState::Discovered);
                let path = self
                    .plugin_paths
                    .get(name)
                    .unwrap_or(&self.plugins_dir)
                    .display()
                    .to_string();
                let pid = self.handles.get(name).and_then(|handle| handle.child.id());
                let display_name = if manifest.display_name.is_empty() {
                    name.clone()
                } else {
                    manifest.display_name.clone()
                };
                PluginInfo {
                    name: name.clone(),
                    display_name,
                    version: manifest.version.clone(),
                    description: manifest.description.clone(),
                    plugin_type: manifest.plugin_type.clone(),
                    state,
                    path,
                    pid,
                    permissions: manifest.permissions.clone(),
                    ui_schema: manifest.ui_schema.clone(),
                }
            })
            .collect()
    }

    /// Returns a discovered plugin's manifest version, or `None` if its name is unknown.
    pub fn plugin_version(&self, name: &str) -> Option<String> {
        self.manifests
            .get(name)
            .map(|manifest| manifest.version.clone())
    }

    // ── spawn: запускает Python-процесс плагина ──────────────────────────

    pub async fn spawn(&mut self, name: &str) -> Result<(), String> {
        // Проверяем, не запущен ли уже
        if self.handles.contains_key(name) {
            return Err(format!("Plugin '{name}' is already running"));
        }

        let manifest = self
            .manifests
            .get(name)
            .ok_or_else(|| format!("Plugin '{name}' not found"))?
            .clone();

        let plugin_dir = self
            .plugin_paths
            .get(name)
            .cloned()
            .ok_or_else(|| format!("Plugin '{name}' path not found"))?;
        let entrypoint = resolve_plugin_entrypoint(&plugin_dir, &manifest.entrypoint)?;

        // Запускаем Python-процесс (-u + UTF-8 env — критично для IPC на Windows)
        #[cfg(windows)]
        let python_command = "python";
        #[cfg(not(windows))]
        let python_command = "python3";
        let mut command = Command::new(python_command);
        command
            .arg("-u")
            .arg(&entrypoint)
            .current_dir(&plugin_dir)
            .env("PYTHONPATH", &self.shared_dir)
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUTF8", "1")
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped());

        // Предотвращаем создание окна консоли на Windows.
        #[cfg(windows)]
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW

        let mut child = command
            .spawn()
            .map_err(|e| format!("Failed to spawn plugin '{name}': {e}"))?;

        // Забираем stdin для записи
        let child_stdin = child.stdin.take().ok_or("Failed to capture stdin")?;

        // Забираем stdout для чтения
        let child_stdout = child.stdout.take().ok_or("Failed to capture stdout")?;

        // stderr тоже читаем — иначе pipe может забиться, плюс видны ошибки плагина
        let child_stderr = child.stderr.take().ok_or("Failed to capture stderr")?;

        // Канал для передачи строк в stdin writer task
        let (stdin_tx, mut stdin_rx) = mpsc::channel::<String>(64);
        let (activity_tx, mut activity_rx) = watch::channel(Instant::now());

        // Задача записи в stdin
        let mut writer = child_stdin;
        tauri::async_runtime::spawn(async move {
            while let Some(line) = stdin_rx.recv().await {
                if writer.write_all(line.as_bytes()).await.is_err() {
                    break;
                }
                if writer.write_all(b"\n").await.is_err() {
                    break;
                }
                let _ = writer.flush().await;
            }
        });

        // Задача чтения stderr → log-события в UI
        let stderr_tx = self.event_tx.clone();
        let stderr_plugin = name.to_string();
        let stderr_handle = tauri::async_runtime::spawn(async move {
            let reader = BufReader::new(child_stderr);
            let mut lines = reader.lines();
            loop {
                match lines.next_line().await {
                    Ok(Some(line)) => {
                        let line = line.trim().to_string();
                        if line.is_empty() {
                            continue;
                        }
                        let _ = stderr_tx
                            .send(PluginEvent {
                                plugin: stderr_plugin.clone(),
                                event_type: "log".to_string(),
                                data: Some(serde_json::json!({
                                    "level": "error",
                                    "text": format!("[stderr] {line}"),
                                })),
                            })
                            .await;
                    }
                    Ok(None) => break,
                    Err(e) => {
                        let _ = stderr_tx
                            .send(PluginEvent {
                                plugin: stderr_plugin.clone(),
                                event_type: "log".to_string(),
                                data: Some(serde_json::json!({
                                    "level": "warn",
                                    "text": format!("[stderr read error] {e}"),
                                })),
                            })
                            .await;
                        break;
                    }
                }
            }
        });

        // Задача чтения stdout — парсим JSON-lines
        let event_tx = self.event_tx.clone();
        let plugin_name = name.to_string();
        let reader_activity_tx = activity_tx.clone();
        let reader_handle = tauri::async_runtime::spawn(async move {
            let reader = BufReader::new(child_stdout);
            let mut lines = reader.lines();
            loop {
                match lines.next_line().await {
                    Ok(Some(line)) => {
                        let line = line.trim().to_string();
                        if line.is_empty() {
                            continue;
                        }
                        reader_activity_tx.send_replace(Instant::now());

                        match serde_json::from_str::<IpcIncoming>(&line) {
                            Ok(incoming) => {
                                let parsed = incoming.parse();
                                let event = match &parsed {
                                    ParsedMessage::Ready => PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "ready".to_string(),
                                        data: None,
                                    },
                                    ParsedMessage::Response { id, result } => PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "response".to_string(),
                                        data: Some(serde_json::json!({
                                            "id": id,
                                            "result": result,
                                        })),
                                    },
                                    ParsedMessage::Error { id, code, message } => PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "error".to_string(),
                                        data: Some(serde_json::json!({
                                            "id": id,
                                            "code": code,
                                            "message": message,
                                        })),
                                    },
                                    ParsedMessage::Log { level, text } => PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "log".to_string(),
                                        data: Some(serde_json::json!({
                                            "level": level,
                                            "text": text,
                                        })),
                                    },
                                    ParsedMessage::Unknown(t) => PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "unknown".to_string(),
                                        data: Some(serde_json::json!({ "raw_type": t })),
                                    },
                                };
                                let _ = event_tx.send(event).await;
                            }
                            Err(e) => {
                                let _ = event_tx
                                    .send(PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "log".to_string(),
                                        data: Some(serde_json::json!({
                                            "level": "warn",
                                            "text": format!("Unparseable output: {line} (err: {e})"),
                                        })),
                                    })
                                    .await;
                            }
                        }
                    }
                    Ok(None) => break, // EOF
                    Err(e) => {
                        // Раньше `while let Ok(...)` молча рвал reader при UTF-8/IO ошибке
                        let _ = event_tx
                            .send(PluginEvent {
                                plugin: plugin_name.clone(),
                                event_type: "log".to_string(),
                                data: Some(serde_json::json!({
                                    "level": "error",
                                    "text": format!("stdout read error: {e}"),
                                })),
                            })
                            .await;
                        break;
                    }
                }
            }

            // Поток чтения завершился → процесс завершился
            let _ = event_tx
                .send(PluginEvent {
                    plugin: plugin_name.clone(),
                    event_type: "state_changed".to_string(),
                    data: Some(serde_json::json!({ "state": "dead" })),
                })
                .await;
        });

        let idle_timeout = Duration::from_secs(manifest.idle_timeout_sec);
        let idle_event_tx = self.event_tx.clone();
        let idle_plugin_name = name.to_string();
        let idle_handle = tauri::async_runtime::spawn(async move {
            if idle_timeout.is_zero() {
                return;
            }

            loop {
                let deadline = *activity_rx.borrow_and_update() + idle_timeout;
                tokio::select! {
                    _ = tokio::time::sleep_until(deadline) => {
                        if Instant::now().duration_since(*activity_rx.borrow()) >= idle_timeout {
                            let _ = idle_event_tx.send(PluginEvent {
                                plugin: idle_plugin_name,
                                event_type: "idle_timeout".to_string(),
                                data: Some(serde_json::json!({
                                    "idle_timeout_sec": idle_timeout.as_secs(),
                                })),
                            }).await;
                            break;
                        }
                    }
                    changed = activity_rx.changed() => {
                        if changed.is_err() {
                            break;
                        }
                    }
                }
            }
        });

        self.handles.insert(
            name.to_string(),
            PluginHandle {
                child,
                stdin_tx,
                activity_tx,
                _reader_handle: reader_handle,
                _stderr_handle: stderr_handle,
                _idle_handle: idle_handle,
            },
        );
        self.states.insert(name.to_string(), PluginState::Spawned);

        Ok(())
    }

    // ── send: отправляет IPC-запрос в stdin плагина ───────────────────────

    pub async fn send(
        &self,
        name: &str,
        method: &str,
        params: serde_json::Value,
    ) -> Result<String, String> {
        let handle = self
            .handles
            .get(name)
            .ok_or_else(|| format!("Plugin '{name}' is not running"))?;

        let request = IpcRequest::new(method, params);
        let request_id = request.id.clone();
        let json =
            serde_json::to_string(&request).map_err(|e| format!("Serialization error: {e}"))?;

        handle
            .stdin_tx
            .send(json)
            .await
            .map_err(|e| format!("Failed to send to plugin '{name}': {e}"))?;
        handle.activity_tx.send_replace(Instant::now());

        Ok(request_id)
    }

    // ── kill: завершает процесс плагина ───────────────────────────────────

    pub async fn kill(&mut self, name: &str) -> Result<(), String> {
        if let Some(mut handle) = self.handles.remove(name) {
            // Мягкое завершение: закрываем stdin (плагин видит EOF и может остановиться сам),
            // коротко ждём, затем kill.
            if let Some(mut stdin) = handle.child.stdin.take() {
                let _ = stdin.shutdown().await;
            }

            // Даём процессу до 2 секунд на самостоятельный выход.
            let graceful =
                tokio::time::timeout(std::time::Duration::from_secs(2), handle.child.wait()).await;

            if graceful.is_err() {
                // Не завершился сам — убиваем.
                let _ = handle.child.kill().await;
            }

            let _ = handle.child.wait().await;
            handle._reader_handle.abort();
            handle._stderr_handle.abort();
            handle._idle_handle.abort();
            self.states.insert(name.to_string(), PluginState::Dead);
            Ok(())
        } else {
            Err(format!("Plugin '{name}' is not running"))
        }
    }

    pub fn collections(&self) -> Result<Vec<String>, String> {
        let mut names = Vec::new();
        let mut pending = vec![(self.plugins_dir.clone(), String::new())];
        while let Some((directory, parent)) = pending.pop() {
            for entry in std::fs::read_dir(&directory).map_err(|e| e.to_string())? {
                let entry = entry.map_err(|e| e.to_string())?;
                let path = entry.path();
                if !path.is_dir() || path.join("manifest.json").is_file() {
                    continue;
                }
                let segment = entry.file_name().to_string_lossy().to_string();
                let relative = if parent.is_empty() {
                    segment
                } else {
                    format!("{parent}/{segment}")
                };
                names.push(relative.clone());
                pending.push((path, relative));
            }
        }
        names.sort();
        Ok(names)
    }

    pub fn create_collection(&self, name: &str) -> Result<(), String> {
        let relative = collection_relative_path(name)?;
        std::fs::create_dir_all(self.plugins_dir.join(relative)).map_err(|e| e.to_string())
    }

    pub fn preview_plugin_manifest(&self, source: &str) -> Result<PluginManifest, String> {
        let (_, manifest) = read_plugin_manifest(Path::new(source), false)?;
        Ok(manifest)
    }

    pub fn import_plugin(&self, source: String, collection: Option<String>) -> Result<(), String> {
        let (source, manifest) = read_plugin_manifest(Path::new(&source), false)?;
        let base = match collection {
            Some(name) => self.plugins_dir.join(collection_relative_path(&name)?),
            None => self.plugins_dir.clone(),
        };
        std::fs::create_dir_all(&base).map_err(|e| e.to_string())?;
        let destination = base.join(&manifest.name);
        if destination.exists() {
            return Err(format!("Plugin '{}' already exists", manifest.name));
        }
        copy_dir(&source, &destination)
    }

    pub fn export_plugin(&self, name: &str, destination: String) -> Result<(), String> {
        let source = self
            .plugin_paths
            .get(name)
            .ok_or_else(|| format!("Plugin '{name}' not found"))?;
        let destination = PathBuf::from(destination);
        if !destination.is_dir() {
            return Err("Export destination must be an existing folder".to_string());
        }
        let target = destination.join(name);
        if target.exists() {
            return Err("A folder with this plugin name already exists at destination".to_string());
        }
        copy_dir(source, &target)
    }

    /// Обновляет состояние плагина (вызывается при получении "ready" и т.д.)
    pub fn set_state(&mut self, name: &str, state: PluginState) {
        self.states.insert(name.to_string(), state);
    }
}

// Обёртка для Tauri managed state (требует Send + Sync)
pub type SharedPluginManager = Arc<Mutex<PluginManager>>;

#[cfg(test)]
mod tests {
    use super::*;

    fn test_manager(root: &PathBuf) -> PluginManager {
        let (tx, _rx) = mpsc::channel(8);
        PluginManager::new(root.join("plugins"), root.join("shared"), tx)
    }

    fn write_manifest(source: &PathBuf, name: &str, content: &str) {
        std::fs::create_dir_all(source).expect("create plugin source");
        std::fs::write(source.join("manifest.json"), content).expect("write plugin manifest");
        std::fs::write(source.join("main.py"), "pass\n").expect("write plugin entrypoint");
        assert!(source.join("manifest.json").is_file(), "{name} manifest");
    }

    #[test]
    fn manifest_preview_returns_present_and_absent_permissions() {
        let root = std::env::temp_dir().join(format!("omni_preview_{}", uuid::Uuid::new_v4()));
        let with_permissions = root.join("with_permissions");
        let without_permissions = root.join("without_permissions");
        write_manifest(
            &with_permissions,
            "with_permissions",
            r#"{"name":"with_permissions","version":"0.1.0","entrypoint":"main.py","permissions":["net:download","fs:write"]}"#,
        );
        write_manifest(
            &without_permissions,
            "without_permissions",
            r#"{"name":"without_permissions","version":"0.1.0","entrypoint":"main.py"}"#,
        );

        let manager = test_manager(&root);
        let with = manager
            .preview_plugin_manifest(with_permissions.to_str().expect("UTF-8 path"))
            .expect("preview manifest with permissions");
        let without = manager
            .preview_plugin_manifest(without_permissions.to_str().expect("UTF-8 path"))
            .expect("preview manifest without permissions");

        assert_eq!(with.permissions, vec!["net:download", "fs:write"]);
        assert!(without.permissions.is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn invalid_manifest_sources_cannot_be_imported() {
        let root = std::env::temp_dir().join(format!("omni_invalid_{}", uuid::Uuid::new_v4()));
        let missing_manifest = root.join("missing_manifest");
        let invalid_manifest = root.join("invalid_manifest");
        let source_file = root.join("not_a_folder");
        std::fs::create_dir_all(&missing_manifest).expect("create source without manifest");
        write_manifest(&invalid_manifest, "invalid_manifest", "{not-json");
        std::fs::create_dir_all(&root).expect("create test root");
        std::fs::write(&source_file, "not a plugin folder").expect("create source file");
        let manager = test_manager(&root);
        for source in [&missing_manifest, &invalid_manifest, &source_file] {
            assert!(manager
                .import_plugin(source.to_str().expect("UTF-8 path").to_string(), None,)
                .is_err());
        }
        assert!(!root.join("plugins").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn plugin_version_returns_manifest_version_or_null_for_unknown_name() {
        let base_dir = std::env::temp_dir().join(format!("omni_test_{}", uuid::Uuid::new_v4()));
        let plugin_dir = base_dir.join("sample_plugin");
        std::fs::create_dir_all(&plugin_dir).expect("create plugin dir");
        std::fs::write(
            plugin_dir.join("manifest.json"),
            r#"{"name":"sample_plugin","version":"1.2.3","entrypoint":"main.py"}"#,
        )
        .expect("write plugin manifest");
        std::fs::write(plugin_dir.join("main.py"), "pass\n").expect("write plugin entrypoint");

        let (tx, _rx) = mpsc::channel(8);
        let mut manager = PluginManager::new(base_dir.clone(), base_dir.clone(), tx);
        manager.discover().expect("discover plugins");

        assert_eq!(
            manager.plugin_version("sample_plugin"),
            Some("1.2.3".to_string())
        );
        assert_eq!(manager.plugin_version("missing_plugin"), None);
        assert_eq!(
            serde_json::to_value(manager.plugin_version("missing_plugin")).expect("serialize None"),
            serde_json::Value::Null
        );

        let _ = std::fs::remove_dir_all(&base_dir);
    }

    #[test]
    fn plugin_info_exposes_permissions_and_defaults_empty() {
        let base_dir = std::env::temp_dir().join(format!("omni_test_{}", uuid::Uuid::new_v4()));
        let with_perms = base_dir.join("with_perms");
        let without_perms = base_dir.join("without_perms");
        std::fs::create_dir_all(&with_perms).expect("create with_perms dir");
        std::fs::create_dir_all(&without_perms).expect("create without_perms dir");

        std::fs::write(
            with_perms.join("manifest.json"),
            r#"{"name":"with_perms","version":"0.1.0","entrypoint":"main.py","permissions":["net:download","fs:write"]}"#,
        )
        .expect("write manifest with permissions");
        std::fs::write(
            without_perms.join("manifest.json"),
            r#"{"name":"without_perms","version":"0.1.0","entrypoint":"main.py"}"#,
        )
        .expect("write manifest without permissions");
        std::fs::write(with_perms.join("main.py"), "pass\n").expect("write with_perms entrypoint");
        std::fs::write(without_perms.join("main.py"), "pass\n")
            .expect("write without_perms entrypoint");

        let (tx, _rx) = mpsc::channel(8);
        let mut mgr = PluginManager::new(base_dir.clone(), base_dir.clone(), tx);
        let plugins = mgr.discover().expect("discover plugins");

        let info_with = plugins
            .iter()
            .find(|p| p.name == "with_perms")
            .expect("with_perms plugin");
        assert_eq!(info_with.permissions, vec!["net:download", "fs:write"]);
        assert_eq!(
            serde_json::to_value(info_with).expect("serialize")["permissions"],
            serde_json::json!(["net:download", "fs:write"])
        );

        let info_without = plugins
            .iter()
            .find(|p| p.name == "without_perms")
            .expect("without_perms plugin");
        assert!(info_without.permissions.is_empty());
        assert_eq!(
            serde_json::to_value(info_without).expect("serialize")["permissions"],
            serde_json::json!([])
        );

        let _ = std::fs::remove_dir_all(&base_dir);
    }

    #[test]
    fn recursively_discovers_plugins_and_nested_collections() {
        let root = std::env::temp_dir().join(format!("omni_collections_{}", uuid::Uuid::new_v4()));
        let mut manager = test_manager(&root);
        manager
            .create_collection("tools/examples")
            .expect("create nested collection");
        write_manifest(
            &root.join("plugins/root_plugin"),
            "root_plugin",
            r#"{"name":"root_plugin","version":"0.1.0","entrypoint":"main.py"}"#,
        );
        write_manifest(
            &root.join("plugins/tools/examples/nested_plugin"),
            "nested_plugin",
            r#"{"name":"nested_plugin","version":"0.1.0","entrypoint":"main.py"}"#,
        );

        let discovered = manager.discover().expect("recursively discover plugins");
        let names = discovered
            .iter()
            .map(|plugin| plugin.name.as_str())
            .collect::<Vec<_>>();
        assert!(names.contains(&"root_plugin"));
        assert!(names.contains(&"nested_plugin"));
        assert_eq!(
            manager.collections().expect("list nested collections"),
            vec!["tools", "tools/examples"]
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn collection_paths_reject_parent_traversal() {
        assert!(collection_relative_path("").is_err());
        assert!(collection_relative_path("tools/../outside").is_err());
        assert!(collection_relative_path("/outside").is_err());
        assert_eq!(
            collection_relative_path("tools/examples").expect("safe nested path"),
            PathBuf::from("tools").join("examples")
        );
    }

    #[test]
    fn manifest_name_and_entrypoint_reject_unsafe_paths() {
        assert!(validate_plugin_name("../outside").is_err());
        assert!(validate_plugin_name("folder/plugin").is_err());
        assert!(validate_plugin_name("C:outside").is_err());
        assert!(validate_plugin_name("safe_plugin-1.0").is_ok());

        for path in [
            "../outside.py",
            "/tmp/outside.py",
            "C:\\outside.py",
            "src/../../outside.py",
        ] {
            assert!(
                plugin_entrypoint_relative_path(path).is_err(),
                "accepted {path}"
            );
        }
        assert_eq!(
            plugin_entrypoint_relative_path("src/main.py").expect("safe relative entrypoint"),
            PathBuf::from("src").join("main.py")
        );
        assert!(plugin_entrypoint_relative_path("main.sh").is_err());
    }

    #[test]
    fn importing_unsafe_plugin_name_cannot_escape_plugins_directory() {
        let root = std::env::temp_dir().join(format!("omni_import_path_{}", uuid::Uuid::new_v4()));
        let source = root.join("source");
        write_manifest(
            &source,
            "unsafe",
            r#"{"name":"../outside","version":"0.1.0","entrypoint":"main.py"}"#,
        );
        let (tx, _rx) = mpsc::channel(8);
        let manager = PluginManager::new(root.join("plugins"), root.join("shared"), tx);

        assert!(manager
            .import_plugin(source.to_string_lossy().to_string(), None)
            .unwrap_err()
            .contains("Invalid plugin name"));
        assert!(!root.join("outside").exists());
        assert!(!root.join("plugins").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn discovery_rejects_unsafe_or_missing_entrypoints_early() {
        let root =
            std::env::temp_dir().join(format!("omni_discover_path_{}", uuid::Uuid::new_v4()));
        let plugin_dir = root.join("plugins").join("unsafe_plugin");
        write_manifest(
            &plugin_dir,
            "unsafe_plugin",
            r#"{"name":"unsafe_plugin","version":"0.1.0","entrypoint":"../outside.py"}"#,
        );
        let (tx, _rx) = mpsc::channel(8);
        let mut manager = PluginManager::new(root.join("plugins"), root.join("shared"), tx);

        assert!(manager
            .discover()
            .unwrap_err()
            .contains("Invalid plugin entrypoint"));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn entrypoint_symlink_cannot_escape_plugin_folder() {
        let root = std::env::temp_dir().join(format!("omni_symlink_path_{}", uuid::Uuid::new_v4()));
        let plugin_dir = root.join("plugin");
        std::fs::create_dir_all(&plugin_dir).expect("create plugin directory");
        let outside = root.join("outside.py");
        std::fs::write(&outside, "pass\n").expect("write outside entrypoint");
        std::os::unix::fs::symlink(&outside, plugin_dir.join("main.py"))
            .expect("create entrypoint symlink");

        assert!(resolve_plugin_entrypoint(&plugin_dir, "main.py")
            .unwrap_err()
            .contains("outside the plugin folder"));
        let _ = std::fs::remove_dir_all(&root);
    }

    fn python_command() -> &'static str {
        if cfg!(windows) {
            "python"
        } else {
            "python3"
        }
    }

    fn write_runtime_plugin(root: &Path, name: &str, idle_timeout_sec: u64, source: &str) {
        let plugin_dir = root.join("plugins").join(name);
        std::fs::create_dir_all(&plugin_dir).expect("create runtime plugin directory");
        std::fs::write(
            plugin_dir.join("manifest.json"),
            format!(
                r#"{{"name":"{name}","version":"0.1.0","entrypoint":"main.py","idle_timeout_sec":{idle_timeout_sec}}}"#
            ),
        )
        .expect("write runtime plugin manifest");
        std::fs::write(plugin_dir.join("main.py"), source)
            .expect("write runtime plugin entrypoint");
    }

    async fn next_plugin_event(
        events: &mut mpsc::Receiver<PluginEvent>,
        predicate: impl Fn(&PluginEvent) -> bool,
    ) -> PluginEvent {
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                let event = events.recv().await.expect("plugin event channel closed");
                if predicate(&event) {
                    return event;
                }
            }
        })
        .await
        .expect("timed out waiting for plugin event")
    }

    #[tokio::test]
    async fn plugin_process_lifecycle_sends_requests_and_reports_malformed_stdout() {
        if std::process::Command::new(python_command())
            .arg("--version")
            .output()
            .is_err()
        {
            eprintln!("Skipping process lifecycle test: Python is not installed");
            return;
        }

        let root = std::env::temp_dir().join(format!("omni_lifecycle_{}", uuid::Uuid::new_v4()));
        write_runtime_plugin(
            &root,
            "echo_plugin",
            60,
            "import json, sys\nprint('plain stdout warning', flush=True)\nprint(json.dumps({'type': 'ready'}), flush=True)\nfor line in sys.stdin:\n request = json.loads(line)\n print(json.dumps({'type': 'response', 'id': request['id'], 'result': {'method': request['method'], 'params': request['params']}}), flush=True)\n",
        );
        let (event_tx, mut event_rx) = mpsc::channel(32);
        let mut manager = PluginManager::new(root.join("plugins"), root.join("shared"), event_tx);
        manager.discover().expect("discover runtime plugin");

        assert!(manager
            .send("echo_plugin", "echo", serde_json::json!({}))
            .await
            .is_err());
        assert!(manager.kill("echo_plugin").await.is_err());
        manager
            .spawn("echo_plugin")
            .await
            .expect("spawn runtime plugin");

        let malformed = next_plugin_event(&mut event_rx, |event| {
            event.event_type == "log"
                && event
                    .data
                    .as_ref()
                    .and_then(|data| data.get("text"))
                    .is_some_and(|text| {
                        text.as_str()
                            .is_some_and(|text| text.contains("Unparseable output"))
                    })
        })
        .await;
        assert_eq!(malformed.plugin, "echo_plugin");
        let ready = next_plugin_event(&mut event_rx, |event| event.event_type == "ready").await;
        assert_eq!(ready.plugin, "echo_plugin");
        manager.set_state("echo_plugin", PluginState::Ready);
        assert_eq!(manager.list()[0].state, PluginState::Ready);

        let request_id = manager
            .send("echo_plugin", "echo", serde_json::json!({"value": 7}))
            .await
            .expect("send IPC request");
        let response = next_plugin_event(&mut event_rx, |event| {
            event.event_type == "response"
                && event.data.as_ref().and_then(|data| data.get("id"))
                    == Some(&serde_json::Value::String(request_id.clone()))
        })
        .await;
        assert_eq!(response.data.unwrap()["result"]["params"]["value"], 7);

        manager
            .kill("echo_plugin")
            .await
            .expect("kill runtime plugin");
        assert_eq!(manager.list()[0].state, PluginState::Dead);
        assert!(manager
            .send("echo_plugin", "echo", serde_json::json!({}))
            .await
            .is_err());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn idle_timeout_emits_event_and_manager_can_stop_plugin() {
        if std::process::Command::new(python_command())
            .arg("--version")
            .output()
            .is_err()
        {
            eprintln!("Skipping idle timeout test: Python is not installed");
            return;
        }

        let root = std::env::temp_dir().join(format!("omni_idle_{}", uuid::Uuid::new_v4()));
        write_runtime_plugin(
            &root,
            "idle_plugin",
            1,
            "import json, sys\nprint(json.dumps({'type': 'ready'}), flush=True)\nfor line in sys.stdin:\n pass\n",
        );
        let (event_tx, mut event_rx) = mpsc::channel(16);
        let mut manager = PluginManager::new(root.join("plugins"), root.join("shared"), event_tx);
        manager.discover().expect("discover idle plugin");
        manager
            .spawn("idle_plugin")
            .await
            .expect("spawn idle plugin");
        let _ = next_plugin_event(&mut event_rx, |event| event.event_type == "ready").await;

        let idle_event =
            next_plugin_event(&mut event_rx, |event| event.event_type == "idle_timeout").await;
        assert_eq!(idle_event.plugin, "idle_plugin");
        manager.kill("idle_plugin").await.expect("stop idle plugin");
        assert_eq!(manager.list()[0].state, PluginState::Dead);
        let _ = std::fs::remove_dir_all(&root);
    }
}
