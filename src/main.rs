#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod sidecar;
use serde_json::Value;
use std::sync::Arc;
use tauri::Manager;
use tokio::sync::Mutex;

pub struct AppState { sidecar: Arc<Mutex<Option<sidecar::SidecarHandle>>> }

#[tauri::command]
async fn sidecar_call(method: String, params: Value, state: tauri::State<'_, AppState>) -> Result<Value, String> {
    let guard = state.sidecar.lock().await;
    if let Some(handle) = guard.as_ref() {
        let future = handle.call_boxed(&method, params);
        drop(guard);
        future.await
    } else { Err("Sidecar not running".to_string()) }
}

#[tauri::command]
async fn toggle_devtools(window: tauri::WebviewWindow) {
    if window.is_devtools_open() { window.close_devtools(); } else { window.open_devtools(); }
}

fn main() {
    tauri::Builder::default()
        .manage(AppState { sidecar: Arc::new(Mutex::new(None)) })
        .setup(|app| {
            let app_handle = app.handle().clone();
            let sidecar_arc = app.state::<AppState>().sidecar.clone();
            tauri::async_runtime::spawn(async move {
                match sidecar::spawn(app_handle).await {
                    Ok(h) => { *sidecar_arc.lock().await = Some(h); println!("[Tauri] Sidecar started"); }
                    Err(e) => eprintln!("[Tauri] Sidecar failed: {}", e),
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![sidecar_call, toggle_devtools])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let app = window.app_handle();
                let s = app.state::<AppState>().sidecar.clone();
                tauri::async_runtime::spawn(async move { if let Some(h) = s.lock().await.take() { h.kill().await; } });
            }
        })
        .run(tauri::generate_context!()).expect("error while running tauri application");
}