"use client";

// 「온라인 DB」 표시 두 가지 — 통화 창·통화 칸에는 카드, 통화 띠·목록·상세 창 머리에는 칩. 온라인이 아니면(null·undefined) 아무것도 그리지 않는다.
import { Globe } from "lucide-react";
import { onlineBadgeText, onlineCardDescription, onlineCardTitle, type OnlineSource } from "./online-source";

export function OnlineSourceCard({ online }: { online: OnlineSource | null | undefined }) {
  if (!online) return null;
  return (
    <div
      data-qa="online-source-card"
      className="flex min-w-0 shrink-0 items-start gap-3 rounded-xl border border-wedly-accent bg-wedly-accent px-3.5 py-3 text-white shadow-wedly-resting"
    >
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
        <Globe className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        {/* 크기와 색을 cn(twMerge)으로 합치지 않는다 — text-wedly-section 이 글자 색으로 읽혀 지워진다 */}
        {/* 매체 이름은 방문자 주소에서 온 값이라 아주 길 수 있다 — 두 줄까지만 그려 아래 결과 입력 칸을 누르지 않고, 전체 글자는 title 로 남긴다 */}
        <p
          title={onlineCardTitle(online)}
          className="line-clamp-2 break-keep text-wedly-section font-semibold text-white [overflow-wrap:anywhere]"
        >
          {onlineCardTitle(online)}
        </p>
        <p className="break-keep text-wedly-sub text-white">{onlineCardDescription(online)}</p>
      </div>
    </div>
  );
}

export function OnlineSourceBadge({ online }: { online: OnlineSource | null | undefined }) {
  if (!online) return null;
  const text = onlineBadgeText(online);
  return (
    <span
      data-qa="online-source-badge"
      title={text}
      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-wedly-accent bg-wedly-accent px-2.5 py-0.5 text-xs font-semibold text-white shadow-sm"
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />
      <span className="min-w-0 max-w-[220px] truncate">{text}</span>
    </span>
  );
}
