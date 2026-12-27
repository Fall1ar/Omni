// theme_manager.rs — Хранилище пользовательских тем Omni.
//
// Тема — это полноценный пакет интерфейса («мод» внешности приложения):
// разметка, стили и поведение. Функциональность ядра не меняется.
//
// Каждая пользовательская тема лежит в каталоге themes/<id>/:
//   manifest.json  — метаданные и карта файлов (роли markup/styles/behavior)
//   layout.html    — (имя задаётся в manifest.theme.files)
//   theme.css
//   theme.js
//
// Импорт принимает единый JSON-документ формата "omni-theme" версии 3:
// {
//   "format": "omni-theme",
//   "version": 3,
//   "theme": { "id": "...", "name": "...", "description": "...",
//              "author": "...",
//              "files": { "markup": "layout.html", "styles": "theme.css", "behavior": "theme.js" } },
//   "files": { "layout.html": "...", "theme.css": "...", "theme.js": "..." }
// }

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;

/// Известные роли файлов темы.
const THEME_FILE_ROLES: [&str; 3] = ["markup", "styles", "behavior"];

/// Ограничение на размер одного файла темы (256 КБ).
const MAX_FILE_BYTES: usize = 256 * 1024;

/// Ограничение на количество пользовательских тем.
const MAX_THEMES: usize = 32;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThemeMeta {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub author: String,
    /// Роль → имя файла в пакете темы.
    pub files: HashMap<String, String>,
}

/// Метаданные темы (manifest.json на диске).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThemeManifest {
    pub format: String,
    pub version: u32,
    pub theme: ThemeMeta,
}

/// Публичная информация о теме для списка.
#[derive(Debug, Clone, Serialize)]
pub struct ThemeInfo {
    pub id: String,
    pub name: String,
    pub description: String,
    pub author: String,
}

/// Полный документ импорта/экспорта (manifest + содержимое файлов).
#[derive(Debug, Deserialize)]
struct ThemeBundle {
    format: String,
    version: u32,
    theme: ThemeMeta,
    files: HashMap<String, String>,
}

pub struct ThemeManager {
    themes_dir: PathBuf,
}

impl ThemeManager {
    pub fn new(themes_dir: PathBuf) -> Self {
        Self { themes_dir }
    }

