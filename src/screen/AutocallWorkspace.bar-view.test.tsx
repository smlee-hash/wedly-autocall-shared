// @vitest-environment jsdom
// 0.7.0 — 앱이 막대 값을 직접 주는 길(barView)과 결과 칸을 직접 그리는 길(renderResult), 줄 모드의 목록 이름(source.list).
// barView 를 주면 앱이 센 값을 쓰고 미리 세기 주소를 부르지 않는다. 서버는 가짜 fetch 로 갈아 끼워 부른 주소·본문을 모아 본다.
// 새 속성을 안 주는 옛 화면이 그대로인지는 기존 시험 파일들이 지킨다 — 여기서는 같은 조건의 대조 한 개만 둔다.
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutocallWorkspace, type AutocallBarView, type AutocallResultSlot } from "./AutocallWorkspace";
import type { AutocallScreenState } from "./autocall-view";
import type { Reply } from "./use-autocall";

const ENTRY_IDS: readonly string[] = ["e1", "e2", "e3"];
const noop = () => undefined;
const hasNoEntry = () => false;

function makeState(over: Partial<AutocallScreenState> = {}): AutocallScreenState {
  return {
    device: { model: "SM-M536S", appVersion: "1.3.0", dialerRole: true, lastSeenAt: "2026-12-02T00:59:57.000Z", online: true },
    run: null,
    current: null,
    pendingResult: null,
    today: { totals: { calls: 2, connected: 1, noAnswer: 1, spentSec: 40 }, rows: [] },
    settings: { ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, excludeStatuses: [], targetFilters: [] },
    withinHours: true,
    lists: [],
    lastStop: null,
    serverNow: "2026-12-02T01:00:00.000Z",
    canEditSettings: false,
    statusOptions: [],
    myFilter: { filters: [], updatedAt: null, updatedByName: "" },
    ...over,
  };
}

const pending = (id: string, companyName: string): NonNullable<AutocallScreenState["pendingResult"]> => ({
  id,
  entryId: "e1",
  companyName,
  phoneMasked: "010-****-1234",
  status: "ended",
  talkSec: 30,
});

interface Call {
  url: string;
  method: string;
  body: unknown;
}

let container: HTMLDivElement;
let root: Root;
let calls: Call[];
let state: AutocallScreenState;
/** 결과 저장 요청에 서버가 돌려줄 값 — 시험이 바꾼다 */
let resultReply: unknown;

