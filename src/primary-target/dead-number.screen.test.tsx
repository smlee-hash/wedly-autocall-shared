// @vitest-environment jsdom
// 0.9.2 1차 DB 오토콜 화면(PrimaryAutocallScreen·PrimaryResultModal)의 울리는 중 「결번 — 저장하고 다음 번호」 단추.
//  · callWindowTarget 이 받기 전 통화 단계에만 deadNumber 를 싣는다(옛 서버·받은 통화·결과 단계에는 칸 자체가 없다).
//  · 통화 창이 단추를 그리고, 누르면 같은 시도 번호를 한 번만 부른다.
//  · 화면 전체는 가짜 fetch 로 돌려, 누르면 결과 저장 주소(engineAttemptResult)에 {result:"결번"} 이 한 번만 가고 안내가 보이는지 본다.
// 0.9.3 — 단추는 그려진 직후 DEAD_NUMBER_ARM_MS(1.5초) 동안 눌러도 보내지 않고(번호가 바뀐 직후 늦은 누름 막기), 성공·실패 안내에는 업체 이름이 붙는다.
//  시간은 가짜 타이머로 흘린다. 같은 화면에서 Esc 는 보이는 맨 위 창(오늘 통화 내역 등 작은 창)부터 닫는다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEAD_NUMBER_ARM_MS, DEAD_NUMBER_WAIT_REASON } from "../screen/dead-number";
import PrimaryAutocallScreen from "./PrimaryAutocallScreen";
import PrimaryResultModal from "./PrimaryResultModal";
import { callWindowTarget } from "./primary-autocall-view";
import type { PrimaryTargetEndpoints } from "./endpoints";
import type { EngineState, ExternalPrimaryFilterSummary, ExternalPrimaryRowsData } from "./types";

const LABEL = "결번 — 저장하고 다음 번호";
const MARKED_LABEL = "결번 저장함 · 끊는 중";
const SAVED_TEXT = "「시험상사」 결번으로 저장했습니다 · 다음 번호로 넘어갑니다";
const CALL_ENDED_MESSAGE = "통화가 먼저 끝나 「부재」로 저장됐습니다.";
const CALL_ENDED_TOAST = `「시험상사」 ${CALL_ENDED_MESSAGE}`;

const DIALING = {
  id: "att-9",
  entryId: "e1",
  companyName: "시험상사",
  phoneMasked: "010-****-1234",
  status: "dialing",
  startedAt: "2026-12-09T01:00:00.000Z",
  answeredAt: null,
};
const RUN = { id: "r1", listId: "recall", listLabel: "재통화", filterCount: 0, status: "running", startedAt: "2026-12-09T00:50:00.000Z" };
const ENGINE: EngineState = {
  device: { model: "Galaxy", appVersion: "1.0", dialerRole: true, lastSeenAt: null, online: true },
  run: RUN,
  current: DIALING,
  pendingResult: null,
  today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
  withinHours: true,
  lastStop: null,
  primary: { enabled: true, autoContinue: true },
  serverNow: "2026-12-09T01:00:05.000Z",
};
const OPTS = { dismissedCallId: null, dismissedPendingId: null, activeTab: "list", otherModalOpen: false };

