import { useMemo, useState } from "react";
import {
  formatBeijingDateKey,
  formatBeijingTime,
  getEventDateKey,
  isPendingStatus,
  type AppLanguage,
  type ResetEventItem,
} from "@reset-monitor/shared";
import { getMessages } from "../lib/i18n";
import { openExternalUrl } from "../lib/desktop";

interface CalendarSheetProps {
  open: boolean;
  onClose: () => void;
  events: ResetEventItem[];
  lang: AppLanguage;
}

export function CalendarSheet({
  open,
  onClose,
  events,
  lang,
}: CalendarSheetProps) {
  const t = getMessages(lang);
  const todayKey = useMemo(() => formatBeijingDateKey(new Date().toISOString()), []);
  const initialDate = useMemo(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }, []);

  const [view, setView] = useState(initialDate);
  const [selectedDay, setSelectedDay] = useState<string>(todayKey);

  const eventMap = useMemo(() => {
    const map = new Map<string, ResetEventItem[]>();
    for (const ev of events) {
      const key = getEventDateKey(ev);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(ev);
      map.set(key, list);
    }
    return map;
  }, [events]);

  const { leadingBlanks, daysInMonth } = useMemo(() => {
    const first = new Date(view.year, view.month - 1, 1);
    const jsDay = first.getDay(); // 0=Sun..6=Sat
    const mondayOffset = (jsDay + 6) % 7;
    const count = new Date(view.year, view.month, 0).getDate();
    return { leadingBlanks: mondayOffset, daysInMonth: count };
  }, [view.year, view.month]);

  const shiftMonth = (delta: number) => {
    setView((prev) => {
      const d = new Date(prev.year, prev.month - 1 + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() + 1 };
    });
  };

  const selectedEvents = eventMap.get(selectedDay) ?? [];
  const primaryEvent = selectedEvents[0];
  const primaryPost = primaryEvent?.posts[0];

  return (
    <div className={`bottom-sheet ${open ? "open" : ""}`} aria-hidden={!open} inert={!open}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <strong style={{ fontSize: 13.5 }}>
            {t.calTitle(view.year, view.month)}
          </strong>
          <button
            type="button"
            className="pill-sm"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
          >
            ‹
          </button>
          <button
            type="button"
            className="pill-sm"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
          >
            ›
          </button>
        </div>
        <button type="button" className="pill-sm" onClick={onClose}>
          {t.close}
        </button>
      </div>

      <div className="wk-hd">
        {t.weekdays.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>

      <div className="cal-grid">
        {Array.from({ length: leadingBlanks }).map((_, i) => (
          <div key={`b-${i}`} className="cal-day empty" />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = i + 1;
          const key = `${view.year}-${String(view.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const list = eventMap.get(key);
          const first = list?.[0];
          const dotKind = !first
            ? null
            : isPendingStatus(first.status)
              ? "warn"
              : first.type === "reset_credit"
                ? "credit"
                : "reset";

          return (
            <button
              key={key}
              type="button"
              className={`cal-day ${key === todayKey ? "today" : ""} ${selectedDay === key ? "sel" : ""}`}
              onClick={() => setSelectedDay(key)}
            >
              <span>{day}</span>
              {dotKind && <span className={`cal-dot ${dotKind}`} />}
            </button>
          );
        })}
      </div>

      <div
        style={{
          display: "flex",
          gap: 12,
          marginTop: 8,
          fontSize: 11,
          color: "rgba(255,255,255,0.65)",
        }}
      >
        <span>
          <i
            style={{
              display: "inline-block",
              width: 6,
              height: 6,
              borderRadius: 99,
              background: "var(--green)",
              marginRight: 4,
            }}
          />
          {t.legendReset}
        </span>
        <span>
          <i
            style={{
              display: "inline-block",
              width: 6,
              height: 6,
              borderRadius: 99,
              background: "var(--violet)",
              marginRight: 4,
            }}
          />
          {t.legendCredit}
        </span>
        <span>
          <i
            style={{
              display: "inline-block",
              width: 6,
              height: 6,
              borderRadius: 99,
              background: "var(--amber)",
              marginRight: 4,
            }}
          />
          {t.legendWarn}
        </span>
      </div>

      <div
        style={{
          marginTop: 10,
          padding: "10px 12px",
          borderRadius: 14,
          background: "rgba(255,255,255,0.06)",
          border: "1px solid rgba(255,255,255,0.14)",
          fontSize: 12,
          lineHeight: 1.5,
        }}
      >
        {primaryEvent ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <strong>
                {selectedDay} · {primaryEvent.title}
              </strong>
              <span className="mono" style={{ opacity: 0.7, flexShrink: 0 }}>
                {formatBeijingTime(primaryEvent.confirmedAt ?? primaryEvent.updatedAt)}
              </span>
            </div>
            {primaryPost && (
              <>
                <div style={{ marginTop: 4, opacity: 0.88 }}>
                  {lang === "zh"
                    ? primaryPost.fullText || primaryPost.text
                    : primaryPost.fullOriginalText || primaryPost.originalText || primaryPost.text}
                </div>
                <div
                  style={{
                    marginTop: 6,
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 11,
                    opacity: 0.78,
                  }}
                >
                  <span className="mono">@{primaryPost.author}</span>
                  <button
                    type="button"
                    onClick={() => openExternalUrl(primaryPost.url || primaryEvent.url)}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "#7dd3fc",
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {t.openPost}
                  </button>
                </div>
              </>
            )}
          </>
        ) : (
          <span style={{ opacity: 0.68 }}>{t.noEvent(selectedDay)}</span>
        )}
      </div>
    </div>
  );
}
