// @vitest-environment jsdom
// 온라인 DB 표시가 실제 화면에 그려지는 자리 — 통화 창(결과 포함, 방문접수 제외)·통화 띠·목록 상호명 칸·상세 창 머리.
// 가짜 통신으로 화면을 띄워 그려진 결과를 본다. 「online」 칸이 없는 옛 ERP 응답에서는 아무 표시도 없어야 한다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryAutocallScreen from "./PrimaryAutocallScreen";
import PrimaryResultModal from "./PrimaryResultModal";
import type { PrimaryTargetEndpoints } from "./endpoints";
import type { EngineState, ExternalPrimaryFilterSummary, ExternalPrimaryRow, ExternalPrimaryRowDetail, ExternalPrimaryRowsData } from "./types";

const CARD = '[data-qa="online-source-card"]';
const BADGE = '[data-qa="online-source-badge"]';
const CARD_TEXT = "온라인 DB고객이 먼저 상담 문의를 남긴 곳입니다. 온라인 DB용 스크립트로 통화하세요.";

const row = (id: string, companyName: string, extra: Partial<ExternalPrimaryRow> = {}): ExternalPrimaryRow => ({
  id,
  companyName,
  ceoName: "홍길동",
  phone: "010-1111-2222",
  businessAddress: "경기 화성시",
  businessType: "법인",
  bizno: "",
  progressStatus: "",
  dbCategory: "",
  mainBusiness: "",
  lastYearRevenue: "",
  employeeCount: "",
  customerMessage: "",
  registeredAt: "2026-12-30",
  visitTaxEntryId: "",
  visitLinkedAt: "",
  visited: false,
  latestMemo: "",
  commentCount: 0,
  callable: true,
  rank: null,
  skipReason: null,
  skipReasonLabel: "",
  ...extra,
});

const WEB_ROW = row("e1", "웹상사", { online: { channel: "web", media: "네이버" } });
const META_ROW = row("e2", "메타상사", { online: { channel: "meta", media: "" } });
const PLAIN_ROW = row("e3", "일반상사", { online: null });
const OLD_ROW = row("e4", "옛응답상사");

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

const rowsData = (rows: ExternalPrimaryRow[], next: ExternalPrimaryRowsData["next"] = null): ExternalPrimaryRowsData => ({
  filterSummary: FILTER,
  counts: { total: rows.length, filtered: rows.length, callable: rows.length, skipped: {} },
  next,
  page: { number: 1, size: 50, total: rows.length, pages: 1, query: "" },
  rows,
  serverNow: "2026-12-30T01:00:05.000Z",
});

const RUN = { id: "r1", listId: "recall", listLabel: "재통화", filterCount: 0, status: "running", startedAt: "2026-12-30T00:50:00.000Z" };
const dialing = (entryId: string, companyName: string) => ({
  id: `att-${entryId}`,
  entryId,
  companyName,
  phoneMasked: "010-****-2222",
  status: "dialing",
  startedAt: "2026-12-30T01:00:00.000Z",
  answeredAt: null,
});
const engineWith = (current: EngineState["current"]): EngineState => ({
  device: { model: "Galaxy", appVersion: "1.0", dialerRole: true, lastSeenAt: null, online: true },
  run: current ? RUN : null,
  current,
  pendingResult: null,
  today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
  withinHours: true,
  lastStop: null,
  primary: { enabled: true, autoContinue: true },
  serverNow: "2026-12-30T01:00:05.000Z",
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

const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

/** 지금 쪽 목록에는 없고 한 건 상세로만 읽히는 업체. stuckFirst 면 첫 조회가 끝나지 않는다(창을 먼저 닫은 때). */
type OffList = { row: ExternalPrimaryRow; stuckFirst?: boolean };

function installFetch(engine: EngineState, data: ExternalPrimaryRowsData, offList?: OffList): { detailReads: () => number } {
  let offListReads = 0;
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/t/engine/state")) return json(200, { success: true, data: engine });
      if (url.startsWith("/t/rows/")) {
        const id = url.slice("/t/rows/".length).split(/[/?]/)[0];
        if (offList && id === offList.row.id) {
          offListReads += 1;
          if (offList.stuckFirst && offListReads === 1) return new Promise<Response>(() => undefined);
        }
        const found = data.rows.find((r) => r.id === id) ?? (offList?.row.id === id ? offList.row : undefined);
        if (!found) return json(404, { success: false, error: { code: "NOT_FOUND", message: "없음" } });
        const detail: ExternalPrimaryRowDetail = { ...found, comments: [], visit: null };
        return json(200, { success: true, data: detail });
      }
      if (url.startsWith("/t/rows")) return json(200, { success: true, data });
      return json(404, { success: false, error: { code: "NOT_FOUND", message: "없음" } });
    }),
  );
  return { detailReads: () => offListReads };
}

