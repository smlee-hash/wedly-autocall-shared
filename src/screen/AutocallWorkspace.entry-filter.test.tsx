// @vitest-environment jsdom
// 줄 모드 + entryFilter — 조건(관리자 대상 조건 + 내 필터)에 맞는 줄만 미리 세고 걸며, 「설정」 단추가 공용 설정 창을 연다.
// 서버는 가짜 fetch 로 갈아 끼워 어떤 주소·본문을 보냈는지 모아 본다. 앱의 화면 필터는 narrow 대역(상호명에 글자가 들어 있는 줄)으로 흉내 낸다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { FilterCondition } from "@wedly/ui-shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AutocallSelectProps } from "../settings/types";
import { AutocallWorkspace, type AutocallEntryFilter } from "./AutocallWorkspace";
import type { AutocallScreenState } from "./autocall-view";
import type { Reply, UseAutocall } from "./use-autocall";

const NAMES: Record<string, string> = { e1: "가나병원", e2: "가다병원", e3: "나다의원", e4: "라마약국" };
const ENTRY_IDS: readonly string[] = ["e1", "e2", "e3", "e4"];
const noop = () => undefined;
const hasNoEntry = () => false;

const contains = (value: string): FilterCondition => ({ field: "02상호명", operator: "contains", value });

// 앱의 화면 필터 대역 — 모든 조건의 글자가 상호명에 들어 있는 줄만 남긴다. 렌더마다 새로 만들지 않도록 한 번만 만든다
const narrow = (conditions: FilterCondition[]): string[] =>
  ENTRY_IDS.filter((id) => conditions.every((c) => typeof c.value === "string" && NAMES[id].includes(c.value)));

function FakeSelect({ id, value, options, disabled }: AutocallSelectProps) {
  return (
    <button type="button" id={id} aria-haspopup="listbox" disabled={disabled}>
      {options.find((o) => o.value === value)?.label ?? ""}
    </button>
  );
}

const ENTRY_FILTER: AutocallEntryFilter = {
  fields: [{ key: "02상호명", label: "상호명", type: "title" }],
  getOptions: () => [],
  narrow,
  Select: FakeSelect,
};

function makeState(over: Partial<AutocallScreenState> = {}): AutocallScreenState {
  return {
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
    ...over,
  };
}

const STAFF = [
  { userId: "u1", userName: "테스트 직원", hasDevice: true, filters: [contains("다")], updatedAt: "2026-11-30T01:00:00.000Z", updatedByName: "테스트 관리자", callable: null },
  { userId: "u2", userName: "필터 없음 직원", hasDevice: true, filters: [], updatedAt: null, updatedByName: "", callable: null },
  { userId: "u3", userName: "필터 모름 직원", hasDevice: false, filters: null, updatedAt: null, updatedByName: "", callable: null },
];

interface Call {
  url: string;
  method: string;
  body: unknown;
}

let container: HTMLDivElement;
let root: Root;
let calls: Call[];
let state: AutocallScreenState;
// 서버가 볼 수 있는 줄로 추린 뒤의 개수 — null 이면 보낸 줄 수 그대로
let serverCount: number | null;
const holder: { api: UseAutocall | null } = { api: null };

const reply = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);

function entryIdsOf(body: unknown): string[] {
  if (typeof body !== "object" || body === null || !("entryIds" in body) || !Array.isArray(body.entryIds)) return [];
  return body.entryIds.filter((v): v is string => typeof v === "string");
}

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? "GET";
  const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
  calls.push({ url, method, body });
  const path = url.split("?")[0];
  if (path === "/api/autocall/state") return reply({ success: true, data: state });
  if (path === "/api/autocall/preview") {
    const count = serverCount ?? entryIdsOf(body).length;
    return reply({ success: true, data: { total: count, callable: count, skipped: {}, targetTotal: count } });
  }
  if (path === "/api/autocall/runs") return reply({ success: true, data: {} });
  if (path === "/api/autocall/settings" && method === "GET") return reply({ success: true, data: { staff: STAFF } });
  if (path === "/api/autocall/settings" && method === "PUT") return reply({ success: true, data: state.settings });
  if (path === "/api/autocall/settings" && method === "PATCH") {
    return reply({ success: true, data: { userId: "me", filters: [], updatedAt: "2026-11-30T01:00:00.000Z", updatedByName: "테스트 직원" } });
  }
  return reply({ success: false, error: { code: "NOT_FOUND", message: "이 시험에서는 없는 주소입니다." } });
}

