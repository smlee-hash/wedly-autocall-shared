// NO.965 1차 DB 「성과」 탭 — 화면 집계 순수 함수(React·fetch 없음).
// 규칙은 승인 시안 v2(primary-db-performance-tab-v2.html)의 스크립트를 그대로 옮겼다.
//  · 기간은 방문접수일(한국 날짜) 기준. 「전체」는 날짜 없는 줄도 세고, 기간을 고르면 날짜 없는 줄은 빠진다.
//  · 비율은 방문접수 수 대비, 소수 첫째 자리, 0으로 나누면 「—」.
//  · 기간 위쪽 한계는 두지 않는다(시안 inPeriod 와 같음) — 이번 달·최근 4주는 오늘 뒤 날짜도 센다.
//  · 영업자는 방문접수 건수 많은 순(같으면 처음 나온 순), 업체 표는 방문접수일 내림차순(같으면 들어온 순)으로 시안과 똑같이 줄 세운다.
//  · 주는 월요일 시작. 방문접수가 있는 주만 점으로 그린다(빈 주를 0건으로 채우지 않는다).
import {
  VISIT_REP_UNKNOWN,
  type VisitContractKind,
  type VisitPerformanceRow,
} from "./types";

export type PerfPeriod = "all" | "thisMonth" | "lastMonth" | "last4w";
export const PERF_PERIODS: ReadonlyArray<{ key: PerfPeriod; label: string }> = [
  { key: "all", label: "전체" },
  { key: "thisMonth", label: "이번 달" },
  { key: "lastMonth", label: "지난달" },
  { key: "last4w", label: "최근 4주" },
];

export type PerfTableFilter = "all" | "lookup" | "nolookup" | "contract" | VisitContractKind;
export const PERF_TABLE_FILTERS: ReadonlyArray<{ key: PerfTableFilter; label: string }> = [
  { key: "all", label: "전체" },
  { key: "lookup", label: "조회 완료" },
  { key: "nolookup", label: "조회 전" },
  { key: "contract", label: "계약" },
  { key: "fund", label: "자금조달" },
  { key: "cert", label: "기업인증" },
];

export interface PerfStats {
  visit: number;
  lookup: number;
  contract: number;
  fund: number;
  cert: number;
}

export interface RepGroup {
  rep: string;
  /** 방문접수일 내림차순(날짜 없는 줄은 맨 뒤) */
  rows: VisitPerformanceRow[];
  stats: PerfStats;
}

