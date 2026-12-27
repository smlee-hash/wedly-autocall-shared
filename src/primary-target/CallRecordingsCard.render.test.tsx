// @vitest-environment jsdom
// 「통화 녹음」 카드(NO.943, 0.9.9) — 앱이 넘긴 주소로 목록·녹음 파일을 부르는지, 고르기 칸 자리에 앱 칸이 끼워지는지 본다.
// 거르기·찾기·늦은 응답 버리기 같은 자세한 동작은 ERP 의 CallRecordingsCard.test.tsx 가 이 부품을 그대로 그려 확인한다.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CallRecordingsCard, RECORDINGS_OPEN_KEY, SEARCH_DEBOUNCE_MS } from "./CallRecordingsCard";
import { APP_CALL_RECORDING_ENDPOINTS, ERP_CALL_RECORDING_ENDPOINTS } from "./endpoints";
import type { AutocallSelectProps } from "../settings/types";
import type { CallRecordingList, CallRecordingRow } from "../rules/recordings";

let container: HTMLDivElement;
let root: Root;

const LIST: CallRecordingList = {
  date: "2026-12-11",
  rows: [
    {
      attemptId: "att/1",
      at: "2026-12-11T01:42:00.000Z",
      companyName: "가나상사",
      phoneLast4: "1234",
      userId: "illua:u1",
      userName: "김리플",
      result: "가망",
      talkSec: 75,
      state: "ready",
      fileName: "a.m4a",
      size: 1000,
    },
    {
      attemptId: "att-2",
      at: "2026-12-11T02:00:00.000Z",
      companyName: "다라상사",
      phoneLast4: "5678",
      userId: "illua:u2",
      userName: "박리플",
      result: null,
      talkSec: 0,
      state: "missing",
      fileName: null,
      size: null,
    },
  ],
  users: [
    { userId: "illua:u1", userName: "김리플", count: 1 },
    { userId: "illua:u2", userName: "박리플", count: 1 },
  ],
  results: ["가망"],
  truncated: false,
  search: null,
  from: null,
};

function installFetch(): string[] {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response(JSON.stringify({ success: true, data: LIST }), { status: 200 });
    }),
  );
  return urls;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.removeItem(RECORDINGS_OPEN_KEY);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await React.act(async () => root.unmount());
  container.remove();
  window.localStorage.removeItem(RECORDINGS_OPEN_KEY);
  vi.unstubAllGlobals();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

async function flush() {
  await React.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

function buttonByText(text: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll("button")].find((b) => b.textContent === text);
}

async function mountOpen(node: React.ReactElement) {
  await React.act(async () => root.render(node));
  await flush();
  const toggle = buttonByText("펼치기");
  expect(toggle?.getAttribute("aria-expanded")).toBe("false");
  await React.act(async () => toggle?.click());
  await flush();
}

