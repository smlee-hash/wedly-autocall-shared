// @vitest-environment jsdom
// NO.967 — 콜 통계 표에 마지막 통화·업무폰(받은 전화·부재중·거절·직접 건 전화)·휴가 칸, 요약에 업무폰 카드.
// 새 칸이 없는 옛 응답·업무폰 기록이 없는 사람은 「-」로 그리고, 업무폰 카드는 요약에 업무폰 합이 있을 때만 보인다.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryCallStatsPanel, { WorkPhoneCell } from "./PrimaryCallStatsPanel";
import type { PrimaryCallStatRow, PrimaryCallStatsData } from "./types";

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
    notConnected: 20,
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

function stats(rows: PrimaryCallStatRow[], summaryWorkPhone?: PrimaryCallStatsData["summary"]["workPhone"]): PrimaryCallStatsData {
  return {
    range: { from: "2026-12-14", to: "2026-12-14" },
    scope: "all",
    summary: {
      calls: 40,
      connectedCalls: 20,
      notConnected: 20,
      connectRate: 50,
      totalSec: 3600,
      talkSec: 2400,
      avgTalkSec: 120,
      avgGapSec: 300,
      maxGapSec: 1200,
      visitCount: 2,
      visitRate: 10,
      byResult: {},
      ...(summaryWorkPhone !== undefined ? { workPhone: summaryWorkPhone } : {}),
    },
    rows,
    staffList: [],
    serverNow: "2026-12-14T09:00:00.000Z",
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

const headTexts = () => [...container.querySelectorAll("thead th")].map((th) => th.textContent?.trim());
const bodyCells = () => [...container.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent?.trim()));

describe("콜 통계 표 — 업무폰·마지막 통화·휴가 칸(NO.967)", () => {
  it("머리 22칸 — 첫 통화 다음 마지막 통화, 방문접수 다음 받은 전화·부재중·거절·직접 건 전화·휴가(0.9.14 세 칸·0.9.44 영업자 선끊기 한 칸이 늘어 18→22)", async () => {
    await mountWith(stats([row({})]));
    const heads = headTexts();
    expect(heads).toHaveLength(22);
    expect(heads.slice(0, 4)).toEqual(["담당자", "첫 통화", "마지막 통화", "실근무 시간"]);
    expect(heads.slice(-6)).toEqual(["방문접수", "받은 전화", "부재중", "거절", "직접 건 전화", "휴가"]);
  });

  it("업무폰 셈이 있으면 건수, 받은 전화·직접 건 전화는 그 아래 통화 시간 — 휴가는 글 그대로", async () => {
    await mountWith(
      stats(
        [
          row({
            leave: "오후 반차 13:00~18:00",
            workPhone: { inCalls: 3, inSec: 125, missed: 2, rejected: 1, manualOut: 4, manualOutSec: 600 },
          }),
        ],
        { inCalls: 3, inSec: 125, missed: 2, rejected: 1, manualOut: 4, manualOutSec: 600 },
      ),
    );
    const cells = bodyCells().find((c) => c.length === 22);
    expect(cells?.[2]).not.toBe("-"); // 마지막 통화 시각
    expect(cells?.slice(-6, -5)).toEqual(["2"]); // 방문접수
    const [inCell, missed, rejected, manualOut, leave] = cells?.slice(-5) ?? [];
    expect(inCell?.startsWith("3")).toBe(true);
    expect(inCell).not.toBe("3"); // 아래 줄에 통화 시간이 붙는다
    expect(missed).toBe("2");
    expect(rejected).toBe("1");
    expect(manualOut?.startsWith("4")).toBe(true);
    expect(manualOut).not.toBe("4");
    expect(leave).toBe("오후 반차 13:00~18:00");
  });

  it("옛 응답(칸 없음)·업무폰 기록 없는 사람(null)·마지막 통화 없음은 「-」", async () => {
    await mountWith(stats([row({ userId: "u1", lastCallAt: null }), row({ userId: "u2", name: "나상담", workPhone: null, leave: null })]));
    const rows = bodyCells().filter((c) => c.length === 22);
    expect(rows).toHaveLength(2);
    for (const cells of rows) {
      expect(cells.slice(-5)).toEqual(["-", "-", "-", "-", "-"]);
    }
    expect(rows[0][2]).toBe("-");
  });

  it("업무폰 카드 — 요약에 업무폰 합이 있을 때만, 옛 응답·null 이면 없다", async () => {
    await mountWith(stats([row({})], { inCalls: 7, inSec: 300, missed: 3, rejected: 1, manualOut: 5, manualOutSec: 900 }));
    expect(container.textContent).toContain("업무폰 받은 전화");
    expect(container.textContent).toContain("부재중 3건 · 거절 1건 · 직접 건 전화 5건");
  });

  it.each([undefined, null])("요약 업무폰이 %s 이면 카드가 없다", async (wp) => {
    await mountWith(stats([row({})], wp));
    expect(container.textContent).not.toContain("업무폰 받은 전화");
  });

  it("빈 표 안내 칸도 22칸을 덮는다", async () => {
    await mountWith(stats([]));
    const td = container.querySelector("tbody td");
    expect(td?.getAttribute("colspan")).toBe("22");
  });

  it("안내 문구 — 간격에서 빼는 점심·쉬는 시간·휴가와 업무폰 칸 뜻", async () => {
    await mountWith(stats([row({})]));
    expect(container.textContent).toContain("점심(12:00~13:00)·쉬는 시간(15:00~15:20)·휴가 시간을 뺀 값");
    expect(container.textContent).toContain("오토콜로 건 전화는 직접 건 전화에서 뺌");
  });
});

describe("업무폰 칸 — WorkPhoneCell", () => {
  const html = (props: { count: number | undefined; sec?: number }) => renderToStaticMarkup(<WorkPhoneCell {...props} />);

  it("셈이 없으면 「-」, 0건이면 시간 줄 없이 0", () => {
    expect(html({ count: undefined, sec: 10 })).toBe("-");
    expect(html({ count: 0, sec: 0 })).toBe("0");
  });

  it("시간 줄은 WEDLY hint 층·muted 색", () => {
    const out = html({ count: 2, sec: 90 });
    expect(out.startsWith("2<span")).toBe(true);
    expect(out).toContain("text-wedly-hint");
    expect(out).toContain("text-wedly-muted");
  });
});
