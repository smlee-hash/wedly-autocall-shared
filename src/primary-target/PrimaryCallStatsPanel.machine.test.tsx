// @vitest-environment jsdom
// NO.975 — 콜 통계에 「기계 응답」(음성 사서함·자동 응답 등) 칸: 요약 카드·표 두 칸·영업자별 현황 표·바닥글.
// 새 칸이 없는 옛 서버 응답은 카드·현황 표를 그리지 않고 표 칸은 「-」로 그려 지금 화면이 깨지지 않는다.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryCallStatsPanel from "./PrimaryCallStatsPanel";
import { notifyAutocallResultEdited } from "../screen/result-edited";
import type { PrimaryCallStatRow, PrimaryCallStatsData, PrimaryMachineByStaff } from "./types";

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

/** 기계 응답 칸이 있는 요약(발신 40·연결 20·미연결 14·기계 응답 6건 5400초) — withMachine=false 면 옛 서버 응답 */
function stats(opts: { withMachine: boolean; rows?: PrimaryCallStatRow[]; byStaff?: PrimaryMachineByStaff[] }): PrimaryCallStatsData {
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
      ...(opts.withMachine ? { machineCalls: 6, machineSec: 5400 } : {}),
    },
    rows: opts.rows ?? [row(opts.withMachine ? { machineCalls: 6, machineSec: 750 } : {})],
    staffList: [],
    serverNow: "2026-12-14T09:00:00.000Z",
  };
  if (opts.byStaff !== undefined) data.machineByStaff = opts.byStaff;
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
const STAFF = 'section[aria-label="영업자별 기계 응답 현황"]';

/** 카드 머리 글(작은 제목) 순서 */
const cardLabels = () => [...(container.querySelector(CARDS)?.children ?? [])].map((c) => c.querySelector("p")?.textContent?.trim());
/** 카드 하나의 글 전체 */
const cardText = (label: string) =>
  [...(container.querySelector(CARDS)?.children ?? [])].find((c) => c.querySelector("p")?.textContent?.trim() === label)?.textContent ?? "";
/** 날짜별 표(맨 처음 표)의 머리·본문 */
const statTable = () => container.querySelector("table") as HTMLTableElement;
const headTexts = () => [...statTable().querySelectorAll("thead th")].map((th) => th.textContent?.trim());
const bodyCells = () => [...statTable().querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent?.trim()));
const staffHeads = () => [...container.querySelectorAll(`${STAFF} thead th`)].map((th) => th.textContent?.trim());
const staffRows = () => [...container.querySelectorAll(`${STAFF} tbody tr`)].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent?.trim()));

describe("콜 통계 — 기계 응답 요약 카드(NO.975)", () => {
  it("카드 순서 — 총 전화 → 실제 받은 수 → 기계 응답 → 총 발신 시간 → 실제 통화 → 대기 → 방문접수", async () => {
    await mountWith(stats({ withMachine: true }));
    expect(cardLabels()).toEqual([
      "총 전화 건 수",
      "실제 전화 받은 수",
      "기계 응답",
      "총 발신 시간 (울림+통화)",
      "실제 통화한 시간",
      "다음 통화까지 평균 대기",
      "방문접수 전환",
    ]);
  });

  it("기계 응답 카드 — 값은 「N건」, 아래 글은 「허비 시간 X · 발신 대비 Y%」", async () => {
    await mountWith(stats({ withMachine: true }));
    const text = cardText("기계 응답");
    expect(text).toContain("6건");
    expect(text).toContain("허비 시간 1시간 30분 · 발신 대비 15.0%");
  });

  it("총 전화 카드 아래 글 — 실제 연결·미연결(부재·거절)·기계 응답을 함께 보여 준다", async () => {
    await mountWith(stats({ withMachine: true }));
    const text = cardText("총 전화 건 수");
    expect(text).toContain("40건");
    expect(text).toContain("실제 연결 20 · 미연결(부재·거절) 14 · 기계 응답 6");
  });

  it("발신이 0건이면 비율은 「-」, 허비 시간 값이 없으면 시간도 「-」", async () => {
    const data = stats({ withMachine: true });
    data.summary = { ...data.summary, calls: 0, machineCalls: 0, machineSec: undefined };
    await mountWith(data);
    expect(cardText("기계 응답")).toContain("허비 시간 - · 발신 대비 -");
  });

  it("옛 서버 응답(기계 응답 칸 없음) — 카드가 없고 총 전화 카드 아래 글은 지금 그대로", async () => {
    await mountWith(stats({ withMachine: false }));
    expect(cardLabels()).not.toContain("기계 응답");
    expect(cardLabels()).toHaveLength(6);
    const text = cardText("총 전화 건 수");
    expect(text).toContain("미연결(부재·거절) 14건");
    expect(text).not.toContain("기계 응답");
  });
});

