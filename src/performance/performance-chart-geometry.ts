// NO.965 1차 DB 「성과」 탭 — 주별 두 칸 차트의 좌표 계산(React·DOM 없음).
// 시안 v2 renderWeeks 의 숫자를 그대로 옮겼다: 높이 358, 왼쪽 46·오른쪽 20, 위 칸(조회율) top 36·높이 104,
// 아래 칸(조회 수·계약 수) top 198·높이 116, 가로 이름표 y 348. 칸이 560px 보다 좁으면 「좁은 배치」.
// 점은 방문접수가 있는 주에만 찍는다(시안처럼 빈 주를 0건으로 채우지 않는다). 설명 풍선 자리는 실제로 잰 풍선 크기로 정한다(tipPosition).
import { niceTicks, rateOf, shortDay, type PerfStats, type WeekPoint } from "./performance-view";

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

export interface WeekGridLine {
  y: number;
  label: string;
}

export interface WeekChartPoint {
  index: number;
  weekStart: string;
  /** 「11/16」 */
  md: string;
  x: number;
  stats: PerfStats;
  current: boolean;
  /** 조회율 0~100 — 방문접수 0건이면 0(시안과 같다. 주별 점은 방문접수가 있는 주만 넘어온다) */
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

/** 가로 이름표 — 칸이 좁으면 짧게, 그래도 좁으면 몇 칸 건너 하나씩, 마지막 칸은 늘 적는다 */
function axisLabelsOf(points: ReadonlyArray<WeekChartPoint>, slot: number): WeekChartLayout["axisLabels"] {
  const n = points.length;
  const wide = slot >= 96;
  const every = slot < 44 ? Math.ceil(44 / slot) : 1;
  const out: WeekChartLayout["axisLabels"] = [];
  points.forEach((p, i) => {
    const text = wide ? `${p.md}${p.current ? " (이번 주)" : " 주"}` : p.current ? "이번 주" : p.md;
    const regular = i % every === 0 && i + every <= n - 1;
    if (regular || i === n - 1) out.push({ index: i, x: p.x, text });
  });
  return out;
}

/** 차트 좌표 전부. width 는 차트 상자의 실제 폭(모르면 0 — 최소 폭으로 그린다) */
export function layoutWeekChart(weeks: ReadonlyArray<WeekPoint>, boxWidth: number): WeekChartLayout {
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

  const points: WeekChartPoint[] = weeks.map((w, i) => {
    const rate = rateOf(w.stats.lookup, w.stats.visit) ?? 0;
    return {
      index: i,
      weekStart: w.weekStart,
      md: shortDay(w.weekStart),
      x: left + slot * i + slot / 2,
      stats: w.stats,
      current: w.current,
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
    axisLabels: axisLabelsOf(points, slot),
  };
}

/** 선 한 줄의 구간들 — 이웃한 두 점마다 한 구간 */
export function weekSegments(points: ReadonlyArray<WeekChartPoint>, series: "rate" | "lookup" | "contract"): WeekSegment[] {
  const yOf = (p: WeekChartPoint): number => (series === "rate" ? p.yRate : series === "lookup" ? p.yLookup : p.yContract);
  const out: WeekSegment[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    out.push({ key: `${series}-${a.weekStart}`, x1: a.x, y1: yOf(a), x2: b.x, y2: yOf(b), dashed: b.current });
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
