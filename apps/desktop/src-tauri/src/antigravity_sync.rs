use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const PLUGIN_JSON: &str = include_str!("sidecar/plugin.json");
const SIDECAR_JSON: &str = include_str!("sidecar/sidecar.json");
const SYNC_SCRIPT_MJS: &str = include_str!("sidecar/sync.mjs");
const FRESH_MAX_AGE_SECS: i64 = 180; // 超过 3 分钟未刷新即判定为同步未运行/已过期

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AntigravitySidecarStatus {
    pub installed: bool,
    pub synced: bool,
    pub sidecar_dir: Option<String>,
    pub quota_file: Option<String>,
    pub last_updated_at: Option<String>,
    pub tier_name: Option<String>,
    pub node_available: bool,
}

fn default_plugin_dir_from_home(home: &Path) -> PathBuf {
    home.join(".gemini")
        .join("config")
        .join("plugins")
        .join("resetdial-quota")
}

fn default_legacy_sidecar_dir_from_home(home: &Path) -> PathBuf {
    home.join(".gemini")
        .join("config")
        .join("sidecars")
        .join("resetdial-quota")
}

fn sidecar_subdir(plugin_dir: &Path) -> PathBuf {
    plugin_dir.join("sidecars").join("quota-sync")
}

fn default_quota_file_from_home(home: &Path) -> PathBuf {
    home.join(".resetdial").join("antigravity-quota.json")
}

fn command_runs_node(cmd: &str) -> bool {
    Command::new(cmd)
        .arg("--version")
        .output()
        .is_ok_and(|o| o.status.success())
}

/// 跨平台定位 Node.js 可执行文件：macOS GUI 应用不继承 Homebrew / nvm 的 PATH，需主动扫描常见安装位置
pub fn resolve_node_executable() -> Option<String> {
    if command_runs_node("node") {
        return Some("node".into());
    }

    #[cfg(target_os = "macos")]
    {
        let mut candidates: Vec<PathBuf> = vec![
            PathBuf::from("/opt/homebrew/bin/node"),
            PathBuf::from("/usr/local/bin/node"),
        ];
        if let Some(home) = dirs::home_dir() {
            candidates.push(home.join(".volta").join("bin").join("node"));
            candidates.push(home.join(".mise").join("shims").join("node"));
            candidates.push(home.join(".asdf").join("shims").join("node"));
            let nvm_dir = home.join(".nvm").join("versions").join("node");
            if let Ok(entries) = fs::read_dir(nvm_dir) {
                let mut versions: Vec<PathBuf> = entries
                    .flatten()
                    .map(|e| e.path().join("bin").join("node"))
                    .filter(|p| p.exists())
                    .collect();
                versions.sort();
                versions.reverse();
                candidates.extend(versions);
            }
        }
        for path in candidates {
            if path.exists() {
                let s = path.to_string_lossy().to_string();
                if command_runs_node(&s) {
                    return Some(s);
                }
            }
        }
    }

    None
}

fn check_node_available() -> bool {
    resolve_node_executable().is_some()
}

pub fn read_sidecar_status_at(plugin_dir: &Path, quota_file: &Path) -> AntigravitySidecarStatus {
    let sc_dir = sidecar_subdir(plugin_dir);
    let installed = plugin_dir.join("plugin.json").exists()
        && sc_dir.join("sidecar.json").exists()
        && sc_dir.join("sync.mjs").exists();
    let mut synced = false;
    let mut last_updated_at: Option<String> = None;
    let mut tier_name: Option<String> = None;

    if let Ok(raw) = fs::read_to_string(quota_file) {
        if let Ok(val) = serde_json::from_str::<Value>(&raw) {
            if val.get("groups").and_then(Value::as_array).is_some() {
                last_updated_at = val
                    .get("updatedAt")
                    .and_then(Value::as_str)
                    .map(String::from);
                tier_name = val
                    .get("tierName")
                    .and_then(Value::as_str)
                    .map(String::from);
                // 仅在 3 分钟内有更新才视为“同步中”，避免陈旧快照误报为活跃
                if let Some(ref iso) = last_updated_at {
                    if let Ok(dt) = DateTime::parse_from_rfc3339(iso) {
                        let age = (Utc::now() - dt.with_timezone(&Utc)).num_seconds();
                        synced = age <= FRESH_MAX_AGE_SECS;
                    }
                }
            }
        }
    }

    AntigravitySidecarStatus {
        installed,
        synced,
        sidecar_dir: Some(plugin_dir.to_string_lossy().to_string()),
        quota_file: Some(quota_file.to_string_lossy().to_string()),
        last_updated_at,
        tier_name,
        node_available: check_node_available(),
    }
}

