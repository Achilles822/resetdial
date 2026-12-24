use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::time::SystemTime;
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalDiagnostics {
    pub scanned_files: usize,
    pub matched_entries: usize,
    pub deduped_entries: usize,
    pub detected_plan: Option<String>,
    pub account_hint: Option<String>,
    pub missing_fields: Vec<String>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalPoolUsage {
    pub h5_remaining_pct: Option<f64>,
    pub h5_reset_at: Option<String>,
    pub weekly_remaining_pct: Option<f64>,
    pub weekly_reset_at: Option<String>,
    pub tokens_5h: u64,
    pub tokens_weekly: u64,
    pub last_event_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalToolUsage {
    pub provider: String,
    pub tool_name: String,
    pub detected: bool,
    pub accuracy: String, // "exact" | "estimated" | "unlinked"
    pub resolved_path: Option<String>,
    pub path_source: String, // "custom" | "env" | "default" | "none"
    pub h5_remaining_pct: Option<f64>,
    pub h5_reset_at: Option<String>,
    pub weekly_remaining_pct: Option<f64>,
    pub weekly_reset_at: Option<String>,
    pub tokens_5h: u64,
    pub tokens_weekly: u64,
    pub files_scanned: usize,
    pub last_event_at: Option<String>,
    #[serde(default)]
    pub pools: HashMap<String, LocalPoolUsage>,
    pub diagnostics: Option<LocalDiagnostics>,
}

fn round_pct_1dp(pct: f64) -> f64 {
    (pct.clamp(0.0, 100.0) * 10.0).round() / 10.0
}

fn value_as_i64(val: &Value) -> Option<i64> {
    val.as_i64().or_else(|| val.as_f64().map(|f| f.round() as i64))
}

/// 三级路径解析优先级：custom > env_var > OS 默认固定路径
pub fn resolve_tool_dir(
    custom_path: Option<&str>,
    env_var_name: &str,
    default_rel_segments: &[&str],
    sub_dir_if_root: Option<&str>,
) -> (Option<PathBuf>, &'static str) {
    if let Some(custom) = custom_path.map(str::trim).filter(|s| !s.is_empty()) {
        let p = PathBuf::from(custom);
        return (Some(p), "custom");
    }

    if let Ok(env_val) = std::env::var(env_var_name) {
        let trimmed = env_val.trim();
        if !trimmed.is_empty() {
            let mut p = PathBuf::from(trimmed);
            if let Some(sub) = sub_dir_if_root {
                let candidate = p.join(sub);
                if candidate.exists() {
                    p = candidate;
                }
            }
            if p.exists() {
                return (Some(p), "env");
            }
        }
    }

    if let Some(mut home) = dirs::home_dir() {
        for seg in default_rel_segments {
            home.push(seg);
        }
        if home.exists() {
            return (Some(home), "default");
        }
    }

    (None, "none")
}

fn collect_recent_jsonl(root: &Path, max_age_days: i64) -> Vec<PathBuf> {
    if !root.exists() {
        return Vec::new();
    }
    let cutoff = SystemTime::now()
        .checked_sub(std::time::Duration::from_secs(
            (max_age_days.max(1) as u64) * 86400,
        ))
        .unwrap_or(SystemTime::UNIX_EPOCH);

    let mut files = Vec::new();
    for entry in WalkDir::new(root).max_depth(6).into_iter().flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if path.extension().and_then(|s| s.to_str()) != Some("jsonl") {
            continue;
        }
        if let Ok(meta) = entry.metadata() {
            if let Ok(modified) = meta.modified() {
                if modified >= cutoff {
                    files.push(path.to_path_buf());
                }
            }
        }
    }
    files
}

fn parse_timestamp(val: &Value) -> Option<DateTime<Utc>> {
    if let Some(s) = val.as_str() {
        if let Ok(dt) = DateTime::parse_from_rfc3339(s) {
            return Some(dt.with_timezone(&Utc));
        }
    }
    if let Some(ts) = value_as_i64(val) {
        if ts > 10_000_000_000 {
            return DateTime::from_timestamp_millis(ts);
        }
        return DateTime::from_timestamp(ts, 0);
    }
    None
}

struct TokenBreakdown {
    input: u64,
    output: u64,
    cache_read: u64,
    cache_create: u64,
    raw_total: u64,
}

impl TokenBreakdown {
    fn weighted_claude_units(&self, is_opus: bool) -> f64 {
        let base = (self.input as f64)
            + (self.output as f64) * 5.0
            + (self.cache_create as f64) * 1.25
            + (self.cache_read as f64) * 0.1;
        if is_opus {
            base * 3.0
        } else {
            base
        }
    }
}

fn extract_token_breakdown(obj: &Value) -> TokenBreakdown {
    let input = obj
        .get("input_tokens")
        .or_else(|| obj.get("inputTokens"))
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let output = obj
        .get("output_tokens")
        .or_else(|| obj.get("outputTokens"))
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let cache_read = obj
        .get("cache_read_input_tokens")
        .or_else(|| obj.get("cached_input_tokens"))
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let cache_create = obj
        .get("cache_creation_input_tokens")
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let total = obj
        .get("total_tokens")
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let summed = input + output + cache_read + cache_create;
    TokenBreakdown {
        input,
        output,
        cache_read,
        cache_create,
        raw_total: if summed > 0 { summed } else { total },
    }
}

fn unlinked_usage(
    provider: &str,
    tool_name: &str,
    detected: bool,
    resolved_path: Option<String>,
    path_source: &str,
    scanned_files: usize,
    missing_fields: Vec<String>,
    note: &str,
) -> LocalToolUsage {
    LocalToolUsage {
        provider: provider.into(),
        tool_name: tool_name.into(),
        detected,
        accuracy: "unlinked".into(),
        resolved_path,
        path_source: path_source.into(),
        h5_remaining_pct: None,
        h5_reset_at: None,
        weekly_remaining_pct: None,
        weekly_reset_at: None,
        tokens_5h: 0,
        tokens_weekly: 0,
        files_scanned: scanned_files,
        last_event_at: None,
        pools: HashMap::new(),
        diagnostics: Some(LocalDiagnostics {
            scanned_files,
            matched_entries: 0,
            deduped_entries: 0,
            detected_plan: None,
            account_hint: None,
            missing_fields,
            note: note.into(),
        }),
    }
}

/// 解析 ResetDial 自研 Antigravity 官方 Sidecar 输出的本地额度快照（~/.resetdial/antigravity-quota.json）
pub fn scan_antigravity_sync_dir(
    root: &Path,
    path_source: &str,
    now: DateTime<Utc>,
) -> LocalToolUsage {
    let (base_dir, quota_path) = if root.is_file() {
        (root.parent().unwrap_or(root), root.to_path_buf())
    } else {
        (root, root.join("antigravity-quota.json"))
    };
    let resolved_str = Some(base_dir.to_string_lossy().to_string());

    if !quota_path.exists() {
        return unlinked_usage(
            "antigravity",
            "Antigravity",
            false,
            resolved_str,
            path_source,
            0,
            vec!["antigravity-quota.json".into()],
            "ResetDial Antigravity sidecar snapshot not found — install syncer in settings",
        );
    }

    let raw = match fs::read_to_string(&quota_path) {
        Ok(s) => s,
        Err(_) => {
            return unlinked_usage(
                "antigravity",
                "Antigravity",
                true,
                resolved_str,
                path_source,
                0,
                vec!["readable antigravity-quota.json".into()],
                "Failed to read antigravity-quota.json",
            );
        }
    };

    let Ok(val) = serde_json::from_str::<Value>(&raw) else {
        return unlinked_usage(
            "antigravity",
            "Antigravity",
            true,
            resolved_str,
            path_source,
            1,
            vec!["valid JSON object".into()],
            "antigravity-quota.json is malformed",
        );
    };

    let Some(groups) = val.get("groups").and_then(Value::as_array) else {
        return unlinked_usage(
            "antigravity",
            "Antigravity",
            true,
            resolved_str,
            path_source,
            1,
            vec!["groups[]".into()],
            "antigravity-quota.json missing groups array",
        );
    };

    let updated_at = val
        .get("updatedAt")
        .and_then(Value::as_str)
        .map(String::from);
    let tier_name = val
        .get("tierName")
        .and_then(Value::as_str)
        .map(String::from);
    let account_hint = val
        .get("accountHint")
        .and_then(Value::as_str)
        .map(String::from);

    let mut pools: HashMap<String, LocalPoolUsage> = HashMap::new();
    let mut matched_entries: usize = 0;

    for g in groups {
        let Some(pool_id) = g.get("poolId").and_then(Value::as_str) else {
            continue;
        };
        matched_entries += 1;

        let mut h5_pct = g
            .get("h5RemainingPct")
            .and_then(Value::as_f64)
            .map(round_pct_1dp);
        let mut h5_reset = g.get("h5ResetAt").and_then(Value::as_str).map(String::from);
        if let Some(ref iso) = h5_reset {
            if let Ok(dt) = DateTime::parse_from_rfc3339(iso) {
                if dt.with_timezone(&Utc) <= now {
                    h5_pct = Some(100.0);
                    h5_reset = None;
                }
            }
        }

        let mut wk_pct = g
            .get("weeklyRemainingPct")
            .and_then(Value::as_f64)
            .map(round_pct_1dp);
        let mut wk_reset = g
            .get("weeklyResetAt")
            .and_then(Value::as_str)
            .map(String::from);
        if let Some(ref iso) = wk_reset {
            if let Ok(dt) = DateTime::parse_from_rfc3339(iso) {
                if dt.with_timezone(&Utc) <= now {
                    wk_pct = Some(100.0);
                    wk_reset = None;
                }
            }
        }

        pools.insert(
            pool_id.to_string(),
            LocalPoolUsage {
                h5_remaining_pct: h5_pct,
                h5_reset_at: h5_reset,
                weekly_remaining_pct: wk_pct,
                weekly_reset_at: wk_reset,
                tokens_5h: 0,
                tokens_weekly: 0,
                last_event_at: updated_at.clone(),
            },
        );
    }

    if matched_entries == 0 {
        return unlinked_usage(
            "antigravity",
            "Antigravity",
            true,
            resolved_str,
            path_source,
            1,
            vec!["groups[].poolId".into()],
            "No valid quota pools in antigravity-quota.json",
        );
    }

    let primary = pools.get("gemini").cloned();
    LocalToolUsage {
        provider: "antigravity".into(),
        tool_name: "Antigravity".into(),
        detected: true,
        accuracy: "exact".into(),
        resolved_path: resolved_str,
        path_source: path_source.into(),
        h5_remaining_pct: primary.as_ref().and_then(|p| p.h5_remaining_pct),
        h5_reset_at: primary.as_ref().and_then(|p| p.h5_reset_at.clone()),
        weekly_remaining_pct: primary.as_ref().and_then(|p| p.weekly_remaining_pct),
        weekly_reset_at: primary.as_ref().and_then(|p| p.weekly_reset_at.clone()),
        tokens_5h: 0,
        tokens_weekly: 0,
        files_scanned: 1,
        last_event_at: updated_at,
        pools,
        diagnostics: Some(LocalDiagnostics {
            scanned_files: 1,
            matched_entries,
            deduped_entries: 0,
            detected_plan: tier_name,
            account_hint,
            missing_fields: Vec::new(),
            note: "Synced via ResetDial Antigravity Sidecar".into(),
        }),
    }
}

/// 解析 Codex CLI 本地只读会话日志（~/.codex/sessions/**/rollout-*.jsonl）
/// 对齐 openai/codex 上游 event_msg(token_count) 的 payload.rate_limits 协议结构
pub fn scan_codex_dir(root: &Path, path_source: &str, now: DateTime<Utc>) -> LocalToolUsage {
    let resolved_str = Some(root.to_string_lossy().to_string());
    if !root.exists() {
        return unlinked_usage(
            "codex",
            "Codex CLI",
            false,
            resolved_str,
            path_source,
            0,
            vec!["~/.codex/sessions".into()],
            "Codex sessions directory not found",
        );
    }

    let files = collect_recent_jsonl(root, 8);
    if files.is_empty() {
        return unlinked_usage(
            "codex",
            "Codex CLI",
            true,
            resolved_str,
            path_source,
            0,
            vec!["rollout-*.jsonl".into()],
            "Directory found, but no recent Codex session logs (sign in and run Codex once)",
        );
    }

    let win_5h = now - Duration::hours(5);
    let win_7d = now - Duration::days(7);

    let mut tokens_5h: u64 = 0;
    let mut tokens_weekly: u64 = 0;
    let mut latest_event: Option<DateTime<Utc>> = None;
    let mut matched_rl_entries: usize = 0;
    // 优先级元组：(是否为 codex 主池, 时间戳)，防止辅助 sub-limit 覆盖主池
    let mut best_rl_key: Option<(bool, DateTime<Utc>)> = None;
    let mut h5_remaining: Option<f64> = None;
    let mut h5_reset_dt: Option<DateTime<Utc>> = None;
    let mut wk_remaining: Option<f64> = None;
    let mut wk_reset_dt: Option<DateTime<Utc>> = None;
    let mut detected_plan: Option<String> = None;

    for file_path in &files {
        let Ok(file) = File::open(file_path) else {
            continue;
        };
        let reader = BufReader::new(file);
        for line in reader.lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let Ok(v) = serde_json::from_str::<Value>(trimmed) else {
                continue;
            };

            let ts = v
                .get("timestamp")
                .and_then(parse_timestamp)
                .or_else(|| v.pointer("/payload/timestamp").and_then(parse_timestamp));

            if let Some(t) = ts {
                if latest_event.is_none_or(|prev| t > prev) {
                    latest_event = Some(t);
                }
            }

            let rl = v
                .pointer("/payload/rate_limits")
                .or_else(|| v.get("rate_limits"));
            if let Some(rl_obj) = rl.and_then(Value::as_object) {
                matched_rl_entries += 1;
                let limit_id = rl_obj.get("limit_id").and_then(Value::as_str);
                let is_primary_codex = limit_id.is_none_or(|id| id.eq_ignore_ascii_case("codex"));
                let candidate_key = (is_primary_codex, ts.unwrap_or(now));

                if best_rl_key.is_none_or(|prev| candidate_key >= prev) {
                    best_rl_key = Some(candidate_key);
                    if let Some(plan) = rl_obj.get("plan_type").and_then(Value::as_str) {
                        if !plan.trim().is_empty() {
                            detected_plan = Some(plan.trim().to_string());
                        }
                    }

                    let mut next_h5_rem: Option<f64> = None;
                    let mut next_h5_reset: Option<DateTime<Utc>> = None;
                    let mut next_wk_rem: Option<f64> = None;
                    let mut next_wk_reset: Option<DateTime<Utc>> = None;

                    for (slot_name, default_is_5h) in [("primary", true), ("secondary", false)] {
                        let Some(slot) = rl_obj.get(slot_name).and_then(Value::as_object) else {
                            continue;
                        };
                        let win_mins = slot.get("window_minutes").and_then(value_as_i64);
                        let is_5h = match win_mins {
                            Some(m) if m <= 600 => true,
                            Some(m) if m >= 1440 => false,
                            _ => default_is_5h,
                        };
                        let rem = slot
                            .get("used_percent")
                            .and_then(Value::as_f64)
                            .map(|u| round_pct_1dp(100.0 - u));
                        let reset_dt = slot.get("resets_at").and_then(parse_timestamp);

                        if is_5h {
                            if rem.is_some() {
                                next_h5_rem = rem;
                            }
                            if reset_dt.is_some() {
                                next_h5_reset = reset_dt;
                            }
                        } else {
                            if rem.is_some() {
                                next_wk_rem = rem;
                            }
                            if reset_dt.is_some() {
                                next_wk_reset = reset_dt;
                            }
                        }
                    }

                    if next_h5_rem.is_some() || next_wk_rem.is_some() {
                        h5_remaining = next_h5_rem;
                        h5_reset_dt = next_h5_reset;
                        wk_remaining = next_wk_rem;
                        wk_reset_dt = next_wk_reset;
                    }
                }
            }

            // 仅累加单轮增量 last_token_usage，避免重复累加 session 级 total_token_usage
            let usage_node = v
                .pointer("/payload/info/last_token_usage")
                .or_else(|| v.pointer("/payload/usage"))
                .or_else(|| v.get("usage"));
            if let (Some(u), Some(t)) = (usage_node, ts) {
                let tok = extract_token_breakdown(u).raw_total;
                if tok > 0 && t >= win_7d {
                    tokens_weekly = tokens_weekly.saturating_add(tok);
                    if t >= win_5h {
                        tokens_5h = tokens_5h.saturating_add(tok);
                    }
                }
            }
        }
    }

    if matched_rl_entries == 0 {
        return unlinked_usage(
            "codex",
            "Codex CLI",
            true,
            resolved_str,
            path_source,
            files.len(),
            vec!["payload.rate_limits".into()],
            "Scanned session logs, but no rate_limits snapshot found",
        );
    }

    if let Some(dt) = h5_reset_dt {
        if dt <= now {
            h5_remaining = Some(100.0);
            h5_reset_dt = None;
        }
    }
    if let Some(dt) = wk_reset_dt {
        if dt <= now {
            wk_remaining = Some(100.0);
            wk_reset_dt = None;
        }
    }

    let h5_reset = h5_reset_dt.map(|d| d.to_rfc3339());
    let wk_reset = wk_reset_dt.map(|d| d.to_rfc3339());

    LocalToolUsage {
        provider: "codex".into(),
        tool_name: "Codex CLI".into(),
        detected: true,
        accuracy: "exact".into(),
        resolved_path: resolved_str,
        path_source: path_source.into(),
        h5_remaining_pct: h5_remaining,
        h5_reset_at: h5_reset,
        weekly_remaining_pct: wk_remaining,
        weekly_reset_at: wk_reset,
        tokens_5h,
        tokens_weekly,
        files_scanned: files.len(),
        last_event_at: latest_event.map(|t| t.to_rfc3339()),
        pools: HashMap::new(),
        diagnostics: Some(LocalDiagnostics {
            scanned_files: files.len(),
            matched_entries: matched_rl_entries,
            deduped_entries: 0,
            detected_plan,
            account_hint: None,
            missing_fields: Vec::new(),
            note: "Synced from Codex server rate_limits snapshot".into(),
        }),
    }
}

