// @vitest-environment jsdom
// 0.9.7 NO.940 통화 창의 「■ 오토콜 멈춤」 — 통화 창(PrimaryResultModal)이 화면 전체를 덮어 아래 막대의 「오토콜 멈춤」을 누를 수 없었다.
// 전화가 기계음(자동 응답·음성 사서함)으로 넘어가 「통화 연결됨」이 되면 창에 끊을 단추가 하나도 없어 직원이 휴대폰에서 끊었다.
//  · 통화 단계(거는 중·울림·받음)의 통화 창 맨 위에 옛 통화 칸(NO.799)과 같은 「■ 오토콜 멈춤」을 칸 폭 그대로 둔다 — 누르면 막대와 같은 멈춤 요청이 간다.
//    ERP 는 받은 통화면 「받음」으로 닫고 폰이 그 통화를 끊으며, 받기 전이면 폰이 발신을 거둔다(runs.ts stopRun · flow.ts nextDeviceAction).
//  · 결과 단계·직접 방문접수 창에는 없다. 결번 단추와는 업체 정보 표를 사이에 두고 떨어뜨린다(멈추려다 결번을 누르지 않게).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryAutocallScreen from "./PrimaryAutocallScreen";
import PrimaryResultModal from "./PrimaryResultModal";
import type { PrimaryTargetEndpoints } from "./endpoints";
import type { EngineState, ExternalPrimaryFilterSummary, ExternalPrimaryRowsData } from "./types";

const STOP_LABEL = "■ 오토콜 멈춤";
const STOPPING_LABEL = "■ 멈추는 중…";
const DEAD_LABEL = "결번 — 저장하고 다음 번호";

const DIALING = {
  id: "att-9",
  entryId: "e1",
  companyName: "시험상사",
  phoneMasked: "010-****-1234",
  status: "dialing",
  startedAt: "2026-12-09T01:00:00.000Z",
  answeredAt: null,
};
const ANSWERED = { ...DIALING, status: "active", answeredAt: "2026-12-09T01:00:03.000Z" };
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

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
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

const dialog = () => container.querySelector<HTMLElement>('[role="dialog"]');
const buttonsIn = (el: ParentNode | null) => Array.from(el?.querySelectorAll("button") ?? []);
const normalized = (b: Element) => (b.textContent ?? "").replace(/\s+/g, " ").trim();
const windowStopButtons = () => buttonsIn(dialog()).filter((b) => normalized(b) === STOP_LABEL || normalized(b) === STOPPING_LABEL);

function need<T>(found: T | null | undefined, name: string): T {
  if (found === null || found === undefined) throw new Error(`${name} 을(를) 찾지 못했습니다`);
  return found;
}

const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe("PrimaryResultModal — 통화 창의 「■ 오토콜 멈춤」(0.9.7)", () => {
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

  it("거는 중·울림(받기 전) — 단추가 하나 보이고, 누르면 멈춤을 한 번 부른다", async () => {
    const onStop = vi.fn();
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} onStopAutocall={onStop} />);
    });
    const stop = need(windowStopButtons()[0], "멈춤 단추");
    expect(windowStopButtons()).toHaveLength(1);
    expect(normalized(stop)).toBe(STOP_LABEL);
    expect(stop.disabled).toBe(false);
    await act(async () => {
      stop.click();
    });
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("받음(기계음·자동 응답이 받아도 「통화 연결됨」) — 단추가 그대로 보인다", async () => {
    const onStop = vi.fn();
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} connected onStopAutocall={onStop} />);
    });
    expect(container.textContent).toContain("통화 연결됨");
    await act(async () => {
      need(windowStopButtons()[0], "멈춤 단추").click();
    });
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("멈추는 중이면 「■ 멈추는 중…」으로 바뀌고 눌리지 않는다", async () => {
    const onStop = vi.fn();
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} connected stopping onStopAutocall={onStop} />);
    });
    const stop = need(windowStopButtons()[0], "멈춤 단추");
    expect(normalized(stop)).toBe(STOPPING_LABEL);
    expect(stop.disabled).toBe(true);
    await act(async () => {
      stop.click();
    });
    expect(onStop).not.toHaveBeenCalled();
  });

  it("스크롤 칸 밖(머리 줄 바로 아래)에 있어, 본문을 내려도 밀려 사라지지 않는다", async () => {
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} connected onStopAutocall={() => undefined} />);
    });
    const stop = need(windowStopButtons()[0], "멈춤 단추");
    const body = need(dialog()?.querySelector("dl")?.closest<HTMLElement>(".overflow-y-auto"), "본문 스크롤 칸");
    expect(body.contains(stop)).toBe(false);
    expect(stop.closest(".overflow-y-auto")).toBeNull();
    expect(stop.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("업체 정보 표보다 위에 있고, 결번 단추와는 그 표를 사이에 두고 떨어져 있다", async () => {
    await act(async () => {
      root.render(
        <PrimaryResultModal
          {...baseProps}
          onStopAutocall={() => undefined}
          deadNumber={{ attemptId: "att-9", marked: false }}
          onMarkDeadNumber={() => Promise.resolve(true)}
        />,
      );
    });
    const stop = need(windowStopButtons()[0], "멈춤 단추");
    const info = need(dialog()?.querySelector("dl"), "업체 정보 표");
    const dead = need(buttonsIn(dialog()).find((b) => normalized(b) === DEAD_LABEL), "결번 단추");
    expect(stop.compareDocumentPosition(info) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(info.compareDocumentPosition(dead) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(stop.parentElement?.contains(dead) ?? false).toBe(false);
  });

  it("결과 단계·직접 방문접수 창·멈춤 함수를 안 준 창에는 없다(예전 호출 그대로)", async () => {
    const onStop = vi.fn();
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} phase="result" onStopAutocall={onStop} />);
    });
    expect(windowStopButtons()).toHaveLength(0);
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} mode="direct-visit" onStopAutocall={onStop} />);
    });
    expect(windowStopButtons()).toHaveLength(0);
    await act(async () => {
      root.render(<PrimaryResultModal {...baseProps} />);
    });
    expect(windowStopButtons()).toHaveLength(0);
    expect(onStop).not.toHaveBeenCalled();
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

