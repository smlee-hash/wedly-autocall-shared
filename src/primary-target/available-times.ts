// 섭외 지역·시간 조건(SlackTimeConstraint)에서 제외 시간을 뺀 「실제 가능한 시간」만 계산하는 순수 함수.
// - 안내 창(SlackTimeNoticeModal)과 통화 창(PrimaryResultModal)의 NoticeTimeChips 가 함께 쓴다.
// - 분 단위 경계 규칙은 ERP slack-schedule-call-hours.ts 와 맞춘다(endMinute 포함, 14:01 → 14:00 보정, :59 끝 분은 다음 정시).
import type { SlackTimeConstraint, SlackTimeExclusion } from "./types";

const DAY_MINUTES = 24 * 60;

export interface MinuteWindow {
  /** 서울 0시부터 센 분 (포함, 0..1439) */
  start: number;
  /** 서울 0시부터 센 분 (미포함, 1..1440) */
  end: number;
}

export interface AvailableTimeRow {
  /** 날짜 칩 문구 (예: "12/21 (월)", 날짜 제한 없으면 "") */
  dateLabel: string;
  /** 실제 가능한 시간 문구 목록 — 빈 배열이면 모든 허용 시간이 제외됨("가능한 시간 없음") */
  slots: string[];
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

/** 허용 구간 [start, end] (분, null 은 열림) → 반열림 [start, end) */
function toHalfOpen(start: number | null, end: number | null): MinuteWindow {
  const from = start === null ? 0 : Math.max(0, Math.min(DAY_MINUTES - 1, start));
  const rawTo = end === null ? DAY_MINUTES : end % 60 === 59 ? end + 1 : end;
  const to = Math.max(from + 1, Math.min(DAY_MINUTES, rawTo));
  return { start: from, end: to };
}

/** allowLabel 에 쉼표로 여러 허용 구간(예: "11:00 ~ 11:59, 15:00 ~ 17:00")이 적힌 경우 반열림 구간 목록으로 복원한다 */
function parseAllowLabelWindows(allowLabel: string): MinuteWindow[] | null {
  const trimmed = allowLabel.trim();
  if (!trimmed) return null;
  if (trimmed === "전 시간 가능" || trimmed === "종일") return [{ start: 0, end: DAY_MINUTES }];
  const parts = trimmed.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const parsed: MinuteWindow[] = [];
  for (const part of parts) {
    const range = /^(\d{1,2}):(\d{2})\s*[~-]\s*(\d{1,2}):(\d{2})$/.exec(part);
    if (range) {
      const s = parseHm(range[1], range[2]);
      const e = parseHm(range[3], range[4]);
      if (s === null || e === null || s > e) return null;
      parsed.push(toHalfOpen(s, e));
      continue;
    }
    const after = /^(\d{1,2}):(\d{2})\s*이후$/.exec(part);
    if (after) {
      const s = parseHm(after[1], after[2]);
      if (s === null) return null;
      parsed.push(toHalfOpen(s, null));
      continue;
    }
    const before = /^(\d{1,2}):(\d{2})\s*이전$/.exec(part);
    if (before) {
      const e = parseHm(before[1], before[2]);
      if (e === null) return null;
      parsed.push(toHalfOpen(null, e));
      continue;
    }
    return null;
  }
  return parsed;
}

/** [start, end) 목록에서 끝 분 포함 제외 목록을 뺀다 */
export function subtractExclusionSpans(
  baseWindows: readonly MinuteWindow[],
  exclusions: readonly Pick<SlackTimeExclusion, "startMinute" | "endMinute">[],
): MinuteWindow[] {
  if (baseWindows.length === 0) return [];
  const result: MinuteWindow[] = [];
  for (let minute = 0; minute < DAY_MINUTES; minute += 1) {
    const allowed = baseWindows.some((w) => w.start <= minute && minute < w.end);
    if (!allowed) continue;
    const excluded = exclusions.some((ex) => ex.startMinute <= minute && minute <= ex.endMinute);
    if (excluded) continue;
    const prev = result[result.length - 1];
    if (prev && prev.end === minute) prev.end = minute + 1;
    else result.push({ start: minute, end: minute + 1 });
  }
  return result;
}

/** 반열림 분 구간 하나를 화면 표시 문구로 바꾼다 */
export function formatAvailableWindow(w: MinuteWindow): string {
  // 14:00 끝 분까지 뺀 자리(14:01)는 글에서만 14:00 으로 정돈한다(ERP slack-schedule-call-hours 와 동일)
  const from = w.start % 5 === 1 ? w.start - 1 : w.start;
  if (from === 0 && w.end === DAY_MINUTES) return "전 시간 가능";
  if (from === 0) return `${formatHm(w.end)} 이전`;
  if (w.end === DAY_MINUTES) return `${formatHm(from)} 이후`;
  return `${formatHm(from)} ~ ${formatHm(w.end)}`;
}

/** 조건의 기본 허용 구간 목록 — gap 제외를 반영하고, 외부 전달에서 gap 이 빠진 다중 구간 allowLabel 도 복원한다 */
function resolveBaseWindows(c: SlackTimeConstraint): MinuteWindow[] | null {
  const gaps = c.exclusions.filter((ex) => ex.gap === true);
  if (gaps.length > 0) {
    const outer = toHalfOpen(c.minMinute, c.maxMinute);
    return subtractExclusionSpans([outer], gaps);
  }
  if (c.allowLabel.includes(",")) {
    const parsed = parseAllowLabelWindows(c.allowLabel);
    if (parsed !== null) return parsed;
  }
  if (c.minMinute !== null || c.maxMinute !== null) {
    return [toHalfOpen(c.minMinute, c.maxMinute)];
  }
  if (c.allowLabel.trim() !== "") {
    return parseAllowLabelWindows(c.allowLabel) ?? [{ start: 0, end: DAY_MINUTES }];
  }
  return null;
}

/** dateLabel(예: "12/21 (월), 12/22 (화)")에서 특정 날짜 키(예: "12/21")의 요일 포함 표기를 찾는다 */
function labelForDateKey(dateKey: string, fullDateLabel: string): string {
  if (!fullDateLabel) return dateKey;
  const escaped = dateKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`${escaped}(?:\\s*\\([^)]+\\))?`).exec(fullDateLabel);
  return match ? match[0] : dateKey;
}

