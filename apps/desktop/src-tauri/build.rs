fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "get_boot_status",
                "get_runtime_info",
                "open_data_dir",
                "open_logs_dir",
                "retry_boot",
                "restart_desktop_services",
                "get_update_status",
                "check_for_update",
                "install_update",
                "list_desktop_printers",
                "print_silent",
                "open_cash_drawer",
            ]),
        ),
    )
    .expect("failed to run tauri-build");
}
