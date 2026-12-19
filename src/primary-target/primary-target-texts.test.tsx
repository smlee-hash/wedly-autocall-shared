// @vitest-environment jsdom
// 화면 글자 전달값(`texts`) — 일루아 전용 글자(담당자 기본 이름 「리플로」·「컨설턴트 앱 … 연동이 꺼져 있습니다」)를 앱이 바꿀 수 있게 뺐다.
// 안 주면 지금 글자와 한 글자도 다르지 않아야 한다(일루아 화면이 그대로 보인다).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BlockedRowsBody } from "./BlockedNumbersPanel";
import {
  APP_PRIMARY_TARGET_ENDPOINTS,
  DEFAULT_PRIMARY_TARGET_TEXTS,
  resolvePrimaryTargetTexts,
  type PrimaryTargetTexts,
} from "./endpoints";
import * as entry from "./index";
import PrimaryAutocallScreen from "./PrimaryAutocallScreen";
import type { ExternalPrimaryRowsData } from "./types";

// 0.9.0 까지 화면 코드에 글자로 박혀 있던 값 — 기본값이 이것과 같아야 일루아 화면이 안 바뀐다.
const OLD_FALLBACK_STAFF_NAME = "리플로";
const OLD_INTEGRATION_OFF = "현재 컨설턴트 앱 1차 DB 오토콜 연동이 꺼져 있습니다";
// 0.9.4 까지 화면 맨 위에 박혀 있던 제목·설명 줄 — 0.9.5 부터 전달값, 기본값은 이 글자 그대로.
const OLD_PAGE_TITLE = "1차 DB 오토콜";
const OLD_PAGE_SUBTITLE = "ERP 1차 DB 오토콜 필터에 맞는 업체만 자동으로 표시됩니다";
const OLD_INTEGRATION_OFF_HINT = "관리자에게 ERP 1차 DB 오토콜 설정에서 연동을 켜 달라고 요청해 주세요.";
const OLD_FILTER_ADJUST_HINT = "ERP 1차 DB 오토콜 설정에서 대상 지역이나 기준 탭을 조정해 주세요.";
const OLD_FILTER_BASIS = "ERP 1차 DB 오토콜 필터 기준";
// 0.9.4 까지 콜 통계 빈 표·한 바퀴 끝 창 「새 필터 설정」 알림에 박혀 있던 글자
const OLD_STATS_EMPTY = "선택한 기간에 1차 DB 오토콜 통화 기록이 없습니다.";
const OLD_NEW_FILTER_HINT = "오토콜 필터는 ERP 관리자만 바꿀 수 있습니다. 관리자에게 바꿔 달라고 요청해 주세요.";
// ERP 「오토콜 대상」 탭처럼 앱 글자를 모두 바꿔 준 값
const ERP_LIKE: PrimaryTargetTexts = {
  fallbackStaffName: "직원",
  integrationOff: "오토콜 대상 연동이 꺼져 있습니다",
  pageTitle: "오토콜 대상",
  pageSubtitle: "내 오토콜 필터에 맞는 업체만 자동으로 표시됩니다",
  integrationOffHint: "관리자에게 연동을 켜 달라고 요청해 주세요.",
  filterAdjustHint: "「DB 관리」 탭의 「필터 설정」에서 내 오토콜 필터를 조정해 주세요.",
  filterBasis: "내 오토콜 필터 기준",
  statsEmpty: "선택한 기간에 오토콜 통화 기록이 없습니다.",
  newFilterHint: "「DB 관리」 탭의 「필터 설정」에서 내 오토콜 필터를 바꿔 주세요.",
};

