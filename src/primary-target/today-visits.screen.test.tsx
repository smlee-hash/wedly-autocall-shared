// @vitest-environment jsdom
// NO.927 1차 DB 오토콜 화면(PrimaryAutocallScreen)의 「오늘 방문접수 전환」 카드.
//  · 서버가 상태 응답 today.totals.visits 를 주면 그 값을 보인다(오늘 줄 목록에 방문접수 줄이 더 적어도).
//  · 그 칸이 없는 옛 서버 응답이면 today.rows 중 결과가 「방문접수」 인 줄 수를 보인다.
//  · 목록의 「방문접수」 단추로 저장하면 목록과 함께 상태도 바로 다시 읽어, 타이머를 더 돌리지 않아도 카드 숫자가 바뀐다.
// 준비 방식은 dead-number.screen.test.tsx 와 같다 — 가짜 fetch 로 화면 전체를 돌리고, 시간은 가짜 타이머로 흘린다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryAutocallScreen from "./PrimaryAutocallScreen";
import { notifyAutocallResultEdited } from "../screen/result-edited";
import type { PrimaryTargetEndpoints } from "./endpoints";
import type { EngineState, ExternalPrimaryFilterSummary, ExternalPrimaryRow, ExternalPrimaryRowsData } from "./types";

const CARD_TITLE = "오늘 방문접수 전환";

type TodayRow = EngineState["today"]["rows"][number];
type TodayTotals = EngineState["today"]["totals"];

const todayRow = (id: string, result: string | null): TodayRow => ({
  id,
  at: "2026-12-10T01:00:00.000Z",
  companyName: "시험상사",
  phoneMasked: "010-****-0000",
  result,
  ringSec: 5,
  talkSec: result === "부재" ? 0 : 30,
  connected: result !== "부재",
});

const TOTALS_BASE: TodayTotals = { calls: 4, connected: 3, noAnswer: 1, spentSec: 120 };

const engineWith = (totals: TodayTotals, rows: TodayRow[]): EngineState => ({
  device: { model: "Galaxy", appVersion: "1.0", dialerRole: true, lastSeenAt: null, online: true },
  run: null,
  current: null,
  pendingResult: null,
  today: { totals, rows },
  withinHours: true,
  lastStop: null,
  primary: { enabled: true, autoContinue: true },
  serverNow: "2026-12-10T01:00:05.000Z",
});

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

const ROW: ExternalPrimaryRow = {
  id: "r1",
  companyName: "시험상사",
  ceoName: "홍길동",
  phone: "010-****-0000",
  businessAddress: "서울 시험구 시험로 1",
  businessType: "개인",
  bizno: "000-00-00000",
  progressStatus: "대기",
  dbCategory: "",
  mainBusiness: "",
  lastYearRevenue: "",
  employeeCount: "",
  customerMessage: "",
  registeredAt: "2026-12-01",
  visitTaxEntryId: "",
  visitLinkedAt: "",
  visited: false,
  latestMemo: "",
  commentCount: 0,
  callable: true,
  rank: 1,
  skipReason: null,
  skipReasonLabel: "",
};

const ROWS: ExternalPrimaryRowsData = {
  filterSummary: FILTER,
  counts: { total: 1, filtered: 1, callable: 1, skipped: {} },
  next: null,
  page: { number: 1, size: 50, total: 1, pages: 1, query: "" },
  rows: [ROW],
  serverNow: "2026-12-10T01:00:05.000Z",
};

interface ScreenServer {
  /** 다음 상태 읽기부터 줄 상태 */
  setEngine: (engine: EngineState) => void;
  /** 다음 상태 읽기 하나를 붙잡는다 — 보낸 때의 상태를 기억해 두었다가, 돌려받은 함수를 부르면 그제야 답한다 */
  holdNextState: () => () => void;
  posts: Array<{ url: string; body: unknown }>;
}

