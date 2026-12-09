// @vitest-environment jsdom
// 0.9.2 통화 칸의 울리는 중 「결번 — 저장하고 다음 번호」 단추 — 서버가 canMarkDeadNumber 를 참으로 보낸 거는 중 칸에서만 보이고,
// 누르면 확인 없이 기존 결과 저장 함수에 (current.id, "결번") 을 한 번만 보낸다.
// 0.9.3 — 그려진 직후 DEAD_NUMBER_ARM_MS(1.5초)는 눌러도 보내지 않고(번호가 바뀐 직후 늦은 누름이 다음 업체를 결번으로 만드는 일 막기),
// 성공 안내에 업체 이름을 넣고, 저장 실패는 「업체 이름」 서버 메시지로 따로 보였다가 DEAD_NUMBER_ERROR_MS(10초) 뒤 저절로 지운다(다른 행동의 오류 줄은 그대로).
// 시간은 가짜 타이머로 흘린다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutocallCallPanel } from "./AutocallCallPanel";
import type { AutocallScreenState } from "./autocall-view";
import { DEAD_NUMBER_ARM_MS, DEAD_NUMBER_ERROR_MS, DEAD_NUMBER_NOTICE_MS, DEAD_NUMBER_WAIT_REASON } from "./dead-number";
import type { Reply } from "./use-autocall";

const LABEL = "결번 — 저장하고 다음 번호";
const MARKED_LABEL = "결번 저장함 · 끊는 중";
const SAVED_TEXT = "「시험상사」 결번으로 저장했습니다 · 다음 번호로 넘어갑니다";
const SAVED_TEXT_NO_NAME = "결번으로 저장했습니다 · 다음 번호로 넘어갑니다";
const CALL_ENDED_MESSAGE = "통화가 먼저 끝나 「부재」로 저장됐습니다.";

const RUN = { id: "r1", listId: "recall", listLabel: "재통화", filterCount: 0, status: "running", startedAt: "2026-12-02T00:50:00.000Z" };
const DIALING = { id: "att-9", entryId: "e1", companyName: "시험상사", phoneMasked: "010-****-1234", status: "dialing", startedAt: "2026-12-02T00:59:50.000Z", answeredAt: null };
const BASE: AutocallScreenState = {
  device: null,
  run: RUN,
  current: DIALING,
  pendingResult: null,
  today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
  settings: { ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, excludeStatuses: [], targetFilters: [] },
  withinHours: true,
  lists: [],
  lastStop: null,
  serverNow: "2026-12-02T01:00:00.000Z",
  canEditSettings: false,
  statusOptions: [],
  myFilter: { filters: [], updatedAt: null, updatedByName: "" },
};

const withCurrent = (over: Record<string, unknown>): AutocallScreenState => ({ ...BASE, current: { ...DIALING, ...over } });

const noop = () => undefined;
const idle = () => Promise.resolve<Reply<unknown>>({ ok: true, data: null });
type SaveFn = (attemptId: string, result: string, memo: string, visitFields?: Record<string, string>) => Promise<Reply<unknown>>;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.useRealTimers();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

function render(state: AutocallScreenState, onSave: SaveFn, onResultSaved: () => void = noop) {
  return act(async () => {
    root.render(
      <AutocallCallPanel
        state={state}
        serverNowMs={Date.parse(state.serverNow)}
        justSaved={false}
        startDisabled={false}
        busy={{ start: false, stop: false, result: false }}
        onStop={idle}
        onStart={idle}
        onSaveResult={onSave}
        onResultSaved={onResultSaved}
        onDismissSaved={noop}
        onOpenEntry={noop}
        offsetClassName=""
      />,
    );
  });
}

const buttons = () => Array.from(container.querySelectorAll("button"));
const findButton = (text: string): HTMLButtonElement | undefined => buttons().find((b) => b.textContent?.trim() === text);
const deadButton = () => findButton(LABEL);
const alertText = () => container.querySelector('[role="alert"]')?.textContent ?? "";
const statusTexts = () => Array.from(container.querySelectorAll('[role="status"]')).map((el) => el.textContent?.trim() ?? "");

