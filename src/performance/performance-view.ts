// NO.965 1차 DB 「성과」 탭 — 화면 집계 순수 함수(React·fetch 없음).
// 규칙은 승인 시안 v2(primary-db-performance-tab-v2.html)의 스크립트를 그대로 옮겼다.
//  · 기간은 방문접수·조회는 방문접수일(한국 날짜), 계약(계약 수·자금조달·기업인증)은 계약일 기준(NO.1001).
//    「전체」는 날짜 없는 줄도 세고, 기간을 고르면 날짜 없는 줄(계약일 없는 계약 포함)은 빠진다.
//  · 비율은 방문접수 수 대비, 소수 첫째 자리, 0으로 나누면 「—」. 기간 모드의 계약율은 「이 기간 계약 수 ÷ 이 기간 방문접수 수」라 100%를 넘을 수 있다.
//  · 기간 위쪽 한계는 두지 않는다(시안 inPeriod 와 같음) — 이번 달·최근 4주는 오늘 뒤 날짜도 센다.
//  · 영업자는 방문접수 건수 많은 순(같으면 처음 나온 순), 업체 표는 방문접수일 내림차순(같으면 들어온 순)으로 시안과 똑같이 줄 세운다.
//    계약 거르기 표는 계약일 내림차순(계약일 없는 줄은 맨 뒤).
//  · 주는 월요일 시작. 방문접수나 계약이 있는 주만 점으로 그린다(빈 주를 0건으로 채우지 않는다).
//    방문접수·조회는 방문접수일의 주, 계약은 계약일의 주에 센다(계약일 없는 계약은 「전체」에서만 오므로 방문접수일의 주에 센다).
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

