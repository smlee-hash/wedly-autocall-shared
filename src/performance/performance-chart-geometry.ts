// NO.965·NO.1007 1차 DB 「성과」 탭 — 조회·계약 흐름 두 칸 차트의 좌표 계산(React·DOM 없음).
// 승인 시안(no1007-flow-chart.html)의 「바꾼 모습」 숫자를 그대로 옮겼다: 높이 420, 왼쪽 34·오른쪽 14, 위 칸(조회율) top 42·높이 92,
// 아래 칸(방문접수·조회·계약) top 204·높이 176, 가로 이름표 y 410, 칸 머리 범례 y 14·168. 칸이 560px 보다 좁으면 「좁은 배치」.
// 점은 방문접수·조회·계약이 있는 날·주·달에만 찍는다(빈 칸을 0건으로 채우지 않는다).
// 계약은 계약일, 조회는 조회일(NO.1012)이 든 묶음에 세므로 방문접수 0건인 칸도 올 수 있다 — 그 칸은 막대·조회율 점·숫자를 그리지 않고, 조회율 선과 면은 그 칸에서 끊는다(hasVisit, weekSegments "rate", rateRuns).
// 조회율은 칸의 rateBase(다음 영업일이 오지 않은 접수를 뺀 방문접수·조회, NO.1033)로 낸다 — 방문접수가 있어도 모두 빠지면 조회율 점·숫자·선을 그리지 않는다(hasRate).
// 묶는 단위(일·주·월)는 점 이름과 가로 이름표만 바꾼다 — 칸 폭·좌표 계산은 같다.
// 숫자(조회율·건수)와 가로 이름표를 적을 자리는 performance-chart-labels.ts 의 순수 함수로 고른다.
// 설명 풍선 자리는 실제로 잰 풍선 크기로 정한다(tipPosition).
import { md, niceTicks, type FlowPoint, type LookupRateBase, type PerfGrain, type PerfStats } from "./performance-view";
import {
  axisLabelEvery,
  axisLabelWidth,
  countStep,
  isShownAt,
  placeCounts,
  rateStep,
  rateTextY,
  type CountPlacement,
} from "./performance-chart-labels";

export const WEEK_CHART = {
  height: 420,
  left: 34,
  right: 14,
  minWidth: 300,
  /** 이 폭보다 좁으면 설명을 차트 아래에 붙이고 이름표를 짧게 쓴다 */
  narrowBelow: 560,
  rate: { top: 42, h: 92 },
  counts: { top: 204, h: 176 },
  axisLabelY: 410,
  rateTitleY: 14,
  countsTitleY: 168,
  /** 설명 풍선과 안내선 사이 간격 */
  tipGap: 18,
  /** 설명 풍선이 차트 상자 가장자리에서 떨어져야 하는 최소 거리 */
  tipEdge: 4,
} as const;

/** 칸 폭이 이 값(px) 이상이면 점·막대를 모든 칸에 그리고, 그보다 좁으면 현재 칸에만 작은 점을 찍는다 */
export const BIG_SLOT = 16;

/** 오늘이 든 묶음을 부르는 이름 — 설명 풍선 제목·범례·넓은 가로 이름표에 쓴다 */
export const CURRENT_NAME: Record<PerfGrain, string> = { day: "오늘", week: "이번 주", month: "이번 달" };

export interface WeekGridLine {
  y: number;
  label: string;
  /** 0 기준선인지 — 기준선만 조금 더 굵게 그린다 */
  zero: boolean;
}

/** 조회율 숫자 하나 — 글자 밑선 y 와 글자 정렬 */
export interface RateText {
  text: string;
  y: number;
  /** 칸이 아주 좁은 좁은 배치에서 마지막 칸만 적을 때는 오른쪽 끝에 맞춘다 */
  anchor: "middle" | "end";
}

