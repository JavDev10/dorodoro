//! Cuenta atrás en Rust.
//!
//! La interfaz solo arranca, pausa, reanuda y detiene. Un hilo propio lleva la
//! cuenta, así que no le afecta que WebView2 frene los temporizadores de JS con
//! la ventana minimizada. Cada segundo emite `timer-tick` y al llegar a cero
//! emite `timer-done`. Además pinta el progreso en el icono de la barra de tareas.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::window::{ProgressBarState, ProgressBarStatus};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
pub struct Timer(Mutex<Inner>);

#[derive(Default)]
struct Inner {
    /// Sube en cada start/stop; el hilo de una cuenta antigua lo ve y termina.
    generation: u64,
    total: u64,
    /// `Some` mientras corre.
    end: Option<Instant>,
    /// `Some` mientras está en pausa: lo que quedaba al pausar.
    paused_left: Option<Duration>,
}

#[derive(Clone, Serialize)]
struct Tick {
    generation: u64,
    left: u64,
    total: u64,
}

/// Segundos restantes redondeados, igual que hacía la versión en JS.
fn secs(d: Duration) -> u64 {
    ((d.as_millis() + 500) / 1000) as u64
}

fn set_progress(app: &AppHandle, status: ProgressBarStatus, left: u64, total: u64) {
    if let Some(win) = app.get_webview_window("main") {
        let progress = if total == 0 { 0 } else { left * 100 / total };
        let _ = win.set_progress_bar(ProgressBarState {
            status: Some(status),
            progress: Some(progress),
        });
    }
}

fn clear_progress(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_progress_bar(ProgressBarState {
            status: Some(ProgressBarStatus::None),
            progress: None,
        });
    }
}

fn spawn_countdown(app: AppHandle, generation: u64) {
    std::thread::spawn(move || {
        let mut last_sent = u64::MAX;
        loop {
            std::thread::sleep(Duration::from_millis(200));
            let timer = app.state::<Timer>();
            let (left, total) = {
                let mut t = timer.0.lock().unwrap();
                if t.generation != generation {
                    return; // detenido o reemplazado por otra cuenta
                }
                let Some(end) = t.end else { continue }; // en pausa
                let left = secs(end.saturating_duration_since(Instant::now()));
                if left == 0 {
                    t.end = None;
                }
                (left, t.total)
            };
            if left != last_sent {
                last_sent = left;
                set_progress(&app, ProgressBarStatus::Normal, left, total);
                let _ = app.emit("timer-tick", Tick { generation, left, total });
            }
            if left == 0 {
                let _ = app.emit("timer-done", generation);
                return;
            }
        }
    });
}

/// Empieza una cuenta nueva de `seconds`. Devuelve su `generation`, para que la
/// interfaz ignore los eventos que lleguen tarde de una cuenta anterior.
#[tauri::command]
pub fn timer_start(app: AppHandle, timer: State<Timer>, seconds: u64) -> u64 {
    let generation = {
        let mut t = timer.0.lock().unwrap();
        t.generation += 1;
        t.total = seconds;
        t.end = Some(Instant::now() + Duration::from_secs(seconds));
        t.paused_left = None;
        t.generation
    };
    set_progress(&app, ProgressBarStatus::Normal, seconds, seconds);
    spawn_countdown(app, generation);
    generation
}

#[tauri::command]
pub fn timer_pause(app: AppHandle, timer: State<Timer>) {
    let mut t = timer.0.lock().unwrap();
    if let Some(end) = t.end.take() {
        let left = end.saturating_duration_since(Instant::now());
        t.paused_left = Some(left);
        set_progress(&app, ProgressBarStatus::Paused, secs(left), t.total);
    }
}

#[tauri::command]
pub fn timer_resume(app: AppHandle, timer: State<Timer>) {
    let mut t = timer.0.lock().unwrap();
    if let Some(left) = t.paused_left.take() {
        t.end = Some(Instant::now() + left);
        set_progress(&app, ProgressBarStatus::Normal, secs(left), t.total);
    }
}

#[tauri::command]
pub fn timer_stop(app: AppHandle, timer: State<Timer>) {
    let mut t = timer.0.lock().unwrap();
    t.generation += 1;
    t.end = None;
    t.paused_left = None;
    clear_progress(&app);
}
