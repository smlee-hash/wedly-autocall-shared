// @vitest-environment jsdom
// 저장 충돌(expected·409)과 저장 직후 상태 다시 읽기 실패 — 메모리 가짜 서버로 설정 창·훅을 실제로 돌려 본다.
// 가짜 서버는 설정·내 필터·직원 필터를 메모리에 들고, 저장 요청의 expected 가 지금 저장값과 다르면 409(SETTINGS_CONFLICT)를 준다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { FilterCondition } from "@wedly/ui-shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AutocallSettings, StaffFilterRow } from "../rules";
import type { AutocallSelectProps } from "../settings/types";
import { AutocallWorkspace, type AutocallEntryFilter } from "./AutocallWorkspace";
import type { AutocallScreenState } from "./autocall-view";
import type { Reply, SavedStaffFilter, UseAutocall } from "./use-autocall";

const NAMES: Record<string, string> = { e1: "가나병원", e2: "가다병원", e3: "나다의원", e4: "라마약국" };
const ENTRY_IDS: readonly string[] = ["e1", "e2", "e3", "e4"];
const noop = () => undefined;
const hasNoEntry = () => false;

const CONFLICT_MESSAGE = "그 사이 다른 곳에서 먼저 바뀌었습니다. 창을 닫고 다시 열어 최신 값을 확인해 주세요.";
const REREAD_MESSAGE = "바뀐 필터를 다시 읽는 중입니다. 잠시 뒤 다시 눌러 주세요";

const contains = (value: string): FilterCondition => ({ field: "02상호명", operator: "contains", value });
const without = (value: string): FilterCondition => ({ field: "02상호명", operator: "not_contains", value });

// 앱의 화면 필터 대역 — 「포함」은 상호명에 글자가 들어 있는 줄, 「포함하지 않음」은 들어 있지 않은 줄만 남긴다
const matches = (name: string, c: FilterCondition): boolean =>
  typeof c.value === "string" && (c.operator === "not_contains" ? !name.includes(c.value) : name.includes(c.value));
const narrow = vi.fn((conditions: FilterCondition[]): string[] => ENTRY_IDS.filter((id) => conditions.every((c) => matches(NAMES[id], c))));

// 고른 값을 단추 글자로 보이고, 누르면 다음 값으로 넘어가는 고르기 칸 대역
function FakeSelect({ id, value, options, onChange, disabled }: AutocallSelectProps) {
  const index = options.findIndex((o) => o.value === value);
  const next = options[(index + 1) % options.length];
  return (
    <button type="button" id={id} aria-haspopup="listbox" disabled={disabled} onClick={() => onChange(next.value)}>
      {options[index]?.label ?? ""}
    </button>
  );
}

const ENTRY_FILTER: AutocallEntryFilter = {
  fields: [{ key: "02상호명", label: "상호명", type: "title" }],
  getOptions: () => [],
  narrow,
  Select: FakeSelect,
};

// ── 가짜 서버 ──

interface FakeServer {
  settings: AutocallSettings;
  /** 이 직원의 내 필터 — null 이면 저장값을 읽지 못한 것 */
  myFilter: FilterCondition[] | null;
  staff: StaffFilterRow[];
  canEdit: boolean;
  /** true 면 상태 읽기(GET /api/autocall/state)가 실패한다 */
  failState: boolean;
  /** true 면 다음 상태 읽기는 답이 서버에서 만들어진 채로 release 를 부를 때까지 멈춘다(그 답은 읽기를 보낸 때의 값이다) */
  holdNextRead: boolean;
  release: (() => void) | null;
}

const STAFF_ROWS: StaffFilterRow[] = [
  { userId: "u1", userName: "테스트 직원", hasDevice: true, filters: [contains("다")], updatedAt: "2026-11-30T01:00:00.000Z", updatedByName: "테스트 관리자", callable: null },
  { userId: "u3", userName: "필터 모름 직원", hasDevice: false, filters: null, updatedAt: null, updatedByName: "", callable: null },
];

const BASE_SETTINGS: AutocallSettings = {
  ringTimeoutSec: 25,
  retryMax: 2,
  retryGapDays: 1,
  hours: { start: "09:00", end: "19:00" },
  excludeStatuses: [],
  targetFilters: [],
};

