// @vitest-environment jsdom
// NO.1062 지정 DB(업로드한 DB) 영업자 화면 — 서버가 assignedDb·uploadedAt·uploadExtra 를 주는 영업자만 화면 글이 바뀌고,
// 안 주는(null 이거나 칸이 아예 없는) 영업자 화면은 지금 글자 그대로여야 한다.
// 줄 누르기(와 필터 카드 두 칸)만은 승인 시안대로 두 목록 모두에 켠다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stopText } from "../screen/autocall-view";
import PrimaryAutocallScreen from "./PrimaryAutocallScreen";
import type { PrimaryTargetEndpoints } from "./endpoints";
import { stopReasonText } from "./primary-autocall-view";
import type {
  EngineState,
  ExternalPrimaryFilterSummary,
  ExternalPrimaryRow,
  ExternalPrimaryRowDetail,
  ExternalPrimaryRowsData,
} from "./types";

const ASSIGNED = { id: "db1", name: "가짜 업로드 DB 12월", description: "시험용 설명" };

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
  id: "e1",
  companyName: "시험상사",
  ceoName: "홍대표",
  phone: "010-0000-1234",
  businessAddress: "",
  businessType: "",
  bizno: "",
  progressStatus: "대기",
  dbCategory: "",
  mainBusiness: "",
  lastYearRevenue: "",
  employeeCount: "",
  customerMessage: "",
  registeredAt: "2026-11-01",
  sheetFirstAt: "2026-11-02",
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

const UPLOADED_ROW: ExternalPrimaryRow = { ...ROW, sheetFirstAt: "", uploadedAt: "2026-12-20" };

function rowsData(filter: ExternalPrimaryFilterSummary, rows: ExternalPrimaryRow[]): ExternalPrimaryRowsData {
  return {
    filterSummary: filter,
    counts: { total: rows.length, filtered: rows.length, callable: rows.length, skipped: {} },
    next: null,
    page: { number: 1, size: 50, total: rows.length, pages: 1, query: "" },
    rows,
    serverNow: "2026-12-23T01:00:05.000Z",
  };
}

const IDLE: EngineState = {
  device: null,
  run: null,
  current: null,
  pendingResult: null,
  today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
  withinHours: true,
  lastStop: null,
  primary: { enabled: true, autoContinue: true },
  serverNow: "2026-12-23T01:00:05.000Z",
};

const CALLING: EngineState = {
  ...IDLE,
  run: { id: "r1", listId: "primary", listLabel: "1차", filterCount: 0, status: "running", startedAt: "2026-12-23T00:50:00.000Z" },
  current: {
    id: "att-1",
    entryId: "e1",
    companyName: "시험상사",
    phoneMasked: "010-****-1234",
    status: "dialing",
    startedAt: "2026-12-23T01:00:00.000Z",
    answeredAt: null,
  },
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

interface FakeServer {
  engine?: EngineState;
  /** null 이면 목록 답이 오지 않는다(불러오는 중 화면) */
  rows: ExternalPrimaryRowsData | null;
  detail?: ExternalPrimaryRowDetail;
}

function installFetch({ engine = IDLE, rows, detail }: FakeServer): void {
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/t/engine/state")) return json(200, { success: true, data: engine });
      if (url.startsWith("/t/rows/") && detail) return json(200, { success: true, data: detail });
      if (url.startsWith("/t/rows?")) {
        if (!rows) return new Promise<Response>(() => undefined);
        return json(200, { success: true, data: rows });
      }
      return json(404, { success: false, error: { code: "NOT_FOUND", message: "없음" } });
    }),
  );
}

const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

async function mountScreen(server: FakeServer): Promise<void> {
  installFetch(server);
  await act(async () => {
    root.render(<PrimaryAutocallScreen userName="시험" partner="" isSuper isExclusive erpBaseUrl="" endpoints={ENDPOINTS} />);
  });
  await wait(0);
}

const clean = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const headers = () => Array.from(container.querySelectorAll("thead th")).map(clean);
const firstRowCells = () => Array.from(container.querySelectorAll("tbody tr:first-child td")).map(clean);

