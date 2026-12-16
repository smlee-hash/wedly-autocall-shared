// NO.965 1차 DB 「성과」 탭 — 조회·계약 흐름 두 칸 차트의 좌표 계산(React·DOM 없음).
// 시안 v2 renderWeeks 의 숫자를 그대로 옮겼다: 높이 358, 왼쪽 46·오른쪽 20, 위 칸(조회율) top 36·높이 104,
// 아래 칸(조회 수·계약 수) top 198·높이 116, 가로 이름표 y 348. 칸이 560px 보다 좁으면 「좁은 배치」.
// 점은 방문접수나 계약이 있는 날·주·달에만 찍는다(시안처럼 빈 칸을 0건으로 채우지 않는다).
// 계약은 계약일이 든 묶음에 세므로 방문접수 0건인 칸도 올 수 있다 — 그 칸은 조회율 점·선을 건너뛴다(hasVisit, weekSegments "rate").
// 묶는 단위(일·주·월)는 점 이름과 가로 이름표만 바꾼다 — 칸 폭·좌표 계산은 같다.
// 설명 풍선 자리는 실제로 잰 풍선 크기로 정한다(tipPosition).
import { niceTicks, rateOf, shortDay, type FlowPoint, type PerfGrain, type PerfStats } from "./performance-view";

export const WEEK_CHART = {
  height: 358,
  left: 46,
  right: 20,
  minWidth: 300,
  /** 이 폭보다 좁으면 설명을 차트 아래에 붙이고 이름표를 짧게 쓴다 */
  narrowBelow: 560,
  rate: { top: 36, h: 104 },
  counts: { top: 198, h: 116 },
  axisLabelY: 348,
  rateTitleY: 14,
  countsTitleY: 172,
  /** 설명 풍선과 안내선 사이 간격 */
  tipGap: 18,
  /** 설명 풍선이 차트 상자 가장자리에서 떨어져야 하는 최소 거리 */
  tipEdge: 4,
} as const;

/** 오늘이 든 묶음을 부르는 이름 — 설명 풍선 제목·범례·좁은 가로 이름표에 쓴다 */
export const CURRENT_NAME: Record<PerfGrain, string> = { day: "오늘", week: "이번 주", month: "이번 달" };

export interface WeekGridLine {
  y: number;
  label: string;
}

export interface WeekChartPoint {
  index: number;
  /** 묶음의 첫날 — 일별은 그 날짜, 주별은 그 주 월요일, 월별은 그 달 1일 */
  start: string;
  /** 묶음 이름 — 일별 「11/16」, 주별 「11/16 주」, 월별 「11월」(점들이 두 해 이상에 걸치면 「25년 12월」) */
  name: string;
  x: number;
  stats: PerfStats;
  current: boolean;
  /** 그 묶음에 방문접수가 있는가(= stats.visit > 0). 없으면 조회율을 정할 수 없어 조회율 점·값·선을 그리지 않는다 */
  hasVisit: boolean;
  /** 조회율 0~100 — 방문접수 0건이면 0(자리만 정한다. 그릴 때는 hasVisit 로 거른다) */
  rate: number;
  yRate: number;
  yLookup: number;
  yContract: number;
}

