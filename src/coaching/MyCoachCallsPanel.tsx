"use client";

// NO.1014 오토콜 응대 코칭 — 「반론 응대 모음 · 내 통화 코칭」(시안 #sub-mine).
// 처음엔 모든 줄이 접혀 있고 한 번에 한 줄만 펼친다. 좁은 화면(980px 이하)에서는 상호·결과·화살표만 보인다.
import { useState } from "react";
import { cn } from "../ui/cn";
import CoachExampleCard from "./CoachExampleCard";
import { OBJECTION_KIND_LABEL, type CoachCall, type CoachVote, type ObjectionKind } from "./types";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function formatKstDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const kst = new Date(date.getTime() + KST_OFFSET_MS);
  const month = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const day = String(kst.getUTCDate()).padStart(2, "0");
  const hour = String(kst.getUTCHours()).padStart(2, "0");
  const minute = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${month}/${day} ${hour}:${minute}`;
}

function formatDuration(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes > 0 ? `${minutes}분 ${seconds}초` : `${seconds}초`;
}

export interface MyCoachCallsPanelProps {
  calls: CoachCall[];
  onVote: (attemptId: string, exampleId: string, vote: CoachVote) => void;
  onViewKind: (kind: ObjectionKind) => void;
  clipUrl: (exampleId: string) => string;
}

export default function MyCoachCallsPanel({ calls, onVote, onViewKind, clipUrl }: MyCoachCallsPanelProps) {
  const [openAttemptId, setOpenAttemptId] = useState<string | null>(null);
  const [selectedObjIndex, setSelectedObjIndex] = useState(0);

  if (calls.length === 0) {
    return (
      <div className="rounded-2xl border border-wedly-bd bg-white px-5 py-7 text-center">
        <h3 className="mb-1.5 mt-0 text-wedly-sub font-bold text-wedly-t1">반론이 나온 내 통화가 아직 없습니다</h3>
        <p className="m-0 text-[13px] leading-5 text-wedly-t2">
          최근 30일 동안 분석이 끝난 내 통화 중 반론이 나온 통화가 여기에 쌓입니다.
          <br />
          통화가 끝나면 서버가 뒤에서 분석하니 따로 하실 일은 없습니다.
        </p>
      </div>
    );
  }

  function toggleRow(attemptId: string) {
    setOpenAttemptId((prev) => (prev === attemptId ? null : attemptId));
    setSelectedObjIndex(0);
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-wedly-bd bg-white">
      <div className="grid grid-cols-[minmax(120px,1.2fr)_110px_80px_90px_minmax(0,2fr)_24px] gap-2.5 bg-wedly-bg-gray px-4 py-2 text-xs font-semibold text-wedly-t2 max-[980px]:grid-cols-[1fr_90px_24px]">
        <span>상호</span>
        <span className="max-[980px]:hidden">통화 시각</span>
        <span className="max-[980px]:hidden">통화 길이</span>
        <span>결과</span>
        <span className="max-[980px]:hidden">나온 반론</span>
        <span />
      </div>

      {calls.map((call, idx) => {
        const open = openAttemptId === call.attemptId;
        const company = call.companyLabel.trim() !== "" ? call.companyLabel : "상호 모름";
        const safeIndex = selectedObjIndex < call.objections.length ? selectedObjIndex : 0;
        const activeObj = open ? (call.objections[safeIndex] ?? null) : null;
        const primaryExample = activeObj?.examples[0] ?? null;
        const currentVote = primaryExample ? call.feedback[primaryExample.id] : undefined;

        return (
          <div key={call.attemptId} className={cn(idx > 0 && "border-t border-wedly-bd")}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => toggleRow(call.attemptId)}
              className={cn(
                "grid w-full cursor-pointer grid-cols-[minmax(120px,1.2fr)_110px_80px_90px_minmax(0,2fr)_24px] items-center gap-2.5 px-4 py-3 text-left text-[13px] text-wedly-t1 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-wedly-accent max-[980px]:grid-cols-[1fr_90px_24px]",
                open ? "bg-wedly-bg-page" : "bg-white hover:bg-wedly-bg-page",
              )}
            >
              <span className="font-bold">{company}</span>
              <span className="text-wedly-t2 tabular-nums max-[980px]:hidden">{formatKstDateTime(call.savedAt)}</span>
              <span className="text-wedly-t2 tabular-nums max-[980px]:hidden">{formatDuration(call.talkSec)}</span>
              <span>
                {call.outcomeLabel !== null ? (
                  <span
                    className={cn(
                      "inline-block rounded-full px-2 py-px text-xs font-bold",
                      call.outcomeLabel === "방문접수"
                        ? "bg-wedly-bg-green text-wedly-green-ink"
                        : "bg-wedly-bg-gray text-wedly-t2",
                    )}
                  >
                    {call.outcomeLabel}
                  </span>
                ) : (
                  <span className="text-wedly-t2">–</span>
                )}
              </span>
              <span className="flex flex-wrap gap-1 max-[980px]:hidden">
                {call.objections.map((obj, j) => (
                  <span
                    key={`${obj.kind}-${j}`}
                    className="inline-flex h-5 items-center rounded-full bg-wedly-bg-yellow px-2 text-[11px] font-bold text-wedly-gold-ink"
                  >
                    {OBJECTION_KIND_LABEL[obj.kind]}
                  </span>
                ))}
              </span>
              <span
                aria-hidden="true"
                className={cn("inline-block text-center text-wedly-t2 transition-transform duration-150", open && "rotate-90")}
              >
                ›
              </span>
            </button>

            {open && activeObj !== null && (
              <div className="flex flex-col gap-3 bg-wedly-bg-page px-4 pb-4 pt-1">
                {call.objections.length > 1 && (
                  <div role="group" aria-label="반론 고르기" className="flex flex-wrap gap-1.5">
                    {call.objections.map((obj, j) => {
                      const active = j === safeIndex;
                      return (
                        <button
                          key={`${obj.kind}-${j}`}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedObjIndex(j)}
                          className={cn(
                            "h-7 cursor-pointer rounded-full border px-3 text-[13px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
                            active
                              ? "border-wedly-navy bg-wedly-navy text-white"
                              : "border-wedly-bd bg-white text-wedly-t2 hover:bg-wedly-bg-gray",
                          )}
                        >
                          {j + 1}. {OBJECTION_KIND_LABEL[obj.kind]}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 max-[980px]:grid-cols-1">
                  <div className="flex flex-col gap-3">
                    <div>
                      <p className="mb-1.5 mt-0 text-xs font-bold text-wedly-t2">고객이 한 말</p>
                      <p className="m-0 rounded-xl bg-wedly-bg-yellow px-3 py-2.5 text-sm leading-[21px] text-wedly-t1">
                        “{activeObj.quote}”
                        <small className="mt-1 block text-[11px] text-wedly-muted tabular-nums">
                          통화 {formatDuration(activeObj.atSec)}
                          {activeObj.context.trim() !== "" ? ` · ${activeObj.context}` : ""}
                        </small>
                      </p>
                    </div>

                    {activeObj.myReply.trim() !== "" && (
                      <div>
                        <p className="mb-1.5 mt-0 text-xs font-bold text-wedly-t2">내 응대</p>
                        <p className="m-0 rounded-xl bg-white px-3 py-2.5 text-sm leading-[21px] text-wedly-t1">
                          “{activeObj.myReply}”
                        </p>
                      </div>
                    )}

                    {activeObj.gapLine.trim() !== "" && (
                      <div className="rounded-xl bg-wedly-bg-blue px-3 py-2.5 text-[13px] leading-5 text-wedly-navy">
                        <span className="mb-0.5 block text-xs font-bold">차이 한 줄</span>
                        {activeObj.gapLine}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-3">
                    <p className="m-0 text-xs font-bold text-wedly-t2">이 반론에 우수 응대자는 이렇게 답했습니다</p>
                    {activeObj.examples.map((example, j) => (
                      <CoachExampleCard key={example.id} example={example} clipSrc={clipUrl(example.id)} top={j === 0} />
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {primaryExample !== null && (
                    <>
                      <span className="text-xs leading-[18px] text-wedly-t2">이 코칭이 도움이 됐나요?</span>
                      <button
                        type="button"
                        aria-pressed={currentVote === "helpful"}
                        onClick={() => onVote(call.attemptId, primaryExample.id, "helpful")}
                        className={cn(
                          "h-7 cursor-pointer rounded-lg border px-2.5 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
                          currentVote === "helpful"
                            ? "border-wedly-navy bg-wedly-navy font-semibold text-white"
                            : "border-wedly-bd bg-white text-wedly-t2 hover:bg-wedly-bg-gray",
                        )}
                      >
                        도움 됐어요
                      </button>
                      <button
                        type="button"
                        aria-pressed={currentVote === "not_fit"}
                        onClick={() => onVote(call.attemptId, primaryExample.id, "not_fit")}
                        className={cn(
                          "h-7 cursor-pointer rounded-lg border px-2.5 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
                          currentVote === "not_fit"
                            ? "border-wedly-navy bg-wedly-navy font-semibold text-white"
                            : "border-wedly-bd bg-white text-wedly-t2 hover:bg-wedly-bg-gray",
                        )}
                      >
                        안 맞아요
                      </button>
                    </>
                  )}
                  <span className="flex-1" />
                  <button
                    type="button"
                    onClick={() => onViewKind(activeObj.kind)}
                    className="inline-flex h-7 cursor-pointer items-center justify-center whitespace-nowrap rounded-[10px] bg-transparent px-2.5 text-[13px] font-bold text-wedly-t2 hover:bg-wedly-bg-gray focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent"
                  >
                    이 유형 모음 보기
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
