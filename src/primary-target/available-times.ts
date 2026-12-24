// 섭외 지역·시간 조건(SlackTimeConstraint)에서 제외 시간을 뺀 「실제 가능한 시간」만 계산하는 순수 함수.
// - 안내 창(SlackTimeNoticeModal)과 통화 창(PrimaryResultModal)의 NoticeTimeChips 가 함께 쓴다.
// - ERP 의 발신 중지 판정도 같은 계산(hasAvailableTime)을 쓴다 — 표시와 판정을 따로 만들지 않는다(NO.1067).
// - 허용 구간 분할(gap)·분 경계 보정 규칙은 ERP slack-schedule-time-cell.ts · slack-schedule-call-hours.ts 와 맞춘다.
import type { SlackTimeConstraint, SlackTimeExclusion } from "./types";

const DAY_MINUTES = 24 * 60;
const MAX_MINUTE = DAY_MINUTES - 1;
/** 「전 시간 가능」·「종일」·제외만 있는 요청의 고정 방문 가능 시간(09:00 ~ 17:00) */
export const DEFAULT_VISIT_START_MINUTE = 9 * 60;
export const DEFAULT_VISIT_END_MINUTE = 17 * 60;

function defaultVisitWindow(): MinuteWindow {
  return { start: DEFAULT_VISIT_START_MINUTE, end: DEFAULT_VISIT_END_MINUTE };
}

function isAllDayLabel(label: string): boolean {
  return label === "전 시간 가능" || label === "종일";
}

export interface MinuteWindow {
  /** 서울 0시부터 센 분 (포함, 0..1439) */
  start: number;
  /** 서울 0시부터 센 분 (미포함, 1..1440) */
  end: number;
  /** 제외 구간의 끝 분(+1)에 잘려 시작된 경계인지 — 14:01 → 14:00 표시 보정에만 쓴다 */
  trimmedByExclusion?: boolean;
}

interface NullableWindow {
  start: number | null;
  end: number | null;
}