function installFetch(initial: EngineState): ScreenServer {
  let engine = initial;
  let heldGate: Promise<void> | null = null;
  const server: ScreenServer = {
    setEngine: (next) => {
      engine = next;
    },
    holdNextState: () => {
      let release: () => void = () => {};
      heldGate = new Promise<void>((resolve) => {
        release = resolve;
      });
      return () => release();
    },
    posts: [],
  };
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if ((init?.method ?? "GET") === "POST") {
        server.posts.push({ url, body: JSON.parse(String(init?.body ?? "null")) });
        return json(200, { success: true, data: { handoff: { status: "created" } } });
      }
      if (url.startsWith("/t/engine/state")) {
        const sent = engine;
        const gate = heldGate;
        heldGate = null;
        if (gate) await gate;
        return json(200, { success: true, data: sent });
      }
      if (url.startsWith("/t/rows") && !url.startsWith("/t/rows/")) return json(200, { success: true, data: ROWS });
      return json(404, { success: false, error: { code: "NOT_FOUND", message: "없음" } });
    }),
  );
  return server;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  // 통신 답(Response)은 진짜 마이크로태스크로 흐르게 두고, 화면이 쓰는 타이머만 가짜로 한다
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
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
  vi.unstubAllGlobals();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

function need<T>(found: T | null | undefined, name: string): T {
  if (found === null || found === undefined) throw new Error(`${name} 을(를) 찾지 못했습니다`);
  return found;
}

const findButton = (text: string): HTMLButtonElement | undefined =>
  Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === text);

async function click(button: HTMLButtonElement): Promise<void> {
  await act(async () => {
    button.click();
  });
}

/** 가짜 시간을 흘린다 — 타이머가 바꾼 상태가 그려지고 통신 답이 처리되도록 act 안에서 */
const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

async function mountScreen(): Promise<void> {
  await act(async () => {
    root.render(<PrimaryAutocallScreen userName="시험" partner="" isSuper isExclusive erpBaseUrl="" endpoints={ENDPOINTS} />);
  });
  // 처음 상태·목록 읽기가 끝나도록 한 번 더 흘린다
  await wait(0);
}

/** 「오늘 방문접수 전환」 카드의 숫자 글 — 카드 제목 바로 아래 줄 */
function visitCardText(): string {
  const title = need(
    Array.from(container.querySelectorAll("p")).find((p) => p.textContent?.trim() === CARD_TITLE),
    `「${CARD_TITLE}」 카드 제목`,
  );
  return need(title.nextElementSibling, "카드 숫자 줄").textContent?.trim() ?? "";
}

const stateFetchCount = () => vi.mocked(fetch).mock.calls.filter(([input]) => String(input).startsWith("/t/engine/state")).length;
const rowsFetchCount = () =>
  vi.mocked(fetch).mock.calls.filter(([input]) => String(input).startsWith("/t/rows") && !String(input).startsWith("/t/rows/")).length;

