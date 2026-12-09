// @vitest-environment jsdom
// 0.9.2 통화 칸의 울리는 중 「결번 — 저장하고 다음 번호」 단추 — 서버가 canMarkDeadNumber 를 참으로 보낸 거는 중 칸에서만 보이고,
// 누르면 확인 없이 기존 결과 저장 함수에 (current.id, "결번") 을 한 번만 보낸다. 서버 메시지(409 CALL_ENDED_FIRST 등)는 기존 오류 줄에 그대로 보인다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutocallCallPanel } from "./AutocallCallPanel";
import type { AutocallScreenState } from "./autocall-view";
import type { Reply } from "./use-autocall";

const LABEL = "결번 — 저장하고 다음 번호";
const MARKED_LABEL = "결번 저장함 · 끊는 중";
const SAVED_TEXT = "결번으로 저장했습니다 · 다음 번호로 넘어갑니다";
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
  vi.useRealTimers();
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

describe("통화 칸 — 울리는 중 결번 단추", () => {
  it("서버가 canMarkDeadNumber 를 참으로 보낸 거는 중 칸에는 「결번 — 저장하고 다음 번호」 단추가 보이고, 멈춤과 한 덩어리가 아니다", async () => {
    await render(withCurrent({ canMarkDeadNumber: true }), vi.fn<SaveFn>());
    const dead = need(deadButton(), "결번 단추");
    const stop = need(buttons().find((b) => b.textContent?.includes("오토콜 멈춤")), "멈춤 단추");
    expect(dead.disabled).toBe(false);
    expect(dead).not.toBe(stop);
    // 멈춤은 칸 맨 위, 결번은 윗선으로 가른 맨 아래 — 같은 묶음 안에 나란히 붙어 있지 않다
    expect(dead.parentElement).not.toBe(stop.parentElement);
    expect(dead.parentElement?.className).toContain("border-t");
    // 눌러 확인받는 창은 없다
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("누르면 확인 없이 기존 결과 저장 함수에 (current.id, 「결번」, 빈 메모) 를 한 번 보내고, 성공 안내를 보이며 칸을 다시 불러 온다", async () => {
    const onSave = vi.fn<SaveFn>().mockResolvedValue({ ok: true, data: null });
    const onResultSaved = vi.fn();
    await render(withCurrent({ canMarkDeadNumber: true }), onSave, onResultSaved);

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

  it("409 CALL_ENDED_FIRST — 서버 메시지를 그대로 기존 오류 줄에 보이고, 성공 안내는 없으며, 단추는 다시 눌린다", async () => {
    const onSave = vi.fn<SaveFn>().mockResolvedValue({ ok: false, message: CALL_ENDED_MESSAGE, code: "CALL_ENDED_FIRST" });
    const onResultSaved = vi.fn();
    await render(withCurrent({ canMarkDeadNumber: true }), onSave, onResultSaved);

    await click(need(deadButton(), "결번 단추"));

    expect(alertText()).toBe(CALL_ENDED_MESSAGE);
    expect(statusTexts()).not.toContain(SAVED_TEXT);
    expect(onResultSaved).not.toHaveBeenCalled();
    expect(need(deadButton(), "결번 단추").disabled).toBe(false);
  });

  it("그 밖의 실패(RESULT_ALREADY_SAVED·NOT_CONNECTED)도 기존 결과 저장 실패와 같은 줄에 서버 메시지 그대로", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: "이미 저장된 결과입니다.", code: "RESULT_ALREADY_SAVED" });
    onSave.mockResolvedValueOnce({ ok: false, message: "연결되지 않은 통화입니다.", code: "NOT_CONNECTED" });
    await render(withCurrent({ canMarkDeadNumber: true }), onSave);

    await click(need(deadButton(), "결번 단추"));
    expect(alertText()).toBe("이미 저장된 결과입니다.");
    await click(need(deadButton(), "결번 단추"));
    expect(alertText()).toBe("연결되지 않은 통화입니다.");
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