async function mountScreen(engine: EngineState, data: ExternalPrimaryRowsData, offList?: OffList): Promise<{ detailReads: () => number }> {
  const reads = installFetch(engine, data, offList);
  await act(async () => {
    root.render(<PrimaryAutocallScreen userName="시험" partner="" isSuper isExclusive erpBaseUrl="" endpoints={ENDPOINTS} />);
  });
  await wait(0);
  await wait(0);
  return reads;
}

const closeWindow = () =>
  act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });

const banner = () => container.querySelector<HTMLElement>('section[aria-live="polite"]');
const dialog = () => container.querySelector<HTMLElement>('[role="dialog"]');
const companyCell = (name: string) =>
  Array.from(container.querySelectorAll("tbody tr"))
    .map((tr) => Array.from(tr.querySelectorAll("td")).find((td) => td.querySelector("button")?.textContent === name))
    .find((td) => td !== undefined) ?? null;

describe("통화 창(PrimaryResultModal)", () => {
  const base = {
    mode: "attempt" as const,
    companyName: "웹상사",
    phoneText: "010-1111-2222",
    phoneMasked: "010-****-2222",
    addressText: "",
    onClose: () => undefined,
    onSubmit: () => Promise.resolve({ ok: true }),
    detailRow: WEB_ROW,
    callingDetail: WEB_ROW,
  };
  const render = async (props: Parameters<typeof PrimaryResultModal>[0]) => {
    await act(async () => {
      root.render(<PrimaryResultModal {...props} />);
    });
  };

  it("거는 중 — 「■ 오토콜 멈춤」 아래, 업체 정보 표 바로 위에 카드", async () => {
    await render({ ...base, phase: "calling", onStopAutocall: () => undefined });
    const card = container.querySelector(CARD);
    expect(card?.textContent).toBe(CARD_TEXT);
    const stop = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.includes("오토콜 멈춤"));
    // 멈춤 단추가 먼저 나오고 카드가 그 뒤에 온다(서로 품지 않는다).
    expect(stop?.compareDocumentPosition(card as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(card?.nextElementSibling?.tagName).toBe("DL");
  });

  it("결과 저장 단계에도 카드가 있다", async () => {
    await render({ ...base, phase: "result", connected: true });
    expect(container.querySelector(CARD)?.textContent).toBe(CARD_TEXT);
  });

  it("직접 방문접수 창에는 없다", async () => {
    await render({ ...base, mode: "direct-visit", phase: "result" });
    expect(container.querySelector(CARD)).toBeNull();
  });

  it("온라인이 아니거나 옛 응답(칸 없음)이면 없다", async () => {
    await render({ ...base, phase: "calling", detailRow: PLAIN_ROW, callingDetail: PLAIN_ROW });
    expect(container.querySelector(CARD)).toBeNull();
    await render({ ...base, phase: "calling", detailRow: OLD_ROW, callingDetail: OLD_ROW });
    expect(container.querySelector(CARD)).toBeNull();
  });
});

describe("PrimaryAutocallScreen — 통화 띠·통화 창·목록·상세", () => {
  it("거는 중 — 띠와 통화 창에 온라인 표시가 보인다", async () => {
    await mountScreen(engineWith(dialing("e1", "웹상사")), rowsData([WEB_ROW, META_ROW], { id: "e2", companyName: "메타상사", online: META_ROW.online }));
    expect(banner()?.textContent).toContain("웹상사");
    expect(banner()?.querySelector(BADGE)?.textContent).toBe("온라인 DB");
    expect(dialog()?.querySelector(CARD)?.textContent).toBe(CARD_TEXT);
  });

  // 글이 매체와 관계없이 같아서, 둘 다 온라인인 자료로는 누구의 표시인지 가려지지 않는다 — 한쪽만 온라인인 자료로 본다
  it("지금 거는 업체가 온라인이 아니면 다음 업체가 온라인이어도 띠와 통화 창에 표시가 없다", async () => {
    await mountScreen(engineWith(dialing("e3", "일반상사")), rowsData([PLAIN_ROW, WEB_ROW], { id: "e1", companyName: "웹상사", online: WEB_ROW.online }));
    expect(banner()?.textContent).toContain("일반상사");
    expect(banner()?.querySelector(BADGE)).toBeNull();
    expect(dialog()?.textContent).toContain("일반상사");
    expect(dialog()?.querySelector(CARD)).toBeNull();
  });

  it("지금 거는 업체의 값이 없으면 다음 업체의 표시를 빌려 쓰지 않는다", async () => {
    await mountScreen(engineWith(dialing("e9", "모르는상사")), rowsData([WEB_ROW, META_ROW], { id: "e1", companyName: "웹상사", online: WEB_ROW.online }));
    expect(banner()?.textContent).toContain("모르는상사");
    expect(banner()?.querySelector(BADGE)).toBeNull();
  });

  it("통화 창을 닫았고 지금 쪽 목록에 없는 업체 — 띠가 그 업체를 한 번만 따로 읽어 표시를 보인다", async () => {
    const far = row("e8", "먼쪽상사", { online: { channel: "web", media: "네이버" } });
    const reads = await mountScreen(
      engineWith(dialing("e8", "먼쪽상사")),
      rowsData([META_ROW], { id: "e2", companyName: "메타상사", online: META_ROW.online }),
      { row: far, stuckFirst: true },
    );
    expect(dialog()?.textContent).toContain("먼쪽상사");
    await closeWindow();
    await wait(0);
    expect(dialog()).toBeNull();
    expect(banner()?.textContent).toContain("먼쪽상사");
    expect(banner()?.querySelector(BADGE)?.textContent).toBe("온라인 DB");
    // 창에서 한 번(끝나지 않음) + 띠에서 한 번. 상태를 되풀이해 읽는 동안 더 읽지 않는다.
    expect(reads.detailReads()).toBe(2);
    await wait(30_000);
    expect(reads.detailReads()).toBe(2);
    expect(banner()?.querySelector(BADGE)?.textContent).toBe("온라인 DB");
  });

  it("통화 창을 닫았고 한 건 조회도 실패 — 다음 업체의 표시를 빌려 쓰지 않는다", async () => {
    await mountScreen(engineWith(dialing("e9", "모르는상사")), rowsData([WEB_ROW], { id: "e1", companyName: "웹상사", online: WEB_ROW.online }));
    await closeWindow();
    await wait(0);
    expect(banner()?.textContent).toContain("모르는상사");
    expect(banner()?.querySelector(BADGE)).toBeNull();
  });

  it("목록 — 상호명 단추 아래 줄에 칩(단추 밖). 온라인이 아니거나 옛 응답 줄에는 없다", async () => {
    await mountScreen(engineWith(null), rowsData([WEB_ROW, META_ROW, PLAIN_ROW, OLD_ROW]));
    const web = companyCell("웹상사");
    expect(web?.querySelector(BADGE)?.textContent).toBe("온라인 DB");
    expect(web?.querySelector("button")?.querySelector(BADGE)).toBeNull();
    expect(companyCell("메타상사")?.querySelector(BADGE)?.textContent).toBe("온라인 DB");
    expect(companyCell("일반상사")?.querySelector(BADGE)).toBeNull();
    expect(companyCell("옛응답상사")?.querySelector(BADGE)).toBeNull();
  });

  it("옛 ERP 응답만 있으면 화면 어디에도 표시가 없다", async () => {
    await mountScreen(engineWith(dialing("e4", "옛응답상사")), rowsData([OLD_ROW], { id: "e4", companyName: "옛응답상사" }));
    expect(banner()?.textContent).toContain("옛응답상사");
    expect(container.querySelector(BADGE)).toBeNull();
    expect(container.querySelector(CARD)).toBeNull();
  });

  it("상세 창 머리 — 상호명 아래 칩", async () => {
    await mountScreen(engineWith(null), rowsData([WEB_ROW, PLAIN_ROW]));
    await act(async () => {
      companyCell("웹상사")?.querySelector("button")?.click();
    });
    await wait(0);
    const title = container.querySelector("#primary-drawer-title");
    expect(title?.textContent).toBe("웹상사");
    expect(title?.parentElement?.querySelector(BADGE)?.textContent).toBe("온라인 DB");
  });

  it("상세 창 머리 — 온라인이 아니면 칩이 없다", async () => {
    await mountScreen(engineWith(null), rowsData([WEB_ROW, PLAIN_ROW]));
    await act(async () => {
      companyCell("일반상사")?.querySelector("button")?.click();
    });
    await wait(0);
    expect(dialog()?.querySelector(BADGE)).toBeNull();
  });
});
