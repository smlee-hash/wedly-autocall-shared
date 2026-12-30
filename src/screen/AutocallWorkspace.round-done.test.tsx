// @vitest-environment jsdom
// 0.8.0 한 바퀴 끝 알림 창 — 필터 안 번호를 한 번씩 다 걸었으면 「같은 필터로 처음부터 다시 걸까요?」를 묻는다.
// 열리는 때(시작 단추·멈춘 까닭 round-done), 두 단추, 요청 순서(다시 걸기 → 다시 세기 → 시작), 실패 글, 옛 서버(round 없음)를 가짜 fetch 로 본다.
// 더해서: 서버 날이 KST 로 바뀌면 다시 세기, 다시 걸기 뒤 세기가 실패했을 때 저절로 다시 세기, 실행을 처음 본 목록에서만 열기.
import type { FilterCondition } from "@wedly/ui-shared";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AutocallSelectProps } from "../settings/types";
import { AutocallWorkspace, type AutocallEntryFilter, type AutocallWorkspaceProps } from "./AutocallWorkspace";
import type { AutocallSource } from "./autocall-source";
import type { AutocallPreview, AutocallScreenState } from "./autocall-view";
import { SETTLE_MS } from "./use-dialog-focus";

const FIELDS = [{ key: "02상호명", label: "상호명", type: "title" }] as const;
const MY_FILTERS: FilterCondition[] = [
  { field: "02상호명", operator: "contains", value: "가나" },
  { field: "02상호명", operator: "contains", value: "다라" },
];

const RUN = { id: "r1", listId: "", listLabel: "경정청구", filterCount: 2, status: "running", startedAt: "2026-12-03T00:50:00.000Z" };
const ENTRY_IDS: readonly string[] = ["e1", "e2"];
const noop = () => undefined;
const hasNoEntry = () => false;

function makeState(over: Partial<AutocallScreenState> = {}): AutocallScreenState {
  return {
    device: { model: "SM-M536S", appVersion: "1.3.0", dialerRole: true, lastSeenAt: "2026-12-03T00:59:57.000Z", online: true },
    run: null,
    current: null,
    pendingResult: null,
    today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
    settings: { ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, excludeStatuses: [], targetFilters: [] },
    withinHours: true,
    lists: [],
    lastStop: null,
    serverNow: "2026-12-03T01:00:00.000Z",
    canEditSettings: false,
    statusOptions: [],
    myFilter: { filters: MY_FILTERS, updatedAt: null, updatedByName: "" },
    ...over,
  };
}

// 필터 안 번호를 한 번씩 다 걸었다 / 처음부터 다시 걸 수 있다 / 오늘 건 번호뿐이라 내일부터
const DONE_PREVIEW: AutocallPreview = {
  total: 1300,
  callable: 0,
  skipped: { "round-called": 1284, "called-today": 0, status: 16 } as AutocallPreview["skipped"],
  targetTotal: 1300,
  round: { done: true, called: 1284, allToday: false },
};
const DONE_TODAY_PREVIEW: AutocallPreview = { ...DONE_PREVIEW, round: { done: true, called: 52, allToday: true } };
const FRESH_PREVIEW: AutocallPreview = {
  total: 1300,
  callable: 1266,
  skipped: { "round-called": 0, "called-today": 18, status: 16 } as AutocallPreview["skipped"],
  targetTotal: 1300,
  round: { done: false, called: 0, allToday: false },
};
const RESTARTED_TODAY_PREVIEW: AutocallPreview = {
  total: 52,
  callable: 0,
  skipped: { "round-called": 0, "called-today": 52 } as AutocallPreview["skipped"],
  targetTotal: 52,
  round: { done: false, called: 0, allToday: false },
};

// 다시 걸어도 걸 번호가 0개인데 까닭이 오늘 건 번호가 아니라 부재 다시 걸기 기다림뿐이다
const RETRY_WAIT_PREVIEW: AutocallPreview = {
  total: 30,
  callable: 0,
  skipped: { "round-called": 0, "called-today": 0, "retry-wait": 30 } as AutocallPreview["skipped"],
  targetTotal: 30,
  round: { done: false, called: 0, allToday: false },
};

interface Call {
  url: string;
  method: string;
  body: unknown;
}

let container: HTMLDivElement;
let root: Root;
let calls: Call[];
let state: AutocallScreenState;
// 미리 세기 답 — 다시 걸기가 성공하면 afterRestart 로 바뀐다
let preview: unknown;
let afterRestart: unknown;
let roundReply: unknown;
let roundGate: Promise<void> | null;
// 시작 요청이 성공하면 서버 상태가 이것으로 바뀐다(업무폰이 걸기 시작한 모습) — null 이면 그대로
let afterStart: AutocallScreenState | null;
// 앞으로 이만큼의 미리 세기 요청은 실패로 답한다
let previewFailures: number;
const PREVIEW_FAIL_MESSAGE = "미리 세기를 하지 못했습니다";

const reply = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? "GET";
  const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
  calls.push({ url, method, body });
  const path = url.split("?")[0];
  if (path === "/api/autocall/state") return reply({ success: true, data: state });
  if (path === "/api/autocall/preview") {
    if (previewFailures > 0) {
      previewFailures -= 1;
      return reply({ success: false, error: { code: "FAILED", message: PREVIEW_FAIL_MESSAGE } });
    }
    return reply({ success: true, data: preview });
  }
  if (path === "/api/autocall/round") {
    if (roundGate !== null) await roundGate;
    const answer = roundReply;
    if (typeof answer === "object" && answer !== null && "success" in answer && answer.success === true) preview = afterRestart;
    return reply(answer);
  }
  if (path === "/api/autocall/runs") {
    if (afterStart !== null) state = afterStart;
    return reply({ success: true, data: {} });
  }
  if (path === "/api/autocall/settings" && method === "PATCH") {
    const filters =
      typeof body === "object" && body !== null && "filters" in body && Array.isArray(body.filters)
        ? (body.filters as FilterCondition[])
        : [];
    state = { ...state, myFilter: { filters, updatedAt: "2026-12-03T01:05:00.000Z", updatedByName: "테스트 직원" } };
    preview = FRESH_PREVIEW;
    return reply({ success: true, data: { userId: "me", filters, updatedAt: "2026-12-03T01:05:00.000Z", updatedByName: "테스트 직원" } });
  }
  return reply({ success: false, error: { code: "NOT_FOUND", message: "이 시험에서는 없는 주소입니다." } });
}

