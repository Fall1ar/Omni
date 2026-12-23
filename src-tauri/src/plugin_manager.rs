// plugin_manager.rs — Реестр плагинов: discover → spawn → track → communicate
//
// PluginManager хранит состояние всех плагинов и управляет их жизненным циклом.
// Каждый плагин — это дочерний Python-процесс, общение через stdin/stdout (JSON-lines).

use crate::ipc::{IpcIncoming, IpcRequest, ParsedMessage};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use tokio::sync::{mpsc, oneshot, watch, Mutex, Notify};

const READER_IDLE_DRAIN_TIMEOUT: Duration = Duration::from_secs(2);
const PENDING_EVENT_DRAIN_TIMEOUT: Duration = Duration::from_secs(30);
const RELAY_EVENT_ATTEMPT_TIMEOUT: Duration = Duration::from_secs(1);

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
    /// "worker" (консоль/форма) или "ui" (своя вкладка в Omni).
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
    "worker".to_string()
}

pub(crate) fn is_safe_path_component(name: &str) -> bool {
    let normalized = name.to_ascii_uppercase();
    !name.is_empty()
        && name
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '_' | '-'))
        && !matches!(normalized.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        && !(["COM", "LPT"].iter().any(|prefix| {
            normalized.strip_prefix(prefix).is_some_and(|suffix| {
                matches!(suffix, "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9")
            })
        }))
}

fn resolve_entrypoint(plugin_dir: &Path, configured_path: &str) -> Result<PathBuf, String> {
    let relative_path = Path::new(configured_path);
    if configured_path.is_empty()
        || configured_path.contains(['\\', ':'])
        || relative_path.is_absolute()
        || relative_path
            .components()
            .any(|component| matches!(component, Component::ParentDir | Component::RootDir))
        || !relative_path
            .components()
            .any(|component| matches!(component, Component::Normal(_)))
    {
        return Err("Entrypoint must be a relative path inside the plugin folder".to_string());
    }

    let root = plugin_dir
        .canonicalize()
        .map_err(|error| format!("Cannot resolve plugin folder: {error}"))?;
    let entrypoint = root
        .join(relative_path)
        .canonicalize()
        .map_err(|error| format!("Cannot resolve plugin entrypoint: {error}"))?;
    if !entrypoint.starts_with(&root) {
        return Err("Entrypoint must stay inside the plugin folder".to_string());
    }
    if !entrypoint.is_file() {
        return Err("Entrypoint must be a file".to_string());
    }

    Ok(entrypoint)
}

fn canonical_install_root(plugins_dir: &Path) -> Result<PathBuf, String> {
    plugins_dir
        .canonicalize()
        .map_err(|error| format!("Cannot resolve plugin install directory: {error}"))
}

fn resolve_inside(root: &Path, path: &Path, description: &str) -> Result<PathBuf, String> {
    let resolved = path
        .canonicalize()
        .map_err(|error| format!("Cannot resolve {description}: {error}"))?;
    if !resolved.starts_with(root) {
        return Err(format!(
            "{description} must stay inside plugin install directory"
        ));
    }
    Ok(resolved)
}

fn is_regular_manifest(path: &Path) -> Result<bool, String> {
    match std::fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_symlink() => Err(format!(
            "Plugin manifest cannot be a symlink: {}",
            path.display()
        )),
        Ok(metadata) => Ok(metadata.file_type().is_file()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(format!("Cannot inspect {}: {error}", path.display())),
    }
}

fn resolve_collection_dir(plugins_dir: &Path, collection: &str) -> Result<PathBuf, String> {
    if !is_safe_path_component(collection) {
        return Err("Invalid collection name".to_string());
    }

    let install_root = canonical_install_root(plugins_dir)?;
    let collection_path = plugins_dir.join(collection);
    if let Ok(metadata) = std::fs::symlink_metadata(&collection_path) {
        if metadata.file_type().is_symlink() {
            let resolved = collection_path
                .canonicalize()
                .map_err(|error| format!("Cannot resolve collection directory: {error}"))?;
            if !resolved.starts_with(&install_root) {
                return Err(
                    "Collection directory must stay inside plugin install directory".to_string(),
                );
            }
        }
    }
    std::fs::create_dir_all(&collection_path).map_err(|error| error.to_string())?;
    let resolved = collection_path
        .canonicalize()
        .map_err(|error| format!("Cannot resolve collection directory: {error}"))?;
    if !resolved.starts_with(&install_root) {
        return Err("Collection directory must stay inside plugin install directory".to_string());
    }
    Ok(resolved)
}

pub(crate) fn copy_dir(source: &Path, destination: &Path) -> Result<(), String> {
    validate_copy_tree(source)?;
    std::fs::create_dir(destination)
        .map_err(|error| format!("Cannot create {}: {error}", destination.display()))?;
    copy_directory_contents(source, destination)
}

pub(crate) fn copy_directory_contents(source: &Path, destination: &Path) -> Result<(), String> {
    for entry in std::fs::read_dir(source).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let from = entry.path();
        let to = destination.join(entry.file_name());
        let file_type = std::fs::symlink_metadata(&from)
            .map_err(|error| error.to_string())?
            .file_type();
        if file_type.is_symlink() {
            return Err(format!("Cannot import symlink: {}", from.display()));
        }
        if file_type.is_dir() {
            std::fs::create_dir(&to)
                .map_err(|error| format!("Cannot create {}: {error}", to.display()))?;
            copy_directory_contents(&from, &to)?;
        } else if file_type.is_file() {
            let mut source_file = std::fs::File::open(&from).map_err(|e| e.to_string())?;
            let mut destination_file = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&to)
                .map_err(|error| format!("Cannot create {}: {error}", to.display()))?;
            std::io::copy(&mut source_file, &mut destination_file).map_err(|e| e.to_string())?;
        } else {
            return Err(format!("Cannot import special file: {}", from.display()));
        }
    }
    Ok(())
}

pub(crate) fn copy_dir_transactionally(
    source: &Path,
    destination: &Path,
    staging_parent: &Path,
) -> Result<bool, String> {
    copy_dir_transactionally_with(source, destination, staging_parent, copy_directory_contents)
}

#[cfg(test)]
pub(crate) fn copy_dir_transactionally_with_for_test(
    source: &Path,
    destination: &Path,
    staging_parent: &Path,
    copy_contents: impl FnOnce(&Path, &Path) -> Result<(), String>,
) -> Result<bool, String> {
    copy_dir_transactionally_with(source, destination, staging_parent, copy_contents)
}

fn copy_dir_transactionally_with(
    source: &Path,
    destination: &Path,
    staging_parent: &Path,
    copy_contents: impl FnOnce(&Path, &Path) -> Result<(), String>,
) -> Result<bool, String> {
    validate_copy_tree(source)?;
    if path_exists(destination)? {
        return Ok(false);
    }

    let staging = create_staging_directory(staging_parent)?;
    if let Err(copy_error) = copy_contents(source, &staging) {
        return Err(cleanup_and_report(&staging, copy_error));
    }

    match path_exists(destination) {
        Ok(true) => {
            cleanup_staging(&staging)?;
            return Ok(false);
        }
        Ok(false) => {}
        Err(error) => return Err(cleanup_and_report(&staging, error)),
    }

    match std::fs::rename(&staging, destination) {
        Ok(()) => Ok(true),
        Err(rename_error) => {
            let publish_error = format!("Cannot publish {}: {rename_error}", destination.display());
            match path_exists(destination) {
                Ok(true) => {
                    cleanup_staging(&staging)?;
                    Ok(false)
                }
                Ok(false) => Err(cleanup_and_report(&staging, publish_error)),
                Err(error) => Err(cleanup_and_report(
                    &staging,
                    format!("{publish_error}; {error}"),
                )),
            }
        }
    }
}