const callsTo = (method: string, path: string): Call[] => calls.filter((c) => c.method === method && c.url.split("?")[0] === path);

const sleep = (ms: number) =>
  act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
  });

async function until(check: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    if (check()) return;
    await sleep(50);
  }
  throw new Error(`기다리던 일이 일어나지 않았습니다: ${what}`);
}

const findButton = (text: string): HTMLButtonElement | undefined =>
  Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === text);
const bodyText = () => container.textContent ?? "";
const dialogText = () => container.querySelector('[role="dialog"]')?.textContent ?? "";

// 단추가 뜰 때까지 기다렸다 돌려준다
async function waitFor(text: string): Promise<HTMLButtonElement> {
  await until(() => findButton(text) !== undefined, `「${text}」 단추`);
  const found = findButton(text);
  if (found === undefined) throw new Error(`「${text}」 단추가 뜨지 않았습니다`);
  return found;
}

async function click(button: HTMLButtonElement | undefined): Promise<void> {
  if (button === undefined) throw new Error("누를 단추가 없습니다");
  await act(async () => {
    button.click();
  });
}

function mount(props: Pick<Parameters<typeof AutocallWorkspace>[0], "entryFilter" | "renderSettings" | "stateScreen"> = {}) {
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
        entryFilter={props.entryFilter}
        renderSettings={props.renderSettings}
        stateScreen={props.stateScreen}
      />,
    );
  });
}

// 앱이 renderSettings 로 훅 값을 받아 가는 길을 빌려, 막대에 없는 동작(start·저장 함수)을 직접 부른다
const takeApi: NonNullable<Parameters<typeof AutocallWorkspace>[0]["renderSettings"]> = ({ api }) => {
  holder.api = api;
  return null;
};

