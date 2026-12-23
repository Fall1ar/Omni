// lib.rs — Точка входа библиотеки Omni.
// Регистрация Tauri commands и managed state.

mod ipc;
mod plugin_manager;
mod runtime_paths;
mod template;

use plugin_manager::{
    finalize_process_exit_batch, PluginEvent, PluginInfo, PluginManager, SharedPluginManager,
};
use runtime_paths::{initialize_runtime_paths, resolve_runtime_paths};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{Emitter, Manager};
use tokio::sync::{mpsc, Mutex};

// ── Tauri Commands ────────────────────────────────────────────────────────────

/// Сканирует каталог plugins/ и возвращает список обнаруженных плагинов.
#[tauri::command]
async fn list_plugins(
    manager: tauri::State<'_, SharedPluginManager>,
) -> Result<Vec<PluginInfo>, String> {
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
    let ticket = manager.lock().await.request_kill(&name)?;
    ticket.wait().await?;
    Ok(())
}

/// Отправляет IPC-запрос в плагин. Возвращает request_id для корреляции ответа.
#[tauri::command]
async fn send_to_plugin(
    name: String,
    method: String,
    params: serde_json::Value,
    manager: tauri::State<'_, SharedPluginManager>,
) -> Result<String, String> {
    let pending = manager.lock().await.prepare_send(&name, &method, params)?;
    pending.send().await
}

#[tauri::command]
async fn list_collections(
    manager: tauri::State<'_, SharedPluginManager>,
) -> Result<Vec<String>, String> {
    manager.lock().await.collections()
}

#[tauri::command]
async fn create_collection(
    name: String,
    manager: tauri::State<'_, SharedPluginManager>,
) -> Result<(), String> {
    manager.lock().await.create_collection(&name)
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
async fn export_plugin(
    name: String,
    destination: String,
    manager: tauri::State<'_, SharedPluginManager>,
) -> Result<(), String> {
    manager.lock().await.export_plugin(&name, destination)
}

#[tauri::command]
fn create_plugin_template() -> Result<String, String> {
    template::create_plugin_template()
}

// ── Инициализация ─────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let repository_root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .ok_or_else(|| std::io::Error::other("Cannot resolve repository root"))?
                .to_path_buf();
            let paths = if cfg!(debug_assertions) {
                resolve_runtime_paths(
                    true,
                    &repository_root,
                    &repository_root,
                    &repository_root,
                )
            } else {
                let resource_dir = app.path().resource_dir()?;
                let app_data_dir = app.path().app_data_dir()?;
                resolve_runtime_paths(
                    false,
                    &repository_root,
                    &resource_dir,
                    &app_data_dir,
                )
            };
            let initialized_paths =
                initialize_runtime_paths(&paths).map_err(std::io::Error::other)?;
            for name in &initialized_paths.seed_report.plugin_conflicts {
                eprintln!(
                    "Cannot seed bundled plugin '{name}': an existing non-directory blocks it; leaving it untouched"
                );
            }

            // Канал для событий от плагинов
            let (event_tx, mut event_rx) = mpsc::channel::<PluginEvent>(256);

            let plugin_manager = PluginManager::new(
                initialized_paths.plugins_dir,
                initialized_paths.shared_dir,
                event_tx,
            );
            let process_exits = plugin_manager.process_exits();
            let manager = Arc::new(Mutex::new(plugin_manager));

            // Сохраняем manager как managed state
            app.manage(manager.clone());

            // Фоновая задача: слушает события от плагинов и emit'ит их в UI
            // tauri::async_runtime — правильный runtime Tauri (не «голый» tokio::spawn)
            let app_handle = app.handle().clone();
            let manager_for_events = manager.clone();
            tauri::async_runtime::spawn(async move {
                let mut event_rx_open = true;
                loop {
                    tokio::select! {
                        event = event_rx.recv(), if event_rx_open => {
                            match event {
                                Some(event) => {
                                    let mut mgr = manager_for_events.lock().await;
                                    if event.generation.is_some() && !mgr.accept_event(&event) {
                                        continue;
                                    }
                                    if let Err(error) = app_handle.emit("plugin-event", &event) {
                                        eprintln!("Failed to emit plugin event for '{}': {error}", event.plugin);
                                    }
                                }
                                None => event_rx_open = false,
                            }
                        }
                        exits = process_exits.take_pending() => {
                            let exit_events = finalize_process_exit_batch(
                                exits,
                                &mut event_rx,
                                &manager_for_events,
                            ).await;
                            for event in exit_events {
                                let mut mgr = manager_for_events.lock().await;
                                if event.generation.is_some() && !mgr.accept_event(&event) {
                                    continue;
                                }
                                if let Err(error) = app_handle.emit("plugin-event", &event) {
                                    eprintln!("Failed to emit plugin event for '{}': {error}", event.plugin);
                                }
                            }
                        }
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_plugins,
            start_plugin,
            stop_plugin,
            send_to_plugin,
            list_collections,
            create_collection,
            import_plugin,
            export_plugin,
            create_plugin_template,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