describe("callWindowTarget — 통화 창의 deadNumber", () => {
  it("받기 전 통화 단계 + canMarkDeadNumber 참 → deadNumber {attemptId, marked:false}", () => {
    const target = callWindowTarget({ ...ENGINE, current: { ...DIALING, canMarkDeadNumber: true } }, OPTS);
    expect(target).toEqual({
      id: "att-9",
      entryId: "e1",
      companyName: "시험상사",
      phoneMasked: "010-****-1234",
      phase: "calling",
      connected: false,
      deadNumber: { attemptId: "att-9", marked: false, companyName: "시험상사" },
    });
  });
  it("이미 결번으로 저장했으면(deadNumberMarked) marked:true", () => {
    const target = callWindowTarget({ ...ENGINE, current: { ...DIALING, canMarkDeadNumber: false, deadNumberMarked: true } }, OPTS);
    expect(target?.deadNumber).toEqual({ attemptId: "att-9", marked: true, companyName: "시험상사" });
  });
  it("두 칸이 없는 옛 서버·두 칸이 모두 거짓이면 deadNumber 칸이 없다", () => {
    expect(callWindowTarget(ENGINE, OPTS)).not.toHaveProperty("deadNumber");
    expect(callWindowTarget({ ...ENGINE, current: { ...DIALING, canMarkDeadNumber: false, deadNumberMarked: false } }, OPTS)).not.toHaveProperty("deadNumber");
  });
  it("받은 통화(active)·결과 단계에는 deadNumber 가 없다 — 두 칸이 참이어도", () => {
    const connected = callWindowTarget(
      { ...ENGINE, current: { ...DIALING, status: "active", answeredAt: "2026-12-09T01:00:03.000Z", canMarkDeadNumber: true, deadNumberMarked: true } },
      OPTS,
    );
    expect(connected?.connected).toBe(true);
    expect(connected).not.toHaveProperty("deadNumber");
    const result = callWindowTarget(
      {
        ...ENGINE,
        current: null,
        pendingResult: { id: "att-9", entryId: "e1", companyName: "시험상사", phoneMasked: "010-****-1234", status: "ended", talkSec: 12 },
      },
      OPTS,
    );
    expect(result?.phase).toBe("result");
    expect(result).not.toHaveProperty("deadNumber");
  });
  it("창을 닫았거나 목록 탭이 아니면 창 자체가 없다(그때는 상태 띠가 단추를 가진다)", () => {
    const engine = { ...ENGINE, current: { ...DIALING, canMarkDeadNumber: true } };
    expect(callWindowTarget(engine, { ...OPTS, dismissedCallId: "att-9" })).toBeNull();
    expect(callWindowTarget(engine, { ...OPTS, activeTab: "stats" })).toBeNull();
  });
});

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

const buttons = () => Array.from(container.querySelectorAll("button"));
const findButton = (text: string): HTMLButtonElement | undefined => buttons().find((b) => b.textContent?.trim() === text);
const deadButtons = () => buttons().filter((b) => b.textContent?.trim() === LABEL);
const statusTexts = () => Array.from(container.querySelectorAll('[role="status"]')).map((el) => el.textContent?.trim() ?? "");

function need<T>(found: T | null | undefined, name: string): T {
  if (found === null || found === undefined) throw new Error(`${name} 을(를) 찾지 못했습니다`);
  return found;
}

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

/** 결번 단추가 풀리는 때까지 흘린다 */
const arm = () => wait(DEAD_NUMBER_ARM_MS);

describe("PrimaryResultModal — 통화 창의 결번 단추", () => {
  const baseProps = {
    mode: "attempt" as const,
    companyName: "시험상사",
    phoneText: "010-****-1234",
    phoneMasked: "010-****-1234",
    addressText: "",
    phase: "calling" as const,
    onClose: () => undefined,
    onSubmit: () => Promise.resolve({ ok: true }),
  };

  it("받기 전 통화 단계에서 deadNumber 를 받으면 「결번 — 저장하고 다음 번호」 단추가 보이고, 누르면 그 시도 번호로 한 번 부른다", async () => {
    const onMark = vi.fn<(attemptId: string) => Promise<boolean>>().mockResolvedValue(true);
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} deadNumber={{ attemptId: "att-9", marked: false }} onMarkDeadNumber={onMark} />);
    });
    const dead = need(deadButtons()[0], "결번 단추");
    expect(deadButtons()).toHaveLength(1);
    // 닫기 ✕·결과 고르기·결과 저장 단추와 다른 칸에 있다
    expect(dead.parentElement?.contains(findButton("결과 저장") ?? null) ?? false).toBe(false);
    // 그린 직후에는 막혀 있어 눌러도 부르지 않는다 — 풀린 뒤에야 한 번 부른다
    expect(dead.disabled).toBe(true);
    await click(dead);
    expect(onMark).not.toHaveBeenCalled();
    await arm();
    await act(async () => {
      dead.click();
      dead.click();
    });
    expect(onMark).toHaveBeenCalledTimes(1);
    expect(onMark).toHaveBeenCalledWith("att-9");
    // 저장된 뒤에는 같은 시도로 다시 못 보낸다
    await click(need(deadButtons()[0], "결번 단추"));
    expect(onMark).toHaveBeenCalledTimes(1);
  });

  it("저장에 실패하면(false) 단추가 다시 눌린다", async () => {
    const onMark = vi.fn<(attemptId: string) => Promise<boolean>>().mockResolvedValue(false);
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} deadNumber={{ attemptId: "att-9", marked: false }} onMarkDeadNumber={onMark} />);
    });
    await arm();
    await click(need(deadButtons()[0], "결번 단추"));
    expect(need(deadButtons()[0], "결번 단추").disabled).toBe(false);
    await click(need(deadButtons()[0], "결번 단추"));
    expect(onMark).toHaveBeenCalledTimes(2);
  });

  it("이미 저장했으면(marked) 단추 대신 「결번 저장함 · 끊는 중」", async () => {
    const onMark = vi.fn<(attemptId: string) => Promise<boolean>>();
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} deadNumber={{ attemptId: "att-9", marked: true }} onMarkDeadNumber={onMark} />);
    });
    expect(deadButtons()).toHaveLength(0);
    expect(statusTexts()).toContain(MARKED_LABEL);
  });

  it("deadNumber 가 없거나 받은 통화·결과 단계·직접 방문접수 창에는 단추가 없다", async () => {
    const onMark = vi.fn<(attemptId: string) => Promise<boolean>>();
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} onMarkDeadNumber={onMark} />);
    });
    expect(deadButtons()).toHaveLength(0);
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} connected deadNumber={{ attemptId: "att-9", marked: false }} onMarkDeadNumber={onMark} />);
    });
    expect(deadButtons()).toHaveLength(0);
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} phase="result" deadNumber={{ attemptId: "att-9", marked: false }} onMarkDeadNumber={onMark} />);
    });
    expect(deadButtons()).toHaveLength(0);
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} mode="direct-visit" deadNumber={{ attemptId: "att-9", marked: false }} onMarkDeadNumber={onMark} />);
    });
    expect(deadButtons()).toHaveLength(0);
    expect(onMark).not.toHaveBeenCalled();
  });
});