export interface WeekChartPoint {
  index: number;
  /** 묶음의 첫날 — 일별은 그 날짜, 주별은 그 주 월요일, 월별은 그 달 1일 */
  start: string;
  /** 이름표에 쓴 날 — 시작일(since)이 주 가운데면 첫 주는 월요일이 아니라 시작일. 없으면 start */
  labelDay: string;
  /** 묶음 이름 — 일별 「11/16」, 주별 「11/16 주」, 월별 「11월」(점들이 두 해 이상에 걸치면 「25년 12월」) */
  name: string;
  x: number;
  stats: PerfStats;
  current: boolean;
  /** 그 묶음에 방문접수가 있는가(= stats.visit > 0). 없으면 조회율을 정할 수 없어 막대·조회율 점·값·선을 그리지 않는다 */
  hasVisit: boolean;
  /** 조회율을 낼 방문접수가 있는가(= rateBase.visit > 0). 다음 영업일 전 접수만 있는 칸(NO.1033)은 false — 조회율 점·값·선을 그리지 않는다 */
  hasRate: boolean;
  /** 조회율 바탕 — 다음 영업일 전 접수를 뺀 방문접수·조회와 뺀 수(NO.1033) */
  rateBase: LookupRateBase;
  /** 조회율(정수 %) = rateBase.lookup ÷ rateBase.visit — 낼 수 없으면 0(자리만 정한다. 그릴 때는 hasRate 로 거른다).
   *  조회는 조회한 날 칸에 세므로(NO.1012) 100 을 넘을 수 있다 — 점·선은 100% 높이에 붙이고(yRate) 숫자는 그대로 적는다 */
  rate: number;
  /** 이 칸의 조회 중 조회일을 몰라 방문접수일로 센 건수(NO.1012) — 설명 풍선이 알린다 */
  lookupUndated: number;
  yRate: number;
  yVisit: number;
  yLookup: number;
  yContract: number;
  /** 조회율 숫자 — 적지 않는 칸(방문접수 0건·간격에 걸러진 칸)은 null */
  rateText: RateText | null;
  /** 건수 숫자 자리(방문접수·조회·계약, 0건은 빠진다) — 적지 않는 칸은 빈 목록 */
  countTexts: CountPlacement[];
}

export interface WeekChartAxisLabel {
  index: number;
  x: number;
  text: string;
  /** 오늘이 든 묶음의 이름표 — 굵게 그린다 */
  current: boolean;
}

export interface WeekChartLayout {
  width: number;
  height: number;
  narrow: boolean;
  slot: number;
  rateGrid: WeekGridLine[];
  countGrid: WeekGridLine[];
  points: WeekChartPoint[];
  /** 칸이 넉넉해(16px 이상) 모든 칸에 점·막대를 그리는지 — 아니면 현재 칸에만 작은 점(조회율 점은 rateTail 칸에만) */
  big: boolean;
  axisLabels: WeekChartAxisLabel[];
  /**
   * 조회율이 있는 마지막 칸의 번호(없으면 -1). 조회율 숫자 간격은 이 칸부터 거꾸로 센다.
   * 오늘 방문접수는 다음 영업일 전이라 오늘 칸에 조회율이 없을 때가 많다(NO.1033) — 그때도 가장 최근 조회율이 보이게 한다.
   */
  rateTail: number;
}

export interface WeekSegment {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** 이번 주로 이어지는 마지막 구간 */
  dashed: boolean;
}

function slotOf(width: number, count: number): number {
  return (width - WEEK_CHART.left - WEEK_CHART.right) / count;
}

/** 점 이름 — 일별 「12/14」, 주별 「12/14 주」, 월별 「12월」(점들이 두 해 이상에 걸치면 「25년 12월」) */
function nameOf(day: string, grain: PerfGrain, multiYear: boolean): string {
  if (grain === "month") {
    const month = `${Number(day.slice(5, 7))}월`;
    return multiYear ? `${day.slice(2, 4)}년 ${month}` : month;
  }
  return grain === "week" ? `${md(day)} 주` : md(day);
}

/** 차트 가로 자리(viewBox 좌표)가 든 칸의 번호 — 칸 밖이면 가까운 끝 칸, 칸이 없으면 -1. 손가락으로 옆으로 밀 때 쓴다 */
export function slotIndexAt(layout: Pick<WeekChartLayout, "slot" | "points">, x: number): number {
  const last = layout.points.length - 1;
  if (last < 0) return -1;
  return Math.min(last, Math.max(0, Math.floor((x - WEEK_CHART.left) / layout.slot)));
}