function sameWindows(a: readonly MinuteWindow[], b: readonly MinuteWindow[]): boolean {
  return a.length === b.length && a.every((w, i) => w.start === b[i].start && w.end === b[i].end);
}

/**
 * 날짜·허용·제외 조건을 받아 실제 가능한 시간 줄 목록만 돌려준다.
 * - 제외 칩은 따로 노출하지 않고 허용 시간에서 제외 구간을 뺀 결과만 돌려준다.
 * - 요청 날짜(c.dates)에 없는 다른 날의 제외는 자동으로 걸러 낸다.
 */
export function buildAvailableTimeRows(c: SlackTimeConstraint): AvailableTimeRow[] {
  const realExclusions = c.exclusions.filter((ex) => ex.gap !== true);
  const baseWindows = resolveBaseWindows(c);

  // 날짜·시간 조건이 모두 비어 있는 빈 객체는 아무 칩도 그리지 않는다
  if (baseWindows === null) {
    if (c.dateLabel !== "") return [{ dateLabel: c.dateLabel, slots: [] }];
    return [];
  }

  // 날짜가 지정된 요청 — 각 날짜마다 해당 날짜에 걸리는 제외만 뺀다
  if (c.dates.length > 0) {
    const perDate = c.dates.map((dateKey) => {
      const applicable = realExclusions.filter(
        (ex) => !ex.dates || ex.dates.length === 0 || ex.dates.includes(dateKey),
      );
      const windows = subtractExclusionSpans(baseWindows, applicable);
      return { dateKey, windows, reduced: !sameWindows(windows, baseWindows) };
    });

    const first = perDate[0];
    const allSame = perDate.every((entry) => sameWindows(entry.windows, first.windows));
    if (allSame) {
      if (!first.reduced && first.windows.length > 0 && c.allowLabel.trim() !== "") {
        const slots = c.allowLabel.includes(",")
          ? first.windows.map(formatAvailableWindow)
          : [c.allowLabel.trim()];
        return [{ dateLabel: c.dateLabel, slots }];
      }
      return [{ dateLabel: c.dateLabel, slots: first.windows.map(formatAvailableWindow) }];
    }

    // 날짜별로 남은 시간이 다른 경우: 가능한 시간이 남은 날짜만 묶어 노출(모두 0이면 불가 표시)
    const openDates = perDate.filter((entry) => entry.windows.length > 0);
    if (openDates.length === 0) {
      return [{ dateLabel: c.dateLabel, slots: [] }];
    }

    const groups: Array<{ dateKeys: string[]; windows: MinuteWindow[] }> = [];
    for (const entry of openDates) {
      const found = groups.find((g) => sameWindows(g.windows, entry.windows));
      if (found) found.dateKeys.push(entry.dateKey);
      else groups.push({ dateKeys: [entry.dateKey], windows: entry.windows });
    }
    return groups.map((g) => ({
      dateLabel: g.dateKeys.map((k) => labelForDateKey(k, c.dateLabel)).join(", "),
      slots: g.windows.map(formatAvailableWindow),
    }));
  }

  // 날짜 제한 없는 요청
  const undated = realExclusions.filter((ex) => !ex.dates || ex.dates.length === 0);
  const dated = realExclusions.filter((ex) => ex.dates && ex.dates.length > 0);
  const mainWindows = subtractExclusionSpans(baseWindows, undated);
  const mainReduced = !sameWindows(mainWindows, baseWindows);
  const mainSlots =
    !mainReduced && mainWindows.length > 0 && c.allowLabel.trim() !== "" && !c.allowLabel.includes(",")
      ? [c.allowLabel.trim()]
      : mainWindows.map(formatAvailableWindow);

  if (dated.length === 0) {
    return [{ dateLabel: c.dateLabel, slots: mainSlots }];
  }

  const rows: AvailableTimeRow[] = [{ dateLabel: c.dateLabel || "기본", slots: mainSlots }];
  const datedKeys = [...new Set(dated.flatMap((ex) => ex.dates ?? []))];
  for (const dateKey of datedKeys) {
    const applicable = [...undated, ...dated.filter((ex) => ex.dates?.includes(dateKey))];
    const windows = subtractExclusionSpans(baseWindows, applicable);
    if (!sameWindows(windows, mainWindows)) {
      rows.push({
        dateLabel: labelForDateKey(dateKey, c.dateLabel),
        slots: windows.map(formatAvailableWindow),
      });
    }
  }
  return rows;
}