// ── 화면 전체(가짜 통신) ──────────────────────────────────────────────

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

const ROWS: ExternalPrimaryRowsData = {
  filterSummary: FILTER,
  counts: { total: 0, filtered: 0, callable: 0, skipped: {} },
  next: null,
  page: { number: 1, size: 50, total: 0, pages: 1, query: "" },
  rows: [],
  serverNow: "2026-12-09T01:00:05.000Z",
};

interface ScreenServer {
  posts: Array<{ url: string; body: unknown }>;
  setCurrent: (current: EngineState["current"]) => void;
  /** 결과 저장 POST 에 줄 답 — 안 주면 성공 */
  postReply: { status: number; body: unknown };
}

function installScreenFetch(initial: EngineState["current"]): ScreenServer {
  let current = initial;
  const server: ScreenServer = {
    posts: [],
    setCurrent: (next) => {
      current = next;
    },
    postReply: { status: 200, body: { success: true, data: {} } },
  };
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if ((init?.method ?? "GET") === "POST") {
        server.posts.push({ url, body: JSON.parse(String(init?.body ?? "null")) });
        return json(server.postReply.status, server.postReply.body);
      }
      if (url.startsWith("/t/engine/state")) return json(200, { success: true, data: { ...ENGINE, current } });
      if (url.startsWith("/t/rows") && !url.startsWith("/t/rows/")) return json(200, { success: true, data: ROWS });
      return json(404, { success: false, error: { code: "NOT_FOUND", message: "없음" } });
    }),
  );
  return server;
}

async function mountScreen(): Promise<void> {
  await act(async () => {
    root.render(<PrimaryAutocallScreen userName="시험" partner="" isSuper isExclusive erpBaseUrl="" endpoints={ENDPOINTS} />);
  });
  // 처음 상태·목록 읽기가 끝나도록 한 번 더 흘린다
  await wait(0);
}

