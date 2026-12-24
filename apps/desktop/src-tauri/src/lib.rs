mod antigravity_sync;
mod cursor_quota;
mod local_usage;
mod settings;

use antigravity_sync::{
    get_default_sidecar_status, install_default_sidecar, uninstall_default_sidecar,
    AntigravitySidecarStatus,
};
use cursor_quota::{fetch_cursor_quota_live, CursorQuotaResult};
use local_usage::{probe_all_local_tools, LocalToolUsage};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, State, WindowEvent};

struct AppRuntimeState {
    blur_hide_locked: AtomicBool,
    drag_offset: Mutex<Option<(f64, f64)>>,
}

#[tauri::command]
fn load_settings(app: AppHandle) -> Result<Option<Value>, String> {
    settings::read_settings_json(&app)
}

#[tauri::command]
fn save_settings(app: AppHandle, value: Value) -> Result<(), String> {
    settings::write_settings_json(&app, &value)
}

#[tauri::command(async)]
fn probe_local_ide_usage(
    custom_paths: HashMap<String, String>,
    claude_plan: Option<String>,
) -> Vec<LocalToolUsage> {
    probe_all_local_tools(&custom_paths, claude_plan.as_deref())
}

#[tauri::command]
async fn fetch_cursor_quota(session_token: String) -> CursorQuotaResult {
    fetch_cursor_quota_live(&session_token).await
}

#[tauri::command(async)]
fn get_antigravity_sidecar_status() -> AntigravitySidecarStatus {
    get_default_sidecar_status()
}

#[tauri::command]
fn install_antigravity_sidecar() -> Result<AntigravitySidecarStatus, String> {
    install_default_sidecar()
}

#[tauri::command]
fn uninstall_antigravity_sidecar() -> Result<AntigravitySidecarStatus, String> {
    uninstall_default_sidecar()
}

#[tauri::command]
fn set_blur_hide_locked(state: State<'_, AppRuntimeState>, locked: bool) {
    state.blur_hide_locked.store(locked, Ordering::SeqCst);
}

#[tauri::command]
fn minimize_main_window(window: tauri::WebviewWindow) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindowAsync, SW_MINIMIZE};
        let hwnd = window.hwnd().map_err(|err| err.to_string())?;
        // Tao 可能在最小化后按旧的可见性标记再次隐藏窗口，导致任务栏入口消失。
        // SAFETY: hwnd belongs to the live WebView receiving this command.
        unsafe { ShowWindowAsync(hwnd, SW_MINIMIZE) }
            .ok()
            .map_err(|err| err.to_string())
    }
    #[cfg(not(windows))]
    window.minimize().map_err(|err| err.to_string())
}

#[tauri::command]
fn start_window_drag(window: tauri::WebviewWindow) -> Result<(), String> {
    window.start_dragging().map_err(|e| e.to_string())
}

#[tauri::command]
fn begin_window_drag(
    window: tauri::WebviewWindow,
    state: State<'_, AppRuntimeState>,
) -> Result<(), String> {
    let win_pos = window.outer_position().map_err(|e| e.to_string())?;
    let cursor = window.cursor_position().map_err(|e| e.to_string())?;
    state.blur_hide_locked.store(true, Ordering::SeqCst);
    if let Ok(mut guard) = state.drag_offset.lock() {
        *guard = Some((cursor.x - win_pos.x as f64, cursor.y - win_pos.y as f64));
    }
    Ok(())
}