const callsTo = (method: string, path: string): Call[] => calls.filter((c) => c.method === method && c.url.split("?")[0] === path);
const indexOfCall = (method: string, path: string): number => calls.findIndex((c) => c.method === method && c.url.split("?")[0] === path);

const sleep = (ms: number) =>
  act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
  });

async function until(check: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 80; i++) {
    if (check()) return;
    await sleep(50);
  }
  throw new Error(`기다리던 일이 일어나지 않았습니다: ${what}`);
}

const findButton = (text: string): HTMLButtonElement | undefined =>
  Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === text);
const bodyText = () => container.textContent ?? "";
const dialogs = () => Array.from(container.querySelectorAll('[role="dialog"]'));
const dialogText = () => dialogs().map((d) => d.textContent ?? "").join("\n");
const ROUND_TITLE = "같은 필터로 처음부터 다시 걸까요?";
const roundOpen = () => dialogText().includes(ROUND_TITLE);

async function click(button: HTMLButtonElement | undefined): Promise<void> {
  if (button === undefined) throw new Error("누를 단추가 없습니다");
  await act(async () => {
    button.click();
  });
}

// source 를 바꿔 다시 부르면 같은 화면이 다른 목록·줄로 옮겨 간 것과 같다
const DEFAULT_SOURCE: AutocallSource = { kind: "entries", entryIds: ENTRY_IDS, label: "경정청구" };

function mount(source: AutocallSource = DEFAULT_SOURCE, extra: Partial<AutocallWorkspaceProps> = {}) {
  return act(async () => {
    root.render(
      <AutocallWorkspace
        {...extra}
        source={source}
        label="경정청구"
        listNoun="목록"
        selectedEntryId={null}
        hasEntry={hasNoEntry}
        onOpenEntry={noop}
        onResultSaved={noop}
        panelOffsetClassName=""
        filterFields={FIELDS}
      />,
    );
  });
}

// 상태를 다시 읽게 한다 — 탭이 다시 보일 때와 같은 길
const rereadState = () =>
  act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  calls = [];
  state = makeState();
  preview = DONE_PREVIEW;
  afterRestart = FRESH_PREVIEW;
  roundReply = { success: true, data: { roundStart: "2026-12-03T01:00:05.000Z" } };
  roundGate = null;
  afterStart = null;
  previewFailures = 0;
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

describe("시작 단추 — 한 바퀴를 다 걸었으면 알림 창", () => {
  it("round.done 이면 「오토콜 시작」이 막히지 않고 막대에 「필터 안 번호를 한 번씩 다 걸었습니다」가 보인다", async () => {
    await mount();
    await until(() => bodyText().includes("필터 안 번호를 한 번씩 다 걸었습니다"), "막대 글");
    expect(findButton("오토콜 시작")?.disabled).toBe(false);
    // 아직 누르지 않았으니 창도 없다
    expect(dialogs()).toHaveLength(0);
  });

  it("누르면 시작 요청 없이 알림 창이 열린다 — 제목·설명(건 번호 개수)·목록 이름·필터 칩·안내 글·두 단추", async () => {
    await mount(DEFAULT_SOURCE, { entryFilter: ENTRY_FILTER });
    await until(() => findButton("오토콜 시작")?.disabled === false && bodyText().includes("한 번씩 다 걸었습니다"), "미리 세기");
    await click(findButton("오토콜 시작"));

    expect(roundOpen()).toBe(true);
    const text = dialogText();
    expect(text).toContain("필터 안 번호 1,284개를 한 번씩 다 걸었습니다");
    // 개수만 굵게
    expect(container.querySelector('[role="dialog"] b')?.textContent).toBe("1,284");
    expect(text).toContain("경정청구 목록 · 내 필터 2개");
    // 좌우 여백 — 넓은 화면 24px, 640px 이하 16px(승인 시안)
    const panel = container.querySelector('[role="dialog"]');
    expect(panel?.querySelector("#modal-title")?.closest(".px-6")?.className).toContain("max-[641px]:px-4");
    expect(findButton("처음부터 다시 걸기")?.closest(".px-6")?.className).toContain("max-[641px]:px-4");
    expect(panel?.querySelector(".overflow-y-auto")?.firstElementChild?.className).toContain("min-[641px]:px-2");
    expect(text).toContain("상호명 포함 가나");
    expect(text).toContain("상호명 포함 다라");
    expect(text).toContain("처음부터 다시 걸면 건 지 오래된 번호부터 다시 겁니다.");
    expect(text).not.toContain("모두 오늘 건 번호입니다");
    expect(findButton("새 필터 설정")?.textContent).toContain("새 필터 설정");
    expect(findButton("처음부터 다시 걸기")?.textContent).toContain("처음부터 다시 걸기");
    expect(container.querySelector('button[aria-label="닫기"]')?.getAttribute("aria-label")).toBe("닫기");
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
    expect(callsTo("POST", "/api/autocall/round")).toHaveLength(0);
  });

  // 0.9.47 — 필터 도구가 없는 줄 모드는 화면의 줄 그대로 건다. 걸지 않는 조건을 알림 창에도 적지 않는다
  it("필터 도구가 없는 줄 모드의 알림 창에는 목록 이름만 있고 조건 수·필터 칩이 없다(0.9.47)", async () => {
    state = { ...state, settings: { ...state.settings, targetFilters: [...(state.myFilter.filters ?? [])] } };
    expect(state.settings.targetFilters.length).toBeGreaterThan(0);
    await mount();
    await until(() => findButton("오토콜 시작")?.disabled === false && bodyText().includes("한 번씩 다 걸었습니다"), "미리 세기");
    await click(findButton("오토콜 시작"));
    expect(roundOpen()).toBe(true);
    expect(dialogText()).toContain("경정청구 목록");
    expect(dialogText()).not.toContain("내 필터");
    expect(dialogText()).not.toContain("대상 조건");
    expect(dialogText()).not.toContain("상호명 포함");
  });

  it("목록 모드의 알림 창에는 내 필터 수와 필터 칩이 그대로 보인다", async () => {
    state = { ...state, lists: [{ id: "tab-1", label: "시험 탭" }] };
    await mount({ kind: "list", listId: "tab-1" });
    await until(() => findButton("오토콜 시작")?.disabled === false && bodyText().includes("한 번씩 다 걸었습니다"), "미리 세기");
    await click(findButton("오토콜 시작"));
    expect(dialogText()).toContain("내 필터 2개");
    expect(dialogText()).toContain("상호명 포함 가나");
  });

  it("모두 오늘 건 번호이면(allToday) 「…내일부터 겁니다」 글이 더 붙는다", async () => {
    preview = DONE_TODAY_PREVIEW;
    await mount();
    await until(() => bodyText().includes("한 번씩 다 걸었습니다"), "미리 세기");
    await click(findButton("오토콜 시작"));
    expect(dialogText()).toContain("필터 안 번호 52개를 한 번씩 다 걸었습니다");
    expect(dialogText()).toContain("모두 오늘 건 번호입니다. 같은 번호는 하루에 한 번만 걸어서, 처음부터 다시 걸면 내일부터 겁니다.");
  });

  it("빠지는 번호 목록 맨 앞에 「이번 바퀴에 이미 건 번호」가 보인다", async () => {
    await mount();
    await until(() => bodyText().includes("빠지는 번호"), "빠지는 번호 단추");
    await click(Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.startsWith("빠지는 번호")));
    const first = container.querySelector("ul li");
    expect(first?.textContent).toContain("이번 바퀴에 이미 건 번호");
    expect(first?.textContent).toContain("1,284");
  });

  it("옛 서버처럼 round 가 없으면 지금과 같다 — 걸 번호 0개로 막히고 알림 창은 없다", async () => {
    preview = { total: 2, callable: 0, skipped: {}, targetTotal: 2 };
    await mount();
    await until(() => bodyText().includes("이 목록에는 지금 걸 수 있는 번호가 없습니다"), "막대 글");
    expect(findButton("오토콜 시작")?.disabled).toBe(true);
    expect(roundOpen()).toBe(false);
    expect(bodyText()).not.toContain("한 번씩 다 걸었습니다");
  });

  it("round.done 이 아니면 눌렀을 때 그대로 시작한다 — 알림 창 없음", async () => {
    preview = FRESH_PREVIEW;
    await mount();
    await until(() => bodyText().includes("1,266개 걸 수 있음"), "미리 세기");
    await click(findButton("오토콜 시작"));
    expect(roundOpen()).toBe(false);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(1);
  });

  it("업무폰이 없으면 round.done 이어도 연결부터 — 알림 창을 열지 않는다", async () => {
    state = makeState({ device: null });
    await mount();
    await until(() => findButton("업무폰 연결") !== undefined, "상태 읽기");
    expect(findButton("오토콜 시작")?.disabled).toBe(true);
    expect(bodyText()).toContain("업무폰을 먼저 연결해 주세요");
  });
});

