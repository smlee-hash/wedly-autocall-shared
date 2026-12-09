"use client";

// NO.874 「섭외 날짜·시간 안내」 정중앙 차단형 모달 — ERP 1차 DB 오토콜과 같은 화면·같은 동작.
// - 배경 클릭·ESC 키·다른 화면 조작을 모두 막고, 하단 「확인」 버튼을 누르기 전까지 닫히지 않는다.
// - 확인 후에는 오토콜 막대의 「시간 안내」 버튼으로 언제든 다시 열 수 있다.
// - 「지금 통화 업체」 표시와 맨 앞 정렬은 ERP 가 알려 주는 matchedItemIds 로 한다(앱이 지역 규칙을 따로 갖지 않는다).
import { useMemo, useRef } from "react";
import { cn } from "../ui/cn";
import { noticeButtonClass } from "./notice-button-class";
import type { SlackScheduleNoticeItem } from "./types";
import { useBlockingDialog } from "./use-blocking-dialog";

export interface SlackTimeNoticeModalProps {
  open: boolean;
  items: readonly SlackScheduleNoticeItem[];
  /** 지금 통화·열린 업체 주소가 들어가는 요청 id(ERP schedule-check 응답) — 없으면 빈 목록 */
  matchedItemIds: readonly string[];
  updatedAt: string;
  onConfirm: () => void;
}

export function formatKstShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/** 시간 조건이 있는 요청만, 지금 통화 업체가 들어가는 요청을 맨 앞으로(나머지 차례는 그대로) */
export function orderTimeNoticeItems(
  items: readonly SlackScheduleNoticeItem[],
  matchedItemIds: readonly string[],
): SlackScheduleNoticeItem[] {
  const withTime = items.filter((item) => item.constraint !== null);
  if (matchedItemIds.length === 0) return withTime;
  const matched = new Set(matchedItemIds);
  return [...withTime].sort((a, b) => (matched.has(b.id) ? 1 : 0) - (matched.has(a.id) ? 1 : 0));
}

export default function SlackTimeNoticeModal({
  open,
  items,
  matchedItemIds,
  updatedAt,
  onConfirm,
}: SlackTimeNoticeModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  // 모달이 열려 있는 동안 ESC 차단·Tab 포커스 가둠·배경 스크롤 차단 + 확인 버튼 자동 초점
  useBlockingDialog(open, dialogRef, confirmRef);

  const timeItems = useMemo(() => orderTimeNoticeItems(items, matchedItemIds), [items, matchedItemIds]);

  if (!open || timeItems.length === 0) return null;

  const matched = new Set(matchedItemIds);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="slack-time-notice-title"
      className="fixed inset-0 z-[95] flex items-center justify-center bg-wedly-navy/50 p-4"
      onClick={(e) => {
        // 배경 클릭으로 닫히지 않도록 차단
        e.stopPropagation();
      }}
    >
      <div
        ref={dialogRef}
        className="flex max-h-[86vh] w-full max-w-[560px] flex-col overflow-hidden rounded-wedly-card border border-wedly-bd-blue bg-white shadow-wedly-overlay animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 상단 헤더 (닫기 ×·최소화 없음 — 확인 버튼으로만 닫힘) */}
        <div className="flex items-center gap-3 border-b border-wedly-bd bg-wedly-bg-page px-5 py-4">
          <div
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-wedly-accent text-white shadow-sm"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 10.4 3.3 2a1 1 0 1 1-1 1.7l-3.8-2.3A1 1 0 0 1 11 13V7a1 1 0 0 1 2 0v5.4z" />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="slack-time-notice-title" className="text-wedly-section font-bold text-wedly-navy">
                섭외 날짜·시간 안내
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-wedly-bd bg-white px-2.5 py-0.5 text-xs font-medium text-wedly-t1 shadow-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-wedly-green" />
                실시간 · {timeItems.length}건
              </span>
            </div>
            <p className="mt-0.5 break-keep text-wedly-hint text-wedly-t2">
              #협업-하이브 섭외 요청 조건입니다. 아래 날짜·시간을 확인한 뒤 통화를 진행해 주세요.
            </p>
          </div>
        </div>

        {/* 지역별 날짜·시간 조건 목록 */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {timeItems.map((item) => {
            const isCurrent = matched.has(item.id);
            const c = item.constraint!;
            return (
              <article
                key={item.id}
                className={cn(
                  "rounded-wedly-inner bg-white p-3.5",
                  isCurrent ? "border-2 border-wedly-accent shadow-wedly-resting" : "border border-wedly-bd",
                )}
              >
                <div className="mb-2.5 flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-wedly-section font-semibold text-wedly-navy">{item.label}</span>
                    {isCurrent && (
                      <span className="rounded-full bg-wedly-bg-blue px-2 py-0.5 text-xs font-semibold text-wedly-accent-ink">
                        지금 통화 업체
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 text-wedly-hint text-wedly-muted tabular-nums">
                    {formatKstShort(item.receivedAt)}
                  </span>
                </div>

                {/* 핵심 날짜·허용·제외 시간 격리 회색 층 */}
                <div className="rounded-xl border border-wedly-bd/70 bg-wedly-bg-gray px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {c.dateLabel !== "" && (
                      <span className="inline-flex items-center rounded-lg bg-wedly-navy px-2.5 py-1 text-xs font-bold text-white tabular-nums">
                        {c.dateLabel}
                      </span>
                    )}
                    {c.allowLabel !== "" && (
                      <span className="inline-flex items-center rounded-lg border border-wedly-bd-green bg-white px-2.5 py-1 text-wedly-sub font-bold text-wedly-green-ink tabular-nums">
                        허용 · {c.allowLabel}
                      </span>
                    )}
                    {c.exclusions.map((ex, idx) => (
                      <span
                        key={`${ex.startMinute}-${idx}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-wedly-bd-red bg-wedly-bg-red px-2.5 py-1 text-wedly-sub font-bold text-wedly-red-ink"
                      >
                        <span aria-hidden="true">✕</span>
                        {ex.label}
                      </span>
                    ))}
                  </div>
                </div>

                {item.rawSummary !== "" && (
                  <p className="mt-2.5 break-keep border-t border-dashed border-wedly-bd pt-2 text-wedly-hint text-wedly-t2">
                    “{item.rawSummary}”
                  </p>
                )}
              </article>
            );
          })}
        </div>

        {/* 하단 확인 바 */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-wedly-bd bg-wedly-bg-page px-5 py-3.5">
          <div className="text-wedly-hint text-wedly-t2">
            확인 후에도 오토콜 막대의 <strong className="text-wedly-navy">시간 안내</strong> 버튼에서 다시 열 수 있습니다
            {updatedAt ? <span className="ml-1.5 text-wedly-muted tabular-nums">({formatKstShort(updatedAt)} 갱신)</span> : null}
          </div>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            className={noticeButtonClass("primary", "lg", "min-w-[120px]")}
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
}
