// @vitest-environment jsdom
// NO.1090 오늘 건 번호도 처음부터 다시 걸기 — 오늘 걸 번호를 모두 걸어 「오토콜 시작」이 흐리게만 남던 문제.
//  · 걸 수 있는 번호가 0이고 「오늘 이미 건 번호」로 빠진 것이 있으면 「오토콜 시작」 자리에 다시 걸기 단추를 둔다.
//  · 누르면 건수를 적은 확인 창이 뜨고, 확인해야 시작한다({ includeToday: true } 로 바퀴를 연 뒤 시작).
//  · 「오토콜 시작」이 막혀 있으면 단추 옆에 이유를 한 줄로 보인다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryAutocallScreen from "./PrimaryAutocallScreen";
import type { PrimaryTargetEndpoints } from "./endpoints";
import type { EngineState, ExternalPrimaryFilterSummary, ExternalPrimaryRowsData } from "./types";

const REDIAL_LABEL = "오늘 건 번호도 처음부터 다시 걸기";
const CONFIRM_LABEL = "다시 걸기 시작";
const START_LABEL = "오토콜 시작";
const ALL_CALLED = "오늘 걸 번호를 모두 걸었습니다.";

const ENGINE: EngineState = {
  device: { model: "Galaxy", appVersion: "1.0", dialerRole: true, lastSeenAt: null, online: true },
  run: null,
  current: null,
  pendingResult: null,
  today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
  withinHours: true,
  lastStop: null,
  primary: { enabled: true, autoContinue: true },
  serverNow: "2026-12-09T01:00:05.000Z",
};

const FILTER: ExternalPrimaryFilterSummary = {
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
};

/** 오늘 건 번호 17개만 남아 걸 수 있는 번호가 0 인 목록 */
const ALL_CALLED_ROWS: ExternalPrimaryRowsData = {
  filterSummary: FILTER,
  counts: { total: 17, filtered: 17, callable: 0, skipped: { "called-today": 17 } },
  next: null,
  page: { number: 1, size: 50, total: 17, pages: 1, query: "" },
  rows: [],
  round: { done: false, called: 0, allToday: false },
  redial: { available: 17, used: 0, limit: 1 },
  serverNow: "2026-12-09T01:00:05.000Z",
};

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

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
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

const normalized = (b: Element) => (b.textContent ?? "").replace(/\s+/g, " ").trim();
const buttonsIn = (el: ParentNode | null) => Array.from(el?.querySelectorAll("button") ?? []);
const barButton = (label: string) => buttonsIn(container).find((b) => normalized(b) === label && !b.closest('[role="dialog"]'));
const dialog = () => container.querySelector<HTMLElement>('[role="dialog"]');
const reason = () => container.querySelector<HTMLElement>('[data-testid="autocall-start-reason"]');

function need<T>(found: T | null | undefined, name: string): T {
  if (found === null || found === undefined) throw new Error(`${name} 을(를) 찾지 못했습니다`);
  return found;
}

const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

const click = async (b: HTMLButtonElement) => {
  await act(async () => {
    b.click();
  });
  await wait(0);
};

interface Post {
  url: string;
  body: string;
}

function installFetch(options: {
  engine?: EngineState;
  rows?: ExternalPrimaryRowsData;
  roundReply?: { status: number; body: unknown };
} = {}): Post[] {
  const posts: Post[] = [];
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if ((init?.method ?? "GET") === "POST") {
        posts.push({ url, body: String(init?.body ?? "") });
        if (url === ENDPOINTS.engineRound && options.roundReply) return json(options.roundReply.status, options.roundReply.body);
        return json(200, { success: true, data: { restarted: true } });
      }
      if (url.startsWith("/t/engine/state")) return json(200, { success: true, data: options.engine ?? ENGINE });
      if (url.startsWith("/t/rows") && !url.startsWith("/t/rows/")) return json(200, { success: true, data: options.rows ?? ALL_CALLED_ROWS });
      return json(404, { success: false, error: { code: "NOT_FOUND", message: "없음" } });
    }),
  );
  return posts;
}

async function mountScreen(): Promise<void> {
  await act(async () => {
    root.render(<PrimaryAutocallScreen userName="시험" partner="" isSuper isExclusive erpBaseUrl="" endpoints={ENDPOINTS} />);
  });
  await wait(0);
}

