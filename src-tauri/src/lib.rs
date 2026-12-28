// lib.rs — Точка входа библиотеки Omni. 
// Регистрация Tauri commands и managed state.

mod ipc;
mod plugin_manager;
mod template;
mod theme_manager;

use plugin_manager::{PluginEvent, PluginInfo, PluginManager, PluginManifest, SharedPluginManager};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{Emitter, Manager};
use theme_manager::{ThemeInfo, ThemeManager};
use tokio::sync::{mpsc, Mutex};

// ── Tauri Commands ────────────────────────────────────────────────────────────

/// Сканирует каталог plugins/ и возвращает список обнаруженных плагинов.
#[tauri::command]
async fn list_plugins(manager: tauri::State<'_, SharedPluginManager>) -> Result<Vec<PluginInfo>, String> {
    let mut mgr = manager.lock().await;
    mgr.discover()
}

/// Запускает Python-процесс плагина по имени.
#[tauri::command]
async fn start_plugin(
    name: String,
    manager: tauri::State<'_, SharedPluginManager>,
) -> Result<(), String> {
    let mut mgr = manager.lock().await;
    mgr.spawn(&name).await
}

/// Останавливает (убивает) процесс плагина.
#[tauri::command]
async fn stop_plugin(
    name: String,
    manager: tauri::State<'_, SharedPluginManager>,
) -> Result<(), String> {
    let mut mgr = manager.lock().await;
    mgr.kill(&name).await
}

/// Отправляет IPC-запрос в плагин. Возвращает request_id для корреляции ответа.
#[tauri::command]
async fn send_to_plugin(
    name: String,
    method: String,
    params: serde_json::Value,
    manager: tauri::State<'_, SharedPluginManager>,
) -> Result<String, String> {
    let mgr = manager.lock().await;
    mgr.send(&name, &method, params).await
}

/// Returns a discovered plugin's manifest version, or `None` when it is unknown.
#[tauri::command]
async fn plugin_version(
    name: String,
    manager: tauri::State<'_, SharedPluginManager>,
) -> Result<Option<String>, String> {
    let manager = manager.lock().await;
    Ok(manager.plugin_version(&name))
}

#[tauri::command]
async fn list_collections(manager: tauri::State<'_, SharedPluginManager>) -> Result<Vec<String>, String> {
    manager.lock().await.collections()
}

#[tauri::command]
async fn create_collection(name: String, manager: tauri::State<'_, SharedPluginManager>) -> Result<(), String> {
    manager.lock().await.create_collection(&name)
}

#[tauri::command]
async fn preview_plugin_manifest(
    source: String,
    manager: tauri::State<'_, SharedPluginManager>,
) -> Result<PluginManifest, String> {
    manager.lock().await.preview_plugin_manifest(&source)
}

#[tauri::command]
async fn import_plugin(
    source: String,
    collection: Option<String>,
    manager: tauri::State<'_, SharedPluginManager>,
) -> Result<(), String> {
    manager.lock().await.import_plugin(source, collection)
}

#[tauri::command]
async fn export_plugin(name: String, destination: String, manager: tauri::State<'_, SharedPluginManager>) -> Result<(), String> {
    manager.lock().await.export_plugin(&name, destination)
}

#[tauri::command]
fn create_plugin_template() -> Result<String, String> { template::create_plugin_template() }

/// Список пользовательских тем из каталога themes/.
#[tauri::command]
fn list_themes(manager: tauri::State<'_, ThemeManager>) -> Result<Vec<ThemeInfo>, String> {
    manager.list()
}

/// Содержимое файлов пользовательской темы по ролям (markup/styles/behavior).
#[tauri::command]
fn read_theme_files(
    manager: tauri::State<'_, ThemeManager>,
    theme_id: String,
) -> Result<HashMap<String, String>, String> {
    manager.read_files(&theme_id)
}

/// Импортирует тему из единого JSON-документа формата "omni-theme" версии 3.
#[tauri::command]
fn import_theme(
    manager: tauri::State<'_, ThemeManager>,
    json: String,
) -> Result<ThemeInfo, String> {
    manager.import(&json)
}

/// Удаляет пользовательскую тему из каталога themes/.
#[tauri::command]
fn delete_theme(
    manager: tauri::State<'_, ThemeManager>,
    theme_id: String,
) -> Result<(), String> {
    manager.delete(&theme_id)
}

// ── Инициализация ─────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Определяем каталоги plugins/ и shared/ относительно exe
            let resource_dir = app
                .path()
                .resource_dir()
                .expect("Failed to resolve resource dir");

            // В dev-режиме ищем plugins/ и shared/ в корне проекта
            let base_dir = if cfg!(debug_assertions) {
                PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf()
            } else {
                resource_dir
            };

            let plugins_dir = base_dir.join("plugins");
            let shared_dir = base_dir.join("shared");
            let themes_dir = base_dir.join("themes");

            // Создаём каталоги plugins/ и themes/ если их нет
            std::fs::create_dir_all(&plugins_dir).ok();
            std::fs::create_dir_all(&themes_dir).ok();

            // Канал для событий от плагинов
            let (event_tx, mut event_rx) = mpsc::channel::<PluginEvent>(256);

            let manager = Arc::new(Mutex::new(PluginManager::new(
                plugins_dir,
                shared_dir,
                event_tx,
            )));

            // Сохраняем manager как managed state
            app.manage(manager.clone());

            // Хранилище пользовательских тем
            let theme_manager = ThemeManager::new(themes_dir);
            app.manage(theme_manager);

            // Фоновая задача: слушает события от плагинов и emit'ит их в UI
            // tauri::async_runtime — правильный runtime Tauri (не «голый» tokio::spawn)
            let app_handle = app.handle().clone();
            let manager_for_events = manager.clone();
            tauri::async_runtime::spawn(async move {
                while let Some(event) = event_rx.recv().await {
                    // Обновляем состояние при получении "ready"
                    if event.event_type == "ready" {
                        let mut mgr = manager_for_events.lock().await;
                        mgr.set_state(
                            &event.plugin,
                            plugin_manager::PluginState::Ready,
                        );
                    }

                    if event.event_type == "idle_timeout" {
                        let mut mgr = manager_for_events.lock().await;
                        let _ = mgr.kill(&event.plugin).await;
                    }

                    // Обновляем состояние при "state_changed" → "dead"
                    if event.event_type == "state_changed" {
                        let mut mgr = manager_for_events.lock().await;
                        mgr.set_state(
                            &event.plugin,
                            plugin_manager::PluginState::Dead,
                        );
                    }

                    // Emit в фронтенд
                    let _ = app_handle.emit("plugin-event", &event);
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_plugins,
            plugin_version,
            start_plugin,
            stop_plugin,
            send_to_plugin,
            list_collections,
            create_collection,
            preview_plugin_manifest,
            import_plugin,
            export_plugin,
            create_plugin_template,
            list_themes,
            read_theme_files,
            import_theme,
            delete_theme,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