describe("알림 창 — 두 단추와 닫기", () => {
  async function openDialog(): Promise<void> {
    await mount();
    await until(() => bodyText().includes("한 번씩 다 걸었습니다"), "미리 세기");
    await click(findButton("오토콜 시작"));
    expect(roundOpen()).toBe(true);
  }

  it("× 와 Esc 로 닫힌다 — 시작 요청은 없다", async () => {
    await openDialog();
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="닫기"]') ?? undefined);
    expect(roundOpen()).toBe(false);

    await click(findButton("오토콜 시작"));
    expect(roundOpen()).toBe(true);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(roundOpen()).toBe(false);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
  });

  it("[새 필터 설정] — 알림 창이 닫히고 설정 창이 열린다(막대의 「설정」과 같은 창)", async () => {
    await openDialog();
    await click(findButton("새 필터 설정"));
    expect(roundOpen()).toBe(false);
    expect(dialogs()).toHaveLength(1);
    expect(dialogText()).toContain("오토콜 설정");
    expect(callsTo("POST", "/api/autocall/round")).toHaveLength(0);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
  });

  it("[처음부터 다시 걸기] — 줄 모드는 { label } 만 보내고, 다시 센 뒤 걸 번호가 있으면 바로 시작한다", async () => {
    await openDialog();
    await click(findButton("처음부터 다시 걸기"));
    await until(() => callsTo("POST", "/api/autocall/runs").length === 1, "시작 요청");

    const round = callsTo("POST", "/api/autocall/round");
    expect(round).toHaveLength(1);
    expect(round[0].url).toBe("/api/autocall/round");
    expect(round[0].body).toEqual({ label: "경정청구" });
    // 다시 걸기 → 다시 세기 → 시작
    const previewsAfter = calls.map((c, i) => ({ c, i })).filter(({ c, i }) => c.url.startsWith("/api/autocall/preview") && i > indexOfCall("POST", "/api/autocall/round"));
    expect(previewsAfter.length).toBeGreaterThanOrEqual(1);
    expect(previewsAfter[0].i).toBeLessThan(indexOfCall("POST", "/api/autocall/runs"));
    expect(callsTo("POST", "/api/autocall/runs")[0].body).toEqual({ entryIds: ["e1", "e2"], label: "경정청구" });
    expect(roundOpen()).toBe(false);
  });

  it("다시 걸어도 오늘 걸 번호가 0개면(오늘 건 번호뿐) 시작하지 않고 막대에 「…내일부터 겁니다」를 보인다", async () => {
    preview = DONE_TODAY_PREVIEW;
    afterRestart = RESTARTED_TODAY_PREVIEW;
    await openDialog();
    expect(dialogText()).toContain("모두 오늘 건 번호입니다");
    await click(findButton("처음부터 다시 걸기"));
    await until(() => !roundOpen(), "알림 창 닫힘");
    await until(() => bodyText().includes("처음부터 다시 걸도록 했습니다 · 오늘 건 번호라 내일부터 겁니다"), "막대 글");

    expect(callsTo("POST", "/api/autocall/round")).toHaveLength(1);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
    expect(findButton("오토콜 시작")?.disabled).toBe(true);
    // 한 바퀴 끝 글은 사라졌다
    expect(bodyText()).not.toContain("필터 안 번호를 한 번씩 다 걸었습니다");
  });

  it("요청하는 동안 두 단추가 막히고, 끝나면 풀린다 — 같은 요청이 두 번 가지 않는다", async () => {
    let release: () => void = noop;
    roundGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    roundReply = { success: false, error: { code: "FAILED", message: "처리하지 못했습니다" } };
    await openDialog();
    await click(findButton("처음부터 다시 걸기"));
    expect(findButton("처음부터 다시 걸기")?.disabled).toBe(true);
    expect(findButton("새 필터 설정")?.disabled).toBe(true);
    await click(findButton("처음부터 다시 걸기"));
    expect(callsTo("POST", "/api/autocall/round")).toHaveLength(1);

    await act(async () => {
      release();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
    await until(() => dialogText().includes("처리하지 못했습니다"), "실패 글");
    expect(findButton("처음부터 다시 걸기")?.disabled).toBe(false);
    expect(findButton("새 필터 설정")?.disabled).toBe(false);
  });

  it("다시 걸기가 실패하면 서버 글을 창 안에 보이고 창은 그대로 — 시작하지 않는다", async () => {
    roundReply = { success: false, error: { code: "FORBIDDEN", message: "오토콜 사용 권한이 없습니다." } };
    await openDialog();
    await click(findButton("처음부터 다시 걸기"));
    await until(() => dialogText().includes("오토콜 사용 권한이 없습니다."), "실패 글");
    expect(roundOpen()).toBe(true);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
    // 다시 누를 수 있다
    expect(findButton("처음부터 다시 걸기")?.disabled).toBe(false);
  });

  it("서버가 JSON 이 아닌 답을 주면 기본 글을 창 안에 보인다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.split("?")[0] === "/api/autocall/round") {
          calls.push({ url, method: init?.method ?? "GET", body: null });
          return { ok: false, json: () => Promise.reject(new Error("not json")) } as Response;
        }
        return fakeFetch(input, init);
      }),
    );
    await openDialog();
    await click(findButton("처음부터 다시 걸기"));
    await until(() => dialogText().includes("잠시 뒤에 다시 해 주세요."), "기본 글");
    expect(roundOpen()).toBe(true);
  });

  it("다시 걸기 요청이 도는 동안은 × 와 Esc 로 닫히지 않고, 실패 글은 창 안에 보이며, 요청이 끝나면 닫을 수 있다", async () => {
    let release: () => void = noop;
    roundGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    roundReply = { success: false, error: { code: "FORBIDDEN", message: "오토콜 사용 권한이 없습니다." } };
    await openDialog();
    await click(findButton("처음부터 다시 걸기"));
    expect(callsTo("POST", "/api/autocall/round")).toHaveLength(1);

    // 요청을 붙잡은 채 닫아 보기 — 닫히면 실패 글을 보일 곳이 없다
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="닫기"]') ?? undefined);
    expect(roundOpen()).toBe(true);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(roundOpen()).toBe(true);

    await act(async () => {
      release();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
    await until(() => container.querySelector('[role="dialog"] [role="alert"]')?.textContent === "오토콜 사용 권한이 없습니다.", "창 안의 실패 글");
    expect(roundOpen()).toBe(true);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);

    // 요청이 끝났으니 이제 × 로 닫힌다
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="닫기"]') ?? undefined);
    expect(roundOpen()).toBe(false);
  });
});

