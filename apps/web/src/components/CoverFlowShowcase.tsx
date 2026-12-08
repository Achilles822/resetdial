"use client";

import { useCallback, useEffect, useState } from "react";

type SlideId = "calendar" | "dial" | "sort";

const SLIDE_ORDER: SlideId[] = ["calendar", "dial", "sort"];

// 与桌面端 OpticalDualDial.tsx 完全一致的 60 根主次放射刻度线
const DIAL_TICKS = Array.from({ length: 60 }, (_, i) => {
  const deg = (i / 60) * 360;
  const isMajor = i % 5 === 0;
  const rad = ((deg - 90) * Math.PI) / 180;
  const r1 = isMajor ? 113 : 115.5;
  const r2 = isMajor ? 122 : 120.5;
  return {
    i,
    isMajor,
    x1: (132 + r1 * Math.cos(rad)).toFixed(1),
    y1: (132 + r1 * Math.sin(rad)).toFixed(1),
    x2: (132 + r2 * Math.cos(rad)).toFixed(1),
    y2: (132 + r2 * Math.sin(rad)).toFixed(1),
  };
});

const CALENDAR_DAYS: Array<{
  label: number;
  dim?: boolean;
  selected?: boolean;
  dotColor?: string;
}> = [
  { label: 1 },
  { label: 2 },
  { label: 3 },
  { label: 4, dotColor: "#a78bfa" },
  { label: 5 },
  { label: 6 },
  { label: 7 },
  { label: 8, selected: true, dotColor: "#30d158" },
  { label: 9 },
  { label: 10 },
  { label: 11, dotColor: "#ff9f0a" },
  { label: 12 },
  { label: 13 },
  { label: 14 },
  { label: 15 },
  { label: 16 },
  { label: 17 },
  { label: 18 },
  { label: 19 },
  { label: 20 },
  { label: 21 },
  { label: 22 },
  { label: 23 },
  { label: 24 },
  { label: 25 },
  { label: 26 },
  { label: 27 },
  { label: 28 },
  { label: 29 },
  { label: 30 },
  { label: 31 },
  { label: 1, dim: true },
  { label: 2, dim: true },
  { label: 3, dim: true },
  { label: 4, dim: true },
];