function button(label: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll("button")).find((b) => clean(b).startsWith(label));
  if (!found) throw new Error(`「${label}」 단추를 찾지 못했습니다`);
  return found;
}

async function click(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.click();
  });
  await wait(0);
}

/** 제목(h3)이 같은 구역의 [이름, 값] 줄 — 구역이 없으면 null */
function sectionLines(title: string): Array<[string, string]> | null {
  const heading = Array.from(container.querySelectorAll("h3")).find((h) => clean(h) === title);
  if (!heading) return null;
  const terms = Array.from(heading.closest("section")?.querySelectorAll("dt") ?? []);
  return terms.map((dt) => [clean(dt), clean(dt.nextElementSibling)]);
}

function callWindowLines(): Array<[string, string]> {
  const terms = Array.from(container.querySelectorAll('[role="dialog"] dl dt'));
  return terms.map((dt) => [clean(dt), clean(dt.nextElementSibling)]);
}

const assignedServer = (extra: Partial<FakeServer> = {}): FakeServer => ({
  engine: { ...IDLE, primary: { enabled: true, autoContinue: true, assignedDb: { id: ASSIGNED.id, name: ASSIGNED.name } } },
  rows: rowsData({ ...FILTER, tabId: "upload:db1", tabLabel: ASSIGNED.name, assignedDb: ASSIGNED }, [UPLOADED_ROW]),
  ...extra,
});