function need<T>(found: T | null | undefined, name: string): T {
  if (found === null || found === undefined) throw new Error(`${name} 을(를) 찾지 못했습니다`);
  return found;
}

async function click(button: HTMLButtonElement): Promise<void> {
  await act(async () => {
    button.click();
  });
}

/** 시간을 흘린다 — 타이머가 바꾼 상태가 그려지도록 act 안에서 */
const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

/** 결번 단추가 풀리는 때까지 흘린다 */
const arm = () => wait(DEAD_NUMBER_ARM_MS);

describe("통화 칸 — 울리는 중 결번 단추", () => {
  it("서버가 canMarkDeadNumber 를 참으로 보낸 거는 중 칸에는 「결번 — 저장하고 다음 번호」 단추가 보이고, 멈춤과 한 덩어리가 아니다", async () => {
    await render(withCurrent({ canMarkDeadNumber: true }), vi.fn<SaveFn>());
    const dead = need(deadButton(), "결번 단추");
    const stop = need(buttons().find((b) => b.textContent?.includes("오토콜 멈춤")), "멈춤 단추");
    // 그린 직후에는 막혀 있다가 DEAD_NUMBER_ARM_MS 뒤에 풀린다 — 멈춤 단추는 처음부터 눌린다
    expect(dead.disabled).toBe(true);
    expect(stop.disabled).toBe(false);
    await arm();
    expect(need(deadButton(), "결번 단추").disabled).toBe(false);
    expect(dead).not.toBe(stop);
    // 멈춤은 칸 맨 위, 결번은 윗선으로 가른 맨 아래 — 같은 묶음 안에 나란히 붙어 있지 않다
    expect(dead.parentElement).not.toBe(stop.parentElement);
    expect(dead.parentElement?.className).toContain("border-t");
    // 눌러 확인받는 창은 없다
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("누르면 확인 없이 기존 결과 저장 함수에 (current.id, 「결번」, 빈 메모) 를 한 번 보내고, 성공 안내(업체 이름 포함)를 보이며 칸을 다시 불러 온다", async () => {
    const onSave = vi.fn<SaveFn>().mockResolvedValue({ ok: true, data: null });
    const onResultSaved = vi.fn();
    await render(withCurrent({ canMarkDeadNumber: true }), onSave, onResultSaved);
    await arm();

    await click(need(deadButton(), "결번 단추"));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith("att-9", "결번", "");
    expect(onResultSaved).toHaveBeenCalledTimes(1);
    expect(statusTexts()).toContain(SAVED_TEXT);
    expect(alertText()).toBe("");
  });

  it("저장하는 동안 단추가 막혀 두 번 눌러도 한 번만 가고, 저장에 성공한 뒤에도 같은 시도로는 다시 보내지 않는다", async () => {
    let finish: (reply: Reply<unknown>) => void = noop;
    const onSave = vi.fn<SaveFn>().mockImplementation(
      () =>
        new Promise<Reply<unknown>>((resolve) => {
          finish = resolve;
        }),
    );
    await render(withCurrent({ canMarkDeadNumber: true }), onSave);
    await arm();
    const dead = need(deadButton(), "결번 단추");

    // 같은 틱에 두 번 — 상태가 다시 그려지기 전에도 한 번만
    await act(async () => {
      dead.click();
      dead.click();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(need(deadButton(), "결번 단추").disabled).toBe(true);

    await click(need(deadButton(), "결번 단추"));
    expect(onSave).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish({ ok: true, data: null });
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    // 폰이 끊을 때까지 같은 시도에는 다시 못 보낸다
    expect(need(deadButton(), "결번 단추").disabled).toBe(true);
    await click(need(deadButton(), "결번 단추"));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("409 CALL_ENDED_FIRST — 「업체 이름」 뒤에 서버 메시지를 그대로 오류 줄(role=alert)에 보이고, 성공 안내는 없으며, 단추는 다시 눌린다", async () => {
    const onSave = vi.fn<SaveFn>().mockResolvedValue({ ok: false, message: CALL_ENDED_MESSAGE, code: "CALL_ENDED_FIRST" });
    const onResultSaved = vi.fn();
    await render(withCurrent({ canMarkDeadNumber: true }), onSave, onResultSaved);
    await arm();

    await click(need(deadButton(), "결번 단추"));

    expect(alertText()).toBe(`「시험상사」 ${CALL_ENDED_MESSAGE}`);
    expect(statusTexts()).not.toContain(SAVED_TEXT);
    expect(onResultSaved).not.toHaveBeenCalled();
    expect(need(deadButton(), "결번 단추").disabled).toBe(false);
  });

  it("그 밖의 실패(RESULT_ALREADY_SAVED·NOT_CONNECTED)도 같은 줄에 「업체 이름」 서버 메시지 — 새 실패가 앞 실패 글을 바꾼다", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: "이미 저장된 결과입니다.", code: "RESULT_ALREADY_SAVED" });
    onSave.mockResolvedValueOnce({ ok: false, message: "연결되지 않은 통화입니다.", code: "NOT_CONNECTED" });
    await render(withCurrent({ canMarkDeadNumber: true }), onSave);
    await arm();

    await click(need(deadButton(), "결번 단추"));
    expect(alertText()).toBe("「시험상사」 이미 저장된 결과입니다.");
    await click(need(deadButton(), "결번 단추"));
    expect(alertText()).toBe("「시험상사」 연결되지 않은 통화입니다.");
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("이미 결번으로 저장했으면(deadNumberMarked) 단추 대신 「결번 저장함 · 끊는 중」만 보인다", async () => {
    const onSave = vi.fn<SaveFn>();
    await render(withCurrent({ canMarkDeadNumber: false, deadNumberMarked: true }), onSave);
    expect(deadButton()).toBeUndefined();
    expect(statusTexts()).toContain(MARKED_LABEL);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("옛 서버처럼 두 칸이 없거나 거짓이면 단추가 없다 — 기존 화면 그대로", async () => {
    await render(BASE, vi.fn<SaveFn>());
    expect(deadButton()).toBeUndefined();
    expect(container.textContent).not.toContain("결번");
    await render(withCurrent({ canMarkDeadNumber: false, deadNumberMarked: false }), vi.fn<SaveFn>());
    expect(deadButton()).toBeUndefined();
    expect(container.textContent).not.toContain("결번");
  });

  it("받은 통화(연결됨)·결과 입력 칸에는 두 칸이 참이어도 단추가 없다", async () => {
    const connected: AutocallScreenState = {
      ...BASE,
      run: { ...RUN, status: "connected" },
      current: { ...DIALING, status: "active", answeredAt: "2026-12-02T00:59:55.000Z", canMarkDeadNumber: true, deadNumberMarked: true } as AutocallScreenState["current"],
      pendingResult: { id: "att-9", entryId: "e1", companyName: "시험상사", phoneMasked: "010-****-1234", status: "active", talkSec: 0 },
    };
    await render(connected, vi.fn<SaveFn>());
    expect(deadButton()).toBeUndefined();
    expect(container.textContent).not.toContain(MARKED_LABEL);

    const ended: AutocallScreenState = {
      ...BASE,
      run: null,
      current: null,
      pendingResult: { id: "att-9", entryId: "e1", companyName: "시험상사", phoneMasked: "010-****-1234", status: "ended", talkSec: 20 },
    };
    await render(ended, vi.fn<SaveFn>());
    expect(deadButton()).toBeUndefined();
  });
});

describe("통화 칸 — 번호가 바뀐 직후 늦은 누름(0.9.3)", () => {
  const NEXT = { id: "att-10", entryId: "e2", companyName: "다음상사", phoneMasked: "010-****-5678" };

  it("A 업체 단추가 눌릴 때 번호가 B 로 바뀌면 B 의 새 단추는 막혀 있어 바로 눌러도 저장하지 않고, 시간이 지나야 B 를 저장한다", async () => {
    const onSave = vi.fn<SaveFn>().mockResolvedValue({ ok: true, data: null });
    await render(withCurrent({ canMarkDeadNumber: true }), onSave);
    await arm();
    expect(need(deadButton(), "A 결번 단추").disabled).toBe(false);

    // 2초 폴링으로 current 가 B 로 바뀐 직후
    await render(withCurrent({ ...NEXT, canMarkDeadNumber: true }), onSave);
    expect(container.textContent).toContain("다음상사");
    expect(need(deadButton(), "B 결번 단추").disabled).toBe(true);
    await click(need(deadButton(), "B 결번 단추"));
    expect(onSave).not.toHaveBeenCalled();

    await wait(DEAD_NUMBER_ARM_MS - 1);
    await click(need(deadButton(), "B 결번 단추"));
    expect(onSave).not.toHaveBeenCalled();

    await wait(1);
    await click(need(deadButton(), "B 결번 단추"));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith("att-10", "결번", "");
    // 안내에는 눌린 업체(B)의 이름이 붙는다
    expect(statusTexts()).toContain("「다음상사」 결번으로 저장했습니다 · 다음 번호로 넘어갑니다");
  });

  it("A 를 결번으로 저장한 뒤 B 로 넘어가도 B 단추는 막혔다 풀리며 새 시도로 한 번 보낼 수 있다(A 의 잠금이 B 를 막지 않는다)", async () => {
    const onSave = vi.fn<SaveFn>().mockResolvedValue({ ok: true, data: null });
    await render(withCurrent({ canMarkDeadNumber: true }), onSave);
    await arm();
    await click(need(deadButton(), "A 결번 단추"));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(need(deadButton(), "A 결번 단추").disabled).toBe(true);

    await render(withCurrent({ ...NEXT, canMarkDeadNumber: true }), onSave);
    expect(need(deadButton(), "B 결번 단추").disabled).toBe(true);
    await arm();
    expect(need(deadButton(), "B 결번 단추").disabled).toBe(false);
    await click(need(deadButton(), "B 결번 단추"));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave).toHaveBeenLastCalledWith("att-10", "결번", "");
  });
});

describe("통화 칸 — 막힌 1.5초 동안 이유 표시(0.9.4)", () => {
  const NEXT = { id: "att-10", entryId: "e2", companyName: "다음상사", phoneMasked: "010-****-5678" };
  const describedText = (b: HTMLButtonElement): string => {
    const id = b.getAttribute("aria-describedby");
    return id === null ? "" : (container.querySelector(`[id="${id}"]`)?.textContent ?? "");
  };

  it("그린 직후 막힌 결번 단추에는 이유가 붙고(title·aria-describedby), 풀리면 모두 사라진다", async () => {
    await render(withCurrent({ canMarkDeadNumber: true }), vi.fn<SaveFn>());
    const blocked = need(deadButton(), "막힌 결번 단추");
    expect(blocked.disabled).toBe(true);
    expect(blocked.title).toBe(DEAD_NUMBER_WAIT_REASON);
    expect(describedText(blocked)).toBe(DEAD_NUMBER_WAIT_REASON);
    expect(container.querySelectorAll(".sr-only")).toHaveLength(1);

    await arm();
    const armed = need(deadButton(), "풀린 결번 단추");
    expect(armed.disabled).toBe(false);
    expect(armed.hasAttribute("title")).toBe(false);
    expect(armed.hasAttribute("aria-describedby")).toBe(false);
    expect(container.querySelectorAll(".sr-only")).toHaveLength(0);
  });

  it("번호가 B 로 바뀐 직후 새 단추에 이유가 다시 붙는다", async () => {
    const onSave = vi.fn<SaveFn>().mockResolvedValue({ ok: true, data: null });
    await render(withCurrent({ canMarkDeadNumber: true }), onSave);
    await arm();
    expect(need(deadButton(), "A 결번 단추").hasAttribute("aria-describedby")).toBe(false);

    await render(withCurrent({ ...NEXT, canMarkDeadNumber: true }), onSave);
    const b = need(deadButton(), "B 결번 단추");
    expect(b.disabled).toBe(true);
    expect(b.title).toBe(DEAD_NUMBER_WAIT_REASON);
    expect(describedText(b)).toBe(DEAD_NUMBER_WAIT_REASON);
  });
});

describe("통화 칸 — 결번 안내·실패 줄의 업체 이름과 사라지는 때(0.9.3)", () => {
  it("업체 이름이 없으면 성공 안내는 지금 글 그대로, 실패 줄은 서버 메시지만", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: "이미 저장된 결과입니다.", code: "RESULT_ALREADY_SAVED" });
    onSave.mockResolvedValueOnce({ ok: true, data: null });
    await render(withCurrent({ companyName: "", canMarkDeadNumber: true }), onSave);
    await arm();

    await click(need(deadButton(), "결번 단추"));
    expect(alertText()).toBe("이미 저장된 결과입니다.");
    await click(need(deadButton(), "결번 단추"));
    expect(statusTexts()).toContain(SAVED_TEXT_NO_NAME);
  });

  it("저장 실패 줄은 DEAD_NUMBER_ERROR_MS 뒤 저절로 사라진다 — 번호가 B 로 넘어가도 A 의 실패는 이름이 붙은 채 잠깐만 남는다", async () => {
    const onSave = vi.fn<SaveFn>().mockResolvedValue({ ok: false, message: CALL_ENDED_MESSAGE, code: "CALL_ENDED_FIRST" });
    await render(withCurrent({ canMarkDeadNumber: true }), onSave);
    await arm();
    await click(need(deadButton(), "결번 단추"));
    expect(alertText()).toBe(`「시험상사」 ${CALL_ENDED_MESSAGE}`);

    await wait(DEAD_NUMBER_ERROR_MS - 1);
    expect(alertText()).toBe(`「시험상사」 ${CALL_ENDED_MESSAGE}`);
    // 번호가 다음 업체로 넘어가도 그 사이에는 앞 업체 이름이 붙은 채 보인다 — 이름이 있어 누구 일인지 읽힌다
    await render(withCurrent({ id: "att-10", entryId: "e2", companyName: "다음상사", phoneMasked: "010-****-5678", canMarkDeadNumber: true }), onSave);
    expect(alertText()).toBe(`「시험상사」 ${CALL_ENDED_MESSAGE}`);

    await wait(1);
    expect(alertText()).toBe("");
  });

  it("실패 줄은 오류 줄과 같은 모양(role=alert·붉은 글자)이고, 다시 저장에 성공하면 바로 지워지며 성공 안내는 DEAD_NUMBER_NOTICE_MS 뒤 사라진다", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: "이미 저장된 결과입니다.", code: "RESULT_ALREADY_SAVED" });
    onSave.mockResolvedValueOnce({ ok: true, data: null });
    await render(withCurrent({ canMarkDeadNumber: true }), onSave);
    await arm();

    await click(need(deadButton(), "결번 단추"));
    expect(container.querySelector('[role="alert"]')?.className).toContain("text-wedly-red-ink");
    expect(container.querySelector('[role="alert"]')?.className).toContain("text-wedly-sub");

    await click(need(deadButton(), "결번 단추"));
    expect(alertText()).toBe("");
    expect(statusTexts()).toContain(SAVED_TEXT);
    await wait(DEAD_NUMBER_NOTICE_MS - 1);
    expect(statusTexts()).toContain(SAVED_TEXT);
    await wait(1);
    expect(statusTexts()).not.toContain(SAVED_TEXT);
  });

  it("멈춤 같은 다른 행동의 실패 줄은 그대로 — 업체 이름이 안 붙고 10초가 지나도 남는다", async () => {
    const onStop = vi.fn<() => Promise<Reply<unknown>>>().mockResolvedValue({ ok: false, message: "멈추지 못했습니다. 다시 눌러 주세요." });
    await act(async () => {
      root.render(
        <AutocallCallPanel
          state={withCurrent({ canMarkDeadNumber: true })}
          serverNowMs={Date.parse(BASE.serverNow)}
          justSaved={false}
          startDisabled={false}
          busy={{ start: false, stop: false, result: false }}
          onStop={onStop}
          onStart={idle}
          onSaveResult={vi.fn<SaveFn>()}
          onResultSaved={noop}
          onDismissSaved={noop}
          onOpenEntry={noop}
          offsetClassName=""
        />,
      );
    });
    await click(need(buttons().find((b) => b.textContent?.includes("오토콜 멈춤")), "멈춤 단추"));
    expect(alertText()).toBe("멈추지 못했습니다. 다시 눌러 주세요.");
    await wait(DEAD_NUMBER_ERROR_MS * 3);
    expect(alertText()).toBe("멈추지 못했습니다. 다시 눌러 주세요.");
  });
});

