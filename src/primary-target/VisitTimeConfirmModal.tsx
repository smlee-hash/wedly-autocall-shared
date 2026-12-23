"use client";

// NO.1059 예약이 어렵거나 시간표에 없는 방문일시를 접수하기 전에 한 번 묻는 차단형 창 — 틀은 HistoryMismatchModal 과 같다.
import { useId, useRef } from "react";
import { useBlockingDialog } from "./use-blocking-dialog";
import { VISIT_TIME_SLOT_TEXT, formatVisitAt, visitTimeHint, type VisitTimeWarningStatus } from "./visit-time-slots";

export interface VisitTimeConfirmModalProps {
  visitAt: string;
  status: VisitTimeWarningStatus;
  onBack: () => void;
  onAccept: () => void;
}

const BUTTON_CLASS =
  "h-[42px] cursor-pointer rounded-[9px] border text-[14px] font-[650] max-[550px]:text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-2";

export default function VisitTimeConfirmModal({ visitAt, status, onBack, onAccept }: VisitTimeConfirmModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useBlockingDialog(true, dialogRef, backRef, onBack);

  return (
    <div
      data-visit-time-confirm=""
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      className="fixed inset-0 z-[98] flex items-center justify-center bg-[#10213765] p-4"
      onClick={(e) => {
        // 배경 클릭으로 닫히지 않도록 차단
        e.stopPropagation();
      }}
    >
      <div
        ref={dialogRef}
        className="w-[min(360px,92vw)] animate-modal-in rounded-2xl bg-white p-6 shadow-[0_18px_60px_#10243830]"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="break-keep text-wedly-section font-bold text-wedly-navy">
          {VISIT_TIME_SLOT_TEXT.confirmTitle}
        </h2>
        <div id={bodyId} className="mt-[10px] flex flex-col gap-[5px] break-keep text-[14px] leading-[21px]">
          {/* 첨부 원본의 색·글자 크기·여백이라 임의값 클래스를 쓴다 */}
          <strong className="font-bold tabular-nums text-[#a15109]">
            {formatVisitAt(visitAt, { withYear: true })}
          </strong>
          <p className="m-0 text-[#47576e]">
            {`${visitTimeHint(status)} ${VISIT_TIME_SLOT_TEXT.confirmTail}`}
          </p>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button ref={backRef} type="button" onClick={onBack} className={`${BUTTON_CLASS} border-[#ccd6e3] bg-white text-[#334963]`}>
            {VISIT_TIME_SLOT_TEXT.confirmBack}
          </button>
          <button type="button" onClick={onAccept} className={`${BUTTON_CLASS} border-[#2464ec] bg-[#2464ec] text-white`}>
            {VISIT_TIME_SLOT_TEXT.confirmAccept}
          </button>
        </div>
      </div>
    </div>
  );
}
