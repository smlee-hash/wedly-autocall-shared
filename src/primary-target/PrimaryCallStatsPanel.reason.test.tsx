// @vitest-environment jsdom
// NO.989 — 콜 통계 「총 발신 시간」(울림+통화)과 안 받은 통화의 끝난 이유별 건수:
// 요약 카드·표 칸 값(dialSec 우선, 옛 응답은 totalSec), 총 전화 카드 아래 「미연결 내역: …」, 표 미연결 칸 title·cursor-help.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryCallStatsPanel from "./PrimaryCallStatsPanel";
import type { PrimaryCallStatRow, PrimaryCallStatsData } from "./types";

let container: HTMLDivElement;
let root: Root;

function row(over: Partial<PrimaryCallStatRow> = {}): PrimaryCallStatRow {
  return {
    day: "2026-12-15",
    userId: "u1",
    name: "가상담",
    firstCallAt: "2026-12-15T00:30:00.000Z",
    lastCallAt: "2026-12-15T08:45:00.000Z",
    calls: 50,
    connectedCalls: 20,
    notConnected: 30,
    connectRate: 40,
    totalSec: 1900,
    talkSec: 224,
    avgTalkSec: 11,
    avgGapSec: 120,
    maxGapSec: 600,
    visitCount: 1,
    ...over,
  };
}