describe("전달값 기본값 — 0.9.0 의 글자와 한 글자도 다르지 않다", () => {
  it("기본 글자", () => {
    expect(DEFAULT_PRIMARY_TARGET_TEXTS.fallbackStaffName).toBe(OLD_FALLBACK_STAFF_NAME);
    expect(DEFAULT_PRIMARY_TARGET_TEXTS.integrationOff).toBe(OLD_INTEGRATION_OFF);
    expect(DEFAULT_PRIMARY_TARGET_TEXTS.pageTitle).toBe(OLD_PAGE_TITLE);
    expect(DEFAULT_PRIMARY_TARGET_TEXTS.pageSubtitle).toBe(OLD_PAGE_SUBTITLE);
    expect(DEFAULT_PRIMARY_TARGET_TEXTS.integrationOffHint).toBe(OLD_INTEGRATION_OFF_HINT);
    expect(DEFAULT_PRIMARY_TARGET_TEXTS.filterAdjustHint).toBe(OLD_FILTER_ADJUST_HINT);
    expect(DEFAULT_PRIMARY_TARGET_TEXTS.filterBasis).toBe(OLD_FILTER_BASIS);
    expect(DEFAULT_PRIMARY_TARGET_TEXTS.statsEmpty).toBe(OLD_STATS_EMPTY);
    expect(DEFAULT_PRIMARY_TARGET_TEXTS.newFilterHint).toBe(OLD_NEW_FILTER_HINT);
    expect(Object.keys(DEFAULT_PRIMARY_TARGET_TEXTS).sort()).toEqual([
      "fallbackStaffName",
      "filterAdjustHint",
      "filterBasis",
      "integrationOff",
      "integrationOffHint",
      "newFilterHint",
      "pageSubtitle",
      "pageTitle",
      "statsEmpty",
    ]);
  });

  it("안 주거나 비어 있거나 undefined 면 기본값, 준 값만 바뀐다", () => {
    expect(resolvePrimaryTargetTexts(undefined)).toEqual(DEFAULT_PRIMARY_TARGET_TEXTS);
    expect(resolvePrimaryTargetTexts({})).toEqual(DEFAULT_PRIMARY_TARGET_TEXTS);
    expect(
      resolvePrimaryTargetTexts({
        fallbackStaffName: undefined,
        integrationOff: undefined,
        pageTitle: undefined,
        pageSubtitle: undefined,
        integrationOffHint: undefined,
        filterAdjustHint: undefined,
        filterBasis: undefined,
        statsEmpty: undefined,
        newFilterHint: undefined,
      }),
    ).toEqual(DEFAULT_PRIMARY_TARGET_TEXTS);
    expect(resolvePrimaryTargetTexts({ fallbackStaffName: "담당자" })).toEqual({
      ...DEFAULT_PRIMARY_TARGET_TEXTS,
      fallbackStaffName: "담당자",
    });
    expect(resolvePrimaryTargetTexts({ integrationOff: "연동이 꺼져 있습니다" })).toEqual({
      ...DEFAULT_PRIMARY_TARGET_TEXTS,
      integrationOff: "연동이 꺼져 있습니다",
    });
    expect(resolvePrimaryTargetTexts({ pageTitle: "오토콜 대상", pageSubtitle: "설명" })).toEqual({
      ...DEFAULT_PRIMARY_TARGET_TEXTS,
      pageTitle: "오토콜 대상",
      pageSubtitle: "설명",
    });
  });

  it("제목·설명 줄이 빈 글자나 공백뿐이면 기본 글자(맨 위가 텅 비지 않게)", () => {
    expect(
      resolvePrimaryTargetTexts({
        pageTitle: "",
        pageSubtitle: "   ",
        integrationOffHint: "",
        filterAdjustHint: " ",
        filterBasis: "",
        statsEmpty: "  ",
        newFilterHint: "",
      }),
    ).toEqual(DEFAULT_PRIMARY_TARGET_TEXTS);
    expect(resolvePrimaryTargetTexts(ERP_LIKE)).toEqual(ERP_LIKE);
  });

  it("공개 목록에서도 가져다 쓸 수 있다", () => {
    expect(entry.DEFAULT_PRIMARY_TARGET_TEXTS).toBe(DEFAULT_PRIMARY_TARGET_TEXTS);
    const typed: entry.PrimaryTargetTexts = { fallbackStaffName: "x" };
    expect(typed.fallbackStaffName).toBe("x");
  });
});