struct ClaudeMsgRecord {
    ts: DateTime<Utc>,
    is_opus: bool,
    raw_tokens: u64,
    weighted_units: f64,
    output_tokens: u64,
}

fn claude_plan_multiplier(plan_tier: &str) -> (f64, &'static str) {
    match plan_tier.trim().to_ascii_lowercase().as_str() {
        "max5" | "max_5x" => (5.0, "Max 5x"),
        "max20" | "max_20x" => (20.0, "Max 20x"),
        _ => (1.0, "Pro"),
    }
}

/// 解析 Claude Code 本地只读会话日志（~/.claude/projects/**/*.jsonl）
/// 对齐 ccusage 去重规则（按 message.id + requestId 去重流式分片）与权重估算，且明确标为 estimated
pub fn scan_claude_dir(
    root: &Path,
    path_source: &str,
    now: DateTime<Utc>,
    plan_tier: &str,
) -> LocalToolUsage {
    let resolved_str = Some(root.to_string_lossy().to_string());
    if !root.exists() {
        return unlinked_usage(
            "claude",
            "Claude Code",
            false,
            resolved_str,
            path_source,
            0,
            vec!["~/.claude/projects".into()],
            "Claude Code projects directory not found",
        );
    }

    let files = collect_recent_jsonl(root, 8);
    if files.is_empty() {
        return unlinked_usage(
            "claude",
            "Claude Code",
            true,
            resolved_str,
            path_source,
            0,
            vec!["*.jsonl".into()],
            "Directory found, but no recent Claude Code JSONL logs",
        );
    }

    let win_5h = now - Duration::hours(5);
    let win_7d = now - Duration::days(7);

    let mut deduped: HashMap<String, ClaudeMsgRecord> = HashMap::new();
    let mut standalone: Vec<ClaudeMsgRecord> = Vec::new();
    let mut raw_matched_lines: usize = 0;
    let mut dedup_dropped: usize = 0;
    let mut latest_event: Option<DateTime<Utc>> = None;

    for file_path in &files {
        let Ok(file) = File::open(file_path) else {
            continue;
        };
        let reader = BufReader::new(file);
        for line in reader.lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let Ok(v) = serde_json::from_str::<Value>(trimmed) else {
                continue;
            };

            let Some(ts) = v.get("timestamp").and_then(parse_timestamp) else {
                continue;
            };
            if latest_event.is_none_or(|prev| ts > prev) {
                latest_event = Some(ts);
            }

            let Some(usage_node) = v.pointer("/message/usage").or_else(|| v.get("usage")) else {
                continue;
            };
            let breakdown = extract_token_breakdown(usage_node);
            if breakdown.raw_total == 0 {
                continue;
            }

            raw_matched_lines += 1;
            let model_name = v
                .pointer("/message/model")
                .or_else(|| v.get("model"))
                .and_then(Value::as_str)
                .unwrap_or("");
            let is_opus = model_name.to_ascii_lowercase().contains("opus");

            let record = ClaudeMsgRecord {
                ts,
                is_opus,
                raw_tokens: breakdown.raw_total,
                weighted_units: breakdown.weighted_claude_units(is_opus),
                output_tokens: breakdown.output,
            };

            let msg_id = v.pointer("/message/id").and_then(Value::as_str);
            let req_id = v
                .get("requestId")
                .or_else(|| v.get("request_id"))
                .and_then(Value::as_str);

            if msg_id.is_some() || req_id.is_some() {
                let key = format!("{}:{}", msg_id.unwrap_or(""), req_id.unwrap_or(""));
                match deduped.get_mut(&key) {
                    None => {
                        deduped.insert(key, record);
                    }
                    Some(prev) => {
                        dedup_dropped += 1;
                        // 流式分片保留 output_tokens 更高或时间更新的最终块
                        if (record.output_tokens, record.ts) >= (prev.output_tokens, prev.ts) {
                            *prev = record;
                        }
                    }
                }
            } else {
                standalone.push(record);
            }
        }
    }

    let unique_records: Vec<ClaudeMsgRecord> = deduped.into_values().chain(standalone).collect();
    if unique_records.is_empty() {
        return unlinked_usage(
            "claude",
            "Claude Code",
            true,
            resolved_str,
            path_source,
            files.len(),
            vec!["assistant message.usage".into()],
            "Scanned JSONL files, but found no assistant usage entries",
        );
    }

    let mut tokens_5h: u64 = 0;
    let mut tokens_weekly: u64 = 0;
    let mut weighted_5h: f64 = 0.0;
    let mut weighted_weekly: f64 = 0.0;
    let mut opus_weighted_5h: f64 = 0.0;
    let mut opus_weighted_wk: f64 = 0.0;
    let mut opus_tokens_5h: u64 = 0;
    let mut opus_tokens_wk: u64 = 0;
    let mut earliest_5h: Option<DateTime<Utc>> = None;
    let mut earliest_7d: Option<DateTime<Utc>> = None;
    let mut earliest_opus_5h: Option<DateTime<Utc>> = None;
    let mut earliest_opus_7d: Option<DateTime<Utc>> = None;

    for rec in &unique_records {
        if rec.ts < win_7d {
            continue;
        }
        tokens_weekly = tokens_weekly.saturating_add(rec.raw_tokens);
        weighted_weekly += rec.weighted_units;
        if earliest_7d.is_none_or(|prev| rec.ts < prev) {
            earliest_7d = Some(rec.ts);
        }
        if rec.is_opus {
            opus_tokens_wk = opus_tokens_wk.saturating_add(rec.raw_tokens);
            opus_weighted_wk += rec.weighted_units;
            if earliest_opus_7d.is_none_or(|prev| rec.ts < prev) {
                earliest_opus_7d = Some(rec.ts);
            }
        }
        if rec.ts >= win_5h {
            tokens_5h = tokens_5h.saturating_add(rec.raw_tokens);
            weighted_5h += rec.weighted_units;
            if earliest_5h.is_none_or(|prev| rec.ts < prev) {
                earliest_5h = Some(rec.ts);
            }
            if rec.is_opus {
                opus_tokens_5h = opus_tokens_5h.saturating_add(rec.raw_tokens);
                opus_weighted_5h += rec.weighted_units;
                if earliest_opus_5h.is_none_or(|prev| rec.ts < prev) {
                    earliest_opus_5h = Some(rec.ts);
                }
            }
        }
    }

    let (mult, plan_label) = claude_plan_multiplier(plan_tier);
    // 社区经验加权基线（Pro ≈ 1.5M 加权 5h / 15M 加权周，Max 5x/20x 按倍率缩放）
    let cap_5h = 1_500_000.0 * mult;
    let cap_wk = 15_000_000.0 * mult;

    let h5_pct = round_pct_1dp(100.0 - (weighted_5h / cap_5h) * 100.0);
    let wk_pct = round_pct_1dp(100.0 - (weighted_weekly / cap_wk) * 100.0);
    let opus_h5_pct = round_pct_1dp(100.0 - (opus_weighted_5h / (cap_5h * 0.6)) * 100.0);
    let opus_wk_pct = round_pct_1dp(100.0 - (opus_weighted_wk / (cap_wk * 0.6)) * 100.0);

    let last_iso = latest_event.map(|t| t.to_rfc3339());
    let h5_reset = earliest_5h.map(|t| (t + Duration::hours(5)).to_rfc3339());
    let wk_reset = earliest_7d.map(|t| (t + Duration::days(7)).to_rfc3339());

    let mut pools = HashMap::new();
    pools.insert(
        "sonnet".into(),
        LocalPoolUsage {
            h5_remaining_pct: Some(h5_pct),
            h5_reset_at: h5_reset.clone(),
            weekly_remaining_pct: Some(wk_pct),
            weekly_reset_at: wk_reset.clone(),
            tokens_5h,
            tokens_weekly,
            last_event_at: last_iso.clone(),
        },
    );
    pools.insert(
        "opus".into(),
        LocalPoolUsage {
            h5_remaining_pct: Some(opus_h5_pct),
            h5_reset_at: earliest_opus_5h
                .or(earliest_5h)
                .map(|t| (t + Duration::hours(5)).to_rfc3339()),
            weekly_remaining_pct: Some(opus_wk_pct),
            weekly_reset_at: earliest_opus_7d
                .or(earliest_7d)
                .map(|t| (t + Duration::days(7)).to_rfc3339()),
            tokens_5h: opus_tokens_5h,
            tokens_weekly: opus_tokens_wk,
            last_event_at: last_iso.clone(),
        },
    );

    LocalToolUsage {
        provider: "claude".into(),
        tool_name: "Claude Code".into(),
        detected: true,
        accuracy: "estimated".into(),
        resolved_path: resolved_str,
        path_source: path_source.into(),
        h5_remaining_pct: Some(h5_pct),
        h5_reset_at: h5_reset,
        weekly_remaining_pct: Some(wk_pct),
        weekly_reset_at: wk_reset,
        tokens_5h,
        tokens_weekly,
        files_scanned: files.len(),
        last_event_at: last_iso,
        pools,
        diagnostics: Some(LocalDiagnostics {
            scanned_files: files.len(),
            matched_entries: raw_matched_lines,
            deduped_entries: dedup_dropped,
            detected_plan: Some(plan_label.into()),
            account_hint: None,
            missing_fields: vec!["official_remaining_pct (not logged by Claude Code)".into()],
            note: format!(
                "Estimated via weighted deduplicated tokens ({plan_label} baseline)"
            ),
        }),
    }
}