describe("지정 DB 가 있는 영업자(NO.1062)", () => {
  it("요약 카드는 「기준 탭」 자리에 「지정 DB <이름>」을 두고, 설명은 말풍선(title)으로만 붙인다", async () => {
    await mountScreen(assignedServer());
    const card = container.querySelector<HTMLElement>('[aria-label="적용 중인 ERP 오토콜 필터"]');
    expect(clean(card)).toContain(`지정 DB${ASSIGNED.name}`);
    expect(clean(card)).not.toContain("기준 탭");
    expect(clean(card)).not.toContain(ASSIGNED.description);
    const named = card?.querySelector<HTMLElement>(`[title="${ASSIGNED.description}"]`);
    expect(clean(named)).toContain(ASSIGNED.name);
    expect(named?.className).toContain("min-w-0");
    expect(named?.lastElementChild?.className).toContain("break-keep");
  });

  it("설명이 없으면 title 을 붙이지 않는다", async () => {
    const assignedDb = { ...ASSIGNED, description: "" };
    await mountScreen(assignedServer({ rows: rowsData({ ...FILTER, tabLabel: assignedDb.name, assignedDb }, [UPLOADED_ROW]) }));
    const card = container.querySelector<HTMLElement>('[aria-label="적용 중인 ERP 오토콜 필터"]');
    expect(clean(card)).toContain(`지정 DB${assignedDb.name}`);
    expect(card?.querySelector("[title]")).toBeNull();
  });

  it("표의 날짜 칸은 「DB 올린 날」이고 값은 uploadedAt 이다", async () => {
    await mountScreen(assignedServer());
    expect(headers()[1]).toBe("DB 올린 날");
    expect(firstRowCells()[1]).toBe("2026-12-20");
    expect(container.textContent).not.toContain("구글 시트 첫 등록일");
  });

  it("목록 답이 오기 전 불러오는 글은 엔진 상태를 보고 「지정 DB」로 적는다", async () => {
    await mountScreen(assignedServer({ rows: null }));
    expect(container.textContent).toContain("ERP 오토콜 필터 기준 지정 DB를 불러오는 중입니다…");
    expect(headers()[1]).toBe("DB 올린 날");
  });

  it("빈 목록 글은 「지정 DB」로 적는다", async () => {
    await mountScreen(assignedServer({ rows: rowsData({ ...FILTER, assignedDb: ASSIGNED }, []) }));
    expect(container.textContent).toContain("조건에 맞는 지정 DB가 없습니다");
    expect(container.textContent).not.toContain("조건에 맞는 1차 DB가 없습니다");
  });

  it("수신거부·없는 번호 탭도 같은 날짜 칸을 쓴다", async () => {
    await mountScreen(assignedServer());
    await click(button("수신거부·없는 번호"));
    expect(headers().slice(0, 2)).toEqual(["걸지 않는 까닭", "DB 올린 날"]);
    expect(firstRowCells()[1]).toBe("2026-12-20");
  });

  it("상세 창은 날짜 줄이 「DB 올린 날」이고, 「참고 정보」를 받은 차례대로 기본 정보 아래에 보인다", async () => {
    const uploadExtra = [
      { label: "비고", value: "오후 통화 선호" },
      { label: "이메일", value: "test@example.com" },
      { label: "비고", value: "<b>글자 그대로</b>" },
    ];
    await mountScreen(assignedServer({ detail: { ...UPLOADED_ROW, comments: [], visit: null, uploadExtra } }));
    await click(button("시험상사"));
    expect(sectionLines("업체 기본 정보")).toContainEqual(["DB 올린 날", "2026-12-20"]);
    expect(sectionLines("업체 기본 정보")?.map(([label]) => label)).not.toContain("구글 시트 첫 등록일");
    expect(sectionLines("참고 정보")).toEqual(uploadExtra.map(({ label, value }) => [label, value]));
    const titles = Array.from(container.querySelectorAll("h3")).map(clean);
    expect(titles.indexOf("참고 정보")).toBe(titles.indexOf("업체 기본 정보") + 1);
    expect(titles[titles.indexOf("참고 정보") + 1]).toMatch(/^통화 · 상담 히스토리/);
    expect(container.querySelector("dd b")).toBeNull();
  });

  it("통화 창의 날짜 줄도 「DB 올린 날」이다", async () => {
    await mountScreen(assignedServer({ engine: { ...CALLING, primary: { enabled: true, autoContinue: true, assignedDb: ASSIGNED } }, detail: { ...UPLOADED_ROW, comments: [], visit: null } }));
    expect(callWindowLines()).toContainEqual(["DB 올린 날", "2026-12-20"]);
    expect(callWindowLines().map(([label]) => label)).not.toContain("구글 시트 첫 등록일");
  });

  it("통화 창은 상세를 읽기 전에도 날짜 줄 이름이 「DB 올린 날」이다", async () => {
    await mountScreen(assignedServer({ engine: { ...CALLING, primary: { enabled: true, autoContinue: true, assignedDb: ASSIGNED } }, rows: null }));
    expect(callWindowLines().map(([label]) => label)).toContain("DB 올린 날");
    expect(callWindowLines().map(([label]) => label)).not.toContain("구글 시트 첫 등록일");
  });

  it("한 바퀴 끝 창은 「지정 DB <이름>」으로, 지정이 없으면 지금처럼 「<탭 이름> 탭」으로 적는다", async () => {
    const round = { done: true, called: 3, allToday: false };
    const device = { model: "시험폰", appVersion: "1.0.0", dialerRole: true, online: true, lastSeenAt: "2026-12-23T01:00:00.000Z" };
    const dialogText = async (primary: EngineState["primary"], filter: ExternalPrimaryFilterSummary) => {
      await mountScreen({ engine: { ...IDLE, device: device as EngineState["device"], primary }, rows: { ...rowsData(filter, [ROW]), round } });
      await click(button("처음부터 다시 걸기"));
      return clean(document.querySelector('[role="dialog"]'));
    };
    const assigned = await dialogText({ enabled: true, autoContinue: true, assignedDb: ASSIGNED }, { ...FILTER, tabLabel: ASSIGNED.name, assignedDb: ASSIGNED });
    expect(assigned).toContain(`지정 DB ${ASSIGNED.name} · 내 필터 0개`);
    expect(assigned).not.toContain("탭");
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    expect(await dialogText({ enabled: true, autoContinue: true }, FILTER)).toContain("상담조회 탭 · 내 필터 0개");
  });
});

