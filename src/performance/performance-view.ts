// NO.965 1차 DB 「성과」 탭 — 화면 집계 순수 함수(React·fetch 없음).
// 규칙은 승인 시안 v2(primary-db-performance-tab-v2.html)의 스크립트를 그대로 옮겼다.
//  · 기간은 방문접수·조회는 방문접수일(한국 날짜), 계약(계약 수·자금조달·기업인증)은 계약일 기준(NO.1001).
//    「전체」는 날짜 없는 줄도 세고, 기간을 고르면 날짜 없는 줄(계약일 없는 계약 포함)은 빠진다.
//  · 비율은 방문접수 수 대비, 소수 첫째 자리, 0으로 나누면 「—」. 기간 모드의 계약율은 「이 기간 계약 수 ÷ 이 기간 방문접수 수」라 100%를 넘을 수 있다.
//  · 기간 위쪽 한계는 두지 않는다(시안 inPeriod 와 같음) — 이번 달·최근 4주는 오늘 뒤 날짜도 센다.
//  · 영업자는 방문접수 건수 많은 순(같으면 처음 나온 순), 업체 표는 방문접수일 내림차순(같으면 들어온 순)으로 시안과 똑같이 줄 세운다.
//    계약 거르기 표는 계약일 내림차순(계약일 없는 줄은 맨 뒤).
//  · 조회·계약 흐름 차트만 영업일 기준이다 — 토·일·공휴일의 방문접수·조회·계약은 세지 않는다(NO.1007, 판정은 ../holidays 한 곳).
//    카드·깔때기·도넛·영업자별·업체 표는 쉬는 날 기록도 그대로 센다.
//  · 주는 월요일 시작. 영업일의 방문접수·조회·계약이 있는 주만 점으로 그린다(빈 주를 0건으로 채우지 않는다).
//    흐름 차트는 방문접수는 방문접수일, 조회는 조회한 날(택스봇 등록일자, 방문 전 조회는 방문접수일), 계약은 계약일의 주에 센다(NO.1012).
//    계약일 없는 계약은 차트에 넣지 않고, 조회일 모르는 조회는 방문접수일에 세며 그 건수를 단다. 카드·깔때기·표의 조회는 그대로 방문접수일 기준이다.
//  · 시작일(since)을 받으면(컨설턴트 앱) 그날부터의 방문접수·조회·계약만 센다 — 「전체」도 그날부터다(NO.1007).
//  · 일별의 「최근 7일·14일·30일」은 영업일로 센다. 평균은 진행 중인 묶음(오늘·이번 주·이번 달)을 빼고, 0건인 영업일 묶음은 넣는다.
//  · 조회율은 방문접수한 다음 영업일이 온 줄만 센다(NO.1033) — 방문 조회는 빨라야 다음 영업일이라, 오늘 접수(금요일 접수는 주말까지,
//    연휴 전날 접수는 연휴 끝까지)는 분모에서 빼고 그 줄이 이미 조회 완료여도 분자에서 뺀다. 건수(방문접수·조회 완료·계약)와 업체 표는 그대로 다 센다.
//    카드·깔때기·영업자별은 lookupRateBase, 흐름 차트 위쪽 조회율 선은 고른 기간에서 그 날짜(주·달 말일, 오늘 넘지 않음)까지의 누적 조회율(cumulativeLookupRateBase)을 쓴다.
import { isBusinessDay, nextBusinessDay } from "../holidays";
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

