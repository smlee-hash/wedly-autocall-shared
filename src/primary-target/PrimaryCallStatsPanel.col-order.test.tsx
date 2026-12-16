// @vitest-environment jsdom
// 「영업자별 시간당 통화」 표 칸 순서 끌어 놓기(2026-12-16 대표님 채팅 요청 「컬럼 위치를 드래그앤드롭으로 수정 · 수정하면 전체에 반영」).
// 순서는 colOrderUrl 한 곳에서 읽고 저장한다. 바꿀 수 있는 사람(canEdit)만 칸 제목을 끈다. 「영업자」 칸은 맨 앞에 고정.
// 저장에 실패하면 원래 순서로 되돌리고, 다른 사람이 먼저 바꿨으면(409) 최신 순서로 맞추고 알린다.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryCallStatsPanel from "./PrimaryCallStatsPanel";
import {
  HOURLY_BY_STAFF_COLUMNS,
  HOURLY_COL_ORDER_CONFLICT_MESSAGE,
  HOURLY_COL_ORDER_HINT,
  HOURLY_COL_ORDER_SAVED_MESSAGE,
  moveHourlyColumn,
  type HourlyColumn,
} from "./hourly-by-staff-view";
import type { PrimaryCallStatsData, PrimaryHourlyByStaff } from "./types";

const D = [...HOURLY_BY_STAFF_COLUMNS] as HourlyColumn[];
const STATS_URL = "/api/stats";
const ORDER_URL = "/api/stats/col-order";
const HOURLY = 'section[aria-label="영업자별 시간당 통화"]';

let container: HTMLDivElement;
let root: Root;

const STAFF: PrimaryHourlyByStaff = {
  userId: "u1",
  name: "가상담",
  source: "replo",
  activeSec: 27600,
  calls: 140,
  connectedCalls: 60,
  notConnected: 70,
  machineCalls: 10,
  connectRate: 42.9,
  callsPerHour: 18.3,
  connectedPerHour: 7.8,
  notConnectedPerHour: 9.1,
  machinePerHour: 1.3,
  visitCount: 4,
};

function statsData(): PrimaryCallStatsData {
  return {
    range: { from: "2026-12-14", to: "2026-12-14" },
    scope: "all",
    summary: {
      calls: 140,
      connectedCalls: 60,
      notConnected: 70,
      connectRate: 42.9,
      totalSec: 3600,
      talkSec: 2400,
      avgTalkSec: 120,
      avgGapSec: 300,
      maxGapSec: 1200,
      visitCount: 4,
      visitRate: 10,
      byResult: {},
    },
    rows: [],
    staffList: [],
    serverNow: "2026-12-14T09:00:00.000Z",
    hourlyByStaff: [STAFF],
  };
}

// NETWORK_ERROR — 요청하는 순간 끊김(미리 만든 거절 약속은 처리 안 된 거절로 잡히므로 요청 때 던진다)
const NETWORK_ERROR = Symbol("network-error");
type Reply = { status: number; body: unknown } | Promise<{ status: number; body: unknown }> | typeof NETWORK_ERROR;
type Call = { url: string; method: string; body: unknown };

