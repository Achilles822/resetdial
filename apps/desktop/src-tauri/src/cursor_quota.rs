use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorBucketSnapshot {
    pub enabled: bool,
    pub remaining_pct: Option<f64>,
    pub used_cents: Option<f64>,
    pub limit_cents: Option<f64>,
    pub remaining_cents: Option<f64>,
    pub used_requests: Option<u64>,
    pub max_requests: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorQuotaResult {
    pub ok: bool,
    pub status: String, // "exact" | "auth_expired" | "unconfigured" | "error"
    pub membership_type: Option<String>,
    pub limit_type: Option<String>,
    pub is_unlimited: bool,
    pub billing_cycle_start: Option<String>,
    pub billing_cycle_end: Option<String>,
    pub individual: Option<CursorBucketSnapshot>,
    pub team_or_on_demand: Option<CursorBucketSnapshot>,
    pub team_bucket_kind: String, // "pooled" | "onDemand" | "none"
    pub display_message: Option<String>,
    pub error_message: Option<String>,
    pub fetched_at: String,
}

fn round_pct_1dp(pct: f64) -> f64 {
    (pct.clamp(0.0, 100.0) * 10.0).round() / 10.0
}

/// 智能清洗用户粘贴的 Cookie 文本，兼容纯 Value、`WorkosCursorSessionToken=...` 或整段 `Cookie:` 请求头
pub fn extract_cursor_session_token(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_matches('"').trim_matches('\'').trim();
    if trimmed.is_empty() {
        return None;
    }

    let without_header = if let Some(rest) = trimmed.strip_prefix("Cookie:") {
        rest.trim()
    } else if let Some(rest) = trimmed.strip_prefix("cookie:") {
        rest.trim()
    } else {
        trimmed
    };

    for segment in without_header.split(';') {
        let part = segment.trim();
        if let Some(val) = part.strip_prefix("WorkosCursorSessionToken=") {
            let cleaned = val.trim().trim_matches('"').trim_matches('\'');
            if !cleaned.is_empty() {
                return Some(cleaned.to_string());
            }
        }
    }

    // 未带 key= 前缀时，直接把整段（去空白换行）视为纯 token value
    let compact: String = without_header.chars().filter(|c| !c.is_whitespace()).collect();
    if compact.is_empty() || compact.contains('=') {
        return None;
    }
    Some(compact)
}

fn parse_bucket(obj: &Value) -> Option<CursorBucketSnapshot> {
    let map = obj.as_object()?;
    let enabled = map
        .get("enabled")
        .or_else(|| map.get("isEnabled"))
        .and_then(Value::as_bool)
        .unwrap_or(true);

    let used_cents = map
        .get("used")
        .or_else(|| map.get("amountCents"))
        .and_then(Value::as_f64);
    let limit_cents = map
        .get("limit")
        .or_else(|| map.get("spendLimitCents"))
        .and_then(Value::as_f64);
    let remaining_cents = map.get("remaining").and_then(Value::as_f64).or_else(|| {
        match (limit_cents, used_cents) {
            (Some(l), Some(u)) if l > 0.0 => Some((l - u).max(0.0)),
            _ => None,
        }
    });

    let used_requests = map.get("numRequests").and_then(Value::as_u64);
    let max_requests = map
        .get("maxRequests")
        .or_else(|| map.get("maxRequestUsage"))
        .and_then(Value::as_u64);

    let remaining_pct = if let (Some(rem), Some(lim)) = (remaining_cents, limit_cents) {
        if lim > 0.0 {
            Some(round_pct_1dp((rem / lim) * 100.0))
        } else {
            None
        }
    } else if let (Some(used), Some(lim)) = (used_cents, limit_cents) {
        if lim > 0.0 {
            Some(round_pct_1dp(((lim - used) / lim) * 100.0))
        } else {
            None
        }
    } else if let Some(total_used_pct) = map.get("totalPercentUsed").and_then(Value::as_f64) {
        Some(round_pct_1dp(100.0 - total_used_pct))
    } else if let (Some(used_r), Some(max_r)) = (used_requests, max_requests) {
        if max_r > 0 {
            Some(round_pct_1dp(((max_r.saturating_sub(used_r)) as f64 / max_r as f64) * 100.0))
        } else {
            None
        }
    } else {
        None
    };

    if remaining_pct.is_none()
        && used_cents.is_none()
        && limit_cents.is_none()
        && used_requests.is_none()
    {
        return None;
    }

    Some(CursorBucketSnapshot {
        enabled,
        remaining_pct,
        used_cents,
        limit_cents,
        remaining_cents,
        used_requests,
        max_requests,
    })
}

pub fn parse_cursor_usage_summary(val: &Value, now: DateTime<Utc>) -> CursorQuotaResult {
    let membership_type = val
        .get("membershipType")
        .or_else(|| val.get("planType"))
        .and_then(Value::as_str)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let limit_type = val
        .get("limitType")
        .and_then(Value::as_str)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let is_unlimited = val
        .get("isUnlimited")
        .and_then(Value::as_bool)
        .unwrap_or(false);

    let billing_cycle_start = val
        .get("billingCycleStart")
        .and_then(Value::as_str)
        .map(String::from);
    let billing_cycle_end = val
        .get("billingCycleEnd")
        .and_then(Value::as_str)
        .map(String::from);

    let display_message = val
        .get("autoModelSelectedDisplayMessage")
        .or_else(|| val.get("namedModelSelectedDisplayMessage"))
        .and_then(Value::as_str)
        .map(String::from);

    // 个人/席位主池：兼容 individualUsage.plan（个人版）、individualUsage.overall（企业/团队版）与 includeUsage
    let mut individual = val
        .pointer("/individualUsage/plan")
        .and_then(parse_bucket)
        .or_else(|| val.pointer("/individualUsage/overall").and_then(parse_bucket))
        .or_else(|| val.get("includeUsage").and_then(parse_bucket));

    if individual.is_none() && is_unlimited {
        individual = Some(CursorBucketSnapshot {
            enabled: true,
            remaining_pct: Some(100.0),
            used_cents: None,
            limit_cents: None,
            remaining_cents: None,
            used_requests: None,
            max_requests: None,
        });
    }

    // 第二池：优先团队共享池 teamUsage.pooled，其次团队超额 teamUsage.onDemand，再其次个人按量 individualUsage.onDemand
    let (team_or_on_demand, team_bucket_kind) =
        if let Some(b) = val.pointer("/teamUsage/pooled").and_then(parse_bucket).filter(|b| b.enabled) {
            (Some(b), "pooled".to_string())
        } else if let Some(b) = val.pointer("/teamUsage/onDemand").and_then(parse_bucket).filter(|b| b.enabled) {
            (Some(b), "onDemand".to_string())
        } else if let Some(b) = val
            .pointer("/individualUsage/onDemand")
            .or_else(|| val.get("onDemandUsage"))
            .and_then(parse_bucket)
            .filter(|b| b.enabled)
        {
            (Some(b), "onDemand".to_string())
        } else {
            (None, "none".to_string())
        };

    CursorQuotaResult {
        ok: true,
        status: "exact".into(),
        membership_type,
        limit_type,
        is_unlimited,
        billing_cycle_start,
        billing_cycle_end,
        individual,
        team_or_on_demand,
        team_bucket_kind,
        display_message,
        error_message: None,
        fetched_at: now.to_rfc3339(),
    }
}

pub async fn fetch_cursor_quota_live(raw_token: &str) -> CursorQuotaResult {
    let now = Utc::now();
    let Some(token) = extract_cursor_session_token(raw_token) else {
        return CursorQuotaResult {
            ok: false,
            status: "unconfigured".into(),
            membership_type: None,
            limit_type: None,
            is_unlimited: false,
            billing_cycle_start: None,
            billing_cycle_end: None,
            individual: None,
            team_or_on_demand: None,
            team_bucket_kind: "none".into(),
            display_message: None,
            error_message: Some("WorkosCursorSessionToken not configured".into()),
            fetched_at: now.to_rfc3339(),
        };
    };

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .user_agent("Mozilla/5.0 ResetPulse/0.1")
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return CursorQuotaResult {
                ok: false,
                status: "error".into(),
                membership_type: None,
                limit_type: None,
                is_unlimited: false,
                billing_cycle_start: None,
                billing_cycle_end: None,
                individual: None,
                team_or_on_demand: None,
                team_bucket_kind: "none".into(),
                display_message: None,
                error_message: Some(format!("HTTP client init failed: {e}")),
                fetched_at: now.to_rfc3339(),
            };
        }
    };

    let resp = client
        .get("https://cursor.com/api/usage-summary")
        .header("Cookie", format!("WorkosCursorSessionToken={token}"))
        .header("Accept", "application/json")
        .header("Origin", "https://cursor.com")
        .header("Referer", "https://cursor.com/dashboard/usage")
        .send()
        .await;

    match resp {
        Ok(res) => {
            let status_code = res.status().as_u16();
            if status_code == 401 || status_code == 403 {
                return CursorQuotaResult {
                    ok: false,
                    status: "auth_expired".into(),
                    membership_type: None,
                    limit_type: None,
                    is_unlimited: false,
                    billing_cycle_start: None,
                    billing_cycle_end: None,
                    individual: None,
                    team_or_on_demand: None,
                    team_bucket_kind: "none".into(),
                    display_message: None,
                    error_message: Some(format!("HTTP {status_code}: Cursor session expired or invalid")),
                    fetched_at: now.to_rfc3339(),
                };
            }
            if !res.status().is_success() {
                return CursorQuotaResult {
                    ok: false,
                    status: "error".into(),
                    membership_type: None,
                    limit_type: None,
                    is_unlimited: false,
                    billing_cycle_start: None,
                    billing_cycle_end: None,
                    individual: None,
                    team_or_on_demand: None,
                    team_bucket_kind: "none".into(),
                    display_message: None,
                    error_message: Some(format!("Cursor API returned HTTP {status_code}")),
                    fetched_at: now.to_rfc3339(),
                };
            }

            match res.json::<Value>().await {
                Ok(json) => parse_cursor_usage_summary(&json, now),
                Err(e) => CursorQuotaResult {
                    ok: false,
                    status: "error".into(),
                    membership_type: None,
                    limit_type: None,
                    is_unlimited: false,
                    billing_cycle_start: None,
                    billing_cycle_end: None,
                    individual: None,
                    team_or_on_demand: None,
                    team_bucket_kind: "none".into(),
                    display_message: None,
                    error_message: Some(format!("Failed to parse Cursor response JSON: {e}")),
                    fetched_at: now.to_rfc3339(),
                },
            }
        }
        Err(e) => CursorQuotaResult {
            ok: false,
            status: "error".into(),
            membership_type: None,
            limit_type: None,
            is_unlimited: false,
            billing_cycle_start: None,
            billing_cycle_end: None,
            individual: None,
            team_or_on_demand: None,
            team_bucket_kind: "none".into(),
            display_message: None,
            error_message: Some(format!("Network request failed: {e}")),
            fetched_at: now.to_rfc3339(),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PRO_GOLDEN: &str = include_str!("fixtures/cursor_usage_pro.json");
    const ENTERPRISE_GOLDEN: &str = include_str!("fixtures/cursor_usage_enterprise.json");

    #[test]
    fn extracts_session_token_from_all_user_paste_formats() {
        assert_eq!(
            extract_cursor_session_token("user_01ABC%3A%3Atoken123"),
            Some("user_01ABC%3A%3Atoken123".into())
        );
        assert_eq!(
            extract_cursor_session_token("WorkosCursorSessionToken=user_01ABC::tok"),
            Some("user_01ABC::tok".into())
        );
        assert_eq!(
            extract_cursor_session_token(
                "Cookie: NEXT_LOCALE=en; WorkosCursorSessionToken=user_01XYZ%3A%3Ajwt; other=1"
            ),
            Some("user_01XYZ%3A%3Ajwt".into())
        );
        assert_eq!(extract_cursor_session_token("   "), None);
        assert_eq!(extract_cursor_session_token("other_cookie=abc"), None);
    }

    #[test]
    fn parses_cursor_pro_golden_fixture() {
        let val: Value = serde_json::from_str(PRO_GOLDEN).unwrap();
        let res = parse_cursor_usage_summary(&val, Utc::now());
        assert!(res.ok);
        assert_eq!(res.status, "exact");
        assert_eq!(res.membership_type.as_deref(), Some("pro"));
        assert_eq!(
            res.billing_cycle_end.as_deref(),
            Some("2027-01-01T08:00:00.000Z")
        );
        let indiv = res.individual.expect("individual bucket");
        assert_eq!(indiv.remaining_pct, Some(24.2));
        assert_eq!(indiv.remaining_cents, Some(484.0));
        assert_eq!(indiv.limit_cents, Some(2000.0));
        let od = res.team_or_on_demand.expect("onDemand bucket");
        assert_eq!(res.team_bucket_kind, "onDemand");
        assert_eq!(od.remaining_pct, Some(95.0));
    }

    #[test]
    fn parses_cursor_enterprise_company_seat_golden_fixture() {
        let val: Value = serde_json::from_str(ENTERPRISE_GOLDEN).unwrap();
        let res = parse_cursor_usage_summary(&val, Utc::now());
        assert!(res.ok);
        assert_eq!(res.membership_type.as_deref(), Some("enterprise"));
        assert_eq!(res.limit_type.as_deref(), Some("team"));
        let indiv = res.individual.expect("enterprise overall seat bucket");
        assert_eq!(indiv.remaining_pct, Some(83.5));
        assert_eq!(indiv.remaining_cents, Some(417685.0));
        let team = res.team_or_on_demand.expect("pooled team bucket");
        assert_eq!(res.team_bucket_kind, "pooled");
        assert_eq!(team.remaining_pct, Some(94.2));
    }
}
