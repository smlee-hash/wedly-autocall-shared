// NO.965 1차 DB 「성과」 탭 — 구역 카드(시안 v2 .card).
// 공용 Card 는 겹테두리(bezel)나 그림자가 있어 시안과 다르다. 시안은 흰 바탕·1px 테두리·둥근 모서리 12px·안쪽 여백 14px 16px 한 겹이다.
// role·aria-*·data-*·className 은 그대로 전달한다.
import type { HTMLAttributes } from "react";
import { cn } from "../ui/cn";

export const PERF_CARD_CLASS = "rounded-xl border border-wedly-bd bg-white px-4 py-3.5";

export default function PerfCard({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn(PERF_CARD_CLASS, className)} {...rest} />;
}
