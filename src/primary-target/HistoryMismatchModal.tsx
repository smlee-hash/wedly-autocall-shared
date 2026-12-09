"use client";

// NO.874 「날짜·시간 조건 이탈 재안내」 정중앙 차단형 모달 — ERP 1차 DB 오토콜과 같은 화면·같은 동작.
// - 배경 클릭·ESC 키·다른 화면 조작을 모두 막고, 팝업 안 버튼(「입력 수정하기」 / 「조건 확인함 · 그대로 저장」)으로만 닫힌다.
// - 내가 입력한 일정(빨강) vs 현재 허용·제외 조건(파랑)을 2단 시각 대비로 표시한다.
import { Fragment, useRef } from "react";
import { noticeButtonClass } from "./notice-button-class";
import type { ScheduleMismatch } from "./types";
import { useBlockingDialog } from "./use-blocking-dialog";

export interface HistoryMismatchModalProps {
  open: boolean;
  mismatch: ScheduleMismatch | null;
  companyName: string;
  sourceLabel: string;
  onEdit: () => void;
  onForceSave: () => void;
}

function renderHighlightedQuote(text: string, highlights: string[]) {
  const phrases = [...new Set(highlights.map((h) => h.trim()).filter(Boolean))];
  if (phrases.length === 0) return text;
  const escaped = phrases.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "g");
  const parts = text.split(re);
  return parts.map((part, idx) =>
    phrases.includes(part) ? (
      <mark key={idx} className="rounded bg-wedly-bg-red px-1 py-0.5 font-bold text-wedly-red-ink">
        {part}
      </mark>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    ),
  );
}

export default function HistoryMismatchModal({
  open,
  mismatch,
  companyName,
  sourceLabel,
  onEdit,
  onForceSave,
}: HistoryMismatchModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const editBtnRef = useRef<HTMLButtonElement>(null);

  // 모달 열림 중 ESC 차단·Tab 포커스 가둠 + 기본 권장 버튼(입력 수정하기)에 자동 포커스
  useBlockingDialog(open, dialogRef, editBtnRef);

  if (!open || !mismatch) return null;

  const { matchedItem, detectedLabel, reasons, highlights, rawText } = mismatch;
  const constraint = matchedItem.constraint;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="history-mismatch-title"
      className="fixed inset-0 z-[98] flex items-center justify-center bg-wedly-navy/55 p-4"
      onClick={(e) => {
        // 배경 클릭으로 닫히지 않도록 차단
        e.stopPropagation();
      }}
    >
      <div
        ref={dialogRef}
        className="flex max-h-[88vh] w-full max-w-[680px] flex-col overflow-hidden rounded-wedly-card border-2 border-wedly-bd-red bg-white shadow-wedly-overlay animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 상단 경고 헤더 */}
        <div className="flex items-center gap-3.5 border-b border-wedly-bd bg-white px-5 py-4">
          <div
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-wedly-red text-white shadow-sm"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2L1 21h22L12 2zm1 15h-2v-2h2v2zm0-4h-2V9h2v4z" />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="history-mismatch-title" className="text-wedly-section font-bold text-wedly-navy">
              섭외 가능한 날짜·시간 조건과 맞지 않습니다
            </h2>
            <p className="mt-0.5 break-keep text-wedly-hint text-wedly-t2">
              {matchedItem.label} · {companyName || "업체"} · {sourceLabel}
            </p>
          </div>
        </div>

        {/* 2단 시각 대비 본문 */}
        <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {/* 왼쪽: 내가 입력한 일정 (빨강 강조) */}
            <div className="flex flex-col gap-2.5 rounded-wedly-inner border-2 border-wedly-bd-red bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-wedly-red-ink">내가 입력한 일정</span>
                <span className="rounded-full bg-wedly-bg-red px-2.5 py-0.5 text-xs font-bold text-wedly-red-ink">
                  조건 이탈
                </span>
              </div>
              <div className="text-wedly-value font-bold tracking-tight text-wedly-red-ink tabular-nums">
                {detectedLabel}
              </div>
              <div className="space-y-1 rounded-xl bg-wedly-bg-red px-3 py-2 text-xs font-bold text-wedly-red-ink">
                {reasons.map((r, i) => (
                  <p key={i} className="break-keep">
                    {r}
                  </p>
                ))}
              </div>
              <div>
                <div className="mb-1 text-wedly-label font-semibold text-wedly-muted">입력한 메모 내용</div>
                <div className="break-keep rounded-xl bg-wedly-bg-gray px-3 py-2 text-wedly-sub text-wedly-t1">
                  “{renderHighlightedQuote(rawText, highlights)}”
                </div>
              </div>
            </div>

            {/* 오른쪽: 현재 허용·제외 조건 (파랑 강조) */}
            <div className="flex flex-col gap-2.5 rounded-wedly-inner border-2 border-wedly-bd-blue bg-wedly-bg-page p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-wedly-accent-ink">{matchedItem.label} 허용·제외 조건</span>
                <span className="rounded-full bg-wedly-bg-blue px-2.5 py-0.5 text-xs font-semibold text-wedly-accent-ink">
                  슬랙 요청 기준
                </span>
              </div>
              {constraint?.dateLabel && (
                <div className="text-wedly-value font-bold tracking-tight text-wedly-navy tabular-nums">
                  {constraint.dateLabel}
                </div>
              )}
              {constraint && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {constraint.allowLabel !== "" && (
                    <span className="inline-flex items-center rounded-lg border border-wedly-bd-green bg-white px-2.5 py-1 text-wedly-sub font-bold text-wedly-green-ink tabular-nums">
                      허용 · {constraint.allowLabel}
                    </span>
                  )}
                  {constraint.exclusions.map((ex, idx) => (
                    <span
                      key={`${ex.startMinute}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-wedly-bd-red bg-wedly-bg-red px-2.5 py-1 text-wedly-sub font-bold text-wedly-red-ink"
                    >
                      <span aria-hidden="true">✕</span>
                      {ex.label}
                    </span>
                  ))}
                </div>
              )}
              {matchedItem.rawSummary !== "" && (
                <div>
                  <div className="mb-1 text-wedly-label font-semibold text-wedly-muted">슬랙 요청 원문 (#협업-하이브)</div>
                  <div className="break-keep rounded-xl border border-wedly-bd bg-white px-3 py-2 text-xs text-wedly-t2">
                    {matchedItem.rawSummary}
                  </div>
                </div>
              )}
            </div>
          </div>

          <p className="break-keep rounded-xl bg-wedly-bg-gray px-3.5 py-2.5 text-xs text-wedly-t2">
            잘못된 날짜·시간으로 섭외가 잡히지 않도록 저장을 잠시 멈췄습니다.{" "}
            <strong className="text-wedly-navy">입력 수정하기</strong>를 누르면 방금 적던 칸으로 바로 돌아갑니다.
          </p>
        </div>

        {/* 하단 버튼 위계: 왼쪽 보조(예외 그대로 저장) / 오른쪽 주 파랑 권장(입력 수정하기) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-wedly-bd bg-wedly-bg-page px-5 py-3.5">
          <button type="button" onClick={onForceSave} className={noticeButtonClass("secondary", "sm")}>
            조건 확인함 · 그대로 저장
          </button>
          <button
            ref={editBtnRef}
            type="button"
            onClick={onEdit}
            className={noticeButtonClass("primary", "lg", "min-w-[148px]")}
          >
            입력 수정하기
          </button>
        </div>
      </div>
    </div>
  );
}