const reply = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? "GET";
  const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
  calls.push({ url, method, body });
  const path = url.split("?")[0];
  if (path === "/api/autocall/state") return reply({ success: true, data: state });
  if (path === "/api/autocall/preview") return reply({ success: true, data: { total: 3, callable: 3, skipped: {}, targetTotal: 3 } });
  if (path === "/api/autocall/runs") return reply({ success: true, data: {} });
  if (path.startsWith("/api/autocall/attempts/") && path.endsWith("/result")) {
    const answer = resultReply;
    // 저장이 성공하면 서버는 결과 기다림을 치운다
    if (typeof answer === "object" && answer !== null && "success" in answer && answer.success === true) state = { ...state, pendingResult: null };
    return reply(answer);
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
const bar = () => container.querySelector('[role="region"][aria-label="오토콜"]');
const barText = () => bar()?.textContent ?? "";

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

interface MountProps {
  barView?: AutocallBarView;
  renderResult?: (slot: AutocallResultSlot) => ReactNode;
  list?: string;
  onResultSaved?: () => void;
}

function mount(props: MountProps = {}) {
  return act(async () => {
    root.render(
      <AutocallWorkspace
        source={props.list === undefined ? { kind: "entries", entryIds: ENTRY_IDS, label: "시험 목록" } : { kind: "entries", entryIds: ENTRY_IDS, label: "시험 목록", list: props.list }}
        label="시험 목록"
        listNoun="목록"
        selectedEntryId={null}
        hasEntry={hasNoEntry}
        onOpenEntry={noop}
        onResultSaved={props.onResultSaved ?? noop}
        panelOffsetClassName=""
        barView={props.barView}
        renderResult={props.renderResult}
      />,
    );
  });
}

const VIEW: AutocallBarView = {
  callable: 7,
  skipRows: [
    { key: "region", label: "지역이 달라 빠짐", count: 4 },
    { key: "visit", label: "방문예정 이후 단계", count: 2 },
  ],
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  calls = [];
  state = makeState();
  resultReply = { success: true, data: { plan: "new" } };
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

describe("barView — 미리 세기를 부르지 않는다", () => {
  it("대조: barView 가 없으면 같은 조건에서 미리 세기 요청이 나간다", async () => {
    await mount();
    await until(() => callsTo("POST", "/api/autocall/preview").length === 1, "옛 길의 미리 세기");
    expect(bodyText()).toContain("3개 걸 수 있음");
  });

  it("barView 를 주면 미리 세기 주소를 한 번도 부르지 않는다(대기 시간 800ms 를 넘겨도)", async () => {
    await mount({ barView: VIEW });
    await waitFor("오토콜 시작");
    await sleep(1000);
    expect(calls.filter((c) => c.url.startsWith("/api/autocall/preview"))).toEqual([]);
    expect(calls.some((c) => c.url.startsWith("/api/autocall/state"))).toBe(true);
  });
});

describe("barView — 막대는 앱이 준 값을 그린다", () => {
  it("callable 은 「N개 걸 수 있음」, skipRows 는 접기 안의 줄 — 앱이 준 차례 그대로", async () => {
    await mount({ barView: VIEW });
    await waitFor("오토콜 시작");
    expect(barText()).toContain("7개 걸 수 있음");

    const skipButton = await waitFor("빠지는 번호 6개");
    expect(bar()?.querySelector("ul")).toBeNull();
    await click(skipButton);
    const items = Array.from(bar()?.querySelectorAll("ul li") ?? []).map((li) => li.textContent);
    expect(items).toEqual(["지역이 달라 빠짐4", "방문예정 이후 단계2"]);
  });

  it("caption 을 주면 listCaption 대신 그 글을, 안 주면 지금 쓰는 글을 그대로 쓴다", async () => {
    await mount({ barView: { ...VIEW, caption: "오토콜 DB 목록 · 내 필터 0개" } });
    await waitFor("오토콜 시작");
    expect(barText()).toContain("오토콜 DB 목록 · 내 필터 0개");
    expect(barText()).not.toContain("시험 목록 목록");

    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await mount({ barView: VIEW });
    await waitFor("오토콜 시작");
    expect(barText()).toContain("시험 목록 목록");
  });

  it("extra 는 막대에 그려진다", async () => {
    await mount({ barView: { ...VIEW, extra: <button type="button">거는 순서 표 정렬 ▾</button> } });
    await waitFor("오토콜 시작");
    expect(bar()?.contains(findButton("거는 순서 표 정렬 ▾") ?? null)).toBe(true);
  });

  it("skipRows 가 비어 있어도 「빠지는 번호 0개」 단추가 있고, 접기 안에 「빠지는 번호가 없습니다」가 보인다", async () => {
    await mount({ barView: { callable: 7, skipRows: [] } });
    await click(await waitFor("빠지는 번호 0개"));
    expect(bar()?.querySelector("ul")?.textContent).toBe("빠지는 번호가 없습니다");
  });

  it("skipRows 의 합이 0 이면(0건 줄만 있어도) 줄 대신 「빠지는 번호가 없습니다」를 보인다", async () => {
    await mount({ barView: { callable: 7, skipRows: [{ key: "region", label: "지역이 달라 빠짐", count: 0 }] } });
    await click(await waitFor("빠지는 번호 0개"));
    expect(bar()?.querySelector("ul")?.textContent).toBe("빠지는 번호가 없습니다");
  });

  it("앱이 준 값이 바뀌면 막대도 따라 바뀐다(다시 그릴 때마다 앱 값)", async () => {
    await mount({ barView: VIEW });
    await waitFor("오토콜 시작");
    await mount({ barView: { ...VIEW, callable: 2, skipRows: [{ key: "region", label: "지역이 달라 빠짐", count: 9 }] } });
    expect(barText()).toContain("2개 걸 수 있음");
    expect(findButton("빠지는 번호 9개")?.textContent?.trim()).toBe("빠지는 번호 9개");
  });
});

describe("barView — 걸 수 있는 번호가 0개일 때", () => {
  const EMPTY: AutocallBarView = { callable: 0, skipRows: [] };

  it("onEmptyStart 가 없으면 지금처럼 시작 단추를 막고 지금 쓰는 안내 글을 보인다", async () => {
    await mount({ barView: EMPTY });
    const start = await waitFor("오토콜 시작");
    expect(start.disabled).toBe(true);
    expect(barText()).toContain("이 목록에는 지금 걸 수 있는 번호가 없습니다");
  });

  it("noCallableText 를 주면 그 글을 보인다(단추는 그대로 막힘)", async () => {
    await mount({ barView: { ...EMPTY, noCallableText: "올린 번호가 아직 없습니다" } });
    const start = await waitFor("오토콜 시작");
    expect(start.disabled).toBe(true);
    expect(barText()).toContain("올린 번호가 아직 없습니다");
    expect(barText()).not.toContain("이 목록에는 지금 걸 수 있는 번호가 없습니다");
  });

  it("onEmptyStart 를 주면 단추를 막지 않고, 누르면 시작 요청 대신 그 함수를 부른다", async () => {
    const onEmptyStart = vi.fn();
    await mount({ barView: { ...EMPTY, onEmptyStart } });
    const start = await waitFor("오토콜 시작");
    expect(start.disabled).toBe(false);
    // 단추를 막지 않으므로 서 있는 안내 글도 없다 — 알림은 앱이 띄운다
    expect(barText()).not.toContain("이 목록에는 지금 걸 수 있는 번호가 없습니다");

    await click(start);
    expect(onEmptyStart).toHaveBeenCalledTimes(1);
    expect(callsTo("POST", "/api/autocall/runs")).toEqual([]);
  });

  it("onEmptyStart 와 noCallableText 를 함께 주면 단추는 열려 있고 안내 글은 보인다", async () => {
    const onEmptyStart = vi.fn();
    await mount({ barView: { ...EMPTY, onEmptyStart, noCallableText: "올린 번호가 아직 없습니다" } });
    const start = await waitFor("오토콜 시작");
    expect(start.disabled).toBe(false);
    expect(barText()).toContain("올린 번호가 아직 없습니다");
  });

  it("걸 수 있는 번호가 있으면 onEmptyStart 를 줘도 보통 때처럼 시작 요청을 보낸다", async () => {
    const onEmptyStart = vi.fn();
    await mount({ barView: { ...VIEW, onEmptyStart } });
    await click(await waitFor("오토콜 시작"));
    expect(onEmptyStart).not.toHaveBeenCalled();
    expect(callsTo("POST", "/api/autocall/runs")).toHaveLength(1);
  });

  it("업무폰이 없으면 onEmptyStart 가 있어도 단추는 막힌다(다른 까닭이 먼저)", async () => {
    state = makeState({ device: null });
    await mount({ barView: { callable: 0, skipRows: [], onEmptyStart: vi.fn() } });
    await until(() => bodyText().includes("업무폰 연결"), "막대");
    expect(findButton("오토콜 시작")?.disabled).toBe(true);
    expect(barText()).toContain("업무폰을 먼저 연결해 주세요");
  });
});

describe("barView — 도는 동안의 막대는 지금과 같다", () => {
  it("실행 중에는 목록 이름은 실행에 실린 이름, 개수·접기·extra 는 없고 멈춤 단추가 있다", async () => {
    state = makeState({
      run: { id: "r1", listId: "entries", listLabel: "도는 목록", filterCount: 0, status: "running", startedAt: "2026-12-02T00:59:00.000Z" },
    });
    await mount({ barView: { ...VIEW, caption: "앱이 준 글", extra: <button type="button">거는 순서 칩</button> } });
    await waitFor("■ 멈춤");
    expect(barText()).toContain("도는 목록 목록");
    expect(barText()).not.toContain("앱이 준 글");
    expect(barText()).not.toContain("걸 수 있음");
    expect(findButton("거는 순서 칩")).toBeUndefined();
    expect(Array.from(container.querySelectorAll("button")).some((b) => (b.textContent ?? "").startsWith("빠지는 번호"))).toBe(false);
  });
});

describe("source.list — 줄 모드의 목록 이름", () => {
  it("barView 없이 list 를 주면 미리 세기·시작 본문에 list 가 실린다", async () => {
    await mount({ list: "autocall-db" });
    await until(() => callsTo("POST", "/api/autocall/preview").length === 1, "미리 세기");
    expect(callsTo("POST", "/api/autocall/preview")[0].body).toEqual({ entryIds: ["e1", "e2", "e3"], list: "autocall-db" });
    await until(() => bodyText().includes("3개 걸 수 있음"), "3개");
    await click(await waitFor("오토콜 시작"));
    expect(callsTo("POST", "/api/autocall/runs")[0].body).toEqual({ entryIds: ["e1", "e2", "e3"], label: "시험 목록", list: "autocall-db" });
  });

  it("barView 와 함께 주면 시작 본문에만 list 가 실린다", async () => {
    await mount({ list: "autocall-db", barView: VIEW });
    await click(await waitFor("오토콜 시작"));
    expect(callsTo("POST", "/api/autocall/runs")[0].body).toEqual({ entryIds: ["e1", "e2", "e3"], label: "시험 목록", list: "autocall-db" });
    expect(callsTo("POST", "/api/autocall/preview")).toEqual([]);
  });

  it("list 를 안 주면 본문에 list 칸이 없다 — 미리 세기는 0.8.0 부터 바퀴 열쇠용 목록 이름(label)을 싣는다", async () => {
    await mount();
    await until(() => callsTo("POST", "/api/autocall/preview").length === 1, "미리 세기");
    expect(Object.keys(callsTo("POST", "/api/autocall/preview")[0].body as object)).toEqual(["entryIds", "label"]);
    await until(() => bodyText().includes("3개 걸 수 있음"), "3개");
    await click(await waitFor("오토콜 시작"));
    expect(Object.keys(callsTo("POST", "/api/autocall/runs")[0].body as object)).toEqual(["entryIds", "label"]);
  });
});

describe("renderResult — 결과 칸을 앱이 그린다", () => {
  const holder: { slot: AutocallResultSlot | null; saved: Reply<unknown> | null } = { slot: null, saved: null };

  const render = (slot: AutocallResultSlot) => {
    holder.slot = slot;
    return (
      <div data-app-result="">
        앱이 그린 결과 칸 {slot.company} {slot.phone}
        <button type="button" onClick={slot.done}>앱 저장 끝</button>
      </div>
    );
  };

  beforeEach(() => {
    holder.slot = null;
    holder.saved = null;
    state = makeState({ pendingResult: pending("att-1", "시험상사") });
  });

  const slotNow = (): AutocallResultSlot => {
    if (holder.slot === null) throw new Error("결과 칸 슬롯을 받지 못했습니다");
    return holder.slot;
  };

  async function saveViaSlot(result: string, memo: string, extra?: Record<string, unknown>): Promise<Reply<unknown>> {
    let answer: Reply<unknown> = { ok: false, message: "" };
    await act(async () => {
      answer = await slotNow().save(result, memo, extra);
    });
    return answer;
  }

  it("주면 기본 결과 단추 대신 앱이 그린 것이 통화 칸에 보이고, 슬롯에 시도·업체·번호가 담긴다", async () => {
    await mount({ renderResult: render });
    await until(() => container.querySelector("[data-app-result]") !== null, "앱이 그린 결과 칸");
    expect(container.querySelector('[role="group"][aria-label="통화 결과"]')).toBeNull();
    expect(container.querySelector("textarea")).toBeNull();
    expect(bodyText()).toContain("앱이 그린 결과 칸 시험상사 010-****-1234");
    expect(slotNow()).toMatchObject({ attemptId: "att-1", entryId: "e1", company: "시험상사", phone: "010-****-1234", saving: false });
  });

  it("안 주면 지금 결과 단추가 그대로 뜬다", async () => {
    await mount();
    await until(() => container.querySelector('[role="group"][aria-label="통화 결과"]') !== null, "기본 결과 칸");
    expect(container.querySelector("[data-app-result]")).toBeNull();
  });

  it("save 는 본문 { result, memo, ...extra } 로 그 시도의 결과 저장 주소에 보내고 서버 답 data 를 돌려준다", async () => {
    resultReply = { success: true, data: { plan: "new", consultId: "c9" } };
    await mount({ renderResult: render });
    await until(() => holder.slot !== null, "슬롯");

    const answer = await saveViaSlot("방문예정", "내일 방문", { visit: { date: "2026-12-05" } });
    expect(answer).toEqual({ ok: true, data: { plan: "new", consultId: "c9" } });

    const saves = callsTo("POST", "/api/autocall/attempts/att-1/result");
    expect(saves).toHaveLength(1);
    expect(saves[0].body).toEqual({ result: "방문예정", memo: "내일 방문", visit: { date: "2026-12-05" } });
  });

  it("extra 가 없으면 본문은 { result, memo } 뿐이다(옛 본문과 같다)", async () => {
    await mount({ renderResult: render });
    await until(() => holder.slot !== null, "슬롯");
    await saveViaSlot("가망", "");
    expect(callsTo("POST", "/api/autocall/attempts/att-1/result")[0].body).toEqual({ result: "가망", memo: "" });
  });

  it("extra 가 result·memo 를 덮어쓰지 못한다", async () => {
    await mount({ renderResult: render });
    await until(() => holder.slot !== null, "슬롯");
    await saveViaSlot("가망", "메모", { result: "결번", memo: "바뀜", note: "n" });
    expect(callsTo("POST", "/api/autocall/attempts/att-1/result")[0].body).toEqual({ result: "가망", memo: "메모", note: "n" });
  });

  it("저장이 성공하면 통화 칸이 「결과 저장함」으로 넘어간다 — 기존 결과 저장 길(saveResult)을 그대로 쓴다", async () => {
    await mount({ renderResult: render });
    await until(() => holder.slot !== null, "슬롯");
    await saveViaSlot("가망", "");
    await until(() => bodyText().includes("결과를 저장했습니다"), "저장함 칸");
    expect(container.querySelector("[data-app-result]")).toBeNull();
  });

  it("서버가 막으면 서버 글 그대로 실패 답을 돌려주고 저장함 칸으로 넘어가지 않는다", async () => {
    resultReply = { success: false, error: { code: "FORBIDDEN_ENTRY", message: "다른 담당자가 맡은 번호입니다." } };
    await mount({ renderResult: render });
    await until(() => holder.slot !== null, "슬롯");
    const answer = await saveViaSlot("방문예정", "");
    expect(answer).toEqual({ ok: false, message: "다른 담당자가 맡은 번호입니다.", code: "FORBIDDEN_ENTRY" });
    expect(bodyText()).not.toContain("결과를 저장했습니다");
    expect(container.querySelectorAll("[data-app-result]")).toHaveLength(1);
  });

  it("done 은 기존 결과 칸의 저장 끝과 같은 일 — onResultSaved 를 한 번 부른다", async () => {
    const onResultSaved = vi.fn();
    await mount({ renderResult: render, onResultSaved });
    await click(await waitFor("앱 저장 끝"));
    expect(onResultSaved).toHaveBeenCalledTimes(1);
  });

  it("save 도중에는 slot.saving 이 참이고, 서버가 막아 칸이 그대로 남으면 끝난 뒤 다시 거짓이다", async () => {
    // 저장이 성공하면 통화 칸이 「방금 저장함」으로 바뀌어 앱이 그린 칸이 사라지므로, 칸이 남는 실패 답으로 끝을 본다
    resultReply = { success: false, error: { code: "FORBIDDEN_ENTRY", message: "다른 담당자가 맡은 번호입니다." } };
    let release: () => void = noop;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = fakeFetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/result")) await gate;
        return original(input, init);
      }),
    );
    await mount({ renderResult: render });
    await until(() => holder.slot !== null, "슬롯");
    let pendingSave: Promise<Reply<unknown>> = Promise.resolve({ ok: false, message: "" });
    await act(async () => {
      pendingSave = slotNow().save("가망", "");
    });
    expect(slotNow().saving).toBe(true);
    await act(async () => {
      release();
      await pendingSave;
    });
    await until(() => !slotNow().saving, "저장 끝");
    expect(container.querySelectorAll("[data-app-result]")).toHaveLength(1);
  });

  it("시도가 바뀌면 앱이 그린 칸도 새로 시작한다(안에 둔 상태가 비워지고 슬롯이 새 시도 것이다)", async () => {
    function Draft({ slot }: { slot: AutocallResultSlot }) {
      const [text, setText] = useState("");
      holder.slot = slot;
      return <input aria-label="앱 입력" value={text} onChange={(e) => setText(e.target.value)} />;
    }
    await mount({ renderResult: (slot) => <Draft slot={slot} /> });
    await until(() => container.querySelector('input[aria-label="앱 입력"]') !== null, "앱 입력칸");
    const input = container.querySelector<HTMLInputElement>('input[aria-label="앱 입력"]');
    if (input === null) throw new Error("앱 입력칸이 없습니다");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (setter === undefined) throw new Error("value 쓰기 함수가 없습니다");
    await act(async () => {
      setter.call(input, "치던 글");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.querySelector<HTMLInputElement>('input[aria-label="앱 입력"]')?.value).toBe("치던 글");
    expect(slotNow().attemptId).toBe("att-1");

    // 같은 시도로 다시 읽어도 그대로
    await sleep(100);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="앱 입력"]')?.value).toBe("치던 글");

    // 다음 시도 — 서버 상태가 새 시도로 바뀐다. 창이 다시 보일 때처럼 바로 한 번 읽게 한다
    state = makeState({ pendingResult: pending("att-2", "다음상사") });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await until(() => slotNow().attemptId === "att-2", "새 시도 슬롯");
    expect(slotNow().company).toBe("다음상사");
    expect(container.querySelector<HTMLInputElement>('input[aria-label="앱 입력"]')?.value).toBe("");
  });
});