pub fn install_sidecar_at(
    plugin_dir: &Path,
    quota_file: &Path,
) -> Result<AntigravitySidecarStatus, String> {
    let sc_dir = sidecar_subdir(plugin_dir);
    fs::create_dir_all(&sc_dir)
        .map_err(|e| format!("Failed to create sidecar directory: {e}"))?;
    if let Some(parent) = quota_file.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create resetdial data directory: {e}"))?;
    }

    let node_cmd = resolve_node_executable().unwrap_or_else(|| "node".into());
    let sidecar_content = if let Ok(mut manifest) = serde_json::from_str::<Value>(SIDECAR_JSON) {
        if let Some(obj) = manifest.as_object_mut() {
            obj.insert("command".into(), Value::String(node_cmd.clone()));
        }
        serde_json::to_string_pretty(&manifest).unwrap_or_else(|_| SIDECAR_JSON.to_string())
    } else {
        SIDECAR_JSON.to_string()
    };

    fs::write(plugin_dir.join("plugin.json"), PLUGIN_JSON)
        .map_err(|e| format!("Failed to write plugin.json: {e}"))?;
    fs::write(sc_dir.join("sidecar.json"), sidecar_content)
        .map_err(|e| format!("Failed to write sidecar.json: {e}"))?;
    fs::write(sc_dir.join("sync.mjs"), SYNC_SCRIPT_MJS)
        .map_err(|e| format!("Failed to write sync.mjs: {e}"))?;

    // 如果当前进程环境本身带有 Antigravity 注入变量，隔离输出目录并执行一次立即同步
    if std::env::var("ANTIGRAVITY_LS_ADDRESS").is_ok()
        && std::env::var("ANTIGRAVITY_CSRF_TOKEN").is_ok()
    {
        if let Some(parent) = quota_file.parent() {
            let _ = Command::new(&node_cmd)
                .arg(sc_dir.join("sync.mjs"))
                .arg("--once")
                .env("RESETDIAL_ANTIGRAVITY_DIR", parent)
                .output();
        }
    }

    Ok(read_sidecar_status_at(plugin_dir, quota_file))
}

pub fn uninstall_sidecar_at(
    plugin_dir: &Path,
    quota_file: &Path,
) -> Result<AntigravitySidecarStatus, String> {
    if plugin_dir.exists() {
        fs::remove_dir_all(plugin_dir)
            .map_err(|e| format!("Failed to remove plugin directory: {e}"))?;
    }
    if quota_file.exists() {
        let _ = fs::remove_file(quota_file);
    }
    Ok(read_sidecar_status_at(plugin_dir, quota_file))
}

pub fn get_default_sidecar_status() -> AntigravitySidecarStatus {
    let Some(home) = dirs::home_dir() else {
        return AntigravitySidecarStatus {
            installed: false,
            synced: false,
            sidecar_dir: None,
            quota_file: None,
            last_updated_at: None,
            tier_name: None,
            node_available: check_node_available(),
        };
    };
    read_sidecar_status_at(
        &default_plugin_dir_from_home(&home),
        &default_quota_file_from_home(&home),
    )
}

pub fn install_default_sidecar() -> Result<AntigravitySidecarStatus, String> {
    let home = dirs::home_dir().ok_or_else(|| "Unable to resolve user home directory".to_string())?;
    // 顺手清理早期版本写入的 ~/.gemini/config/sidecars/resetdial-quota，避免重复
    let legacy = default_legacy_sidecar_dir_from_home(&home);
    if legacy.exists() {
        let _ = fs::remove_dir_all(&legacy);
    }
    install_sidecar_at(
        &default_plugin_dir_from_home(&home),
        &default_quota_file_from_home(&home),
    )
}

pub fn uninstall_default_sidecar() -> Result<AntigravitySidecarStatus, String> {
    let home = dirs::home_dir().ok_or_else(|| "Unable to resolve user home directory".to_string())?;
    let legacy = default_legacy_sidecar_dir_from_home(&home);
    if legacy.exists() {
        let _ = fs::remove_dir_all(&legacy);
    }
    uninstall_sidecar_at(
        &default_plugin_dir_from_home(&home),
        &default_quota_file_from_home(&home),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn install_and_uninstall_sidecar_lifecycle_works() {
        let dir = tempdir().unwrap();
        let plugin_dir = dir.path().join("plugin");
        let quota_file = dir.path().join("data").join("antigravity-quota.json");

        let before = read_sidecar_status_at(&plugin_dir, &quota_file);
        assert!(!before.installed);
        assert!(!before.synced);

        let after_install = install_sidecar_at(&plugin_dir, &quota_file).unwrap();
        assert!(after_install.installed);
        assert!(plugin_dir.join("plugin.json").exists());
        assert!(sidecar_subdir(&plugin_dir).join("sidecar.json").exists());
        assert!(sidecar_subdir(&plugin_dir).join("sync.mjs").exists());

        // 写入当前新鲜快照后状态应自动变为 synced = true
        let fresh_json = serde_json::json!({
            "schemaVersion": 1,
            "updatedAt": Utc::now().to_rfc3339(),
            "tierName": "Google AI Pro",
            "groups": []
        });
        fs::write(&quota_file, serde_json::to_string(&fresh_json).unwrap()).unwrap();
        let synced = read_sidecar_status_at(&plugin_dir, &quota_file);
        assert!(synced.installed);
        assert!(synced.synced);
        assert_eq!(synced.tier_name.as_deref(), Some("Google AI Pro"));

        let after_uninstall = uninstall_sidecar_at(&plugin_dir, &quota_file).unwrap();
        assert!(!after_uninstall.installed);
        assert!(!after_uninstall.synced);
    }
}
