// @vitest-environment jsdom
// NO.975 추가 요청 — 콜 통계 「시간당」 값(실근무 시간 기준): 날짜별 표 「실근무 시간」 칸·요약 「시간당 통화」 카드·영업자별 시간당 통화 표·설명 줄.
// 새 칸이 없는 옛 서버 응답은 카드·표를 그리지 않고 표 칸은 「-」로 그려 지금 화면이 깨지지 않는다.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryCallStatsPanel from "./PrimaryCallStatsPanel";
import type { PrimaryCallStatRow, PrimaryCallStatsData, PrimaryHourlyByStaff, PrimaryHourlyRates } from "./types";

let container: HTMLDivElement;
let root: Root;

function row(over: Partial<PrimaryCallStatRow>): PrimaryCallStatRow {
  return {
    day: "2026-12-14",
    userId: "u1",
    name: "가상담",
    firstCallAt: "2026-12-14T00:30:00.000Z",
    lastCallAt: "2026-12-14T08:45:00.000Z",
    calls: 40,
    connectedCalls: 20,
    notConnected: 14,
    connectRate: 50,
    totalSec: 3600,
    talkSec: 2400,
    avgTalkSec: 120,
    avgGapSec: 300,
    maxGapSec: 1200,
    visitCount: 2,
    ...over,
  };
}

/** 시간당 값이 있는 요약(옵션을 안 주면 옛 서버 응답 — 시간당 칸이 하나도 없다) */
function stats(opts: { rows?: PrimaryCallStatRow[]; hourly?: PrimaryHourlyRates | null; byStaff?: PrimaryHourlyByStaff[]; machineByStaff?: PrimaryCallStatsData["machineByStaff"] }): PrimaryCallStatsData {
  const data: PrimaryCallStatsData = {
    range: { from: "2026-12-14", to: "2026-12-14" },
    scope: "all",
    summary: {
      calls: 40,
      connectedCalls: 20,
      notConnected: 14,
      connectRate: 50,
      totalSec: 3600,
      talkSec: 2400,
      avgTalkSec: 120,
      avgGapSec: 300,
      maxGapSec: 1200,
      visitCount: 2,
      visitRate: 10,
      byResult: {},
    },
    rows: opts.rows ?? [row({ activeSec: 27600 })],
    staffList: [],
    serverNow: "2026-12-14T09:00:00.000Z",
  };
  if (opts.hourly !== undefined) data.summary.hourly = opts.hourly;
  if (opts.byStaff !== undefined) data.hourlyByStaff = opts.byStaff;
  if (opts.machineByStaff !== undefined) data.machineByStaff = opts.machineByStaff;
  return data;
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

async function mountWith(data: PrimaryCallStatsData) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ success: true, data }), { status: 200 })),
  );
  await React.act(async () => {
    root.render(<PrimaryCallStatsPanel statsUrl="/api/stats" />);
  });
  await React.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

const CARDS = 'section[aria-label="콜 통계 핵심 지표"]';
const HOURLY = 'section[aria-label="영업자별 시간당 통화"]';
const MACHINE = 'section[aria-label="영업자별 기계 응답 현황"]';
const HOURLY_CARD = "시간당 통화 (1명 기준)";

/** 카드 머리 글(작은 제목) 순서 */
const cardLabels = () => [...(container.querySelector(CARDS)?.children ?? [])].map((c) => c.querySelector("p")?.textContent?.trim());
/** 카드 하나의 글 전체 */
const cardText = (label: string) =>
  [...(container.querySelector(CARDS)?.children ?? [])].find((c) => c.querySelector("p")?.textContent?.trim() === label)?.textContent ?? "";
/** 카드 하나의 값 글(두 번째 줄) */
const cardValue = (label: string) =>
  [...(container.querySelector(CARDS)?.children ?? [])].find((c) => c.querySelector("p")?.textContent?.trim() === label)?.querySelectorAll("p")[1]?.textContent?.trim();
/** 날짜별 표(맨 처음 표)의 머리·본문 */
const statTable = () => container.querySelector("table") as HTMLTableElement;
const headTexts = () => [...statTable().querySelectorAll("thead th")].map((th) => th.textContent?.trim());
const bodyCells = () => [...statTable().querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent?.trim()));
const hourlyHeads = () => [...container.querySelectorAll(`${HOURLY} thead th`)].map((th) => th.textContent?.trim());
const hourlyRows = () => [...container.querySelectorAll(`${HOURLY} tbody tr`)].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent?.trim()));

