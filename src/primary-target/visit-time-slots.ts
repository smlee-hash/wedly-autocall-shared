// NO.1059 통화 창 「방문 가능 시간」 선택형 시간표 — 날짜별 정시 칸·상태·문구를 정하는 순수 함수(React·DOM 없음).
// 가능 여부는 available-times 의 허용 구간에서 제외 구간을 뺀 결과 하나로만 정한다(다른 화면도 이 모듈을 그대로 쓴다).
import {
  DEFAULT_VISIT_END_MINUTE,
  DEFAULT_VISIT_START_MINUTE,
  resolveBase,
  subtractExclusionSpans,
  type MinuteWindow,
} from "./available-times";
import { parseDateKey } from "./call-visit-times";
import type { SlackScheduleNoticeItem, SlackTimeConstraint, SlackTimeExclusion } from "./types";

export const VISIT_TIME_SLOT_TEXT = {
  legendAvailable: "가능",
  legendSelected: "선택",
  legendLimited: "예약 어려움",
  guide: "회색 시간도 안내를 확인한 후 접수할 수 있습니다.",
  editable: "직접 수정 가능",
  hintNone: "표에서 시간을 선택하면 자동으로 입력됩니다.",
  hintAvailable: "시간표에서 선택하거나 직접 수정할 수 있습니다.",
  warnLimited: "선택한 시간은 예약이 어려운 시간대입니다.",
  warnOutside: "시간표에 없는 일시라 예약 가능 여부를 확인할 수 없습니다.",
  summaryLabel: "선택한 방문 일시",
  summaryEmpty: "시간을 선택해 주세요",
  confirmTitle: "이 시간으로 접수할까요?",
  confirmTail: "그래도 접수할 수 있습니다.",
  confirmBack: "다시 선택",
  confirmAccept: "계속 진행",
} as const;

/** 시간표의 정시 한 칸 — id 는 datetime-local 값과 같은 글자(「2026-12-23T13:00」)다. */
export interface VisitSlot {
  id: string;
  /** 「13:00」 */
  time: string;
  available: boolean;
  /** 「12월 23일 (수) 13:00 가능」 · 「12월 23일 (수) 09:00 예약 어려움」 */
  ariaLabel: string;
}

export interface VisitSlotDay {
  /** 「2026-12-23」 */
  dateKey: string;
  /** 「12월 23일 (수)」 */
  dateLabel: string;
  availableCount: number;
  slots: VisitSlot[];
}

export interface VisitSlotBoard {
  /** 날짜 오름차순 — 비어 있으면 시간표를 그리지 않는다 */
  days: VisitSlotDay[];
  /** 시간표로 옮길 수 없어 기존 칩으로 보일 요청(받은 순서) */
  fallbackItems: SlackScheduleNoticeItem[];
}

/** none: 고른 일시 없음(또는 시간표 없음) · available: 가능 칸 · limited: 예약 어려움 칸 · outside: 시간표에 없는 일시 */
export type VisitTimeStatus = "none" | "available" | "limited" | "outside";

/** 확인 팝업이 필요한 상태 */
export type VisitTimeWarningStatus = Extract<VisitTimeStatus, "limited" | "outside">;

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;
const DAY_MINUTES = 24 * 60;

/** 표에 올릴 수 있는 요청 하나 */
interface SlotRequest {
  windows: MinuteWindow[];
  /** gap 을 뺀 제외 — gap 은 windows 에 이미 반영돼 있다 */
  exclusions: SlackTimeExclusion[];
  /** 읽은 날(UTC 자정 ms), 중복 없음 */
  days: number[];
  /** 날짜를 안 정한 요청 — 다른 요청이 만든 모든 날짜에 걸린다 */
  dateless: boolean;
}

/** 비정형이라 구간을 알 수 없으면 null */
function allowedWindows(constraint: SlackTimeConstraint, exclusions: readonly SlackTimeExclusion[]): MinuteWindow[] | null {
  const base = resolveBase(constraint, exclusions);
  if (base.kind === "unstructured") return null;
  if (base.kind === "none") return [{ start: DEFAULT_VISIT_START_MINUTE, end: DEFAULT_VISIT_END_MINUTE }];
  return base.windows;
}

/** request 는 표에 올릴 몫, fallback 은 기존 칩으로도 보일지 */
function readConstraint(
  constraint: SlackTimeConstraint | null,
  nowMs: number,
): { request: SlotRequest | null; fallback: boolean } {
  const unusable = { request: null, fallback: true };
  if (constraint === null || !constraint.structured) return unusable;
  const exclusions = constraint.exclusions.filter((ex) => ex.gap !== true);
  const windows = allowedWindows(constraint, exclusions);
  if (windows === null) return unusable;
  const parsed = constraint.dates.map((raw) => parseDateKey(raw, nowMs));
  const days = [...new Set(parsed.filter((day): day is number => day !== null))];
  const dateless = constraint.dates.length === 0;
  return { request: { windows, exclusions, days, dateless }, fallback: dateless || parsed.includes(null) };
}

function freeWindows(request: SlotRequest, day: number, nowMs: number): MinuteWindow[] {
  const applicable = request.exclusions.filter(
    (ex) => !ex.dates || ex.dates.length === 0 || ex.dates.some((raw) => parseDateKey(raw, nowMs) === day),
  );
  return subtractExclusionSpans(request.windows, applicable);
}