export interface AvailableTimeRow {
  /** 날짜 칩 문구 (예: "12/21 (월)", 날짜 제한 없으면 "") */
  dateLabel: string;
  /**
   * 실제 가능한 시간 문구 목록:
   * - `null`: 시간 조건 자체가 없음(날짜 칩만 표시)
   * - `[]`: 허용 시간이 모두 제외됨("가능한 시간 없음")
   * - `string[]`: 실제 가능한 시간 슬롯 목록
   */
  slots: string[] | null;
  /** 비정형(structured: false) 조건이라 차감 계산을 추측할 수 없을 때 원문 제외 라벨을 안전하게 보존한다 */
  fallbackExclusions?: string[];
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatHm(minute: number): string {
  const clamped = Math.max(0, Math.min(DAY_MINUTES, minute));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

function parseHm(hh: string, mm: string): number | null {
  const h = Number.parseInt(hh, 10);
  const m = Number.parseInt(mm, 10);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 24 || m < 0 || m > 59) return null;
  if (h === 24 && m > 0) return null;
  return h * 60 + m;
}

/** 허용 구간 [start, end] (분, null 은 열림) → 반열림 [start, end). 무효·역전·0분 구간은 null */
function toHalfOpen(start: number | null, end: number | null): MinuteWindow | null {
  if (start !== null && (start < 0 || start >= DAY_MINUTES)) return null;
  if (end !== null && (end < 0 || end > DAY_MINUTES)) return null;
  if (start === null && end === 0) return null;
  if (start !== null && end !== null && start > end) return null;
  const from = start === null ? 0 : start;
  const rawTo = end === null ? DAY_MINUTES : end % 60 === 59 ? end + 1 : end;
  // 명시적 점 구간(예: 10:00~10:00)은 1분 유령 슬리버를 만들지 않는다
  if (start !== null && end !== null && rawTo <= from) return null;
  const to = Math.min(DAY_MINUTES, rawTo);
  if (to <= from) return null;
  return { start: from, end: to };
}

/** ERP slack-schedule-time-cell.ts 의 allowedWindows 와 동일하게 gap 제외를 먼저 잘라낸다 */
function splitByGaps(outer: NullableWindow, gaps: readonly SlackTimeExclusion[]): MinuteWindow[] {
  let windows: NullableWindow[] = [outer];
  const sorted = [...gaps].sort((a, b) => a.startMinute - b.startMinute);
  for (const gap of sorted) {
    if (gap.startMinute > gap.endMinute) continue;
    const next: NullableWindow[] = [];
    for (const w of windows) {
      const gapAfter = w.end !== null && gap.startMinute > w.end;
      const gapBefore = w.start !== null && gap.endMinute < w.start;
      if (gapAfter || gapBefore) {
        next.push(w);
        continue;
      }
      if (w.start === null ? gap.startMinute > 0 : w.start < gap.startMinute) {
        next.push({ start: w.start, end: gap.startMinute - 1 });
      }
      if (w.end === null ? gap.endMinute < MAX_MINUTE : gap.endMinute < w.end) {
        next.push({ start: gap.endMinute + 1, end: w.end });
      }
    }
    windows = next;
  }
  return windows.map((w) => toHalfOpen(w.start, w.end)).filter((w): w is MinuteWindow => w !== null);
}

/** allowLabel 의 여러 허용 구간(쉼표·가운뎃점 구분, 예: "11:00 ~ 11:59, 15:00 ~ 17:00", "10:00 이후 · 17:00 이전")을 반열림 구간 목록으로 복원한다 */
function parseAllowLabelWindows(allowLabel: string): MinuteWindow[] | null {
  const trimmed = allowLabel.trim();
  if (!trimmed) return null;
  if (isAllDayLabel(trimmed)) return [defaultVisitWindow()];
  const parts = trimmed
    .split(/[,·]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const clauses: Array<{ kind: "range" | "after" | "before"; start: number | null; end: number | null }> = [];
  for (const part of parts) {
    const range = /^(\d{1,2}):(\d{2})\s*[~-]\s*(\d{1,2}):(\d{2})$/.exec(part);
    if (range) {
      const s = parseHm(range[1], range[2]);
      const e = parseHm(range[3], range[4]);
      if (s === null || e === null || s >= DAY_MINUTES || s > e) return null;
      clauses.push({ kind: "range", start: s, end: e });
      continue;
    }
    const after = /^(\d{1,2}):(\d{2})\s*이후$/.exec(part);
    if (after) {
      const s = parseHm(after[1], after[2]);
      if (s === null || s >= DAY_MINUTES) return null;
      clauses.push({ kind: "after", start: s, end: null });
      continue;
    }
    const before = /^(\d{1,2}):(\d{2})\s*이전$/.exec(part);
    if (before) {
      const e = parseHm(before[1], before[2]);
      if (e === null || e === 0) return null;
      clauses.push({ kind: "before", start: null, end: e });
      continue;
    }
    return null;
  }

  // ERP isOneClause 규칙: 정확히 「A 이후」 + 「B 이전」 한 쌍이고 A <= B 이면 합집합이 아니라 교집합(A ~ B)이다
  if (clauses.length === 2) {
    const afterClause = clauses.find((cl) => cl.kind === "after");
    const beforeClause = clauses.find((cl) => cl.kind === "before");
    if (afterClause && beforeClause && afterClause.start !== null && beforeClause.end !== null && afterClause.start <= beforeClause.end) {
      const w = toHalfOpen(afterClause.start, beforeClause.end);
      return w ? [w] : [];
    }
  }

  const parsed = clauses
    .map((cl) => toHalfOpen(cl.start, cl.end))
    .filter((w): w is MinuteWindow => w !== null);
  return parsed.length > 0 ? parsed : null;
}

/** [start, end) 목록에서 끝 분 포함 제외 목록을 뺀다 */
export function subtractExclusionSpans(
  baseWindows: readonly MinuteWindow[],
  exclusions: readonly Pick<SlackTimeExclusion, "startMinute" | "endMinute">[],
): MinuteWindow[] {
  if (baseWindows.length === 0) return [];
  const inBase = (m: number): boolean => baseWindows.some((w) => w.start <= m && m < w.end);
  const result: MinuteWindow[] = [];
  for (let minute = 0; minute < DAY_MINUTES; minute += 1) {
    if (!inBase(minute)) continue;
    const excluded = exclusions.some((ex) => ex.startMinute <= minute && minute <= ex.endMinute);
    if (excluded) continue;
    const prev = result[result.length - 1];
    if (prev && prev.end === minute) {
      prev.end = minute + 1;
    } else {
      // 바로 직전 분(minute - 1)이 원래 허용 구간 안에 있었고, 범위 제외(endMinute > startMinute)의 끝 분에 잘린 경우만 보정 표시
      const trimmedByExclusion =
        minute >= 5 &&
        inBase(minute - 1) &&
        exclusions.some((ex) => ex.endMinute === minute - 1 && ex.endMinute > ex.startMinute);
      result.push({ start: minute, end: minute + 1, ...(trimmedByExclusion ? { trimmedByExclusion: true } : {}) });
    }
  }
  return result;
}

/** 반열림 분 구간 하나를 화면 표시 문구로 바꾼다 */
export function formatAvailableWindow(w: MinuteWindow): string {
  // 14:00 끝 분까지 뺀 자리(14:01)는 실제로 제외에 잘린 경계일 때만 14:00 으로 정돈한다
  const from = w.trimmedByExclusion && w.start % 5 === 1 ? w.start - 1 : w.start;
  if (from === 0 && w.end === DAY_MINUTES) {
    return `${formatHm(DEFAULT_VISIT_START_MINUTE)} ~ ${formatHm(DEFAULT_VISIT_END_MINUTE)}`;
  }
  if (from === 0) return `${formatHm(w.end)} 이전`;
  if (w.end === DAY_MINUTES) return `${formatHm(from)} 이후`;
  return `${formatHm(from)} ~ ${formatHm(w.end)}`;
}

export type BaseResolution =
  | { kind: "none" }
  | { kind: "unstructured"; label: string }
  | { kind: "windows"; windows: MinuteWindow[]; hasGaps: boolean };

/** 조건의 기본 허용 구간 목록을 판별한다 — 비정형(structured: false 또는 자유 문구)은 추측 차감하지 않고 원문을 보존한다 */
export function resolveBase(c: SlackTimeConstraint, realExclusions: readonly SlackTimeExclusion[]): BaseResolution {
  const allowTrimmed = c.allowLabel.trim();
  const gaps = c.exclusions.filter((ex) => ex.gap === true);

  if (!c.structured && c.minMinute === null && c.maxMinute === null && gaps.length === 0) {
    if (allowTrimmed !== "") return { kind: "unstructured", label: allowTrimmed };
    if (realExclusions.length > 0) return { kind: "windows", windows: [defaultVisitWindow()], hasGaps: false };
    return { kind: "none" };
  }

  if (gaps.length > 0) {
    const windows = splitByGaps({ start: c.minMinute, end: c.maxMinute }, gaps);
    return { kind: "windows", windows, hasGaps: true };
  }

  if (allowTrimmed.includes(",") || allowTrimmed.includes("·")) {
    const parsed = parseAllowLabelWindows(allowTrimmed);
    if (parsed !== null) return { kind: "windows", windows: parsed, hasGaps: false };
    if (c.minMinute === null && c.maxMinute === null) {
      return { kind: "unstructured", label: allowTrimmed };
    }
  }

  if (c.minMinute !== null || c.maxMinute !== null) {
    const single = toHalfOpen(c.minMinute, c.maxMinute);
    return { kind: "windows", windows: single ? [single] : [], hasGaps: false };
  }

  if (allowTrimmed !== "") {
    const parsed = parseAllowLabelWindows(allowTrimmed);
    if (parsed !== null) return { kind: "windows", windows: parsed, hasGaps: false };
    return { kind: "unstructured", label: allowTrimmed };
  }

  if (realExclusions.length > 0) {
    return { kind: "windows", windows: [defaultVisitWindow()], hasGaps: false };
  }

  return { kind: "none" };
}

/** dateLabel(예: "12/21 (월), 12/22 (화)")에서 특정 날짜 키(예: "12/21")의 요일 포함 표기를 숫자 경계로 정확히 찾는다 */
function labelForDateKey(dateKey: string, fullDateLabel: string): string {
  if (!fullDateLabel) return dateKey;
  const escaped = dateKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?<!\\d)${escaped}(?!\\d)(?:\\s*\\([^)]+\\))?`).exec(fullDateLabel);
  return match ? match[0] : dateKey;
}

function sameSlots(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((s, i) => s === b[i]);
}

function formatSlots(
  windows: readonly MinuteWindow[],
  baseWindows: readonly MinuteWindow[],
  c: SlackTimeConstraint,
  hasGaps: boolean,
): string[] {
  const allowTrimmed = c.allowLabel.trim();
  const rawFormatted = windows.map(formatAvailableWindow);
  const baseFormatted = baseWindows.map(formatAvailableWindow);
  const unchanged = sameSlots(rawFormatted, baseFormatted);
  if (
    unchanged &&
    !hasGaps &&
    windows.length === 1 &&
    allowTrimmed !== "" &&
    !isAllDayLabel(allowTrimmed) &&
    !allowTrimmed.includes(",") &&
    !allowTrimmed.includes("·")
  ) {
    return [allowTrimmed];
  }
  return rawFormatted;
}

/** 그 날짜에 걸리는 제외만 — 날짜 없는 제외는 모든 날짜에 걸린다. dateKey 가 null 이면 날짜 없는 제외만 고른다 */
function exclusionsOnDate(exclusions: readonly SlackTimeExclusion[], dateKey: string | null): SlackTimeExclusion[] {
  return exclusions.filter(
    (ex) => !ex.dates || ex.dates.length === 0 || (dateKey !== null && ex.dates.includes(dateKey)),
  );
}

/**
 * 그 날짜에 가능한 시간이 1분이라도 남았는지 — 화면이 「가능한 시간 없음」(slots: [])을 정하는 계산과 같다.
 * - dateKey 는 「M/D」, 날짜를 안 정한 요청의 공통 시간은 null 로 묻는다(날짜 없는 제외만 뺀다).
 * - 시간 조건이 없거나 비정형이라 계산할 수 없으면 막지 않는다(true).
 * - 분 단위로 본다. 선택형 시간표(visit-time-slots)는 정시 칸만 그려, 정시가 없는 구간만 남으면 칸은 모두 회색이어도 여기서는 true 다.
 */
export function hasAvailableTime(c: SlackTimeConstraint | null, dateKey: string | null): boolean {
  if (c === null) return true;
  const realExclusions = c.exclusions.filter((ex) => ex.gap !== true);
  const base = resolveBase(c, realExclusions);
  if (base.kind !== "windows") return true;
  return subtractExclusionSpans(base.windows, exclusionsOnDate(realExclusions, dateKey)).length > 0;
}

/**
 * 날짜·허용·제외 조건을 받아 실제 가능한 시간 줄 목록만 돌려준다.
 * - 정형 조건에서는 제외 칩을 따로 노출하지 않고 허용 시간에서 제외 구간을 뺀 결과만 돌려준다.
 * - 요청 날짜(c.dates)에 없는 다른 날의 제외는 자동으로 걸러 낸다.
 */
export function buildAvailableTimeRows(c: SlackTimeConstraint): AvailableTimeRow[] {
  const realExclusions = c.exclusions.filter((ex) => ex.gap !== true);
  const base = resolveBase(c, realExclusions);

  if (base.kind === "none") {
    return c.dateLabel.trim() !== "" ? [{ dateLabel: c.dateLabel.trim(), slots: null }] : [];
  }

  if (base.kind === "unstructured") {
    const applicable =
      c.dates.length > 0
        ? realExclusions.filter((ex) => !ex.dates || ex.dates.length === 0 || ex.dates.some((d) => c.dates.includes(d)))
        : realExclusions;
    const fallbackExclusions = applicable.map((ex) => ex.label).filter(Boolean);
    return [
      {
        dateLabel: c.dateLabel.trim(),
        slots: [base.label],
        ...(fallbackExclusions.length > 0 ? { fallbackExclusions } : {}),
      },
    ];
  }

  const { windows: baseWindows, hasGaps } = base;

  // 날짜가 지정된 요청 — 각 날짜마다 해당 날짜에 걸리는 제외만 뺀다
  if (c.dates.length > 0) {
    const perDate = c.dates.map((dateKey) => {
      const windows = subtractExclusionSpans(baseWindows, exclusionsOnDate(realExclusions, dateKey));
      const slots = formatSlots(windows, baseWindows, c, hasGaps);
      return { dateKey, slots };
    });

    const first = perDate[0];
    if (perDate.every((entry) => sameSlots(entry.slots, first.slots))) {
      return [{ dateLabel: c.dateLabel.trim(), slots: first.slots }];
    }

    // 날짜별로 남은 시간이 다른 경우: 가능한 시간이 남은 날짜만 같은 슬롯끼리 묶어 노출(모두 0이면 불가 표시)
    const openDates = perDate.filter((entry) => entry.slots.length > 0);
    if (openDates.length === 0) {
      return [{ dateLabel: c.dateLabel.trim(), slots: [] }];
    }

    const groups: Array<{ dateKeys: string[]; slots: string[] }> = [];
    for (const entry of openDates) {
      const found = groups.find((g) => sameSlots(g.slots, entry.slots));
      if (found) found.dateKeys.push(entry.dateKey);
      else groups.push({ dateKeys: [entry.dateKey], slots: entry.slots });
    }
    return groups.map((g) => ({
      dateLabel: g.dateKeys.map((k) => labelForDateKey(k, c.dateLabel)).join(", "),
      slots: g.slots,
    }));
  }

  // 날짜 제한 없는 요청
  const undated = exclusionsOnDate(realExclusions, null);
  const dated = realExclusions.filter((ex) => ex.dates && ex.dates.length > 0);
  const mainWindows = subtractExclusionSpans(baseWindows, undated);
  const mainSlots = formatSlots(mainWindows, baseWindows, c, hasGaps);

  const datedKeys = [...new Set(dated.flatMap((ex) => ex.dates ?? []))];
  const datedGroups: Array<{ dateKeys: string[]; slots: string[] }> = [];
  for (const dateKey of datedKeys) {
    const windows = subtractExclusionSpans(baseWindows, exclusionsOnDate(realExclusions, dateKey));
    const slots = formatSlots(windows, baseWindows, c, hasGaps);
    if (sameSlots(slots, mainSlots)) continue;
    const found = datedGroups.find((g) => sameSlots(g.slots, slots));
    if (found) found.dateKeys.push(dateKey);
    else datedGroups.push({ dateKeys: [dateKey], slots });
  }

  if (datedGroups.length === 0) {
    return [{ dateLabel: c.dateLabel.trim(), slots: mainSlots }];
  }

  return [
    { dateLabel: c.dateLabel.trim() || "기본", slots: mainSlots },
    ...datedGroups.map((g) => ({
      dateLabel: g.dateKeys.map((k) => labelForDateKey(k, c.dateLabel)).join(", "),
      slots: g.slots,
    })),
  ];
}