async function startViaApi(): Promise<Reply<unknown>> {
  await click(findButton("설정"));
  const api = holder.api;
  if (api === null) throw new Error("훅 값을 받지 못했습니다");
  let result: Reply<unknown> = { ok: false, message: "" };
  await act(async () => {
    result = await api.start();
  });
  return result;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  calls = [];
  serverCount = null;
  state = makeState();
  holder.api = null;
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

describe("줄 모드 + entryFilter — 걸 줄", () => {
  it("조건이 없으면 표에 보이는 줄 전부를 미리 세고, 시작도 그 줄로 보낸다", async () => {
    await mount({ entryFilter: ENTRY_FILTER });
    await until(() => bodyText().includes("4개 걸 수 있음"), "미리 세기 4개");
    expect(callsTo("POST", "/api/autocall/preview").map((c) => entryIdsOf(c.body))).toEqual([["e1", "e2", "e3", "e4"]]);

    await click(findButton("오토콜 시작"));
    const starts = callsTo("POST", "/api/autocall/runs");
    expect(starts).toHaveLength(1);
    expect(starts[0].body).toEqual({ entryIds: ["e1", "e2", "e3", "e4"], label: "시험 목록" });
  });

  it("내 필터가 있으면 그 조건에 맞는 줄만 미리 세고 건다", async () => {
    state = makeState({ myFilter: { filters: [contains("다")], updatedAt: null, updatedByName: "" } });
    await mount({ entryFilter: ENTRY_FILTER });
    await until(() => bodyText().includes("2개 걸 수 있음"), "미리 세기 2개");
    expect(callsTo("POST", "/api/autocall/preview").map((c) => entryIdsOf(c.body))).toEqual([["e2", "e3"]]);

    await click(findButton("오토콜 시작"));
    expect(callsTo("POST", "/api/autocall/runs")[0].body).toEqual({ entryIds: ["e2", "e3"], label: "시험 목록" });
  });

  it("관리자 대상 조건과 내 필터를 함께 건다", async () => {
    state = makeState({
      settings: { ...makeState().settings, targetFilters: [contains("가")] },
      myFilter: { filters: [contains("다")], updatedAt: null, updatedByName: "" },
    });
    await mount({ entryFilter: ENTRY_FILTER });
    await until(() => bodyText().includes("1개 걸 수 있음"), "미리 세기 1개");
    expect(callsTo("POST", "/api/autocall/preview").map((c) => entryIdsOf(c.body))).toEqual([["e2"]]);
  });

  it("조건에 맞는 줄이 하나도 없으면 미리 세지 않고, 막대 글로 알리고, 시작을 막는다", async () => {
    state = makeState({ myFilter: { filters: [contains("없는말")], updatedAt: null, updatedByName: "" } });
    await mount({ entryFilter: ENTRY_FILTER, renderSettings: takeApi });
    await until(() => findButton("오토콜 시작") !== undefined, "막대");
    expect(bodyText()).toContain("조건에 맞는 줄이 없습니다. 설정에서 조건을 바꿔 주세요");
    expect(findButton("오토콜 시작")?.disabled).toBe(true);
    // 미리 세기를 기다리는 시간(0.8초)보다 길게 두고도 요청이 없어야 한다
    await sleep(1100);
    expect(callsTo("POST", "/api/autocall/preview")).toEqual([]);

    // 막대를 거치지 않고 훅의 start 를 바로 불러도 서버에 보내지 않는다
    const result = await startViaApi();
    expect(result).toEqual({ ok: false, message: "조건에 맞는 줄이 없습니다. 설정에서 조건을 바꿔 주세요." });
    expect(callsTo("POST", "/api/autocall/runs")).toEqual([]);
  });

  it("표에 줄이 원래 없으면 「조건에 맞는 줄이 없습니다」가 아니라 기존 안내다", async () => {
    await act(async () => {
      root.render(
        <AutocallWorkspace
          source={{ kind: "entries", entryIds: [], label: "시험 목록" }}
          label="시험 목록"
          listNoun="목록"
          selectedEntryId={null}
          hasEntry={hasNoEntry}
          onOpenEntry={noop}
          onResultSaved={noop}
          panelOffsetClassName=""
          entryFilter={ENTRY_FILTER}
        />,
      );
    });
    await until(() => findButton("오토콜 시작") !== undefined, "막대");
    expect(bodyText()).toContain("이 목록에는 지금 걸 수 있는 번호가 없습니다");
    expect(bodyText()).not.toContain("조건에 맞는 줄이 없습니다");
  });

  it("내 필터를 비웠으면 막대에 「내 필터 0개」가 보인다(0.8.3)", async () => {
    await mount({ entryFilter: ENTRY_FILTER });
    await until(() => findButton("오토콜 시작") !== undefined, "막대");
    expect(bodyText()).toContain("내 필터 0개");
  });

  it("필터 도구(entryFilter)가 없는 보기 전용 화면은 「내 필터 0개」를 보이지 않는다(0.8.3)", async () => {
    await mount();
    await until(() => findButton("오토콜 시작") !== undefined, "막대");
    expect(bodyText()).not.toContain("내 필터");
  });

  // 0.9.47 — 이 화면은 화면의 줄 그대로 건다. 다른 화면(1차 DB)에서 정한 조건 수를 적으면 걸리지 않는 조건이 걸린 것처럼 보인다
  it("필터 도구가 없는 줄 모드는 걸지 않는 조건의 수를 막대에 적지 않고, 화면의 줄을 모두 센다(0.9.47)", async () => {
    const mine = [contains("가")];
    state = makeState({
      settings: { ...makeState().settings, targetFilters: [contains("나")] },
      myFilter: { filters: mine, updatedAt: null, updatedByName: "" },
    });
    await mount();
    await until(() => bodyText().includes("4개 걸 수 있음"), "미리 세기 4개");
    expect(bodyText()).toContain("시험 목록 목록");
    expect(bodyText()).not.toContain("대상 조건");
    expect(bodyText()).not.toContain("내 필터");
    expect(callsTo("POST", "/api/autocall/preview").map((c) => entryIdsOf(c.body))).toEqual([[...ENTRY_IDS]]);
  });

  it("필터 도구가 없는 줄 모드에서 걸 줄이 0개여도 걸지 않는 대상 조건 탓으로 적지 않는다(0.9.47)", async () => {
    state = makeState({ settings: { ...makeState().settings, targetFilters: [contains("나")] } });
    serverCount = 0;
    await mount();
    await until(() => bodyText().includes("이 목록에는 지금 걸 수 있는 번호가 없습니다"), "0개 안내");
    expect(bodyText()).not.toContain("대상 조건");
    expect(findButton("오토콜 시작")?.disabled).toBe(true);
  });

  // 0.9.47 — ERP 는 한 직원이 두 화면에서 다른 규칙으로 건다. 서버가 화면에 맞는 규칙을 싣도록 이름을 보낸다
  it("화면 이름(stateScreen)을 주면 상태를 읽을 때마다 그 이름을 붙이고, 다른 주소에는 붙이지 않는다(0.9.47)", async () => {
    await mount({ stateScreen: "report-inquiry" });
    await until(() => findButton("오토콜 시작") !== undefined, "막대");
    await until(() => callsTo("POST", "/api/autocall/preview").length > 0, "미리 세기");
    const urls = calls.map((c) => c.url);
    expect(urls.filter((u) => u.startsWith("/api/autocall/state"))).not.toEqual([]);
    expect(urls.filter((u) => u.startsWith("/api/autocall/state") && u !== "/api/autocall/state?screen=report-inquiry")).toEqual([]);
    expect(urls.filter((u) => !u.startsWith("/api/autocall/state") && u.includes("screen="))).toEqual([]);
  });

  it("화면 이름을 안 주면 상태 주소가 옛 판과 글자까지 같다(0.9.47)", async () => {
    await mount();
    await until(() => findButton("오토콜 시작") !== undefined, "막대");
    const urls = calls.map((c) => c.url).filter((u) => u.startsWith("/api/autocall/state"));
    expect(new Set(urls)).toEqual(new Set(["/api/autocall/state"]));
  });

  it("화면 이름이 바뀌면 새 이름으로 바로 다시 읽는다(0.9.47)", async () => {
    await mount({ stateScreen: "report-inquiry" });
    await until(() => findButton("오토콜 시작") !== undefined, "막대");
    await mount({ stateScreen: "other screen" });
    await until(() => calls.some((c) => c.url === "/api/autocall/state?screen=other%20screen"), "새 이름으로 읽기");
    expect(calls.filter((c) => c.url.startsWith("/api/autocall/state")).at(-1)?.url).toBe("/api/autocall/state?screen=other%20screen");
  });

  it("필터 도구가 있으면 거는 조건의 수를 그대로 적는다", async () => {
    state = makeState({
      settings: { ...makeState().settings, targetFilters: [contains("가")] },
      myFilter: { filters: [contains("다")], updatedAt: null, updatedByName: "" },
    });
    await mount({ entryFilter: ENTRY_FILTER });
    await until(() => findButton("오토콜 시작") !== undefined, "막대");
    expect(bodyText()).toContain("시험 목록 목록 · 내 필터 1개 · 대상 조건 1개");
  });

  it("내 필터를 읽지 못했으면 시작을 막는다(서버에 보내지 않는다)", async () => {
    state = makeState({ myFilter: { filters: null, updatedAt: null, updatedByName: "" } });
    await mount({ entryFilter: ENTRY_FILTER, renderSettings: takeApi });
    await until(() => findButton("오토콜 시작") !== undefined, "막대");
    expect(findButton("오토콜 시작")?.disabled).toBe(true);
    // 읽지 못한 필터를 「0개」라고 하지 않는다
    expect(bodyText()).not.toContain("내 필터");
    const result = await startViaApi();
    expect(result).toEqual({ ok: false, message: "내 오토콜 필터를 읽지 못했습니다. 설정에서 다시 저장해 주세요." });
    expect(callsTo("POST", "/api/autocall/runs")).toEqual([]);
  });
});

describe("줄 모드 + entryFilter — 「설정」 단추", () => {
  it("관리자: 공용 설정 창이 뜨고 직원 표의 「표에서 맞는 줄」은 대상 조건까지 걸어 센다", async () => {
    state = makeState({ canEditSettings: true, settings: { ...makeState().settings, targetFilters: [contains("가")] } });
    await mount({ entryFilter: ENTRY_FILTER });
    await click(await waitFor("설정"));
    await until(() => container.querySelectorAll("tbody tr").length === STAFF.length, "직원 표");

    const text = dialogText();
    expect(text).toContain("관리자만 바꿀 수 있습니다");
    expect(text).toContain("직원별 오토콜 필터");
    expect(text).toContain("지금 표에 보이는 줄 가운데 이 조건에도 맞는 번호만 겁니다");
    expect(text).not.toContain("걸지 않는 1차 DB 진행상태");
    expect([...container.querySelectorAll("thead th")].map((th) => th.textContent?.trim())).toContain("표에서 맞는 줄");

    // 직원 목록은 목록 번호 없이 읽는다
    const reads = callsTo("GET", "/api/autocall/settings");
    expect(reads).toHaveLength(1);
    expect(reads[0].url).toBe("/api/autocall/settings");

    // 대상 조건(가) + 그 직원 필터: 다 → e2 하나 / 필터 없음 → e1·e2 / 필터를 못 읽음 → —
    const counts = [...container.querySelectorAll("tbody tr")].map((row) => row.querySelectorAll("td")[2]?.textContent?.trim());
    expect(counts).toEqual(["1", "2", "—"]);
  });

  it("관리자: 「설정 저장」은 진행상태 제외 칸 없이 PUT 한다", async () => {
    state = makeState({ canEditSettings: true });
    await mount({ entryFilter: ENTRY_FILTER });
    await click(await waitFor("설정"));
    await click(await waitFor("설정 저장"));
    const puts = callsTo("PUT", "/api/autocall/settings");
    expect(puts).toHaveLength(1);
    // 창을 열 때 본 값(expected)도 같은 꼴로 같이 간다
    const saved = { ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, targetFilters: [] };
    expect(puts[0].body).toEqual({ ...saved, expected: saved });
  });

  it("직원: 규칙은 읽기만 하고 내 필터만 고친다 — 저장하면 PATCH {filters}", async () => {
    await mount({ entryFilter: ENTRY_FILTER });
    await click(await waitFor("설정"));
    const text = dialogText();
    expect(text).toContain("내 오토콜에 걸 번호를 고릅니다 · 바꾼 값은 다음에 시작할 때부터 따릅니다");
    expect(text).toContain("안 받으면 끊는 시간");
    expect(text).not.toContain("직원별 오토콜 필터");
    expect(findButton("설정 저장")).toBeUndefined();
    // 직원 창은 직원 목록을 읽지 않는다
    expect(callsTo("GET", "/api/autocall/settings")).toEqual([]);

    await click(findButton("내 필터 저장"));
    const patches = callsTo("PATCH", "/api/autocall/settings");
    expect(patches).toHaveLength(1);
    // 창을 열 때 본 내 필터(없음)가 expected 로 같이 간다
    expect(patches[0].body).toEqual({ filters: [], expected: [] });
    // 저장이 성공하면 직원 창은 저절로 닫힌다
    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(0);
  });

  it("renderSettings 를 함께 주면 앱의 창이 먼저다", async () => {
    state = makeState({ canEditSettings: true });
    await mount({
      entryFilter: ENTRY_FILTER,
      renderSettings: () => <div data-app-settings="">앱이 그린 설정 창</div>,
    });
    await click(await waitFor("설정"));
    expect(bodyText()).toContain("앱이 그린 설정 창");
    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(0);
    expect(callsTo("GET", "/api/autocall/settings")).toEqual([]);
  });
});

describe("줄 모드, entryFilter 없음 — 0.3.0 그대로", () => {
  it("「설정」은 보기 전용 창이고, 설정·필터 저장은 서버를 부르지 않고 막힌다", async () => {
    state = makeState({ canEditSettings: true });
    await mount({ renderSettings: undefined });
    await click(await waitFor("설정"));
    expect(dialogText()).toContain("이 규칙은 관리자만 바꿀 수 있습니다.");
    expect(dialogText()).not.toContain("직원별 오토콜 필터");
    expect(findButton("설정 저장")).toBeUndefined();
    expect(calls.filter((c) => c.url.startsWith("/api/autocall/settings"))).toEqual([]);
  });

  it("훅의 저장 함수도 막힌다", async () => {
    await mount({ renderSettings: takeApi });
    await click(await waitFor("설정"));
    const api = holder.api;
    if (api === null) throw new Error("훅 값을 받지 못했습니다");
    const results: Reply<unknown>[] = [];
    await act(async () => {
      results.push(await api.saveMyFilter([contains("다")]));
      results.push(await api.saveStaffFilter("u1", []));
      results.push(await api.loadStaffFilters());
    });
    expect(results.map((r) => r.ok)).toEqual([false, false, false]);
    expect(calls.filter((c) => c.url.startsWith("/api/autocall/settings"))).toEqual([]);
  });

  it("조건을 넘겨도 걸 줄은 표에 보이는 줄 그대로다(줄을 좁히지 않는다)", async () => {
    state = makeState({ myFilter: { filters: [contains("다")], updatedAt: null, updatedByName: "" } });
    await mount();
    await until(() => bodyText().includes("4개 걸 수 있음"), "미리 세기 4개");
    expect(callsTo("POST", "/api/autocall/preview").map((c) => entryIdsOf(c.body))).toEqual([["e1", "e2", "e3", "e4"]]);
  });
});