describe("콜 통계 — 기계 응답 표 칸(NO.975)", () => {
  it("머리 22칸 — 미연결 바로 다음에 기계 응답, 기계 응답 허비 시간(0.9.44 영업자 선끊기 칸이 실제 연결 뒤에 늘어 21→22)", async () => {
    await mountWith(stats({ withMachine: true }));
    const heads = headTexts();
    expect(heads).toHaveLength(22);
    expect(heads.slice(0, 11)).toEqual(["담당자", "첫 통화", "마지막 통화", "실근무 시간", "전화 건 수", "실제 연결", "영업자 선끊기", "미연결", "기계 응답", "기계 응답 허비 시간", "연결률"]);
  });

  it("줄 값 — 기계 응답은 건수, 허비 시간은 「M분 S초」", async () => {
    await mountWith(stats({ withMachine: true }));
    const cells = bodyCells().find((c) => c.length === 22);
    expect(cells?.[7]).toBe("14"); // 미연결
    expect(cells?.[8]).toBe("6"); // 기계 응답
    expect(cells?.[9]).toBe("12분 30초"); // 기계 응답 허비 시간
  });

  it("옛 응답(줄에 칸 없음)은 두 칸 모두 「-」, 0건은 0", async () => {
    await mountWith(stats({ withMachine: false, rows: [row({ userId: "u1" }), row({ userId: "u2", name: "나상담", machineCalls: 0, machineSec: 0 })] }));
    const rows = bodyCells().filter((c) => c.length === 22);
    expect(rows).toHaveLength(2);
    expect(rows[0].slice(8, 10)).toEqual(["-", "-"]);
    expect(rows[1].slice(8, 10)).toEqual(["0", "0초"]);
  });
});

describe("콜 통계 — 영업자별 기계 응답 현황 표(NO.975)", () => {
  const BY_STAFF: PrimaryMachineByStaff[] = [
    { userId: "u1", name: "가상담", source: "replo", calls: 40, machineCalls: 6, machineSec: 5400, machineRate: 15 },
    { userId: "u1", name: "다상담", source: "wedly", calls: 0, machineCalls: 2, machineSec: 100, machineRate: null },
  ];

  it("열은 영업자·출처·총 발신·기계 응답·허비 시간·비율 — 출처는 리플로/WEDLY, 비율 없음은 「-」", async () => {
    await mountWith(stats({ withMachine: true, byStaff: BY_STAFF }));
    expect(staffHeads()).toEqual(["영업자", "출처", "총 발신", "기계 응답", "허비 시간", "비율"]);
    expect(staffRows()).toEqual([
      ["가상담", "리플로", "40", "6", "1시간 30분", "15.0%"],
      ["다상담", "WEDLY", "0", "2", "1분 40초", "-"],
    ]);
  });

  it("같은 아이디라도 출처가 다르면 두 줄 — 키 겹침 경고가 없다", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await mountWith(stats({ withMachine: true, byStaff: BY_STAFF }));
    expect(staffRows()).toHaveLength(2);
    expect(spy).not.toHaveBeenCalled();
  });

  it("빈 배열이면 표 없이 한 줄 안내", async () => {
    await mountWith(stats({ withMachine: true, byStaff: [] }));
    const section = container.querySelector(STAFF);
    expect(section?.tagName).toBe("SECTION");
    expect(section?.querySelector("table")).toBeNull();
    expect(section?.textContent).toContain("고른 기간에 기계 응답이 없습니다.");
  });

  it("칸이 없는 옛 응답(undefined)이면 이 표를 그리지 않는다", async () => {
    await mountWith(stats({ withMachine: false }));
    expect(container.querySelector(STAFF)).toBeNull();
    expect(container.textContent).not.toContain("영업자별 기계 응답 현황");
    expect(container.textContent).not.toContain("고른 기간에 기계 응답이 없습니다.");
  });
});

describe("콜 통계 — 기계 응답 바닥글(NO.975)", () => {
  it("기계 응답 칸이 있으면 셈 안내가 붙는다 — 총 전화 건 수 = 실제 연결 + 미연결 + 기계 응답", async () => {
    await mountWith(stats({ withMachine: true }));
    expect(container.textContent).toContain("총 전화 건 수 = 실제 연결 + 미연결(부재·거절) + 기계 응답");
    expect(container.textContent).toContain("기계 응답 허비 시간 = 기계 응답 통화의 울린 시간 + 연결 시간");
  });

  it("옛 응답은 안내가 붙지 않고 기존 바닥글만 남는다", async () => {
    await mountWith(stats({ withMachine: false }));
    expect(container.textContent).not.toContain("총 전화 건 수 = 실제 연결");
    expect(container.textContent).toContain("총 발신 시간 = 울린 시간 + 실제 통화 시간 · 평균 통화");
    expect(container.textContent).not.toContain("기계 응답 연결 시간");
  });

  it("기계 응답 칸이 있으면 총 발신 시간 식에 기계 응답 연결 시간이 들어간다 — 서버가 총 발신 시간에 넣으므로", async () => {
    await mountWith(stats({ withMachine: true }));
    expect(container.textContent).toContain("총 발신 시간 = 울린 시간 + 실제 통화 시간 + 기계 응답 연결 시간 · 평균 통화 = 실제 통화 시간 ÷ 실제 연결 수");
  });
});

describe("콜 통계 — 녹음 결과 고침 뒤 다시 읽기(NO.975)", () => {
  it("결과 고침 알림을 받으면 지금 고른 기간 그대로 한 번 더 읽고, 화면을 떠난 뒤에는 읽지 않는다", async () => {
    await mountWith(stats({ withMachine: true }));
    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const before = fetchMock.mock.calls.length;
    const firstUrl = String(fetchMock.mock.calls[0]?.[0]);

    await React.act(async () => notifyAutocallResultEdited({ attemptId: "att-1", result: "기계 응답" }));
    await React.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(fetchMock.mock.calls.length).toBe(before + 1);
    expect(String(fetchMock.mock.calls.at(-1)?.[0])).toBe(firstUrl);

    await React.act(async () => root.unmount());
    notifyAutocallResultEdited({ attemptId: "att-1", result: "가망" });
    expect(fetchMock.mock.calls.length).toBe(before + 1);
    root = createRoot(container); // afterEach 가 다시 내린다
  });
});