export interface WeekChartLayout {
  width: number;
  height: number;
  narrow: boolean;
  slot: number;
  rateGrid: WeekGridLine[];
  countGrid: WeekGridLine[];
  points: WeekChartPoint[];
  /** 점 옆에 숫자를 적을 만큼 칸이 넓은지 */
  showValues: boolean;
  axisLabels: Array<{ index: number; x: number; text: string }>;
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
function nameOf(start: string, grain: PerfGrain, multiYear: boolean): string {
  if (grain === "month") {
    const month = `${Number(start.slice(5, 7))}월`;
    return multiYear ? `${start.slice(2, 4)}년 ${month}` : month;
  }
  return grain === "week" ? `${shortDay(start)} 주` : shortDay(start);
}

/** 차트 가로 자리(viewBox 좌표)가 든 칸의 번호 — 칸 밖이면 가까운 끝 칸, 칸이 없으면 -1. 손가락으로 옆으로 밀 때 쓴다 */
export function slotIndexAt(layout: Pick<WeekChartLayout, "slot" | "points">, x: number): number {
  const last = layout.points.length - 1;
  if (last < 0) return -1;
  return Math.min(last, Math.max(0, Math.floor((x - WEEK_CHART.left) / layout.slot)));
}

/** 가로 이름표 — 칸이 좁으면 짧게, 그래도 좁으면 몇 칸 건너 하나씩, 마지막 칸은 늘 적는다 */
function axisLabelsOf(points: ReadonlyArray<WeekChartPoint>, slot: number, grain: PerfGrain, multiYear: boolean): WeekChartLayout["axisLabels"] {
  const n = points.length;
  const wide = slot >= 96;
  // 이름표 하나가 차지하는 폭 — 「12/14」「이번 주」는 44px 이면 되고, 해가 붙은 달 이름(「26년 12월」, 약 52px)은 60px 이 있어야 옆 이름과 겹치지 않는다
  const need = grain === "month" && multiYear ? 60 : 44;
  const every = slot < need ? Math.ceil(need / slot) : 1;
  const out: WeekChartLayout["axisLabels"] = [];
  // 짧은 이름 — 주별은 「 주」를 떼고 날짜만(「12/14」), 일별·월별은 점 이름 그대로
  const shortName = (p: WeekChartPoint): string => (grain === "week" ? shortDay(p.start) : p.name);
  points.forEach((p, i) => {
    // 넓을 때: 지난 묶음은 점 이름(「12/07 주」), 현재 묶음은 「12/14 (이번 주)」「12/15 (오늘)」「12월 (이번 달)」. 좁을 때: 현재는 「이번 주」「오늘」「이번 달」, 지난 묶음은 짧은 이름
    const text = wide ? (p.current ? `${shortName(p)} (${CURRENT_NAME[grain]})` : p.name) : p.current ? CURRENT_NAME[grain] : shortName(p);
    const regular = i % every === 0 && i + every <= n - 1;
    if (regular || i === n - 1) out.push({ index: i, x: p.x, text });
  });
  return out;
}

/** 차트 좌표 전부. width 는 차트 상자의 실제 폭(모르면 0 — 최소 폭으로 그린다). grain 은 점 이름·가로 이름표만 바꾼다(처음은 주별) */
export function layoutWeekChart(weeks: ReadonlyArray<FlowPoint>, boxWidth: number, grain: PerfGrain = "week"): WeekChartLayout {
  const { rate: P1, counts: P2, left, height, minWidth, narrowBelow } = WEEK_CHART;
  const width = Math.max(minWidth, boxWidth);
  const narrow = width < narrowBelow;
  const rateGrid: WeekGridLine[] = [0, 50, 100].map((v) => ({ y: P1.top + P1.h - (v / 100) * P1.h, label: `${v}%` }));

  if (weeks.length === 0) {
    return {
      width,
      height,
      narrow,
      slot: 0,
      rateGrid,
      countGrid: [
        { y: P2.top + P2.h, label: "0" },
        { y: P2.top, label: "" },
      ],
      points: [],
      showValues: false,
      axisLabels: [],
    };
  }

  const slot = slotOf(width, weeks.length);
  const maxCount = weeks.reduce((m, w) => Math.max(m, w.stats.lookup, w.stats.contract), 1);
  const ticks = niceTicks(maxCount);
  const top2 = ticks[ticks.length - 1] || 1;
  const countGrid = ticks.map((v) => ({ y: P2.top + P2.h - (v / top2) * P2.h, label: String(v) }));

  // 월별 이름은 점들이 모두 같은 해면 「12월」, 두 해 이상에 걸치면 「25년 12월」
  const multiYear = new Set(weeks.map((w) => w.start.slice(0, 4))).size > 1;
  const points: WeekChartPoint[] = weeks.map((w, i) => {
    const rate = rateOf(w.stats.lookup, w.stats.visit) ?? 0;
    return {
      index: i,
      start: w.start,
      name: nameOf(w.start, grain, multiYear),
      x: left + slot * i + slot / 2,
      stats: w.stats,
      current: w.current,
      hasVisit: w.stats.visit > 0,
      rate,
      yRate: P1.top + P1.h - (rate / 100) * P1.h,
      yLookup: P2.top + P2.h - (w.stats.lookup / top2) * P2.h,
      yContract: P2.top + P2.h - (w.stats.contract / top2) * P2.h,
    };
  });

  return {
    width,
    height,
    narrow,
    slot,
    rateGrid,
    countGrid,
    points,
    showValues: slot >= 40,
    axisLabels: axisLabelsOf(points, slot, grain, multiYear),
  };
}

/**
 * 선 한 줄의 구간들 — 이웃한 두 점마다 한 구간. 조회율("rate")은 방문접수가 있는 점(hasVisit)만 골라 고른 점끼리 이웃으로 잇는다
 * (방문접수 0건인 주는 건너뛴다). 점선 여부는 어느 쪽이든 뒤 점의 current.
 */
export function weekSegments(points: ReadonlyArray<WeekChartPoint>, series: "rate" | "lookup" | "contract"): WeekSegment[] {
  const yOf = (p: WeekChartPoint): number => (series === "rate" ? p.yRate : series === "lookup" ? p.yLookup : p.yContract);
  const line = series === "rate" ? points.filter((p) => p.hasVisit) : points;
  const out: WeekSegment[] = [];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    out.push({ key: `${series}-${a.start}`, x1: a.x, y1: yOf(a), x2: b.x, y2: yOf(b), dashed: b.current });
  }
  return out;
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