describe("통화 녹음 카드 — 앱 주소로 부른다", () => {
  it("접힌 동안은 읽지 않고, 펼치면 일루아 주소로 목록을 읽는다", async () => {
    const urls = installFetch();
    await React.act(async () => root.render(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />));
    await flush();
    expect(urls).toHaveLength(0);

    await React.act(async () => buttonByText("펼치기")?.click());
    await flush();
    expect(urls).toEqual(["/api/primary-autocall/recordings"]);
    expect(container.textContent).toContain("가나상사");
    expect(container.textContent).toContain("…1234");
    expect(container.textContent).toContain("1분 15초");
    expect(container.textContent).toContain("업무폰에서 못 찾음");
    expect(window.localStorage.getItem(RECORDINGS_OPEN_KEY)).toBe("1");
  });

  it("재생·내려받기는 일루아 녹음 파일 주소를 쓴다(번호는 주소용으로 바꾼다)", async () => {
    installFetch();
    await mountOpen(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />);

    const download = container.querySelector<HTMLAnchorElement>("a[download]");
    expect(download?.getAttribute("href")).toBe("/api/primary-autocall/recordings/att%2F1/audio?dl=1");

    await React.act(async () => buttonByText("재생")?.click());
    const audio = container.querySelector<HTMLAudioElement>("audio[data-call-recording]");
    expect(audio?.getAttribute("src")).toBe("/api/primary-autocall/recordings/att%2F1/audio");
    expect(buttonByText("닫기")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("담당을 고르면 그 담당으로 다시 읽는다(기본 고르기 칸)", async () => {
    const urls = installFetch();
    await mountOpen(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />);

    const select = container.querySelector<HTMLSelectElement>('select[aria-label="담당"]');
    expect(select?.tagName).toBe("SELECT");
    // 숨긴 이름표가 같은 칸을 가리킨다 — aria-label 을 모르는 앱 고르기 칸도 이름을 얻는다.
    const label = [...container.querySelectorAll("label")].find((l) => l.textContent === "담당");
    expect(label?.htmlFor).toBe(select?.id);
    expect(select?.className).toContain("border-wedly-bd");

    await React.act(async () => {
      if (!select) return;
      select.value = "illua:u2";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();
    expect(urls.at(-1)).toBe("/api/primary-autocall/recordings?userId=illua%3Au2");
  });
});

/** 주소에 `fail` 조건이 맞으면 500, 아니면 목록을 준다. */
function installFetchFailing(fail: (url: string) => boolean): string[] {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (fail(url)) {
        return new Response(JSON.stringify({ success: false, error: { code: "X", message: "잠시 문제가 있습니다." } }), {
          status: 500,
        });
      }
      return new Response(JSON.stringify({ success: true, data: LIST }), { status: 200 });
    }),
  );
  return urls;
}

describe("통화 녹음 카드 — 읽기 실패", () => {
  it("담당을 고른 뒤 읽기가 실패해도 담당 칸이 남아 「전체」로 되돌릴 수 있다", async () => {
    const urls = installFetchFailing((u) => u.includes("userId="));
    await mountOpen(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />);

    const pick = async (value: string) => {
      const select = container.querySelector<HTMLSelectElement>('select[aria-label="담당"]');
      expect(select?.tagName).toBe("SELECT");
      await React.act(async () => {
        if (!select) return;
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await flush();
    };

    await pick("illua:u2");
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("잠시 문제가 있습니다.");
    expect(container.querySelector("table")).toBeNull(); // 실패한 거르기의 옛 표는 걷는다
    // 담당 칸이 남고 고른 값도 그대로다.
    expect(container.querySelector<HTMLSelectElement>('select[aria-label="담당"]')?.value).toBe("illua:u2");

    await pick("");
    expect(urls.at(-1)).toBe("/api/primary-autocall/recordings");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain("가나상사");
  });

  it("주소가 바뀌면 옛 주소 목록을 새 것으로 보지 않는다 — 새 주소가 실패하면 옛 표를 걷는다", async () => {
    const urls = installFetchFailing((u) => u.startsWith("/api/primary-autocall/"));
    await mountOpen(<CallRecordingsCard endpoints={ERP_CALL_RECORDING_ENDPOINTS} />);
    expect(container.textContent).toContain("가나상사");

    await React.act(async () => root.render(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />));
    await flush();
    expect(urls.at(-1)).toBe("/api/primary-autocall/recordings");
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("잠시 문제가 있습니다.");
    expect(container.querySelector("table")).toBeNull();
  });
});

describe("통화 녹음 카드 — 고르기 칸 자리", () => {
  it("앱 고르기 칸에 aria-label·id·controlClassName 을 넘긴다", async () => {
    installFetch();
    const seen: AutocallSelectProps[] = [];
    function AppSelect(props: AutocallSelectProps) {
      seen.push(props);
      return <div data-app-select={props["aria-label"]} id={props.id} />;
    }
    await mountOpen(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} Select={AppSelect} />);

    expect(container.querySelectorAll('[data-app-select="담당"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-app-select="결과"]')).toHaveLength(1);
    const last = seen.filter((p) => p["aria-label"] === "결과").at(-1);
    // 숨긴 이름표가 앱 칸에 넘긴 id 를 가리킨다.
    const resultLabel = [...container.querySelectorAll("label")].find((l) => l.textContent === "결과");
    expect(typeof last?.id).toBe("string");
    expect(resultLabel?.htmlFor).toBe(last?.id);
    expect(last?.controlClassName).toContain("h-8");
    expect(last?.options.map((o) => o.label)).toEqual(["전체", "가망"]);
  });
});

/** 주소마다 정한 목록을 주는 가짜 응답. */
function installFetchList(listFor: (url: string) => CallRecordingList): string[] {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      return new Response(JSON.stringify({ success: true, data: listFor(url) }), { status: 200 });
    }),
  );
  return urls;
}

/** 안 받은 줄(칸 없는 옛 서버 모양)에서 시작해 필요한 값만 덮어쓴다. */
function ringRow(over: Partial<CallRecordingRow>): CallRecordingRow {
  return {
    attemptId: "att-ring",
    at: "2026-12-11T02:00:00.000Z",
    companyName: "마바상사",
    phoneLast4: "9012",
    userId: "illua:u2",
    userName: "박리플",
    result: null,
    talkSec: 0,
    state: "notConnected",
    fileName: null,
    size: null,
    ...over,
  };
}