describe("통화 칸 — 실패가 이어질 때 실패 줄이 앞 실패의 10초 타이머에 지워지지 않는다(0.9.4)", () => {
  const SECOND_MESSAGE = "연결되지 않은 통화입니다.";

  it("저장 실패 → 9초 뒤 다시 실패(같은 글) → 첫 실패로부터 10.5초에도 실패 줄이 보이고, 두 번째 실패로부터 10초 뒤에 사라진다", async () => {
    const onSave = vi.fn<SaveFn>().mockResolvedValue({ ok: false, message: CALL_ENDED_MESSAGE, code: "CALL_ENDED_FIRST" });
    await render(withCurrent({ canMarkDeadNumber: true }), onSave);
    await arm();

    await click(need(deadButton(), "결번 단추"));
    expect(alertText()).toBe(`「시험상사」 ${CALL_ENDED_MESSAGE}`);

    await wait(9000);
    expect(alertText()).toBe(`「시험상사」 ${CALL_ENDED_MESSAGE}`);
    await click(need(deadButton(), "결번 단추"));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(alertText()).toBe(`「시험상사」 ${CALL_ENDED_MESSAGE}`);

    // 첫 실패로부터 10.5초 — 첫 실패의 10초 타이머가 살아 있었다면 여기서 지워진다
    await wait(1500);
    expect(alertText()).toBe(`「시험상사」 ${CALL_ENDED_MESSAGE}`);
    // 두 번째 실패로부터 10초가 되기 직전까지 남고, 되는 순간 사라진다
    await wait(DEAD_NUMBER_ERROR_MS - 1500 - 1);
    expect(alertText()).toBe(`「시험상사」 ${CALL_ENDED_MESSAGE}`);
    await wait(1);
    expect(alertText()).toBe("");
  });

  it("저장 실패 → 9초 뒤 다시 실패(다른 글) → 첫 실패로부터 10.5초에도 두 번째 실패 줄이 보인다", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: CALL_ENDED_MESSAGE, code: "CALL_ENDED_FIRST" });
    onSave.mockResolvedValueOnce({ ok: false, message: SECOND_MESSAGE, code: "NOT_CONNECTED" });
    await render(withCurrent({ canMarkDeadNumber: true }), onSave);
    await arm();

    await click(need(deadButton(), "결번 단추"));
    await wait(9000);
    await click(need(deadButton(), "결번 단추"));
    expect(alertText()).toBe(`「시험상사」 ${SECOND_MESSAGE}`);

    await wait(1500);
    expect(alertText()).toBe(`「시험상사」 ${SECOND_MESSAGE}`);
    await wait(DEAD_NUMBER_ERROR_MS - 1500);
    expect(alertText()).toBe("");
  });

  it("서버 답이 늦게 와도(통신 시간 0.3초) 같은 글의 두 번째 실패가 첫 실패의 타이머에 지워지지 않는다", async () => {
    const onSave = vi.fn<SaveFn>().mockImplementation(
      () =>
        new Promise<Reply<unknown>>((resolve) => {
          window.setTimeout(() => resolve({ ok: false, message: CALL_ENDED_MESSAGE, code: "CALL_ENDED_FIRST" }), 300);
        }),
    );
    await render(withCurrent({ canMarkDeadNumber: true }), onSave);
    await arm();

    await click(need(deadButton(), "결번 단추"));
    await wait(300);
    expect(alertText()).toBe(`「시험상사」 ${CALL_ENDED_MESSAGE}`);

    await wait(9000);
    await click(need(deadButton(), "결번 단추"));
    await wait(300);
    expect(onSave).toHaveBeenCalledTimes(2);

    // 첫 실패로부터 약 10.5초(300 + 9000 + 300 + 900)
    await wait(900);
    expect(alertText()).toBe(`「시험상사」 ${CALL_ENDED_MESSAGE}`);
    await wait(DEAD_NUMBER_ERROR_MS);
    expect(alertText()).toBe("");
  });
});