/** 통계·순서 읽기·순서 저장을 주소와 방식으로 가르는 가짜 fetch */
function stubFetch(opts: { get?: Reply; put?: Reply | Reply[] }) {
  const calls: Call[] = [];
  const puts = Array.isArray(opts.put) ? [...opts.put] : opts.put ? [opts.put] : [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.startsWith(ORDER_URL)) {
      const next = method === "PUT" ? puts.shift() : opts.get;
      // typeof 로 좁혀야 tsc 가 symbol 을 뺀다(=== 비교만으로는 reply.body·status 가 TS2339)
      if (typeof next === "symbol") throw new Error("끊김");
      const reply = await next;
      if (!reply) throw new Error("응답 없음");
      return new Response(JSON.stringify(reply.body), { status: reply.status });
    }
    return new Response(JSON.stringify({ success: true, data: statsData() }), { status: 200 });
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

const okGet = (colOrder: unknown, canEdit: boolean, version = 3): Reply => ({ status: 200, body: { success: true, data: { colOrder, version, canEdit } } });

async function flush() {
  await React.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

async function mount(colOrderUrl?: string) {
  await React.act(async () => {
    root.render(<PrimaryCallStatsPanel statsUrl={STATS_URL} colOrderUrl={colOrderUrl} />);
  });
  await flush();
}

const heads = () => [...container.querySelectorAll<HTMLTableCellElement>(`${HOURLY} thead th`)];
const headTexts = () => heads().map((th) => th.textContent?.trim());
const head = (label: string) => heads().find((th) => th.textContent?.trim() === label) as HTMLTableCellElement;
const rowCells = () => [...container.querySelectorAll<HTMLTableCellElement>(`${HOURLY} tbody tr td`)];
const section = () => container.querySelector(HOURLY) as HTMLElement;
const status = () => section().querySelector('[role="status"]')?.textContent?.trim() ?? "";

/** jsdom 에는 DragEvent 가 없어 dataTransfer 를 붙인 보통 이벤트로 끌기를 흉내 낸다 */
function drag(type: string, target: Element) {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", {
    value: { effectAllowed: "", dropEffect: "", setData: () => {}, getData: () => "", types: [] },
  });
  target.dispatchEvent(ev);
}