function stats(opts: {
  summary?: Partial<PrimaryCallStatsData["summary"]>;
  rows?: PrimaryCallStatRow[];
} = {}): PrimaryCallStatsData {
  return {
    range: { from: "2026-12-15", to: "2026-12-15" },
    scope: "all",
    summary: {
      calls: 50,
      connectedCalls: 20,
      notConnected: 30,
      connectRate: 40,
      totalSec: 1900,
      talkSec: 224,
      avgTalkSec: 11,
      avgGapSec: 120,
      maxGapSec: 600,
      visitCount: 1,
      visitRate: 5,
      byResult: {},
      ...opts.summary,
    },
    rows: opts.rows ?? [row()],
    staffList: [],
    serverNow: "2026-12-15T09:00:00.000Z",
  };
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

const findCard = (label: string) =>
  [...(container.querySelector(CARDS)?.children ?? [])].find((c) => c.querySelector("p")?.textContent?.trim() === label);
const cardText = (label: string) => findCard(label)?.textContent ?? "";
const cardValue = (label: string) => findCard(label)?.querySelectorAll("p")[1]?.textContent?.trim();
const statTable = () => container.querySelector<HTMLTableElement>("table");
const headTexts = () => [...(statTable()?.querySelectorAll("thead th") ?? [])].map((th) => th.textContent?.trim());
const dataRows = () => [...(statTable()?.querySelectorAll("tbody tr") ?? [])].filter((tr) => tr.querySelectorAll("td").length === 21);

describe("콜 통계 — 총 발신 시간(NO.989)", () => {
  it("dialSec 1850·totalSec 1900 이면 카드와 표에 「30분 50초」를 보이고, 화면에 「전화 건 시간」 글이 없다", async () => {
    await mountWith(
      stats({
        summary: { dialSec: 1850, totalSec: 1900, machineCalls: 4, machineSec: 120 },
        rows: [row({ dialSec: 1850, totalSec: 1900 })],
      }),
    );

    expect(cardValue("총 발신 시간 (울림+통화)")).toBe("30분 50초");
    expect(cardText("총 발신 시간 (울림+통화)")).toContain("30분 50초");
    expect(cardText("총 발신 시간 (울림+통화)")).not.toContain("31분 40초");
    expect(headTexts()[10]).toBe("총 발신 시간");
    expect(dataRows()[0]?.querySelectorAll("td")[10]?.textContent?.trim()).toBe("30분 50초");
    expect(container.textContent).toContain("총 발신 시간 = 울린 시간 + 실제 통화 시간 + 기계 응답 연결 시간");
    expect(container.textContent).toContain("총 발신 시간에는 넣음");
    expect(container.textContent).not.toContain("전화 건 시간");
  });

  it("dialSec 없는 옛 응답(totalSec 1900)이면 카드와 표에 「31분 40초」를 보인다", async () => {
    await mountWith(stats({ summary: { totalSec: 1900 }, rows: [row({ totalSec: 1900 })] }));

    expect(cardValue("총 발신 시간 (울림+통화)")).toBe("31분 40초");
    expect(dataRows()[0]?.querySelectorAll("td")[10]?.textContent?.trim()).toBe("31분 40초");
  });

  it("dialSec 이 0 이면 totalSec 로 떨어지지 않고 「0초」를 보인다", async () => {
    await mountWith(
      stats({
        summary: { dialSec: 0, totalSec: 1900 },
        rows: [row({ dialSec: 0, totalSec: 1900 })],
      }),
    );

    expect(cardValue("총 발신 시간 (울림+통화)")).toBe("0초");
    expect(dataRows()[0]?.querySelectorAll("td")[10]?.textContent?.trim()).toBe("0초");
  });
});

describe("콜 통계 — 미연결 끝난 이유별 건수(NO.989)", () => {
  it("summary.notConnectedByReason 이 있으면 「총 전화 건 수」 카드 아래에 「미연결 내역: 부재 18 · 멈춤 12」 한 줄을 더한다", async () => {
    await mountWith(
      stats({
        summary: { notConnectedByReason: { "no-answer": 18, "staff-stop": 12 } },
      }),
    );

    const paragraphs = [...(findCard("총 전화 건 수")?.querySelectorAll("p") ?? [])];
    expect(paragraphs.map((p) => p.textContent?.trim())).toEqual([
      "총 전화 건 수",
      "50건",
      "미연결(부재·거절) 30건",
      "미연결 내역: 부재 18 · 멈춤 12",
    ]);
    expect(paragraphs[3]?.className).toBe("text-wedly-hint text-wedly-t2");
  });

  it("기계 응답 칸이 함께 있는 응답에서도 「총 전화 건 수」 카드 아래에 미연결 내역 줄을 더한다", async () => {
    await mountWith(
      stats({
        summary: { machineCalls: 5, machineSec: 300, notConnectedByReason: { "no-answer": 18, "staff-stop": 12 } },
      }),
    );

    const text = cardText("총 전화 건 수");
    expect(text).toContain("기계 응답 5");
    expect(text).toContain("미연결 내역: 부재 18 · 멈춤 12");
  });

  it("줄의 notConnectedByReason 이 있으면 미연결 칸에 title 과 cursor-help 를 더하고, 없거나 비어 있으면 그대로 둔다", async () => {
    await mountWith(
      stats({
        rows: [
          row({ userId: "u1", name: "가상담", notConnected: 7, notConnectedByReason: { rejected: 7 } }),
          row({ userId: "u2", name: "나상담", notConnected: 5 }),
          row({ userId: "u3", name: "다상담", notConnected: 0, notConnectedByReason: {} }),
        ],
      }),
    );

    const rows = dataRows();
    expect(rows.length).toBe(3);

    const withReason = rows[0]?.querySelectorAll("td")[6];
    expect(withReason?.textContent?.trim()).toBe("7");
    expect(withReason?.getAttribute("title")).toBe("거절 7");
    expect(withReason?.className).toContain("cursor-help");

    const legacy = rows[1]?.querySelectorAll("td")[6];
    expect(legacy?.textContent?.trim()).toBe("5");
    expect(legacy?.getAttribute("title")).toBe(null);
    expect(legacy?.className).not.toContain("cursor-help");

    const empty = rows[2]?.querySelectorAll("td")[6];
    expect(empty?.textContent?.trim()).toBe("0");
    expect(empty?.getAttribute("title")).toBe(null);
    expect(empty?.className).not.toContain("cursor-help");
  });

  it("칸 없는 옛 응답과 빈 이유 객체에는 「미연결 내역」 글이 없다", async () => {
    await mountWith(stats());
    expect(cardText("총 전화 건 수")).not.toContain("미연결 내역");
    expect(container.textContent).not.toContain("미연결 내역");

    await React.act(async () => root.unmount());
    root = createRoot(container);
    await mountWith(stats({ summary: { notConnectedByReason: {} } }));
    expect(cardText("총 전화 건 수")).not.toContain("미연결 내역");
    expect(container.textContent).not.toContain("미연결 내역");
  });
});