describe("오늘 건 번호도 처음부터 다시 걸기 — 단추와 확인 창(NO.1090)", () => {
  it("오늘 건 번호만 남았으면 「오토콜 시작」 자리에 다시 걸기 단추가 있고, 이유 한 줄이 함께 보인다", async () => {
    installFetch();
    await mountScreen();
    expect(barButton(REDIAL_LABEL)?.disabled).toBe(false);
    expect(barButton(START_LABEL)).toBeUndefined();
    expect(reason()?.textContent).toBe(ALL_CALLED);
  });

  it("누르면 건수를 적은 확인 창만 뜨고, 확인 전에는 아무 요청도 가지 않는다", async () => {
    const posts = installFetch();
    await mountScreen();
    await click(need(barButton(REDIAL_LABEL), "다시 걸기 단추"));
    expect(dialog()?.textContent).toContain("17개");
    expect(posts).toEqual([]);
  });

  it("확인하면 includeToday 로 바퀴를 연 뒤에 오토콜을 시작한다", async () => {
    const posts = installFetch();
    await mountScreen();
    await click(need(barButton(REDIAL_LABEL), "다시 걸기 단추"));
    await click(need(buttonsIn(dialog()).find((b) => normalized(b) === CONFIRM_LABEL), "확인 단추"));
    expect(posts.map((p) => p.url)).toEqual([ENDPOINTS.engineRound, ENDPOINTS.engineRuns]);
    expect(JSON.parse(posts[0].body)).toEqual({ includeToday: true });
    expect(dialog()).toBeNull();
  });

  it("취소하면 아무 요청도 가지 않고 창이 닫힌다", async () => {
    const posts = installFetch();
    await mountScreen();
    await click(need(barButton(REDIAL_LABEL), "다시 걸기 단추"));
    await click(need(buttonsIn(dialog()).find((b) => normalized(b) === "취소"), "취소 단추"));
    expect(dialog()).toBeNull();
    expect(posts).toEqual([]);
  });

  it("서버가 거절하면 창 안에 서버 글을 보이고 오토콜은 시작하지 않는다", async () => {
    const message = "오늘 다시 걸기 횟수를 모두 썼습니다.";
    const posts = installFetch({ roundReply: { status: 409, body: { success: false, error: { code: "REDIAL_LIMIT", message } } } });
    await mountScreen();
    await click(need(barButton(REDIAL_LABEL), "다시 걸기 단추"));
    await click(need(buttonsIn(dialog()).find((b) => normalized(b) === CONFIRM_LABEL), "확인 단추"));
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe(message);
    expect(posts.map((p) => p.url)).toEqual([ENDPOINTS.engineRound]);
  });

  it("한 바퀴를 다 돌았고 모두 오늘 건 번호면, 「처음부터 다시 걸기」 대신 다시 걸기 단추다", async () => {
    installFetch({ rows: { ...ALL_CALLED_ROWS, round: { done: true, called: 17, allToday: true } } });
    await mountScreen();
    expect(barButton(REDIAL_LABEL)?.disabled).toBe(false);
    expect(barButton("처음부터 다시 걸기")).toBeUndefined();
  });

  it("한 바퀴를 다 돌았지만 오늘 건 번호만은 아니면, 원래의 「처음부터 다시 걸기」 그대로다", async () => {
    installFetch({ rows: { ...ALL_CALLED_ROWS, round: { done: true, called: 30, allToday: false } } });
    await mountScreen();
    expect(barButton("처음부터 다시 걸기")?.disabled).toBe(false);
    expect(barButton(REDIAL_LABEL)).toBeUndefined();
    expect(reason()).toBeNull();
  });

  // NO.1115 자동 다시 걸기가 더 열지 못해 멈춘 화면 — 「처음부터 다시 걸기」를 눌러도 걸 번호가 없으니 까닭을 함께 보인다
  it("오늘 건 번호만 남은 채 하루 횟수를 다 썼으면 「처음부터 다시 걸기」 옆에 그 까닭이 보인다", async () => {
    installFetch({
      rows: { ...ALL_CALLED_ROWS, round: { done: true, called: 17, allToday: true }, redial: { available: 17, used: 1, limit: 1 } },
    });
    await mountScreen();
    expect(barButton(REDIAL_LABEL)).toBeUndefined();
    expect(reason()?.textContent).toBe("오늘 다시 걸기 횟수를 모두 썼습니다.");
  });
});

describe("오토콜 시작이 막힌 이유 한 줄(NO.1090)", () => {
  it("업무폰 연결이 끊겨 있으면 그 이유를 보이고, 다시 걸기 단추도 잠긴다", async () => {
    installFetch({ engine: { ...ENGINE, device: { ...ENGINE.device!, online: false } } });
    await mountScreen();
    expect(reason()?.textContent).toBe("업무폰 연결이 끊겨 있습니다.");
    expect(barButton(REDIAL_LABEL)?.disabled).toBe(true);
  });

  it("업무폰을 한 번도 연결하지 않았으면 끊겼다는 글 대신 먼저 연결하라고 알린다", async () => {
    installFetch({ engine: { ...ENGINE, device: null } });
    await mountScreen();
    expect(reason()?.textContent).toBe("업무폰을 먼저 연결해 주세요.");
  });

  it("다시 걸기 정보가 없는 답(옛 서버·기능 꺼짐)이면 단추는 「오토콜 시작」(잠김) 그대로이고 이유만 보인다", async () => {
    // 답은 JSON 으로 가므로 undefined 칸은 빠진다
    installFetch({ rows: { ...ALL_CALLED_ROWS, redial: undefined } });
    await mountScreen();
    expect(barButton(START_LABEL)?.disabled).toBe(true);
    expect(barButton(REDIAL_LABEL)).toBeUndefined();
    expect(reason()?.textContent).toBe(ALL_CALLED);
  });

  it("걸 수 있는 번호가 있으면 다시 걸기 단추도 이유 글도 없고 「오토콜 시작」이 눌린다", async () => {
    installFetch({
      rows: { ...ALL_CALLED_ROWS, counts: { total: 17, filtered: 17, callable: 3, skipped: { "called-today": 14 } } },
    });
    await mountScreen();
    expect(barButton(START_LABEL)?.disabled).toBe(false);
    expect(barButton(REDIAL_LABEL)).toBeUndefined();
    expect(reason()).toBeNull();
  });
});