describe("PrimaryAutocallScreen — 「오늘 방문접수 전환」 카드(NO.927)", () => {
  it("서버가 today.totals.visits 를 주면 오늘 줄 목록의 방문접수 줄 수가 아니라 그 값(3건)을 보인다", async () => {
    // 줄 목록에는 방문접수가 1줄뿐이다 — 단추 방문접수 등은 줄 목록에 없고 서버의 합계에만 들어 있다
    installFetch(engineWith({ ...TOTALS_BASE, visits: 3 }, [todayRow("a1", "방문접수"), todayRow("a2", "부재")]));
    await mountScreen();
    expect(visitCardText()).toBe("3건");
  });

  it("visits 칸이 없는 옛 서버 응답이면 오늘 줄 목록 중 결과가 「방문접수」 인 줄 수(2건)를 보인다", async () => {
    installFetch(engineWith(TOTALS_BASE, [todayRow("a1", "방문접수"), todayRow("a2", "부재"), todayRow("a3", "방문접수")]));
    await mountScreen();
    expect(visitCardText()).toBe("2건");
  });

  it("visits 칸도 방문접수 줄도 없으면 0건을 보인다", async () => {
    installFetch(engineWith(TOTALS_BASE, [todayRow("a1", "부재")]));
    await mountScreen();
    expect(visitCardText()).toBe("0건");
  });

  it("목록의 「방문접수」 단추로 저장하면 목록과 함께 상태도 바로 다시 읽어, 타이머를 더 돌리지 않아도 카드 숫자가 0건에서 1건으로 바뀐다", async () => {
    const server = installFetch(engineWith({ ...TOTALS_BASE, visits: 0 }, []));
    await mountScreen();
    expect(visitCardText()).toBe("0건");

    // 서버는 단추 방문접수를 센다 — 저장이 끝난 뒤 상태 응답은 visits 1
    server.setEngine(engineWith({ ...TOTALS_BASE, visits: 1 }, []));

    await click(need(findButton("방문접수"), "목록의 방문접수 단추"));
    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    const stateBefore = stateFetchCount();
    const rowsBefore = rowsFetchCount();
    // 저장 전에는 상태를 다시 읽지 않았으므로 카드는 그대로다
    expect(visitCardText()).toBe("0건");

    await click(need(findButton("방문접수 저장"), "방문접수 저장 단추"));
    // 가짜 통신 답이 처리되도록 아주 조금만 흘린다 — 2~5초 상태 묻기 타이머에는 닿지 않는다
    await wait(0);

    expect(server.posts).toEqual([{ url: "/t/rows/r1/visit", body: { memo: "" } }]);
    // 저장 성공 뒤 상태·목록을 한 번씩 바로 다시 읽었고
    expect(stateFetchCount()).toBe(stateBefore + 1);
    expect(rowsFetchCount()).toBe(rowsBefore + 1);
    // 그 응답이 카드에 그려졌다
    expect(visitCardText()).toBe("1건");
    // 저장이 끝나면 창이 닫힌다
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe("PrimaryAutocallScreen — 녹음 결과 고침 뒤 오늘 합계(NO.975)", () => {
  it("결과 고침 알림을 받으면 상태·목록을 바로 다시 읽어 「· 기계 응답 N건」 이 붙는다", async () => {
    const server = installFetch(engineWith(TOTALS_BASE, []));
    await mountScreen();
    expect(container.textContent).toContain("연결 3 · 부재 자동 처리 1건");
    expect(container.textContent).not.toContain("기계 응답 1건");

    // 녹음 목록에서 연결된 통화 하나를 기계 응답으로 고쳤다 — 서버 합계는 연결 2·기계 응답 1
    server.setEngine(engineWith({ ...TOTALS_BASE, connected: 2, machine: 1 }, []));
    const stateBefore = stateFetchCount();
    const rowsBefore = rowsFetchCount();

    await act(async () => notifyAutocallResultEdited({ attemptId: "a1", result: "기계 응답" }));
    await wait(0); // 2~5초 상태 묻기 타이머에는 닿지 않는다

    expect(stateFetchCount()).toBe(stateBefore + 1);
    expect(rowsFetchCount()).toBe(rowsBefore + 1);
    expect(container.textContent).toContain("연결 2 · 부재 자동 처리 1건 · 기계 응답 1건");
  });

  it("고치기 전에 떠난 정기 상태 읽기가 고친 뒤 읽기보다 늦게 와도 옛 합계로 덮지 않는다", async () => {
    const server = installFetch(engineWith(TOTALS_BASE, []));
    await mountScreen();
    expect(container.textContent).toContain("연결 3 · 부재 자동 처리 1건");

    // 5초 정기 읽기가 고치기 전 상태(연결 3)로 떠나 답이 늦어진다
    const releaseOldPoll = server.holdNextState();
    const stateBefore = stateFetchCount();
    await wait(5000);
    expect(stateFetchCount()).toBe(stateBefore + 1);

    // 그 사이 녹음 목록에서 기계 응답으로 고쳤다 — 알림 뒤 읽기는 바로 새 합계를 받는다
    server.setEngine(engineWith({ ...TOTALS_BASE, connected: 2, machine: 1 }, []));
    await act(async () => notifyAutocallResultEdited({ attemptId: "a1", result: "기계 응답" }));
    await wait(0);
    expect(stateFetchCount()).toBe(stateBefore + 2);
    expect(container.textContent).toContain("연결 2 · 부재 자동 처리 1건 · 기계 응답 1건");

    // 늦은 옛 답이 이제 도착해도 화면은 새 합계 그대로다
    releaseOldPoll();
    await wait(0);
    expect(container.textContent).toContain("연결 2 · 부재 자동 처리 1건 · 기계 응답 1건");
    expect(container.textContent).not.toContain("연결 3 · 부재 자동 처리 1건");
  });
});