/** 기본 09~16시 칸을 허용 구간만큼 늘린다 — 「13:00 이후」처럼 끝이 열린 조건은 기본 시간과 겹치면 밤·새벽을 펼치지 않는다 */
function slotHours(windows: readonly MinuteWindow[]): number[] {
  let first = DEFAULT_VISIT_START_MINUTE / 60;
  let last = DEFAULT_VISIT_END_MINUTE / 60 - 1;
  for (const { start, end } of windows) {
    if (start > 0) first = Math.min(first, Math.ceil(start / 60));
    else if (end <= DEFAULT_VISIT_START_MINUTE) first = 0;
    if (end < DAY_MINUTES) last = Math.max(last, Math.ceil(end / 60) - 1);
    else if (start >= DEFAULT_VISIT_END_MINUTE) last = 23;
  }
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** 기기 시간대에 흔들리지 않게 UTC 자정 ms 를 UTC 로만 읽는다 */
function dateLabelOf(day: number): string {
  const date = new Date(day);
  return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 (${WEEKDAYS[date.getUTCDay()]})`;
}

function buildDay(day: number, requests: readonly SlotRequest[], nowMs: number): VisitSlotDay {
  const dateKey = new Date(day).toISOString().slice(0, 10);
  const dateLabel = dateLabelOf(day);
  const free = requests.flatMap((request) => freeWindows(request, day, nowMs));
  const slots = slotHours(requests.flatMap((request) => request.windows)).map((hour): VisitSlot => {
    const time = `${String(hour).padStart(2, "0")}:00`;
    const available = free.some((w) => w.start <= hour * 60 && hour * 60 < w.end);
    const legend = available ? VISIT_TIME_SLOT_TEXT.legendAvailable : VISIT_TIME_SLOT_TEXT.legendLimited;
    return { id: `${dateKey}T${time}`, time, available, ariaLabel: `${dateLabel} ${time} ${legend}` };
  });
  return { dateKey, dateLabel, availableCount: slots.filter((slot) => slot.available).length, slots };
}

export function buildVisitSlotBoard(items: readonly SlackScheduleNoticeItem[], nowMs: number = Date.now()): VisitSlotBoard {
  const requests: SlotRequest[] = [];
  const fallbackItems: SlackScheduleNoticeItem[] = [];
  for (const item of items) {
    const { request, fallback } = readConstraint(item.constraint, nowMs);
    if (request) requests.push(request);
    if (fallback) fallbackItems.push(item);
  }
  const dayList = [...new Set(requests.flatMap((request) => request.days))].sort((a, b) => a - b);
  const days = dayList.map((day) => {
    const onDay = requests.filter((request) => request.dateless || request.days.includes(day));
    return buildDay(day, onDay, nowMs);
  });
  return { days, fallbackItems };
}

/** 고른 일시가 시간표에서 어떤 상태인지 */
export function visitTimeStatus(days: readonly VisitSlotDay[], visitAt: string): VisitTimeStatus {
  const at = visitAt.trim();
  if (at === "" || days.length === 0) return "none";
  const found = days.flatMap((day) => day.slots).find((slot) => slot.id === at);
  if (!found) return "outside";
  return found.available ? "available" : "limited";
}

function formatClock(hour: number, minute: number): string {
  const half = hour < 12 ? "오전" : "오후";
  const minuteText = minute === 0 ? "" : ` ${minute}분`;
  return `${half} ${hour % 12 || 12}시${minuteText}`;
}

/** 「12월 23일 (수) 오후 1시」 — 분이 있으면 「오후 1시 30분」, withYear 면 앞에 「2026년 」. 못 읽는 글자면 빈 글자 */
export function formatVisitAt(visitAt: string, options: { withYear?: boolean } = {}): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(visitAt);
  if (!match) return "";
  // 연도가 적힌 날짜라 기준 시각(둘째 인자)은 쓰이지 않는다
  const day = parseDateKey(match[1], 0);
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  if (day === null || hour > 23 || minute > 59) return "";
  const year = options.withYear ? `${new Date(day).getUTCFullYear()}년 ` : "";
  return `${year}${dateLabelOf(day)} ${formatClock(hour, minute)}`;
}

const STATUS_HINTS: Record<VisitTimeStatus, string> = {
  none: VISIT_TIME_SLOT_TEXT.hintNone,
  available: VISIT_TIME_SLOT_TEXT.hintAvailable,
  limited: VISIT_TIME_SLOT_TEXT.warnLimited,
  outside: VISIT_TIME_SLOT_TEXT.warnOutside,
};

/** 방문일시 칸 아래 안내 문구 */
export function visitTimeHint(status: VisitTimeStatus): string {
  return STATUS_HINTS[status];
}

/** 확인 팝업이 필요한 상태인지 */
export function isVisitTimeWarning(status: VisitTimeStatus): status is VisitTimeWarningStatus {
  return status === "limited" || status === "outside";
}

/** 「계속 진행」으로 확인한 일시의 열쇠 — 상태까지 넣어, 시간표가 바뀌어 사유가 달라지면 다시 묻는다 */
export function visitConfirmKey(status: VisitTimeWarningStatus, visitAt: string): string {
  return `${status}|${visitAt.trim()}`;
}

/** 저장 전에 확인 팝업을 띄울 상태 — 띄울 필요가 없으면 null */
export function visitConfirmNeeded(
  days: readonly VisitSlotDay[],
  visitAt: string,
  confirmed: string,
): VisitTimeWarningStatus | null {
  const status = visitTimeStatus(days, visitAt);
  if (!isVisitTimeWarning(status)) return null;
  return confirmed === visitConfirmKey(status, visitAt) ? null : status;
}
