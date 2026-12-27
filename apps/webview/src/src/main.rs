#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bridge;
mod embed;
#[cfg(windows)]
mod job;

use android_tools::Device;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde_json::Value;

#[tauri::command]
async fn list_devices() -> Result<Vec<Device>, String> {
    tauri::async_runtime::spawn_blocking(android_tools::list_devices)
        .await
        .map_err(|_| "Device listing worker failed".to_owned())?
}

#[tauri::command]
async fn capture_screen(serial: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let png = android_tools::screenshot(&serial)?;
        Ok(png_data_uri(&png))
    })
    .await
    .map_err(|_| "Screenshot worker failed".to_owned())?
}

#[tauri::command]
async fn tap_device(serial: String, x: u32, y: u32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || android_tools::tap(&serial, x, y))
        .await
        .map_err(|_| "Tap worker failed".to_owned())?
}

#[tauri::command]
async fn swipe_device(
    serial: String,
    x1: u32,
    y1: u32,
    x2: u32,
    y2: u32,
    duration_ms: u32,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        android_tools::swipe(&serial, x1, y1, x2, y2, duration_ms)
    })
    .await
    .map_err(|_| "Swipe worker failed".to_owned())?
}

#[tauri::command]
async fn input_device_text(serial: String, text: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || android_tools::input_text(&serial, &text))
        .await
        .map_err(|_| "Text input worker failed".to_owned())?
}

#[tauri::command]
async fn send_device_key(serial: String, key: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || android_tools::key_event(&serial, &key))
        .await
        .map_err(|_| "Key event worker failed".to_owned())?
}

#[tauri::command]
async fn launch_app(serial: String, package: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || android_tools::launch_app(&serial, &package))
        .await
        .map_err(|_| "App launch worker failed".to_owned())?
}

#[tauri::command]
async fn foreground_package(serial: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || android_tools::foreground_package(&serial))
        .await
        .map_err(|_| "Foreground check worker failed".to_owned())?
}

// Synchronous on purpose: start, resize and stop then run in the order the page sent them.
#[tauri::command]
fn start_mirror(
    window: tauri::WebviewWindow,
    mirror: tauri::State<'_, embed::Mirror>,
    serial: String,
    id: u64,
    bounds: embed::Bounds,
    events: embed::Events,
) -> Result<(), String> {
    #[cfg(windows)]
    let parent = window.hwnd().map_err(|_| "Unable to access the app window")?.0 as isize;
    #[cfg(not(windows))]
    let parent = { let _ = window; 0 };
    mirror.start(parent, serial, id, bounds, events)
}

#[tauri::command]
fn resize_mirror(mirror: tauri::State<'_, embed::Mirror>, id: u64, bounds: embed::Bounds) {
    mirror.resize(id, bounds);
}

#[tauri::command]
fn stop_mirror(mirror: tauri::State<'_, embed::Mirror>, id: u64) {
    mirror.stop(id);
}

/// The web view picks the backend method and its parameters; this only carries them.
#[tauri::command]
async fn backend_request(
    bridge: tauri::State<'_, bridge::Bridge>,
    method: String,
    params: Value,
) -> Result<Value, String> {
    let bridge = bridge.inner().clone();
    tauri::async_runtime::spawn_blocking(move || bridge.request(&method, params))
        .await
        .map_err(|_| "Backend request worker failed".to_owned())?
}

fn png_data_uri(png: &[u8]) -> String {
    format!("data:image/png;base64,{}", STANDARD.encode(png))
}

fn main() {
    tauri::Builder::default()
        .manage(embed::Mirror::default())
        .manage(bridge::Bridge::default())
        .on_page_load(|webview, payload| {
            use tauri::Manager;
            if payload.event() == tauri::webview::PageLoadEvent::Started {
                webview.state::<embed::Mirror>().clear();
            }
        })
        .invoke_handler(tauri::generate_handler![
            list_devices,
            capture_screen,
            tap_device,
            swipe_device,
            input_device_text,
            send_device_key,
            launch_app,
            foreground_package,
            start_mirror,
            resize_mirror,
            stop_mirror,
            backend_request
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Tauri application");
}

#[cfg(test)]
mod tests {
    use super::png_data_uri;

    #[test]
    fn screenshot_data_uri_uses_standard_base64() {
        assert_eq!(
            png_data_uri(&[0x89, b'P', b'N', b'G']),
            "data:image/png;base64,iVBORw=="
        );
    }
}
