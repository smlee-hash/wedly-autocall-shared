// NO.998 통화 창 「고객 지역」·「방문 가능 시간」 — 날짜순·문구·상태를 정하는 순수 함수(React·DOM 없음).
// 지역 판정과 맞는 요청 id 는 ERP 검사 통로가 주고, 여기서는 받은 답과 안내 목록으로 화면이 그릴 모양만 만든다.
import type { CustomerVisitTimesAnswer, SlackScheduleNotice, SlackScheduleNoticeItem } from "./types";

export const CALL_VISIT_TIMES_TEXT = {
  title: "방문 가능 시간",
  regionLabel: "고객 지역",
  noRequest: "이 지역은 정해진 방문 시간 요청이 없습니다",
  addressCheck: "주소 확인 필요",
  loading: "불러오는 중…",
  failed: "방문 가능 시간을 불러오지 못했습니다",
  regionFailed: "불러오지 못했습니다",
  stale: "최신 요청을 불러오지 못했습니다 — 이전 내용입니다",
} as const;

/** 통화 창 훅의 답 — stale: 판이 바뀐 뒤 다시 묻기가 실패해 이전 답을 그대로 두고 있다. */
export type CallVisitTimesAnswer = CustomerVisitTimesAnswer & { stale?: true };

/**
 * 통화 창이 그릴 상태 — region: 글자(판정됨) · null(주소로 판정 불가) · undefined(옛 ERP 라 칸 없음).
 * stale: 이전 판의 답을 지금 안내 목록에 맞춰 보이고 있다(새로 생긴 요청이 빠졌을 수 있다).
 */
export type CallVisitTimesView =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; region: string | null | undefined; items: SlackScheduleNoticeItem[]; stale?: true };

const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 실제 있는 날이면 그 날의 UTC 자정(날짜 수), 없는 날(2/30 등)이면 null */
function dayNumber(year: number, month: number, day: number): number | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ms = Date.UTC(year, month - 1, day);
  const d = new Date(ms);
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? ms : null;
}

/**
 * 날짜 글자 하나를 날짜 수로 — 「YYYY-MM-DD」는 그대로, 연도 없는 「M/D」는 서울 오늘 기준 앞뒤 한 해 가운데
 * 그 날이 실제로 있는 해들 중 오늘과 가장 가까운 해로 읽는다(ERP slack-schedule-date-keys 의 pickDateYear 와 같은 규칙).
 */
export function parseDateKey(raw: string, nowMs: number): number | null {
  const text = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) return dayNumber(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const md = /^(\d{1,2})\/(\d{1,2})$/.exec(text);
  if (!md) return null;
  const month = Number(md[1]);
  const day = Number(md[2]);
  const seoul = new Date(nowMs + SEOUL_OFFSET_MS);
  const refYear = seoul.getUTCFullYear();
  const today = Date.UTC(refYear, seoul.getUTCMonth(), seoul.getUTCDate());
  let best: number | null = null;
  for (const year of [refYear - 1, refYear, refYear + 1]) {
    const candidate = dayNumber(year, month, day);
    if (candidate === null) continue;
    // 같은 거리면 앞으로 올 해를 쓴다
    if (best === null || Math.abs(candidate - today) <= Math.abs(best - today)) best = candidate;
  }
  return best;
}

/** 요청의 가장 이른 날짜(날짜 수) — 날짜가 없거나 못 읽으면 null */
export function visitTimeSortDay(item: SlackScheduleNoticeItem, nowMs: number): number | null {
  const dates = item.constraint?.dates ?? [];
  let earliest: number | null = null;
  for (const raw of dates) {
    const day = parseDateKey(raw, nowMs);
    if (day !== null && (earliest === null || day < earliest)) earliest = day;
  }
  return earliest;
}

/** 날짜 오름차순, 날짜 없는 요청은 뒤, 같으면 받은 순서 — 새 배열을 돌려주고 받은 배열은 바꾸지 않는다. */
export function orderVisitTimeItems(items: readonly SlackScheduleNoticeItem[], nowMs: number): SlackScheduleNoticeItem[] {
  return items
    .map((item, index) => ({ item, index, day: visitTimeSortDay(item, nowMs) }))
    .sort((a, b) => {
      if (a.day === null && b.day === null) return a.index - b.index;
      if (a.day === null) return 1;
      if (b.day === null) return -1;
      return a.day - b.day || a.index - b.index;
    })
    .map((entry) => entry.item);
}