describe("수신거부 탭 — 연동 꺼짐 글", () => {
  function disabledBody(integrationOff?: string) {
    return renderToStaticMarkup(
      <table>
        <tbody>
          <BlockedRowsBody
            state="disabled"
            rows={[]}
            query=""
            error=""
            onRetry={() => undefined}
            integrationOff={integrationOff}
          />
        </tbody>
      </table>,
    );
  }

  it("글을 안 주면 0.9.0 의 글자 그대로", () => {
    expect(disabledBody()).toContain(`>${OLD_INTEGRATION_OFF}</p>`);
  });

  it("글을 주면 그 글로 바뀐다", () => {
    const html = disabledBody("ERP 1차 DB 오토콜 연동이 꺼져 있습니다");
    expect(html).toContain(">ERP 1차 DB 오토콜 연동이 꺼져 있습니다</p>");
    expect(html).not.toContain("컨설턴트 앱");
  });
});

// ── 화면 전체(통신은 가짜) ──

let container: HTMLDivElement;
let root: Root;

const ROWS_DISABLED: ExternalPrimaryRowsData = {
  filterSummary: {
    enabled: false,
    autoContinue: false,
    tabId: "t",
    tabLabel: "탭",
    targetFilterLabels: [],
    staffFilterLabels: [],
    excludeStatuses: [],
    slackAutoEnabled: false,
    slackRegions: [],
    hours: { start: "09:00", end: "18:00" },
    ringTimeoutSec: 30,
    retryMax: 3,
    retryGapDays: 1,
  },
  counts: { total: 0, filtered: 0, callable: 0, skipped: {} },
  next: null,
  page: { number: 1, size: 50, total: 0, pages: 1, query: "" },
  rows: [],
  serverNow: "2026-12-09T01:00:00.000Z",
};

function installFakeFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith(APP_PRIMARY_TARGET_ENDPOINTS.rows)) {
        return new Response(JSON.stringify({ success: true, data: ROWS_DISABLED }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: false, error: { code: "X", message: "시험용" } }), { status: 500 });
    }),
  );
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  installFakeFetch();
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

