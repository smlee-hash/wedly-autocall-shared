"use client";

// NO.981 오토콜 막대의 「지역·시간 안내」 단추와 「지역·시간 변경 · 통화 종료 후 안내」 표식.
import { cn } from "../ui/cn";

export interface TimeNoticeControlsProps {
  /** 슬랙 섭외 요청 전체 항목 수(시간 조건 없는 지역 포함) */
  count: number;
  /** 통화 중에 지역·시간 변경이 도착해 통화 종료 뒤 안내를 기다리는 중 */
  deferred: boolean;
  onOpen: () => void;
}

export default function TimeNoticeControls({ count, deferred, onOpen }: TimeNoticeControlsProps) {
  return (
    <>
      {deferred && (
        <span className="inline-flex items-center gap-1 rounded-full border border-wedly-bd-blue bg-wedly-bg-blue px-2.5 py-0.5 text-xs font-semibold text-wedly-accent-ink">
          <span className="h-1.5 w-1.5 rounded-full bg-wedly-accent" />
          지역·시간 변경 · 통화 종료 후 안내
        </span>
      )}
      <button
        type="button"
        onClick={onOpen}
        aria-label={`지역·시간 안내 ${count}건`}
        className={`text-wedly-hint ${cn(
          "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-1",
          count > 0
            ? "border-wedly-bd-blue bg-white text-wedly-accent-ink hover:bg-wedly-bg-blue/60"
            : "border-wedly-bd bg-white text-wedly-t1 hover:bg-wedly-bg-gray",
        )}`}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        <span>지역·시간 안내</span>
        <span
          className={`text-wedly-label ${cn(
            "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 font-bold tabular-nums",
            count > 0 ? "bg-wedly-accent text-white" : "bg-wedly-bg-gray text-wedly-t2",
          )}`}
        >
          {count}
        </span>
      </button>
    </>
  );
}
