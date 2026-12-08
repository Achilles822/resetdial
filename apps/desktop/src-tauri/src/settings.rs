use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn settings_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("failed to resolve app_config_dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("failed to create config dir: {e}"))?;
    Ok(dir.join("settings.json"))
}

pub fn read_settings_json(app: &AppHandle) -> Result<Option<Value>, String> {
    let path = settings_file_path(app)?;
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path).map_err(|e| format!("read settings failed: {e}"))?;
    let val: Value = serde_json::from_str(&content).map_err(|e| format!("parse settings failed: {e}"))?;
    Ok(Some(val))
}

pub fn write_settings_json(app: &AppHandle, value: &Value) -> Result<(), String> {
    let path = settings_file_path(app)?;
    let pretty =
        serde_json::to_string_pretty(value).map_err(|e| format!("serialize settings failed: {e}"))?;
    fs::write(&path, pretty).map_err(|e| format!("write settings failed: {e}"))?;
    Ok(())
}