async function settle() {
  await React.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function mount(userName: string, texts?: PrimaryTargetTexts) {
  await React.act(async () => {
    root.render(
      <PrimaryAutocallScreen
        userName={userName}
        partner=""
        isSuper={false}
        isExclusive={false}
        erpBaseUrl=""
        endpoints={APP_PRIMARY_TARGET_ENDPOINTS}
        texts={texts}
      />,
    );
  });
  await settle();
}

const tab = (label: string) =>
  [...container.querySelectorAll('[role="tab"]')].find((el) => el.textContent?.includes(label)) as HTMLElement;

describe("화면 — 담당자 기본 이름", () => {
  it("이름이 비고 전달값도 없으면 「리플로」 그대로", async () => {
    await mount("");
    expect(container.textContent).toContain(`· 담당자 ${OLD_FALLBACK_STAFF_NAME}`);
  });

  it("이름이 있으면 그 이름, 기본 이름을 바꿔 주면 이름이 빌 때 그 이름", async () => {
    await mount("김담당");
    expect(container.textContent).toContain("· 담당자 김담당");
    expect(container.textContent).not.toContain(OLD_FALLBACK_STAFF_NAME);
    await mount("", { fallbackStaffName: "직원" });
    expect(container.textContent).toContain("· 담당자 직원");
    expect(container.textContent).not.toContain(OLD_FALLBACK_STAFF_NAME);
  });
});

describe("화면 — 맨 위 제목·설명 줄", () => {
  const heading = () => container.querySelector("h1")?.textContent;
  const tablistName = () => container.querySelector('[role="tablist"]')?.getAttribute("aria-label");

  it("전달값이 없으면 0.9.4 의 제목·설명 줄·안내 글·표 아래 줄 그대로(일루아 화면)", async () => {
    await mount("김담당");
    expect(heading()).toBe(OLD_PAGE_TITLE);
    expect(tablistName()).toBe(`${OLD_PAGE_TITLE} 보기 전환`);
    expect(container.textContent).toContain(`${OLD_PAGE_SUBTITLE} · 담당자 김담당`);
    expect(container.textContent).toContain(OLD_INTEGRATION_OFF_HINT);
    expect(container.textContent).toContain(`${OLD_FILTER_BASIS} · 30초마다 자동 동기화`);
  });

  it("앱 글자를 모두 바꿔 주면(ERP 「오토콜 대상」) 맨 위·안내 글·표 아래 줄에 「1차 DB 오토콜」·「컨설턴트 앱」이 남지 않는다", async () => {
    await mount("김담당", ERP_LIKE);
    expect(heading()).toBe("오토콜 대상");
    expect(tablistName()).toBe("오토콜 대상 보기 전환");
    expect(container.textContent).toContain("내 오토콜 필터에 맞는 업체만 자동으로 표시됩니다 · 담당자 김담당");
    expect(container.textContent).toContain("관리자에게 연동을 켜 달라고 요청해 주세요.");
    expect(container.textContent).toContain("내 오토콜 필터 기준 · 30초마다 자동 동기화");
    expect(container.textContent).not.toContain(OLD_PAGE_TITLE);
    expect(container.textContent).not.toContain("컨설턴트 앱");
  });

  it("연동이 켜져 있고 맞는 업체가 없으면 빈 목록 안내 글 — 기본은 0.9.4 글자, 주면 그 글", async () => {
    const enabledEmpty = { ...ROWS_DISABLED, filterSummary: { ...ROWS_DISABLED.filterSummary, enabled: true } };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith(APP_PRIMARY_TARGET_ENDPOINTS.rows)) {
          return new Response(JSON.stringify({ success: true, data: enabledEmpty }), { status: 200 });
        }
        return new Response(JSON.stringify({ success: false, error: { code: "X", message: "시험용" } }), { status: 500 });
      }),
    );
    await mount("김담당");
    expect(container.textContent).toContain("조건에 맞는 1차 DB가 없습니다");
    expect(container.textContent).toContain(OLD_FILTER_ADJUST_HINT);
    await mount("김담당", ERP_LIKE);
    expect(container.textContent).toContain("「DB 관리」 탭의 「필터 설정」에서 내 오토콜 필터를 조정해 주세요.");
    expect(container.textContent).not.toContain(OLD_FILTER_ADJUST_HINT);
  });
});

describe("화면 — 연동 꺼짐 글(목록 탭·수신거부 탭 둘 다)", () => {
  it("전달값이 없으면 두 탭 모두 0.9.0 의 글자 그대로", async () => {
    await mount("김담당");
    expect(container.textContent).toContain(OLD_INTEGRATION_OFF);
    await React.act(async () => tab("수신거부").click());
    await settle();
    expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain("수신거부");
    expect(container.textContent).toContain(OLD_INTEGRATION_OFF);
  });

  it("전달값을 주면 두 탭 모두 그 글로 바뀐다", async () => {
    const custom = "ERP 1차 DB 오토콜 연동이 꺼져 있습니다";
    await mount("김담당", { integrationOff: custom });
    expect(container.textContent).toContain(custom);
    expect(container.textContent).not.toContain("컨설턴트 앱");
    await React.act(async () => tab("수신거부").click());
    await settle();
    expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain("수신거부");
    expect(container.textContent).toContain(custom);
    expect(container.textContent).not.toContain("컨설턴트 앱");
  });
});

