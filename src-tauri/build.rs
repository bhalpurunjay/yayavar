fn main() {
    // Declaring the commands means a window may call only those its capability grants.
    let manifest = tauri_build::AppManifest::new().commands(&[
        "get_state",
        "set_awake",
        "set_keep_screen_on",
        "open_external",
        "span",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to run the Tauri build script");
}