describe("콜 통계 — 날짜별 표 「실근무 시간」 칸(NO.975)", () => {
  it("머리 21칸 — 마지막 통화 바로 다음에 실근무 시간, 설명(title)이 붙는다", async () => {
    await mountWith(stats({}));
    const heads = headTexts();
    expect(heads).toHaveLength(21);
    expect(heads.slice(0, 5)).toEqual(["담당자", "첫 통화", "마지막 통화", "실근무 시간", "전화 건 수"]);
    const th = [...statTable().querySelectorAll("thead th")][3];
    expect(th.getAttribute("title")).toBe("첫 통화부터 마지막 통화가 끝날 때까지에서 점심·쉬는 시간·휴가를 뺀 시간");
    // 옆 「마지막 통화」 머리칸과 같은 모양(오른쪽 정렬)
    expect(th.className).toBe([...statTable().querySelectorAll("thead th")][2].className);
  });

  it("줄 값 — activeSec 27600초는 「7시간 40분」, 오른쪽 정렬·tabular-nums", async () => {
    await mountWith(stats({ rows: [row({ activeSec: 27600 })] }));
    const cells = bodyCells().find((c) => c.length === 21);
    expect(cells?.[3]).toBe("7시간 40분");
    const td = statTable().querySelectorAll("tbody tr td")[3];
    expect(td.className).toContain("text-right");
    expect(td.className).toContain("tabular-nums");
  });

  it("통화 없는 줄(null)과 칸이 없는 옛 응답(undefined)은 「-」", async () => {
    await mountWith(stats({ rows: [row({ userId: "u1", activeSec: null }), row({ userId: "u2", name: "나상담" }), row({ userId: "u3", name: "다상담", activeSec: 0 })] }));
    const rows = bodyCells().filter((c) => c.length === 21);
    expect(rows).toHaveLength(3);
    expect(rows[0][3]).toBe("-");
    expect(rows[1][3]).toBe("-");
    expect(rows[2][3]).toBe("0초");
  });

  it("날짜 머리 줄·빈 줄의 colSpan 도 21칸", async () => {
    await mountWith(stats({}));
    expect(statTable().querySelector('tbody th[scope="colgroup"]')?.getAttribute("colspan")).toBe("21");
    await React.act(async () => root.unmount());
    root = createRoot(container);
    await mountWith(stats({ rows: [] }));
    expect(statTable().querySelector("tbody td[colspan]")?.getAttribute("colspan")).toBe("21");
  });
});

describe("콜 통계 — 「시간당 통화 (1명 기준)」 카드(NO.975)", () => {
  const HOURLY_RATES: PrimaryHourlyRates = { activeSec: 27600, callsPerHour: 5.2, connectedPerHour: 2.6, notConnectedPerHour: 1.8, machinePerHour: 0.8 };

  it("요약에 hourly 가 있으면 다음 통화까지 평균 대기 카드 다음에 그린다", async () => {
    await mountWith(stats({ hourly: HOURLY_RATES }));
    expect(cardLabels()).toEqual([
      "총 전화 건 수",
      "실제 전화 받은 수",
      "총 발신 시간 (울림+통화)",
      "실제 통화한 시간",
      "다음 통화까지 평균 대기",
      HOURLY_CARD,
      "방문접수 전환",
    ]);
  });

  it("값은 「N.N건」, 아래 두 줄은 연결·미연결·기계 시간당 값과 실근무 시간", async () => {
    await mountWith(stats({ hourly: HOURLY_RATES }));
    expect(cardValue(HOURLY_CARD)).toBe("5.2건");
    const text = cardText(HOURLY_CARD);
    expect(text).toContain("연결 2.6 · 미연결 1.8 · 기계 0.8");
    expect(text).toContain("실근무 7시간 40분 기준");
    // 아이콘 글자 「시」 다음에 카드 제목이 이어진다
    expect(text.startsWith("시시간당 통화 (1명 기준)")).toBe(true);
  });

  it("값이 정수여도 소수 1자리로 보인다", async () => {
    await mountWith(stats({ hourly: { activeSec: 7200, callsPerHour: 25, connectedPerHour: 10, notConnectedPerHour: 12.5, machinePerHour: 2.5 } }));
    expect(cardValue(HOURLY_CARD)).toBe("25.0건");
    expect(cardText(HOURLY_CARD)).toContain("연결 10.0 · 미연결 12.5 · 기계 2.5");
    expect(cardText(HOURLY_CARD)).toContain("실근무 2시간 0분 기준");
  });

  it("실근무가 30분 미만이라 값이 null 이면 값은 「-」(건 없이), 아래 글도 「-」", async () => {
    await mountWith(stats({ hourly: { activeSec: 1200, callsPerHour: null, connectedPerHour: null, notConnectedPerHour: null, machinePerHour: null } }));
    expect(cardValue(HOURLY_CARD)).toBe("-");
    expect(cardText(HOURLY_CARD)).toContain("연결 - · 미연결 - · 기계 -");
    expect(cardText(HOURLY_CARD)).toContain("실근무 20분 0초 기준");
  });

  it("hourly 가 없거나(옛 응답) null 이면 카드가 없다", async () => {
    await mountWith(stats({}));
    expect(cardLabels()).not.toContain(HOURLY_CARD);
    expect(cardLabels()).toHaveLength(6);
    await React.act(async () => root.unmount());
    root = createRoot(container);
    await mountWith(stats({ hourly: null }));
    expect(cardLabels()).not.toContain(HOURLY_CARD);
    expect(container.textContent).not.toContain("시간당 통화");
  });
});