export function CoverFlowShowcase() {
  const [activeId, setActiveId] = useState<SlideId>("dial");

  const stepCard = useCallback((delta: number) => {
    setActiveId((prev) => {
      const idx = SLIDE_ORDER.indexOf(prev);
      return SLIDE_ORDER[(idx + delta + SLIDE_ORDER.length) % SLIDE_ORDER.length];
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") stepCard(-1);
      if (e.key === "ArrowRight") stepCard(1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [stepCard]);

  const getPos = (id: SlideId): "left" | "center" | "right" => {
    const idx = SLIDE_ORDER.indexOf(activeId);
    if (id === activeId) return "center";
    if (id === SLIDE_ORDER[(idx + 2) % 3]) return "left";
    return "right";
  };

  return (
    <section
      className="rd-coverflow-stage"
      aria-label="ResetDial 真实桌面界面 Cover Flow 展示"
    >
      <div className="rd-stage-floor" />

      <button
        type="button"
        className="rd-cf-arrow prev"
        aria-label="切换上一张界面"
        onClick={() => stepCard(-1)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m15 18-6-6 6-6" />
        </svg>
      </button>

      <button
        type="button"
        className="rd-cf-arrow next"
        aria-label="切换下一张界面"
        onClick={() => stepCard(1)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m9 18 6-6-6-6" />
        </svg>
      </button>

      {/* 卡片 A：真实重置日历底部抽屉 */}
      <div
        className="rd-cf-card-wrap"
        data-pos={getPos("calendar")}
        onClick={() => setActiveId("calendar")}
      >
        <div className="rd-cf-halo" />
        <div className="rd-island">
          <div className="rd-cf-dim" />
          <div className="rd-top-bar">
            <div className="rd-brand-mark">
              <span className="rd-live-dot" />
              <span>ResetDial</span>
            </div>
            <div className="rd-icon-group">
              <span className="rd-icon-btn active">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="17" rx="3" />
                  <path d="M8 2v4M16 2v4M3 10h18" />
                  <circle cx="9" cy="15" r="1" fill="currentColor" stroke="none" />
                  <circle cx="15" cy="15" r="1" fill="currentColor" stroke="none" />
                </svg>
              </span>
              <span className="rd-icon-btn">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="12" r="3.2" />
                  <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3" />
                </svg>
              </span>
            </div>
          </div>

          <div className="rd-cal-blur-bg">
            <div className="rd-brand-bar">
              <div className="rd-brand-sel">
                <span className="active">Antigravity</span>
                <span>Cursor</span>
                <span>Codex</span>
                <span>Claude</span>
              </div>
            </div>
          </div>

          <div className="rd-bottom-sheet">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <strong style={{ fontSize: 16 }}>2026年 12月</strong>
              <span className="rd-pill-sm">收起</span>
            </div>
            <div className="rd-wk-hd">
              <span>一</span>
              <span>二</span>
              <span>三</span>
              <span>四</span>
              <span>五</span>
              <span>六</span>
              <span>日</span>
            </div>
            <div className="rd-cal-grid rd-mono">
              {CALENDAR_DAYS.map((day, idx) => (
                <div
                  key={idx}
                  className={`rd-cal-day ${day.selected ? "sel" : ""}`}
                  style={day.dim ? { opacity: 0.25 } : undefined}
                >
                  {day.label}
                  {day.dotColor && (
                    <i
                      className="rd-cal-dot"
                      style={{
                        background: day.dotColor,
                        boxShadow: `0 0 6px ${day.dotColor}`,
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="rd-cal-legend">
              <span>
                <i
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 99,
                    background: "#30d158",
                    display: "inline-block",
                  }}
                />
                全员重置
              </span>
              <span>
                <i
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 99,
                    background: "#a78bfa",
                    display: "inline-block",
                  }}
                />
                发重置卡
              </span>
              <span>
                <i
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 99,
                    background: "#ff9f0a",
                    display: "inline-block",
                  }}
                />
                待生效预告
              </span>
            </div>
            <div className="rd-cal-event-card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 13,
                  fontWeight: 700,
                  color: "#86efac",
                }}
              >
                <span>12/08 · 官方全员重置</span>
                <span>在 X 打开原帖 ↗</span>
              </div>
              <div
                style={{
                  marginTop: 5,
                  fontSize: 12,
                  lineHeight: 1.5,
                  color: "rgba(255,255,255,0.78)",
                }}
              >
                官方确认全员刷新，自动推满对应模型池并触发系统通知与 3D 烟花庆祝。
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 卡片 B：1:1 真实 OpticalDualDial 主界面 */}
      <div
        className="rd-cf-card-wrap"
        data-pos={getPos("dial")}
        onClick={() => setActiveId("dial")}
      >
        <div className="rd-cf-halo" />
        <div className="rd-island">
          <div className="rd-cf-dim" />
          <div className="rd-top-bar">
            <div className="rd-brand-mark">
              <span className="rd-live-dot" />
              <span>ResetDial</span>
            </div>
            <div className="rd-icon-group">
              <span className="rd-icon-btn">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="17" rx="3" />
                  <path d="M8 2v4M16 2v4M3 10h18" />
                  <circle cx="9" cy="15" r="1" fill="currentColor" stroke="none" />
                  <circle cx="15" cy="15" r="1" fill="currentColor" stroke="none" />
                </svg>
                <span className="rd-cal-badge" />
              </span>
              <span className="rd-icon-btn">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="12" r="3.2" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </span>
            </div>
          </div>

          <div className="rd-brand-bar">
            <div className="rd-brand-sel">
              <span className="active">Antigravity</span>
              <span>Cursor</span>
              <span>Codex</span>
              <span>Claude</span>
            </div>
          </div>

          <div className="rd-pool-row">
            <span className="rd-pool-pill active">Gemini 模型</span>
            <span className="rd-pool-pill">Claude &amp; GPT 模型</span>
          </div>

          <div className="rd-ring-area">
            <div className="rd-ring-box">
              <div className="rd-dial-glass-lens" />
              <svg viewBox="0 0 264 264" aria-hidden="true">
                <defs>
                  <linearGradient id="rpOuterGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
                    <stop offset="55%" stopColor="#e2f1ff" stopOpacity="0.88" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0.62" />
                  </linearGradient>
                  <linearGradient id="rpInnerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.96" />
                    <stop offset="55%" stopColor="#7dd3fc" stopOpacity="0.86" />
                    <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.72" />
                  </linearGradient>
                  <filter id="rpSoftGlow" x="-25%" y="-25%" width="150%" height="150%">
                    <feGaussianBlur stdDeviation="2.6" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                <g>
                  {DIAL_TICKS.map((tk) => (
                    <line
                      key={tk.i}
                      x1={tk.x1}
                      y1={tk.y1}
                      x2={tk.x2}
                      y2={tk.y2}
                      stroke={`rgba(255,255,255,${tk.isMajor ? 0.5 : 0.2})`}
                      strokeWidth={tk.isMajor ? 1.8 : 1.15}
                      strokeLinecap="round"
                    />
                  ))}
                </g>

                <circle
                  cx="132"
                  cy="132"
                  r="101"
                  fill="none"
                  stroke="rgba(6,10,18,0.36)"
                  strokeWidth="7.5"
                />
                <circle
                  cx="132"
                  cy="132"
                  r="101"
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="1"
                />
                <circle
                  cx="132"
                  cy="132"
                  r="101"
                  fill="none"
                  stroke="url(#rpOuterGrad)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  filter="url(#rpSoftGlow)"
                  strokeDasharray="634.6"
                  strokeDashoffset="223.4"
                  transform="rotate(-90 132 132)"
                />
                <circle
                  cx="51.0"
                  cy="192.4"
                  r="3.4"
                  fill="#ffffff"
                  filter="url(#rpSoftGlow)"
                />

                <circle
                  cx="132"
                  cy="132"
                  r="87"
                  fill="none"
                  stroke="rgba(6,10,18,0.32)"
                  strokeWidth="5.5"
                />
                <circle
                  cx="132"
                  cy="132"
                  r="87"
                  fill="none"
                  stroke="url(#rpInnerGrad)"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  filter="url(#rpSoftGlow)"
                  strokeDasharray="546.6"
                  strokeDashoffset="176.6"
                  transform="rotate(-90 132 132)"
                />
                <circle
                  cx="54.0"
                  cy="170.5"
                  r="2.6"
                  fill="#bae6fd"
                  filter="url(#rpSoftGlow)"
                />
              </svg>

              <div className="rd-ring-mid">
                <div className="rd-ring-mid-k">5 小时剩余额度</div>
                <div className="rd-ring-mid-num rd-mono">64.8%</div>
                <div className="rd-ring-mid-sub rd-mono">周剩余 67.7%</div>
              </div>
            </div>

            <div className="rd-hover-hint">
              <span>
                <i style={{ background: "#ffffff" }} />
                外环 · 5h 短期
              </span>
              <span>
                <i style={{ background: "#93c5fd" }} />
                内环 · 7天周额度
              </span>
            </div>
          </div>

          <div className="rd-duo">
            <div className="rd-stat-glass">
              <div className="rd-sk">
                <span>5h 窗口</span>
                <span className="rd-mono">64.8%</span>
              </div>
              <div className="rd-sv">3小时53分</div>
              <div className="rd-ssub rd-mono">15:12 自动重置</div>
            </div>
            <div className="rd-stat-glass">
              <div className="rd-sk">
                <span>周额度</span>
                <span className="rd-mono">67.7%</span>
              </div>
              <div className="rd-sv" style={{ color: "var(--inner-accent)" }}>
                5天11小时
              </div>
              <div className="rd-ssub rd-mono">12/13 22:48 自动重置</div>
            </div>
          </div>
        </div>
      </div>

      {/* 卡片 C：Cursor 企业席位直连 + 首页 Tab 拖拽排序 */}
      <div
        className="rd-cf-card-wrap"
        data-pos={getPos("sort")}
        onClick={() => setActiveId("sort")}
      >
        <div className="rd-cf-halo" />
        <div className="rd-island">
          <div className="rd-cf-dim" />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 14,
            }}
          >
            <strong style={{ fontSize: 16 }}>账单与首页排序</strong>
            <span className="rd-pill-sm rd-mono">v0.1.0</span>
          </div>

          <div className="rd-sw-card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: 13,
              }}
            >
              <span style={{ fontWeight: 600 }}>Cursor · 企业席位额度</span>
              <span
                className="rd-status-chip"
                style={{ background: "rgba(48,209,88,0.2)", color: "#6ee7b7" }}
              >
                已连接
              </span>
            </div>
            <div
              className="rd-mono"
              style={{
                marginTop: 8,
                fontSize: 24,
                fontWeight: 700,
                letterSpacing: "-0.02em",
              }}
            >
              $262.69{" "}
              <span style={{ fontSize: 14, fontWeight: 500, opacity: 0.55 }}>
                / $348
              </span>
            </div>
            <div className="rd-sc-bar">
              <div className="rd-sc-bar-fill" />
            </div>
            <div
              className="rd-mono"
              style={{
                marginTop: 8,
                display: "flex",
                justifyContent: "space-between",
                fontSize: 11.5,
                color: "rgba(255,255,255,0.6)",
              }}
            >
              <span>本期剩余 75.5%</span>
              <span>01/01 08:00 重置</span>
            </div>
          </div>

          <div
            style={{
              marginTop: 18,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span
              style={{
                fontSize: 12,
                color: "rgba(255,255,255,0.62)",
                fontWeight: 600,
              }}
            >
              首页 Tab 显示顺序（按住拖动）
            </span>
            <span className="rd-outline-btn-sm">↕ 排序</span>
          </div>

          <div className="rd-sort-list">
            <div className="rd-sort-item dragging">
              <span>
                <span className="rd-sort-rank rd-mono">1</span>Antigravity
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <span
                  className="rd-status-chip"
                  style={{ background: "rgba(10,132,255,0.24)", color: "#7dd3fc" }}
                >
                  首页显示
                </span>
                <span style={{ opacity: 0.85 }}>⋮⋮</span>
              </span>
            </div>
            <div className="rd-sort-item">
              <span>
                <span className="rd-sort-rank rd-mono">2</span>Cursor
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <span
                  className="rd-status-chip"
                  style={{ background: "rgba(10,132,255,0.24)", color: "#7dd3fc" }}
                >
                  首页显示
                </span>
                <span style={{ opacity: 0.45 }}>⋮⋮</span>
              </span>
            </div>
            <div className="rd-sort-item">
              <span>
                <span className="rd-sort-rank rd-mono">3</span>Codex
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <span
                  className="rd-status-chip"
                  style={{
                    background: "rgba(255,255,255,0.08)",
                    color: "rgba(255,255,255,0.48)",
                  }}
                >
                  未勾选
                </span>
                <span style={{ opacity: 0.45 }}>⋮⋮</span>
              </span>
            </div>
            <div className="rd-sort-item">
              <span>
                <span className="rd-sort-rank rd-mono">4</span>Claude
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <span
                  className="rd-status-chip"
                  style={{
                    background: "rgba(255,255,255,0.08)",
                    color: "rgba(255,255,255,0.48)",
                  }}
                >
                  未勾选
                </span>
                <span style={{ opacity: 0.45 }}>⋮⋮</span>
              </span>
            </div>
          </div>

          <div className="rd-set-footer">
            <div className="rd-btn-mock-sec">取消</div>
            <div className="rd-btn-mock-pri">应用顺序</div>
          </div>
        </div>
      </div>
    </section>
  );
}
