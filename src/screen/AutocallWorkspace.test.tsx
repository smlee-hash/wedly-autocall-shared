// @vitest-environment jsdom
// 설정 단추 — 앱이 renderSettings 를 안 주면(하이브·일루아) 보기 전용 창이 뜨고, 주면(ERP) 그 창이 그대로 뜬다.
// 보기 전용 창은 서버에 쓰는 요청(설정·시작·연결)을 한 번도 보내지 않아야 한다. 가짜 fetch 로 부른 주소를 모아 본다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutocallWorkspace } from "./AutocallWorkspace";
import type { AutocallScreenState } from "./autocall-view";
import { notifyAutocallResultEdited } from "./result-edited";

const STATE: AutocallScreenState = {
  device: { model: "SM-M536S", appVersion: "1.3.0", dialerRole: true, lastSeenAt: "2026-11-18T00:59:57.000Z", online: true },
  run: null,
  current: null,
  pendingResult: null,
  today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
  settings: { ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, excludeStatuses: [], targetFilters: [] },
  withinHours: true,
  lists: [],
  lastStop: null,
  serverNow: "2026-11-18T01:00:00.000Z",
  canEditSettings: false,
  statusOptions: [],
  myFilter: { filters: [], updatedAt: null, updatedByName: "" },
};

// 줄 목록·콜백은 늘 같은 것을 넘긴다 — 새로 만들어 넘기면 따라 열기가 매번 다시 돈다
const ENTRY_IDS: readonly string[] = ["e1", "e2"];
const noop = () => undefined;
const hasNoEntry = () => false;

let container: HTMLDivElement;
let root: Root;
let calls: string[];

const reply = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);

function fakeFetch(input: RequestInfo | URL): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  calls.push(url);
  const path = url.split("?")[0];
  if (path === "/api/autocall/state") return reply({ success: true, data: STATE });
  if (path === "/api/autocall/preview") return reply({ success: true, data: { total: 2, callable: 2, skipped: {}, targetTotal: 2 } });
  return reply({ success: false, error: { code: "NOT_FOUND", message: "이 시험에서는 없는 주소입니다." } });
}

// 진짜 타이머 한 번을 기다려 앞선 약속이 모두 끝나게 한다
const flush = () =>
  act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });

function findButton(text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === text);
}

const count = (selector: string): number => container.querySelectorAll(selector).length;

async function waitForButton(text: string): Promise<HTMLButtonElement> {
  for (let i = 0; i < 20; i++) {
    const found = findButton(text);
    if (found !== undefined) return found;
    await flush();
  }
  throw new Error(`「${text}」 단추가 뜨지 않았습니다`);
}

async function click(button: HTMLButtonElement): Promise<void> {
  await act(async () => {
    button.click();
  });
}

function mount(renderSettings?: Parameters<typeof AutocallWorkspace>[0]["renderSettings"]) {
  return act(async () => {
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
        renderSettings={renderSettings}
      />,
    );
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  calls = [];
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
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

describe("AutocallWorkspace — 녹음 결과 고침 뒤 오늘 합계(NO.975)", () => {
  it("결과 고침 알림을 받으면 다음 차례를 기다리지 않고 상태를 바로 다시 읽고, 화면을 떠난 뒤에는 읽지 않는다", async () => {
    await mount();
    await waitForButton("설정");
    const stateReads = () => calls.filter((url) => url.startsWith("/api/autocall/state")).length;
    const before = stateReads();

    await act(async () => notifyAutocallResultEdited({ attemptId: "att-1", result: "기계 응답" }));
    await flush();
    expect(stateReads()).toBe(before + 1);

    await act(async () => root.unmount());
    notifyAutocallResultEdited({ attemptId: "att-1", result: "가망" });
    await flush();
    expect(stateReads()).toBe(before + 1);
    root = createRoot(container); // afterEach 가 다시 내린다
  });

  it("결과를 「관심 없음」에서 다른 값으로 고치면 걸 수 있는 번호와 빠지는 번호를 바로 다시 센다(NO.1068)", async () => {
    await mount();
    await waitForButton("설정");
    const previews = () => calls.filter((url) => url.startsWith("/api/autocall/preview")).length;
    await vi.waitFor(() => expect(previews()).toBe(1), { timeout: 3000 });

    // 잇달아 고쳐도 마지막 한 번만 센다
    await act(async () => {
      notifyAutocallResultEdited({ attemptId: "att-1", result: "가망" });
      notifyAutocallResultEdited({ attemptId: "att-2", result: "재통화" });
    });
    await vi.waitFor(() => expect(previews()).toBe(2), { timeout: 3000 });
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 1000));
    });
    expect(previews()).toBe(2);
  });
});

