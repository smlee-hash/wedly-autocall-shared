// @vitest-environment jsdom
// 결과 고침 알림(NO.975) — 보낸 값이 받는 쪽에 그대로 가고, 그만 받기를 부르면 더는 오지 않는다.
import { describe, expect, it, vi } from "vitest";
import { AUTOCALL_RESULT_EDITED_EVENT, notifyAutocallResultEdited, onAutocallResultEdited } from "./result-edited";

describe("결과 고침 알림", () => {
  it("보낸 통화 번호·새 결과를 받는 쪽마다 그대로 넘긴다", () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = onAutocallResultEdited(a);
    const offB = onAutocallResultEdited(b);
    notifyAutocallResultEdited({ attemptId: "att/1", result: "기계 응답" });
    expect(a).toHaveBeenCalledWith({ attemptId: "att/1", result: "기계 응답" });
    expect(b).toHaveBeenCalledTimes(1);
    offA();
    offB();
  });

  it("그만 받기를 부르면 다음 알림은 오지 않는다", () => {
    const handler = vi.fn();
    const off = onAutocallResultEdited(handler);
    off();
    notifyAutocallResultEdited({ attemptId: "att-2", result: "가망" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("이벤트 이름은 창 이벤트로 바로 받아도 같다", () => {
    const listener = vi.fn();
    window.addEventListener(AUTOCALL_RESULT_EDITED_EVENT, listener);
    notifyAutocallResultEdited({ attemptId: "att-3", result: "보류" });
    window.removeEventListener(AUTOCALL_RESULT_EDITED_EVENT, listener);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
