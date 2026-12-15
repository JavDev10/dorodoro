// En release no abre una consola junto a la ventana en Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod timer;
mod updater;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(timer::Timer::default())
        .manage(updater::PendingUpdate::default())
        .invoke_handler(tauri::generate_handler![
            timer::timer_start,
            timer::timer_pause,
            timer::timer_resume,
            timer::timer_stop,
            updater::update_check,
            updater::update_install,
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar DoroDoro");
}