/** 일별 흐름 차트에서 한 번 더 고르는 범위 — 끝 날부터 거꾸로 센 영업일 수 */
export type PerfDayRange = "7" | "14" | "30" | "all";
export const PERF_DAY_RANGES: ReadonlyArray<{ key: PerfDayRange; label: string }> = [
  { key: "7", label: "최근 7일" },
  { key: "14", label: "최근 14일" },
  { key: "30", label: "최근 30일" },
  { key: "all", label: "전체" },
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

/**
 * 조회율을 낼 때 쓰는 수(NO.1033) — 방문접수한 다음 영업일이 온 줄만 센다.
 * visit = 분모(다음 영업일이 온 방문접수), lookup = 분자(그 줄 중 조회 완료), excluded = 다음 영업일이 오지 않아 뺀 방문접수 수.
 */
export interface LookupRateBase {
  visit: number;
  lookup: number;
  excluded: number;
}

export interface RepGroup {
  rep: string;
  /** 방문접수일 내림차순(날짜 없는 줄은 맨 뒤) */
  rows: VisitPerformanceRow[];
  stats: PerfStats;
  /** 이 영업자의 조회율 기준(NO.1033) — 오늘을 안 주고 묶으면 건수와 같다(뺀 줄 0) */
  rateBase: LookupRateBase;
}

/** 조회·계약 흐름 차트의 점 하나(하루·한 주·한 달) */
export interface FlowPoint {
  /** 묶음의 첫날 YYYY-MM-DD — 일별은 그 날짜, 주별은 그 주 월요일, 월별은 그 달 1일 */
  start: string;
  stats: PerfStats;
  /**
   * 이 시점까지의 누적 조회율 기준(NO.1033 후속) — 고른 기간에서 이 칸의 끝날(오늘 넘지 않음)까지 접수된 줄 중
   * 그 시점에 다음 영업일이 온 줄이 분모(visit), 아직 안 온 줄이 excluded, 그 시점까지 조회 완료된 줄이 분자(lookup).
   */
  rateBase: LookupRateBase;
  /** 오늘이 든 묶음(오늘·이번 주·이번 달) */
  current: boolean;
  /** 이름표에 쓸 날 — 시작일(since)이 주 가운데면 첫 주는 월요일이 아니라 시작일로 적는다. 없으면 start 를 쓴다 */
  labelDay?: string;
  /** 이 묶음의 조회 중 조회일을 몰라 방문접수일로 센 건수(NO.1012). 없으면 0 이다 */
  lookupUndated?: number;
}

/** 흐름 차트의 한 칸(하루·한 주·한 달) 평균 */
export interface FlowAverage {
  /** 평균을 낸 칸 수 */
  count: number;
  /** 진행 중인 칸(오늘·이번 주·이번 달)을 뺐는지 — 진행 중인 칸뿐이면 그 칸 값을 그대로 쓰고 false */
  withoutCurrent: boolean;
  /**
   * 고른 기간·시작일·기록을 시작한 날이 가운데를 잘라 영업일이 일부만 든 주·달을 어떻게 했는지.
   * none = 그런 칸이 없다, dropped = 온전한 칸이 있어 뺐다, only = 온전한 칸이 없어 그 칸들로 냈다.
   */
  cut: "none" | "dropped" | "only";
  visit: number;
  lookup: number;
  contract: number;
  /**
   * 누적 조회율(%) — 차트 마지막 시점까지의 누적 조회 ÷ 누적 방문접수(다음 영업일 전 접수 제외, NO.1033).
   * 셀 방문접수가 0이면 null
   */
  rate: number | null;
  /** 차트 마지막 시점에 다음 영업일이 오지 않아 누적 조회율에서 뺀 방문접수 수(NO.1033) */
  rateExcluded: number;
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

/** 고른 기간의 첫날·끝날. 「전체」는 한계가 없어 빈 글자 */
function periodSpan(period: PerfPeriod, today: string): { from: string; to: string } {
  if (period === "thisMonth") return { from: monthStart(today), to: today };
  if (period === "lastMonth") {
    const to = addDays(monthStart(today), -1);
    return { from: monthStart(to), to };
  }
  if (period === "last4w") return { from: addDays(today, -27), to: today };
  return { from: "", to: "" };
}

/** 고를 수 있는 기간 단추 — 시작일(since)이 있으면 지난달이 통째로 그 앞인 동안 「지난달」을 뺀다(늘 0건이라 고를 일이 없다) */
export function periodOptions(today: string, since = ""): typeof PERF_PERIODS {
  if (!since || periodSpan("lastMonth", today).to >= since) return PERF_PERIODS;
  return PERF_PERIODS.filter((p) => p.key !== "lastMonth");
}

/**
 * 날짜 글자가 고른 기간 안인지. 「전체」면 늘 참, 그 밖에는 달력에 있는 YYYY-MM-DD 가 아닌 글자는 빠진다.
 * 시작일(since)이 있으면 「전체」도 그날부터만 참이다(날짜를 모르면 빠진다).
 */
export function dayInPeriod(day: string, period: PerfPeriod, today: string, since = ""): boolean {
  if (period === "all" && !since) return true;
  if (!isCalendarDay(day) || day < since) return false;
  if (period === "all") return true;
  if (period === "thisMonth") return day.slice(0, 7) === today.slice(0, 7);
  if (period === "lastMonth") return day.slice(0, 7) === prevMonthOf(today);
  return day >= addDays(today, -27);
}

/** 줄이 고른 기간 안인지(방문접수일 기준). 「전체」면 늘 참, 그 밖에는 날짜 없는 줄은 빠진다. */
export function inPeriod(row: Pick<VisitPerformanceRow, "visitDay">, period: PerfPeriod, today: string, since = ""): boolean {
  return dayInPeriod(row.visitDay, period, today, since);
}

/**
 * 계약이 고른 기간 안인지(계약일 기준). 계약이 없으면 늘 거짓, 있으면 「전체」는 참, 그 밖에는 계약일이 기간 안일 때만 참(계약일 모르면 빠진다).
 * 시작일(since)이 있는 「전체」는 계약일이 그날부터일 때만 참이고, 계약일을 모르면 방문접수일로 본다(계약은 방문접수 뒤의 일이다).
 */
export function inContractPeriod(
  row: Pick<VisitPerformanceRow, "contract" | "contractDay" | "visitDay">,
  period: PerfPeriod,
  today: string,
  since = "",
): boolean {
  if (!row.contract) return false;
  if (period === "all") return dayInPeriod(contractPointDay(row), "all", today, since);
  return dayInPeriod(row.contractDay ?? "", period, today, since);
}

/** 계약은 있는데 계약일을 모르는(빈 글자·없음·날짜 꼴이 아니거나 달력에 없는 날) 줄인지 — 기간을 고르면 이 줄의 계약은 집계에서 빠진다. */
export function isUndatedContract(row: Pick<VisitPerformanceRow, "contract" | "contractDay">): boolean {
  return Boolean(row.contract) && !isCalendarDay(row.contractDay ?? "");
}

/** 앞자리 0 이 없는 날짜 「12/8」 — 흐름 차트 이름표와 도구줄 범위 안내가 같은 꼴로 적는다(표의 날짜 칸은 자리를 맞추려고 shortDay 「12/08」) */
export function md(day: string): string {
  return `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
}

/** 도구줄 범위 안내 — 「전체 기간」·「12/1 ~ 12/15」. 시작일(since)이 있으면 그 앞날은 적지 않는다(「전체」도 「12/1 ~ 12/17」) */
export function periodRangeLabel(period: PerfPeriod, today: string, since = ""): string {
  const { from, to } = periodSpan(period, today);
  const start = from > since ? from : since;
  return start ? `${md(start)} ~ ${md(to || today)}` : "전체 기간";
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

/**
 * 이 방문접수를 오늘 조회율에 넣는지(NO.1033 후속) — 방문접수한 다음 영업일(nextBusinessDay)이 하루 끝까지 지나야(익익일 00시) 참.
 * 월~수 접수는 익익일(수~금 00시)부터, 목요일 접수는 금요일이 지난 토요일 00시부터, 금·토·일 접수는 월요일이 지난 화요일 00시부터,
 * 연휴 전날 접수는 연휴 뒤 첫 영업일이 지난 다음 날 00시부터 넣는다.
 * 방문접수일이 비었거나 달력에 없는 날이면 판정할 수 없어 지금처럼 넣는다. 오늘을 모르면(빈 글자) 모두 넣는다.
 */
export function isLookupRateDue(visitDay: string, today: string): boolean {
  if (!isCalendarDay(visitDay) || !isCalendarDay(today)) return true;
  const due = nextBusinessDay(visitDay);
  return !due || today > due;
}

/** 줄 목록의 조회율 기준(NO.1033) — 다음 영업일이 온 줄만 분모·분자에 넣고, 빠진 방문접수 수를 excluded 로 센다 */
export function lookupRateBase(rows: ReadonlyArray<VisitPerformanceRow>, today: string): LookupRateBase {
  const base: LookupRateBase = { visit: 0, lookup: 0, excluded: 0 };
  for (const r of rows) {
    if (!isLookupRateDue(r.visitDay, today)) {
      base.excluded++;
      continue;
    }
    base.visit++;
    if (r.lookupDone) base.lookup++;
  }
  return base;
}

/** 조회율에서 뺀 방문접수를 알리는 짧은 글(NO.1033) — 카드·깔때기·영업자별·차트가 같은 말을 쓴다 */
export function rateExcludedNote(excluded: number): string {
  return `다음 영업일 종료 전 접수 ${excluded}건 제외`;
}

/** 방문접수일 내림차순 — 날짜 없는(달력에 없는 날 포함) 줄은 맨 뒤, 같은 날짜는 들어온 순서 그대로(시안과 같다. 이름으로 다시 줄 세우지 않는다) */
export function sortByDayDesc(rows: ReadonlyArray<VisitPerformanceRow>): VisitPerformanceRow[] {
  const keyOf = (r: VisitPerformanceRow): string => (isCalendarDay(r.visitDay) ? r.visitDay : "");
  return [...rows].sort((a, b) => keyOf(b).localeCompare(keyOf(a)));
}

/**
 * 영업자별 묶음 — 방문접수 많은 순, 같으면 처음 나온 순서 그대로(시안과 같다. 이름 순·「기록 없음」 맨 뒤 규칙은 두지 않는다).
 * 오늘(today)을 주면 조회율 기준(rateBase)에서 다음 영업일 전 접수를 뺀다(NO.1033). 안 주면 모두 넣는다.
 */
export function groupByRep(rows: ReadonlyArray<VisitPerformanceRow>, today = ""): RepGroup[] {
  const groups = new Map<string, VisitPerformanceRow[]>();
  for (const r of rows) {
    const list = groups.get(r.rep);
    if (list) list.push(r);
    else groups.set(r.rep, [r]);
  }
  return [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([rep, list]) => ({ rep, rows: sortByDayDesc(list), stats: computeStats(list), rateBase: lookupRateBase(list, today) }));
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
 * 조회율 기준(rateBase)은 visitRows 로 센다 — 오늘(today)을 주면 다음 영업일 전 접수를 뺀다(NO.1033).
 */
export function groupByRepPeriod(
  visitRows: ReadonlyArray<VisitPerformanceRow>,
  contractRows: ReadonlyArray<VisitPerformanceRow>,
  today = "",
): RepGroup[] {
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
      return {
        rep,
        rows: sortByDayDesc(merged),
        stats: computePeriodStats(g.visit, g.contract),
        rateBase: lookupRateBase(g.visit, today),
      };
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

/** 그 묶음의 끝날 — 일별은 그 날짜, 주별은 그 주 일요일, 월별은 그 달 말일 */
export function grainEnd(start: string, grain: PerfGrain): string {
  if (grain === "week") return addDays(start, 6);
  if (grain === "month") {
    const t = new Date(`${start.slice(0, 7)}-01T00:00:00Z`);
    t.setUTCMonth(t.getUTCMonth() + 1, 0);
    return t.toISOString().slice(0, 10);
  }
  return start;
}

/**
 * 고른 기간(rows)에서 기준일(asOf)까지의 누적 조회율 바탕(NO.1033 후속 — 흐름 차트 누적 조회율 선).
 *  · 기준일 뒤에 방문접수된 줄은 아직 일어나지 않은 접수라 세지 않는다.
 *  · 오늘(dueAsOf) 시점에 다음 영업일이 아직 안 온 접수(오늘 접수·주말 기준 금요일 접수 등)는 분모·분자에서 빼고 excluded 로 센다.
 *  · 조회 완료(lookupDone)는 조회일 기준(useLookupDay)일 때 조회한 날(lookupPointDay)이 기준일 이하여야 분자(lookup)에 넣는다.
 */
export function cumulativeLookupRateBase(
  rows: ReadonlyArray<VisitPerformanceRow>,
  asOf: string,
  useLookupDay: boolean,
  dueAsOf: string = asOf,
): LookupRateBase {
  const base: LookupRateBase = { visit: 0, lookup: 0, excluded: 0 };
  for (const r of rows) {
    if (isCalendarDay(r.visitDay) && isCalendarDay(asOf) && r.visitDay > asOf) continue;
    if (!isLookupRateDue(r.visitDay, dueAsOf)) {
      base.excluded++;
      continue;
    }
    base.visit++;
    if (!r.lookupDone) continue;
    if (useLookupDay) {
      const lDay = lookupPointDay(r);
      if (!isCalendarDay(lDay) || !isCalendarDay(asOf) || lDay <= asOf) base.lookup++;
    } else {
      base.lookup++;
    }
  }
  return base;
}

/** 영업일(달력에 있는 날짜이고 토·일·공휴일이 아닌 날)인 줄만 그 날짜가 든 묶음(날짜·주·달)으로 묶는다 */
function groupByGrain(
  rows: ReadonlyArray<VisitPerformanceRow>,
  dayOf: (r: VisitPerformanceRow) => string,
  grain: PerfGrain,
): Map<string, VisitPerformanceRow[]> {
  const byStart = new Map<string, VisitPerformanceRow[]>();
  for (const r of rows) {
    const day = dayOf(r);
    if (!isBusinessDay(day)) continue;
    const key = grainStart(day, grain);
    const list = byStart.get(key);
    if (list) list.push(r);
    else byStart.set(key, [r]);
  }
  return byStart;
}

/** 「전체」+시작일 거르기(inContractPeriod)에서 계약을 볼 날 — 계약일이 달력에 있는 날짜면 계약일, 아니면 방문접수일(계약은 방문접수 뒤의 일이다) */
function contractPointDay(r: Pick<VisitPerformanceRow, "contractDay" | "visitDay">): string {
  const day = r.contractDay ?? "";
  return isCalendarDay(day) ? day : r.visitDay;
}

/**
 * 흐름 차트에서 조회를 셀 날(NO.1012) — 조회 완료가 아니면 빈 글자.
 * 조회일(lookupDay)이 달력에 있는 날이면 그날. 다만 방문접수일보다 앞이면 방문접수일 — 방문 전에 이미 조회한 업체는 방문접수한 날에 센다
 * (조회일 칸에 세면 새 방문접수가 들어올 때마다 몇 달 전 칸의 조회 수가 바뀐다). 조회일을 모르면(빈 글자·없음·옛 응답) 방문접수일.
 * 방문접수일을 모르는 줄은 방문접수 막대에도 없으므로 조회도 그래프에 넣지 않는다(예전과 같다) — 그 줄의 이른 조회일이
 * 평균을 세기 시작하는 날(averageStart = 첫 방문접수일)보다 앞 칸을 만들어 평균을 낮추지 않게.
 */
export function lookupPointDay(r: Pick<VisitPerformanceRow, "lookupDone" | "lookupDay" | "visitDay">): string {
  if (!r.lookupDone) return "";
  const day = r.lookupDay ?? "";
  if (!isCalendarDay(day) || !isCalendarDay(r.visitDay)) return r.visitDay;
  return day < r.visitDay ? r.visitDay : day;
}

/** 조회 완료인데 조회일을 모르는(빈 글자·없음·달력에 없는 날) 줄 — 흐름 차트는 방문접수일에 세고 설명 풍선에 그 건수를 적는다(NO.1012) */
export function isUndatedLookup(r: Pick<VisitPerformanceRow, "lookupDone" | "lookupDay">): boolean {
  return r.lookupDone && !isCalendarDay(r.lookupDay ?? "");
}

/** 조회가 고른 기간 안인지(조회한 날 lookupPointDay 기준, NO.1012) — 흐름 차트만 쓴다. 조회 완료가 아니면 거짓. */
export function inLookupPeriod(
  row: Pick<VisitPerformanceRow, "lookupDone" | "lookupDay" | "visitDay">,
  period: PerfPeriod,
  today: string,
  since = "",
): boolean {
  return row.lookupDone && dayInPeriod(lookupPointDay(row), period, today, since);
}

/**
 * 조회·계약 흐름 점 — 영업일인 줄만 세고(토·일·공휴일 제외, NO.1007), 줄이 있는 묶음(날짜·주·달)만 오래된 것부터 담는다
 * (빈 날·주·달은 채우지 않는다). 줄이 없으면 빈 목록.
 * 셋째 인수(contractRows)가 없으면 방문접수일로 묶고 그 묶음 줄을 computeStats 로 센다.
 * 있으면 방문접수는 rows 를 방문접수일로, 계약·자금조달·기업인증은 contractRows 중 계약이 있는 줄을 계약일로 묶어 센다
 * (묶음 목록은 모든 쪽의 합집합 — 방문접수 없이 계약·조회만 있는 날·주·달도 나온다).
 * 여섯째 인수(lookupRows)가 있으면 조회는 그 줄 중 조회 완료인 줄을 조회한 날(lookupPointDay)로 묶어 센다(NO.1012).
 * 없으면 예전처럼 rows 의 조회 완료를 방문접수일에 센다.
 * 영업일인지는 방문접수는 방문접수일로, 조회는 조회한 날로, 계약은 계약일로 본다(방문접수가 토요일이어도 계약일이 영업일이면 그 계약은 센다).
 * 계약일이 달력에 있는 날짜가 아닌 계약은 어느 묶음에도 세지 않는다(NO.1012 — 방문접수일 칸에 넣지 않는다. 그 건수는 부르는 쪽이 안내한다).
 * 조회일을 모르는 조회는 방문접수일 묶음에 세고 그 묶음의 lookupUndated 에 건수를 단다.
 * 카드 수는 쉬는 날 기록과 날짜 없는 줄도 세므로 점들의 합보다 클 수 있다. 세 탭의 합은 서로 같다(일별 범위를 고르지 않았을 때).
 * 시작일(since)은 첫 주 이름표만 바꾼다 — 그 앞 줄을 빼는 일은 부르는 쪽(inPeriod·inContractPeriod·inLookupPeriod)이 한다.
 */
export function flowPoints(
  rows: ReadonlyArray<VisitPerformanceRow>,
  today: string,
  contractRows: ReadonlyArray<VisitPerformanceRow> | undefined,
  grain: PerfGrain,
  since = "",
  lookupRows?: ReadonlyArray<VisitPerformanceRow>,
): FlowPoint[] {
  const visitBy = groupByGrain(rows, (r) => r.visitDay, grain);
  const contractBy = contractRows
    ? groupByGrain(
        contractRows.filter((r) => r.contract && isCalendarDay(r.contractDay ?? "")),
        (r) => r.contractDay ?? "",
        grain,
      )
    : null;
  const lookupBy = lookupRows ? groupByGrain(lookupRows.filter((r) => r.lookupDone), lookupPointDay, grain) : null;
  const starts = new Set(visitBy.keys());
  if (contractBy) for (const s of contractBy.keys()) starts.add(s);
  if (lookupBy) for (const s of lookupBy.keys()) starts.add(s);
  if (starts.size === 0) return [];
  const currentStart = grainStart(today, grain);
  return [...starts].sort().map((s) => {
    const visitList = visitBy.get(s) ?? [];
    const stats = contractBy ? computePeriodStats(visitList, contractBy.get(s) ?? []) : computeStats(visitList);
    const lookupList = lookupBy?.get(s);
    const undated = lookupList ? lookupList.filter(isUndatedLookup).length : 0;
    if (lookupBy) stats.lookup = lookupList?.length ?? 0;
    // 누적 조회율 기준(NO.1033 후속) — 고른 기간에서 이 칸의 끝날(오늘 넘지 않음)까지의 누적 조회 ÷ 누적 방문접수(오늘 기준 다음 영업일 전 접수 제외)
    const end = grainEnd(s, grain);
    const asOf = isCalendarDay(today) && end > today ? today : end;
    const dueAsOf = isCalendarDay(today) ? today : "";
    const rateBase = cumulativeLookupRateBase(rows, asOf, Boolean(lookupBy), dueAsOf);
    return {
      start: s,
      stats,
      rateBase,
      current: s === currentStart,
      ...(undated > 0 ? { lookupUndated: undated } : {}),
      ...(s < since ? { labelDay: since } : {}),
    };
  });
}

/** 일별 범위의 첫날 — 끝 날(오늘, 「지난달」이면 지난달 말일)부터 거꾸로 세어 영업일로 7·14·30번째 되는 날. 「전체」는 빈 글자 */
export function dayRangeStart(range: PerfDayRange, period: PerfPeriod, today: string): string {
  if (range === "all") return "";
  let day = period === "lastMonth" ? periodSpan("lastMonth", today).to : today;
  let left = Number(range);
  for (;;) {
    if (isBusinessDay(day)) left--;
    if (left <= 0) return day;
    day = addDays(day, -1);
  }
}

/**
 * 평균을 세기 시작하는 날 — 고른 범위의 첫날(일별 범위·기간 첫날·시작일 중 가장 늦은 날).
 * 기록을 시작하기 전 날은 0건이 아니라 자료가 없는 날이므로 자료 전체(모든 영업자)의 첫 방문접수일보다 앞서지 않는다.
 * 범위가 없는 「전체」도 그 첫 방문접수일부터라, 기록을 시작한 주·달은 어느 기간에서 봐도 똑같이 「일부만 든 칸」이다. 방문접수일이 하나도 없으면 빈 글자(첫 점부터 센다).
 */
export function averageStart(
  rows: ReadonlyArray<VisitPerformanceRow>,
  grain: PerfGrain,
  range: PerfDayRange,
  period: PerfPeriod,
  today: string,
  since = "",
): string {
  const from = [grain === "day" ? dayRangeStart(range, period, today) : "", periodSpan(period, today).from, since].sort()[2];
  const first = rows.reduce((min, r) => (isCalendarDay(r.visitDay) && (!min || r.visitDay < min) ? r.visitDay : min), "");
  return first > from ? first : from;
}

/**
 * 흐름 차트에 보이는 점들의 한 칸 평균. 점이 없으면 null.
 *  · 진행 중인 칸(오늘·이번 주·이번 달)은 아직 다 차지 않아 뺀다. 셀 칸이 그 칸뿐이면 그 값을 그대로 쓴다.
 *  · 점이 없는 칸(0건인 영업일·주·달)도 from(averageStart, 없으면 첫 점)부터 기간 끝까지는 한 칸으로 센다. 영업일이 하루도 없는 칸은 세지 않는다.
 *  · from 이나 기간 끝이 주·달의 가운데를 자르면 그 칸은 며칠치뿐이라 평균을 낮춘다 — 온전한 칸이 하나라도 있으면 온전한 칸만 센다.
 */
export function flowAverage(points: ReadonlyArray<FlowPoint>, grain: PerfGrain, period: PerfPeriod, today: string, from = ""): FlowAverage | null {
  if (points.length === 0) return null;
  const past = points.filter((p) => !p.current);
  const starts = new Set(past.map((p) => p.start));
  const begin = [from, past[0]?.start ?? ""].filter(Boolean).sort()[0];
  const until = period === "lastMonth" ? periodSpan("lastMonth", today).to : today;
  if (begin) {
    const currentStart = grainStart(today, grain);
    for (let day = begin; day <= until; day = addDays(day, 1)) {
      const start = grainStart(day, grain);
      if (start !== currentStart && isBusinessDay(day)) starts.add(start);
    }
  }
  const withoutCurrent = starts.size > 0;
  // 그 칸의 영업일 중 센 범위(from~until) 밖에 있는 날이 있으면 일부만 든 칸이다
  const whole = new Set(
    [...starts].filter((start) => {
      if (grain === "day") return true;
      for (let day = start; grainStart(day, grain) === start; day = addDays(day, 1)) {
        if ((day < from || day > until) && isBusinessDay(day)) return false;
      }
      return true;
    }),
  );
  const cut = whole.size === starts.size ? "none" : whole.size > 0 ? "dropped" : "only";
  const counted = cut === "dropped" ? whole : starts;
  const used = withoutCurrent ? past.filter((p) => counted.has(p.start)) : points;
  const sum = { visit: 0, lookup: 0, contract: 0 };
  for (const p of used) {
    sum.visit += p.stats.visit;
    sum.lookup += p.stats.lookup;
    sum.contract += p.stats.contract;
  }
  const count = withoutCurrent ? counted.size : points.length;
  const last = points[points.length - 1];
  return {
    count,
    withoutCurrent,
    cut,
    visit: sum.visit / count,
    lookup: sum.lookup / count,
    contract: sum.contract / count,
    rate: rateOf(last.rateBase.lookup, last.rateBase.visit),
    rateExcluded: last.rateBase.excluded,
  };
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
