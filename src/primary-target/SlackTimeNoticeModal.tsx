"use client";

// NO.981 「섭외 지역·시간 변경 안내」 정중앙 차단형 모달 — ERP·일루아 1차 DB 오토콜 공용.
// - 배경 클릭·ESC 키·다른 화면 조작을 모두 막고, 하단 「확인」 버튼을 누르기 전까지 닫히지 않는다.
// - 시간 조건이 없는 지역까지 전부 보이고, 확인 사본과 비교한 신규·변경됨·마감 지역을 강조한다.
// - 확인 후에는 오토콜 막대의 「지역·시간 안내」 단추로 언제든 다시 열 수 있다.
import { useMemo, useRef } from "react";
import { cn } from "../ui/cn";
import { noticeButtonClass } from "./notice-button-class";
import type { TimeNoticeChanges } from "./slack-time-notice";
import type { SlackScheduleNoticeItem } from "./types";
import { useBlockingDialog } from "./use-blocking-dialog";

export interface SlackTimeNoticeModalProps {
  open: boolean;
  items: readonly SlackScheduleNoticeItem[];
  changes?: TimeNoticeChanges;
  /** 지금 통화·열린 업체 주소가 들어가는 요청 id(ERP schedule-check 응답) — 없으면 빈 목록 */
  matchedItemIds: readonly string[] | ReadonlySet<string>;
  updatedAt: string | null;
  onConfirm: () => void;
  /** 확인을 누르면 바로 다음 번호를 건다(아래 띠에 안내 한 줄) */
  dialAfterConfirm?: boolean;
}

const EMPTY_CHANGES: TimeNoticeChanges = { newIds: [], changedIds: [], removed: [] };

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

/**
 * 안내 창 목록 정렬(순수 함수, 입력 배열을 바꾸지 않는다).
 * 1순위 신규·변경됨 항목, 2순위 지금 통화 업체(matchedItemIds), 3순위 나머지 — 같은 순위 안은 받은 순서 그대로.
 */
export function orderNoticeItems(
  items: readonly SlackScheduleNoticeItem[],
  changes?: TimeNoticeChanges,
  matchedItemIds?: readonly string[] | ReadonlySet<string>,
): SlackScheduleNoticeItem[] {
  const newSet = new Set(changes?.newIds ?? []);
  const changedSet = new Set(changes?.changedIds ?? []);
  const matchedSet = matchedItemIds ? new Set(matchedItemIds) : new Set<string>();
  const rankOf = (id: string): number => {
    if (newSet.has(id) || changedSet.has(id)) return 0;
    if (matchedSet.has(id)) return 1;
    return 2;
  };
  return [...items].sort((a, b) => rankOf(a.id) - rankOf(b.id));
}

