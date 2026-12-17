// NO.965 1차 DB 「성과」 탭 — 색 이름 모음(WEDLY 토큰 클래스만).
// 승인 시안 v2 의 색을 토큰으로 옮긴 표:
//   방문접수 막대 #D3E5FE = wedly-bg-blue (+ 테두리 #74B0FF = wedly-bd-blue)
//   조회 #0CA678 = wedly-teal(NO.1007 — 방문접수 막대·계약 파랑과 한눈에 갈리게) · 계약·자금조달 #006AFF = wedly-accent · 기업인증 #7048E8 = wedly-purple · 조회율 선 #0A2244 = wedly-navy
//   격자 #E6EFFC = wedly-bg-gray · 안내선 #C9DDF6 = wedly-bd · 눈금 글자 #70767D = wedly-muted · 보조 글자 #5D5F6D = wedly-t2
// Tailwind 는 클래스 이름이 글자 그대로 소스에 있어야 만들어 주므로, 이름을 조립하지 않고 통째로 적는다.
import type { VisitContractKind } from "./types";

/** 작은 색 점·막대 칠(HTML 요소용) */
export const PERF_BG = {
  visit: "border border-wedly-bd-blue bg-wedly-bg-blue",
  lookup: "bg-wedly-teal",
  contract: "bg-wedly-accent",
  rate: "bg-wedly-navy",
} as const;

/** 가로 막대 칠 — 방문접수는 안쪽 테두리(inset)로 둘러 폭이 0일 때 조각이 남지 않게 한다 */
export const PERF_BAR = {
  visit: "bg-wedly-bg-blue ring-1 ring-inset ring-wedly-bd-blue",
  lookup: "bg-wedly-teal",
  contract: "bg-wedly-accent",
} as const;

/** 계약 분야 점·칠 */
export const KIND_BG: Record<VisitContractKind, string> = {
  fund: "bg-wedly-accent",
  cert: "bg-wedly-purple",
};

/** 도넛 조각(SVG 칠) */
export const KIND_FILL: Record<VisitContractKind, string> = {
  fund: "fill-wedly-accent",
  cert: "fill-wedly-purple",
};

/** 도넛 한 가지만 있을 때 고리(SVG 선) */
export const KIND_STROKE: Record<VisitContractKind, string> = {
  fund: "stroke-wedly-accent",
  cert: "stroke-wedly-purple",
};

/** 주별 차트 선·점 */
export const SERIES = {
  rate: { stroke: "stroke-wedly-navy", fill: "fill-wedly-navy" },
  lookup: { stroke: "stroke-wedly-teal", fill: "fill-wedly-teal" },
  contract: { stroke: "stroke-wedly-accent", fill: "fill-wedly-accent" },
} as const;

export type SeriesKey = keyof typeof SERIES;
