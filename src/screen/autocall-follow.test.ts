// @vitest-environment jsdom
// NO.775 재작업 — 업무폰이 거는 업체의 1차 DB 상세창을 저절로 여는 규칙(순수 함수).
// 받은 통화는 실행을 「받음」으로 멈추므로 상세창이 다른 업체로 바뀌는 때는 안 받은 통화 뒤 다음 번호뿐이다.
import { describe, expect, it } from "vitest";
import type { AutocallScreenState } from "./autocall-view";
import { FOLLOW_START, callTarget, followCall, isTextEntry, type FollowMemo } from "./autocall-follow";

const current = { id: "a2", entryId: "e2", companyName: "QA 시험 업체", phoneMasked: "010-****-0002", status: "dialing", startedAt: "2026-11-19T01:00:00.000Z", answeredAt: null };
const pending = { id: "a1", entryId: "e1", companyName: "QA 시험 업체 1", phoneMasked: "010-****-0001", status: "ended", talkSec: 30 };
const s = (over: Partial<AutocallScreenState>) => ({ current: null, pendingResult: null, ...over }) as AutocallScreenState;
const all = () => true;

describe("callTarget — 따라갈 시도는 지금 거는 것 → 결과 기다림 순서", () => {
  it("current 가 있으면 current, 없으면 pendingResult, 둘 다 없거나 상태가 없으면 null", () => {
    expect(callTarget(s({ current, pendingResult: pending }))).toEqual({ attemptId: "a2", entryId: "e2" });
    expect(callTarget(s({ pendingResult: pending }))).toEqual({ attemptId: "a1", entryId: "e1" });
    expect(callTarget(s({}))).toBeNull();
    expect(callTarget(null)).toBeNull();
  });

  it("업체 줄 id 가 비면 따라가지 않는다", () => {
    expect(callTarget(s({ current: { ...current, entryId: "" } }))).toBeNull();
  });
});

describe("followCall — 상세창 따라 열기", () => {
  const t1 = { attemptId: "a1", entryId: "e1" };
  const t2 = { attemptId: "a2", entryId: "e2" };

  it("거는 통화가 없으면 아무것도 하지 않는다", () => {
    expect(followCall(FOLLOW_START, null, null, all)).toEqual({ memo: FOLLOW_START, open: null });
    const memo: FollowMemo = { attemptId: "a1", openedEntryId: "e1" };
    expect(followCall(memo, null, "e1", all)).toEqual({ memo, open: null });
  });

  it("새 시도 · 열린 상세창이 없으면 그 업체를 연다", () => {
    expect(followCall(FOLLOW_START, t1, null, all)).toEqual({ memo: { attemptId: "a1", openedEntryId: "e1" }, open: "e1" });
  });

  it("같은 시도 동안 직원이 닫으면 다시 열지 않는다", () => {
    const memo: FollowMemo = { attemptId: "a1", openedEntryId: "e1" };
    expect(followCall(memo, t1, null, all)).toEqual({ memo, open: null });
    expect(followCall(memo, t1, "e1", all)).toEqual({ memo, open: null });
  });

  it("안 받아 다음 번호로 넘어가면 오토콜이 연 상세창을 다음 업체로 바꾼다", () => {
    const memo: FollowMemo = { attemptId: "a1", openedEntryId: "e1" };
    expect(followCall(memo, t2, "e1", all)).toEqual({ memo: { attemptId: "a2", openedEntryId: "e2" }, open: "e2" });
  });

  it("직원이 직접 연 다른 업체 상세창은 바꾸지 않는다 — 그 시도는 따라간 것으로 치고 닫아도 다시 열지 않는다", () => {
    const memo: FollowMemo = { attemptId: "a1", openedEntryId: "e1" };
    const step = followCall(memo, t2, "e9", all);
    expect(step).toEqual({ memo: { attemptId: "a2", openedEntryId: null }, open: null });
    expect(followCall(step.memo, t2, null, all)).toEqual({ memo: step.memo, open: null });
    // 화면을 처음 열었을 때 직원이 이미 다른 업체를 보고 있어도 같다
    expect(followCall(FOLLOW_START, t1, "e9", all)).toEqual({ memo: { attemptId: "a1", openedEntryId: null }, open: null });
  });

  it("이미 그 업체 상세창이 열려 있으면 다시 열지 않고, 다음 번호 때 바꿀 수 있게 오토콜이 연 것으로 친다", () => {
    const step = followCall(FOLLOW_START, t1, "e1", all);
    expect(step).toEqual({ memo: { attemptId: "a1", openedEntryId: "e1" }, open: null });
    expect(followCall(step.memo, t2, "e1", all).open).toBe("e2");
  });

  it("화면 목록에 그 줄이 아직 없으면 열지 않고 기다린다 — 줄이 들어오면 연다", () => {
    const none = followCall(FOLLOW_START, t1, null, () => false);
    expect(none).toEqual({ memo: FOLLOW_START, open: null });
    expect(followCall(none.memo, t1, null, (id) => id === "e1").open).toBe("e1");
  });
  it("직원이 오토콜이 연 상세창에 입력하는 중이면 다음 업체로 바꾸지 않고 기다린다 — 입력이 끝나면 바꾼다", () => {
    const memo: FollowMemo = { attemptId: "a1", openedEntryId: "e1" };
    expect(followCall(memo, t2, "e1", all, true)).toEqual({ memo, open: null });
    expect(followCall(memo, t2, "e1", all, false)).toEqual({ memo: { attemptId: "a2", openedEntryId: "e2" }, open: "e2" });
  });

  it("상세창이 닫혀 있으면 입력 중 표시와 상관없이 새 시도를 연다", () => {
    expect(followCall(FOLLOW_START, t1, null, all, true).open).toBe("e1");
  });
});

describe("isTextEntry — 글을 치는 칸인지", () => {
  const el = (html: string) => {
    const box = document.createElement("div");
    box.innerHTML = html;
    return box.firstElementChild as Element;
  };

  it("글 입력칸·여러 줄 칸·고르기·편집 가능한 칸은 입력 중으로 본다", () => {
    expect(isTextEntry(el('<input type="text">'))).toBe(true);
    expect(isTextEntry(el("<input>"))).toBe(true);
    expect(isTextEntry(el('<input type="date">'))).toBe(true);
    expect(isTextEntry(el("<textarea></textarea>"))).toBe(true);
    expect(isTextEntry(el("<select></select>"))).toBe(true);
    expect(isTextEntry(el('<div contenteditable="true"></div>'))).toBe(true);
  });

  it("단추·체크칸·라디오·읽기 전용 칸은 입력 중으로 보지 않는다", () => {
    expect(isTextEntry(el("<button>저장</button>"))).toBe(false);
    expect(isTextEntry(el('<input type="checkbox">'))).toBe(false);
    expect(isTextEntry(el('<input type="radio">'))).toBe(false);
    expect(isTextEntry(el('<input type="button">'))).toBe(false);
    expect(isTextEntry(el('<input readonly>'))).toBe(false);
    expect(isTextEntry(el('<textarea disabled></textarea>'))).toBe(false);
    expect(isTextEntry(el("<div></div>"))).toBe(false);
  });
});