/**
 * 가로 이름표 — 마지막 칸부터 거꾸로 간격마다 적는다(간격 = 이름표 폭 ÷ 칸 폭을 올림, 최소 1).
 * 현재 칸은 넓은 배치에서 「오늘」「이번 주」「이번 달」, 좁은 배치에서는 날짜 이름(주별은 「 주」를 뗀 「12/14」). 나머지는 점 이름.
 */
function axisLabelsOf(
  points: ReadonlyArray<WeekChartPoint>,
  slot: number,
  grain: PerfGrain,
  multiYear: boolean,
  narrow: boolean,
): WeekChartAxisLabel[] {
  const n = points.length;
  const every = axisLabelEvery(slot, axisLabelWidth(grain, narrow, multiYear));
  const out: WeekChartAxisLabel[] = [];
  points.forEach((p, i) => {
    if ((n - 1 - i) % every !== 0) return;
    const shortName = grain === "week" ? md(p.labelDay) : p.name;
    const text = p.current && !narrow ? CURRENT_NAME[grain] : narrow ? shortName : p.name;
    out.push({ index: i, x: p.x, text, current: p.current });
  });
  return out;
}

/** 차트 좌표 전부. width 는 차트 상자의 실제 폭(모르면 0 — 최소 폭으로 그린다). grain 은 점 이름·가로 이름표만 바꾼다(처음은 주별) */
export function layoutWeekChart(weeks: ReadonlyArray<FlowPoint>, boxWidth: number, grain: PerfGrain = "week"): WeekChartLayout {
  const { rate: P1, counts: P2, left, height, minWidth, narrowBelow } = WEEK_CHART;
  const width = Math.max(minWidth, boxWidth);
  const narrow = width < narrowBelow;
  const rateGrid: WeekGridLine[] = [0, 50, 100].map((v) => ({ y: P1.top + P1.h - (v / 100) * P1.h, label: `${v}%`, zero: v === 0 }));

  if (weeks.length === 0) {
    return {
      width,
      height,
      narrow,
      slot: 0,
      rateGrid,
      countGrid: [
        { y: P2.top + P2.h, label: "0", zero: true },
        { y: P2.top, label: "", zero: false },
      ],
      points: [],
      big: false,
      axisLabels: [],
      rateTail: -1,
    };
  }

  const n = weeks.length;
  const slot = slotOf(width, n);
  // 아래 칸 세로 눈금은 방문접수·조회·계약 중 가장 큰 건수를 덮는다
  const maxCount = weeks.reduce((m, w) => Math.max(m, w.stats.visit, w.stats.lookup, w.stats.contract), 1);
  const ticks = niceTicks(maxCount);
  const top2 = ticks[ticks.length - 1] || 1;
  const yCount = (v: number): number => P2.top + P2.h - (v / top2) * P2.h;
  const countGrid: WeekGridLine[] = ticks.map((v) => ({ y: yCount(v), label: String(v), zero: v === 0 }));

  // 월별 이름은 점들이 모두 같은 해면 「12월」, 두 해 이상에 걸치면 「25년 12월」
  const multiYear = new Set(weeks.map((w) => w.start.slice(0, 4))).size > 1;
  const base: WeekChartPoint[] = weeks.map((w, i) => {
    const hasVisit = w.stats.visit > 0;
    const rateBase = w.rateBase;
    const hasRate = rateBase.visit > 0;
    const rate = hasRate ? Math.round((rateBase.lookup / rateBase.visit) * 100) : 0;
    const labelDay = w.labelDay ?? w.start;
    return {
      index: i,
      start: w.start,
      labelDay,
      name: nameOf(labelDay, grain, multiYear),
      x: left + slot * i + slot / 2,
      stats: w.stats,
      current: w.current,
      hasVisit,
      hasRate,
      rateBase,
      rate,
      lookupUndated: w.lookupUndated ?? 0,
      yRate: P1.top + P1.h - (Math.min(rate, 100) / 100) * P1.h,
      yVisit: yCount(w.stats.visit),
      yLookup: yCount(w.stats.lookup),
      yContract: yCount(w.stats.contract),
      rateText: null,
      countTexts: [],
    };
  });

  // 숫자 — 칸이 좁으면 마지막 칸부터 거꾸로 한두 칸씩 건너뛰며 적는다.
  // 조회율 숫자는 조회율이 있는 마지막 칸(rateTail)부터 센다 — 그 칸이 맨 끝 칸이면 예전과 같다.
  const rStep = rateStep(slot);
  const cStep = countStep(slot, maxCount);
  let rateTail = -1;
  for (let i = n - 1; i >= 0; i--) {
    if (base[i].hasRate) {
      rateTail = i;
      break;
    }
  }
  const points = base.map((p, i): WeekChartPoint => {
    const back = n - 1 - i;
    const rateText: RateText | null =
      p.hasRate && isShownAt(rateTail - i, rStep)
        ? { text: `${p.rate}%`, y: rateTextY(base, i, P1.top), anchor: !rStep && narrow ? "end" : "middle" }
        : null;
    const countTexts = isShownAt(back, cStep)
      ? placeCounts(
          {
            visit: p.stats.visit,
            lookup: p.stats.lookup,
            contract: p.stats.contract,
            yVisit: p.yVisit,
            yLookup: p.yLookup,
            yContract: p.yContract,
          },
          P2.top,
          P2.top + P2.h,
        )
      : [];
    return { ...p, rateText, countTexts };
  });

  return {
    width,
    height,
    narrow,
    slot,
    rateGrid,
    countGrid,
    points,
    big: slot >= BIG_SLOT,
    axisLabels: axisLabelsOf(points, slot, grain, multiYear, narrow),
    rateTail,
  };
}

