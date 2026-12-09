// @vitest-environment jsdom
// 0.9.2 1차 DB 오토콜 화면(PrimaryAutocallScreen·PrimaryResultModal)의 울리는 중 「결번 — 저장하고 다음 번호」 단추.
//  · callWindowTarget 이 받기 전 통화 단계에만 deadNumber 를 싣는다(옛 서버·받은 통화·결과 단계에는 칸 자체가 없다).
//  · 통화 창이 단추를 그리고, 누르면 같은 시도 번호를 한 번만 부른다.
//  · 화면 전체는 가짜 fetch 로 돌려, 누르면 결과 저장 주소(engineAttemptResult)에 {result:"결번"} 이 한 번만 가고 안내가 보이는지 본다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryAutocallScreen from "./PrimaryAutocallScreen";
import PrimaryResultModal from "./PrimaryResultModal";
import { callWindowTarget } from "./primary-autocall-view";
import type { PrimaryTargetEndpoints } from "./endpoints";
import type { EngineState, ExternalPrimaryFilterSummary, ExternalPrimaryRowsData } from "./types";

const LABEL = "결번 — 저장하고 다음 번호";
const MARKED_LABEL = "결번 저장함 · 끊는 중";
const SAVED_TEXT = "결번으로 저장했습니다 · 다음 번호로 넘어갑니다";
const CALL_ENDED_MESSAGE = "통화가 먼저 끝나 「부재」로 저장됐습니다.";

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
      deadNumber: { attemptId: "att-9", marked: false },
    });
  });
  it("이미 결번으로 저장했으면(deadNumberMarked) marked:true", () => {
    const target = callWindowTarget({ ...ENGINE, current: { ...DIALING, canMarkDeadNumber: false, deadNumberMarked: true } }, OPTS);
    expect(target?.deadNumber).toEqual({ attemptId: "att-9", marked: true });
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
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("PrimaryAutocallScreen — 울리는 중 결번 단추(가짜 통신)", () => {
  it("서버가 canMarkDeadNumber 를 보낸 울리는 중 통화 — 통화 창에 단추가 하나 보이고, 누르면 결과 저장 주소에 {result:'결번'} 이 한 번 가며 안내가 뜬다", async () => {
    const server = installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    await mountScreen();
    expect(deadButtons()).toHaveLength(1);

    await act(async () => {
      deadButtons()[0].click();
      deadButtons()[0].click();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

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

  it("409 CALL_ENDED_FIRST — 서버 메시지를 그대로 안내로 보이고, 단추는 다시 눌린다", async () => {
    const server = installScreenFetch({ ...DIALING, canMarkDeadNumber: true });
    server.postReply = { status: 409, body: { success: false, error: { code: "CALL_ENDED_FIRST", message: CALL_ENDED_MESSAGE } } };
    await mountScreen();
    await click(need(deadButtons()[0], "결번 단추"));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(statusTexts()).toContain(CALL_ENDED_MESSAGE);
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
});