export default function SlackTimeNoticeModal({
  open,
  items,
  changes,
  matchedItemIds,
  updatedAt,
  onConfirm,
  dialAfterConfirm = false,
}: SlackTimeNoticeModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  // 모달이 열려 있는 동안 ESC 차단·Tab 포커스 가둠·배경 스크롤 차단 + 확인 버튼 자동 초점
  useBlockingDialog(open, dialogRef, confirmRef);

  const orderedItems = useMemo(
    () => orderNoticeItems(items, changes, matchedItemIds),
    [items, changes, matchedItemIds],
  );

  if (!open) return null;

  const resolvedChanges = changes ?? EMPTY_CHANGES;
  const newSet = new Set(resolvedChanges.newIds);
  const changedSet = new Set(resolvedChanges.changedIds);
  const matchedSet = new Set(matchedItemIds);
  const hasManual = items.some((item) => item.source === "manual");

  const changeSummaryParts: string[] = [];
  if (resolvedChanges.newIds.length > 0) changeSummaryParts.push(`신규 ${resolvedChanges.newIds.length}`);
  if (resolvedChanges.changedIds.length > 0) changeSummaryParts.push(`변경 ${resolvedChanges.changedIds.length}`);
  if (resolvedChanges.removed.length > 0) changeSummaryParts.push(`마감 ${resolvedChanges.removed.length}`);

  const updatedLabel = updatedAt ? formatKstShort(updatedAt) : "";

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
        className="flex max-h-[88vh] w-full max-w-[760px] flex-col overflow-hidden rounded-wedly-card border border-wedly-bd-blue bg-white shadow-wedly-overlay animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 상단 헤더 (닫기 ×·최소화 없음 — 확인 버튼으로만 닫힘) */}
        <div className="flex items-start gap-3.5 border-b border-wedly-bd bg-wedly-bg-page px-5 py-4">
          <div
            aria-hidden="true"
            className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-wedly-accent text-white shadow-sm"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 10.4 3.3 2a1 1 0 1 1-1 1.7l-3.8-2.3A1 1 0 0 1 11 13V7a1 1 0 0 1 2 0v5.4z" />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 id="slack-time-notice-title" className="text-wedly-value font-bold text-wedly-navy">
                섭외 지역·시간 변경 안내
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-wedly-bd bg-white px-2.5 py-0.5 text-wedly-sub font-semibold text-wedly-t1 shadow-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-wedly-green" />
                실시간 · {orderedItems.length}건
              </span>
            </div>
            <p className="mt-1 break-keep text-wedly-section font-semibold text-wedly-t1">
              {hasManual
                ? "#협업-하이브 섭외 요청과 관리자가 직접 넣은 지역과 날짜·시간입니다. 확인한 뒤 통화를 진행해 주세요."
                : "#협업-하이브 섭외 요청의 지역과 날짜·시간입니다. 확인한 뒤 통화를 진행해 주세요."}
            </p>
            {changeSummaryParts.length > 0 && (
              <p className="mt-1.5 text-wedly-section font-bold text-wedly-accent-ink">
                {changeSummaryParts.join(" · ")}
              </p>
            )}
          </div>
        </div>

        {/* 지역별 날짜·시간 조건 목록 (안쪽 목록만 세로 스크롤) */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {orderedItems.length === 0 ? (
            <div className="rounded-wedly-inner border border-wedly-bd bg-wedly-bg-gray px-4 py-8 text-center text-wedly-section font-semibold text-wedly-t2">
              지금 걸 수 있는 섭외 지역이 없습니다.
            </div>
          ) : (
            orderedItems.map((item) => {
              const isNew = newSet.has(item.id);
              const isChanged = changedSet.has(item.id);
              const isCurrent = matchedSet.has(item.id);
              const regionList = item.regions.map((region) => region.trim()).filter(Boolean);
              const regionHeading = regionList.length > 0 ? regionList.join(" · ") : item.label;
              const trimmedLabel = item.label.trim();
              const showSubLabel = trimmedLabel !== "" && trimmedLabel !== regionHeading;
              const receivedLabel = formatKstShort(item.receivedAt);
              const c = item.constraint;
              const realExclusions = c ? c.exclusions.filter((ex) => ex.gap !== true) : [];

              const cardBorderClass = isNew
                ? "border-2 border-wedly-accent shadow-wedly-resting"
                : isChanged
                  ? "border-2 border-wedly-gold shadow-wedly-resting"
                  : isCurrent
                    ? "border-2 border-wedly-accent shadow-wedly-resting"
                    : "border border-wedly-bd";

              return (
                <article key={item.id} className={cn("rounded-wedly-inner bg-white p-4", cardBorderClass)}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="break-keep text-wedly-page font-bold text-wedly-navy">{regionHeading}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isNew && (
                        <span className="rounded-full bg-wedly-accent px-2.5 py-0.5 text-wedly-sub font-bold text-white">
                          신규
                        </span>
                      )}
                      {isChanged && (
                        <span className="rounded-full border border-wedly-gold bg-wedly-bg-yellow px-2.5 py-0.5 text-wedly-sub font-bold text-wedly-gold-ink">
                          변경됨
                        </span>
                      )}
                      {isCurrent && (
                        <span className="rounded-full bg-wedly-bg-blue px-2.5 py-0.5 text-wedly-sub font-semibold text-wedly-accent-ink">
                          지금 통화 업체
                        </span>
                      )}
                    </div>
                  </div>

                  {(showSubLabel || receivedLabel !== "") && (
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-wedly-sub text-wedly-t2">
                      {showSubLabel ? <span className="break-keep">{trimmedLabel}</span> : <span />}
                      {receivedLabel !== "" && <span className="shrink-0 tabular-nums">{receivedLabel}</span>}
                    </div>
                  )}

                  {/* 핵심 날짜·허용·제외 시간 격리 회색 층 */}
                  <div className="mt-3 rounded-xl border border-wedly-bd/70 bg-wedly-bg-gray px-3.5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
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
                  </div>

                  {item.rawSummary !== "" && (
                    <p className="mt-2.5 break-keep border-t border-dashed border-wedly-bd pt-2 text-wedly-sub text-wedly-t2">
                      “{item.rawSummary}”
                    </p>
                  )}
                </article>
              );
            })
          )}

          {resolvedChanges.removed.length > 0 && (
            <section className="rounded-wedly-inner border border-wedly-bd-red bg-wedly-bg-red px-4 py-3">
              <h3 className="text-wedly-section font-bold text-wedly-red-ink">마감·제외된 지역</h3>
              <p className="mt-1 break-keep text-wedly-section font-semibold text-wedly-red-ink line-through">
                {resolvedChanges.removed.join(" · ")}
              </p>
            </section>
          )}
        </div>

        {/* 하단 확인 바 */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-wedly-bd bg-wedly-bg-page px-5 py-4">
          <div className="min-w-0 flex-1 space-y-0.5">
            {dialAfterConfirm && (
              <p className="break-keep text-wedly-section font-bold text-wedly-accent-ink">
                확인을 누르면 바로 다음 번호로 전화를 겁니다.
              </p>
            )}
            <p className="break-keep text-wedly-sub text-wedly-t2">
              확인 후에도 오토콜 막대의 <strong className="text-wedly-navy">「지역·시간 안내」</strong> 단추로 다시 열 수 있습니다
              {updatedLabel !== "" ? (
                <span className="ml-1.5 text-wedly-muted tabular-nums">({updatedLabel} 갱신)</span>
              ) : null}
            </p>
          </div>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            className={noticeButtonClass("primary", "lg", "min-w-[140px]")}
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
}
