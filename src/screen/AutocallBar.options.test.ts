// 0.8.0 — 시작 단추 선택값: 앱이 직접 세는 길(barView, 0.7.0)과 한 바퀴 상태(round, 0.8.0)를 한데 합친다.
import { describe, expect, it } from "vitest";
import { startOptionsOf, type AutocallBarView } from "./AutocallBar";
import { NO_ROUND } from "./autocall-view";

const VIEW: AutocallBarView = { callable: 0, skipRows: [], noCallableText: "앱 글" };

describe("startOptionsOf — barView 와 한 바퀴 상태", () => {
  it("둘 다 없으면 undefined — 옛 동작 그대로", () => {
    expect(startOptionsOf(undefined)).toBeUndefined();
    expect(startOptionsOf(undefined, NO_ROUND)).toBeUndefined();
  });

  it("barView 만 있으면 0.7.0 과 같은 값(round 칸 없음)", () => {
    expect(startOptionsOf(VIEW)).toEqual({ noCallableText: "앱 글", allowEmptyStart: false });
    expect(startOptionsOf({ ...VIEW, onEmptyStart: () => undefined })).toEqual({ noCallableText: "앱 글", allowEmptyStart: true });
  });

  it("한 바퀴 상태가 있으면 round 를 싣는다 — barView 가 있으면 그 값과 함께", () => {
    const done = { done: true, restartedToday: false };
    const today = { done: false, restartedToday: true };
    expect(startOptionsOf(undefined, done)).toEqual({ round: done });
    expect(startOptionsOf(undefined, today)).toEqual({ round: today });
    expect(startOptionsOf(VIEW, done)).toEqual({ noCallableText: "앱 글", allowEmptyStart: false, round: done });
  });
});
