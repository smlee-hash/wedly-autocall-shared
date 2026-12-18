"use client";

// NO.1014 오토콜 응대 코칭 — 우수 응대 카드 한 장(시안 .best).
// 유형별 응대 모음과 내 통화 코칭 펼침 칸에서 함께 쓴다.
// replyText 안의 highlights 조각은 dangerouslySetInnerHTML 없이 React <mark> 노드로 나눠 그린다.
import { Fragment, useMemo } from "react";
import { cn } from "../ui/cn";
import ClipPlayButton from "./ClipPlayButton";
import { formatRate } from "./coaching-view";
import type { CoachExample } from "./types";

interface TextSegment {
  text: string;
  mark: boolean;
}

/**
 * replyText 에서 highlights 조각을 순서·위치에 맞게 찾아 겹침 없이 조각낸다.
 *  · 빈 문자열·못 찾은 조각은 건너뛴다.
 *  · 대소문자를 가리지 않고 찾되 화면에는 replyText 원본 글자를 그대로 남긴다.
 *  · 겹치거나 붙은 구간은 하나로 합쳐 중첩 <mark> 를 만들지 않는다.
 */
function splitHighlights(text: string, highlights: readonly string[]): TextSegment[] {
  if (text === "" || highlights.length === 0) return [{ text, mark: false }];

  const lower = text.toLowerCase();
  const spans: Array<{ start: number; end: number }> = [];
  let cursor = 0;

  for (const raw of highlights) {
    if (raw === "") continue;
    const needle = raw.toLowerCase();
    let idx = lower.indexOf(needle, cursor);
    if (idx === -1) idx = lower.indexOf(needle);
    if (idx === -1) continue;
    const end = idx + raw.length;
    spans.push({ start: idx, end });
    cursor = Math.max(cursor, end);
  }

  if (spans.length === 0) return [{ text, mark: false }];

  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: Array<{ start: number; end: number }> = [];
  for (const span of spans) {
    const prev = merged[merged.length - 1];
    if (prev && span.start <= prev.end) {
      prev.end = Math.max(prev.end, span.end);
    } else {
      merged.push({ ...span });
    }
  }

  const segments: TextSegment[] = [];
  let pos = 0;
  for (const span of merged) {
    if (span.start > pos) segments.push({ text: text.slice(pos, span.start), mark: false });
    segments.push({ text: text.slice(span.start, span.end), mark: true });
    pos = span.end;
  }
  if (pos < text.length) segments.push({ text: text.slice(pos), mark: false });

  return segments;
}

export interface CoachExampleCardProps {
  example: CoachExample;
  clipSrc: string;
  /** 목록의 첫 카드 강조(파란 테두리·옅은 바탕) */
  top?: boolean;
}

export default function CoachExampleCard({ example, clipSrc, top = false }: CoachExampleCardProps) {
  const segments = useMemo(() => splitHighlights(example.replyText, example.highlights), [example.replyText, example.highlights]);

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-[14px] border p-3",
        top ? "border-wedly-bd-blue bg-wedly-bg-page/60" : "border-wedly-bd bg-white",
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-wedly-t2 tabular-nums">
        <span className="font-bold text-wedly-navy">직원 순위 {example.staffRank}위</span>
        <span>{example.staffName}</span>
        <span>
          · 방문접수 {formatRate(example.visitRate)} · 조회 {formatRate(example.lookupRate)}
        </span>
      </div>
      <p className="m-0 text-sm leading-6 text-wedly-t1">
        “
        {segments.map((segment, idx) =>
          segment.mark ? (
            <mark key={idx} className="rounded bg-wedly-bg-blue px-0.5 text-wedly-navy">
              {segment.text}
            </mark>
          ) : (
            <Fragment key={idx}>{segment.text}</Fragment>
          ),
        )}
        ”
      </p>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-wedly-t2">
        <span>이 통화 결과</span>
        {example.outcomes.map((outcome, idx) => {
          const ok = outcome === "조회완료" || outcome === "방문접수";
          return (
            <Fragment key={`${outcome}-${idx}`}>
              {idx > 0 && <span aria-hidden="true">→</span>}
              <span
                className={cn(
                  "inline-flex h-5 items-center rounded-full px-[7px] text-[11px] font-bold",
                  ok ? "bg-wedly-bg-green/50 text-wedly-green-ink" : "bg-wedly-bg-gray text-wedly-t2",
                )}
              >
                {outcome}
              </span>
            </Fragment>
          );
        })}
        <span className="flex-1" />
        <ClipPlayButton src={clipSrc} clipSec={example.clipSec} />
      </div>
    </div>
  );
}