pub fn probe_all_local_tools(
    custom_paths: &HashMap<String, String>,
    claude_plan: Option<&str>,
) -> Vec<LocalToolUsage> {
    let now = Utc::now();
    let tier = claude_plan.unwrap_or("pro");

    let (agy_dir, agy_src) = resolve_tool_dir(
        custom_paths.get("antigravity").map(String::as_str),
        "RESETDIAL_ANTIGRAVITY_DIR",
        &[".resetdial"],
        None,
    );
    let agy_usage = match agy_dir {
        Some(p) => scan_antigravity_sync_dir(&p, agy_src, now),
        None => unlinked_usage(
            "antigravity",
            "Antigravity",
            false,
            None,
            "none",
            0,
            vec!["~/.resetdial/antigravity-quota.json".into()],
            "ResetDial Antigravity sidecar not installed yet",
        ),
    };

    let (codex_dir, codex_src) = resolve_tool_dir(
        custom_paths.get("codex").map(String::as_str),
        "CODEX_HOME",
        &[".codex", "sessions"],
        Some("sessions"),
    );
    let codex_usage = match codex_dir {
        Some(p) => scan_codex_dir(&p, codex_src, now),
        None => unlinked_usage(
            "codex",
            "Codex CLI",
            false,
            None,
            "none",
            0,
            vec!["~/.codex/sessions".into()],
            "Codex sessions directory not found",
        ),
    };

    let (mut claude_dir, mut claude_src) = resolve_tool_dir(
        custom_paths.get("claude").map(String::as_str),
        "CLAUDE_CONFIG_DIR",
        &[".claude", "projects"],
        Some("projects"),
    );
    // macOS / Linux XDG 回退：~/.config/claude/projects
    if claude_dir.is_none() {
        if let Some(home) = dirs::home_dir() {
            let xdg_claude = home.join(".config").join("claude").join("projects");
            if xdg_claude.exists() {
                claude_dir = Some(xdg_claude);
                claude_src = "default";
            }
        }
    }
    let claude_usage = match claude_dir {
        Some(p) => scan_claude_dir(&p, claude_src, now, tier),
        None => unlinked_usage(
            "claude",
            "Claude Code",
            false,
            None,
            "none",
            0,
            vec!["~/.claude/projects".into()],
            "Claude Code projects directory not found",
        ),
    };

    vec![agy_usage, codex_usage, claude_usage]
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::tempdir;

    const CODEX_GOLDEN: &str = include_str!("fixtures/codex_rollout_v2.jsonl");
    const CLAUDE_GOLDEN: &str = include_str!("fixtures/claude_code_streaming.jsonl");
    const AGY_SYNC_GOLDEN: &str = include_str!("fixtures/resetdial_antigravity_quota.json");

    #[test]
    fn custom_path_takes_priority_over_env_and_default() {
        let dir = tempdir().unwrap();
        let custom = dir.path().to_string_lossy().to_string();
        let (resolved, source) = resolve_tool_dir(
            Some(&custom),
            "NON_EXISTENT_ENV_FOR_TEST",
            &[".codex", "sessions"],
            Some("sessions"),
        );
        assert_eq!(source, "custom");
        assert_eq!(resolved.unwrap(), dir.path());
    }

    #[test]
    fn codex_golden_fixture_prefers_codex_limit_id_and_extracts_plan() {
        let dir = tempdir().unwrap();
        let now = DateTime::parse_from_rfc3339("2026-12-08T01:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        fs::write(dir.path().join("rollout-2026-12-08.jsonl"), CODEX_GOLDEN).unwrap();

        let res = scan_codex_dir(dir.path(), "custom", now);
        assert!(res.detected);
        assert_eq!(res.accuracy, "exact");
        assert_eq!(res.files_scanned, 1);
        // 忽略 limit_id = auxiliary_search (99% used)，保留 codex 主池 35.5% used -> 64.5% remaining
        assert_eq!(res.h5_remaining_pct, Some(64.5));
        assert_eq!(res.weekly_remaining_pct, Some(78.0));
        assert_eq!(res.tokens_5h, 3000);
        let diag = res.diagnostics.expect("diagnostics present");
        assert_eq!(diag.detected_plan.as_deref(), Some("pro"));
        assert_eq!(diag.matched_entries, 2);
    }

    #[test]
    fn codex_weekly_only_replaces_old_windows_without_inventing_a_reset() {
        let dir = tempdir().unwrap();
        let now = DateTime::parse_from_rfc3339("2026-12-08T01:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let weekly = r#"{"timestamp":"2026-12-08T00:15:00Z","payload":{"rate_limits":{"limit_id":"codex","primary":{"window_minutes":10080,"used_percent":1,"resets_at":1798643196},"secondary":null}}}"#;
        fs::write(
            dir.path().join("rollout-test.jsonl"),
            format!("{CODEX_GOLDEN}\n{weekly}"),
        )
        .unwrap();
        let usage = scan_codex_dir(dir.path(), "custom", now);
        assert_eq!(usage.weekly_remaining_pct, Some(99.0));
        assert_eq!(usage.h5_remaining_pct, None);
        assert_eq!(usage.h5_reset_at, None);
    }

    #[test]
    fn codex_empty_dir_reports_unlinked_not_fake_100() {
        let dir = tempdir().unwrap();
        let res = scan_codex_dir(dir.path(), "default", Utc::now());
        assert!(res.detected);
        assert_eq!(res.accuracy, "unlinked");
        assert_eq!(res.h5_remaining_pct, None);
        assert_eq!(res.weekly_remaining_pct, None);
    }

    #[test]
    fn claude_golden_fixture_deduplicates_streaming_chunks_and_scales_plan() {
        let dir = tempdir().unwrap();
        let now = DateTime::parse_from_rfc3339("2026-12-08T02:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        fs::write(dir.path().join("session.jsonl"), CLAUDE_GOLDEN).unwrap();

        let pro = scan_claude_dir(dir.path(), "default", now, "pro");
        assert!(pro.detected);
        assert_eq!(pro.accuracy, "estimated");
        let diag = pro.diagnostics.as_ref().unwrap();
        // 4 assistant lines -> 2 unique (msg_001 deduped 2 duplicate streaming chunks!)
        assert_eq!(diag.matched_entries, 4);
        assert_eq!(diag.deduped_entries, 2);
        assert_eq!(diag.detected_plan.as_deref(), Some("Pro"));
        // msg_001 final chunk raw = 10000+1200+4000+50000 = 65200; msg_002 raw = 20000+5000+100000 = 125000 -> total 190200
        assert_eq!(pro.tokens_5h, 190_200);
        assert!(pro.pools.contains_key("sonnet"));
        assert!(pro.pools.contains_key("opus"));

        let max5 = scan_claude_dir(dir.path(), "default", now, "max5");
        assert!(
            max5.h5_remaining_pct.unwrap() > pro.h5_remaining_pct.unwrap(),
            "Max 5x should retain higher remaining % than Pro for identical tokens"
        );
    }

    #[test]
    fn antigravity_sync_golden_fixture_parses_pools_and_rolls_expired_window() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("antigravity-quota.json"), AGY_SYNC_GOLDEN).unwrap();

        // 在 5h 重置时间之前：精确读取 80.5% 与 72.3%
        let before = DateTime::parse_from_rfc3339("2026-12-08T05:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let res = scan_antigravity_sync_dir(dir.path(), "default", before);
        assert!(res.detected);
        assert_eq!(res.accuracy, "exact");
        assert_eq!(res.h5_remaining_pct, Some(80.5));
        assert_eq!(res.weekly_remaining_pct, Some(72.3));
        let claude_pool = res.pools.get("claude-gpt").expect("claude-gpt pool present");
        assert_eq!(claude_pool.h5_remaining_pct, Some(100.0));
        assert_eq!(claude_pool.weekly_remaining_pct, Some(100.0));
        let diag = res.diagnostics.expect("diagnostics present");
        assert_eq!(diag.detected_plan.as_deref(), Some("Google AI Pro"));
        assert_eq!(diag.account_hint.as_deref(), Some("de***@example.com"));

        // 在 5h 重置时间之后：5h 自动回满 100%，周额度仍为 72.3%
        let after_5h = DateTime::parse_from_rfc3339("2026-12-08T08:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let rolled = scan_antigravity_sync_dir(dir.path(), "default", after_5h);
        assert_eq!(rolled.h5_remaining_pct, Some(100.0));
        assert!(rolled.h5_reset_at.is_none());
        assert_eq!(rolled.weekly_remaining_pct, Some(72.3));
    }

    #[test]
    fn antigravity_malformed_json_reports_unlinked_not_fake_100() {
        let dir = tempdir().unwrap();
        let mut f = File::create(dir.path().join("antigravity-quota.json")).unwrap();
        writeln!(f, "{{broken json").unwrap();
        let res = scan_antigravity_sync_dir(dir.path(), "custom", Utc::now());
        assert!(res.detected);
        assert_eq!(res.accuracy, "unlinked");
        assert_eq!(res.h5_remaining_pct, None);
        assert_eq!(res.weekly_remaining_pct, None);
    }
}