/** 조회·계약 흐름 차트의 묶는 단위 탭 — 날짜·주(월요일 시작)·달 */
export type PerfGrain = "day" | "week" | "month";
export const PERF_GRAINS: ReadonlyArray<{ key: PerfGrain; label: string }> = [
  { key: "day", label: "일별" },
  { key: "week", label: "주별" },
  { key: "month", label: "월별" },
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

/** 조회·계약 흐름 차트의 점 하나(하루·한 주·한 달) */
export interface FlowPoint {
  /** 묶음의 첫날 YYYY-MM-DD — 일별은 그 날짜, 주별은 그 주 월요일, 월별은 그 달 1일 */
  start: string;
  stats: PerfStats;
  /** 오늘이 든 묶음(오늘·이번 주·이번 달) */
  current: boolean;
}
/** 주별 점 — 예전 이름(FlowPoint 와 같다) */
export type WeekPoint = FlowPoint;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 달력에 있는 날짜(YYYY-MM-DD)인지. 꼴만 맞고 달력에 없는 날(2026-13-01·0000-00-00·2026-02-30)은 날짜 없음으로 본다 —
 * 그런 값을 주(월요일) 계산에 넣으면 toISOString 이 RangeError 를 던져 성과 탭이 통째로 죽는다.
 */
export function isCalendarDay(day: string): boolean {
  if (!DAY_RE.test(day)) return false;
  const t = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(t.getTime()) && t.toISOString().slice(0, 10) === day;
}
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

/** 날짜 글자가 고른 기간 안인지. 「전체」면 늘 참, 그 밖에는 달력에 있는 YYYY-MM-DD 가 아닌 글자는 빠진다. */
export function dayInPeriod(day: string, period: PerfPeriod, today: string): boolean {
  if (period === "all") return true;
  if (!isCalendarDay(day)) return false;
  if (period === "thisMonth") return day.slice(0, 7) === today.slice(0, 7);
  if (period === "lastMonth") return day.slice(0, 7) === prevMonthOf(today);
  return day >= addDays(today, -27);
}

/** 줄이 고른 기간 안인지(방문접수일 기준). 「전체」면 늘 참, 그 밖에는 날짜 없는 줄은 빠진다. */
export function inPeriod(row: Pick<VisitPerformanceRow, "visitDay">, period: PerfPeriod, today: string): boolean {
  return dayInPeriod(row.visitDay, period, today);
}

/** 계약이 고른 기간 안인지(계약일 기준). 계약이 없으면 늘 거짓, 있으면 「전체」는 참, 그 밖에는 계약일이 기간 안일 때만 참(계약일 모르면 빠진다). */
export function inContractPeriod(row: Pick<VisitPerformanceRow, "contract" | "contractDay">, period: PerfPeriod, today: string): boolean {
  if (!row.contract) return false;
  if (period === "all") return true;
  return dayInPeriod(row.contractDay ?? "", period, today);
}

/** 계약은 있는데 계약일을 모르는(빈 글자·없음·날짜 꼴이 아니거나 달력에 없는 날) 줄인지 — 기간을 고르면 이 줄의 계약은 집계에서 빠진다. */
export function isUndatedContract(row: Pick<VisitPerformanceRow, "contract" | "contractDay">): boolean {
  return Boolean(row.contract) && !isCalendarDay(row.contractDay ?? "");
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

/**
 * 기간 집계 — 방문접수·조회는 visitRows(방문접수일로 거른 줄), 계약·자금조달·기업인증은 contractRows(계약일로 거른 줄)로 센다.
 * contractRows 에서 계약이 없는 줄은 건너뛴다. contractRows = visitRows.filter(계약 있음) 이면 computeStats(visitRows) 와 같다.
 */
export function computePeriodStats(visitRows: ReadonlyArray<VisitPerformanceRow>, contractRows: ReadonlyArray<VisitPerformanceRow>): PerfStats {
  const s: PerfStats = { visit: visitRows.length, lookup: 0, contract: 0, fund: 0, cert: 0 };
  for (const r of visitRows) {
    if (r.lookupDone) s.lookup++;
  }
  for (const r of contractRows) {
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

/** 방문접수일 내림차순 — 날짜 없는(달력에 없는 날 포함) 줄은 맨 뒤, 같은 날짜는 들어온 순서 그대로(시안과 같다. 이름으로 다시 줄 세우지 않는다) */
export function sortByDayDesc(rows: ReadonlyArray<VisitPerformanceRow>): VisitPerformanceRow[] {
  const keyOf = (r: VisitPerformanceRow): string => (isCalendarDay(r.visitDay) ? r.visitDay : "");
  return [...rows].sort((a, b) => keyOf(b).localeCompare(keyOf(a)));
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

/** 계약일 내림차순 — 계약일이 달력에 있는 YYYY-MM-DD 가 아닌 줄은 맨 뒤, 같은 날짜·날짜 없는 줄끼리는 들어온 순서 그대로(안정 정렬) */
export function sortByContractDayDesc(rows: ReadonlyArray<VisitPerformanceRow>): VisitPerformanceRow[] {
  const keyOf = (r: VisitPerformanceRow): string => {
    const d = r.contractDay ?? "";
    return isCalendarDay(d) ? d : "";
  };
  return [...rows].sort((a, b) => keyOf(b).localeCompare(keyOf(a)));
}

/**
 * 기간 모드 영업자별 묶음 — 방문접수는 visitRows, 계약은 contractRows 로 따로 센다(방문접수 없이 계약만 있는 영업자도 묶음으로 나온다).
 * 묶음 안 업체는 두 목록의 합집합(같은 id 는 한 번만)을 방문접수일 내림차순으로. 줄 세우기는 방문접수 많은 순, 같으면 처음 나온 순서(visitRows 먼저, 그다음 contractRows).
 * contractRows = visitRows.filter(계약 있음) 이면 groupByRep(visitRows) 와 같다.
 */
export function groupByRepPeriod(visitRows: ReadonlyArray<VisitPerformanceRow>, contractRows: ReadonlyArray<VisitPerformanceRow>): RepGroup[] {
  type Bucket = { visit: VisitPerformanceRow[]; contract: VisitPerformanceRow[] };
  const groups = new Map<string, Bucket>();
  const slotOf = (rep: string): Bucket => {
    const found = groups.get(rep);
    if (found) return found;
    const created: Bucket = { visit: [], contract: [] };
    groups.set(rep, created);
    return created;
  };
  for (const r of visitRows) slotOf(r.rep).visit.push(r);
  for (const r of contractRows) slotOf(r.rep).contract.push(r);
  return [...groups.entries()]
    .sort((a, b) => b[1].visit.length - a[1].visit.length)
    .map(([rep, g]) => {
      const seen = new Set<string>();
      const merged: VisitPerformanceRow[] = [];
      for (const r of [...g.visit, ...g.contract]) {
        if (seen.has(r.id)) continue;
        seen.add(r.id);
        merged.push(r);
      }
      return { rep, rows: sortByDayDesc(merged), stats: computePeriodStats(g.visit, g.contract) };
    });
}

/** 영업자 고르기 목록 — 전체 줄 기준 방문접수 많은 순 이름들 + 맨 끝 「기록 없음」(시안처럼 늘 둔다) */
export function repOptions(rows: ReadonlyArray<VisitPerformanceRow>): string[] {
  const names = groupByRep(rows)
    .map((g) => g.rep)
    .filter((n) => n !== VISIT_REP_UNKNOWN);
  return [...names, VISIT_REP_UNKNOWN];
}

/** 그 날짜가 든 묶음의 첫날 — 일별은 그 날짜, 주별은 그 주 월요일, 월별은 그 달 1일 */
export function grainStart(day: string, grain: PerfGrain): string {
  if (grain === "week") return mondayOf(day);
  if (grain === "month") return monthStart(day);
  return day;
}

/** 달력에 있는 날짜(YYYY-MM-DD)인 줄만 그 날짜가 든 묶음(날짜·주·달)으로 묶는다 */
function groupByGrain(
  rows: ReadonlyArray<VisitPerformanceRow>,
  dayOf: (r: VisitPerformanceRow) => string,
  grain: PerfGrain,
): Map<string, VisitPerformanceRow[]> {
  const byStart = new Map<string, VisitPerformanceRow[]>();
  for (const r of rows) {
    const day = dayOf(r);
    if (!isCalendarDay(day)) continue;
    const key = grainStart(day, grain);
    const list = byStart.get(key);
    if (list) list.push(r);
    else byStart.set(key, [r]);
  }
  return byStart;
}

/** 계약 점을 찍을 날 — 계약일이 달력에 있는 날짜면 계약일, 아니면 방문접수일 */
function contractPointDay(r: VisitPerformanceRow): string {
  const day = r.contractDay ?? "";
  return isCalendarDay(day) ? day : r.visitDay;
}

/**
 * 조회·계약 흐름 점 — 날짜 있는 줄만 세고, 줄이 있는 묶음(날짜·주·달)만 오래된 것부터 담는다(빈 날·주·달은 채우지 않는다). 줄이 없으면 빈 목록.
 * 셋째 인수(contractRows)가 없으면 방문접수일로 묶고 그 묶음 줄을 computeStats 로 센다.
 * 있으면 방문접수·조회는 rows 를 방문접수일로, 계약·자금조달·기업인증은 contractRows 중 계약이 있는 줄을 계약일로 묶어 센다
 * (묶음 목록은 두 쪽의 합집합 — 방문접수 없이 계약만 있는 날·주·달도 나온다).
 * 계약일이 달력에 있는 날짜가 아닌 계약은 방문접수일의 묶음에 센다 — 기간을 고르면 부르는 쪽(inContractPeriod)이 그런 줄을 미리 빼므로
 * 「전체」에서만 해당하고, 그래서 카드 계약 수와 점들의 계약 합이 같다(contractDay 칸이 없는 옛 응답도 예전처럼 방문접수일에 찍힌다).
 * 단 계약일·방문접수일이 둘 다 없거나 달력에 없는 계약은 어느 묶음에도 넣지 않으므로, 그런 줄이 있을 때만 「전체」 카드 계약 수가 점들의 합보다 크다.
 */
export function flowPoints(
  rows: ReadonlyArray<VisitPerformanceRow>,
  today: string,
  contractRows: ReadonlyArray<VisitPerformanceRow> | undefined,
  grain: PerfGrain,
): FlowPoint[] {
  const visitBy = groupByGrain(rows, (r) => r.visitDay, grain);
  const contractBy = contractRows ? groupByGrain(contractRows.filter((r) => r.contract), contractPointDay, grain) : null;
  const starts = new Set(visitBy.keys());
  if (contractBy) for (const s of contractBy.keys()) starts.add(s);
  if (starts.size === 0) return [];
  const currentStart = grainStart(today, grain);
  return [...starts].sort().map((s) => {
    const visitList = visitBy.get(s) ?? [];
    return {
      start: s,
      stats: contractBy ? computePeriodStats(visitList, contractBy.get(s) ?? []) : computeStats(visitList),
      current: s === currentStart,
    };
  });
}

/** 주별 점(주는 월요일 시작) — flowPoints(…, "week") 와 같다 */
export function weeklyPoints(rows: ReadonlyArray<VisitPerformanceRow>, today: string, contractRows?: ReadonlyArray<VisitPerformanceRow>): WeekPoint[] {
  return flowPoints(rows, today, contractRows, "week");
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

/** 표·주 이름표용 「12/05」, 날짜 없거나 달력에 없는 날이면 「—」 */
export function shortDay(day: string): string {
  return isCalendarDay(day) ? `${day.slice(5, 7)}/${day.slice(8, 10)}` : "—";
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