describe("통화 녹음 카드 — 울린 시간·끝난 이유(NO.989)", () => {
  /** 줄 하나짜리 목록을 펼쳐 「통화 시간」 칸(여섯째 칸)을 돌려준다. */
  async function talkCellOf(over: Partial<CallRecordingRow>) {
    installFetchList(() => ({ ...LIST, rows: [ringRow(over)] }));
    await mountOpen(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />);
    return container.querySelectorAll<HTMLTableCellElement>("tbody td")[5];
  }

  const resultSelect = () => container.querySelector<HTMLSelectElement>('select[aria-label="결과"]');
  const resultOptions = () => [...(resultSelect()?.querySelectorAll("option") ?? [])];

  it("안 받은 줄은 「통화 시간」 칸에 끝난 이유와 울린 시간을 보인다", async () => {
    const cell = await talkCellOf({ talkSec: 0, ringSec: 14, endReason: "rejected" });
    expect(cell?.textContent).toBe("거절 · 14초 울림");
    expect(cell?.getAttribute("title")).toBe(null);
  });

  it("받은 줄은 통화 시간 그대로고, 울린 시간은 title 로 단다", async () => {
    const cell = await talkCellOf({ talkSec: 95, ringSec: 12, state: "ready" });
    expect(cell?.textContent).toBe("1분 35초");
    expect(cell?.getAttribute("title")).toBe("12초 울린 뒤 받음");
  });

  it("옛 서버 줄(ringSec·endReason 칸 없음)은 지금처럼 「0초」", async () => {
    const cell = await talkCellOf({ talkSec: 0 });
    expect(cell?.textContent).toBe("0초");
    expect(cell?.getAttribute("title")).toBe(null);
  });

  it("끝난 이유가 비었어도 울린 시간이 있으면 「N초 울림」", async () => {
    const cell = await talkCellOf({ talkSec: 0, ringSec: 20, endReason: null });
    expect(cell?.textContent).toBe("20초 울림");
  });

  // 운영 2026-12-08~11 에 2건 — 받자마자 끊겨 통화 시간이 0초인 받은 통화(서버는 끝난 이유를 안 싣는다).
  it("받았는데 통화 0초인 줄은 「0초」 그대로고, 울린 시간은 title 로 단다", async () => {
    const cell = await talkCellOf({ talkSec: 0, ringSec: 12, state: "none" });
    expect(cell?.textContent).toBe("0초");
    expect(cell?.getAttribute("title")).toBe("12초 울린 뒤 받음");
  });

  it("녹음 장부가 있는 안 받은 줄도 서버가 실은 끝난 이유로 보인다", async () => {
    const cell = await talkCellOf({ talkSec: 0, ringSec: 9, endReason: "busy", state: "missing" });
    expect(cell?.textContent).toBe("통화 중 · 9초 울림");
  });

  it("끝난 이유 선택지 건수는 1,000 넘으면 쉼표를 찍는다", async () => {
    installFetchList(() => ({ ...LIST, endReasons: [{ reason: "no-answer", count: 1200 }] }));
    await mountOpen(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />);
    expect(resultOptions().map((o) => o.textContent)).toContain("끝난 이유 · 끝까지 안 받음 · 1,200건");
  });

  it("「결과」 선택지 뒤에 끝난 이유가 정해진 순서로 붙는다", async () => {
    installFetchList(() => ({
      ...LIST,
      endReasons: [
        { reason: "rejected", count: 7 },
        { reason: "no-answer", count: 18 },
      ],
    }));
    await mountOpen(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />);

    expect(resultOptions().map((o) => o.textContent)).toEqual([
      "전체",
      "가망",
      "끝난 이유 · 끝까지 안 받음 · 18건",
      "끝난 이유 · 상대 거절 · 7건",
    ]);
    expect(resultOptions().map((o) => o.value)).toEqual(["", "가망", "end:no-answer", "end:rejected"]);
  });

  it("고른 끝난 이유가 새 목록에 없어도 이름으로 남고, 값은 result 로 보낸다(0건은 뺀다)", async () => {
    const urls = installFetchList((url) => ({
      ...LIST,
      endReasons: [
        ...(url.includes("result=") ? [] : [{ reason: "busy" as const, count: 1 }]),
        { reason: "rejected", count: 7 },
        { reason: "lost", count: 0 },
      ],
    }));
    await mountOpen(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />);

    await React.act(async () => {
      const select = resultSelect();
      if (!select) return;
      select.value = "end:busy";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();

    expect(urls.at(-1)).toBe("/api/primary-autocall/recordings?result=end%3Abusy");
    expect(resultSelect()?.value).toBe("end:busy");
    expect(resultOptions().map((o) => o.textContent)).toEqual([
      "전체",
      "끝난 이유 · 통화 중",
      "가망",
      "끝난 이유 · 상대 거절 · 7건",
    ]);
  });
});

describe("통화 녹음 카드 — 오토콜 밖 업무폰 통화(NO.1069)", () => {
  async function companyCellOf(over: Partial<CallRecordingRow>) {
    installFetchList(() => ({ ...LIST, rows: [ringRow(over)] }));
    await mountOpen(<CallRecordingsCard endpoints={ERP_CALL_RECORDING_ENDPOINTS} />);
    return container.querySelectorAll<HTMLTableCellElement>("tbody td")[1]?.textContent;
  }

  it("받은 전화를 업체 이름 옆에 적는다", async () => {
    expect(await companyCellOf({ companyName: "가나상사", direction: "in" })).toBe("가나상사 받은 전화");
  });

  it("직접 건 전화도 구분해 적고, 업체를 모르면 모른다고 적는다", async () => {
    expect(await companyCellOf({ companyName: "", direction: "out" })).toBe("(업체 이름 없음) 직접 건 전화");
  });

  it("오토콜로 건 통화(칸 없음)는 업체 이름만 보인다", async () => {
    expect(await companyCellOf({ companyName: "가나상사" })).toBe("가나상사");
  });
});

describe("통화 녹음 카드 — 종료 주체(NO.976)", () => {
  /** 줄 하나짜리 목록을 펼친다. 칸 순서: 시각·업체·번호·담당·결과·통화 시간[5]·종료 주체[6]·녹음[7] */
  async function cellsOf(over: Partial<CallRecordingRow>) {
    installFetchList(() => ({ ...LIST, rows: [ringRow({ talkSec: 95, state: "ready", ...over })] }));
    await mountOpen(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />);
    const cells = container.querySelectorAll<HTMLTableCellElement>("tbody td");
    return { talk: cells[5], ended: cells[6] };
  }

  const staffBox = () =>
    [...container.querySelectorAll("label")]
      .find((l) => l.textContent === "영업자 선끊기만 보기")
      ?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  const hasBox = () =>
    [...container.querySelectorAll("label")]
      .find((l) => l.textContent === "녹음 있는 통화만")
      ?.querySelector<HTMLInputElement>('input[type="checkbox"]');

  async function click(el: HTMLElement | null | undefined) {
    expect(el?.tagName).toBe("INPUT"); // 체크박스만 누른다
    await React.act(async () => el?.click());
    await flush();
  }

  it("머리 글 — 「통화 시간」과 「녹음」 사이에 「종료 주체」(왼쪽 정렬), 표 최소 폭 820px", async () => {
    await cellsOf({ endedBy: "customer" });
    const heads = [...container.querySelectorAll("thead th")];
    expect(heads.map((th) => th.textContent)).toEqual(["시각", "업체", "번호", "담당", "결과", "통화 시간", "종료 주체", "녹음"]);
    expect(heads[6]?.className).toContain("text-left");
    expect(container.querySelector("table")?.className).toContain("min-w-[820px]");
  });

  it("옛 서버 줄(칸 없음)은 「—」(흐린 글자)이고 「짧은 통화」가 없다", async () => {
    const { talk, ended } = await cellsOf({ talkSec: 0 });
    expect(ended?.textContent).toBe("—");
    expect(ended?.querySelector("span")?.className).toContain("text-wedly-muted");
    expect(talk?.textContent).toBe("0초");
    expect(container.textContent).not.toContain("짧은 통화");
  });

  it.each([
    ["staff", "영업자 선끊기"],
    ["customer", "고객 종료"],
    ["erp-stop", "ERP 멈춤"],
    ["unknown", "—"],
    ["", "—"],
  ])("endedBy=%j 는 「%s」", async (endedBy, label) => {
    const { ended } = await cellsOf({ endedBy });
    expect(ended?.textContent).toBe(label);
  });

  it("영업자 선끊기 줄만 딱지로 눈에 띄고, 나머지는 보통 글자", async () => {
    const staff = await cellsOf({ endedBy: "staff" });
    expect(staff.ended?.querySelector("span.rounded-full")?.textContent).toBe("영업자 선끊기");
  });

  it("고객 종료 줄에는 딱지가 없다", async () => {
    const { ended } = await cellsOf({ endedBy: "customer" });
    expect(ended?.textContent).toBe("고객 종료");
    expect(ended?.querySelector("span")).toBeNull();
  });

  it.each([
    [0, "0초 짧은 통화"],
    [10, "10초 짧은 통화"],
    [11, "11초"],
  ])("endedBy 칸이 있는 %i초 통화의 시간 칸은 「%s」", async (talkSec, text) => {
    const { talk } = await cellsOf({ endedBy: "customer", talkSec });
    expect(talk?.textContent).toBe(text);
  });

  it("「짧은 통화」는 글자 크기 hint·옅은 톤·줄 바꿈 없음", async () => {
    const { talk } = await cellsOf({ endedBy: "", talkSec: 3 });
    const mark = [...(talk?.querySelectorAll("span") ?? [])].find((s) => s.textContent === "짧은 통화");
    expect(mark?.className).toContain("text-wedly-hint");
    expect(mark?.className).toContain("text-wedly-muted");
    expect(mark?.className).toContain("whitespace-nowrap");
  });

  it("체크박스를 켜면 주소에 endedBy=staff 가 결과·has 다음에 실리고, 끄면 빠진다", async () => {
    const urls = installFetchList(() => LIST);
    await mountOpen(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />);
    expect(staffBox()?.checked).toBe(false);
    expect(urls.at(-1)).toBe("/api/primary-autocall/recordings");

    await click(staffBox());
    expect(urls.at(-1)).toBe("/api/primary-autocall/recordings?endedBy=staff");

    await React.act(async () => {
      const select = container.querySelector<HTMLSelectElement>('select[aria-label="결과"]');
      if (!select) return;
      select.value = "가망";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();
    await click(hasBox());
    expect(urls.at(-1)).toBe("/api/primary-autocall/recordings?result=%EA%B0%80%EB%A7%9D&has=1&endedBy=staff");

    await click(staffBox());
    expect(urls.at(-1)).toBe("/api/primary-autocall/recordings?result=%EA%B0%80%EB%A7%9D&has=1");
  });

  /** 빈 목록 글 — 영업자 거르기를 켤지·찾기를 할지 */
  async function emptyTextFor(opts: { staffOnly: boolean; search: boolean }) {
    installFetchList((url) => ({
      ...LIST,
      rows: [],
      search: url.includes("q=") ? "가나" : null,
      from: url.includes("q=") ? "2026-09-13" : null,
    }));
    await mountOpen(<CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} />);
    if (opts.staffOnly) await click(staffBox());
    if (opts.search) {
      const input = container.querySelector<HTMLInputElement>('input[type="search"]');
      await React.act(async () => {
        if (!input) return;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "가나");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await React.act(async () => {
        await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 50));
      });
      await flush();
    }
    return [...container.querySelectorAll("p")].map((p) => p.textContent).filter((t) => t?.includes("없습니다"));
  }

  it.each([
    [{ staffOnly: false, search: false }, "이 날 끝난 통화가 없습니다."],
    [{ staffOnly: false, search: true }, "최근 90일에 「가나」 통화가 없습니다."],
    [{ staffOnly: true, search: false }, "이 날 영업자가 먼저 끊은 통화가 없습니다."],
    [{ staffOnly: true, search: true }, "최근 90일에 「가나」 통화 중 영업자가 먼저 끊은 통화가 없습니다."],
  ])("빈 목록 글 %j", async (opts, text) => {
    expect(await emptyTextFor(opts)).toEqual([text]);
  });
});

describe("녹음 주소 묶음", () => {
  it("ERP 는 안쪽 주소, 일루아는 자기 연결 통로", () => {
    expect(ERP_CALL_RECORDING_ENDPOINTS.list).toBe("/api/autocall/recordings");
    expect(ERP_CALL_RECORDING_ENDPOINTS.audio("a b", false)).toBe("/api/autocall/recordings/a%20b/audio");
    expect(ERP_CALL_RECORDING_ENDPOINTS.audio("a b", true)).toBe("/api/autocall/recordings/a%20b/audio?dl=1");
    expect(APP_CALL_RECORDING_ENDPOINTS.list).toBe("/api/primary-autocall/recordings");
    expect(APP_CALL_RECORDING_ENDPOINTS.audio("x", true)).toBe("/api/primary-autocall/recordings/x/audio?dl=1");
  });

  it("결과 고치기 주소(0.9.14) — 번호는 주소용으로 바꾸고 파일 주소 앞까지만", () => {
    expect(ERP_CALL_RECORDING_ENDPOINTS.result?.("a b/c")).toBe("/api/autocall/recordings/a%20b%2Fc");
    expect(APP_CALL_RECORDING_ENDPOINTS.result?.("att/1")).toBe("/api/primary-autocall/recordings/att%2F1");
  });
});