    /// Идентификатор темы: до 64 символов, строчные буквы/цифры, «-», «_»;
    /// не может начинаться с цифры и не может быть зарезервированным "default".
    fn valid_theme_id(id: &str) -> bool {
        let bytes = id.as_bytes();
        (1..=64).contains(&bytes.len())
            && bytes[0].is_ascii_lowercase()
            && bytes[1..]
                .iter()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'-' || *b == b'_')
            && id != "default"
    }

    /// Имя файла темы: до 64 символов, буквы/цифры/«.», «-», «_».
    fn valid_file_name(name: &str) -> bool {
        let bytes = name.as_bytes();
        (1..=64).contains(&bytes.len())
            && bytes[0].is_ascii_alphanumeric()
            && bytes[1..]
                .iter()
                .all(|b| b.is_ascii_alphanumeric() || *b == b'.' || *b == b'-' || *b == b'_')
    }

    fn theme_dir(&self, id: &str) -> Result<PathBuf, String> {
        if !Self::valid_theme_id(id) {
            return Err(format!("Недопустимый идентификатор темы: {id}"));
        }
        let dir = self.themes_dir.join(id);
        if !dir.starts_with(&self.themes_dir) {
            return Err("Некорректный путь к теме".to_string());
        }
        Ok(dir)
    }

    /// Список пользовательских тем (темы без валидного manifest.json пропускаются).
    pub fn list(&self) -> Result<Vec<ThemeInfo>, String> {
        let mut themes = Vec::new();
        if !self.themes_dir.is_dir() {
            return Ok(themes);
        }

        for entry in std::fs::read_dir(&self.themes_dir).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            let manifest_path = path.join("manifest.json");
            let Ok(raw) = std::fs::read_to_string(&manifest_path) else {
                continue;
            };
            let Ok(manifest) = serde_json::from_str::<ThemeManifest>(&raw) else {
                continue;
            };
            let folder_name = entry.file_name().to_string_lossy().to_string();
            if manifest.theme.id != folder_name {
                continue;
            }
            if !Self::valid_theme_id(&manifest.theme.id) {
                continue;
            }
            themes.push(ThemeInfo {
                id: manifest.theme.id.clone(),
                name: manifest.theme.name.clone(),
                description: manifest.theme.description.clone(),
                author: manifest.theme.author.clone(),
            });
        }

        themes.sort_by(|a, b| a.id.cmp(&b.id));
        Ok(themes)
    }

    /// Содержимое файлов темы по ролям: {"markup": ..., "styles": ..., "behavior": ...}.
    pub fn read_files(&self, id: &str) -> Result<HashMap<String, String>, String> {
        let dir = self.theme_dir(id)?;
        let raw = std::fs::read_to_string(dir.join("manifest.json"))
            .map_err(|e| format!("Тема «{id}» не найдена: {e}"))?;
        let manifest: ThemeManifest =
            serde_json::from_str(&raw).map_err(|e| format!("Повреждённый manifest темы «{id}»: {e}"))?;

        let mut files = HashMap::new();
        for role in THEME_FILE_ROLES {
            let file_name = manifest.theme.files.get(role).ok_or_else(|| {
                format!("В manifest темы «{id}» отсутствует роль {role}")
            })?;
            if !Self::valid_file_name(file_name) {
                return Err(format!("Недопустимое имя файла в теме «{id}»: {file_name}"));
            }
            let content = std::fs::read_to_string(dir.join(file_name))
                .map_err(|e| format!("Не удалось прочитать файл темы «{id}»: {e}"))?;
            files.insert(role.to_string(), content);
        }
        Ok(files)
    }

    /// Импортирует тему из единого JSON-документа. Перезаписывает тему с таким же id.
    pub fn import(&self, json: &str) -> Result<ThemeInfo, String> {
        let bundle: ThemeBundle =
            serde_json::from_str(json).map_err(|e| format!("Ожидается JSON-документ Omni Theme: {e}"))?;

        if bundle.format != "omni-theme" {
            return Err("Ожидается поле \"format\": \"omni-theme\".".to_string());
        }
        if bundle.version != 3 {
            return Err(format!(
                "Ожидаемая версия Omni Theme: 3 (получена {})",
                bundle.version
            ));
        }

        let meta = &bundle.theme;
        if !Self::valid_theme_id(&meta.id) {
            return Err(format!(
                "Идентификатор темы должен быть 1–64 символа (строчные буквы, цифры, «-», «_») и не может быть «default»: «{}»",
                meta.id
            ));
        }
        if meta.name.trim().is_empty() || meta.name.len() > 40 {
            return Err("Название темы должно содержать от 1 до 40 символов.".to_string());
        }

        for role in THEME_FILE_ROLES {
            let file_name = meta.files.get(role).ok_or_else(|| {
                format!("Поле theme.files.{role} обязательно (имя файла для роли {role})")
            })?;
            if !Self::valid_file_name(file_name) {
                return Err(format!("Недопустимое имя файла для роли {role}: {file_name}"));
            }
        }

        for (file_name, content) in &bundle.files {
            if !Self::valid_file_name(file_name) {
                return Err(format!("Недопустимое имя файла: {file_name}"));
            }
            if content.len() > MAX_FILE_BYTES {
                return Err(format!(
                    "Файл {file_name} превышает лимит {MAX_FILE_BYTES} байт"
                ));
            }
        }

        let dir = self.theme_dir(&meta.id)?;
        if !dir.exists() && self.list()?.len() >= MAX_THEMES {
            return Err(format!("Превышено максимальное количество тем ({MAX_THEMES})"));
        }

        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let manifest = ThemeManifest {
            format: "omni-theme".to_string(),
            version: 3,
            theme: meta.clone(),
        };
        let manifest_json = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
        std::fs::write(dir.join("manifest.json"), manifest_json).map_err(|e| e.to_string())?;

        for (file_name, content) in &bundle.files {
            std::fs::write(dir.join(file_name), content).map_err(|e| e.to_string())?;
        }

        Ok(ThemeInfo {
            id: meta.id.clone(),
            name: meta.name.clone(),
            description: meta.description.clone(),
            author: meta.author.clone(),
        })
    }

    /// Удаляет тему с каталогом.
    pub fn delete(&self, id: &str) -> Result<(), String> {
        let dir = self.theme_dir(id)?;
        if !dir.is_dir() {
            return Err(format!("Тема «{id}» не найдена"));
        }
        std::fs::remove_dir_all(&dir).map_err(|e| e.to_string())
    }
}
