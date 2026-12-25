#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use android_tools::Device;
use base64::{engine::general_purpose::STANDARD, Engine as _};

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

fn png_data_uri(png: &[u8]) -> String {
    format!("data:image/png;base64,{}", STANDARD.encode(png))
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![list_devices, capture_screen])
        .run(tauri::generate_context!())
        .expect("failed to run Tauri application");
}

#[cfg(test)]
mod tests {
    use super::png_data_uri;

    #[test]
    fn screenshot_data_uri_uses_standard_base64() {
        assert_eq!(png_data_uri(&[0x89, b'P', b'N', b'G']), "data:image/png;base64,iVBORw==");
    }
}