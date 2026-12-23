"use client";

// NO.1059 통화 창 「방문 가능 시간」 — 날짜별 4열 시간표와 범례. 상태 판정·글자는 visit-time-slots 가 정한다.
import { VISIT_TIME_SLOT_TEXT, type VisitSlot, type VisitSlotDay } from "./visit-time-slots";

const COLUMNS = 4;

// 요청에 적힌 정확한 색이라 임의값 클래스를 쓴다 — 칸과 범례 점을 여기 한곳에서 정한다.
const SLOT_TONE_CLASS = {
  available: "border-[#b8e5d6] bg-[#edfaf5] text-[#067756] hover:border-[#2464ec]",
  limited: "border-[#e6ebf2] bg-[#f1f4f8] text-[#64748b] hover:border-[#d68a27]",
  selected: "border-[#2464ec] bg-[#2464ec] text-white",
  selectedLimited: "border-[#2464ec] bg-[#2464ec] text-white hover:border-[#d68a27]",
} as const;

const LEGEND_ITEMS = [
  { label: VISIT_TIME_SLOT_TEXT.legendAvailable, dot: "bg-[#27a77e]" },
  { label: VISIT_TIME_SLOT_TEXT.legendSelected, dot: "bg-[#2464ec]" },
  { label: VISIT_TIME_SLOT_TEXT.legendLimited, dot: "bg-[#dce2ea]" },
] as const;

export function VisitTimeLegend() {
  return (
    <span
      data-visit-time-legend=""
      className="inline-flex shrink-0 items-center gap-[11px] whitespace-nowrap text-[12px] text-[#65758b] max-[550px]:gap-1.5 max-[380px]:gap-[5px] max-[380px]:text-[11px]"
    >
      {LEGEND_ITEMS.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1">
          <span aria-hidden="true" className={`h-[9px] w-[9px] rounded-[3px] ${item.dot}`} />
          {item.label}
        </span>
      ))}
    </span>
  );
}

/** 네 칸씩 줄을 나눈다 — 모자란 자리는 null 로 채워 열 폭을 지킨다. */
function slotRows(slots: readonly VisitSlot[]): (VisitSlot | null)[][] {
  const rows: (VisitSlot | null)[][] = [];
  for (let start = 0; start < slots.length; start += COLUMNS) {
    rows.push(Array.from({ length: COLUMNS }, (_, column) => slots[start + column] ?? null));
  }
  return rows;
}

export interface VisitTimeSlotGridProps {
  days: readonly VisitSlotDay[];
  /** 지금 방문일시(datetime-local 값) — 칸 id 와 같으면 선택 */
  value: string;
  onPick: (slot: VisitSlot) => void;
  disabled?: boolean;
}

export default function VisitTimeSlotGrid({ days, value, onPick, disabled = false }: VisitTimeSlotGridProps) {
  return (
    <div className="flex flex-col gap-[17px]">
      {days.map((day) => (
        <div key={day.dateKey}>
          <div className="flex items-center justify-between gap-2">
            <strong className="text-[14px] font-bold text-wedly-navy">{day.dateLabel}</strong>
            <span className="text-[12px] font-semibold text-[#087a58]">{`${day.availableCount}개 가능`}</span>
          </div>
          <table
            aria-label={`${day.dateLabel} 방문 시간`}
            className="-mx-1.5 -mb-1.5 mt-[3px] w-[calc(100%+12px)] table-fixed border-separate border-spacing-1.5"
          >
            <tbody>
              {slotRows(day.slots).map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((slot, column) => {
                    if (slot === null) return <td key={column} aria-hidden="true" className="p-0" />;
                    const selected = slot.id === value;
                    const plainTone = slot.available ? "available" : "limited";
                    const selectedTone = slot.available ? "selected" : "selectedLimited";
                    const tone = selected ? selectedTone : plainTone;
                    return (
                      <td key={slot.id} className="p-0">
                        <button
                          type="button"
                          data-slot-id={slot.id}
                          aria-label={slot.ariaLabel}
                          aria-pressed={selected}
                          disabled={disabled}
                          onClick={() => onPick(slot)}
                          className={`h-[42px] w-full cursor-pointer rounded-[9px] border text-[14px] font-[650] tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-1 disabled:cursor-default disabled:opacity-50 max-[550px]:text-[13px] ${SLOT_TONE_CLASS[tone]}`}
                        >
                          {selected && (
                            <span aria-hidden="true" className="text-[12px]">
                              {"✓ "}
                            </span>
                          )}
                          {slot.time}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