async function dragTo(from: string, to: string) {
  await React.act(async () => {
    drag("dragstart", head(from));
  });
  await React.act(async () => {
    drag("dragover", head(to));
  });
  await React.act(async () => {
    drag("drop", head(to));
    drag("dragend", head(from));
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await React.act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

describe("칸 순서 주소가 없으면 지금과 같다", () => {
  it("기본 순서·끌 수 없음·순서 통로를 부르지 않음", async () => {
    const calls = stubFetch({});
    await mount();
    expect(headTexts()).toEqual(["영업자", ...D]);
    expect(heads().every((th) => th.getAttribute("draggable") !== "true")).toBe(true);
    expect(calls.some((c) => c.url.startsWith(ORDER_URL))).toBe(false);
    expect(section().textContent).not.toContain(HOURLY_COL_ORDER_HINT);
  });
});

describe("저장된 순서로 그린다", () => {
  const stored = moveHourlyColumn(moveHourlyColumn(D, "연결률", "방문 접수 수"), "방문 접수 수", "다음 통화 대기 시간");

  it("머리 칸·줄 칸이 같은 순서로 따라간다(영업자 칸은 맨 앞)", async () => {
    stubFetch({ get: okGet(stored, false) });
    await mount(ORDER_URL);
    expect(headTexts()).toEqual(["영업자", ...stored]);
    const cells = rowCells().map((td) => td.textContent?.trim());
    expect(cells[0]).toBe("가상담리플로");
    expect(cells[1]).toBe("42.9%"); // 연결률이 맨 앞
    expect(cells[13]).toBe("4"); // 방문 접수 수가 맨 끝
  });

  it("굵은 글씨는 자리가 아니라 칸 이름을 따라간다", async () => {
    stubFetch({ get: okGet(stored, false) });
    await mount(ORDER_URL);
    const tds = rowCells();
    const visits = tds[1 + stored.indexOf("방문 접수 수")];
    const perHour = tds[1 + stored.indexOf("시간당 전화 수")];
    const rate = tds[1 + stored.indexOf("연결률")];
    expect(visits.className).toContain("font-semibold");
    expect(visits.className).toContain("text-wedly-accent-ink");
    expect(perHour.className).toContain("font-semibold");
    expect(perHour.className).not.toContain("text-wedly-accent-ink");
    expect(rate.className).not.toContain("font-semibold");
  });

  it("바꿀 권한이 없으면 끌 수 없고 안내 글도 없다", async () => {
    stubFetch({ get: okGet(stored, false) });
    await mount(ORDER_URL);
    expect(heads().every((th) => th.getAttribute("draggable") !== "true")).toBe(true);
    expect(section().textContent).not.toContain(HOURLY_COL_ORDER_HINT);
  });

  it("순서 읽기가 실패하면 기본 순서로 보이고 끌 수 없다(표는 그대로 보인다)", async () => {
    stubFetch({ get: { status: 500, body: { success: false, error: { code: "INTERNAL", message: "x" } } } });
    await mount(ORDER_URL);
    expect(headTexts()).toEqual(["영업자", ...D]);
    expect(heads().every((th) => th.getAttribute("draggable") !== "true")).toBe(true);
  });

  it("순서 통로가 아예 응답하지 못해도(네트워크 오류) 기본 순서", async () => {
    stubFetch({ get: NETWORK_ERROR });
    await mount(ORDER_URL);
    expect(headTexts()).toEqual(["영업자", ...D]);
  });
});

describe("바꿀 수 있는 사람의 끌어 놓기", () => {
  it("13칸만 끌 수 있고 「영업자」 칸은 못 끈다 · 안내 글이 보인다", async () => {
    stubFetch({ get: okGet(D, true) });
    await mount(ORDER_URL);
    expect(head("영업자").getAttribute("draggable")).not.toBe("true");
    expect(D.every((c) => head(c).getAttribute("draggable") === "true")).toBe(true);
    expect(section().textContent).toContain(HOURLY_COL_ORDER_HINT);
  });

  it("끌어 놓으면 바로 바뀌고, 세대 값과 함께 한 번 저장한 뒤 저장 안내", async () => {
    const next = moveHourlyColumn(D, "연결률", "방문 접수 수");
    const calls = stubFetch({ get: okGet(D, true, 3), put: { status: 200, body: { success: true, data: { colOrder: next, version: 4 } } } });
    await mount(ORDER_URL);
    await dragTo("연결률", "방문 접수 수");
    await flush();
    expect(headTexts()).toEqual(["영업자", ...next]);
    const puts = calls.filter((c) => c.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].url).toBe(ORDER_URL);
    expect(puts[0].body).toEqual({ colOrder: next, baseVersion: 3 });
    expect(status()).toBe(HOURLY_COL_ORDER_SAVED_MESSAGE);
  });

  it("다음 저장은 새 세대 값으로 보낸다", async () => {
    const first = moveHourlyColumn(D, "연결률", "방문 접수 수");
    const second = moveHourlyColumn(first, "첫 통화", "마지막 통화");
    const calls = stubFetch({
      get: okGet(D, true, 3),
      put: [
        { status: 200, body: { success: true, data: { colOrder: first, version: 4 } } },
        { status: 200, body: { success: true, data: { colOrder: second, version: 5 } } },
      ],
    });
    await mount(ORDER_URL);
    await dragTo("연결률", "방문 접수 수");
    await flush();
    await dragTo("첫 통화", "마지막 통화");
    await flush();
    const puts = calls.filter((c) => c.method === "PUT");
    expect(puts.map((p) => (p.body as { baseVersion: number }).baseVersion)).toEqual([3, 4]);
    expect(headTexts()).toEqual(["영업자", ...second]);
  });

  it("같은 칸에 놓거나 「영업자」 칸에 놓으면 저장하지 않는다", async () => {
    const calls = stubFetch({ get: okGet(D, true) });
    await mount(ORDER_URL);
    await dragTo("연결률", "연결률");
    await dragTo("연결률", "영업자");
    await flush();
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);
    expect(headTexts()).toEqual(["영업자", ...D]);
  });

  it("다른 사람이 먼저 바꿨으면(409) 최신 순서로 맞추고 알린다", async () => {
    const latest = moveHourlyColumn(D, "전화 건 수", "방문 접수 수");
    stubFetch({
      get: okGet(D, true, 3),
      put: { status: 409, body: { success: false, error: { code: "CONFLICT", message: HOURLY_COL_ORDER_CONFLICT_MESSAGE }, data: { colOrder: latest, version: 6 } } },
    });
    await mount(ORDER_URL);
    await dragTo("연결률", "방문 접수 수");
    await flush();
    expect(headTexts()).toEqual(["영업자", ...latest]);
    expect(status()).toBe(HOURLY_COL_ORDER_CONFLICT_MESSAGE);
  });

  it("저장에 실패하면 바꾸기 전 순서로 되돌리고 알린다", async () => {
    stubFetch({ get: okGet(D, true), put: { status: 500, body: { success: false, error: { code: "INTERNAL", message: "칸 순서를 저장하지 못했습니다." } } } });
    await mount(ORDER_URL);
    await dragTo("연결률", "방문 접수 수");
    await flush();
    expect(headTexts()).toEqual(["영업자", ...D]);
    expect(status()).toBe("칸 순서를 저장하지 못했습니다.");
  });

  it("네트워크가 끊겨도 되돌리고 알린다", async () => {
    stubFetch({ get: okGet(D, true), put: NETWORK_ERROR });
    await mount(ORDER_URL);
    await dragTo("연결률", "방문 접수 수");
    await flush();
    expect(headTexts()).toEqual(["영업자", ...D]);
    expect(status()).toBe("칸 순서를 저장하지 못했습니다.");
  });

  it("권한이 그새 없어졌으면(403) 되돌리고 더는 끌 수 없다", async () => {
    stubFetch({ get: okGet(D, true), put: { status: 403, body: { success: false, error: { code: "FORBIDDEN", message: "이 메뉴의 설정을 바꿀 권한이 없습니다." } } } });
    await mount(ORDER_URL);
    await dragTo("연결률", "방문 접수 수");
    await flush();
    expect(headTexts()).toEqual(["영업자", ...D]);
    expect(status()).toBe("이 메뉴의 설정을 바꿀 권한이 없습니다.");
    expect(heads().every((th) => th.getAttribute("draggable") !== "true")).toBe(true);
    expect(section().textContent).not.toContain(HOURLY_COL_ORDER_HINT);
  });

  it("저장하는 동안에는 다시 끌 수 없다(두 저장이 엇갈리지 않게)", async () => {
    let release: (r: { status: number; body: unknown }) => void = () => {};
    const pending = new Promise<{ status: number; body: unknown }>((resolve) => {
      release = resolve;
    });
    const next = moveHourlyColumn(D, "연결률", "방문 접수 수");
    const calls = stubFetch({ get: okGet(D, true, 3), put: pending });
    await mount(ORDER_URL);
    await dragTo("연결률", "방문 접수 수");
    await flush();
    expect(heads().every((th) => th.getAttribute("draggable") !== "true")).toBe(true);
    await dragTo("첫 통화", "마지막 통화");
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);
    await React.act(async () => {
      release({ status: 200, body: { success: true, data: { colOrder: next, version: 4 } } });
    });
    await flush();
    expect(D.every((c) => head(c).getAttribute("draggable") === "true")).toBe(true);
    expect(headTexts()).toEqual(["영업자", ...next]);
  });

  it("순서는 화면을 열 때 한 번만 읽는다(기간을 바꿔 통계를 다시 읽어도 순서 통로는 다시 부르지 않는다)", async () => {
    const calls = stubFetch({ get: okGet(D, true) });
    await mount(ORDER_URL);
    const before = calls.filter((c) => c.url.startsWith(ORDER_URL)).length;
    const refresh = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("어제"));
    await React.act(async () => {
      refresh?.click();
    });
    await flush();
    expect(before).toBe(1);
    expect(calls.filter((c) => c.url.startsWith(ORDER_URL))).toHaveLength(1);
  });
});