describe("PrimaryAutocallScreen — 울리는 중 결번 단추(가짜 통신)", () => {
  it("서버가 canMarkDeadNumber 를 보낸 울리는 중 통화 — 통화 창에 단추가 하나 보이고, 누르면 결과 저장 주소에 {result:'결번'} 이 한 번 가며 안내가 뜬다", async () => {
    const server = installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    await mountScreen();
    expect(deadButtons()).toHaveLength(1);
    await arm();

    await act(async () => {
      deadButtons()[0].click();
      deadButtons()[0].click();
    });
    await wait(0);

    expect(server.posts).toEqual([{ url: "/t/engine/attempts/att-9/result", body: { result: "결번", memo: "" } }]);
    expect(statusTexts()).toContain(SAVED_TEXT);
  });

  it("서버가 이어서 deadNumberMarked 를 보내면 단추 대신 「결번 저장함 · 끊는 중」이 보인다", async () => {
    const server = installScreenFetch({ ...DIALING, canMarkDeadNumber: false, deadNumberMarked: true });
    await mountScreen();
    expect(deadButtons()).toHaveLength(0);
    expect(statusTexts()).toContain(MARKED_LABEL);
    expect(server.posts).toHaveLength(0);
  });

  it("409 CALL_ENDED_FIRST — 「업체 이름」 뒤에 서버 메시지를 그대로 안내로 보이고, 단추는 다시 눌린다", async () => {
    const server = installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    server.postReply = { status: 409, body: { success: false, error: { code: "CALL_ENDED_FIRST", message: CALL_ENDED_MESSAGE } } };
    await mountScreen();
    await arm();
    await click(need(deadButtons()[0], "결번 단추"));
    await wait(0);
    // 서버 메시지 그대로, 어느 업체 일인지 이름을 앞에 붙여 보인다
    expect(statusTexts()).toContain(CALL_ENDED_TOAST);
    expect(statusTexts()).not.toContain(SAVED_TEXT);
    expect(server.posts).toHaveLength(1);
  });

  it("두 칸이 없는 옛 서버 — 단추가 없다(기존 화면 그대로)", async () => {
    installScreenFetch(DIALING);
    await mountScreen();
    expect(deadButtons()).toHaveLength(0);
    expect(container.textContent).not.toContain("결번 —");
  });

  it("통화 창을 닫으면 상태 띠가 같은 단추를 가지고, 창과 띠에 동시에 둘이 보이지 않는다", async () => {
    installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    await mountScreen();
    expect(deadButtons()).toHaveLength(1);
    await click(need(container.querySelector<HTMLButtonElement>('button[aria-label="닫기"]'), "창 닫기 ✕"));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(deadButtons()).toHaveLength(1);
  });

  it("그린 직후에는 단추가 막혀 있어 눌러도 아무것도 보내지 않는다 — 풀린 뒤에야 한 번 간다", async () => {
    const server = installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    await mountScreen();
    expect(need(deadButtons()[0], "결번 단추").disabled).toBe(true);
    await click(need(deadButtons()[0], "결번 단추"));
    await wait(0);
    expect(server.posts).toHaveLength(0);

    await arm();
    expect(need(deadButtons()[0], "결번 단추").disabled).toBe(false);
    await click(need(deadButtons()[0], "결번 단추"));
    await wait(0);
    expect(server.posts).toHaveLength(1);
  });

  it("A 업체가 끝나고 폴링으로 B 로 바뀐 직후 B 의 새 단추를 눌러도 B 를 결번으로 저장하지 않고, 풀린 뒤에는 B 의 이름으로 저장·안내한다", async () => {
    const server = installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    await mountScreen();
    await arm();
    expect(need(deadButtons()[0], "A 결번 단추").disabled).toBe(false);

    // 다음 폴링(2초 사슬)에서 current 가 B 로 바뀐다 — B 가 그려지는 즉시 멈추도록 100ms 씩 흘린다
    server.setCurrent({ ...DIALING, id: "att-10", entryId: "e2", companyName: "다음상사", phoneMasked: "010-****-5678", canMarkDeadNumber: true });
    for (let waited = 0; waited < 6000 && !container.textContent?.includes("다음상사"); waited += 100) await wait(100);
    expect(container.textContent).toContain("다음상사");
    expect(need(deadButtons()[0], "B 결번 단추").disabled).toBe(true);
    await click(need(deadButtons()[0], "B 결번 단추"));
    await wait(0);
    expect(server.posts).toHaveLength(0);

    await arm();
    await click(need(deadButtons()[0], "B 결번 단추"));
    await wait(0);
    expect(server.posts).toEqual([{ url: "/t/engine/attempts/att-10/result", body: { result: "결번", memo: "" } }]);
    expect(statusTexts()).toContain("「다음상사」 결번으로 저장했습니다 · 다음 번호로 넘어갑니다");
  });

  it("통화 창을 닫아 상태 띠의 단추를 눌러도 같은 안내가 업체 이름과 함께 뜬다", async () => {
    const server = installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    await mountScreen();
    await click(need(container.querySelector<HTMLButtonElement>('button[aria-label="닫기"]'), "창 닫기 ✕"));
    await arm();
    await click(need(deadButtons()[0], "띠의 결번 단추"));
    await wait(0);
    expect(server.posts).toHaveLength(1);
    expect(statusTexts()).toContain(SAVED_TEXT);
  });
});

