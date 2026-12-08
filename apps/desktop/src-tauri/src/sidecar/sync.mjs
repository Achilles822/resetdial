import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const POLL_MS = 25_000;
const OUT_DIR = process.env.RESETDIAL_ANTIGRAVITY_DIR || join(homedir(), ".resetdial");
const OUT_FILE = join(OUT_DIR, "antigravity-quota.json");
const ONCE = process.argv.includes("--once");

function maskEmail(email) {
  if (typeof email !== "string" || !email.includes("@")) return null;
  const [local, domain] = email.trim().split("@");
  return `${local.slice(0, 2)}***@${domain}`;
}

function round1(pct) {
  if (!Number.isFinite(pct)) return null;
  const clamped = Math.max(0, Math.min(100, pct));
  return Math.round(clamped * 10) / 10;
}

function classifyPool(groupName = "", bucketId = "") {
  const text = `${groupName} ${bucketId}`.toLowerCase();
  if (text.includes("claude") || text.includes("gpt") || /\b3p\b/.test(text) || text.includes("3p-")) {
    return "claude-gpt";
  }
  if (text.includes("gemini") || text.includes("orchestrator")) {
    return "gemini";
  }
  return null;
}

async function callLsRpc(addr, csrf, method) {
  const res = await fetch(
    `http://${addr}/exa.language_server_pb.LanguageServerService/${method}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-codeium-csrf-token": csrf,
      },
      body: JSON.stringify({ metadata: { ideName: "antigravity" } }),
    }
  );
  if (!res.ok) {
    throw new Error(`${method} returned HTTP ${res.status}`);
  }
  return await res.json();
}

function normalizeQuota(summaryPayload, statusPayload) {
  const poolMap = new Map([
    [
      "gemini",
      {
        poolId: "gemini",
        displayName: "Gemini Models",
        h5RemainingPct: null,
        h5ResetAt: null,
        weeklyRemainingPct: null,
        weeklyResetAt: null,
      },
    ],
    [
      "claude-gpt",
      {
        poolId: "claude-gpt",
        displayName: "Claude and GPT models",
        h5RemainingPct: null,
        h5ResetAt: null,
        weeklyRemainingPct: null,
        weeklyResetAt: null,
      },
    ],
  ]);

  const groups = summaryPayload?.response?.groups;
  if (Array.isArray(groups) && groups.length > 0) {
    for (const g of groups) {
      const displayName = String(g?.displayName || "");
      const buckets = Array.isArray(g?.buckets) ? g.buckets : [];
      for (const b of buckets) {
        const poolId = classifyPool(displayName, b?.bucketId || "");
        if (!poolId || !poolMap.has(poolId)) continue;
        const target = poolMap.get(poolId);
        if (displayName) target.displayName = displayName;
        const win = String(b?.window || b?.bucketId || "").toLowerCase();
        const pct =
          typeof b?.remainingFraction === "number"
            ? round1(b.remainingFraction * 100)
            : null;
        const resetAt = typeof b?.resetTime === "string" && b.resetTime ? b.resetTime : null;

        if (win.includes("5h")) {
          target.h5RemainingPct = pct;
          target.h5ResetAt = resetAt;
        } else if (win.includes("weekly") || win.includes("7d")) {
          target.weeklyRemainingPct = pct;
          target.weeklyResetAt = resetAt;
        }
      }
    }
  } else {
    // 回退解析 GetUserStatus.cascadeModelConfigData.clientModelConfigs
    const configs = statusPayload?.userStatus?.cascadeModelConfigData?.clientModelConfigs;
    if (Array.isArray(configs)) {
      for (const cfg of configs) {
        const poolId = classifyPool(cfg?.label || "", "");
        if (!poolId || !poolMap.has(poolId)) continue;
        const target = poolMap.get(poolId);
        const qi = cfg?.quotaInfo;
        if (typeof qi?.remainingFraction === "number" && target.h5RemainingPct === null) {
          target.h5RemainingPct = round1(qi.remainingFraction * 100);
          target.h5ResetAt = typeof qi?.resetTime === "string" ? qi.resetTime : null;
        }
      }
    }
  }

  const us = statusPayload?.userStatus || {};
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    tierName: us?.userTier?.name || us?.planStatus?.planInfo?.planName || null,
    accountHint: maskEmail(us?.email || ""),
    groups: Array.from(poolMap.values()),
  };
}

function writeSnapshotAtomic(snapshot) {
  mkdirSync(OUT_DIR, { recursive: true });
  const tmpFile = `${OUT_FILE}.tmp`;
  writeFileSync(tmpFile, JSON.stringify(snapshot, null, 2), "utf8");
  renameSync(tmpFile, OUT_FILE);
}

async function syncOnce() {
  const addr = process.env.ANTIGRAVITY_LS_ADDRESS;
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!addr || !csrf) {
    return false;
  }
  const [summaryRes, statusRes] = await Promise.allSettled([
    callLsRpc(addr, csrf, "RetrieveUserQuotaSummary"),
    callLsRpc(addr, csrf, "GetUserStatus"),
  ]);
  const summary = summaryRes.status === "fulfilled" ? summaryRes.value : null;
  const status = statusRes.status === "fulfilled" ? statusRes.value : null;
  if (!summary && !status) {
    return false;
  }
  const snapshot = normalizeQuota(summary, status);
  writeSnapshotAtomic(snapshot);
  return true;
}

if (ONCE) {
  syncOnce()
    .then((ok) => process.exit(ok ? 0 : 1))
    .catch(() => process.exit(1));
} else {
  const run = () => {
    void syncOnce().catch(() => {});
  };
  run();
  setInterval(run, POLL_MS);
}