/**
 * 통화 창이 그릴 상태 — 업체 정보를 못 불러와 주소를 모르면(detailFailed) 답과 상관없이 「주소 확인 필요」,
 * 답이 아직 없으면 loading, 실패했으면 failed. 답이 있으면 맞는 요청 id 를 지금 안내 목록에서 찾아 날짜순으로 놓는다.
 */
export function buildCallVisitTimesView(input: {
  answer: CallVisitTimesAnswer | null | undefined;
  schedule: SlackScheduleNotice | null;
  detailFailed?: boolean;
  nowMs?: number;
}): CallVisitTimesView {
  if (input.detailFailed) return { status: "ready", region: null, items: [] };
  const { answer } = input;
  if (answer === undefined) return { status: "loading" };
  if (answer === null) return { status: "failed" };
  const byId = new Map<string, SlackScheduleNoticeItem>();
  for (const item of input.schedule?.items ?? []) byId.set(item.id, item);
  const found: SlackScheduleNoticeItem[] = [];
  const seen = new Set<string>();
  for (const id of answer.matchedItemIds) {
    const item = byId.get(id);
    // 안내 목록에 없는 id 는 건너뛴다
    if (item === undefined || seen.has(id)) continue;
    seen.add(id);
    found.push(item);
  }
  return {
    status: "ready",
    region: answer.region,
    items: orderVisitTimeItems(found, input.nowMs ?? Date.now()),
    ...(answer.stale ? { stale: true as const } : {}),
  };
}

/** 업체 표의 「고객 지역」 칸 — 그리지 않을 때(옛 ERP) null. tone 은 글자 색 갈래. */
export function callRegionField(
  view: CallVisitTimesView,
): { value: string; tone: "value" | "warn" | "loading" | "empty" } | null {
  if (view.status === "loading") return { value: CALL_VISIT_TIMES_TEXT.loading, tone: "loading" };
  if (view.status === "failed") return { value: CALL_VISIT_TIMES_TEXT.regionFailed, tone: "empty" };
  if (view.region === undefined) return null;
  if (view.region === null) return { value: CALL_VISIT_TIMES_TEXT.addressCheck, tone: "warn" };
  return { value: view.region, tone: "value" };
}

/** 「방문 가능 시간」 구역의 한 줄 안내 — 요청 카드를 그릴 때는 null. */
export function callVisitTimesNotice(view: CallVisitTimesView): string | null {
  if (view.status === "loading") return CALL_VISIT_TIMES_TEXT.loading;
  if (view.status === "failed") return CALL_VISIT_TIMES_TEXT.failed;
  if (view.items.length > 0) return null;
  return view.region === null ? CALL_VISIT_TIMES_TEXT.addressCheck : CALL_VISIT_TIMES_TEXT.noRequest;
}

/** 「방문 가능 시간」 구역 맨 아래 한 줄 — 이전 내용을 보이고 있을 때만 문구, 아니면 null. */
export function callVisitTimesStaleNote(view: CallVisitTimesView): string | null {
  return view.status === "ready" && view.stale ? CALL_VISIT_TIMES_TEXT.stale : null;
}

/**
 * 받은 답을 지금 주소에 쓸 수 있는지 — 답이 없거나 다른 주소의 답이면 undefined(불러오는 중), 같으면 그 답(실패 null 포함).
 * 다시 묻지 못해 그대로 둔 답(stale)이면 stale 표시를 붙여 돌려준다.
 */
export function pickVisitTimesAnswer(
  state: { address: string; answer: CustomerVisitTimesAnswer | null; stale?: true } | null,
  address: string,
): CallVisitTimesAnswer | null | undefined {
  if (state === null || state.address.trim() !== address.trim()) return undefined;
  if (state.stale && state.answer !== null) return { ...state.answer, stale: true };
  return state.answer;
}
