// 날짜·허용·제외 시간 칩 — 안내 창(SlackTimeNoticeModal)과 통화 창(PrimaryResultModal)이 함께 쓴다. 칩 모양은 여기서만 고친다.
import type { SlackTimeConstraint } from "./types";

export default function NoticeTimeChips({
  constraint,
  className,
}: {
  constraint: SlackTimeConstraint | null;
  className?: string;
}) {
  const c = constraint;
  const realExclusions = c ? c.exclusions.filter((ex) => ex.gap !== true) : [];
  return (
    <div className={className ? "flex flex-wrap items-center gap-2 " + className : "flex flex-wrap items-center gap-2"}>
      {c === null ? (
        <span className="inline-flex items-center rounded-lg border border-wedly-bd-green bg-wedly-bg-green px-3 py-1 text-wedly-section font-bold text-wedly-green-ink">
          시간 제한 없음
        </span>
      ) : (
        <>
          {c.dateLabel !== "" && (
            <span className="inline-flex items-center rounded-lg bg-wedly-navy px-3 py-1 text-wedly-section font-bold text-white tabular-nums">
              {c.dateLabel}
            </span>
          )}
          {c.allowLabel !== "" && (
            <span className="inline-flex items-center rounded-lg border border-wedly-bd-green bg-white px-3 py-1 text-wedly-section font-bold text-wedly-green-ink tabular-nums">
              허용 · {c.allowLabel}
            </span>
          )}
          {realExclusions.map((ex, idx) => (
            <span
              key={`${ex.startMinute}-${idx}`}
              className="inline-flex items-center gap-1 rounded-lg border border-wedly-bd-red bg-wedly-bg-red px-3 py-1 text-wedly-section font-bold text-wedly-red-ink"
            >
              <span aria-hidden="true">✕</span>
              {ex.label}
            </span>
          ))}
        </>
      )}
    </div>
  );
}
