// @vitest-environment jsdom
// 콜 통계 — 기간·담당자를 빨리 바꿔 요청이 겹쳤을 때, 늦게 온 옛 답이 새 선택 위에 그려지지 않는다(리뷰 후속 P2).
// 가짜 fetch 로 첫 요청(오늘)을 두 번째 요청(최근 30일)보다 늦게 끝내고, 화면에 그려진 숫자가 두 번째 답과 같은지 본다.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryCallStatsPanel from "./PrimaryCallStatsPanel";
import type { PrimaryCallStatsData } from "./types";

let container: HTMLDivElement;
let root: Root;

function stats(calls: number): PrimaryCallStatsData {
  return {
    range: { from: "2026-12-01", to: "2026-12-09" },
    scope: "self",
    summary: {
      calls,
      connectedCalls: 0,
      notConnected: 0,
      connectRate: null,
      totalSec: 0,
      talkSec: 0,
      avgTalkSec: null,
      avgGapSec: null,
      maxGapSec: null,
      visitCount: 0,
      visitRate: null,
      byResult: {},
    },
    rows: [],
    staffList: [],
    serverNow: "2026-12-09T01:00:00.000Z",
  };
}

interface Pending {
  url: string;
  respond: (status: number, body: unknown) => void;
}

/** 부른 순서대로 쌓아 두고, 시험이 원하는 순서로 끝내는 가짜 fetch */
function installFakeFetch(): Pending[] {
  const pending: Pending[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (input: RequestInfo | URL) =>
        new Promise<Response>((resolve) => {
          pending.push({
            url: String(input),
            respond: (status, body) => resolve(new Response(JSON.stringify(body), { status })),
          });
        }),
    ),
  );
  return pending;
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

/** 0ms 뒤 불러오기 효과·응답 처리를 모두 흘려보낸다 */
async function flush() {
  await React.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

async function mountAndPickThirtyDays(pending: Pending[]) {
  await React.act(async () => {
    root.render(<PrimaryCallStatsPanel statsUrl="/api/stats" />);
  });
  await flush();
  expect(pending).toHaveLength(1); // 처음 열면 「오늘」을 묻는다
  const thirty = [...container.querySelectorAll("button")].find((b) => b.textContent === "최근 30일");
  expect(thirty?.textContent).toBe("최근 30일");
  await React.act(async () => {
    thirty?.click();
  });
  await flush();
  expect(pending).toHaveLength(2); // 「최근 30일」로 바꾸면 두 번째 요청이 나간다
  expect(pending[0].url).not.toBe(pending[1].url);
}

describe("콜 통계 — 늦게 온 옛 답은 버린다", () => {
  it("첫 요청이 두 번째보다 늦게 끝나도 화면 숫자는 두 번째 답과 같다", async () => {
    const pending = installFakeFetch();
    await mountAndPickThirtyDays(pending);

    // 두 번째(최근 30일)가 먼저 끝나고, 첫 번째(오늘)가 나중에 끝난다
    await React.act(async () => pending[1].respond(200, { success: true, data: stats(222) }));
    await flush();
    expect(container.textContent).toContain("222건");

    await React.act(async () => pending[0].respond(200, { success: true, data: stats(111) }));
    await flush();
    expect(container.textContent).toContain("222건");
    expect(container.textContent).not.toContain("111건");
  });

  it("늦게 온 옛 답이 실패여도 새 선택 위에 오류를 그리지 않는다", async () => {
    const pending = installFakeFetch();
    await mountAndPickThirtyDays(pending);

    await React.act(async () => pending[1].respond(200, { success: true, data: stats(222) }));
    await flush();
    await React.act(async () =>
      pending[0].respond(500, { success: false, error: { code: "X", message: "옛 요청 실패" } }),
    );
    await flush();
    expect(container.textContent).toContain("222건");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).not.toContain("옛 요청 실패");
  });

  it("두 번째 답이 오기 전에 옛 답이 먼저 와도 그리지 않는다(불러오는 중으로 남는다)", async () => {
    const pending = installFakeFetch();
    await mountAndPickThirtyDays(pending);

    await React.act(async () => pending[0].respond(200, { success: true, data: stats(111) }));
    await flush();
    expect(container.textContent).not.toContain("111건");

    await React.act(async () => pending[1].respond(200, { success: true, data: stats(222) }));
    await flush();
    expect(container.textContent).toContain("222건");
  });
});