const ADDRESS = "서울 시험구 시험로 1";
const ROW_HINT = "줄을 누르면 상세 정보·히스토리 확인과 방문접수 처리가 열립니다";
const NAME_HINT = "상호명을 누르면 상세 정보·히스토리 확인과 방문접수 처리가 열립니다";

/** 첫 줄의 사업장 주소 칸 글자 — 단추가 아닌 곳을 누르는 자리 */
function addressText(): HTMLElement {
  const found = container.querySelector<HTMLElement>("tbody tr:first-child td:nth-child(6) span");
  if (!found) throw new Error("주소 칸을 찾지 못했습니다");
  return found;
}

const firstRow = () => container.querySelector<HTMLTableRowElement>("tbody tr:first-child");
const drawerShown = () => sectionLines("업체 기본 정보") !== null;

describe("목록은 줄 어디를 눌러도 상세창이 열린다(NO.1062 승인 시안)", () => {
  const uploaded = { ...UPLOADED_ROW, businessAddress: ADDRESS };
  const plain = { ...ROW, businessAddress: ADDRESS };
  const lists: Array<{ name: string; server: () => FakeServer }> = [
    {
      name: "지정 DB 목록",
      server: () =>
        assignedServer({
          rows: rowsData({ ...FILTER, assignedDb: ASSIGNED }, [uploaded]),
          detail: { ...uploaded, comments: [], visit: null },
        }),
    },
    {
      name: "미지정 1차 DB 목록",
      server: () => ({ rows: rowsData(FILTER, [plain]), detail: { ...plain, comments: [], visit: null } }),
    },
  ];

  for (const { name, server } of lists) {
    it(`${name} — 주소 칸을 누르면 상세창이 열리고, 안내 글은 「줄을 누르면」이다`, async () => {
      await mountScreen(server());
      expect(container.textContent).toContain(ROW_HINT);
      expect(container.textContent).not.toContain(NAME_HINT);
      expect(firstRow()?.className).toContain("cursor-pointer");
      expect(firstRow()?.className).toContain("hover:bg-wedly-bg-page");
      // 키보드·화면 읽기 도구는 상호명 단추로 연다 — 줄에는 역할·탭 자리를 더하지 않는다.
      expect(firstRow()?.hasAttribute("role")).toBe(false);
      expect(firstRow()?.hasAttribute("tabindex")).toBe(false);
      await click(addressText());
      expect(drawerShown()).toBe(true);
    });

    it(`${name} — 줄 안의 방문접수 단추를 누르면 방문접수 창만 열리고 상세창은 열리지 않는다`, async () => {
      await mountScreen(server());
      await click(button("방문접수"));
      expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(1);
      expect(clean(container.querySelector('[role="dialog"]'))).toContain("방문접수");
      expect(drawerShown()).toBe(false);
    });

    it(`${name} — 전화번호를 복사하려고 글자를 끌어 고르는 중이면 열지 않는다`, async () => {
      await mountScreen(server());
      const selection = vi.spyOn(window, "getSelection").mockReturnValue({ toString: () => "010-0000-1234" } as Selection);
      await click(addressText());
      expect(drawerShown()).toBe(false);
      selection.mockRestore();
      await click(addressText());
      expect(drawerShown()).toBe(true);
    });
  }
});

