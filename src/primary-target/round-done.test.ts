// 한 바퀴 끝 알림 창을 「멈춤 한 번에 한 번만」 저절로 여는 규칙 — 공용 AutocallWorkspace 의 규칙을 앱 상태(엔진 상태·목록 읽기)에 맞춘 순수 판정.
import { describe, expect, it } from "vitest";
import { ROUND_DONE_STOP_REASON } from "../rules";
import {
  createRoundDoneWatch,
  holdRound,
  judgeRoundDoneStop,
  roundDoneStopKey,
  type RoundDoneInput,
} from "./round-done";

const STOP_A = { stopReason: ROUND_DONE_STOP_REASON, endedAt: "2026-12-09T01:00:00.000Z" };
const STOP_B = { stopReason: ROUND_DONE_STOP_REASON, endedAt: "2026-12-09T05:00:00.000Z" };
const OTHER_STOP = { stopReason: "staff-stop", endedAt: "2026-12-09T03:00:00.000Z" };

const ROWS_1 = { id: "rows-1" };
const ROWS_2 = { id: "rows-2" };
const ROWS_3 = { id: "rows-3" };

function input(over: Partial<RoundDoneInput> = {}): RoundDoneInput {
  return {
    lastStop: null,
    roundDone: true,
    rowsStamp: ROWS_1,
    busy: false,
    startBlocked: false,
    ...over,
  };
}

describe("roundDoneStopKey — 한 바퀴 끝으로 멈춘 것만 열쇠가 있다", () => {
  it("round-done 멈춤은 endedAt, 그 밖의 멈춤·멈춤 없음은 null", () => {
    expect(roundDoneStopKey(STOP_A)).toBe(STOP_A.endedAt);
    expect(roundDoneStopKey(OTHER_STOP)).toBeNull();
    expect(roundDoneStopKey(null)).toBeNull();
  });

  it("endedAt 이 비어도 round-done 이면 빈 글자 열쇠(null 과 구분)", () => {
    expect(roundDoneStopKey({ stopReason: ROUND_DONE_STOP_REASON, endedAt: null })).toBe("");
  });
});

describe("judgeRoundDoneStop — 저절로 열기", () => {
  it("화면을 처음 읽을 때 이미 있던 멈춤은 본 것으로 친다 — 열지 않는다", () => {
    const watch = createRoundDoneWatch();
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A }))).toBe("none");
    // 같은 멈춤을 다시 읽어도 열지 않는다
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_2 }))).toBe("none");
  });

  it("처음 읽은 뒤 새로 생긴 멈춤: 도착 때는 목록을 다시 읽으라고 하고, 다시 읽은 목록이 오면 연다", () => {
    const watch = createRoundDoneWatch();
    expect(judgeRoundDoneStop(watch, input({ lastStop: null }))).toBe("none");
    // 멈춤이 처음 보인 순간 — 이때의 목록은 멈추기 전에 읽은 것이라 믿지 않는다
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_1 }))).toBe("refresh");
    // 같은 목록이 그대로면 기다린다
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_1 }))).toBe("wait");
    // 새 목록이 오면 연다
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_2 }))).toBe("open");
    // 한 번 열었으면 같은 멈춤으로는 다시 열지 않는다
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_3 }))).toBe("none");
  });

  it("아직 목록을 못 읽었으면(rowsStamp 없음) 기다린다", () => {
    const watch = createRoundDoneWatch();
    judgeRoundDoneStop(watch, input({ lastStop: null, rowsStamp: null }));
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: null }))).toBe("refresh");
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: null }))).toBe("wait");
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_1 }))).toBe("open");
  });

  it("다른 창이 떠 있거나 실행·통화·결과 대기 중이면(busy) 기다렸다가, 풀리면 연다 — 본 것으로 치지 않는다", () => {
    const watch = createRoundDoneWatch();
    judgeRoundDoneStop(watch, input({ lastStop: null }));
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_1, busy: true }))).toBe("refresh");
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_2, busy: true }))).toBe("wait");
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_2, busy: false }))).toBe("open");
  });

  it("다시 읽은 목록이 한 바퀴 끝이 아니면 열지 않고 이 멈춤은 다 본 것으로 한다 — 나중에 끝이 돼도 이 멈춤으로는 열지 않는다", () => {
    const watch = createRoundDoneWatch();
    judgeRoundDoneStop(watch, input({ lastStop: null }));
    judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_1 }));
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_2, roundDone: false }))).toBe("none");
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_3, roundDone: true }))).toBe("none");
  });

  it("시작이 막혀 있으면(업무폰 끊김·연동 꺼짐·거는 시간 밖) 열지 않고 다 본 것으로 한다", () => {
    const watch = createRoundDoneWatch();
    judgeRoundDoneStop(watch, input({ lastStop: null }));
    judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_1 }));
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_2, startBlocked: true }))).toBe("none");
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_3, startBlocked: false }))).toBe("none");
  });

  it("한 바퀴 끝이 아닌 까닭으로 멈춘 것은 열지 않는다", () => {
    const watch = createRoundDoneWatch();
    judgeRoundDoneStop(watch, input({ lastStop: null }));
    expect(judgeRoundDoneStop(watch, input({ lastStop: OTHER_STOP, rowsStamp: ROWS_1 }))).toBe("none");
    expect(judgeRoundDoneStop(watch, input({ lastStop: OTHER_STOP, rowsStamp: ROWS_2 }))).toBe("none");
  });

  it("멈춤이 사라졌다 돌아와도(같은 endedAt) 다시 열지 않고, 새 멈춤(다른 endedAt)이면 다시 한 번 연다", () => {
    const watch = createRoundDoneWatch();
    judgeRoundDoneStop(watch, input({ lastStop: null }));
    judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_1 }));
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_2 }))).toBe("open");
    // 다른 멈춤으로 바뀐 뒤 같은 멈춤이 되돌아와도
    expect(judgeRoundDoneStop(watch, input({ lastStop: null, rowsStamp: ROWS_2 }))).toBe("none");
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_A, rowsStamp: ROWS_2 }))).toBe("none");
    // 새 한 바퀴가 끝나 멈추면 다시 연다
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_B, rowsStamp: ROWS_2 }))).toBe("refresh");
    expect(judgeRoundDoneStop(watch, input({ lastStop: STOP_B, rowsStamp: ROWS_3 }))).toBe("open");
  });
});

describe("holdRound — 창을 열 때의 한 바퀴 요약을 붙든다", () => {
  it("done·called·allToday 를 복사한다(뒤에 목록이 바뀌어도 창의 숫자가 흔들리지 않게)", () => {
    const live = { done: true, called: 120, allToday: false };
    const held = holdRound(live);
    expect(held).toEqual({ done: true, called: 120, allToday: false });
    expect(held).not.toBe(live);
  });

  it("목록이 한 바퀴 요약을 아직 안 줬으면(옛 ERP) null", () => {
    expect(holdRound(undefined)).toBeNull();
    expect(holdRound(null)).toBeNull();
  });
});