/**
 * 선 한 줄의 구간들 — 이웃한 두 점마다 한 구간. 조회율("rate")은 조회율을 낼 수 있는 이웃끼리만 잇는다
 * (조회율 바탕 방문접수가 0건인 칸에서는 선을 끊는다 — 그 칸을 건너뛰어 양옆을 잇지 않는다). 점선 여부는 어느 쪽이든 뒤 점의 current.
 */
export function weekSegments(points: ReadonlyArray<WeekChartPoint>, series: "rate" | "lookup" | "contract"): WeekSegment[] {
  const yOf = (p: WeekChartPoint): number => (series === "rate" ? p.yRate : series === "lookup" ? p.yLookup : p.yContract);
  const out: WeekSegment[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (series === "rate" && !(a.hasRate && b.hasRate)) continue;
    out.push({ key: `${series}-${a.start}`, x1: a.x, y1: yOf(a), x2: b.x, y2: yOf(b), dashed: b.current });
  }
  return out;
}

/** 조회율 면을 칠 묶음들 — 조회율을 낼 수 있는 칸이 이어진 묶음(조회율 바탕 방문접수 0건인 칸에서 끊는다). 점이 둘 이상인 묶음만 돌려준다 */
export function rateRuns(points: ReadonlyArray<WeekChartPoint>): WeekChartPoint[][] {
  const runs: WeekChartPoint[][] = [];
  let run: WeekChartPoint[] = [];
  for (const p of points) {
    if (p.hasRate) {
      run.push(p);
      continue;
    }
    if (run.length > 1) runs.push(run);
    run = [];
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

/**
 * 설명 풍선 자리(시안 show()) — 실제로 잰 풍선 폭·높이로 정한다.
 *  · 가로: 안내선 오른쪽 tipGap 에 두고, 상자 오른쪽 끝에서 4px 안으로 모자라면 왼쪽에 둔다. 상자 왼쪽 끝 4px 밖으로는 나가지 않는다.
 *  · 세로: 위 칸 맨 위~아래 칸 맨 아래의 가운데에 풍선 가운데를 맞추되 상자 위·아래 4px 안쪽으로 가둔다.
 */
export function tipPosition(input: {
  pointX: number;
  boxWidth: number;
  boxHeight: number;
  tipWidth: number;
  tipHeight: number;
}): { left: number; top: number } {
  const { pointX, boxWidth, boxHeight, tipWidth, tipHeight } = input;
  const { rate, counts, tipGap, tipEdge } = WEEK_CHART;
  const middleY = (rate.top + counts.top + counts.h) / 2;
  const left = pointX + tipGap + tipWidth <= boxWidth - tipEdge ? pointX + tipGap : pointX - tipGap - tipWidth;
  return {
    left: Math.max(tipEdge, left),
    top: Math.min(Math.max(middleY - tipHeight / 2, tipEdge), boxHeight - tipHeight - tipEdge),
  };
}