#[tauri::command]
fn update_window_drag(
    window: tauri::WebviewWindow,
    state: State<'_, AppRuntimeState>,
) -> Result<(), String> {
    let offset = state.drag_offset.lock().ok().and_then(|g| *g);
    let Some((ox, oy)) = offset else {
        return Ok(());
    };
    let cursor = window.cursor_position().map_err(|e| e.to_string())?;
    let next_x = (cursor.x - ox).round() as i32;
    let next_y = (cursor.y - oy).round() as i32;
    window
        .set_position(PhysicalPosition::new(next_x, next_y))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn end_window_drag(state: State<'_, AppRuntimeState>) {
    if let Ok(mut guard) = state.drag_offset.lock() {
        *guard = None;
    }
    state.blur_hide_locked.store(false, Ordering::SeqCst);
}

fn position_window_near_tray(win: &tauri::WebviewWindow, tray_pos: PhysicalPosition<f64>) {
    let win_size = win.outer_size().unwrap_or(tauri::PhysicalSize {
        width: 420,
        height: 640,
    });
    let margin = 12i32;

    if let Ok(Some(monitor)) = win.current_monitor() {
        let mon_pos = monitor.position();
        let mon_size = monitor.size();

        let click_x = tray_pos.x as i32;
        let click_y = tray_pos.y as i32;

        // 水平居中于托盘图标，同时夹在当前显示器工作区内
        let mut x = click_x - (win_size.width as i32) / 2;
        let min_x = mon_pos.x + margin;
        let max_x = mon_pos.x + (mon_size.width as i32) - (win_size.width as i32) - margin;
        x = x.clamp(min_x, max_x.max(min_x));

        // 判断托盘在屏幕上边缘（macOS 菜单栏）还是下边缘（Windows 任务栏）
        let mon_mid_y = mon_pos.y + (mon_size.height as i32) / 2;
        let mut y = if click_y < mon_mid_y {
            click_y + margin
        } else {
            click_y - (win_size.height as i32) - margin
        };
        let min_y = mon_pos.y + margin;
        let max_y = mon_pos.y + (mon_size.height as i32) - (win_size.height as i32) - margin;
        y = y.clamp(min_y, max_y.max(min_y));

        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
}

fn toggle_main_window(app: &AppHandle, tray_pos: Option<PhysicalPosition<f64>>) {
    if let Some(win) = app.get_webview_window("main") {
        let is_visible = win.is_visible().unwrap_or(false);
        if is_visible && !win.is_minimized().unwrap_or(false) {
            let _ = win.hide();
        } else {
            if let Some(pos) = tray_pos {
                position_window_near_tray(&win, pos);
            }
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    }
}

fn lock_instance(dir: &std::path::Path) -> std::io::Result<std::fs::File> {
    std::fs::create_dir_all(dir)?;
    let file = std::fs::File::options()
        .create(true)
        .write(true)
        .truncate(false)
        .open(dir.join("instance.lock"))?;
    file.try_lock()?;
    Ok(file)
}

#[test]
fn instance_lock_is_exclusive_until_exit() {
    let dir = tempfile::tempdir().unwrap();
    let first = lock_instance(dir.path()).unwrap();
    assert_eq!(
        lock_instance(dir.path()).unwrap_err().kind(),
        std::io::ErrorKind::WouldBlock
    );
    drop(first);
    assert!(lock_instance(dir.path()).is_ok());
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    let lock = dirs::config_dir()
        .ok_or_else(|| std::io::Error::other("Missing config directory"))
        .and_then(|dir| lock_instance(&dir.join(&context.config().identifier)));
    let _instance = match lock {
        Ok(file) => file,
        Err(err) => {
            let message = if err.kind() == std::io::ErrorKind::WouldBlock {
                "ResetDial 已在运行，请从系统托盘或菜单栏打开。".to_owned()
            } else {
                format!("无法检查 ResetDial 运行状态：{err}")
            };
            rfd::MessageDialog::new()
                .set_title("ResetDial")
                .set_description(message)
                .show();
            return;
        }
    };
    tauri::Builder::default()
        .manage(AppRuntimeState {
            // 启动初始化阶段暂挂失焦隐藏，避免 WebView2 创建期间被抢先 hide 导致 0x80070578
            blur_hide_locked: AtomicBool::new(true),
            drag_offset: Mutex::new(None),
        })
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            load_settings,
            save_settings,
            probe_local_ide_usage,
            fetch_cursor_quota,
            get_antigravity_sidecar_status,
            install_antigravity_sidecar,
            uninstall_antigravity_sidecar,
            set_blur_hide_locked,
            minimize_main_window,
            start_window_drag,
            begin_window_drag,
            update_window_drag,
            end_window_drag
        ])
        .setup(|app| {
            // macOS：隐藏 Dock 图标，成为纯粹的顶部菜单栏常驻软件
            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }

            // 应用原生毛玻璃透底材质（不支持时自动静默降级为 CSS 液态玻璃）
            if let Some(win) = app.get_webview_window("main") {
                #[cfg(target_os = "macos")]
                {
                    let _ = window_vibrancy::apply_vibrancy(
                        &win,
                        window_vibrancy::NSVisualEffectMaterial::HudWindow,
                        None,
                        Some(26.0),
                    );
                }

                // 首次启动停靠位置：macOS 靠右上角菜单栏下方，Windows 靠右下角任务栏上方
                if let Ok(Some(monitor)) = win.current_monitor() {
                    let ms = monitor.size();
                    let mp = monitor.position();
                    let ws = win.outer_size().unwrap_or(tauri::PhysicalSize {
                        width: 420,
                        height: 640,
                    });
                    let x = mp.x + (ms.width as i32) - (ws.width as i32) - 24;
                    #[cfg(target_os = "macos")]
                    let y = mp.y + 44;
                    #[cfg(not(target_os = "macos"))]
                    let y = mp.y + (ms.height as i32) - (ws.height as i32) - 72;
                    let _ = win.set_position(PhysicalPosition::new(x.max(mp.x + 12), y.max(mp.y + 12)));
                }

                // 延迟 1.5 秒待 WebView2 完全就绪后再启用失焦自动隐藏
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(1500));
                    handle
                        .state::<AppRuntimeState>()
                        .blur_hide_locked
                        .store(false, Ordering::SeqCst);
                });
            }

            // 托盘右键菜单
            let show_item = MenuItem::with_id(app, "toggle", "显示 / 隐藏 ResetDial", true, None::<&str>)?;
            let refresh_item = MenuItem::with_id(app, "refresh", "立即刷新额度数据", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出 ResetDial", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &refresh_item, &quit_item])?;

            let tray_icon = app
                .default_window_icon()
                .cloned()
                .ok_or("missing default window icon")?;

            TrayIconBuilder::with_id("main-tray")
                .icon(tray_icon)
                .tooltip("ResetDial · AI 额度与重置表盘")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => toggle_main_window(app, None),
                    "refresh" => {
                        let _ = app.emit("resetdial://refresh", ());
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        position,
                        ..
                    } = event
                    {
                        toggle_main_window(tray.app_handle(), Some(position));
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = window.hide();
            }
            WindowEvent::Focused(false) => {
                let state = window.state::<AppRuntimeState>();
                if !state.blur_hide_locked.load(Ordering::SeqCst)
                    && !window.is_minimized().unwrap_or(false)
                {
                    let _ = window.hide();
                }
            }
            _ => {}
        })
        .run(context)
        .expect("error while running ResetPulse");
}
