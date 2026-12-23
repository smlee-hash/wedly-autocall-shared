// NO.1059 통화 창 「방문 가능 시간」 선택형 시간표 — 날짜별 정시 칸·상태·문구를 정하는 순수 함수(React·DOM 없음).
// 가능 여부는 available-times 의 허용 구간에서 제외 구간을 뺀 결과 하나로만 정한다(다른 화면도 이 모듈을 그대로 쓴다).
import type { SlackScheduleNoticeItem } from "./types";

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

function notReady(...args: unknown[]): never {
  throw new Error(`아직 만들지 않았습니다(${args.length})`);
}

export function buildVisitSlotBoard(items: readonly SlackScheduleNoticeItem[], nowMs: number = Date.now()): VisitSlotBoard {
  return notReady(items, nowMs);
}

/** 고른 일시가 시간표에서 어떤 상태인지 */
export function visitTimeStatus(days: readonly VisitSlotDay[], visitAt: string): VisitTimeStatus {
  return notReady(days, visitAt);
}

/** 「12월 23일 (수) 오후 1시」 — 분이 있으면 「오후 1시 30분」, withYear 면 앞에 「2026년 」. 못 읽는 글자면 빈 글자 */
export function formatVisitAt(visitAt: string, options: { withYear?: boolean } = {}): string {
  return notReady(visitAt, options);
}

/** 방문일시 칸 아래 안내 문구 */
export function visitTimeHint(status: VisitTimeStatus): string {
  return notReady(status);
}

/** 확인 팝업이 필요한 상태인지 */
export function isVisitTimeWarning(status: VisitTimeStatus): status is VisitTimeWarningStatus {
  return notReady(status);
}

/** 「계속 진행」으로 확인한 일시의 열쇠 — 상태까지 넣어, 시간표가 바뀌어 사유가 달라지면 다시 묻는다 */
export function visitConfirmKey(status: VisitTimeWarningStatus, visitAt: string): string {
  return notReady(status, visitAt);
}

/** 저장 전에 확인 팝업을 띄울 상태 — 띄울 필요가 없으면 null */
export function visitConfirmNeeded(
  days: readonly VisitSlotDay[],
  visitAt: string,
  confirmed: string,
): VisitTimeWarningStatus | null {
  return notReady(days, visitAt, confirmed);
}