describe("지정 DB 가 없는 영업자 — 지금 화면 그대로", () => {
  const cases: Array<{ name: string; filter: ExternalPrimaryFilterSummary; primary: EngineState["primary"] }> = [
    { name: "assignedDb 가 null", filter: { ...FILTER, assignedDb: null }, primary: { enabled: true, autoContinue: true, assignedDb: null } },
    { name: "칸이 아예 없음(옛 ERP)", filter: FILTER, primary: { enabled: true, autoContinue: true } },
  ];

  for (const { name, filter, primary } of cases) {
    it(`${name} — 카드·표·상세 글자가 그대로이고 「참고 정보」가 없다`, async () => {
      const rows = rowsData(filter, [name.includes("null") ? { ...ROW, uploadedAt: "" } : ROW]);
      await mountScreen({ engine: { ...IDLE, primary }, rows, detail: { ...ROW, comments: [], visit: null } });
      expect(container.textContent).toContain("기준 탭상담조회");
      expect(container.textContent).not.toContain("지정 DB");
      expect(headers()[1]).toBe("구글 시트 첫 등록일");
      expect(firstRowCells()[1]).toBe("2026-11-02");
      await click(button("시험상사"));
      expect(sectionLines("업체 기본 정보")).toContainEqual(["구글 시트 첫 등록일", "2026-11-02"]);
      expect(sectionLines("참고 정보")).toBeNull();
      expect(container.textContent).not.toContain("DB 올린 날");
    });

    it(`${name} — 불러오는 중·빈 목록 글이 「1차 DB」 그대로다`, async () => {
      await mountScreen({ engine: { ...IDLE, primary }, rows: null });
      expect(container.textContent).toContain("ERP 오토콜 필터 기준 1차 DB를 불러오는 중입니다…");
      await act(async () => {
        root.unmount();
      });
      root = createRoot(container);
      await mountScreen({ engine: { ...IDLE, primary }, rows: rowsData(filter, []) });
      expect(container.textContent).toContain("조건에 맞는 1차 DB가 없습니다");
    });

    it(`${name} — 수신거부 탭·통화 창 날짜 줄이 그대로다`, async () => {
      await mountScreen({ engine: { ...IDLE, primary }, rows: rowsData(filter, [ROW]) });
      await click(button("수신거부·없는 번호"));
      expect(headers().slice(0, 2)).toEqual(["걸지 않는 까닭", "구글 시트 첫 등록일"]);
      expect(firstRowCells()[1]).toBe("2026-11-02");
      await act(async () => {
        root.unmount();
      });
      root = createRoot(container);
      await mountScreen({ engine: { ...CALLING, primary }, rows: rowsData(filter, [ROW]), detail: { ...ROW, comments: [], visit: null } });
      expect(callWindowLines()).toContainEqual(["구글 시트 첫 등록일", "2026-11-02"]);
    });
  }

  it("null 로 오든 칸이 없든 화면 전체가 한 글자도 다르지 않다", async () => {
    await mountScreen({ engine: { ...IDLE, primary: { enabled: true, autoContinue: true } }, rows: rowsData(FILTER, [ROW]) });
    const without = container.innerHTML;
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await mountScreen({
      engine: { ...IDLE, primary: { enabled: true, autoContinue: true, assignedDb: null } },
      rows: rowsData({ ...FILTER, assignedDb: null }, [{ ...ROW, uploadedAt: "" }]),
    });
    expect(container.innerHTML).toBe(without);
  });

  it("uploadExtra 가 빈 배열이어도 「참고 정보」 구역을 그리지 않는다", async () => {
    await mountScreen({ rows: rowsData(FILTER, [ROW]), detail: { ...ROW, comments: [], visit: null, uploadExtra: [] } });
    await click(button("시험상사"));
    expect(sectionLines("업체 기본 정보")).toContainEqual(["구글 시트 첫 등록일", "2026-11-02"]);
    expect(sectionLines("참고 정보")).toBeNull();
  });
});

describe("DB 가 바뀌어 멈춘 까닭(list-changed)", () => {
  it("영업자 화면과 업무폰 표와 같은 짧은 표의 글", () => {
    expect(stopReasonText("list-changed")).toBe("쓰는 DB가 바뀌어 멈췄습니다. 「오토콜 시작」을 누르면 새 DB로 겁니다.");
    expect(stopText("list-changed")).toBe("쓰는 DB가 바뀌어 멈췄습니다");
  });

  it("「최근 종료 안내」 띠에 보인다", async () => {
    await mountScreen({ engine: { ...IDLE, lastStop: { stopReason: "list-changed", endedAt: null } }, rows: rowsData(FILTER, [ROW]) });
    expect(container.textContent).toContain("최근 종료 안내: 쓰는 DB가 바뀌어 멈췄습니다. 「오토콜 시작」을 누르면 새 DB로 겁니다.");
  });
});
