// NO.775 재작업 — 업무폰이 거는 업체의 목록 화면 상세창을 저절로 여는 규칙(순수 함수, 시험: autocall-follow.test.ts).
// 받은 통화는 실행을 「받음」으로 멈추므로 상세창이 다른 업체로 바뀌는 때는 안 받은 통화 뒤 다음 번호뿐이다.
import type { AutocallScreenState } from "./autocall-view";

/** 따라간 기억 — 어느 시도까지 따라갔는지, 그때 오토콜이 연 상세창이 어느 업체였는지 */
export type FollowMemo = { attemptId: string | null; openedEntryId: string | null };
export const FOLLOW_START: FollowMemo = { attemptId: null, openedEntryId: null };
/**
 * 따라간 기억을 화면 부품 밖에 둔다 — 1차 DB 안에서 발송 현황·집계 보기로 갔다 오면 오토콜 부품이 새로 그려지는데,
 * 부품 안에 두면 기억이 처음으로 돌아가 직원이 닫은 상세창을 같은 시도에 다시 연다. 새로 고치면 처음부터다.
 */
export const followMemoStore: { current: FollowMemo } = { current: FOLLOW_START };

export interface CallTarget {
  attemptId: string;
  entryId: string;
}

/** 따라갈 시도 — 지금 거는 것이 먼저, 없으면 결과를 기다리는 것. 업체 줄 id 가 비면 따라가지 않는다. */
export function callTarget(s: AutocallScreenState | null): CallTarget | null {
  if (s === null) return null;
  const attempt = s.current ?? s.pendingResult;
  if (attempt === null || attempt.entryId === "") return null;
  return { attemptId: attempt.id, entryId: attempt.entryId };
}

export interface FollowStep {
  memo: FollowMemo;
  /** 지금 열어야 할 업체 줄 id — 열 것이 없으면 null */
  open: string | null;
}

/**
 * 상태·열린 상세창·화면 목록이 바뀔 때마다 한 걸음. 새 시도마다 한 번만 열고(직원이 닫아도 같은 시도엔 다시 열지 않는다),
 * 직원이 직접 연 다른 업체는 바꾸지 않으며, 오토콜이 연 상세창만 다음 번호로 바꾼다.
 * editing — 직원이 열린 상세창의 입력칸에 있다. 바꾸면 치던 글이 사라지므로 입력이 끝날 때까지 기다린다.
 */
export function followCall(
  memo: FollowMemo,
  target: CallTarget | null,
  openEntryId: string | null,
  hasRow: (entryId: string) => boolean,
  editing = false,
): FollowStep {
  if (target === null) return { memo, open: null };
  if (target.attemptId === memo.attemptId) return { memo, open: null };
  const { attemptId, entryId } = target;
  // 이미 그 업체가 열려 있다 — 다음 번호 때 바꿀 수 있게 오토콜이 연 것으로 친다
  if (openEntryId === entryId) return { memo: { attemptId, openedEntryId: entryId }, open: null };
  // 직원이 직접 연 다른 업체 — 바꾸지 않고, 이 시도는 따라간 것으로 쳐서 닫아도 다시 열지 않는다
  if (openEntryId !== null && openEntryId !== memo.openedEntryId) return { memo: { attemptId, openedEntryId: null }, open: null };
  // 오토콜이 연 상세창에서 직원이 입력하는 중 — 기억을 그대로 두고, 입력이 끝나면 그때 바꾼다
  if (editing && openEntryId !== null) return { memo, open: null };
  // 화면 목록에 줄이 아직 없으면 기억을 그대로 두고, 줄이 들어오면 그때 연다
  if (!hasRow(entryId)) return { memo, open: null };
  return { memo: { attemptId, openedEntryId: entryId }, open: entryId };
}

const NOT_TYPING_INPUTS = new Set(["button", "submit", "reset", "checkbox", "radio", "file", "image", "range", "color", "hidden"]);

/** 글을 치는 칸인지 — 입력칸(단추·체크칸 등 제외)·여러 줄 칸·고르기·편집 가능한 칸. 읽기 전용·꺼진 칸은 아니다. */
export function isTextEntry(el: Element): boolean {
  if (el instanceof HTMLInputElement) return !NOT_TYPING_INPUTS.has(el.type) && !el.readOnly && !el.disabled;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLSelectElement) return !el.disabled;
  if (!(el instanceof HTMLElement)) return false;
  // isContentEditable 을 모르는 환경(시험의 jsdom)도 있어 속성도 본다
  const editable = el.getAttribute("contenteditable");
  return el.isContentEditable === true || editable === "" || editable === "true" || editable === "plaintext-only";
}
