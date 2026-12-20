// 날짜·실제 가능한 시간 칩 — 안내 창(SlackTimeNoticeModal)과 통화 창(PrimaryResultModal)이 함께 쓴다.
// 허용 시간에서 제외 시간을 뺀 「가능한 시간」만 노출해 여러 제외 칩이 겹쳐 보기 어려운 문제를 없앤다.
import { buildAvailableTimeRows } from "./available-times";
import type { SlackTimeConstraint } from "./types";

function formatSlotChipLabel(slot: string): string {
  return slot === "전 시간 가능" ? slot : `가능 · ${slot}`;
}

export default function NoticeTimeChips({
  constraint,
  className,
}: {
  constraint: SlackTimeConstraint | null;
  className?: string;
}) {
  if (constraint === null) {
    return (
      <div className={className ? "flex flex-wrap items-center gap-2 " + className : "flex flex-wrap items-center gap-2"}>
        <span className="inline-flex items-center rounded-lg border border-wedly-bd-green bg-wedly-bg-green px-3 py-1 text-wedly-section font-bold text-wedly-green-ink">
          시간 제한 없음
        </span>
      </div>
    );
  }

  const rows = buildAvailableTimeRows(constraint);
  if (rows.length === 0) {
    return <div className={className ? "flex flex-wrap items-center gap-2 " + className : "flex flex-wrap items-center gap-2"} />;
  }

  if (rows.length === 1) {
    const row = rows[0];
    return (
      <div className={className ? "flex flex-wrap items-center gap-2 " + className : "flex flex-wrap items-center gap-2"}>
        {row.dateLabel !== "" && (
          <span className="inline-flex items-center rounded-lg bg-wedly-navy px-3 py-1 text-wedly-section font-bold text-white tabular-nums">
            {row.dateLabel}
          </span>
        )}
        {row.slots.length === 0 ? (
          constraint.allowLabel !== "" || constraint.minMinute !== null || constraint.maxMinute !== null ? (
            <span className="inline-flex items-center rounded-lg border border-wedly-bd-red bg-wedly-bg-red px-3 py-1 text-wedly-section font-bold text-wedly-red-ink">
              가능한 시간 없음
            </span>
          ) : null
        ) : (
          row.slots.map((slot, idx) => (
            <span
              key={`${slot}-${idx}`}
              className="inline-flex items-center rounded-lg border border-wedly-bd-green bg-white px-3 py-1 text-wedly-section font-bold text-wedly-green-ink tabular-nums"
            >
              {formatSlotChipLabel(slot)}
            </span>
          ))
        )}
      </div>
    );
  }

  return (
    <div className={className ? "flex flex-col gap-2 " + className : "flex flex-col gap-2"}>
      {rows.map((row, rowIdx) => (
        <div key={`${row.dateLabel}-${rowIdx}`} className="flex flex-wrap items-center gap-2">
          {row.dateLabel !== "" && (
            <span className="inline-flex items-center rounded-lg bg-wedly-navy px-3 py-1 text-wedly-section font-bold text-white tabular-nums">
              {row.dateLabel}
            </span>
          )}
          {row.slots.length === 0 ? (
            <span className="inline-flex items-center rounded-lg border border-wedly-bd-red bg-wedly-bg-red px-3 py-1 text-wedly-section font-bold text-wedly-red-ink">
              가능한 시간 없음
            </span>
          ) : (
            row.slots.map((slot, idx) => (
              <span
                key={`${slot}-${idx}`}
                className="inline-flex items-center rounded-lg border border-wedly-bd-green bg-white px-3 py-1 text-wedly-section font-bold text-wedly-green-ink tabular-nums"
              >
                {formatSlotChipLabel(slot)}
              </span>
            ))
          )}
        </div>
      ))}
    </div>
  );
}