describe("콜 통계 — 영업자별 시간당 통화 표(NO.975)", () => {
  const BY_STAFF: PrimaryHourlyByStaff[] = [
    {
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
    },
    // 실근무 30분 미만 — 시간당 값 없음. 같은 아이디라도 출처가 다르면 다른 줄
    {
      userId: "u1",
      name: "다상담",
      source: "wedly",
      activeSec: 1200,
      calls: 5,
      connectedCalls: 0,
      notConnected: 5,
      machineCalls: 0,
      connectRate: 0,
      callsPerHour: null,
      connectedPerHour: null,
      notConnectedPerHour: null,
      machinePerHour: null,
    },
    // 연결률 값이 없는 줄(방어) — 「-」
    {
      userId: "u3",
      name: "라상담",
      source: "replo",
      activeSec: 0,
      calls: 0,
      connectedCalls: 0,
      notConnected: 0,
      machineCalls: 0,
      connectRate: null,
      callsPerHour: null,
      connectedPerHour: null,
      notConnectedPerHour: null,
      machinePerHour: null,
    },
  ];

  it("열은 대표님 지시 순서 — 영업자 다음 방문 접수 수부터 다음 통화 대기 시간까지(0.9.18)", async () => {
    await mountWith(stats({ byStaff: BY_STAFF }));
    expect(hourlyHeads()).toEqual([
      "영업자",
      "방문 접수 수",
      "첫 통화",
      "마지막 통화",
      "실 근무 시간",
      "전화 건 수",
      "실제 연결 수",
      "시간당 전화 수",
      "시간당 실제 연결 수",
      "연결률",
      "전화 건 시간",
      "실제 통화 시간",
      "1콜당 평균 통화 시간",
      "다음 통화 대기 시간",
    ]);
  });

  it("새 칸이 없는 옛 응답 — 받은 순서 그대로, 없는 칸은 「-」, 영업자 칸에 출처 딱지", async () => {
    await mountWith(stats({ byStaff: BY_STAFF }));
    expect(hourlyRows()).toEqual([
      ["가상담리플로", "-", "-", "-", "7시간 40분", "140", "60", "18.3", "7.8", "42.9%", "-", "-", "-", "-"],
      ["다상담WEDLY", "-", "-", "-", "20분 0초", "5", "0", "-", "-", "0%", "-", "-", "-", "-"],
      ["라상담리플로", "-", "-", "-", "-", "0", "0", "-", "-", "-", "-", "-", "-", "-"],
    ]);
  });

  it("방문 접수 수 많은 순으로 다시 세우고, 같으면 받은 순서를 지킨다", async () => {
    const withVisits: PrimaryHourlyByStaff[] = [
      { ...BY_STAFF[0], visitCount: 1 },
      { ...BY_STAFF[1], visitCount: 3 },
      { ...BY_STAFF[2], visitCount: 1 },
    ];
    await mountWith(stats({ byStaff: withVisits }));
    expect(hourlyRows().map((r) => [r[0], r[1]])).toEqual([
      ["다상담WEDLY", "3"],
      ["가상담리플로", "1"],
      ["라상담리플로", "1"],
    ]);
  });

  it("새 칸 — 첫·마지막 통화 시각(하루면 시각만), 전화 건 시간·실제 통화 시간·1콜당 평균·다음 통화 대기", async () => {
    const full: PrimaryHourlyByStaff = {
      ...BY_STAFF[0],
      visitCount: 4,
      firstCallAt: "2026-12-14T00:12:00.000Z",
      lastCallAt: "2026-12-14T08:47:00.000Z",
      totalSec: 14400,
      talkSec: 7260,
      avgTalkSec: 121,
      avgGapSec: 95,
    };
    await mountWith(stats({ byStaff: [full] }));
    expect(hourlyRows()[0]).toEqual([
      "가상담리플로",
      "4",
      "09:12",
      "17:47",
      "7시간 40분",
      "140",
      "60",
      "18.3",
      "7.8",
      "42.9%",
      "4시간 0분",
      "2시간 1분",
      "2분 1초",
      "1분 35초",
    ]);
  });

  it("여러 날을 고르면 첫·마지막 통화에 날짜가 붙는다", async () => {
    const data = stats({
      byStaff: [{ ...BY_STAFF[0], visitCount: 0, firstCallAt: "2026-12-10T00:05:00.000Z", lastCallAt: "2026-12-14T09:01:00.000Z" }],
    });
    data.range = { from: "2026-12-08", to: "2026-12-14" };
    await mountWith(data);
    expect(hourlyRows()[0].slice(2, 4)).toEqual(["12/10 09:05", "12/14 18:01"]);
  });

  it("시간당 값이 정수여도 소수 1자리로 보인다", async () => {
    await mountWith(stats({ byStaff: [{ ...BY_STAFF[0], callsPerHour: 25, connectedPerHour: 10 }] }));
    expect(hourlyRows()[0].slice(7, 9)).toEqual(["25.0", "10.0"]);
  });

  it("같은 아이디라도 출처가 다르면 두 줄 — 키 겹침 경고가 없다", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await mountWith(stats({ byStaff: BY_STAFF }));
    expect(hourlyRows()).toHaveLength(3);
    expect(spy).not.toHaveBeenCalled();
  });

  it("빈 배열이면 표 없이 한 줄 안내", async () => {
    await mountWith(stats({ byStaff: [] }));
    const section = container.querySelector(HOURLY);
    expect(section?.tagName).toBe("SECTION");
    expect(section?.querySelector("table")).toBeNull();
    expect(section?.textContent).toContain("기간 안에 통화한 영업자가 없습니다");
  });

  it("칸이 없는 옛 응답(undefined)이면 이 구역을 그리지 않는다", async () => {
    await mountWith(stats({}));
    expect(container.querySelector(HOURLY)).toBeNull();
    expect(container.textContent).not.toContain("영업자별 시간당 통화");
    expect(container.textContent).not.toContain("기간 안에 통화한 영업자가 없습니다");
  });

  it("구역 아래 설명 줄 — 정렬·실 근무 시간 뜻·점심·쉬는 시간·시간당 식·30분 미만·연결률 식·새 칸 식", async () => {
    await mountWith(stats({ byStaff: BY_STAFF }));
    const text = container.querySelector(HOURLY)?.textContent ?? "";
    expect(text).toContain("방문 접수 수 많은 순.");
    expect(text).toContain(
      "실 근무 시간 = 그날 첫 통화를 건 시각부터 마지막 통화가 끝난 시각까지에서 점심(12:00~13:00)·쉬는 시간(15:00~15:20)·휴가를 뺀 시간.",
    );
    expect(text).toContain("시간당 = 건수 ÷ 실 근무 시간.");
    expect(text).toContain("실 근무가 30분이 안 되면 「-」.");
    expect(text).toContain("1콜당 평균 통화 시간 = 실제 통화 시간 ÷ 실제 연결 수.");
    expect(text).toContain("연결률 = 실제 연결 ÷ 전화 건 수(기계 응답은 실제 연결에 넣지 않음).");
  });

  it("자리 — 날짜별 표 아래, 영업자별 기계 응답 구역 위", async () => {
    await mountWith(stats({ byStaff: BY_STAFF, machineByStaff: [] }));
    const hourly = container.querySelector(HOURLY) as Element;
    const machine = container.querySelector(MACHINE) as Element;
    expect(hourly?.getAttribute("aria-label")).toBe("영업자별 시간당 통화");
    expect(machine?.getAttribute("aria-label")).toBe("영업자별 기계 응답 현황");
    expect(statTable().compareDocumentPosition(hourly) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(hourly.compareDocumentPosition(machine) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});