describe("PrimaryAutocallScreen — 상태 묻기(2초)가 몇 번 지난 뒤에도(0.9.4)", () => {
  /** 화면이 서버 상태를 물은 횟수 */
  const stateFetchCount = () => vi.mocked(fetch).mock.calls.filter(([input]) => String(input).startsWith("/t/engine/state")).length;

  it("2초 폴링이 여러 번 지나도 풀린 결번 단추는 다시 막히지 않고 하나만 보이며, 그 뒤에도 한 번만 보낸다", async () => {
    const server = installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    await mountScreen();
    await arm();
    expect(need(deadButtons()[0], "결번 단추").disabled).toBe(false);

    for (let round = 1; round <= 3; round += 1) {
      const before = stateFetchCount();
      await wait(2100);
      // 폴링이 실제로 돌았고(새 상태 → 새 view 객체), 그래도 단추는 그대로 눌린다
      expect(stateFetchCount(), `${round}번째 대기 동안 상태 묻기`).toBeGreaterThan(before);
      expect(deadButtons(), `${round}번째 대기 뒤 결번 단추 수`).toHaveLength(1);
      expect(need(deadButtons()[0], "결번 단추").disabled, `${round}번째 폴링 뒤 단추 막힘`).toBe(false);
    }

    await click(need(deadButtons()[0], "결번 단추"));
    await wait(0);
    expect(server.posts).toEqual([{ url: "/t/engine/attempts/att-9/result", body: { result: "결번", memo: "" } }]);
  });

  it("저장한 뒤 폴링이 이어져도 서버가 아직 누를 수 있다고 하면 단추는 잠긴 채 두 번 보내지 않고, 서버가 저장함을 알리면 「결번 저장함 · 끊는 중」으로 바뀐다 — 성공 안내는 5초 뒤에 사라진다", async () => {
    const server = installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    await mountScreen();
    await arm();
    await click(need(deadButtons()[0], "결번 단추"));
    await wait(0);
    expect(server.posts).toHaveLength(1);
    expect(statusTexts()).toContain(SAVED_TEXT);

    // 폰이 아직 끊기 전 — 서버는 계속 canMarkDeadNumber 를 준다
    const before = stateFetchCount();
    await wait(2100);
    expect(stateFetchCount()).toBeGreaterThan(before);
    expect(deadButtons()).toHaveLength(1);
    expect(need(deadButtons()[0], "결번 단추").disabled).toBe(true);
    await click(need(deadButtons()[0], "결번 단추"));
    await wait(0);
    expect(server.posts).toHaveLength(1);
    expect(statusTexts()).toContain(SAVED_TEXT);

    // 서버가 저장함을 알린다
    server.setCurrent({ ...DIALING, canMarkDeadNumber: false, deadNumberMarked: true });
    await wait(2100);
    expect(deadButtons()).toHaveLength(0);
    expect(statusTexts()).toContain(MARKED_LABEL);
    // 성공 안내는 4.2초 지난 지금도 남아 있고
    expect(statusTexts()).toContain(SAVED_TEXT);
    // 5초가 지나면 사라지지만 「결번 저장함」은 남고, 다시 보내지도 않는다
    await wait(1000);
    expect(statusTexts()).not.toContain(SAVED_TEXT);
    expect(statusTexts()).toContain(MARKED_LABEL);
    expect(server.posts).toHaveLength(1);
  });

  it("폴링이 이어지는 동안 결번 저장이 연달아 실패해도 두 번째 실패 안내가 첫 안내의 5초 타이머에 지워지지 않는다", async () => {
    const server = installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    server.postReply = { status: 409, body: { success: false, error: { code: "CALL_ENDED_FIRST", message: CALL_ENDED_MESSAGE } } };
    await mountScreen();
    await arm();

    await click(need(deadButtons()[0], "결번 단추"));
    await wait(0);
    expect(statusTexts()).toContain(CALL_ENDED_TOAST);

    // 4초 뒤(폴링 두 번) 다시 눌러 또 실패 — 첫 안내의 5초 타이머는 1초 뒤 끝난다
    await wait(4000);
    expect(need(deadButtons()[0], "결번 단추").disabled).toBe(false);
    await click(need(deadButtons()[0], "결번 단추"));
    await wait(0);
    expect(server.posts).toHaveLength(2);

    // 첫 실패로부터 6초 — 첫 안내의 타이머가 살아 있었다면 이미 지워졌다
    await wait(2000);
    expect(statusTexts()).toContain(CALL_ENDED_TOAST);
    await wait(3000);
    expect(statusTexts()).not.toContain(CALL_ENDED_TOAST);
  });
});