function makeServer(): FakeServer {
  return {
    settings: structuredClone(BASE_SETTINGS),
    myFilter: [],
    staff: structuredClone(STAFF_ROWS),
    canEdit: false,
    failState: false,
    holdNextRead: false,
    release: null,
  };
}

function buildState(server: FakeServer): AutocallScreenState {
  return {
    device: { model: "SM-M536S", appVersion: "1.3.0", dialerRole: true, lastSeenAt: "2026-11-18T00:59:57.000Z", online: true },
    run: null,
    current: null,
    pendingResult: null,
    today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
    settings: structuredClone(server.settings),
    withinHours: true,
    lists: [],
    lastStop: null,
    serverNow: "2026-11-18T01:00:00.000Z",
    canEditSettings: server.canEdit,
    statusOptions: [],
    myFilter: { filters: structuredClone(server.myFilter), updatedAt: null, updatedByName: "" },
  };
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : {};
}

// 키 순서와 상관없이 같은 값인지 비교하는 글자
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (typeof v === "object" && v !== null) {
    const entries = Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, x]) => `${JSON.stringify(k)}:${canon(x)}`).join(",")}}`;
  }
  return String(JSON.stringify(v));
}

interface Call {
  url: string;
  method: string;
  body: unknown;
}

let container: HTMLDivElement;
let root: Root;
let calls: Call[];
let server: FakeServer;
const holder: { api: UseAutocall | null } = { api: null };

const reply = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);
const conflict = () => reply({ success: false, error: { code: "SETTINGS_CONFLICT", message: CONFLICT_MESSAGE } });

function entryIdsOf(body: unknown): string[] {
  const ids = asRecord(body).entryIds;
  return Array.isArray(ids) ? ids.filter((v): v is string => typeof v === "string") : [];
}

function handleSettings(method: string, body: unknown): Promise<Response> {
  if (method === "GET") return reply({ success: true, data: { staff: server.staff } });
  const b = asRecord(body);
  if (method === "PUT") {
    if ("expected" in b) {
      const current = new Map(Object.entries(server.settings));
      const stale = Object.entries(asRecord(b.expected)).some(([key, value]) => canon(value) !== canon(current.get(key)));
      if (stale) return conflict();
    }
    Object.assign(server.settings, Object.fromEntries(Object.entries(b).filter(([key]) => key !== "expected")));
    return reply({ success: true, data: server.settings });
  }
  // PATCH — userId 가 없으면 내 필터, 있으면 그 직원 줄
  const userId = typeof b.userId === "string" ? b.userId : null;
  const row = userId === null ? null : server.staff.find((r) => r.userId === userId);
  const current = row === undefined || row === null ? server.myFilter : row.filters;
  if ("expected" in b && canon(b.expected) !== canon(current)) return conflict();
  const filters: FilterCondition[] = Array.isArray(b.filters) ? b.filters : [];
  if (row === undefined || row === null) server.myFilter = filters;
  else row.filters = filters;
  return reply({ success: true, data: { userId: userId ?? "me", filters, updatedAt: "2026-11-30T02:00:00.000Z", updatedByName: "테스트 직원" } });
}

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? "GET";
  const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
  calls.push({ url, method, body });
  const path = url.split("?")[0];
  if (path === "/api/autocall/state") {
    if (server.failState) return reply({ success: false, error: { code: "BOOM", message: "잠시 뒤에 다시 해 주세요." } });
    const answer = reply({ success: true, data: buildState(server) });
    if (!server.holdNextRead) return answer;
    server.holdNextRead = false;
    return new Promise<Response>((resolve) => {
      server.release = () => resolve(answer);
    });
  }
  if (path === "/api/autocall/preview") {
    const count = entryIdsOf(body).length;
    return reply({ success: true, data: { total: count, callable: count, skipped: {}, targetTotal: count } });
  }
  if (path === "/api/autocall/runs") return reply({ success: true, data: {} });
  if (path === "/api/autocall/settings") return handleSettings(method, body);
  return reply({ success: false, error: { code: "NOT_FOUND", message: "이 시험에서는 없는 주소입니다." } });
}

const callsTo = (method: string, path: string): Call[] => calls.filter((c) => c.method === method && c.url.split("?")[0] === path);
const putCalls = () => callsTo("PUT", "/api/autocall/settings");
const patchCalls = () => callsTo("PATCH", "/api/autocall/settings");
const bodyOf = (call: Call | undefined): Record<string, unknown> => asRecord(call?.body);

// ── 화면 도우미 ──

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
const dialogs = () => Array.from(container.querySelectorAll('[role="dialog"]'));

async function waitFor(text: string): Promise<HTMLButtonElement> {
  await until(() => findButton(text) !== undefined, `「${text}」 단추`);
  const found = findButton(text);
  if (found === undefined) throw new Error(`「${text}」 단추가 뜨지 않았습니다`);
  return found;
}

async function click(button: Element | null | undefined): Promise<void> {
  if (!(button instanceof HTMLElement)) throw new Error("누를 단추가 없습니다");
  await act(async () => {
    button.click();
  });
}

async function typeValue(input: HTMLInputElement, value: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

// 펼친 조건 창(FilterBar 의 고르기 창)의 고르기 칸을 라벨 글자로 찾아 값을 바꾼다
async function pickNative(labelText: string, value: string): Promise<void> {
  const label = Array.from(container.querySelectorAll("label")).find((l) => l.textContent?.trim() === labelText);
  const select = label?.nextElementSibling;
  if (!(select instanceof HTMLSelectElement)) throw new Error(`「${labelText}」 고르기 칸을 찾지 못했습니다`);
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

// 설정 창에서 「필터」 단추로 조건을 하나 더해 「상호명 · 포함하지 않음 · 낱말」로 채운다
async function addWord(word: string): Promise<void> {
  await click(findButton("필터"));
  await pickNative("칸", "02상호명");
  await pickNative("조건", "not_contains");
  const input = container.querySelector<HTMLInputElement>('input[placeholder="값 입력"]');
  if (input === null) throw new Error("값 입력칸이 없습니다");
  await typeValue(input, word);
}

// 라벨 글자로 고르기 칸 단추를 찾는다 — 누를 때마다 다음 값으로 넘어간다
function selectOf(labelText: string): HTMLButtonElement {
  const label = Array.from(container.querySelectorAll("label")).find((l) => l.textContent?.trim() === labelText);
  const el = label === undefined ? null : document.getElementById(label.htmlFor);
  if (!(el instanceof HTMLButtonElement)) throw new Error(`「${labelText}」 칸을 찾지 못했습니다`);
  return el;
}

const closeDialog = () => click(container.querySelector('button[aria-label="닫기"]'));
const openSettings = async () => click(await waitFor("설정"));
const mySaveButton = () => findButton("내 필터 저장") ?? findButton("저장했습니다");
const settingsSaveButton = () => findButton("설정 저장") ?? findButton("저장했습니다");

function mount(props: { renderSettings?: Parameters<typeof AutocallWorkspace>[0]["renderSettings"] } = {}) {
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
        entryFilter={ENTRY_FILTER}
        renderSettings={props.renderSettings}
      />,
    );
  });
}

// 앱이 renderSettings 로 훅 값을 받아 가는 길을 빌려, 막대에 없는 동작(저장·시작·다시 읽기)을 직접 부른다
const takeApi: NonNullable<Parameters<typeof AutocallWorkspace>[0]["renderSettings"]> = ({ api }) => {
  holder.api = api;
  return null;
};

function currentApi(): UseAutocall {
  if (holder.api === null) throw new Error("훅 값을 받지 못했습니다");
  return holder.api;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  calls = [];
  server = makeServer();
  holder.api = null;
  narrow.mockClear();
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

// ── 결함 1 — 두 사람이 동시에 고치면 앞사람 저장이 사라지던 것 ──

describe("설정 저장 — 창을 열 때 본 값(expected)을 같이 보낸다", () => {
  it("관리자: PUT 에 expected(연 값)가 실리고, 성공 뒤 두 번째 저장의 expected 는 첫 응답 값이다", async () => {
    server.canEdit = true;
    await mount();
    await openSettings();

    // 끊는 시간 25초 → 30초
    await click(selectOf("안 받으면 끊는 시간"));
    await click(settingsSaveButton());
    await waitFor("저장했습니다");
    expect(putCalls()).toHaveLength(1);
    const first = bodyOf(putCalls()[0]);
    expect(first.ringTimeoutSec).toBe(30);
    // 줄 모드는 진행상태 제외 칸을 보내지 않는다 — 연 값(expected)도 같은 꼴
    expect(first.expected).toEqual({ ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, targetFilters: [] });

    // 두 번째 저장 — 이번에는 다시 걸기 횟수만 바꾼다. 연 값은 첫 응답(30초)이다
    await click(selectOf("부재 번호 먼저 다시 걸기"));
    await click(settingsSaveButton());
    await until(() => putCalls().length === 2, "두 번째 PUT");
    const second = bodyOf(putCalls()[1]);
    expect(second.ringTimeoutSec).toBe(30);
    expect(second.retryMax).not.toBe(2);
    expect(second.expected).toEqual({ ringTimeoutSec: 30, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, targetFilters: [] });
  });

  it("관리자: 그사이 다른 곳에서 바뀌었으면 409 글만 보이고, 창을 닫고 다시 열면 최신 값으로 저장된다", async () => {
    server.canEdit = true;
    await mount();
    await openSettings();
    // 다른 관리자가 먼저 50초로 저장했다
    server.settings.ringTimeoutSec = 50;

    await click(selectOf("부재 번호 먼저 다시 걸기"));
    await click(settingsSaveButton());
    await until(() => dialogText().includes(CONFLICT_MESSAGE), "409 글");
    expect(findButton("저장했습니다")).toBeUndefined();
    expect(server.settings.retryMax).toBe(2);
    expect(server.settings.ringTimeoutSec).toBe(50);

    // 닫았다 열면 최신 값(50초)으로 새 편집본·새 연 값이 만들어진다
    await closeDialog();
    await openSettings();
    expect(selectOf("안 받으면 끊는 시간").textContent).toBe("50초");
    expect(dialogText()).not.toContain(CONFLICT_MESSAGE);
    await click(selectOf("부재 번호 먼저 다시 걸기"));
    await click(settingsSaveButton());
    await waitFor("저장했습니다");
    expect(putCalls()).toHaveLength(2);
    expect(bodyOf(putCalls()[1]).ringTimeoutSec).toBe(50);
    expect(asRecord(bodyOf(putCalls()[1]).expected).ringTimeoutSec).toBe(50);
    expect(server.settings.retryMax).not.toBe(2);
  });

  it("내 필터: PATCH 에 expected(연 값)가 실리고, 성공 뒤 다음 expected 는 응답 filters 다", async () => {
    await mount();
    await openSettings();

    await addWord("약국");
    await click(mySaveButton());
    // 직원 창은 저장이 성공하면 닫힌다(「저장했습니다」는 보이지 않는다)
    await until(() => dialogs().length === 0, "저장 뒤 창 닫힘");
    expect(patchCalls()).toHaveLength(1);
    const first = bodyOf(patchCalls()[0]);
    expect(first.expected).toEqual([]);
    expect(first.filters).toEqual([without("약국")]);

    // 두 번째 저장은 창을 다시 열어서 한다 — 열린 값은 첫 응답 값(약국)이다
    await openSettings();
    await addWord("학원");
    await click(mySaveButton());
    await until(() => patchCalls().length === 2, "두 번째 PATCH");
    const second = bodyOf(patchCalls()[1]);
    expect(second.expected).toEqual([without("약국")]);
    expect(second.filters).toEqual([without("약국"), without("학원")]);
  });

  it("내 필터: 저장값을 못 읽은 채 열었으면 expected: null 이 실린다", async () => {
    server.myFilter = null;
    await mount();
    await openSettings();
    await click(mySaveButton());
    await until(() => dialogs().length === 0, "저장 뒤 창 닫힘");
    expect(patchCalls()).toHaveLength(1);
    const sent = bodyOf(patchCalls()[0]);
    expect(sent.filters).toEqual([]);
    expect("expected" in sent).toBe(true);
    expect(sent.expected).toBeNull();
  });

  it("내 필터: 그사이 바뀌었으면 409 글만 보이고 「저장했습니다」는 없다", async () => {
    await mount();
    await openSettings();
    server.myFilter = [contains("가")];

    await click(mySaveButton());
    await until(() => dialogText().includes(CONFLICT_MESSAGE), "409 글");
    expect(findButton("저장했습니다")).toBeUndefined();
    expect(server.myFilter).toEqual([contains("가")]);
  });

  it("관리자 직원 필터: 줄을 열 때 본 필터가 expected 다 — 못 읽은 줄은 null, 그사이 바뀌었으면 409", async () => {
    server.canEdit = true;
    await mount();
    await openSettings();
    await until(() => container.querySelectorAll("tbody tr").length === STAFF_ROWS.length, "직원 표");
    const rowOf = (name: string) => Array.from(container.querySelectorAll("tbody tr")).find((tr) => tr.textContent?.includes(name));

    await click(rowOf("필터 모름 직원"));
    await click(findButton("필터 저장"));
    await until(() => patchCalls().length === 1, "첫 PATCH");
    expect(bodyOf(patchCalls()[0])).toEqual({ userId: "u3", filters: [], expected: null });

    await click(rowOf("테스트 직원"));
    server.staff[0].filters = [];
    await click(findButton("필터 저장"));
    await until(() => dialogText().includes(CONFLICT_MESSAGE), "409 글");
    expect(patchCalls()).toHaveLength(2);
    expect(bodyOf(patchCalls()[1])).toEqual({ userId: "u1", filters: [contains("다")], expected: [contains("다")] });
    expect(server.staff[0].filters).toEqual([]);
  });
});

// ── 결함 2 — 저장 직후 상태 다시 읽기가 실패하면 옛 필터로 덮어쓰고 옛 필터로 걸던 것 ──

describe("저장 직후 상태 다시 읽기", () => {
  it("내 필터를 저장한 직후 읽기가 실패해도 창을 다시 열면 저장한 조건이 보이고, 시작도 새 조건으로 거른 줄이다", async () => {
    await mount();
    await until(() => bodyText().includes("4개 걸 수 있음"), "미리 세기 4개");
    await openSettings();

    await addWord("약국");
    // 저장은 되지만 바로 뒤 상태 읽기는 실패한다
    server.failState = true;
    await click(mySaveButton());
    // 저장이 성공하면 직원 창은 저절로 닫힌다 — 따로 닫을 필요가 없다
    await until(() => dialogs().length === 0, "저장 뒤 창 닫힘");
    expect(patchCalls()).toHaveLength(1);

    // 시작: 약국 줄(e4)은 빠진다 — narrow 가 저장한 조건으로 불렸다
    await until(() => bodyText().includes("3개 걸 수 있음"), "미리 세기 3개");
    expect(narrow).toHaveBeenCalledWith([without("약국")]);
    await click(findButton("오토콜 시작"));
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(1);
    expect(entryIdsOf(callsTo("POST", "/api/autocall/runs")[0].body)).toEqual(["e1", "e2", "e3"]);

    // 창을 다시 열면 저장한 조건(약국)이 보이고, 학원을 더해 저장하면 둘 다 간다
    await openSettings();
    expect(container.querySelectorAll('button[aria-label="필터 삭제"]')).toHaveLength(1);
    await addWord("학원");
    await click(mySaveButton());
    await until(() => patchCalls().length === 2, "두 번째 PATCH");
    expect(bodyOf(patchCalls()[1]).filters).toEqual([without("약국"), without("학원")]);
    expect(bodyOf(patchCalls()[1]).expected).toEqual([without("약국")]);
  });

  it("저장 전에 출발해 저장 뒤 도착한 상태 읽기(옛 내 필터)는 저장한 값을 덮지 못한다", async () => {
    await mount({ renderSettings: takeApi });
    await openSettings();

    // 저장 전에 읽기를 하나 보낸다 — 답은 그때 서버 값(내 필터 없음)으로 정해지고 멈춰 있다
    server.holdNextRead = true;
    await act(async () => {
      void currentApi().refresh();
    });
    await until(() => server.release !== null, "멈춘 읽기");

    // 저장한다 — 저장 뒤 읽기는 이어서 줄 서 있다
    const pending: { saving: Promise<Reply<SavedStaffFilter>> | null } = { saving: null };
    await act(async () => {
      pending.saving = currentApi().saveMyFilter([without("약국")]);
    });
    await until(() => currentApi().state?.myFilter.filters?.length === 1, "저장 직후 화면 상태");

    // 저장 뒤 읽기는 실패하게 두고, 저장 전에 출발한 옛 답을 이제 도착시킨다
    server.failState = true;
    const release = server.release;
    await act(async () => {
      release?.();
      await pending.saving;
    });
    expect(currentApi().state?.myFilter.filters).toEqual([without("약국")]);
    expect(currentApi().filterCount).toBe(1);
  });

  it("설정 저장 직후 읽기가 실패해도 화면 상태의 설정은 저장한 값이다", async () => {
    server.canEdit = true;
    await mount({ renderSettings: takeApi });
    await openSettings();
    const api = currentApi();
    server.failState = true;
    await act(async () => {
      await api.saveSettings({ ...BASE_SETTINGS, ringTimeoutSec: 30, excludeStatuses: undefined });
    });
    expect(currentApi().state?.settings.ringTimeoutSec).toBe(30);
  });

  it("직원 필터를 저장한 직후 읽기가 실패하면 시작이 막히고, 읽기가 한 번 성공하면 풀린다", async () => {
    server.canEdit = true;
    await mount({ renderSettings: takeApi });
    await openSettings();

    server.failState = true;
    await act(async () => {
      await currentApi().saveStaffFilter("u1", [without("약국")], [contains("다")]);
    });
    expect(patchCalls()).toHaveLength(1);

    const refused: { reply: Reply<unknown> } = { reply: { ok: true, data: null } };
    await act(async () => {
      refused.reply = await currentApi().start();
    });
    expect(refused.reply).toEqual({ ok: false, message: REREAD_MESSAGE });
    expect(callsTo("POST", "/api/autocall/runs")).toEqual([]);

    // 읽기가 한 번 성공하면 풀린다
    server.failState = false;
    await act(async () => {
      await currentApi().refresh();
    });
    const allowed: { reply: Reply<unknown> } = { reply: { ok: false, message: "" } };
    await act(async () => {
      allowed.reply = await currentApi().start();
    });
    expect(allowed.reply.ok).toBe(true);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(1);
  });

  it("다시 읽는 중이라 시작이 거절되면 그 클릭이 상태를 바로 다시 읽는다 — 읽기가 돌아오면 다음 클릭은 시작된다(저절로 풀리길 기다리지 않는다)", async () => {
    server.canEdit = true;
    await mount({ renderSettings: takeApi });
    await openSettings();

    server.failState = true;
    await act(async () => {
      await currentApi().saveStaffFilter("u1", [without("약국")], [contains("다")]);
    });
    const stateReads = () => callsTo("GET", "/api/autocall/state").length;

    // 읽기가 아직 실패하는 중의 클릭 — 거절하면서 읽기를 한 번 다시 보낸다
    const before = stateReads();
    const first: { reply: Reply<unknown> } = { reply: { ok: true, data: null } };
    await act(async () => {
      first.reply = await currentApi().start();
    });
    expect(first.reply).toEqual({ ok: false, message: REREAD_MESSAGE });
    expect(stateReads()).toBe(before + 1);

    // 서버가 돌아온 뒤의 클릭 — 이 클릭은 옛 조건이라 거절이지만, 그 클릭이 보낸 읽기가 성공해 막힘을 푼다(수동 refresh 없이)
    server.failState = false;
    const second: { reply: Reply<unknown> } = { reply: { ok: true, data: null } };
    await act(async () => {
      second.reply = await currentApi().start();
    });
    expect(second.reply).toEqual({ ok: false, message: REREAD_MESSAGE });
    expect(callsTo("POST", "/api/autocall/runs")).toEqual([]);

    const third: { reply: Reply<unknown> } = { reply: { ok: false, message: "" } };
    await act(async () => {
      third.reply = await currentApi().start();
    });
    expect(third.reply.ok).toBe(true);
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(1);
  });

  it("직원 필터 저장이 실패(409)하면 시작을 막지 않는다", async () => {
    server.canEdit = true;
    await mount({ renderSettings: takeApi });
    await openSettings();

    server.failState = true;
    const saved: { reply: Reply<SavedStaffFilter> } = { reply: { ok: false, message: "" } };
    await act(async () => {
      // 연 값이 서버의 지금 값과 달라 409
      saved.reply = await currentApi().saveStaffFilter("u1", [], [contains("가")]);
    });
    // 0.5.1 부터 실패 답에 서버 오류 번호(code)가 함께 실린다(방문접수 빈 칸 답을 읽으려고).
    expect(saved.reply).toEqual({ ok: false, message: CONFLICT_MESSAGE, code: "SETTINGS_CONFLICT" });

    const started: { reply: Reply<unknown> } = { reply: { ok: false, message: "" } };
    await act(async () => {
      started.reply = await currentApi().start();
    });
    expect(started.reply.ok).toBe(true);
  });
});

// ── 통화한 번호 쉬는 기간(cooldownDays)은 0.8.0 에서 없어졌다 — 옛 서버가 실어 줘도 화면은 무시한다 ──

describe("옛 서버의 cooldownDays 는 무시한다(0.8.0)", () => {
  it("상태 응답에 cooldownDays 가 숫자로 와도 안 와도 받아들이고, 다른 칸은 그대로 읽는다", async () => {
    server.canEdit = true;
    Reflect.set(server.settings, "cooldownDays", 30);
    await mount({ renderSettings: takeApi });
    await openSettings();
    expect(currentApi().state?.settings.ringTimeoutSec).toBe(25);
    expect(currentApi().state?.settings.retryGapDays).toBe(1);
  });

  it("cooldownDays 가 엉뚱한 값(글자)이어도 상태 응답을 받아들인다 — 이 칸은 더 읽지 않는다", async () => {
    server.canEdit = true;
    Reflect.set(server.settings, "cooldownDays", "30");
    await mount({ renderSettings: takeApi });
    await openSettings();
    expect(currentApi().state?.settings.ringTimeoutSec).toBe(25);
  });

  it("PUT 몸통과 expected 에 cooldownDays 가 실리지 않는다 — 저장 입력에 남아 있어도 뺀다", async () => {
    server.canEdit = true;
    await mount({ renderSettings: takeApi });
    await openSettings();
    const legacyInput = Object.assign({}, BASE_SETTINGS, { cooldownDays: 60, excludeStatuses: undefined });
    const legacyOpen = Object.assign({}, BASE_SETTINGS, { cooldownDays: 30, excludeStatuses: undefined });
    await act(async () => {
      await currentApi().saveSettings(legacyInput, legacyOpen);
    });
    expect(putCalls()).toHaveLength(1);
    const body = bodyOf(putCalls()[0]);
    expect(body).not.toHaveProperty("cooldownDays");
    expect(asRecord(body.expected)).not.toHaveProperty("cooldownDays");
  });

  it("옛 서버가 저장 응답에 cooldownDays 를 실어 줘도 저장은 성공으로 읽는다", async () => {
    server.canEdit = true;
    Reflect.set(server.settings, "cooldownDays", 30);
    await mount({ renderSettings: takeApi });
    await openSettings();
    const saved: { reply: Reply<AutocallSettings> } = { reply: { ok: false, message: "" } };
    await act(async () => {
      saved.reply = await currentApi().saveSettings({ ...BASE_SETTINGS, excludeStatuses: undefined });
    });
    expect(saved.reply.ok).toBe(true);
    expect(bodyOf(putCalls()[0])).not.toHaveProperty("cooldownDays");
  });
});

// ── 설정 저장 뒤 막대의 「걸 수 있는 번호」 숫자 — 규칙(다시 걸기 간격 등)이 바뀌면 바로 다시 센다 ──

describe("설정 저장 뒤 목록 미리 세기", () => {
  const previewCalls = () => callsTo("POST", "/api/autocall/preview");

  it("설정 저장(PUT)이 성공하면 미리 세기(preview)를 한 번 더 부른다", async () => {
    server.canEdit = true;
    await mount({ renderSettings: takeApi });
    await openSettings();
    await until(() => previewCalls().length === 1, "처음 미리 세기");

    // 다시 걸기 간격 다음 날 → 2일 뒤 — 규칙이 바뀌면 걸 수 있는 번호 수도 바뀐다
    const saved: { reply: Reply<AutocallSettings> } = { reply: { ok: false, message: "" } };
    await act(async () => {
      saved.reply = await currentApi().saveSettings({ ...BASE_SETTINGS, retryGapDays: 2, excludeStatuses: undefined }, { ...BASE_SETTINGS, excludeStatuses: undefined });
    });
    expect(saved.reply.ok).toBe(true);
    expect(putCalls()).toHaveLength(1);
    await until(() => previewCalls().length === 2, "저장 뒤 다시 세기");
  });

  it("설정 저장이 실패(409)하면 미리 세기를 다시 부르지 않는다", async () => {
    server.canEdit = true;
    await mount({ renderSettings: takeApi });
    await openSettings();
    await until(() => previewCalls().length === 1, "처음 미리 세기");

    const saved: { reply: Reply<AutocallSettings> } = { reply: { ok: true, data: BASE_SETTINGS } };
    await act(async () => {
      // 연 값(다시 걸기 간격 3일)이 서버의 지금 값(다음 날)과 달라 409
      saved.reply = await currentApi().saveSettings({ ...BASE_SETTINGS, retryGapDays: 2, excludeStatuses: undefined }, { ...BASE_SETTINGS, retryGapDays: 3, excludeStatuses: undefined });
    });
    expect(saved.reply).toEqual({ ok: false, message: CONFLICT_MESSAGE, code: "SETTINGS_CONFLICT" });
    // 미리 세기 대기(0.8초)보다 길게 기다려도 더 부르지 않는다
    await sleep(1300);
    expect(previewCalls()).toHaveLength(1);
  });
});

// ── 내가 저장하지 않았어도 규칙이 바뀐 상태를 다시 읽으면 숫자가 따라 바뀐다 ──

describe("규칙이 바뀐 상태를 다시 읽었을 때", () => {
  const previewCalls = () => callsTo("POST", "/api/autocall/preview");
  const settingsGets = () => callsTo("GET", "/api/autocall/settings");

  it("다른 관리자가 다시 걸기 간격을 바꿔 상태를 다시 읽으면 미리 세기를 한 번 더 부른다", async () => {
    server.canEdit = true;
    await mount({ renderSettings: takeApi });
    await openSettings();
    await until(() => previewCalls().length === 1, "처음 미리 세기");

    // 다른 관리자가 다음 날 → 2일 뒤로 저장했고, 이 화면은 상태를 다시 읽는다
    server.settings.retryGapDays = 2;
    await act(async () => {
      await currentApi().refresh();
    });
    await until(() => currentApi().state?.settings.retryGapDays === 2, "새 설정이 화면 상태에 들어감");
    await until(() => previewCalls().length === 2, "규칙이 바뀐 뒤 다시 세기");
  });

  it("규칙이 그대로면(제외 진행상태 순서만 달라도) 상태를 다시 읽어도 미리 세기를 다시 부르지 않는다", async () => {
    server.canEdit = true;
    server.settings.excludeStatuses = ["상담중", "계약완료"];
    await mount({ renderSettings: takeApi });
    await openSettings();
    await until(() => previewCalls().length === 1, "처음 미리 세기");

    // 같은 값으로 읽고, 제외 진행상태 순서만 바뀐 값으로 한 번 더 읽는다
    await act(async () => {
      await currentApi().refresh();
    });
    server.settings.excludeStatuses = ["계약완료", "상담중"];
    await act(async () => {
      await currentApi().refresh();
    });
    await until(() => currentApi().state?.settings.excludeStatuses[0] === "계약완료", "순서만 바뀐 설정이 화면 상태에 들어감");
    // 미리 세기 대기(0.8초)보다 길게 기다려도 더 부르지 않는다
    await sleep(1300);
    expect(previewCalls()).toHaveLength(1);
  });

  it("설정 창에서 설정 저장이 성공하면 아래 직원별 필터 표의 목록도 다시 읽는다", async () => {
    server.canEdit = true;
    await mount();
    await openSettings();
    await until(() => settingsGets().length === 1, "직원 표 처음 읽기");

    // 다시 걸기 간격 다음 날 → 2일 뒤(고르기 칸 대역은 누를 때마다 다음 값으로 넘어간다)
    await click(selectOf("다시 걸기 간격"));
    await click(settingsSaveButton());
    await waitFor("저장했습니다");
    expect(putCalls()).toHaveLength(1);
    expect(bodyOf(putCalls()[0]).retryGapDays).toBe(2);
    await until(() => settingsGets().length === 2, "저장 뒤 직원 표 다시 읽기");
  });

  it("설정 창에서 대상 조건만 바꿔 설정 저장이 성공해도 직원별 필터 표의 목록을 다시 읽는다(서버가 대상 조건으로 센다)", async () => {
    server.canEdit = true;
    await mount();
    await openSettings();
    await until(() => settingsGets().length === 1, "직원 표 처음 읽기");

    // 규칙 칸은 그대로 두고 「오토콜 대상 조건」만 하나 더한다
    await addWord("약국");
    await click(settingsSaveButton());
    await waitFor("저장했습니다");
    expect(putCalls()).toHaveLength(1);
    const sent = bodyOf(putCalls()[0]);
    expect(sent.targetFilters).toEqual([without("약국")]);
    expect([sent.retryMax, sent.retryGapDays]).toEqual([2, 1]);
    await until(() => settingsGets().length === 2, "대상 조건 저장 뒤 직원 표 다시 읽기");
  });
});
