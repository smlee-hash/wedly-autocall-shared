// @vitest-environment jsdom
// NO.976 — 콜 통계에 「영업자 선끊기」(연결된 통화 중 영업자가 먼저 끊은 수): 표 칸·연결 카드 한 줄·바닥글.
// 칸이 없는 옛 서버 응답은 카드 줄·바닥글을 그리지 않고 표 칸은 「-」. 담당자 이름과 출처 딱지는 한 줄로 묶는다.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryCallStatsPanel, { StatNameCell } from "./PrimaryCallStatsPanel";
import { STAFF_HANGUP_NOTE } from "../rules/ended-by";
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

/** staffHangups 를 안 주면 옛 서버 응답 */
function stats(opts: { staffHangups?: number; rows?: PrimaryCallStatRow[] }): PrimaryCallStatsData {
  return {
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
      ...(opts.staffHangups === undefined ? {} : { staffHangups: opts.staffHangups }),
    },
    rows: opts.rows ?? [row({})],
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

const CARDS = 'section[aria-label="콜 통계 핵심 지표"]';
const connectedCard = () =>
  [...(container.querySelector(CARDS)?.children ?? [])].find((c) => c.querySelector("p")?.textContent?.trim() === "실제 전화 받은 수");
const connectedLines = () => [...(connectedCard()?.querySelectorAll("p") ?? [])].map((p) => p.textContent?.trim());
const statTable = () => container.querySelector("table") as HTMLTableElement;
const heads = () => [...statTable().querySelectorAll("thead th")];
const headTexts = () => heads().map((th) => th.textContent?.trim());
const bodyCells = () => [...statTable().querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent?.trim()));

describe("콜 통계 표 — 「영업자 선끊기」 칸(NO.976)", () => {
  it("머리 22칸 — 「실제 연결」 바로 다음, 오른쪽 정렬, 셈 설명이 title 에 붙는다", async () => {
    await mountWith(stats({ staffHangups: 3, rows: [row({ staffHangups: 3 })] }));
    expect(headTexts()).toHaveLength(22);
    expect(headTexts().slice(4, 8)).toEqual(["전화 건 수", "실제 연결", "영업자 선끊기", "미연결"]);
    expect(heads()[6]?.getAttribute("title")).toBe(STAFF_HANGUP_NOTE);
    expect(heads()[6]?.className).toContain("text-right");
    expect(statTable().className).toContain("min-w-[1700px]");
    expect(statTable().querySelector('tbody th[scope="colgroup"]')?.getAttribute("colspan")).toBe("22");
  });

  it("줄 값 — 건수, 0건은 0", async () => {
    await mountWith(stats({ staffHangups: 1234, rows: [row({ staffHangups: 1234 }), row({ userId: "u2", name: "나상담", staffHangups: 0 })] }));
    const rows = bodyCells().filter((c) => c.length === 22);
    expect(rows.map((c) => c[6])).toEqual(["1,234", "0"]);
    expect(rows[0]?.[7]).toBe("14"); // 미연결은 한 칸 뒤로
    expect(statTable().querySelectorAll("tbody tr td")[6]?.className).toContain("tabular-nums");
  });

  it("옛 응답(줄에 칸 없음)은 「-」", async () => {
    await mountWith(stats({}));
    expect(bodyCells().find((c) => c.length === 22)?.[6]).toBe("-");
  });

  it("빈 표 안내 칸도 22칸을 덮는다", async () => {
    await mountWith(stats({ rows: [] }));
    expect(statTable().querySelector("tbody td[colspan]")?.getAttribute("colspan")).toBe("22");
  });
});

describe("콜 통계 — 「실제 전화 받은 수」 카드와 바닥글(NO.976)", () => {
  it("요약에 staffHangups 가 있으면 연결률 아래 한 줄과 바닥글 안내가 붙는다", async () => {
    await mountWith(stats({ staffHangups: 1234 }));
    expect(connectedLines()).toEqual(["실제 전화 받은 수", "20건", "통화 연결률 50%", "영업자 선끊기 1,234건"]);
    expect(container.textContent).toContain(` · ${STAFF_HANGUP_NOTE}`);
  });

  it("0건도 숫자면 보인다", async () => {
    await mountWith(stats({ staffHangups: 0 }));
    expect(connectedLines()).toContain("영업자 선끊기 0건");
  });

  it("옛 응답은 카드 줄도 바닥글 안내도 없다", async () => {
    await mountWith(stats({}));
    expect(connectedLines()).toEqual(["실제 전화 받은 수", "20건", "통화 연결률 50%"]);
    expect(container.textContent).not.toContain("영업자 선끊기 =");
  });
});

describe("콜 통계 표 담당자 칸 — 이름과 출처 딱지는 한 줄(stats-wedly-badge-wrap)", () => {
  const render = (props: { name: string; source?: "replo" | "wedly"; includesWedly?: boolean }) =>
    renderToStaticMarkup(<StatNameCell {...props} />);

  it("includesWedly 면 이름+딱지를 inline-flex·줄 바꿈 없음 한 묶음으로", () => {
    const box = document.createElement("div");
    box.innerHTML = render({ name: "가직원", source: "wedly", includesWedly: true });
    expect(box.childElementCount).toBe(1);
    const wrap = box.firstElementChild;
    expect(wrap?.className.split(" ")).toEqual(expect.arrayContaining(["inline-flex", "items-center", "whitespace-nowrap"]));
    expect(wrap?.textContent).toBe("가직원WEDLY");
  });

  it("includesWedly 가 아니면 지금처럼 이름만", () => {
    expect(render({ name: "가직원", source: "wedly" })).toBe("가직원");
  });
});
