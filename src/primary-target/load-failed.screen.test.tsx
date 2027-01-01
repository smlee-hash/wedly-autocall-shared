// @vitest-environment jsdom
// 목록·상태를 못 읽었을 때 오토콜 화면이 「0건」이나 빈 목록으로 보이지 않는지 — 0건은 정말 읽어서 0일 때만 적는다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryAutocallScreen from "./PrimaryAutocallScreen";
import type { PrimaryTargetEndpoints } from "./endpoints";
import type { EngineState, ExternalPrimaryRowsData } from "./types";

const ENDPOINTS: PrimaryTargetEndpoints = {
  rows: "/t/rows",
  row: (id) => `/t/rows/${id}`,
  rowVisit: (id) => `/t/rows/${id}/visit`,
  rowComments: (id) => `/t/rows/${id}/comments`,
  stats: "/t/stats",
  scheduleCheck: "/t/schedule-check",
  engineState: "/t/engine/state",
  engineRuns: "/t/engine/runs",
  engineStop: "/t/engine/stop",
  engineRound: "/t/engine/round",
  engineAttemptResult: (id) => `/t/engine/attempts/${id}/result`,
  enginePairing: "/t/engine/pairing",
  engineApp: "/t/engine/app",
};

const ENGINE: EngineState = {
  device: { model: "Galaxy", appVersion: "1.0", dialerRole: true, lastSeenAt: null, online: true },
  run: null,
  current: null,
  pendingResult: null,
  today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0, visits: 0 }, rows: [] },
  withinHours: true,
  lastStop: null,
  primary: { enabled: true, autoContinue: true },
  serverNow: "2026-12-10T01:00:05.000Z",
};

const EMPTY_ROWS: ExternalPrimaryRowsData = {
  filterSummary: {
    enabled: true,
    autoContinue: true,
    tabId: "t1",
    tabLabel: "상담조회",
    targetFilterLabels: [],
    staffFilterLabels: [],
    excludeStatuses: [],
    slackAutoEnabled: false,
    slackRegions: [],
    hours: { start: "09:00", end: "19:00" },
    ringTimeoutSec: 20,
    retryMax: 2,
    retryGapDays: 1,
  },
  counts: { total: 0, filtered: 0, callable: 0, skipped: {} },
  next: null,
  page: { number: 1, size: 50, total: 0, pages: 1, query: "" },
  rows: [],
  serverNow: "2026-12-10T01:00:05.000Z",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const failed = (message: string) => json(500, { success: false, error: { code: "INTERNAL", message } });

const server = { rowsFail: true, stateFail: true, rowsHeld: false };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  server.rowsFail = true;
  server.stateFail = true;
  server.rowsHeld = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/t/engine/state")) return server.stateFail ? failed("상태를 읽지 못했습니다.") : json(200, { success: true, data: ENGINE });
      if (url.startsWith("/t/rows?") && server.rowsHeld) return new Promise<Response>(() => undefined);
      if (url.startsWith("/t/rows?")) return server.rowsFail ? failed("목록을 읽지 못했습니다.") : json(200, { success: true, data: EMPTY_ROWS });
      return json(404, { success: false, error: { code: "NOT_FOUND", message: "없음" } });
    }),
  );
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
  vi.unstubAllGlobals();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

const flush = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });

async function mountScreen(): Promise<void> {
  await act(async () => {
    root.render(<PrimaryAutocallScreen userName="시험" partner="" isSuper isExclusive erpBaseUrl="" endpoints={ENDPOINTS} />);
  });
  await flush();
}

const text = () => container.textContent ?? "";
const press = (label: string) =>
  act(async () => {
    Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === label)?.click();
  });
/** 숫자 카드의 [수, 아래 글]. */
const cardOf = (title: string) => {
  const value = Array.from(container.querySelectorAll("p")).find((p) => p.textContent?.trim() === title)?.nextElementSibling;
  return [value?.textContent?.trim(), value?.nextElementSibling?.textContent?.trim()];
};

describe("PrimaryAutocallScreen — 못 읽었을 때(목록·상태)", () => {
  it("둘 다 못 읽으면 숫자 자리에 「0건」을 적지 않고, 목록 자리에 불러오지 못했다고 적는다", async () => {
    await mountScreen();
    expect(text()).toContain("목록을 불러오지 못했습니다");
    expect(text()).not.toMatch(/(^|[^\d,])0건/);
    expect(text()).not.toContain("조건에 맞는 1차 DB가 없습니다");
  });

  it("「다시 불러오기」를 눌러 읽히면 그때 0건과 빈 목록 안내를 보인다", async () => {
    await mountScreen();
    server.rowsFail = false;
    server.stateFail = false;
    const retry = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === "다시 불러오기");
    expect(retry?.disabled).toBe(false);
    await act(async () => {
      retry?.click();
    });
    await flush();
    expect(text()).not.toContain("목록을 불러오지 못했습니다");
    expect(text()).toContain("필터 일치 0건");
    expect(text()).toContain("조건에 맞는 1차 DB가 없습니다");
  });

  it("상태만 못 읽으면 오늘 통화·방문접수 숫자만 비우고 목록은 그대로 보인다", async () => {
    server.rowsFail = false;
    await mountScreen();
    expect(cardOf("오늘 통화 시도")).toEqual(["-", "불러오지 못했습니다"]);
    expect(cardOf("오늘 방문접수 전환")).toEqual(["-", "불러오지 못했습니다"]);
    expect(cardOf("필터 일치 DB")[0]).toBe("0건");
  });

  it("상태를 못 읽었으면 「오늘 통화 내역」 창도 통화가 없다고 적지 않는다", async () => {
    await mountScreen();
    await press("오늘 통화 내역");
    const dialog = container.querySelector('[role="dialog"]')?.textContent ?? "";
    expect(dialog).toContain("불러오지 못했습니다.");
    expect(dialog).not.toContain("오늘 통화한 기록이 없습니다");
  });

  it("다시 읽는 동안에는 숫자 카드도 표처럼 「불러오는 중」이다", async () => {
    await mountScreen();
    expect(cardOf("필터 일치 DB")).toEqual(["-", "불러오지 못했습니다"]);
    server.rowsHeld = true;
    await press("다시 불러오기");
    expect(cardOf("필터 일치 DB")).toEqual(["-", "불러오는 중입니다"]);
    expect(cardOf("지금 걸 수 있는 번호")).toEqual(["-", "불러오는 중입니다"]);
  });
});