describe("AutocallWorkspace — 설정 단추", () => {
  it("renderSettings 가 없어도 「설정」 단추가 있고, 누르면 보기 전용 창이 뜬다", async () => {
    await mount();
    const button = await waitForButton("설정");
    expect(count('[role="dialog"]')).toBe(0);

    await click(button);
    expect(count('[role="dialog"]')).toBe(1);
    const dialog = container.querySelector('[role="dialog"]');
    const text = dialog?.textContent ?? "";
    expect(text).toContain("오토콜 설정");
    expect(text).toContain("거는 시간");
    expect(text).toContain("평일 09:00 ~ 19:00");
    expect(text).toContain("이 규칙은 관리자만 바꿀 수 있습니다.");
    expect(text).toContain("걸 번호는 지금 표에 보이는 줄입니다.");
    expect(dialog?.querySelector("input, select, textarea")).toBeNull();
    expect(text).not.toContain("저장");
  });

  it("보기 전용 창을 여는 동안 서버에 쓰는 요청은 한 번도 없다", async () => {
    await mount();
    await click(await waitForButton("설정"));
    await flush();
    expect(count('[role="dialog"]')).toBe(1);
    expect(calls.some((url) => url.startsWith("/api/autocall/state"))).toBe(true);
    for (const forbidden of ["/api/autocall/settings", "/api/autocall/runs", "/api/autocall/pairing"]) {
      expect(calls.filter((url) => url.startsWith(forbidden))).toEqual([]);
    }
  });

  it("Esc 로 닫힌다", async () => {
    await mount();
    await click(await waitForButton("설정"));
    expect(count('[role="dialog"]')).toBe(1);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(count('[role="dialog"]')).toBe(0);
  });

  it("renderSettings 를 주면 앱의 창이 뜨고 보기 전용 창은 뜨지 않는다", async () => {
    await mount(({ close }) => (
      <div data-app-settings="">
        앱이 그린 설정 창<button type="button" onClick={close}>앱 창 닫기</button>
      </div>
    ));
    await click(await waitForButton("설정"));
    const text = container.textContent ?? "";
    expect(count("[data-app-settings]")).toBe(1);
    expect(text).toContain("앱이 그린 설정 창");
    expect(text).not.toContain("이 규칙은 관리자만 바꿀 수 있습니다.");
    expect(count('[role="dialog"]')).toBe(0);

    await click(await waitForButton("앱 창 닫기"));
    expect(count("[data-app-settings]")).toBe(0);
  });
});

describe("AutocallWorkspace — renderSettings 화면(ERP)의 「내 필터 0개」 표시", () => {
  function mountList(
    renderSettings?: Parameters<typeof AutocallWorkspace>[0]["renderSettings"],
    stateOverride: Partial<AutocallScreenState> = {},
  ) {
    const customState: AutocallScreenState = {
      ...STATE,
      lists: [{ id: "tab-1", label: "시험 탭" }],
      ...stateOverride,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL): Promise<Response> => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        calls.push(url);
        const path = url.split("?")[0];
        if (path === "/api/autocall/state") return reply({ success: true, data: customState });
        if (path === "/api/autocall/preview") return reply({ success: true, data: { total: 2, callable: 2, skipped: {}, targetTotal: 2 } });
        return reply({ success: false, error: { code: "NOT_FOUND", message: "이 시험에서는 없는 주소입니다." } });
      }),
    );
    return act(async () => {
      root.render(
        <AutocallWorkspace
          source={{ kind: "list", listId: "tab-1" }}
          label="시험 탭"
          selectedEntryId={null}
          hasEntry={hasNoEntry}
          onOpenEntry={noop}
          onResultSaved={noop}
          panelOffsetClassName=""
          renderSettings={renderSettings}
        />,
      );
    });
  }

  it("renderSettings 를 주는 목록 모드(ERP)에서 myFilter.filters 가 빈 배열이면 막대에 「내 필터 0개」가 보인다", async () => {
    await mountList(() => <div data-app-settings="">앱 설정 창</div>);
    await waitForButton("설정");
    expect(container.textContent).toContain("시험 탭 탭 · 내 필터 0개");
  });

  it("renderSettings 를 주는 줄 모드(entryFilter 없음)에서도 myFilter.filters 가 빈 배열이면 「내 필터 0개」가 보인다", async () => {
    await mount(() => <div data-app-settings="">앱 설정 창</div>);
    await waitForButton("설정");
    expect(container.textContent).toContain("시험 목록 목록 · 내 필터 0개");
  });

  it("renderSettings 가 있어도 내 필터를 읽지 못했으면(filters: null) 「내 필터 0개」를 보이지 않는다", async () => {
    await mountList(() => <div data-app-settings="">앱 설정 창</div>, {
      myFilter: { filters: null, updatedAt: null, updatedByName: "" },
    });
    await waitForButton("설정");
    expect(container.textContent).not.toContain("내 필터");
  });

  it("renderSettings 도 entryFilter 도 없는 목록 모드(보기 전용 창)에서는 myFilter.filters 가 빈 배열일 때 「내 필터 0개」를 보이지 않는다", async () => {
    await mountList(undefined);
    await waitForButton("설정");
    expect(container.textContent).toContain("시험 탭 탭");
    expect(container.textContent).not.toContain("내 필터");
  });
});
