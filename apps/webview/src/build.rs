use std::{env, fs, path::Path};

fn main() {
    // Tauri's Windows resource compiler requires an icon even with bundling
    // disabled. Generate a minimal placeholder only when none exists.
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let icon = Path::new("icons/icon.ico");
        if !icon.exists() {
            fs::create_dir_all(icon.parent().expect("icon directory"))
                .expect("create icon directory");
            // ICO header, one entry, and a 1x1 32-bit BGRA bitmap with mask.
            let bytes: &[u8] = &[
                0, 0, 1, 0, 1, 0, // ICO header
                1, 1, 0, 0, 1, 0, 32, 0, 48, 0, 0, 0, 22, 0, 0, 0, // entry
                40, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, // bitmap header
                1, 0, 32, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
                0, 90, 60, 120, 255, // pixel
                0, 0, 0, 0, // AND mask, padded to four bytes
            ];
            fs::write(icon, bytes).expect("write placeholder Windows icon");
        }
    }

    let app_manifest = tauri_build::AppManifest::new().commands(&[
        "list_devices",
        "capture_screen",
        "tap_device",
        "swipe_device",
        "input_device_text",
        "send_device_key",
        "launch_app",
        "foreground_package",
        "start_mirror",
        "resize_mirror",
        "stop_mirror",
        "analyze_screen",
        "plan_goal",
        "find_test_rule",
        "draft_test_rule",
        "save_test_rule",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(app_manifest))
        .expect("failed to build Tauri application");
}
