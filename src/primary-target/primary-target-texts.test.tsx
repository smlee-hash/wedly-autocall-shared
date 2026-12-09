// @vitest-environment jsdom
// 화면 글자 전달값(`texts`) — 일루아 전용 글자(담당자 기본 이름 「리플로」·「컨설턴트 앱 … 연동이 꺼져 있습니다」)를 앱이 바꿀 수 있게 뺐다.
// 안 주면 지금 글자와 한 글자도 다르지 않아야 한다(일루아 화면이 그대로 보인다).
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

describe("전달값 기본값 — 0.9.0 의 글자와 한 글자도 다르지 않다", () => {
  it("기본 글자", () => {
    expect(DEFAULT_PRIMARY_TARGET_TEXTS.fallbackStaffName).toBe(OLD_FALLBACK_STAFF_NAME);
    expect(DEFAULT_PRIMARY_TARGET_TEXTS.integrationOff).toBe(OLD_INTEGRATION_OFF);
    expect(Object.keys(DEFAULT_PRIMARY_TARGET_TEXTS).sort()).toEqual(["fallbackStaffName", "integrationOff"]);
  });

  it("안 주거나 비어 있거나 undefined 면 기본값, 준 값만 바뀐다", () => {
    expect(resolvePrimaryTargetTexts(undefined)).toEqual(DEFAULT_PRIMARY_TARGET_TEXTS);
    expect(resolvePrimaryTargetTexts({})).toEqual(DEFAULT_PRIMARY_TARGET_TEXTS);
    expect(resolvePrimaryTargetTexts({ fallbackStaffName: undefined, integrationOff: undefined })).toEqual(
      DEFAULT_PRIMARY_TARGET_TEXTS,
    );
    expect(resolvePrimaryTargetTexts({ fallbackStaffName: "담당자" })).toEqual({
      fallbackStaffName: "담당자",
      integrationOff: OLD_INTEGRATION_OFF,
    });
    expect(resolvePrimaryTargetTexts({ integrationOff: "연동이 꺼져 있습니다" })).toEqual({
      fallbackStaffName: OLD_FALLBACK_STAFF_NAME,
      integrationOff: "연동이 꺼져 있습니다",
    });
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