describe("PrimaryAutocallScreen — 막힌 1.5초 동안 이유 표시(0.9.4)", () => {
  const reasonShown = (b: HTMLButtonElement): boolean => {
    const id = b.getAttribute("aria-describedby");
    return id !== null && container.querySelector(`[id="${id}"]`)?.textContent === DEAD_NUMBER_WAIT_REASON && b.title === DEAD_NUMBER_WAIT_REASON;
  };

  it("통화 창의 결번 단추 — 그린 직후 이유가 붙고, 풀리면 사라진다", async () => {
    installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    await mountScreen();
    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(reasonShown(need(deadButtons()[0], "막힌 결번 단추"))).toBe(true);
    await arm();
    const armed = need(deadButtons()[0], "풀린 결번 단추");
    expect(armed.hasAttribute("title")).toBe(false);
    expect(armed.hasAttribute("aria-describedby")).toBe(false);
  });

  it("상태 띠의 결번 단추(통화 창을 닫은 뒤) — 같은 이유가 붙고, 풀리면 사라진다", async () => {
    installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    await mountScreen();
    await arm();
    await click(need(container.querySelector<HTMLButtonElement>('button[aria-label="닫기"]'), "창 닫기 ✕"));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    // 띠의 단추는 창을 닫으며 새로 그려져 다시 막힌다
    const banner = need(deadButtons()[0], "띠의 결번 단추");
    expect(banner.disabled).toBe(true);
    expect(reasonShown(banner)).toBe(true);
    await arm();
    const armed = need(deadButtons()[0], "풀린 띠의 결번 단추");
    expect(armed.hasAttribute("title")).toBe(false);
    expect(armed.hasAttribute("aria-describedby")).toBe(false);
  });
});

describe("PrimaryAutocallScreen — Esc 는 보이는 맨 위 창부터(0.9.3)", () => {
  const PENDING = { id: "att-9", entryId: "e1", companyName: "시험상사", phoneMasked: "010-****-1234", status: "ended", talkSec: 12 };

  it("통화 결과 창 위에 「오늘 통화 내역」 창이 떠 있으면 첫 Esc 는 오늘 통화 창만 닫고, 다음 Esc 가 통화 결과 창을 닫는다", async () => {
    installScreenFetch(null);
    // 결과 입력 칸(결과 단계) — current 는 없고 결과 대기만 있다
    const fetchFn = vi.mocked(fetch);
    fetchFn.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (url.startsWith("/t/engine/state")) return json(200, { success: true, data: { ...ENGINE, current: null, pendingResult: PENDING } });
      if (url.startsWith("/t/rows") && !url.startsWith("/t/rows/")) return json(200, { success: true, data: ROWS });
      return json(404, { success: false, error: { code: "NOT_FOUND", message: "없음" } });
    });
    await mountScreen();
    const dialogs = () => Array.from(container.querySelectorAll('[role="dialog"]'));
    expect(dialogs()).toHaveLength(1);
    expect(findButton("결과 저장")?.textContent?.trim()).toBe("결과 저장");

    await click(need(findButton("오늘 통화 내역"), "오늘 통화 내역 단추"));
    expect(dialogs()).toHaveLength(2);

    const escape = () =>
      act(async () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      });
    await escape();
    // 보이는 맨 위(오늘 통화 내역)만 닫혔고, 아래 통화 결과 창은 그대로다
    expect(dialogs()).toHaveLength(1);
    expect(findButton("결과 저장")?.textContent?.trim()).toBe("결과 저장");

    await escape();
    expect(dialogs()).toHaveLength(0);
  });
});