/** engine 을 함수로 주면 상태를 읽을 때마다 새로 부른다(멈춘 뒤 상태 바꾸기). holdPost 를 주면 멈춤 응답을 그 약속이 풀릴 때까지 붙잡는다. */
function installScreenFetch(engine: EngineState | (() => EngineState), holdPost?: Promise<void>): Array<{ url: string }> {
  const posts: Array<{ url: string }> = [];
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if ((init?.method ?? "GET") === "POST") {
        posts.push({ url });
        if (holdPost) await holdPost;
        return json(200, { success: true, data: { stopped: true } });
      }
      if (url.startsWith("/t/engine/state")) return json(200, { success: true, data: typeof engine === "function" ? engine() : engine });
      if (url.startsWith("/t/rows") && !url.startsWith("/t/rows/")) return json(200, { success: true, data: ROWS });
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

describe("PrimaryAutocallScreen — 통화 창이 막대를 덮어도 창에서 멈춘다(가짜 통신)", () => {
  it("거는 중 — 통화 창에 「■ 오토콜 멈춤」이 있고, 누르면 멈춤 주소로 한 번 간다", async () => {
    const posts = installScreenFetch(ENGINE);
    await mountScreen();
    expect(dialog()?.getAttribute("role")).toBe("dialog");
    expect(windowStopButtons()).toHaveLength(1);
    await act(async () => {
      need(windowStopButtons()[0], "창의 멈춤 단추").click();
    });
    await wait(0);
    expect(posts).toEqual([{ url: "/t/engine/stop" }]);
  });

  it("받음(실행 connected) — 기계음이 받아 「통화 연결됨」이어도 창에 단추가 있고, 누르면 멈춤 주소로 간다", async () => {
    const posts = installScreenFetch({ ...ENGINE, run: { ...RUN, status: "connected" }, current: ANSWERED });
    await mountScreen();
    expect(dialog()?.textContent).toContain("통화 연결됨");
    expect(windowStopButtons()).toHaveLength(1);
    await act(async () => {
      need(windowStopButtons()[0], "창의 멈춤 단추").click();
    });
    await wait(0);
    expect(posts).toEqual([{ url: "/t/engine/stop" }]);
  });

  it("멈춤을 보내는 동안 — 창 단추가 「■ 멈추는 중…」으로 잠기고, 또 눌러도 멈춤은 한 번만 간다", async () => {
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const posts = installScreenFetch({ ...ENGINE, run: { ...RUN, status: "connected" }, current: ANSWERED }, hold);
    await mountScreen();
    const stop = need(windowStopButtons()[0], "창의 멈춤 단추");
    await act(async () => {
      stop.click();
    });
    await wait(0);
    const sending = need(windowStopButtons()[0], "보내는 중 창의 멈춤 단추");
    expect(normalized(sending)).toBe(STOPPING_LABEL);
    expect(sending.disabled).toBe(true);
    await act(async () => {
      sending.click();
    });
    await wait(0);
    expect(posts).toEqual([{ url: "/t/engine/stop" }]);
    await act(async () => {
      release();
    });
    await wait(0);
  });

  it("멈춘 뒤 폰이 아직 통화를 끊지 않은 사이 — 창은 남아도 멈춤 단추는 사라져 다시 보내지 않는다", async () => {
    let stopped = false;
    const posts = installScreenFetch(() =>
      stopped
        ? { ...ENGINE, run: { ...RUN, status: "stopped" }, current: ANSWERED }
        : { ...ENGINE, run: { ...RUN, status: "connected" }, current: ANSWERED },
    );
    await mountScreen();
    expect(windowStopButtons()).toHaveLength(1);
    stopped = true;
    await act(async () => {
      need(windowStopButtons()[0], "창의 멈춤 단추").click();
    });
    await wait(0);
    expect(posts).toEqual([{ url: "/t/engine/stop" }]);
    expect(dialog()?.textContent).toContain("통화 연결됨");
    expect(windowStopButtons()).toHaveLength(0);
  });
});