export interface WeekPoint {
  /** 그 주 월요일 YYYY-MM-DD */
  weekStart: string;
  stats: PerfStats;
  /** 오늘이 든 주 */
  current: boolean;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 한국 시간 오늘(YYYY-MM-DD) */
export function kstToday(now: Date = new Date()): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 날짜 글자에 n일을 더한다(UTC 자정 기준 — 서머타임 없음) */
export function addDays(day: string, n: number): string {
  const t = new Date(`${day}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** 그 날짜가 든 주의 월요일 */
export function mondayOf(day: string): string {
  const t = new Date(`${day}T00:00:00Z`);
  const dow = (t.getUTCDay() + 6) % 7;
  return addDays(day, -dow);
}

function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

function prevMonthOf(day: string): string {
  return addDays(monthStart(day), -1).slice(0, 7);
}

/** 줄이 고른 기간 안인지. 「전체」면 늘 참, 그 밖에는 날짜 없는 줄은 빠진다. */
export function inPeriod(row: Pick<VisitPerformanceRow, "visitDay">, period: PerfPeriod, today: string): boolean {
  if (period === "all") return true;
  const d = row.visitDay;
  if (!DAY_RE.test(d)) return false;
  if (period === "thisMonth") return d.slice(0, 7) === today.slice(0, 7);
  if (period === "lastMonth") return d.slice(0, 7) === prevMonthOf(today);
  return d >= addDays(today, -27);
}

function md(day: string): string {
  return `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
}

/** 도구줄 범위 안내 — 「전체 기간」·「12/1 ~ 12/15」 */
export function periodRangeLabel(period: PerfPeriod, today: string): string {
  if (period === "all") return "전체 기간";
  if (period === "thisMonth") return `${md(monthStart(today))} ~ ${md(today)}`;
  if (period === "lastMonth") {
    const last = addDays(monthStart(today), -1);
    return `${md(monthStart(last))} ~ ${md(last)}`;
  }
  return `${md(addDays(today, -27))} ~ ${md(today)}`;
}

export function computeStats(rows: ReadonlyArray<VisitPerformanceRow>): PerfStats {
  const s: PerfStats = { visit: rows.length, lookup: 0, contract: 0, fund: 0, cert: 0 };
  for (const r of rows) {
    if (r.lookupDone) s.lookup++;
    if (r.contract) {
      s.contract++;
      s[r.contract]++;
    }
  }
  return s;
}

/** 비율 값(0~100). 분모가 0이면 null */
export function rateOf(a: number, b: number): number | null {
  return b ? Math.round((a / b) * 1000) / 10 : null;
}

/** 「47.3%」 — 분모 0이면 「—」 */
export function formatPct(a: number, b: number): string {
  const r = rateOf(a, b);
  return r === null ? "—" : `${r.toFixed(1)}%`;
}

/** 방문접수일 내림차순 — 날짜 없는 줄은 맨 뒤, 같은 날짜는 들어온 순서 그대로(시안과 같다. 이름으로 다시 줄 세우지 않는다) */
export function sortByDayDesc(rows: ReadonlyArray<VisitPerformanceRow>): VisitPerformanceRow[] {
  return [...rows].sort((a, b) => b.visitDay.localeCompare(a.visitDay));
}

/** 영업자별 묶음 — 방문접수 많은 순, 같으면 처음 나온 순서 그대로(시안과 같다. 이름 순·「기록 없음」 맨 뒤 규칙은 두지 않는다) */
export function groupByRep(rows: ReadonlyArray<VisitPerformanceRow>): RepGroup[] {
  const groups = new Map<string, VisitPerformanceRow[]>();
  for (const r of rows) {
    const list = groups.get(r.rep);
    if (list) list.push(r);
    else groups.set(r.rep, [r]);
  }
  return [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([rep, list]) => ({ rep, rows: sortByDayDesc(list), stats: computeStats(list) }));
}

/** 영업자 고르기 목록 — 전체 줄 기준 방문접수 많은 순 이름들 + 맨 끝 「기록 없음」(시안처럼 늘 둔다) */
export function repOptions(rows: ReadonlyArray<VisitPerformanceRow>): string[] {
  const names = groupByRep(rows)
    .map((g) => g.rep)
    .filter((n) => n !== VISIT_REP_UNKNOWN);
  return [...names, VISIT_REP_UNKNOWN];
}

/** 주별 점 — 날짜 있는 줄만 세고, 방문접수가 있는 주만 오래된 주부터 담는다(빈 주는 채우지 않는다). 줄이 없으면 빈 목록 */
export function weeklyPoints(rows: ReadonlyArray<VisitPerformanceRow>, today: string): WeekPoint[] {
  const byWeek = new Map<string, VisitPerformanceRow[]>();
  for (const r of rows) {
    if (!DAY_RE.test(r.visitDay)) continue;
    const w = mondayOf(r.visitDay);
    const list = byWeek.get(w);
    if (list) list.push(r);
    else byWeek.set(w, [r]);
  }
  if (byWeek.size === 0) return [];
  const thisWeek = mondayOf(today);
  return [...byWeek.keys()].sort().map((w) => ({ weekStart: w, stats: computeStats(byWeek.get(w) ?? []), current: w === thisWeek }));
}

export function matchesTableFilter(row: VisitPerformanceRow, f: PerfTableFilter): boolean {
  switch (f) {
    case "lookup":
      return row.lookupDone;
    case "nolookup":
      return !row.lookupDone;
    case "contract":
      return row.contract !== null;
    case "fund":
    case "cert":
      return row.contract === f;
    default:
      return true;
  }
}

/** 표·주 이름표용 「12/05」, 날짜 없으면 「—」 */
export function shortDay(day: string): string {
  return DAY_RE.test(day) ? `${day.slice(5, 7)}/${day.slice(8, 10)}` : "—";
}

/** 세로 눈금 — [1, 2, 5] × 10ⁿ 중 최댓값을 4칸 이하로 덮는 가장 작은 간격. 0 부터 그 간격으로 */
export function niceTicks(max: number): number[] {
  const top = Math.max(1, Math.ceil(max));
  let step = 1;
  for (let p = 1; ; p *= 10) {
    const hit = [1, 2, 5].map((m) => m * p).find((s) => Math.ceil(top / s) <= 4);
    if (hit !== undefined) {
      step = hit;
      break;
    }
  }
  const ticks: number[] = [];
  for (let v = 0; v < top + step; v += step) {
    ticks.push(v);
    if (v >= top) break;
  }
  return ticks;
}