describe("멈춘 까닭 round-done — 같은 멈춤에 한 번만 저절로 열린다", () => {
  it("오토콜이 도는 중에 한 바퀴를 다 걸어 멈추면 알림 창이 저절로 열린다", async () => {
    state = makeState({ run: RUN });
    await mount();
    await until(() => findButton("■ 멈춤") !== undefined || bodyText().includes("멈춤"), "도는 중 상태");
    expect(roundOpen()).toBe(false);

    // 서버가 round-done 으로 멈췄다
    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(roundOpen, "알림 창 저절로 열림");
    expect(dialogText()).toContain("필터 안 번호 1,284개를 한 번씩 다 걸었습니다");
    // 막대 글은 멈춘 까닭과 같은 글
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
  });

  it("닫은 뒤 같은 멈춤을 다시 읽어도 다시 열리지 않고, 새로 멈추면(endedAt 이 다르면) 다시 열린다", async () => {
    state = makeState({ run: RUN });
    await mount();
    await until(() => bodyText().includes("멈춤"), "도는 중 상태");
    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(roundOpen, "알림 창 저절로 열림");

    await click(container.querySelector<HTMLButtonElement>('button[aria-label="닫기"]') ?? undefined);
    expect(roundOpen()).toBe(false);
    // 같은 멈춤을 몇 번 다시 읽어도 그대로 닫혀 있다
    for (let i = 0; i < 3; i++) await rereadState();
    await sleep(300);
    expect(roundOpen()).toBe(false);

    // 다시 돌았다가 새로 멈췄다
    state = makeState({ run: RUN, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(() => bodyText().includes("멈춤") && !roundOpen(), "다시 도는 중");
    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T02:10:00.000Z" } });
    await rereadState();
    await until(roundOpen, "새 멈춤에 다시 열림");
  });

  it("화면을 처음 열 때 이미 있던 멈춤(나중에 다시 열었을 때)은 저절로 열지 않는다 — 막대 글과 시작 단추만", async () => {
    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T00:40:00.000Z" } });
    await mount();
    await until(() => bodyText().includes("필터 안 번호를 한 번씩 다 걸었습니다"), "막대 글");
    await sleep(300);
    expect(roundOpen()).toBe(false);
    await click(findButton("오토콜 시작"));
    expect(roundOpen()).toBe(true);
  });

  it("다른 까닭으로 멈췄거나 이 필터가 한 바퀴 끝이 아니면 열지 않는다", async () => {
    preview = FRESH_PREVIEW;
    state = makeState({ run: RUN });
    await mount();
    await until(() => bodyText().includes("멈춤"), "도는 중 상태");
    // round-done 이지만 지금 필터는 끝이 아니다(필터를 바꿨다 등)
    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(() => bodyText().includes("1,266개 걸 수 있음"), "미리 세기");
    await sleep(300);
    expect(roundOpen()).toBe(false);

    // 한 바퀴 끝 필터라도 다른 까닭의 멈춤은 열지 않는다
    preview = DONE_PREVIEW;
    state = makeState({ run: RUN });
    await rereadState();
    state = makeState({ run: null, lastStop: { stopReason: "staff-stop", endedAt: "2026-12-03T01:20:00.000Z" } });
    await rereadState();
    await until(() => bodyText().includes("한 번씩 다 걸었습니다"), "미리 세기");
    await sleep(300);
    expect(roundOpen()).toBe(false);
  });

  it("멈춘 뒤 센 숫자가 한 바퀴 끝이 아니면 그 멈춤은 다 본 것 — 뒤에 줄이 바뀌어 한 바퀴 끝이 되어도 저절로 열지 않고, 「오토콜 시작」을 누르면 열린다", async () => {
    preview = FRESH_PREVIEW;
    state = makeState({ run: RUN });
    await mount();
    await until(() => bodyText().includes("멈춤"), "도는 중 상태");
    // 한 바퀴를 다 걸어 멈췄지만 이 목록은 아직 끝이 아니다
    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(() => bodyText().includes("1,266개 걸 수 있음"), "미리 세기");
    await sleep(300);
    expect(roundOpen()).toBe(false);

    // 0.8.1 멈춤은 그대로 두고 줄이 바뀌었다(같은 목록 이름·필터라 바퀴 열쇠는 같고 미리 세기 열쇠만 바뀜) — 이번에는 한 바퀴 끝이다
    preview = DONE_PREVIEW;
    const previewsBefore = callsTo("POST", "/api/autocall/preview").length;
    await mount({ kind: "entries", entryIds: ["e1", "e2", "e3"], label: "경정청구" });
    await until(() => callsTo("POST", "/api/autocall/preview").length > previewsBefore && bodyText().includes("한 번씩 다 걸었습니다"), "옮긴 목록의 미리 세기");
    await sleep(300);
    expect(roundOpen()).toBe(false);

    // 시작 단추 길은 그대로 — 누르면 시작 요청 없이 알림 창이 열린다
    await click(findButton("오토콜 시작"));
    expect(roundOpen()).toBe(true);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
  });

  it("거는 시간이 끝났거나 업무폰 신호가 끊긴 채 멈추면 한 바퀴 끝이어도 알림 창을 저절로 열지 않는다", async () => {
    state = makeState({ run: RUN });
    await mount();
    await until(() => bodyText().includes("멈춤"), "도는 중 상태");

    // 거는 시간이 끝난 뒤에 round-done 으로 멈췄다 — 다시 걸기를 승인해도 시작할 수 없다
    state = makeState({ run: null, withinHours: false, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(() => callsTo("POST", "/api/autocall/preview").length === 1, "미리 세기");
    await sleep(300);
    expect(roundOpen()).toBe(false);

    // 다시 돌았다가, 이번에는 업무폰 신호가 끊긴 채 새로 멈췄다
    state = makeState({ run: RUN, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(() => bodyText().includes("멈춤"), "다시 도는 중");
    state = makeState({
      run: null,
      device: { model: "SM-M536S", appVersion: "1.3.0", dialerRole: true, lastSeenAt: "2026-12-03T00:50:00.000Z", online: false },
      lastStop: { stopReason: "round-done", endedAt: "2026-12-03T02:10:00.000Z" },
    });
    await rereadState();
    await until(() => callsTo("POST", "/api/autocall/preview").length === 2, "다시 센 미리 세기");
    await sleep(300);
    expect(roundOpen()).toBe(false);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
  });
});

// 알림 창을 연다 — 목록이 한 바퀴 끝(DONE_PREVIEW 계열)인 채 「오토콜 시작」을 누른다
async function openRoundDialog(): Promise<void> {
  await mount();
  await until(() => bodyText().includes("한 번씩 다 걸었습니다"), "미리 세기");
  await click(findButton("오토콜 시작"));
  expect(roundOpen()).toBe(true);
}

const previewCalls = (): number => callsTo("POST", "/api/autocall/preview").length;
const stateReads = (): number => callsTo("GET", "/api/autocall/state").length;

describe("다시 걸기 뒤 오늘 걸 번호가 0개 — 서버 시각의 KST 날이 바뀌면 다시 센다", () => {
  // 오늘 건 번호뿐인 한 바퀴 끝 → 처음부터 다시 걸기 → 걸 번호 0개(막대 「…내일부터 겁니다」, 시작 단추 막힘)
  async function restartToZeroToday(): Promise<void> {
    preview = DONE_TODAY_PREVIEW;
    afterRestart = RESTARTED_TODAY_PREVIEW;
    await openRoundDialog();
    await click(findButton("처음부터 다시 걸기"));
    await until(() => !roundOpen(), "알림 창 닫힘");
    await until(() => bodyText().includes("처음부터 다시 걸도록 했습니다 · 오늘 건 번호라 내일부터 겁니다"), "막대 글");
    expect(findButton("오토콜 시작")?.disabled).toBe(true);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
  }

  it("서버 시각이 다음 KST 날로 넘어간 상태를 다시 읽으면 미리 세기를 다시 부르고, 걸 번호가 생겨 시작 단추가 풀린다", async () => {
    await restartToZeroToday();
    const before = previewCalls();

    // 다음 날 새벽 0시 30분(KST) — 어제 건 번호는 오늘 다시 걸 수 있다
    preview = FRESH_PREVIEW;
    state = makeState({ serverNow: "2026-12-03T15:30:00.000Z" });
    await rereadState();
    await until(() => previewCalls() === before + 1, "다음 날 다시 세기");
    await until(() => bodyText().includes("1,266개 걸 수 있음"), "다시 센 막대 글");

    expect(bodyText()).not.toContain("내일부터 겁니다");
    expect(findButton("오토콜 시작")?.disabled).toBe(false);
    // 한 번만 다시 센다
    await sleep(300);
    expect(previewCalls()).toBe(before + 1);
  });

  it("같은 KST 날 안에서 서버 시각만 바뀐 상태를 다시 읽으면 미리 세기를 다시 부르지 않는다 — 시작 단추는 막힌 채", async () => {
    await restartToZeroToday();
    const before = previewCalls();
    const reads = stateReads();

    // 같은 날 밤 11시(KST) — 날이 같으니 오늘 건 번호는 그대로 못 건다
    state = makeState({ serverNow: "2026-12-03T14:00:00.000Z" });
    await rereadState();
    await until(() => stateReads() > reads, "상태 다시 읽기");
    // 미리 세기를 모으는 시간(0.8초)보다 오래 기다려도 다시 부르지 않는다
    await sleep(1200);

    expect(previewCalls()).toBe(before);
    expect(findButton("오토콜 시작")?.disabled).toBe(true);
    expect(bodyText()).toContain("오늘 건 번호라 내일부터 겁니다");
  });
});

describe("다시 걸기 뒤 바로 다시 세기가 실패했을 때", () => {
  it("창에는 실패 글이 보이고, 옛 「한 바퀴 끝」 숫자를 버린 채 저절로 다시 세어 막대가 「한 바퀴 끝」 글을 더 이상 보이지 않는다", async () => {
    await openRoundDialog();
    const before = previewCalls();
    // 서버는 처음부터 다시 걸기를 받았고(이후 미리 세기 답은 걸 번호가 있는 새 미리보기), 바로 뒤 첫 미리 세기만 실패한다
    previewFailures = 1;
    await click(findButton("처음부터 다시 걸기"));
    await until(() => dialogText().includes(PREVIEW_FAIL_MESSAGE), "창 안의 실패 글");

    expect(roundOpen()).toBe(true);
    expect(callsTo("POST", "/api/autocall/round")).toHaveLength(1);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
    expect(previewCalls()).toBe(before + 1);
    // 옛 숫자(한 바퀴 끝)는 버려졌다 — 막대는 더 이상 「한 번씩 다 걸었습니다」를 보이지 않는다
    expect(bodyText()).not.toContain("필터 안 번호를 한 번씩 다 걸었습니다");

    // 약 0.8초 뒤 저절로 다시 센다
    await until(() => previewCalls() === before + 2, "저절로 다시 세기");
    await until(() => bodyText().includes("1,266개 걸 수 있음"), "다시 센 막대 글");
    expect(bodyText()).not.toContain("필터 안 번호를 한 번씩 다 걸었습니다");

    // 창을 닫고 시작 단추를 누르면 알림 창을 다시 열지 않고 바로 시작한다
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="닫기"]') ?? undefined);
    expect(roundOpen()).toBe(false);
    await click(findButton("오토콜 시작"));
    expect(roundOpen()).toBe(false);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(1);
  });
});

describe("멈춘 까닭 round-done — 실행을 처음 본 목록에서만 저절로 열린다", () => {
  // 0.8.1 줄 모드의 「다른 목록」은 목록 이름(또는 필터·대상 조건)이 다른 것 — 같은 이름에서 줄만 바뀐 것은 같은 바퀴다
  const LIST_B: AutocallSource = { kind: "entries", entryIds: ["e1", "e2", "e3"], label: "재통화" };

  it("줄 모드에서 도는 동안 보이는 줄이 빠지거나 들어와도(같은 목록 이름·필터) 한 바퀴 끝으로 멈추면 저절로 열린다", async () => {
    state = makeState({ run: RUN });
    await mount();
    await until(() => bodyText().includes("멈춤"), "도는 중 상태");
    // 통화 중 상세창에서 진행상태를 바꿔 한 줄이 내 필터에서 빠졌다
    await mount({ kind: "entries", entryIds: ENTRY_IDS.slice(0, 1), label: "경정청구" });
    // 5초 읽기로 새 줄이 들어왔다
    await mount({ kind: "entries", entryIds: [...ENTRY_IDS, "e-new"], label: "경정청구" });

    preview = DONE_PREVIEW;
    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(roundOpen, "알림 창 저절로 열림");
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
  });

  it("멈추기 전에 센 한 바퀴 끝 숫자로는 열지 않는다 — 멈춘 뒤 새로 센 숫자로 연다", async () => {
    // 한가할 때 센 숫자가 이미 한 바퀴 끝이었다
    preview = DONE_PREVIEW;
    await mount();
    await until(() => bodyText().includes("필터 안 번호를 한 번씩 다 걸었습니다"), "한가할 때 미리 세기");
    // 다른 창에서 처음부터 다시 걸어 돌기 시작했다
    state = makeState({ run: RUN });
    await rereadState();
    await until(() => bodyText().includes("멈춤"), "도는 중 상태");
    const previewsBefore = previewCalls();

    // 오늘 건 번호뿐인 한 바퀴를 다 걸어 멈췄다 — 창은 멈춘 뒤 센 숫자(52개·내일부터 글)로 열린다
    preview = DONE_TODAY_PREVIEW;
    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(roundOpen, "알림 창 저절로 열림");
    expect(previewCalls()).toBe(previewsBefore + 1);
    expect(dialogText()).toContain("필터 안 번호 52개를 한 번씩 다 걸었습니다");
    expect(dialogText()).toContain("모두 오늘 건 번호입니다");
  });

  it("목록 A 에서 도는 것을 본 실행이 목록 B 로 옮긴 뒤 한 바퀴 끝으로 멈추면, B 가 한 바퀴 끝이어도 저절로 열지 않고 「오토콜 시작」을 누르면 열린다", async () => {
    state = makeState({ run: RUN });
    await mount();
    await until(() => bodyText().includes("멈춤"), "도는 중 상태");
    // 실행은 계속 도는 채 다른 목록으로 옮겼다
    await mount(LIST_B);
    expect(roundOpen()).toBe(false);

    // 실행이 한 바퀴 끝으로 멈췄고, 지금 보는 B 목록도 한 바퀴 끝이다
    preview = DONE_PREVIEW;
    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(() => previewCalls() === 1 && bodyText().includes("필터 안 번호를 한 번씩 다 걸었습니다"), "B 목록의 미리 세기");
    await sleep(300);
    expect(roundOpen()).toBe(false);

    // 시작 단추 길은 그대로 — 누르면 시작 요청 없이 알림 창이 열린다
    await click(findButton("오토콜 시작"));
    expect(roundOpen()).toBe(true);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
  });

  it("목록 A 에서 도는 것을 본 실행이 목록 A 에서 한 바퀴 끝으로 멈추면 저절로 열린다 — 중간에 B 를 보고 돌아와도 같다", async () => {
    state = makeState({ run: RUN });
    await mount();
    await until(() => bodyText().includes("멈춤"), "도는 중 상태");
    await mount(LIST_B);
    await mount();

    preview = DONE_PREVIEW;
    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(roundOpen, "알림 창 저절로 열림");
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
  });

  it("본 실행이 한 바퀴 끝이 아닌 까닭으로 멈추면 그 실행의 목록은 잊는다 — 실행을 다시 보지 못한 채 새로 생긴 한 바퀴 끝 멈춤은 그때 보는 목록에서 열린다", async () => {
    state = makeState({ run: RUN });
    await mount();
    await until(() => bodyText().includes("멈춤"), "도는 중 상태");
    await mount(LIST_B);

    // 직원이 멈췄다 — 한 바퀴 끝이 아니라 알림 창은 없다
    state = makeState({ run: null, lastStop: { stopReason: "staff-stop", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(() => previewCalls() === 1 && bodyText().includes("필터 안 번호를 한 번씩 다 걸었습니다"), "B 목록의 미리 세기");
    await sleep(300);
    expect(roundOpen()).toBe(false);

    // 그 뒤 누군가 시작해 끝낸 새 멈춤이 처음 보인다(도는 모습은 보지 못했다) — 지금 보는 B 목록에서 연다
    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T02:10:00.000Z" } });
    await rereadState();
    await until(roundOpen, "B 목록에서 저절로 열림");
  });
});

// ── 2026-12-03 승인 시안 보완 — 빠지는 번호 접기·다시 걸기 뒤 글·알림 창 초점 ──

const barRegion = () => container.querySelector('[role="region"][aria-label="오토콜"]');
const barSkipList = () => barRegion()?.querySelector("ul") ?? null;
const skipButton = () => Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.startsWith("빠지는 번호"));

describe("빠지는 번호 접기 — 걸린 번호가 있는 줄만 보이고 이번 바퀴 줄은 진하다", () => {
  it("0개 줄(오늘 이미 건 번호 0)은 숨기고 걸린 번호가 있는 두 줄만 시안 차례대로 보인다", async () => {
    await mount();
    await until(() => skipButton() !== undefined, "빠지는 번호 단추");
    await click(skipButton());
    const rows = Array.from(barSkipList()?.querySelectorAll("li") ?? []);
    expect(rows.map((li) => li.textContent)).toEqual(["이번 바퀴에 이미 건 번호1,284", "진행상태로 빠짐16"]);
    expect(rows[0].className).toContain("text-wedly-navy");
    expect(rows[1].className).toContain("text-wedly-t2");
    expect(rows[1].className).not.toContain("text-wedly-navy");
  });
});

describe("다시 걸기가 성공하면 빠지는 번호 접기가 닫힌다", () => {
  async function openListAndDialog(): Promise<void> {
    await mount();
    await until(() => bodyText().includes("한 번씩 다 걸었습니다") && skipButton() !== undefined, "미리 세기");
    await click(skipButton());
    expect(barSkipList()?.tagName).toBe("UL");
    await click(findButton("오토콜 시작"));
    expect(roundOpen()).toBe(true);
  }

  it("바로 시작되는 경우(걸 번호가 생김)에도 창이 닫히면 접기는 닫혀 있다 — 다시 눌러 열 수 있다", async () => {
    await openListAndDialog();
    await click(findButton("처음부터 다시 걸기"));
    await until(() => callsTo("POST", "/api/autocall/runs").length === 1, "시작 요청");
    await until(() => !roundOpen(), "알림 창 닫힘");
    expect(barSkipList()).toBeNull();
    await click(skipButton());
    expect(barSkipList()?.tagName).toBe("UL");
  });

  it("오늘 건 번호뿐이라 시작하지 않는 경우(started 가 거짓)에도 접기가 닫힌다", async () => {
    preview = DONE_TODAY_PREVIEW;
    afterRestart = RESTARTED_TODAY_PREVIEW;
    await openListAndDialog();
    await click(findButton("처음부터 다시 걸기"));
    await until(() => !roundOpen(), "알림 창 닫힘");
    await until(() => bodyText().includes("오늘 건 번호라 내일부터 겁니다"), "막대 글");
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
    expect(barSkipList()).toBeNull();
  });

  it("다시 걸기가 실패하면 창도 접기도 그대로다", async () => {
    roundReply = { success: false, error: { code: "FORBIDDEN", message: "오토콜 사용 권한이 없습니다." } };
    await openListAndDialog();
    await click(findButton("처음부터 다시 걸기"));
    await until(() => dialogText().includes("오토콜 사용 권한이 없습니다."), "실패 글");
    expect(roundOpen()).toBe(true);
    expect(barSkipList()?.tagName).toBe("UL");
  });

  it("창을 × 로 닫을 때는 접기를 건드리지 않는다", async () => {
    await openListAndDialog();
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="닫기"]') ?? undefined);
    expect(roundOpen()).toBe(false);
    expect(barSkipList()?.tagName).toBe("UL");
  });
});

describe("다시 걸었지만 걸 번호가 0개 — 까닭이 오늘 건 번호일 때만 「내일부터 겁니다」", () => {
  it("오늘 건 번호가 없고 부재 다시 걸기 기다림만 남았으면 「걸 수 있는 번호가 없습니다」가 보인다", async () => {
    afterRestart = RETRY_WAIT_PREVIEW;
    await openRoundDialog();
    await click(findButton("처음부터 다시 걸기"));
    await until(() => !roundOpen(), "알림 창 닫힘");
    await until(() => bodyText().includes("이 목록에는 지금 걸 수 있는 번호가 없습니다"), "막대 글");

    expect(bodyText()).not.toContain("내일부터 겁니다");
    expect(bodyText()).not.toContain("처음부터 다시 걸도록 했습니다");
    expect(findButton("오토콜 시작")?.disabled).toBe(true);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);
  });

  it("오늘 건 번호가 1개라도 있으면 지금처럼 「내일부터 겁니다」가 보인다", async () => {
    afterRestart = { ...RETRY_WAIT_PREVIEW, skipped: { "round-called": 0, "called-today": 1, "retry-wait": 29 } as AutocallPreview["skipped"] };
    await openRoundDialog();
    await click(findButton("처음부터 다시 걸기"));
    await until(() => bodyText().includes("처음부터 다시 걸도록 했습니다 · 오늘 건 번호라 내일부터 겁니다"), "막대 글");
    expect(bodyText()).not.toContain("이 목록에는 지금 걸 수 있는 번호가 없습니다");
  });
});

// 줄 모드 설정 창(AutocallSettingsDialog)을 쓰려면 entryFilter 가 필요하다 — 줄 id 는 그대로 돌려주는 대역
const narrowAll = (): string[] => [...ENTRY_IDS];
function FakeSelect({ id, value, options, disabled }: AutocallSelectProps) {
  return (
    <button type="button" id={id} aria-haspopup="listbox" disabled={disabled}>
      {options.find((o) => o.value === value)?.label ?? ""}
    </button>
  );
}
const ENTRY_FILTER: AutocallEntryFilter = { fields: [...FIELDS], getOptions: () => [], narrow: narrowAll, Select: FakeSelect };

describe("알림 창 초점 — 열리면 「처음부터 다시 걸기」, 닫히면 창을 열기 전 자리", () => {
  const closeButton = () => container.querySelector<HTMLButtonElement>('button[aria-label="닫기"]') ?? undefined;

  // 실제로 누르면 초점이 그 단추에 있다 — jsdom 의 click() 은 초점을 옮기지 않아 먼저 맞춘다
  async function openFromStartButton(extra: Partial<AutocallWorkspaceProps> = {}): Promise<HTMLButtonElement> {
    await mount(DEFAULT_SOURCE, extra);
    await until(() => bodyText().includes("한 번씩 다 걸었습니다"), "미리 세기");
    const start = findButton("오토콜 시작");
    if (start === undefined) throw new Error("「오토콜 시작」이 없습니다");
    start.focus();
    expect(document.activeElement).toBe(start);
    await click(start);
    expect(roundOpen()).toBe(true);
    return start;
  }

  it("창이 열리면 초점이 「처음부터 다시 걸기」에 있다", async () => {
    await openFromStartButton();
    expect(document.activeElement).toBe(findButton("처음부터 다시 걸기"));
  });

  it("× 로 닫으면 초점이 「오토콜 시작」으로 돌아간다", async () => {
    const start = await openFromStartButton();
    await click(closeButton());
    expect(roundOpen()).toBe(false);
    expect(document.activeElement).toBe(start);
  });

  it("Esc 로 닫아도 돌아간다", async () => {
    const start = await openFromStartButton();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(roundOpen()).toBe(false);
    expect(document.activeElement).toBe(start);
  });

  it("다시 걸기로 오토콜이 시작돼 시작 단추가 「멈춤」으로 바뀌어도 초점은 「멈춤」으로 가지 않는다", async () => {
    afterStart = makeState({ run: RUN });
    await openFromStartButton();
    await click(findButton("처음부터 다시 걸기"));
    await until(() => callsTo("POST", "/api/autocall/runs").length === 1, "시작 요청");
    await until(() => !roundOpen() && findButton("■ 멈춤") !== undefined, "알림 창 닫힘·멈춤 단추");
    expect(document.activeElement).not.toBe(findButton("■ 멈춤"));
    expect(document.activeElement).toBe(document.body);
  });

  it("알림 창에서 「새 필터 설정」으로 설정 창이 열리면 설정 창의 저장 단추가 초점을 받고, 설정 창을 닫으면 「오토콜 시작」으로 돌아간다", async () => {
    const start = await openFromStartButton({ entryFilter: ENTRY_FILTER });
    const newFilter = findButton("새 필터 설정");
    newFilter?.focus();
    await click(newFilter);
    expect(roundOpen()).toBe(false);
    expect(dialogText()).toContain("내 오토콜 필터");
    expect(document.activeElement).toBe(findButton("내 필터 저장"));

    await click(closeButton());
    expect(dialogs()).toHaveLength(0);
    expect(document.activeElement).toBe(start);
  });

  it("알림 창 → 「새 필터 설정」 → 「내 필터 저장」 뒤 초점이 「오토콜 시작」으로 돌아가도 누르고 있던 Enter(되풀이)와 0.5초 안 Enter 는 막힌다", async () => {
    const start = await openFromStartButton({ entryFilter: ENTRY_FILTER });
    await click(findButton("새 필터 설정"));
    expect(document.activeElement).toBe(findButton("내 필터 저장"));

    await click(findButton("내 필터 저장"));
    await until(() => dialogs().length === 0, "내 필터 저장 뒤 창 닫힘");
    expect(document.activeElement).toBe(start);
    // 저장·창 닫힘 자체로는 오토콜을 시작하지 않는다(아래 Enter 보호와는 별개 확인)
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(0);

    // jsdom 은 단추의 Enter keydown 을 click 으로 바꾸지 않으므로,
    // 창이 닫힌 직후 Enter 차단 여부는 브라우저 기본 동작이 막히는지(defaultPrevented)로 확인한다
    const repeatEvent = new KeyboardEvent("keydown", { key: "Enter", repeat: true, bubbles: true, cancelable: true });
    start.dispatchEvent(repeatEvent);
    expect(repeatEvent.defaultPrevented).toBe(true);

    const immediateEvent = new KeyboardEvent("keydown", { key: "Enter", repeat: false, bubbles: true, cancelable: true });
    start.dispatchEvent(immediateEvent);
    expect(immediateEvent.defaultPrevented).toBe(true);

    // SETTLE_MS 가 지나면 새로 누르는 Enter 는 듣고, 누르고 있는 Enter(되풀이)는 여전히 막힌다
    await sleep(SETTLE_MS + 50);
    const lateRepeat = new KeyboardEvent("keydown", { key: "Enter", repeat: true, bubbles: true, cancelable: true });
    start.dispatchEvent(lateRepeat);
    expect(lateRepeat.defaultPrevented).toBe(true);

    const freshEvent = new KeyboardEvent("keydown", { key: "Enter", repeat: false, bubbles: true, cancelable: true });
    start.dispatchEvent(freshEvent);
    expect(freshEvent.defaultPrevented).toBe(false);
  });

  it("글을 치는 칸에 초점이 있는 채 알림 창이 저절로 열려도 초점을 빼앗지 않는다", async () => {
    state = makeState({ run: RUN });
    await mount();
    await until(() => bodyText().includes("멈춤"), "도는 중 상태");
    // 앱 쪽(상세창 등)의 입력칸에서 글을 치는 중이다
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();

    state = makeState({ run: null, lastStop: { stopReason: "round-done", endedAt: "2026-12-03T01:00:30.000Z" } });
    await rereadState();
    await until(roundOpen, "알림 창 저절로 열림");
    expect(document.activeElement).toBe(field);

    await click(closeButton());
    expect(roundOpen()).toBe(false);
    expect(document.activeElement).toBe(field);
    field.remove();
  });
});
