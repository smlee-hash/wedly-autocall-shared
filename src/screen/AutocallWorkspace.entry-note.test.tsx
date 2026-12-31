// @vitest-environment jsdom
// renderEntryNote — 앱이 통화 칸의 지금 업체 이름·번호 바로 아래에 덧붙이는 칸. 업체 번호가 있을 때만 부르고, 안 주면 지금 그대로다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutocallCallPanel } from "./AutocallCallPanel";
import { AutocallWorkspace } from "./AutocallWorkspace";
import type { AutocallScreenState } from "./autocall-view";
import type { Reply } from "./use-autocall";

const RUN = { id: "r1", listId: "recall", listLabel: "재통화", filterCount: 0, status: "running", startedAt: "2026-12-30T00:50:00.000Z" };
const DIALING = { id: "att-9", entryId: "e1", companyName: "시험상사", phoneMasked: "010-****-1234", status: "dialing", startedAt: "2026-12-30T00:59:50.000Z", answeredAt: null };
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
  serverNow: "2026-12-30T01:00:00.000Z",
  canEditSettings: false,
  statusOptions: [],
  myFilter: { filters: [], updatedAt: null, updatedByName: "" },
};
const PENDING = { id: "att-9", entryId: "e2", companyName: "둘상사", phoneMasked: "010-****-9999", status: "completed", talkSec: 30 };

const noop = () => undefined;
const idle = () => Promise.resolve<Reply<unknown>>({ ok: true, data: null });
const note = (entryId: string) => <p data-qa="entry-note">{`메모 ${entryId}`}</p>;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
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
  vi.unstubAllGlobals();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

function panel(state: AutocallScreenState, renderEntryNote?: (entryId: string) => React.ReactNode, justSaved = false) {
  return act(async () => {
    root.render(
      <AutocallCallPanel
        state={state}
        serverNowMs={Date.parse(state.serverNow)}
        justSaved={justSaved}
        startDisabled={false}
        busy={{ start: false, stop: false, result: false }}
        onStop={idle}
        onStart={idle}
        onSaveResult={idle}
        onResultSaved={noop}
        onDismissSaved={noop}
        onOpenEntry={noop}
        renderEntryNote={renderEntryNote}
        offsetClassName=""
      />,
    );
  });
}

const notes = () => Array.from(container.querySelectorAll('[data-qa="entry-note"]')).map((el) => el.textContent);
const nameBlock = (name: string) => Array.from(container.querySelectorAll("div")).find((d) => d.firstElementChild?.textContent === name) ?? null;

describe("통화 칸의 renderEntryNote", () => {
  it("거는 중 — 지금 업체 번호로 부르고, 이름·번호 바로 아래에 그린다", async () => {
    await panel(BASE, note);
    expect(notes()).toEqual(["메모 e1"]);
    expect(nameBlock("시험상사")?.nextElementSibling?.getAttribute("data-qa")).toBe("entry-note");
  });

  it("통화 중·결과 입력 단계에도 보인다", async () => {
    await panel({ ...BASE, current: { ...DIALING, status: "active", answeredAt: "2026-12-30T00:59:55.000Z" } }, note);
    expect(notes()).toEqual(["메모 e1"]);
    await panel({ ...BASE, current: null, pendingResult: PENDING }, note);
    expect(notes()).toEqual(["메모 e2"]);
  });

  it("업체 번호가 없는 상태(저장함·쉬는 중)에는 부르지 않는다", async () => {
    const spy = vi.fn(note);
    await panel({ ...BASE, run: null, current: null }, spy, true);
    expect(container.textContent).toContain("결과를 저장했습니다");
    await panel({ ...BASE, run: null, current: null }, spy);
    expect(spy).not.toHaveBeenCalled();
  });

  it("안 주면 지금과 같다", async () => {
    await panel(BASE);
    const without = container.innerHTML;
    await panel(BASE, () => null);
    expect(container.innerHTML).toBe(without);
  });
});

describe("AutocallWorkspace 가 renderEntryNote 를 통화 칸에 넘긴다", () => {
  const ENTRY_IDS: readonly string[] = ["e1"];
  const hasNoEntry = () => false;
  const reply = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);

  it("통화 칸에 업체 번호가 그려진다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const path = String(input).split("?")[0];
        if (path === "/api/autocall/state") return reply({ success: true, data: BASE });
        if (path === "/api/autocall/preview") return reply({ success: true, data: { total: 1, callable: 1, skipped: {}, targetTotal: 1 } });
        return reply({ success: false, error: { code: "NOT_FOUND", message: "없음" } });
      }),
    );
    await act(async () => {
      root.render(
        <AutocallWorkspace
          source={{ kind: "entries", entryIds: ENTRY_IDS, label: "시험 목록" }}
          label="시험 목록"
          listNoun="목록"
          selectedEntryId={null}
          hasEntry={hasNoEntry}
          onOpenEntry={noop}
          onResultSaved={noop}
          panelOffsetClassName=""
          renderEntryNote={note}
        />,
      );
    });
    for (let i = 0; i < 10 && notes().length === 0; i++) {
      await act(async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      });
    }
    expect(notes()).toEqual(["메모 e1"]);
  });
});