fn path_exists(path: &Path) -> Result<bool, String> {
    match std::fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(format!("Cannot inspect {}: {error}", path.display())),
    }
}

fn create_staging_directory(parent: &Path) -> Result<PathBuf, String> {
    for _ in 0..8 {
        let staging = parent.join(format!(".omni-seed-{}", uuid::Uuid::new_v4()));
        match std::fs::create_dir(&staging) {
            Ok(()) => return Ok(staging),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => {
                return Err(format!(
                    "Cannot create seed staging directory {}: {error}",
                    staging.display()
                ));
            }
        }
    }

    Err(format!(
        "Cannot allocate a unique seed staging directory in {}",
        parent.display()
    ))
}

fn cleanup_staging(staging: &Path) -> Result<(), String> {
    match std::fs::remove_dir_all(staging) {
        Ok(()) => Ok(()),
        Err(error) => Err(format!(
            "Cannot remove seed staging directory {}: {error}",
            staging.display()
        )),
    }
}

fn cleanup_and_report(staging: &Path, original_error: String) -> String {
    match cleanup_staging(staging) {
        Ok(()) => original_error,
        Err(cleanup_error) => format!("{original_error}; {cleanup_error}"),
    }
}

fn validate_copy_tree(source: &Path) -> Result<(), String> {
    for entry in std::fs::read_dir(source).map_err(|error| error.to_string())? {
        let path = entry.map_err(|error| error.to_string())?.path();
        let file_type = std::fs::symlink_metadata(&path)
            .map_err(|error| error.to_string())?
            .file_type();
        if file_type.is_symlink() {
            return Err(format!("Cannot import symlink: {}", path.display()));
        }
        if file_type.is_dir() {
            validate_copy_tree(&path)?;
        } else if !file_type.is_file() {
            return Err(format!("Cannot import special file: {}", path.display()));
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
    /// "worker" | "ui"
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

/// Держит каналы и задачи одного дочернего процесса.
struct PluginHandle {
    stdin_tx: mpsc::Sender<String>,
    stop_tx: mpsc::Sender<oneshot::Sender<Result<(), String>>>,
    _process_handle: tauri::async_runtime::JoinHandle<()>,
    exit_finalized: watch::Sender<bool>,
    exit_started: Arc<AtomicBool>,
    generation: u64,
    pid: Option<u32>,
}

pub struct PendingPluginRequest {
    sender: mpsc::Sender<String>,
    request_id: String,
    plugin: String,
    json: String,
}

impl PendingPluginRequest {
    pub async fn send(self) -> Result<String, String> {
        self.sender
            .send(self.json)
            .await
            .map_err(|error| format!("Failed to send to plugin '{}': {error}", self.plugin))?;
        Ok(self.request_id)
    }
}

pub struct PluginStopTicket {
    process_stopped: oneshot::Receiver<Result<(), String>>,
    state_finalized: watch::Receiver<bool>,
    generation: u64,
}

impl PluginStopTicket {
    pub async fn wait(self) -> Result<u64, String> {
        self.process_stopped
            .await
            .map_err(|error| format!("Plugin stop supervisor ended before replying: {error}"))??;
        let mut state_finalized = self.state_finalized;
        loop {
            if *state_finalized.borrow_and_update() {
                return Ok(self.generation);
            }
            state_finalized
                .changed()
                .await
                .map_err(|error| format!("Plugin exit was not finalized: {error}"))?;
        }
    }
}

/// Coalesces one pending terminal generation per plugin, independent of UI queue pressure.
#[derive(Default)]
pub struct PendingProcessExits {
    pending: StdMutex<HashMap<String, u64>>,
    available: Notify,
}

impl PendingProcessExits {
    fn record(&self, plugin: String, generation: u64) {
        let mut pending = self
            .pending
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        pending.insert(plugin, generation);
        drop(pending);
        self.available.notify_one();
    }

    pub async fn take_pending(&self) -> Vec<(String, u64)> {
        loop {
            let available = self.available.notified();
            let pending = {
                let mut pending = self
                    .pending
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                if pending.is_empty() {
                    None
                } else {
                    Some(std::mem::take(&mut *pending).into_iter().collect())
                }
            };
            if let Some(pending) = pending {
                return pending;
            }
            available.await;
        }
    }
}

#[derive(Default)]
struct ReaderActivity {
    active_events: AtomicUsize,
    became_idle: Notify,
}

impl ReaderActivity {
    fn enter(activity: &Arc<Self>) -> ReaderEventWork {
        activity.active_events.fetch_add(1, Ordering::AcqRel);
        ReaderEventWork(activity.clone())
    }

    fn has_active_events(&self) -> bool {
        self.active_events.load(Ordering::Acquire) > 0
    }

    async fn wait_until_idle(&self) {
        loop {
            let became_idle = self.became_idle.notified();
            if !self.has_active_events() {
                return;
            }
            became_idle.await;
        }
    }
}

struct ReaderEventWork(Arc<ReaderActivity>);

impl Drop for ReaderEventWork {
    fn drop(&mut self) {
        if self.0.active_events.fetch_sub(1, Ordering::AcqRel) == 1 {
            self.0.became_idle.notify_one();
        }
    }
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
    completed_generations: HashMap<String, u64>,
    process_exits: Arc<PendingProcessExits>,
    next_generation: u64,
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
    #[serde(skip)]
    pub(crate) generation: Option<u64>,
}

async fn forward_process_events(
    mut process_event_rx: mpsc::Receiver<PluginEvent>,
    app_event_tx: mpsc::Sender<PluginEvent>,
    registered_rx: oneshot::Receiver<()>,
    terminal_seen: watch::Sender<bool>,
) {
    if registered_rx.await.is_err() {
        return;
    }
    while let Some(event) = process_event_rx.recv().await {
        let is_terminal = event.event_type == "state_changed";
        if is_terminal {
            terminal_seen.send_replace(true);
            continue;
        }
        match app_event_tx.try_send(event) {
            Ok(()) => {}
            Err(mpsc::error::TrySendError::Full(event)) => {
                eprintln!(
                    "Plugin event queue full; dropping '{}' event for '{}'",
                    event.event_type, event.plugin
                );
            }
            Err(mpsc::error::TrySendError::Closed(event)) => {
                eprintln!(
                    "Plugin event queue closed; dropping '{}' event for '{}'",
                    event.event_type, event.plugin
                );
            }
        }
    }
}

async fn drain_reader_tasks(
    mut reader_handle: tauri::async_runtime::JoinHandle<()>,
    mut stderr_handle: tauri::async_runtime::JoinHandle<()>,
    activity: Arc<ReaderActivity>,
) -> bool {
    let drain_result = {
        let join_readers = async {
            let (stdout_result, stderr_result) =
                tokio::join!(&mut reader_handle, &mut stderr_handle);
            stdout_result.is_ok() && stderr_result.is_ok()
        };
        tokio::pin!(join_readers);
        let deadline = tokio::time::Instant::now() + PENDING_EVENT_DRAIN_TIMEOUT;

        loop {
            let now = tokio::time::Instant::now();
            if now >= deadline {
                break None;
            }
            let remaining = deadline - now;
            let wait = if activity.has_active_events() {
                remaining
            } else {
                remaining.min(READER_IDLE_DRAIN_TIMEOUT)
            };
            match tokio::time::timeout(wait, &mut join_readers).await {
                Ok(completed) => break Some(completed),
                Err(_) if activity.has_active_events() => {
                    if tokio::time::timeout(remaining, activity.wait_until_idle())
                        .await
                        .is_err()
                    {
                        break None;
                    }
                }
                Err(_) => break None,
            }
        }
    };

    match drain_result {
        Some(completed) => completed,
        None => {
            reader_handle.abort();
            stderr_handle.abort();
            let _ = reader_handle.await;
            let _ = stderr_handle.await;
            false
        }
    }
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
            completed_generations: HashMap::new(),
            process_exits: Arc::new(PendingProcessExits::default()),
            next_generation: 0,
            event_tx,
        }
    }

    pub fn process_exits(&self) -> Arc<PendingProcessExits> {
        self.process_exits.clone()
    }

    // ── discover: сканирует plugins/ и загружает манифесты ────────────────

    pub fn discover(&mut self) -> Result<Vec<PluginInfo>, String> {
        self.manifests.clear();
        self.plugin_paths.clear();
        // Не трогаем states/handles тех, кто уже запущен

        let install_root = canonical_install_root(&self.plugins_dir)?;
        let entries = std::fs::read_dir(&self.plugins_dir)
            .map_err(|e| format!("Cannot read plugins dir: {e}"))?;

        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let path = resolve_inside(&install_root, &path, "Plugin directory")?;

            let manifest_path = path.join("manifest.json");
            if !is_regular_manifest(&manifest_path)? {
                continue;
            }

            let content = std::fs::read_to_string(&manifest_path)
                .map_err(|e| format!("Cannot read {}: {e}", manifest_path.display()))?;

            let manifest: PluginManifest = serde_json::from_str(&content)
                .map_err(|e| format!("Invalid manifest {}: {e}", manifest_path.display()))?;

            let name = manifest.name.clone();
            if !is_safe_path_component(&name) {
                return Err(format!(
                    "Invalid plugin name in {}",
                    manifest_path.display()
                ));
            }
            if self.manifests.contains_key(&name) {
                return Err(format!("Duplicate plugin name '{name}'"));
            }
            self.plugin_paths.insert(name.clone(), path.clone());
            self.manifests.insert(name.clone(), manifest);

            // Если плагин не в handles (не запущен), ставим Discovered
            if !self.handles.contains_key(&name) {
                self.states.entry(name).or_insert(PluginState::Discovered);
            }
        }

        // One nesting level represents a user collection: plugins/<collection>/<plugin>/.
        for collection in std::fs::read_dir(&self.plugins_dir)
            .into_iter()
            .flatten()
            .flatten()
        {
            let collection_path = collection.path();
            if !collection_path.is_dir() {
                continue;
            }
            let collection_path =
                resolve_inside(&install_root, &collection_path, "Collection directory")?;
            if is_regular_manifest(&collection_path.join("manifest.json"))? {
                continue;
            }
            for entry in std::fs::read_dir(&collection_path)
                .into_iter()
                .flatten()
                .flatten()
            {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let path = resolve_inside(&install_root, &path, "Plugin directory")?;
                let manifest_path = path.join("manifest.json");
                if !is_regular_manifest(&manifest_path)? {
                    continue;
                }
                let content = std::fs::read_to_string(&manifest_path)
                    .map_err(|e| format!("Cannot read {}: {e}", manifest_path.display()))?;
                let manifest: PluginManifest = serde_json::from_str(&content)
                    .map_err(|e| format!("Invalid manifest {}: {e}", manifest_path.display()))?;
                let name = manifest.name.clone();
                if !is_safe_path_component(&name) {
                    return Err(format!(
                        "Invalid plugin name in {}",
                        manifest_path.display()
                    ));
                }
                if self.manifests.contains_key(&name) {
                    return Err(format!("Duplicate plugin name '{name}'"));
                }
                self.plugin_paths.insert(name.clone(), path);
                self.manifests.insert(name.clone(), manifest);
                if !self.handles.contains_key(&name) {
                    self.states.entry(name).or_insert(PluginState::Discovered);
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
                let pid = self.handles.get(name).and_then(|handle| handle.pid);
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
        let entrypoint = resolve_entrypoint(&plugin_dir, &manifest.entrypoint)?;
        self.next_generation = self
            .next_generation
            .checked_add(1)
            .ok_or_else(|| "Plugin process generation counter exhausted".to_string())?;
        let generation = self.next_generation;

        // Запускаем Python-процесс (-u + UTF-8 env — критично для IPC на Windows)
        let mut child = Command::new("python")
            .arg("-u")
            .arg(&entrypoint)
            .current_dir(&plugin_dir)
            .env("PYTHONPATH", &self.shared_dir)
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUTF8", "1")
            .kill_on_drop(true)
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            // Предотвращаем создание окна консоли на Windows
            .creation_flags(0x08000000) // CREATE_NO_WINDOW
            .spawn()
            .map_err(|e| format!("Failed to spawn plugin '{name}': {e}"))?;
        let pid = child.id();

        // Забираем stdin для записи
        let child_stdin = child.stdin.take().ok_or("Failed to capture stdin")?;

        // Забираем stdout для чтения
        let child_stdout = child.stdout.take().ok_or("Failed to capture stdout")?;

        // stderr тоже читаем — иначе pipe может забиться, плюс видны ошибки плагина
        let child_stderr = child.stderr.take().ok_or("Failed to capture stderr")?;

        let (process_event_tx, process_event_rx) = mpsc::channel::<PluginEvent>(64);
        let (registered_tx, registered_rx) = oneshot::channel();
        let (terminal_seen_tx, terminal_seen_rx) = watch::channel(false);
        let app_event_tx = self.event_tx.clone();
        let _event_forwarder = tauri::async_runtime::spawn(forward_process_events(
            process_event_rx,
            app_event_tx,
            registered_rx,
            terminal_seen_tx,
        ));
        let reader_activity = Arc::new(ReaderActivity::default());

        // Канал для передачи строк в stdin writer task
        let (stdin_tx, mut stdin_rx) = mpsc::channel::<String>(64);
        let (writer_stop_tx, mut writer_stop_rx) = oneshot::channel();

        // Задача записи в stdin
        let mut writer = child_stdin;
        tauri::async_runtime::spawn(async move {
            loop {
                let line = tokio::select! {
                    _ = &mut writer_stop_rx => break,
                    line = stdin_rx.recv() => match line {
                        Some(line) => line,
                        None => break,
                    },
                };
                let write_line = async {
                    writer.write_all(line.as_bytes()).await?;
                    writer.write_all(b"\n").await?;
                    writer.flush().await
                };
                tokio::select! {
                    _ = &mut writer_stop_rx => break,
                    result = write_line => if result.is_err() { break },
                }
            }
        });

        // Задача чтения stderr → log-события в UI
        let stderr_tx = process_event_tx.clone();
        let stderr_plugin = name.to_string();
        let stderr_activity = reader_activity.clone();
        let stderr_handle = tauri::async_runtime::spawn(async move {
            let reader = BufReader::new(child_stderr);
            let mut lines = reader.lines();
            loop {
                match lines.next_line().await {
                    Ok(Some(line)) => {
                        let _work = ReaderActivity::enter(&stderr_activity);
                        let line = line.trim().to_string();
                        if line.is_empty() {
                            continue;
                        }
                        if stderr_tx
                            .send(PluginEvent {
                                plugin: stderr_plugin.clone(),
                                event_type: "log".to_string(),
                                data: Some(serde_json::json!({
                                    "level": "error",
                                    "text": format!("[stderr] {line}"),
                                })),
                                generation: Some(generation),
                            })
                            .await
                            .is_err()
                        {
                            break;
                        }
                    }
                    Ok(None) => break,
                    Err(e) => {
                        let _work = ReaderActivity::enter(&stderr_activity);
                        let _ = stderr_tx
                            .send(PluginEvent {
                                plugin: stderr_plugin.clone(),
                                event_type: "log".to_string(),
                                data: Some(serde_json::json!({
                                    "level": "warn",
                                    "text": format!("[stderr read error] {e}"),
                                })),
                                generation: Some(generation),
                            })
                            .await;
                        break;
                    }
                }
            }
        });

        // Задача чтения stdout — парсим JSON-lines
        let event_tx = process_event_tx.clone();
        let stdout_activity = reader_activity.clone();
        let plugin_name = name.to_string();
        let reader_handle = tauri::async_runtime::spawn(async move {
            let reader = BufReader::new(child_stdout);
            let mut lines = reader.lines();
            loop {
                match lines.next_line().await {
                    Ok(Some(line)) => {
                        let _work = ReaderActivity::enter(&stdout_activity);
                        let line = line.trim().to_string();
                        if line.is_empty() {
                            continue;
                        }

                        let parsed = serde_json::from_str::<IpcIncoming>(&line)
                            .map_err(|error| error.to_string())
                            .and_then(IpcIncoming::parse);
                        match parsed {
                            Ok(parsed) => {
                                let event = match &parsed {
                                    ParsedMessage::Ready => PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "ready".to_string(),
                                        data: None,
                                        generation: Some(generation),
                                    },
                                    ParsedMessage::Response { id, result } => PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "response".to_string(),
                                        data: Some(serde_json::json!({
                                            "id": id,
                                            "result": result,
                                        })),
                                        generation: Some(generation),
                                    },
                                    ParsedMessage::Error { id, code, message } => PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "error".to_string(),
                                        data: Some(serde_json::json!({
                                            "id": id,
                                            "code": code,
                                            "message": message,
                                        })),
                                        generation: Some(generation),
                                    },
                                    ParsedMessage::Log { level, text } => PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "log".to_string(),
                                        data: Some(serde_json::json!({
                                            "level": level,
                                            "text": text,
                                        })),
                                        generation: Some(generation),
                                    },
                                    ParsedMessage::Unknown(t) => PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "unknown".to_string(),
                                        data: Some(serde_json::json!({ "raw_type": t })),
                                        generation: Some(generation),
                                    },
                                };
                                if event_tx.send(event).await.is_err() {
                                    break;
                                }
                            }
                            Err(e) => {
                                if event_tx
                                    .send(PluginEvent {
                                        plugin: plugin_name.clone(),
                                        event_type: "log".to_string(),
                                        data: Some(serde_json::json!({
                                            "level": "warn",
                                            "text": format!("Unparseable output: {line} (err: {e})"),
                                        })),
                                        generation: Some(generation),
                                    })
                                    .await
                                    .is_err()
                                {
                                    break;
                                }
                            }
                        }
                    }
                    Ok(None) => break, // EOF
                    Err(e) => {
                        // Раньше `while let Ok(...)` молча рвал reader при UTF-8/IO ошибке
                        let _work = ReaderActivity::enter(&stdout_activity);
                        let _ = event_tx
                            .send(PluginEvent {
                                plugin: plugin_name.clone(),
                                event_type: "log".to_string(),
                                data: Some(serde_json::json!({
                                    "level": "error",
                                    "text": format!("stdout read error: {e}"),
                                })),
                                generation: Some(generation),
                            })
                            .await;
                        break;
                    }
                }
            }
        });

        let (stop_tx, mut stop_rx) = mpsc::channel::<oneshot::Sender<Result<(), String>>>(8);
        let process_name = name.to_string();
        let monitor_event_tx = process_event_tx.clone();
        let monitor_activity = reader_activity.clone();
        let process_exits = self.process_exits.clone();
        let mut monitor_terminal_seen = terminal_seen_rx.clone();
        let (exit_finalized, _) = watch::channel(false);
        let exit_started = Arc::new(AtomicBool::new(false));
        let monitor_exit_started = exit_started.clone();
        let process_handle = tauri::async_runtime::spawn(async move {
            let mut wait_failed = false;
            let mut stop_replies = Vec::new();

            loop {
                tokio::select! {
                    status = child.wait(), if !wait_failed => {
                        match status {
                            Ok(_) => break,
                            Err(error) => {
                                wait_failed = true;
                                let _work = ReaderActivity::enter(&monitor_activity);
                                let _ = monitor_event_tx.send(PluginEvent {
                                    plugin: process_name.clone(),
                                    event_type: "log".to_string(),
                                    data: Some(serde_json::json!({
                                        "level": "error",
                                        "text": format!("Failed waiting for plugin process: {error}"),
                                    })),
                                    generation: Some(generation),
                                }).await;
                                match child.kill().await {
                                    Ok(()) => break,
                                    Err(kill_error) => match child.try_wait() {
                                        Ok(Some(_)) => break,
                                        Ok(None) => {
                                            let _work = ReaderEventWork(monitor_activity.clone());
                                            let _ = monitor_event_tx.send(PluginEvent {
                                                plugin: process_name.clone(),
                                                event_type: "log".to_string(),
                                                data: Some(serde_json::json!({
                                                    "level": "error",
                                                    "text": format!("Failed to stop plugin after wait error: {kill_error}"),
                                                })),
                                                generation: Some(generation),
                                            }).await;
                                        }
                                        Err(wait_error) => {
                                            let _work = ReaderEventWork(monitor_activity.clone());
                                            let _ = monitor_event_tx.send(PluginEvent {
                                                plugin: process_name.clone(),
                                                event_type: "log".to_string(),
                                                data: Some(serde_json::json!({
                                                    "level": "error",
                                                    "text": format!("Failed to stop plugin: {kill_error}; wait failed: {wait_error}"),
                                                })),
                                                generation: Some(generation),
                                            }).await;
                                        }
                                    }
                                }
                            }
                        }
                    }
                    _ = tokio::time::sleep(Duration::from_millis(250)), if wait_failed => {
                        match child.try_wait() {
                            Ok(Some(_)) => break,
                            Ok(None) => {}
                            Err(error) => {
                                let _work = ReaderEventWork(monitor_activity.clone());
                                let _ = monitor_event_tx.send(PluginEvent {
                                    plugin: process_name.clone(),
                                    event_type: "log".to_string(),
                                    data: Some(serde_json::json!({
                                        "level": "error",
                                        "text": format!("Failed checking plugin process: {error}"),
                                    })),
                                    generation: Some(generation),
                                }).await;
                            }
                        }
                    }
                    request = stop_rx.recv() => {
                        match request {
                            Some(reply) => match child.kill().await {
                                Ok(()) => {
                                    stop_replies.push(reply);
                                    break;
                                }
                                Err(error) => match child.try_wait() {
                                    Ok(Some(_)) => {
                                        stop_replies.push(reply);
                                        break;
                                    }
                                    Ok(None) => {
                                        let _ = reply.send(Err(format!(
                                            "Failed to stop plugin '{process_name}': {error}"
                                        )));
                                    }
                                    Err(wait_error) => {
                                        let _ = reply.send(Err(format!(
                                            "Failed to stop plugin '{process_name}': {error}; wait failed: {wait_error}"
                                        )));
                                    }
                                }
                            },
                            None => {
                                if child.kill().await.is_ok()
                                    || matches!(child.try_wait(), Ok(Some(_)))
                                {
                                    break;
                                }
                                wait_failed = true;
                            }
                        }
                    }
                }
            }

            monitor_exit_started.store(true, Ordering::Release);
            stop_rx.close();
            while let Ok(reply) = stop_rx.try_recv() {
                stop_replies.push(reply);
            }
            let _ = writer_stop_tx.send(());

            if !drain_reader_tasks(reader_handle, stderr_handle, monitor_activity.clone()).await {
                let _ = monitor_event_tx.send(PluginEvent {
                    plugin: process_name.clone(),
                    event_type: "log".to_string(),
                    data: Some(serde_json::json!({
                        "level": "warn",
                        "text": "Plugin output drain exceeded its bounded timeout; remaining output may be discarded",
                    })),
                    generation: Some(generation),
                }).await;
            }

            let _ = monitor_event_tx
                .send(PluginEvent {
                    plugin: process_name.clone(),
                    event_type: "state_changed".to_string(),
                    data: Some(serde_json::json!({ "state": "dead" })),
                    generation: Some(generation),
                })
                .await;

            match tokio::time::timeout(RELAY_EVENT_ATTEMPT_TIMEOUT, async {
                loop {
                    if *monitor_terminal_seen.borrow_and_update() {
                        return Ok::<(), tokio::sync::watch::error::RecvError>(());
                    }
                    monitor_terminal_seen.changed().await?;
                }
            })
            .await
            {
                Ok(Ok(())) => {}
                Ok(Err(error)) => {
                    eprintln!("Plugin event relay stopped before terminal event: {error}")
                }
                Err(_) => {
                    eprintln!("Plugin event relay did not attempt terminal event before timeout")
                }
            }
            process_exits.record(process_name, generation);

            for reply in stop_replies {
                let _ = reply.send(Ok(()));
            }
        });

        self.handles.insert(
            name.to_string(),
            PluginHandle {
                stdin_tx,
                stop_tx,
                _process_handle: process_handle,
                exit_finalized,
                exit_started,
                generation,
                pid,
            },
        );
        self.states.insert(name.to_string(), PluginState::Spawned);
        let _ = registered_tx.send(());

        Ok(())
    }

    // ── send: отправляет IPC-запрос в stdin плагина ───────────────────────

    pub fn prepare_send(
        &self,
        name: &str,
        method: &str,
        params: serde_json::Value,
    ) -> Result<PendingPluginRequest, String> {
        let handle = self
            .handles
            .get(name)
            .ok_or_else(|| format!("Plugin '{name}' is not running"))?;

        let request = IpcRequest::new(method, params);
        let request_id = request.id.clone();
        let json =
            serde_json::to_string(&request).map_err(|e| format!("Serialization error: {e}"))?;

        Ok(PendingPluginRequest {
            sender: handle.stdin_tx.clone(),
            request_id,
            plugin: name.to_string(),
            json,
        })
    }

    // ── kill: завершает процесс плагина ───────────────────────────────────

    pub fn request_kill(&mut self, name: &str) -> Result<PluginStopTicket, String> {
        let handle = self
            .handles
            .get_mut(name)
            .ok_or_else(|| format!("Plugin '{name}' is not running"))?;
        let (process_stopped_tx, process_stopped) = oneshot::channel();
        if handle.exit_started.load(Ordering::Acquire) {
            let _ = process_stopped_tx.send(Ok(()));
        } else {
            match handle.stop_tx.try_send(process_stopped_tx) {
                Ok(()) => {}
                Err(mpsc::error::TrySendError::Full(reply)) => {
                    if handle.exit_started.load(Ordering::Acquire) {
                        let _ = reply.send(Ok(()));
                    } else {
                        return Err(format!(
                            "Failed to stop plugin '{name}': request queue is full"
                        ));
                    }
                }
                Err(mpsc::error::TrySendError::Closed(reply)) => {
                    if handle.exit_started.load(Ordering::Acquire) {
                        let _ = reply.send(Ok(()));
                    } else {
                        return Err(format!(
                            "Failed to stop plugin '{name}': process supervisor is unavailable"
                        ));
                    }
                }
            }
        }
        Ok(PluginStopTicket {
            process_stopped,
            state_finalized: handle.exit_finalized.subscribe(),
            generation: handle.generation,
        })
    }

    pub fn collections(&self) -> Result<Vec<String>, String> {
        let mut names = Vec::new();
        for entry in std::fs::read_dir(&self.plugins_dir).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            if path.is_dir() && !path.join("manifest.json").exists() {
                names.push(entry.file_name().to_string_lossy().to_string());
            }
        }
        names.sort();
        Ok(names)
    }

    pub fn create_collection(&self, name: &str) -> Result<(), String> {
        std::fs::create_dir_all(&self.plugins_dir).map_err(|error| error.to_string())?;
        resolve_collection_dir(&self.plugins_dir, name).map(|_| ())
    }

    pub fn import_plugin(&self, source: String, collection: Option<String>) -> Result<(), String> {
        let source = PathBuf::from(source)
            .canonicalize()
            .map_err(|e| e.to_string())?;
        let manifest = source.join("manifest.json");
        if !source.is_dir() {
            return Err("Source must be a plugin folder with manifest.json".to_string());
        }
        let manifest_type = std::fs::symlink_metadata(&manifest)
            .map_err(|error| format!("Cannot inspect plugin manifest: {error}"))?
            .file_type();
        if !manifest_type.is_file() {
            return Err("Source manifest must be a regular file".to_string());
        }
        let content = std::fs::read_to_string(&manifest).map_err(|e| e.to_string())?;
        let manifest: PluginManifest = serde_json::from_str(&content).map_err(|e| e.to_string())?;
        resolve_entrypoint(&source, &manifest.entrypoint)?;
        if !is_safe_path_component(&manifest.name) {
            return Err("Invalid plugin name".to_string());
        }

        std::fs::create_dir_all(&self.plugins_dir).map_err(|e| e.to_string())?;
        let base = match collection {
            Some(name) => resolve_collection_dir(&self.plugins_dir, &name)?,
            None => canonical_install_root(&self.plugins_dir)?,
        };
        let destination = base.join(&manifest.name);
        match std::fs::symlink_metadata(&destination) {
            Ok(_) => return Err(format!("Plugin '{}' already exists", manifest.name)),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(error.to_string()),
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

    pub fn is_current_generation(&self, name: &str, generation: u64) -> bool {
        self.handles
            .get(name)
            .is_some_and(|handle| handle.generation == generation)
    }

    pub fn mark_ready(&mut self, name: &str, generation: u64) -> bool {
        if !self.is_current_generation(name, generation) {
            return false;
        }
        self.states.insert(name.to_string(), PluginState::Ready);
        true
    }

    pub fn finalize_process_exit(&mut self, name: &str, generation: u64) -> bool {
        if !self.is_current_generation(name, generation) {
            return self.is_completed_generation(name, generation);
        }
        if let Some(handle) = self.handles.remove(name) {
            handle.exit_finalized.send_replace(true);
        }
        self.completed_generations
            .insert(name.to_string(), generation);
        self.states.insert(name.to_string(), PluginState::Dead);
        true
    }

    pub fn finalize_process_exit_event(
        &mut self,
        name: &str,
        generation: u64,
    ) -> Option<PluginEvent> {
        if !self.is_current_generation(name, generation) {
            return None;
        }
        self.finalize_process_exit(name, generation)
            .then(|| PluginEvent {
                plugin: name.to_string(),
                event_type: "state_changed".to_string(),
                data: Some(serde_json::json!({ "state": "dead" })),
                generation: Some(generation),
            })
    }

    fn is_completed_generation(&self, name: &str, generation: u64) -> bool {
        !self.handles.contains_key(name)
            && self.completed_generations.get(name) == Some(&generation)
    }

    pub fn accept_event(&mut self, event: &PluginEvent) -> bool {
        let Some(generation) = event.generation else {
            return true;
        };
        match event.event_type.as_str() {
            "ready" => self.mark_ready(&event.plugin, generation),
            "state_changed" => self.finalize_process_exit(&event.plugin, generation),
            _ => {
                self.is_current_generation(&event.plugin, generation)
                    || self.is_completed_generation(&event.plugin, generation)
            }
        }
    }
}

// Обёртка для Tauri managed state (требует Send + Sync)
pub type SharedPluginManager = Arc<Mutex<PluginManager>>;

#[cfg(test)]
pub async fn finalize_pending_process_exits(
    process_exits: &PendingProcessExits,
    event_rx: &mut mpsc::Receiver<PluginEvent>,
    manager: &SharedPluginManager,
) -> Vec<PluginEvent> {
    let exits = process_exits.take_pending().await;
    finalize_process_exit_batch(exits, event_rx, manager).await
}

pub async fn finalize_process_exit_batch(
    exits: Vec<(String, u64)>,
    event_rx: &mut mpsc::Receiver<PluginEvent>,
    manager: &SharedPluginManager,
) -> Vec<PluginEvent> {
    let mut dispatched = Vec::new();
    let queued_events = event_rx.len();
    for _ in 0..queued_events {
        let Ok(event) = event_rx.try_recv() else {
            break;
        };
        if event.generation.is_none() || manager.lock().await.accept_event(&event) {
            dispatched.push(event);
        }
    }

    for (plugin, generation) in exits {
        if let Some(event) = manager
            .lock()
            .await
            .finalize_process_exit_event(&plugin, generation)
        {
            dispatched.push(event);
        }
    }
    dispatched
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn write_plugin(root: &Path, name: &str, entrypoint: &str, script: &str) -> PathBuf {
        let plugin_dir = root.join(name);
        let entrypoint_path = plugin_dir.join(entrypoint);
        std::fs::create_dir_all(entrypoint_path.parent().expect("entrypoint parent"))
            .expect("create plugin folders");
        std::fs::write(
            plugin_dir.join("manifest.json"),
            serde_json::json!({
                "name": name,
                "version": "0.1.0",
                "entrypoint": entrypoint,
            })
            .to_string(),
        )
        .expect("write plugin manifest");
        std::fs::write(&entrypoint_path, script).expect("write entrypoint");
        plugin_dir
    }

    fn temporary_root() -> PathBuf {
        std::env::temp_dir().join(format!("omni_test_{}", uuid::Uuid::new_v4()))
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
    fn discover_rejects_duplicate_root_plugin_names() {
        let plugins = temporary_root();
        for folder in ["first", "second"] {
            let plugin_dir = plugins.join(folder);
            std::fs::create_dir_all(&plugin_dir).expect("create plugin directory");
            std::fs::write(
                plugin_dir.join("manifest.json"),
                r#"{"name":"duplicate","version":"0.1.0","entrypoint":"main.py"}"#,
            )
            .expect("write plugin manifest");
        }

        let (tx, _rx) = mpsc::channel(8);
        let mut manager = PluginManager::new(plugins.clone(), plugins.clone(), tx);
        assert_eq!(
            manager.discover().unwrap_err(),
            "Duplicate plugin name 'duplicate'"
        );
        let _ = std::fs::remove_dir_all(plugins);
    }

    #[test]
    fn plugin_event_generation_is_internal_only() {
        let event = PluginEvent {
            plugin: "plugin".to_string(),
            event_type: "state_changed".to_string(),
            data: Some(serde_json::json!({ "state": "dead" })),
            generation: Some(42),
        };
        let serialized = serde_json::to_value(event).expect("serialize plugin event");
        assert_eq!(serialized["event_type"], "state_changed");
        assert_eq!(serialized["data"]["state"], "dead");
        assert!(serialized.get("generation").is_none());
    }

    #[tokio::test]
    async fn process_event_relay_waits_until_handle_registration() {
        let (process_tx, process_rx) = mpsc::channel(1);
        let (app_tx, mut app_rx) = mpsc::channel(1);
        let (registered_tx, registered_rx) = oneshot::channel();
        let (terminal_seen_tx, mut terminal_seen_rx) = watch::channel(false);
        let relay = forward_process_events(process_rx, app_tx, registered_rx, terminal_seen_tx);
        tokio::pin!(relay);
        let event = PluginEvent {
            plugin: "fast".to_string(),
            event_type: "response".to_string(),
            data: Some(serde_json::json!({ "id": "early" })),
            generation: Some(7),
        };
        process_tx.send(event).await.expect("queue early event");
        assert!(tokio::time::timeout(Duration::from_millis(10), &mut relay)
            .await
            .is_err());
        assert!(matches!(
            app_rx.try_recv(),
            Err(mpsc::error::TryRecvError::Empty)
        ));

        registered_tx.send(()).expect("register process handle");
        let forwarded = tokio::time::timeout(Duration::from_secs(1), async {
            loop {
                tokio::select! {
                    event = app_rx.recv() => break event.expect("forwarded event"),
                    _ = &mut relay => panic!("event relay ended before channel closure"),
                }
            }
        })
        .await
        .expect("forwarded event timeout");
        assert_eq!(forwarded.plugin, "fast");
        assert_eq!(forwarded.event_type, "response");
        assert_eq!(forwarded.generation, Some(7));

        process_tx
            .send(PluginEvent {
                plugin: "fast".to_string(),
                event_type: "state_changed".to_string(),
                data: Some(serde_json::json!({ "state": "dead" })),
                generation: Some(7),
            })
            .await
            .expect("queue terminal state");
        tokio::time::timeout(Duration::from_secs(1), async {
            tokio::select! {
                result = terminal_seen_rx.changed() => {
                    result.expect("terminal relay closed");
                }
                _ = &mut relay => panic!("event relay ended before terminal state"),
            }
        })
        .await
        .expect("terminal relay timeout");
        assert!(*terminal_seen_rx.borrow_and_update());
        assert!(matches!(
            app_rx.try_recv(),
            Err(mpsc::error::TryRecvError::Empty)
        ));

        drop(process_tx);
        tokio::time::timeout(Duration::from_secs(1), &mut relay)
            .await
            .expect("event relay should stop after channel closure");
    }

    #[test]
    fn entrypoint_accepts_nested_relative_paths_and_rejects_escape_paths() {
        let root = temporary_root();
        let plugin = write_plugin(&root, "entrypoint_plugin", "src/main.py", "pass\n");
        assert_eq!(
            resolve_entrypoint(&plugin, "src/main.py").expect("nested entrypoint"),
            plugin.canonicalize().unwrap().join("src/main.py")
        );

        let outside = root.join("outside.py");
        std::fs::write(&outside, "pass\n").expect("write outside file");
        for unsafe_path in [
            "../outside.py",
            "src/../../outside.py",
            "/tmp/outside.py",
            r"C:\outside.py",
            r"\\server\share\main.py",
            "C:/outside.py",
        ] {
            assert!(
                resolve_entrypoint(&plugin, unsafe_path).is_err(),
                "accepted unsafe entrypoint {unsafe_path}"
            );
        }

        let _ = std::fs::remove_dir_all(root);
    }

    #[cfg(unix)]
    #[test]
    fn entrypoint_rejects_symlink_escape() {
        use std::os::unix::fs::symlink;

        let root = temporary_root();
        let plugin = write_plugin(&root, "symlink_plugin", "main.py", "pass\n");
        let outside = root.join("outside.py");
        std::fs::write(&outside, "pass\n").expect("write outside file");
        symlink(&outside, plugin.join("escape.py")).expect("create entrypoint symlink");

        assert!(resolve_entrypoint(&plugin, "escape.py").is_err());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn import_accepts_nested_entrypoint_and_rejects_unsafe_names() {
        let root = temporary_root();
        let install = root.join("plugins");
        let source = write_plugin(&root, "source_plugin", "src/main.py", "pass\n");
        let (tx, _rx) = mpsc::channel(8);
        let manager = PluginManager::new(install.clone(), root.join("shared"), tx);

        manager
            .import_plugin(
                source.to_string_lossy().to_string(),
                Some("favorites".to_string()),
            )
            .expect("import nested plugin");
        assert!(install
            .join("favorites/source_plugin/src/main.py")
            .is_file());

        for unsafe_name in ["../escaped", ".", "CON", "C:escaped", "with space"] {
            let bad_source = root.join(format!("source_{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&bad_source).expect("create bad plugin");
            std::fs::write(bad_source.join("main.py"), "pass\n").expect("write script");
            std::fs::write(
                bad_source.join("manifest.json"),
                serde_json::json!({
                    "name": unsafe_name,
                    "version": "0.1.0",
                    "entrypoint": "main.py",
                })
                .to_string(),
            )
            .expect("write manifest");
            assert!(
                manager
                    .import_plugin(bad_source.to_string_lossy().to_string(), None)
                    .is_err(),
                "accepted unsafe plugin name {unsafe_name}"
            );
        }
        let outside_entrypoint = root.join("outside.py");
        std::fs::write(&outside_entrypoint, "pass\n").expect("write outside entrypoint");
        let bad_entrypoint_source = root.join("bad_entrypoint");
        std::fs::create_dir_all(&bad_entrypoint_source).expect("create bad-entrypoint plugin");
        std::fs::write(
            bad_entrypoint_source.join("manifest.json"),
            r#"{"name":"bad_entrypoint","version":"0.1.0","entrypoint":"../outside.py"}"#,
        )
        .expect("write bad-entrypoint manifest");
        assert!(manager
            .import_plugin(bad_entrypoint_source.to_string_lossy().to_string(), None)
            .is_err());
        assert!(!install.join("bad_entrypoint").exists());
        for unsafe_collection in ["../escaped", ".", r"C:\outside", "with space"] {
            assert!(
                manager
                    .import_plugin(
                        source.to_string_lossy().to_string(),
                        Some(unsafe_collection.to_string())
                    )
                    .is_err(),
                "accepted unsafe collection {unsafe_collection}"
            );
        }
        assert!(!root.join("escaped").exists());
        let _ = std::fs::remove_dir_all(root);
    }

    #[cfg(unix)]
    #[test]
    fn import_rejects_collection_symlink_escape_and_source_symlinks() {
        use std::os::unix::fs::symlink;

        let root = temporary_root();
        let install = root.join("plugins");
        let outside = root.join("outside");
        let source = write_plugin(&root, "source_plugin", "main.py", "pass\n");
        std::fs::create_dir_all(&install).expect("create install root");
        std::fs::create_dir_all(&outside).expect("create outside directory");
        symlink(&outside, install.join("external")).expect("create collection symlink");
        let (tx, _rx) = mpsc::channel(8);
        let manager = PluginManager::new(install, root.join("shared"), tx);

        assert!(manager
            .import_plugin(
                source.to_string_lossy().to_string(),
                Some("external".to_string())
            )
            .is_err());
        assert!(std::fs::read_dir(&outside).unwrap().next().is_none());

        symlink(root.join("outside.py"), source.join("external.py"))
            .expect("create source symlink");
        assert!(manager
            .import_plugin(source.to_string_lossy().to_string(), None)
            .is_err());
        assert!(!root.join("plugins/source_plugin").exists());
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn immediate_exit_drains_events_before_terminal_and_preserves_generation() {
        let root = temporary_root();
        let plugins = root.join("plugins");
        write_plugin(
            &plugins,
            "short_lived",
            "nested/main.py",
            "import json, sys\nprint(json.dumps({'type': 'response', 'id': 'fast', 'result': {'ok': True}}), flush=True)\nprint('stderr-marker', file=sys.stderr, flush=True)\n",
        );
        let (tx, mut rx) = mpsc::channel(16);
        let manager = Arc::new(Mutex::new(PluginManager::new(
            plugins,
            root.join("shared"),
            tx,
        )));
        let process_exits = manager.lock().await.process_exits();
        manager.lock().await.discover().expect("discover plugin");
        manager
            .lock()
            .await
            .spawn("short_lived")
            .await
            .expect("start plugin");
        let (first_generation, exit_started) = {
            let manager = manager.lock().await;
            (
                manager.handles["short_lived"].generation,
                manager.handles["short_lived"].exit_started.clone(),
            )
        };

        tokio::time::timeout(Duration::from_secs(10), async {
            while !exit_started.load(Ordering::Acquire) {
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("fast process exit");

        manager
            .lock()
            .await
            .discover()
            .expect("rediscover before draining queued events");
        {
            let manager = manager.lock().await;
            assert!(manager.is_current_generation("short_lived", first_generation));
            assert!(manager.list()[0].pid.is_some());
        }

        let dispatched = tokio::time::timeout(
            Duration::from_secs(5),
            finalize_pending_process_exits(&process_exits, &mut rx, &manager),
        )
        .await
        .expect("natural exit dispatch timeout");
        let mut event_types = Vec::new();
        let mut saw_response = false;
        let mut saw_stderr = false;
        for event in dispatched {
            assert_eq!(event.generation, Some(first_generation));
            assert!(
                manager.lock().await.accept_event(&event),
                "rejected ordered event: {event:?}"
            );
            event_types.push(event.event_type.clone());
            if event.event_type == "response" {
                assert_eq!(event.data.as_ref().unwrap()["id"], "fast");
                assert_eq!(event.data.as_ref().unwrap()["result"]["ok"], true);
                saw_response = true;
            }
            if event.event_type == "log"
                && event.data.as_ref().and_then(|data| data["text"].as_str())
                    == Some("[stderr] stderr-marker")
            {
                saw_stderr = true;
            }
        }
        let terminal_index = event_types
            .iter()
            .position(|event_type| event_type == "state_changed")
            .expect("terminal event");
        assert!(saw_response);
        assert!(saw_stderr);
        assert!(
            event_types[..terminal_index]
                .iter()
                .any(|event_type| event_type == "response"),
            "response must precede terminal state: {event_types:?}"
        );
        assert!(
            event_types[..terminal_index].contains(&"log".to_string()),
            "stderr log must precede terminal state: {event_types:?}"
        );
        {
            let manager = manager.lock().await;
            assert!(matches!(manager.states["short_lived"], PluginState::Dead));
            assert!(manager.list()[0].pid.is_none());
        }

        manager
            .lock()
            .await
            .spawn("short_lived")
            .await
            .expect("restart after natural exit");
        let second_generation = manager.lock().await.handles["short_lived"].generation;
        assert_ne!(first_generation, second_generation);
        let stale_log = PluginEvent {
            plugin: "short_lived".to_string(),
            event_type: "log".to_string(),
            data: None,
            generation: Some(first_generation),
        };
        assert!(!manager.lock().await.accept_event(&stale_log));
        let stale_exit = PluginEvent {
            plugin: "short_lived".to_string(),
            event_type: "state_changed".to_string(),
            data: Some(serde_json::json!({ "state": "dead" })),
            generation: Some(first_generation),
        };
        assert!(!manager.lock().await.accept_event(&stale_exit));
        assert_eq!(
            manager.lock().await.handles["short_lived"].generation,
            second_generation
        );
        let restarted_events = tokio::time::timeout(
            Duration::from_secs(5),
            finalize_pending_process_exits(&process_exits, &mut rx, &manager),
        )
        .await
        .expect("restart exit event timeout");
        assert!(restarted_events
            .iter()
            .any(|event| event.event_type == "state_changed"));

        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn stop_waits_for_terminal_acceptance_and_retains_missing_handle_error() {
        let root = temporary_root();
        let plugins = root.join("plugins");
        write_plugin(
            &plugins,
            "long_lived",
            "main.py",
            "import time\nwhile True:\n time.sleep(0.1)\n",
        );
        let (tx, mut rx) = mpsc::channel(16);
        let manager = Arc::new(Mutex::new(PluginManager::new(
            plugins,
            root.join("shared"),
            tx,
        )));
        let process_exits = manager.lock().await.process_exits();
        manager.lock().await.discover().expect("discover plugin");
        manager
            .lock()
            .await
            .spawn("long_lived")
            .await
            .expect("start plugin");

        let ticket = manager
            .lock()
            .await
            .request_kill("long_lived")
            .expect("request stop");
        let stop_task = tokio::spawn(ticket.wait());
        let lock = tokio::time::timeout(Duration::from_secs(1), manager.lock())
            .await
            .expect("stop wait must not hold manager lock");
        drop(lock);

        let dispatched = tokio::time::timeout(
            Duration::from_secs(5),
            finalize_pending_process_exits(&process_exits, &mut rx, &manager),
        )
        .await
        .expect("stop lifecycle dispatch timeout");
        let terminal = dispatched
            .iter()
            .find(|event| event.event_type == "state_changed")
            .expect("terminal event delivered after queued events");
        let stopped_generation = stop_task
            .await
            .expect("stop task")
            .expect("stop completed after terminal acceptance");
        assert_eq!(terminal.generation, Some(stopped_generation));
        let mut manager = manager.lock().await;
        assert!(matches!(manager.states["long_lived"], PluginState::Dead));
        assert!(manager.list()[0].pid.is_none());
        let missing_handle_error = match manager.request_kill("long_lived") {
            Ok(_) => panic!("missing plugin unexpectedly accepted a stop request"),
            Err(error) => error,
        };
        assert_eq!(missing_handle_error, "Plugin 'long_lived' is not running");
        drop(manager);
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn stop_finalizes_when_app_event_receiver_is_full() {
        let root = temporary_root();
        let plugins = root.join("plugins");
        write_plugin(
            &plugins,
            "full_queue",
            "main.py",
            "import json, time\nprint(json.dumps({'type': 'ready'}), flush=True)\nwhile True:\n time.sleep(0.1)\n",
        );
        let (tx, mut rx) = mpsc::channel(1);
        tx.send(PluginEvent {
            plugin: "queue_blocker".to_string(),
            event_type: "log".to_string(),
            data: None,
            generation: None,
        })
        .await
        .expect("fill app event queue");
        let manager = Arc::new(Mutex::new(PluginManager::new(
            plugins,
            root.join("shared"),
            tx,
        )));
        let process_exits = manager.lock().await.process_exits();
        manager.lock().await.discover().expect("discover plugin");
        manager
            .lock()
            .await
            .spawn("full_queue")
            .await
            .expect("start plugin");
        let generation = manager.lock().await.handles["full_queue"].generation;
        let ticket = manager
            .lock()
            .await
            .request_kill("full_queue")
            .expect("request stop with full UI queue");
        let stop_task = tokio::spawn(ticket.wait());

        let dispatched = tokio::time::timeout(
            Duration::from_secs(3),
            finalize_pending_process_exits(&process_exits, &mut rx, &manager),
        )
        .await
        .expect("lifecycle delivery must not wait on full UI queue");
        assert!(
            dispatched.iter().any(|event| {
                event.event_type == "state_changed"
                    && event
                        .data
                        .as_ref()
                        .is_some_and(|data| data["state"] == "dead")
                    && event.generation == Some(generation)
            }),
            "terminal state must be delivered through the lifecycle path"
        );
        let stopped_generation = stop_task
            .await
            .expect("stop task")
            .expect("process stopped");
        assert_eq!(stopped_generation, generation);
        let manager = manager.lock().await;
        assert!(!manager.handles.contains_key("full_queue"));
        assert!(matches!(manager.states["full_queue"], PluginState::Dead));
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn stop_finalizes_when_app_event_receiver_is_closed() {
        let root = temporary_root();
        let plugins = root.join("plugins");
        write_plugin(
            &plugins,
            "closed_queue",
            "main.py",
            "import time\nwhile True:\n time.sleep(0.1)\n",
        );
        let (tx, mut rx) = mpsc::channel(1);
        let manager = Arc::new(Mutex::new(PluginManager::new(
            plugins,
            root.join("shared"),
            tx,
        )));
        rx.close();
        let process_exits = manager.lock().await.process_exits();
        manager.lock().await.discover().expect("discover plugin");
        manager
            .lock()
            .await
            .spawn("closed_queue")
            .await
            .expect("start plugin");
        let generation = manager.lock().await.handles["closed_queue"].generation;
        let ticket = manager
            .lock()
            .await
            .request_kill("closed_queue")
            .expect("request stop with closed UI queue");
        let stop_task = tokio::spawn(ticket.wait());

        let dispatched = tokio::time::timeout(
            Duration::from_secs(3),
            finalize_pending_process_exits(&process_exits, &mut rx, &manager),
        )
        .await
        .expect("lifecycle delivery must not wait on closed UI queue");
        assert!(
            dispatched.iter().any(|event| {
                event.event_type == "state_changed"
                    && event
                        .data
                        .as_ref()
                        .is_some_and(|data| data["state"] == "dead")
                    && event.generation == Some(generation)
            }),
            "terminal state must be delivered through the lifecycle path"
        );
        let stopped_generation = stop_task
            .await
            .expect("stop task")
            .expect("process stopped");
        assert_eq!(stopped_generation, generation);
        let manager = manager.lock().await;
        assert!(!manager.handles.contains_key("closed_queue"));
        assert!(matches!(manager.states["closed_queue"], PluginState::Dead));
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn bounded_reader_drain_cleans_up_inherited_pipe_descriptors() {
        let root = temporary_root();
        let plugins = root.join("plugins");
        write_plugin(
            &plugins,
            "inherited_pipe",
            "main.py",
            "import json, subprocess, sys\nsubprocess.Popen([sys.executable, '-c', 'import time; time.sleep(5)'])\nprint(json.dumps({'type': 'response', 'id': 'before-exit', 'result': True}), flush=True)\n",
        );
        let (tx, mut rx) = mpsc::channel(16);
        let manager = Arc::new(Mutex::new(PluginManager::new(
            plugins,
            root.join("shared"),
            tx,
        )));
        let process_exits = manager.lock().await.process_exits();
        manager.lock().await.discover().expect("discover plugin");
        let started = tokio::time::Instant::now();
        manager
            .lock()
            .await
            .spawn("inherited_pipe")
            .await
            .expect("start plugin");
        let dispatched = tokio::time::timeout(
            Duration::from_secs(4),
            finalize_pending_process_exits(&process_exits, &mut rx, &manager),
        )
        .await
        .expect("bounded drain must not wait for inherited descriptor");
        let saw_warning = dispatched.iter().any(|event| {
            event.event_type == "log"
                && event
                    .data
                    .as_ref()
                    .and_then(|data| data["text"].as_str())
                    .is_some_and(|text| text.contains("bounded timeout"))
        });
        assert!(saw_warning, "bounded output truncation must be reported");
        assert!(dispatched
            .iter()
            .any(|event| event.event_type == "response"));
        assert!(dispatched
            .iter()
            .any(|event| event.event_type == "state_changed"));
        assert!(started.elapsed() < Duration::from_secs(4));
        assert!(matches!(
            manager.lock().await.states["inherited_pipe"],
            PluginState::Dead
        ));
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn pending_stdin_send_does_not_block_manager_lock() {
        let root = temporary_root();
        let (event_tx, _event_rx) = mpsc::channel(8);
        let mut manager = PluginManager::new(root.clone(), root.clone(), event_tx);
        let (stdin_tx, mut stdin_rx) = mpsc::channel(1);
        stdin_tx
            .send("occupied".to_string())
            .await
            .expect("fill channel");
        let (stop_tx, _stop_rx) = mpsc::channel(1);
        manager.handles.insert(
            "blocked".to_string(),
            PluginHandle {
                stdin_tx,
                stop_tx,
                _process_handle: tauri::async_runtime::spawn(async {}),
                exit_finalized: watch::channel(false).0,
                exit_started: Arc::new(AtomicBool::new(false)),
                generation: 1,
                pid: Some(1),
            },
        );
        let manager = Arc::new(Mutex::new(manager));
        let pending = manager
            .lock()
            .await
            .prepare_send("blocked", "work", serde_json::json!({}))
            .expect("prepare request");
        let send_task = tokio::spawn(pending.send());
        tokio::time::sleep(Duration::from_millis(50)).await;
        assert!(
            !send_task.is_finished(),
            "send must be waiting for queue capacity"
        );

        let guard = tokio::time::timeout(Duration::from_secs(1), manager.lock())
            .await
            .expect("pending send must not hold manager lock");
        drop(guard);
        assert_eq!(stdin_rx.recv().await.as_deref(), Some("occupied"));
        send_task
            .await
            .expect("send task")
            .expect("send after capacity frees");
        let _ = std::fs::remove_dir_all(root);
    }
}