describe("화면 — 콜 통계 빈 표 글", () => {
  function installStatsFetch() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith(APP_PRIMARY_TARGET_ENDPOINTS.stats)) {
          const empty = {
            range: { from: "2026-12-09", to: "2026-12-09" },
            scope: "self",
            summary: {
              calls: 0,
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
          return new Response(JSON.stringify({ success: true, data: empty }), { status: 200 });
        }
        if (url.startsWith(APP_PRIMARY_TARGET_ENDPOINTS.rows)) {
          return new Response(JSON.stringify({ success: true, data: ROWS_DISABLED }), { status: 200 });
        }
        return new Response(JSON.stringify({ success: false, error: { code: "X", message: "시험용" } }), { status: 500 });
      }),
    );
  }

  async function openStats() {
    await React.act(async () => tab("콜 통계").click());
    await settle();
    expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain("콜 통계");
  }

  it("전달값이 없으면 0.9.4 의 글자 그대로(일루아 화면)", async () => {
    installStatsFetch();
    await mount("김담당");
    await openStats();
    expect(container.textContent).toContain(OLD_STATS_EMPTY);
  });

  it("ERP 글자를 주면 그 글로 바뀌고 「1차 DB 오토콜」이 남지 않는다", async () => {
    installStatsFetch();
    await mount("김담당", ERP_LIKE);
    await openStats();
    expect(container.textContent).toContain("선택한 기간에 오토콜 통화 기록이 없습니다.");
    expect(container.textContent).not.toContain(OLD_STATS_EMPTY);
    expect(container.textContent).not.toContain(OLD_PAGE_TITLE);
  });
});

describe("화면 코드 — 한 바퀴 끝 창 「새 필터 설정」 알림", () => {
  // 이 파일은 브라우저 흉내 환경이라 import.meta.url 이 file: 주소가 아니다 — 저장소 뿌리 기준으로 읽는다.
  const client = readFileSync(join(process.cwd(), "src/primary-target/PrimaryAutocallScreen.tsx"), "utf8");
  const panel = readFileSync(join(process.cwd(), "src/primary-target/PrimaryCallStatsPanel.tsx"), "utf8");

  it("새 탭으로 열지 않을 때는 전달값 글자(texts.newFilterHint)를 띄우고, 화면·통계 코드에 옛 글자가 박혀 있지 않다", () => {
    const start = client.indexOf("\n  const openNewFilterFromDialog = ");
    expect(start).toBeGreaterThanOrEqual(0);
    const body = client.slice(start, client.indexOf("\n  };\n", start));
    expect(body).toContain("showToast(texts.newFilterHint);");
    expect(client).not.toContain(OLD_NEW_FILTER_HINT);
    expect(client).toContain("emptyText={texts.statsEmpty}");
    expect(panel).not.toContain(OLD_STATS_EMPTY);
  });
});

describe("화면 — 요약 카드 쉼표 숫자 한 줄 묶기", () => {
  it("필터 일치·다른 지역 수에 쉼표가 들면 아이폰에서 끊기지 않게 keep-number 로 묶는다", async () => {
    const richRows: ExternalPrimaryRowsData = {
      ...ROWS_DISABLED,
      filterSummary: { ...ROWS_DISABLED.filterSummary, enabled: true },
      counts: { total: 61_000, filtered: 59_800, callable: 1_200, otherRegion: 58_540, skipped: {} },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith(APP_PRIMARY_TARGET_ENDPOINTS.rows)) {
          return new Response(JSON.stringify({ success: true, data: richRows }), { status: 200 });
        }
        return new Response(JSON.stringify({ success: false, error: { code: "X", message: "시험용" } }), { status: 500 });
      }),
    );
    await mount("김담당");
    const kept = [...container.querySelectorAll("span.keep-number")].map((el) => el.textContent);
    expect(kept).toEqual(["59,800건", "61,000건", "1,200건", "1,200건", "58,540건"]);
    expect(container.textContent).toContain("다른 지역 58,540건");
  });
});
