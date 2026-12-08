import { useEffect, useRef, type MouseEvent } from "react";
import {
  clampPct,
  formatPctValue,
  type AppLanguage,
  type QuotaAccuracy,
} from "@reset-monitor/shared";
import { getMessages } from "../lib/i18n";

interface OpticalDualDialProps {
  h5Pct: number | null;
  weeklyPct: number | null;
  accuracy: QuotaAccuracy;
  sourceLabel: string;
  has5hWindow: boolean;
  showInnerRing?: boolean;
  primaryTitle?: string;
  secondaryPrefix?: string;
  outerLegend?: string;
  innerLegend?: string;
  singleLegend?: string;
  lang: AppLanguage;
  boom: boolean;
}

const TICK_COUNT = 60;
const CX = 132;
const CY = 132;
const R_OUTER = 101;
const R_INNER = 87;

function polar(r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: CX + r * Math.cos(rad), y: CY + r * Math.sin(rad) };
}

export function OpticalDualDial({
  h5Pct,
  weeklyPct,
  accuracy,
  sourceLabel,
  has5hWindow,
  showInnerRing,
  primaryTitle,
  secondaryPrefix,
  outerLegend,
  innerLegend,
  singleLegend,
  lang,
  boom,
}: OpticalDualDialProps) {
  const t = getMessages(lang);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const ticksRef = useRef<SVGGElement | null>(null);

  const dualRing = showInnerRing ?? has5hWindow;
  const primaryRaw = has5hWindow || showInnerRing !== undefined ? h5Pct : weeklyPct;
  const isUnlinked = accuracy === "unlinked" || primaryRaw === null;
  const isEstimated = accuracy === "estimated";
  const safeOuter = primaryRaw === null ? 0 : clampPct(primaryRaw);
  const safeInner = weeklyPct === null ? 0 : clampPct(weeklyPct);

  const cOuter = 2 * Math.PI * R_OUTER;
  const cInner = 2 * Math.PI * R_INNER;
  const pOuter = polar(R_OUTER, (safeOuter / 100) * 360);
  const pInner = polar(R_INNER, (safeInner / 100) * 360);

  const update3DTicks = (mouseAngleDeg: number | null) => {
    const group = ticksRef.current;
    if (!group) return;
    const lines = group.querySelectorAll<SVGLineElement>("line[data-angle]");
    lines.forEach((el) => {
      const angle = Number(el.dataset.angle);
      const isMajor = el.dataset.major === "1";
      let boost = 0;
      if (mouseAngleDeg !== null) {
        let diff = Math.abs(angle - mouseAngleDeg);
        if (diff > 180) diff = 360 - diff;
        boost = Math.exp(-(diff * diff) / (2 * 16 * 16));
      }
      const p1 = polar((isMajor ? 113 : 115.5) - boost * 1.6, angle);
      const p2 = polar((isMajor ? 122 : 120.5) + boost * 9.5, angle);
      el.setAttribute("x1", p1.x.toFixed(1));
      el.setAttribute("y1", p1.y.toFixed(1));
      el.setAttribute("x2", p2.x.toFixed(1));
      el.setAttribute("y2", p2.y.toFixed(1));
      el.setAttribute("stroke-width", ((isMajor ? 1.8 : 1.15) + boost * 1.9).toFixed(2));
      const alpha = Math.min(1, (isMajor ? 0.5 : 0.2) + boost * 0.78);
      el.setAttribute("stroke", `rgba(255,255,255,${alpha.toFixed(2)})`);
    });
  };

  useEffect(() => {
    update3DTicks(null);
  }, [safeOuter, safeInner]);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = boxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const rotY = (dx / (rect.width / 2)) * 8.5;
    const rotX = -(dy / (rect.height / 2)) * 8.5;
    box.classList.add("tracking");
    box.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(1.015)`;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    update3DTicks(deg);
  };

  const handleMouseLeave = () => {
    const box = boxRef.current;
    if (box) {
      box.classList.remove("tracking");
      box.style.transform = "rotateX(0deg) rotateY(0deg) scale(1)";
    }
    update3DTicks(null);
  };

  const ticks = Array.from({ length: TICK_COUNT }, (_, i) => {
    const angle = (i / TICK_COUNT) * 360;
    const isMajor = i % 5 === 0;
    const p1 = polar(isMajor ? 113 : 115.5, angle);
    const p2 = polar(isMajor ? 122 : 120.5, angle);
    return { i, angle, isMajor, p1, p2 };
  });

  return (
    <div className="ring-area">
      <div
        ref={boxRef}
        className={`ring-box ${boom ? "boom" : ""}`}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        <div className="dial-glass-lens" />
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

          <g ref={ticksRef}>
            {ticks.map((tk) => (
              <line
                key={tk.i}
                data-angle={tk.angle}
                data-major={tk.isMajor ? "1" : "0"}
                x1={tk.p1.x.toFixed(1)}
                y1={tk.p1.y.toFixed(1)}
                x2={tk.p2.x.toFixed(1)}
                y2={tk.p2.y.toFixed(1)}
                stroke={`rgba(255,255,255,${tk.isMajor ? 0.5 : 0.2})`}
                strokeWidth={tk.isMajor ? 1.8 : 1.15}
                strokeLinecap="round"
              />
            ))}
          </g>

          {/* 外环玻璃凹槽 + 细腻珍珠光学弧 */}
          <circle
            cx={CX}
            cy={CY}
            r={R_OUTER}
            fill="none"
            stroke="rgba(6,10,18,0.36)"
            strokeWidth="7.5"
          />
          <circle
            cx={CX}
            cy={CY}
            r={R_OUTER}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1"
          />
          <circle
            cx={CX}
            cy={CY}
            r={R_OUTER}
            fill="none"
            stroke="url(#rpOuterGrad)"
            strokeWidth="6.5"
            strokeLinecap="round"
            filter="url(#rpSoftGlow)"
            strokeDasharray={cOuter.toFixed(1)}
            strokeDashoffset={(cOuter * (1 - safeOuter / 100)).toFixed(1)}
            transform={`rotate(-90 ${CX} ${CY})`}
            style={{
              transition:
                "stroke-dashoffset var(--spring-glide-duration) var(--spring-glide)",
            }}
          />
          {safeOuter > 0 && safeOuter < 100 && (
            <circle
              cx={pOuter.x.toFixed(1)}
              cy={pOuter.y.toFixed(1)}
              r="3.4"
              fill="#ffffff"
              filter="url(#rpSoftGlow)"
            />
          )}

          {/* 内环（仅双轨模式展示，单轨模式优雅隐去保持简洁） */}
          {dualRing && (
            <>
              <circle
                cx={CX}
                cy={CY}
                r={R_INNER}
                fill="none"
                stroke="rgba(6,10,18,0.32)"
                strokeWidth="5.5"
              />
              <circle
                cx={CX}
                cy={CY}
                r={R_INNER}
                fill="none"
                stroke="url(#rpInnerGrad)"
                strokeWidth="4.5"
                strokeLinecap="round"
                filter="url(#rpSoftGlow)"
                strokeDasharray={cInner.toFixed(1)}
                strokeDashoffset={(cInner * (1 - safeInner / 100)).toFixed(1)}
                transform={`rotate(-90 ${CX} ${CY})`}
                style={{
                  transition:
                    "stroke-dashoffset var(--spring-glide-duration) var(--spring-glide)",
                }}
              />
              {safeInner > 0 && safeInner < 100 && (
                <circle
                  cx={pInner.x.toFixed(1)}
                  cy={pInner.y.toFixed(1)}
                  r="2.6"
                  fill="#bae6fd"
                  filter="url(#rpSoftGlow)"
                />
              )}
            </>
          )}
        </svg>

        <div className="ring-mid">
          <div className="ring-mid-k">
            {primaryTitle ?? (has5hWindow ? t.midTitle5h : t.midTitleWeekly)}
          </div>
          {isUnlinked ? (
            <>
              <div className="ring-mid-num mono is-unlinked">--</div>
              <div className="ring-mid-sub" style={{ color: "rgba(255,255,255,0.58)" }}>
                {t.unlinkedDialSub}
              </div>
            </>
          ) : (
            <>
              {(() => {
                const outerText = formatPctValue(safeOuter);
                const prefix = isEstimated ? "~" : "";
                return (
                  <div
                    className={`ring-mid-num mono ${
                      outerText.includes(".") || isEstimated ? "has-decimal" : ""
                    }`}
                  >
                    {prefix}
                    {outerText}%
                  </div>
                );
              })()}
              {dualRing && (
                <div className="ring-mid-sub">
                  {secondaryPrefix ?? t.wkPrefix}{" "}
                  <span className="mono">
                    {weeklyPct === null
                      ? "--"
                      : `${isEstimated ? "~" : ""}${formatPctValue(safeInner)}%`}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="hover-hint">
        {dualRing ? (
          <>
            <span>
              <i style={{ background: "rgba(255,255,255,0.92)" }} />
              {outerLegend ?? t.legOuter}
            </span>
            <span>
              <i style={{ background: "var(--inner-dot)" }} />
              {innerLegend ?? t.legInner}
            </span>
          </>
        ) : (
          <span>
            <i style={{ background: "rgba(255,255,255,0.92)" }} />
            {singleLegend ?? t.legWeeklyOnly}
          </span>
        )}
      </div>

      {accuracy !== "exact" && (
        <div className={`source-pill ${accuracy}`}>
          <i />
          <span>{sourceLabel}</span>
        </div>
      )}
    </div>
  );
}
