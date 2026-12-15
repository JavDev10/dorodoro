//! Actualizaciones automáticas (tauri-plugin-updater).
//!
//! La interfaz llama a `update_check` al arrancar; si hay versión nueva enseña
//! un botón, y al pulsarlo `update_install` la descarga, verifica la firma y
//! lanza el instalador NSIS (en Windows la app se cierra sola para instalar).
//! El endpoint y la clave pública están en `tauri.conf.json` → plugins.updater.

use std::sync::Mutex;

use tauri::{AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

/// La actualización encontrada por `update_check`, a la espera de instalarse.
#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Update>>);

/// Devuelve la versión nueva si la hay, o `None` si ya está al día.
#[tauri::command]
pub async fn update_check(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<Option<String>, String> {
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let version = update.as_ref().map(|u| u.version.clone());
    *pending.0.lock().unwrap() = update;
    Ok(version)
}

#[tauri::command]
pub async fn update_install(pending: State<'_, PendingUpdate>) -> Result<(), String> {
    let update = pending
        .0
        .lock()
        .unwrap()
        .take()
        .ok_or("no hay ninguna actualización pendiente")?;
    update
        .download_and_install(|_chunk, _total| {}, || {})
        .await
        .map_err(|e| e.to_string())
}
