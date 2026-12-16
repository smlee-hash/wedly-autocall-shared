"use client";

// NO.965 1차 DB 「성과」 탭 — 차트 위에 마우스·키보드 초점을 두면 뜨는 설명 풍선(공용).
// 시안 v2 의 .wk-tip: 흰 바탕·테두리·머리줄 하나 + 색 표시·이름·숫자 줄들. 마우스가 닿지 않는다(pointer-events 없음).
// 색 표시: 방문접수·조회·조회율은 9px 네모(모서리 3px), 계약만 8px 네모(모서리 2px).
import type { CSSProperties, Ref } from "react";
import { cn } from "../ui/cn";

export interface ChartTipLine {
  key: string;
  label: string;
  value: string;
  /** 색 표시에 붙일 칠 클래스 — performance-colors.ts 의 값 */
  markerClass: string;
  /** true 면 작은 네모(8px·모서리 2px — 계약), 아니면 9px 네모(모서리 3px) */
  square?: boolean;
}

export function ChartTip({
  title,
  lines,
  stacked = false,
  className,
  style,
  ref,
}: {
  title: string;
  lines: ReadonlyArray<ChartTipLine>;
  /** true 면 차트 아래에 붙여 두 칸으로 보여 준다(좁은 배치) */
  stacked?: boolean;
  className?: string;
  style?: CSSProperties;
  /** 실제 폭·높이를 재서 자리를 정할 때 쓴다 */
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      data-chart-tip=""
      className={cn(
        "pointer-events-none z-10 rounded-lg border border-wedly-bd bg-white px-2.5 py-2 text-wedly-tablehead leading-[1.6] text-wedly-t1",
        stacked ? "mt-2 grid grid-cols-2 gap-x-4" : "absolute whitespace-nowrap",
        className,
      )}
      style={style}
    >
      <div className={cn("mb-0.5 font-semibold text-wedly-navy", stacked && "col-span-full")}>{title}</div>
      {lines.map((line) => (
        <div key={line.key} className="flex items-center gap-1.5">
          <i
            aria-hidden="true"
            data-marker={line.square ? "square" : "dot"}
            className={cn("inline-block shrink-0", line.square ? "size-2 rounded-[2px]" : "size-[9px] rounded-[3px]", line.markerClass)}
          />
          <span>{line.label}</span>
          <b className="ml-auto pl-3.5 font-bold tabular-nums">{line.value}</b>
        </div>
      ))}
    </div>
  );
}
