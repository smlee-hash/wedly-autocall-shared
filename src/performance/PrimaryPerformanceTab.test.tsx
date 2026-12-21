// @vitest-environment jsdom
// NO.965 「성과」 탭 — 탭 전체 시험: 받아오기(성공·실패·다시 시도)·기간·영업자·거르기·영업자 펼침·진행 기록 창·주별 설명.
// 날짜는 2026-12-15(화, 한국 시간)로 고정하고, 서버 응답은 가짜 fetch 로 대신한다.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawerMeta, type PerformanceDrawerProps } from "./PerformanceBoard";
import { VISIT_REP_UNKNOWN, type VisitPerformanceData, type VisitPerformanceRow } from "./types";
import PrimaryPerformanceTab from "./PrimaryPerformanceTab";
import { blur, byText, click, FakeSelect, focus, hover, keydown, mount, rowOf, settle, stubClientWidth, type Mounted } from "./perf-test-utils";

// 진행 기록 창은 앱(ERP)이 넘기는 부품이라 받은 값만 보여 주는 가짜로 대신한다.
// data-mount 는 창이 새로 만들어질 때마다 늘어나는 번호 — 다른 업체로 바꿔 열 때 창 안 상태(댓글·불러오는 중)가 새로 시작되는지 본다.
let mounts = 0;
function FakeDrawer(props: PerformanceDrawerProps) {
  const [mountNo] = useState(() => ++mounts);
  return (
    <div
      data-drawer={props.row.id}
      data-mount={String(mountNo)}
      data-address={props.row.businessAddress}
      data-linked={String(props.row.visitLinked)}
      data-footnote={props.footnote}
      data-variant="side"
      data-meta={props.meta}
    >
      <span>{props.row.companyName}</span>
      <button type="button" onClick={props.onClose}>
        창 닫기
      </button>
    </div>
  );
}

const ENDPOINT = "/api/test/performance";

/** 앱이 쓰는 모양 그대로 — 주소·고르기 칸(CustomSelect 흉내)·진행 기록 창을 넘긴다 */
function Tab({ refreshKey }: { refreshKey?: number }) {
  return <PrimaryPerformanceTab endpoint={ENDPOINT} refreshKey={refreshKey} Select={FakeSelect} renderDrawer={(p) => <FakeDrawer {...p} />} />;
}

// 계약 줄(c1·c3·c5)의 계약일은 방문접수일과 같은 날로 둔다 — 계약일 기준으로 바뀐 뒤에도 기간별 숫자·표 순서가 기존 시험 그대로 나오게(NO.1001).
const ROWS = [
  rowOf("c1", { companyName: "가나다상회", rep: "장윤출", visitDay: "2026-12-15", lookupDone: true, contract: "fund", contractDay: "2026-12-15", businessAddress: "서울시 강남구", visitLinked: true }),
  rowOf("c2", { companyName: "나라식품", rep: "장윤출", visitDay: "2026-12-14", lookupDone: true }),
  rowOf("c3", { companyName: "다온물산", rep: "장윤출", visitDay: "2026-12-02", lookupDone: true, contract: "cert", contractDay: "2026-12-02", visitLinked: false }),
  rowOf("c4", { companyName: "라온테크", rep: "장윤출", visitDay: "2026-12-01" }),
  rowOf("c5", { companyName: "마루상사", rep: "서민석", visitDay: "2026-12-10", lookupDone: true, contract: "fund", contractDay: "2026-12-10" }),
  rowOf("c6", { companyName: "바다유통", rep: "서민석", visitDay: "2026-11-20" }),
  rowOf("c7", { companyName: "사랑마트", rep: VISIT_REP_UNKNOWN, visitDay: "2026-11-05", lookupDone: true }),
  rowOf("c8", { companyName: "아침농장", rep: VISIT_REP_UNKNOWN, visitDay: "" }),
];

function dataOf(over: Partial<VisitPerformanceData> = {}): VisitPerformanceData {
  return { rows: ROWS, generatedAt: "2026-12-15T03:00:00.000Z", contractIndexBuiltAt: "2026-12-15T02:00:00.000Z", ...over };
}

const fetchMock = vi.fn();
const okResponse = (data: VisitPerformanceData) =>
  new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { "content-type": "application/json" } });
const failResponse = () =>
  new Response(JSON.stringify({ success: false, error: { code: "INTERNAL", message: "서버 오류" } }), { status: 500, headers: { "content-type": "application/json" } });

let view: Mounted | null = null;
let restoreWidth: (() => void) | null = null;
const scrollSpy = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T03:00:00Z"));
  fetchMock.mockReset();
  scrollSpy.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, writable: true, value: scrollSpy });
  restoreWidth = stubClientWidth(900);
});
afterEach(() => {
  view?.unmount();
  view = null;
  restoreWidth?.();
  restoreWidth = null;
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function open(data: VisitPerformanceData = dataOf()): Promise<Mounted> {
  fetchMock.mockResolvedValue(okResponse(data));
  view = mount(<Tab />);
  await settle();
  return view;
}

function root(): HTMLElement {
  if (!view) throw new Error("화면이 아직 그려지지 않았습니다");
  return view.container;
}
function section(title: string): HTMLElement {
  const heading = [...root().querySelectorAll("h2")].find((h) => h.textContent === title);
  const region = heading?.closest<HTMLElement>('[role="region"]');
  if (!region) throw new Error(`「${title}」 구역을 찾지 못했습니다`);
  return region;
}
function kpi(kind: "all" | "lookup" | "contract"): string {
  return root().querySelector(`[data-kpi="${kind}"]`)?.textContent ?? "(없음)";
}
function tableIds(scope: ParentNode): string[] {
  return [...scope.querySelectorAll("tr[data-row-id]")].map((tr) => tr.getAttribute("data-row-id") ?? "");
}
function shownCount(): string {
  return /(\d+)곳 표시/.exec(section("방문접수 업체").textContent ?? "")?.[1] ?? "(없음)";
}
function period(label: string): void {
  click(byText(root(), 'div[role="group"] button', label));
}
function pickRep(name: string): void {
  click(root().querySelector('button[aria-label="영업자"]'));
  const option = [...document.body.querySelectorAll('li[role="option"]')].find((li) => li.textContent === name);
  click(option ?? null);
}

describe("받아오기", () => {
  it("읽는 동안 「불러오는 중」, 받으면 성과 화면을 그린다(앱이 넘긴 주소로 한 번)", async () => {
    fetchMock.mockResolvedValue(okResponse(dataOf()));
    view = mount(<Tab />);
    expect(root().querySelector('[role="status"]')?.textContent).toContain("성과를 불러오는 중입니다");
    expect(root().querySelector("[data-kpi]")).toBeNull();
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(ENDPOINT);
    expect(root().textContent).not.toContain("성과를 불러오는 중입니다");
    expect(kpi("all")).toBe("방문접수8건기준이 되는 수");
  });

  it("서버가 실패로 답하면 「성과를 불러오지 못했습니다」와 「다시 시도」, 누르면 다시 읽어 화면을 그린다", async () => {
    fetchMock.mockResolvedValueOnce(failResponse());
    view = mount(<Tab />);
    await settle();
    expect(root().querySelector('[role="alert"]')?.textContent).toContain("성과를 불러오지 못했습니다");
    expect(root().querySelector("[data-kpi]")).toBeNull();

    fetchMock.mockResolvedValueOnce(okResponse(dataOf()));
    expect(byText(root(), "button", "다시 시도").classList.contains("cursor-pointer")).toBe(true);
    click(byText(root(), "button", "다시 시도"));
    expect(root().querySelector('[role="status"]')?.textContent).toContain("성과를 불러오는 중입니다");
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(root().querySelector('[role="alert"]')).toBeNull();
    expect(kpi("all")).toBe("방문접수8건기준이 되는 수");
  });

  it("통신이 끊기거나(예외) 응답 모양이 틀려도 같은 실패 화면이다", async () => {
    fetchMock.mockRejectedValueOnce(new Error("network down"));
    view = mount(<Tab />);
    await settle();
    expect(root().querySelector('[role="alert"]')?.textContent).toContain("성과를 불러오지 못했습니다");

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { nothing: 1 } }), { status: 200 }));
    click(byText(root(), "button", "다시 시도"));
    await settle();
    expect(root().querySelector('[role="alert"]')?.textContent).toContain("성과를 불러오지 못했습니다");
  });

  it("탭을 다시 보이면(refreshKey 가 바뀌면) 「불러오는 중」 없이 숫자만 새로 읽고, 고른 기간·거르기·펼침은 그대로다", async () => {
    fetchMock.mockResolvedValue(okResponse(dataOf()));
    view = mount(<Tab refreshKey={1} />);
    await settle();
    period("지난달");
    click(byText(section("방문접수 업체"), "button[aria-pressed]", "조회 완료"));
    click(section("영업자별 성과").querySelector('button[data-rep="서민석"]'));
    expect(kpi("all")).toBe("방문접수2건기준이 되는 수");

    // 오토콜 대상 탭에서 일하는 사이 지난달 방문접수가 한 곳 늘었다
    const more = [...ROWS, rowOf("c9", { companyName: "자람건설", rep: "서민석", visitDay: "2026-11-18", lookupDone: true })];
    fetchMock.mockResolvedValue(okResponse(dataOf({ rows: more })));
    view.render(<Tab refreshKey={2} />);
    expect(root().querySelector('[data-perf-state="loading"]')).toBeNull();
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(kpi("all")).toBe("방문접수3건기준이 되는 수");
    expect(byText(root(), 'div[role="group"] button', "지난달").getAttribute("aria-pressed")).toBe("true");
    expect(byText(section("방문접수 업체"), "button[aria-pressed]", "조회 완료").getAttribute("aria-pressed")).toBe("true");
    expect(section("영업자별 성과").querySelector('button[data-rep="서민석"]')?.getAttribute("aria-expanded")).toBe("true");
    // 표는 「지난달 + 조회 완료」 그대로 — 새로 늘어난 자람건설(c9)까지 보인다
    expect(tableIds(section("방문접수 업체"))).toEqual(expect.arrayContaining(["c7", "c9"]));
  });

  // NO.965 4번째 리뷰 P2 — 「오늘」을 화면이 처음 열릴 때 한 번만 정하면, 탭을 연 채 달이 바뀐 뒤 다시 읽어도 「이번 달」이 지난달로 남았다.
  it("「오늘」은 받은 자료의 만든 시각(generatedAt, 한국 날짜)을 따른다 — 다시 읽어 달이 바뀌면 「이번 달」 범위·숫자도 바뀐다", async () => {
    fetchMock.mockResolvedValue(okResponse(dataOf()));
    view = mount(<Tab refreshKey={1} />);
    await settle();
    period("이번 달");
    expect(root().textContent).toContain("12/1 ~ 12/15 · 방문접수·조회는 방문접수일, 계약은 계약일 기준");
    expect(kpi("all")).toBe("방문접수5건기준이 되는 수");

    // 탭을 연 채 해가 바뀌었다(브라우저 시계는 그대로 12/15 로 둬도 자료 시각을 따른다) — 1/2 한국 시간 오전 9시
    const jan = [...ROWS, rowOf("c9", { companyName: "자람건설", rep: "서민석", visitDay: "2027-01-02", lookupDone: true })];
    fetchMock.mockResolvedValue(okResponse(dataOf({ rows: jan, generatedAt: "2027-01-02T00:00:00.000Z" })));
    view.render(<Tab refreshKey={2} />);
    await settle();
    expect(byText(root(), 'div[role="group"] button', "이번 달").getAttribute("aria-pressed")).toBe("true");
    expect(root().textContent).toContain("1/1 ~ 1/2 · 방문접수·조회는 방문접수일, 계약은 계약일 기준");
    expect(kpi("all")).toBe("방문접수1건기준이 되는 수");
    expect(tableIds(section("방문접수 업체"))).toEqual(["c9"]);
  });

  it("자료 시각(generatedAt)이 날짜가 아니면 이 기기의 지금 시각으로 「오늘」을 정한다", async () => {
    await open(dataOf({ generatedAt: "not-a-date" }));
    period("이번 달");
    expect(root().textContent).toContain("12/1 ~ 12/15 · 방문접수·조회는 방문접수일, 계약은 계약일 기준");
  });

  it("다시 읽기가 실패하면 실패 화면으로 바꾸지 않고 옛 숫자와 고른 값을 그대로 둔다", async () => {
    fetchMock.mockResolvedValue(okResponse(dataOf()));
    view = mount(<Tab refreshKey={1} />);
    await settle();
    period("이번 달");
    fetchMock.mockResolvedValue(failResponse());
    view.render(<Tab refreshKey={2} />);
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(root().querySelector('[role="alert"]')).toBeNull();
    expect(kpi("all")).toBe("방문접수5건기준이 되는 수");
  });

  it("화면을 닫은 뒤 늦게 도착한 응답은 버린다(오류 없이)", async () => {
    let resolveLate: (r: Response) => void = () => {};
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveLate = resolve;
      }),
    );
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    view = mount(<Tab />);
    view.unmount();
    view = null;
    resolveLate(okResponse(dataOf()));
    await settle();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it("계약 목록을 아직 못 만들었으면(contractIndexBuiltAt 없음) 「진행 상태만 보고 센 값」 안내가 뜬다", async () => {
    await open(dataOf({ contractIndexBuiltAt: null }));
    const note = root().querySelector('[data-perf-note="contract-index"]');
    expect(note?.textContent).toBe("계약 목록을 아직 만들지 못해 계약 수는 진행 상태만 보고 센 값입니다. 실제 계약보다 적게 보일 수 있습니다.");
  });

  it("계약 목록이 있으면 그 안내는 없다", async () => {
    await open();
    expect(root().querySelector('[data-perf-note="contract-index"]')).toBeNull();
  });

  it("줄이 하나도 없어도 0건 화면이 깨지지 않는다", async () => {
    await open(dataOf({ rows: [] }));
    expect(kpi("all")).toBe("방문접수0건기준이 되는 수");
    expect(kpi("lookup")).toBe("조회 완료0건조회율 —");
    expect(section("방문접수 업체").textContent).toContain("조건에 맞는 업체가 없습니다.");
    // 「전체」 기준 — 영업자별은 옛 문구 그대로, 주별은 새 문구(NO.1001)
    expect(section("영업자별 성과").textContent).toContain("이 기간에 방문접수한 업체가 없습니다.");
    expect(section("조회·계약 흐름").textContent).toContain("이 기간의 영업일에 방문접수·조회·계약한 업체가 없습니다.");
  });
});

describe("숫자(기간·영업자)", () => {
  it("처음엔 「전체」 기간 합계 — 방문접수 8·조회 5·계약 3", async () => {
    await open();
    expect(kpi("all")).toBe("방문접수8건기준이 되는 수");
    // 오늘(12/15 화) 기준 어제(12/14)·오늘(12/15) 접수한 c1·c2 는 다음 영업일 종료(익익일 00시) 전이라 조회율에서 뺀다(NO.1033) — 조회 3 ÷ 방문접수 6
    expect(kpi("lookup")).toBe("조회 완료5건조회율 50.0%다음 영업일 종료 전 접수 2건 제외");
    expect(kpi("contract")).toBe("계약3건계약율 37.5%");
    // 깔때기·영업자별 성과에도 뺀 건수가 함께 뜬다(NO.1033)
    expect(section("방문접수 → 조회 → 계약").textContent).toContain("조회율은 다음 영업일 종료 전 접수 2건 제외");
    expect(section("영업자별 성과").textContent).toContain("조회율은 다음 영업일 종료 전 접수 2건 제외");
    expect(root().textContent).toContain("전체 기간");
    expect(root().textContent).not.toContain("방문접수일 기준");
    expect(shownCount()).toBe("8");
  });

  it("기간을 고르면 숫자·범위 안내·업체 표가 함께 바뀐다(이번 달·지난달·최근 4주)", async () => {
    await open();
    period("이번 달");
    expect(kpi("all")).toBe("방문접수5건기준이 되는 수");
    expect(kpi("lookup")).toBe("조회 완료4건조회율 66.7%다음 영업일 종료 전 접수 2건 제외");
    expect(kpi("contract")).toBe("계약3건계약율 60.0%");
    expect(root().textContent).toContain("12/1 ~ 12/15 · 방문접수·조회는 방문접수일, 계약은 계약일 기준");
    expect(shownCount()).toBe("5");

    period("지난달");
    expect(kpi("all")).toBe("방문접수2건기준이 되는 수");
    expect(kpi("lookup")).toBe("조회 완료1건조회율 50.0%");
    expect(kpi("contract")).toBe("계약0건계약율 0.0%");
    // 지난 기간은 다음 영업일이 다 지나 뺀 접수가 없다 — 안내도 없고 비율도 예전 그대로(NO.1033)
    expect(root().querySelector('[data-perf-note="rate-excluded"]')).toBeNull();
    expect(root().textContent).toContain("11/1 ~ 11/30 · 방문접수·조회는 방문접수일, 계약은 계약일 기준");

    period("최근 4주");
    expect(kpi("all")).toBe("방문접수6건기준이 되는 수");
    expect(kpi("lookup")).toBe("조회 완료4건조회율 50.0%다음 영업일 종료 전 접수 2건 제외");
    expect(kpi("contract")).toBe("계약3건계약율 50.0%");
    expect(root().textContent).toContain("11/18 ~ 12/15 · 방문접수·조회는 방문접수일, 계약은 계약일 기준");

    period("전체");
    expect(kpi("all")).toBe("방문접수8건기준이 되는 수");
  });

  it("기간 알약은 고른 것만 눌려 있고, 날짜 없는 줄은 기간을 고르면 빠진다", async () => {
    await open();
    period("이번 달");
    const pressed = [...root().querySelectorAll('div[role="group"] button')].map((b) => [b.textContent, b.getAttribute("aria-pressed")]);
    expect(pressed).toEqual([
      ["전체", "false"],
      ["이번 달", "true"],
      ["지난달", "false"],
      ["최근 4주", "false"],
    ]);
    expect(tableIds(section("방문접수 업체"))).not.toContain("c8");
  });

  it("영업자 목록은 「전체 영업자」 + 방문접수 많은 순 이름 + 맨 끝 「기록 없음」", async () => {
    await open();
    click(root().querySelector('button[aria-label="영업자"]'));
    const options = [...document.body.querySelectorAll('li[role="option"]')].map((li) => li.textContent);
    expect(options).toEqual(["전체 영업자", "장윤출", "서민석", VISIT_REP_UNKNOWN]);
  });

  it("영업자 고르기 칸은 고정 폭이 아니라 가장 긴 항목 폭에 맞춘다(30px 높이·8px 모서리·12.5px)", async () => {
    await open();
    const trigger = root().querySelector<HTMLElement>('button[aria-label="영업자"]');
    expect(trigger?.className).toContain("h-[30px]");
    expect(trigger?.className).toContain("rounded-lg");
    expect(trigger?.className).toContain("text-[12.5px]");
    expect(root().innerHTML).not.toContain("w-[156px]");
    // 항목 중 가장 긴 이름(「전체 영업자」)이 눈에 안 보이는 자리표에 들어 있다
    expect(root().querySelector("[data-widest]")?.getAttribute("data-widest")).toBe("전체 영업자");
  });

  it("펼친 목록은 단추 폭을 따르므로, 목록 줄(14px 굵은 글씨·좌우 12px·✓ 16px+8px)로도 가장 긴 이름 폭을 잡아 「전체 영업자」가 잘리지 않는다", async () => {
    await open();
    // 2026-12-16 배포본 캡처: 단추 글자(12.5px) 폭만 잡아 펼친 목록 첫 줄이 「전체 ...」로 잘렸다
    const menuSizer = root().querySelector<HTMLElement>("[data-widest-menu]");
    expect(menuSizer?.getAttribute("data-widest-menu")).toBe("전체 영업자");
    expect(menuSizer?.getAttribute("aria-hidden")).toBe("true");
    const cls = menuSizer?.className.split(/\s+/) ?? [];
    // 목록 줄 CustomSelect 와 같은 글자(text-sm·고른 줄은 font-bold)·같은 안쪽 여백(px-3)·✓ 자리(ml-2 + w-4 + 오른쪽 12px = 36px)·목록 테두리
    for (const c of ["invisible", "col-start-1", "row-start-1", "h-0", "whitespace-nowrap", "border", "px-3", "pr-[38px]", "text-sm", "font-bold", "before:content-[attr(data-widest-menu)]"]) {
      expect(cls).toContain(c);
    }
    // 단추와 같은 칸(겹친 격자)에 있어야 단추 폭을 넓힌다
    expect(menuSizer?.parentElement).toBe(root().querySelector("[data-widest]")?.parentElement);
  });

  it("영업자를 고르면 숫자·표가 그 사람 것만 남고, 「영업자 전체로」로 푼다. 영업자별 성과 구역은 그대로", async () => {
    await open();
    pickRep("장윤출");
    expect(kpi("all")).toBe("방문접수4건기준이 되는 수");
    expect(kpi("lookup")).toBe("조회 완료3건조회율 50.0%다음 영업일 종료 전 접수 2건 제외");
    expect(kpi("contract")).toBe("계약2건계약율 50.0%");
    expect(section("방문접수 업체").textContent).toContain("영업자: 장윤출");
    expect(tableIds(section("방문접수 업체"))).toEqual(["c1", "c2", "c3", "c4"]);
    // 다른 영업자 줄이 사라지지 않는다
    expect(section("영업자별 성과").querySelectorAll("button[data-rep]")).toHaveLength(3);

    click(byText(root(), "button", "영업자 전체로"));
    expect(kpi("all")).toBe("방문접수8건기준이 되는 수");
    expect(section("방문접수 업체").textContent).not.toContain("영업자 전체로");
  });

  it("기간과 영업자를 함께 고르면 둘 다 적용된다", async () => {
    await open();
    period("이번 달");
    pickRep("서민석");
    expect(kpi("all")).toBe("방문접수1건기준이 되는 수");
    expect(tableIds(section("방문접수 업체"))).toEqual(["c5"]);
  });

  it("영업자별 성과 구역은 기간만 따른다 — 지난달에는 서민석 1건·기록 없음 1건", async () => {
    await open();
    period("지난달");
    const names = [...section("영업자별 성과").querySelectorAll("button[data-rep]")].map((b) => b.getAttribute("data-rep"));
    expect(names).toEqual(["서민석", VISIT_REP_UNKNOWN]);
    expect(section("영업자별 성과").querySelector('button[data-rep="서민석"] [data-label="방문접수"]')?.textContent).toBe("1");
  });
});

describe("거르기(숫자 카드·깔때기·도넛·알약)", () => {
  it("숫자 카드를 누르면 업체 표가 그 조건이 되고, 표 쪽으로 부드럽게 내려간다", async () => {
    await open();
    click(root().querySelector('[data-kpi="contract"]'));
    expect(root().querySelector('[data-kpi="contract"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(tableIds(section("방문접수 업체"))).toEqual(["c1", "c5", "c3"]);
    expect(shownCount()).toBe("3");
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });

    click(root().querySelector('[data-kpi="lookup"]'));
    expect(shownCount()).toBe("5");
    click(root().querySelector('[data-kpi="all"]'));
    expect(shownCount()).toBe("8");
  });

  it("깔때기 막대를 누르면 같은 거르기가 걸리고(스크롤은 없음), 숫자 카드·알약도 함께 눌린 것으로 바뀐다", async () => {
    await open();
    click(root().querySelector('[data-funnel="lookup"]'));
    expect(shownCount()).toBe("5");
    expect(scrollSpy).not.toHaveBeenCalled();
    expect(root().querySelector('[data-kpi="lookup"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(byText(section("방문접수 업체"), "button[aria-pressed]", "조회 완료").getAttribute("aria-pressed")).toBe("true");
  });

  it("도넛 범례를 누르면 그 분야만 보이고 다시 누르면 풀린다", async () => {
    await open();
    click(root().querySelector('[data-kind="cert"]'));
    expect(tableIds(section("방문접수 업체"))).toEqual(["c3"]);
    expect(shownCount()).toBe("1");
    click(root().querySelector('[data-kind="cert"]'));
    expect(shownCount()).toBe("8");
  });

  it("표 위 알약으로 거르면 표만 줄고 위 숫자는 그대로다", async () => {
    await open();
    click(byText(section("방문접수 업체"), "button[aria-pressed]", "조회 전"));
    expect(tableIds(section("방문접수 업체"))).toEqual(["c4", "c6", "c8"]);
    expect(shownCount()).toBe("3");
    expect(kpi("all")).toBe("방문접수8건기준이 되는 수");
    click(byText(section("방문접수 업체"), "button[aria-pressed]", "자금조달"));
    expect(tableIds(section("방문접수 업체"))).toEqual(["c1", "c5"]);
  });

  it("거르기는 기간·영업자를 바꿔도 유지된다", async () => {
    await open();
    click(root().querySelector('[data-kpi="contract"]'));
    period("이번 달");
    expect(root().querySelector('[data-kpi="contract"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(tableIds(section("방문접수 업체"))).toEqual(["c1", "c5", "c3"]);
    pickRep("서민석");
    expect(tableIds(section("방문접수 업체"))).toEqual(["c5"]);
  });
});

describe("영업자 펼침", () => {
  it("이름 줄을 누르면 aria-expanded 가 바뀌고 그 영업자 업체만 줄 아래에 펼쳐진다", async () => {
    await open();
    const button = section("영업자별 성과").querySelector<HTMLButtonElement>('button[data-rep="서민석"]');
    expect(button?.getAttribute("aria-expanded")).toBe("false");
    click(button);
    expect(button?.getAttribute("aria-expanded")).toBe("true");
    const detail = document.getElementById(button?.getAttribute("aria-controls") ?? "");
    expect(tableIds(detail ?? document.body)).toEqual(["c5", "c6"]);
    expect(detail?.textContent).toContain("님이 방문접수한 업체 2곳");
    click(button);
    expect(button?.getAttribute("aria-expanded")).toBe("false");
    expect(tableIds(section("영업자별 성과"))).toEqual([]);
  });

  it("두 영업자를 동시에 펼칠 수 있다", async () => {
    await open();
    click(section("영업자별 성과").querySelector('button[data-rep="장윤출"]'));
    click(section("영업자별 성과").querySelector('button[data-rep="서민석"]'));
    expect(tableIds(section("영업자별 성과"))).toEqual(["c1", "c2", "c3", "c4", "c5", "c6"]);
  });

  it("기간을 바꿔도 펼침은 그대로이고 표만 그 기간 줄로 바뀐다", async () => {
    await open();
    click(section("영업자별 성과").querySelector('button[data-rep="서민석"]'));
    period("이번 달");
    expect(tableIds(section("영업자별 성과"))).toEqual(["c5"]);
  });
});

describe("진행 기록 창", () => {
  it("업체 표 줄을 누르면 그 업체의 번호·이름·주소·방문접수 연결 여부로 창이 열린다", async () => {
    await open();
    expect(root().querySelector("[data-drawer]")).toBeNull();
    click(section("방문접수 업체").querySelector('tr[data-row-id="c1"]'));
    const drawer = root().querySelector("[data-drawer]");
    expect(drawer?.getAttribute("data-drawer")).toBe("c1");
    expect(drawer?.textContent).toContain("가나다상회");
    expect(drawer?.getAttribute("data-address")).toBe("서울시 강남구");
    expect(drawer?.getAttribute("data-linked")).toBe("true");
    // 시안 v2 — 창 맨 아래 안내는 연결 여부와 상관없이 늘 넘긴다
    expect(drawer?.getAttribute("data-footnote")).toBe("경정청구 진행 기록은 이 창에 보이지 않습니다.");
    // 시안 v2 — 오른쪽 창, 업체 이름 아래 「영업자 X · 방문접수일 Y」
    expect(drawer?.getAttribute("data-variant")).toBe("side");
    expect(drawer?.getAttribute("data-meta")).toBe("영업자 장윤출 · 방문접수일 2026-12-15");
  });

  it("창 머리 줄(drawerMeta)은 방문접수일이 없거나 달력에 없는 날(2026-13-01)이면 「기록 없음」이다", () => {
    expect(drawerMeta({ rep: "장윤출", visitDay: "2026-12-15" })).toBe("영업자 장윤출 · 방문접수일 2026-12-15");
    expect(drawerMeta({ rep: "장윤출", visitDay: "" })).toBe("영업자 장윤출 · 방문접수일 기록 없음");
    expect(drawerMeta({ rep: "장윤출", visitDay: "2026-13-01" })).toBe("영업자 장윤출 · 방문접수일 기록 없음");
    expect(drawerMeta({ rep: "장윤출", visitDay: "2026-02-30" })).toBe("영업자 장윤출 · 방문접수일 기록 없음");
  });

  it("방문접수 연결이 없는 줄은 visitLinked=false 로 넘긴다", async () => {
    await open();
    click(section("방문접수 업체").querySelector('tr[data-row-id="c3"]'));
    expect(root().querySelector("[data-drawer]")?.getAttribute("data-linked")).toBe("false");
    expect(root().querySelector("[data-drawer]")?.getAttribute("data-footnote")).toBe("경정청구 진행 기록은 이 창에 보이지 않습니다.");
  });

  it("영업자 펼침 안쪽 줄을 눌러도 같은 창이 열린다", async () => {
    await open();
    click(section("영업자별 성과").querySelector('button[data-rep="서민석"]'));
    click(section("영업자별 성과").querySelector('tr[data-row-id="c6"]'));
    expect(root().querySelector("[data-drawer]")?.getAttribute("data-drawer")).toBe("c6");
  });

  // NO.965 4번째 리뷰 P2 — 창이 열린 채 다른 업체를 열면 앞 업체의 기록·불러오기 상태가 남아 잠깐 남의 기록이 보였다.
  it("창이 열린 채 다른 업체를 누르면 창을 새로 만든다 — 앞 업체의 창 안 상태가 이어지지 않는다", async () => {
    await open();
    click(section("방문접수 업체").querySelector('tr[data-row-id="c1"]'));
    const first = root().querySelector("[data-drawer]")?.getAttribute("data-mount");
    click(section("방문접수 업체").querySelector('tr[data-row-id="c2"]'));
    const drawers = root().querySelectorAll("[data-drawer]");
    expect(drawers).toHaveLength(1);
    expect(drawers[0].getAttribute("data-drawer")).toBe("c2");
    expect(drawers[0].textContent).toContain("나라식품");
    expect(drawers[0].getAttribute("data-mount")).not.toBe(first);
  });

  it("창을 닫으면 사라지고 누르던 줄로 키보드 초점이 돌아온다", async () => {
    await open();
    const tr = section("방문접수 업체").querySelector<HTMLElement>('tr[data-row-id="c2"]');
    click(tr);
    click(byText(root(), "button", "창 닫기"));
    expect(root().querySelector("[data-drawer]")).toBeNull();
    expect(document.activeElement).toBe(tr);
  });
});

describe("주별 조회·계약 흐름(탭 안에서)", () => {
  it("전체 기간에서도 방문접수가 있는 주만 칸이 있다(사이의 빈 주 11/09·11/23 은 없고, 「선을 끊습니다」 안내 글도 없다)", async () => {
    await open();
    const weeks = [...root().querySelectorAll("g[data-slot]")].map((g) => g.getAttribute("data-slot"));
    expect(weeks).toEqual(["2026-11-02", "2026-11-16", "2026-11-30", "2026-12-07", "2026-12-14"]);
    expect(root().querySelector('g[data-slot="2026-11-09"]')).toBeNull();
    expect(root().querySelector('g[data-slot="2026-11-23"]')).toBeNull();
    hover(root().querySelector<SVGGElement>('g[data-slot="2026-11-02"]'));
    const lines = [...root().querySelectorAll("[data-chart-tip] > div")].map((d) => d.textContent);
    // 전체 기간: 날짜 없는 c8(방문1·미조회) + c7(11/05, 조회1) → 누적 조회율 1 ÷ 2 = 50.0%
    expect(lines).toEqual(["11/2 주", "방문접수1건", "조회 완료1건", "계약0건", "누적 조회율50.0%"]);
    expect(root().querySelector('[data-point="2026-11-02"] [data-mark="rate"]')?.tagName).toBe("circle");
    expect(section("조회·계약 흐름").textContent).not.toContain("선을 끊습니다");
  });

  it("마우스·키보드 초점으로 그 주의 숫자 설명이 뜬다(12/7 주 = 마루상사 1건)", async () => {
    await open();
    const week = root().querySelector<SVGGElement>('g[data-slot="2026-12-07"]');
    focus(week);
    // 12/7 주까지 누적: c8·c7·c6·c4·c3·c5 (6건 중 3건 조회 = 50.0%)
    expect([...root().querySelectorAll("[data-chart-tip] > div")].map((d) => d.textContent)).toEqual(["12/7 주", "방문접수1건", "조회 완료1건", "계약1건", "누적 조회율50.0%"]);
    blur(week);
    expect(root().querySelector("[data-chart-tip]")).toBeNull();
  });

  it("영업자를 고르면 주별 차트도 그 영업자 줄로 바뀐다", async () => {
    await open();
    pickRep("서민석");
    const week = root().querySelector<SVGGElement>('g[data-slot="2026-12-07"]');
    hover(week);
    expect(root().querySelector("[data-chart-tip]")?.textContent).toContain("방문접수1건");
    // 서민석은 11/16 주(바다유통)부터라 11/2 주 칸이 없다
    expect(root().querySelector('g[data-slot="2026-11-02"]')).toBeNull();
    expect(root().querySelector('g[data-slot="2026-11-16"]')?.getAttribute("data-slot")).toBe("2026-11-16");
    expect([...root().querySelectorAll("g[data-slot]")].map((g) => g.getAttribute("data-slot"))).toEqual(["2026-11-16", "2026-12-07"]);
  });

  it("이번 달만 보면 주 칸은 세 개(11/30·12/07·12/14 주)이고 마지막이 이번 주", async () => {
    await open();
    period("이번 달");
    const weeks = [...root().querySelectorAll("g[data-slot]")].map((g) => g.getAttribute("data-slot"));
    expect(weeks).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
    hover(root().querySelector('g[data-slot="2026-12-14"]'));
    expect(root().querySelector("[data-chart-tip]")?.textContent).toContain("12/14 주 · 이번 주");
  });
});

// 조회·계약 흐름 차트의 묶는 단위 탭(일별·주별·월별) — 처음엔 주별, 탭을 누르면 칸이 날짜·달 1일로 바뀐다.
describe("조회·계약 흐름 묶는 단위 탭(탭 안에서)", () => {
  function grainTabs(): HTMLButtonElement[] {
    return [...section("조회·계약 흐름").querySelectorAll<HTMLButtonElement>('[role="tablist"] [role="tab"]')];
  }
  function grainTab(label: string): HTMLButtonElement {
    return byText<HTMLButtonElement>(section("조회·계약 흐름"), '[role="tablist"] [role="tab"]', label);
  }
  function slots(): string[] {
    return [...root().querySelectorAll("g[data-slot]")].map((g) => g.getAttribute("data-slot") ?? "");
  }
  function tip(slot: string): string[] {
    hover(root().querySelector(`g[data-slot="${slot}"]`));
    return [...root().querySelectorAll("[data-chart-tip] > div")].map((d) => d.textContent ?? "");
  }

  it("처음엔 「주별」 탭이 선택돼 있고 칸은 주 월요일이다", async () => {
    await open();
    expect(grainTabs().map((b) => b.textContent)).toEqual(["일별", "주별", "월별"]);
    expect(grainTabs().map((b) => b.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    expect(slots()).toEqual(["2026-11-02", "2026-11-16", "2026-11-30", "2026-12-07", "2026-12-14"]);
  });

  it("「일별」을 누르면 칸이 방문접수·계약이 있는 날짜들로 바뀌고 오늘(12/15)이 현재다", async () => {
    await open();
    click(grainTab("일별"));
    expect(grainTabs().map((b) => b.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(slots()).toEqual(["2026-11-05", "2026-11-20", "2026-12-01", "2026-12-02", "2026-12-10", "2026-12-14", "2026-12-15"]);
    // 오늘(12/15)까지 누적 조회율: c1·c2 제외, c3~c8 중 조회 3 ÷ 6 = 50.0% (상단 카드와 일치)
    expect(tip("2026-12-15")).toEqual(["12/15 · 오늘", "방문접수1건", "조회 완료1건", "계약1건", "누적 조회율50.0%"]);
    expect(tip("2026-12-14")[0]).toBe("12/14");
    expect(section("조회·계약 흐름").querySelector("svg")?.getAttribute("aria-label")).toBe("일별 조회율, 방문접수, 조회, 계약 차트");
  });

  it("「월별」을 누르면 칸이 달 1일들로 바뀌고 12월이 이번 달이다", async () => {
    await open();
    click(grainTab("월별"));
    expect(grainTabs().map((b) => b.getAttribute("aria-selected"))).toEqual(["false", "false", "true"]);
    expect(slots()).toEqual(["2026-11-01", "2026-12-01"]);
    // 12월(오늘 12/15까지 전체 누적): c1·c2 제외 3 ÷ 6 = 50.0% (상단 카드와 일치)
    expect(tip("2026-12-01")).toEqual(["12월 · 이번 달", "방문접수5건", "조회 완료4건", "계약3건", "누적 조회율50.0%"]);
    // 11월(11/30까지 누적): c8·c7·c6 중 c7 조회 → 1 ÷ 3 = 33.3%
    expect(tip("2026-11-01")).toEqual(["11월", "방문접수2건", "조회 완료1건", "계약0건", "누적 조회율33.3%"]);
  });

  it("「주별」을 다시 누르면 예전 주 칸으로 돌아오고, 단위를 바꿔도 기간·영업자 고르기는 그대로 적용된다", async () => {
    await open();
    pickRep("서민석");
    click(grainTab("일별"));
    // 서민석: 바다유통(11/20)·마루상사(12/10)
    expect(slots()).toEqual(["2026-11-20", "2026-12-10"]);
    click(grainTab("주별"));
    expect(slots()).toEqual(["2026-11-16", "2026-12-07"]);
  });

  it("단위를 바꾸면 열려 있던 설명 풍선이 닫힌다", async () => {
    await open();
    hover(root().querySelector('g[data-slot="2026-12-14"]'));
    expect(root().querySelector("[data-chart-tip] > div")?.textContent).toBe("12/14 주 · 이번 주");
    click(grainTab("월별"));
    expect(root().querySelector("[data-chart-tip]")).toBeNull();
  });

  it("탭은 화살표로 바꿀 수 있고, 그러면 칸도 따라 바뀐다", async () => {
    await open();
    keydown(grainTab("주별"), "ArrowLeft");
    expect(grainTabs().map((b) => b.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(slots()).toHaveLength(7);
    expect(document.activeElement).toBe(grainTabs()[0]);
  });
});

// NO.1001 — 기간을 고르면 방문접수·조회는 방문접수일, 계약(계약 수·자금조달·기업인증·영업자별 계약·주별 계약·표의 계약 거르기)은 계약일로 따로 거른다.
// 오늘은 2026-12-15(화). e1 은 방문접수일이 지난달·계약일이 이번 달, e3 은 계약일을 모르는 계약(빈 글자), e7 은 contractDay 칸이 아예 없는 옛 자료.
const DATED = [
  rowOf("e1", { companyName: "먼저접수", rep: "장윤출", visitDay: "2026-11-20", lookupDone: true, contract: "fund", contractDay: "2026-12-03" }),
  rowOf("e2", { companyName: "이번달계약", rep: "장윤출", visitDay: "2026-12-08", lookupDone: true, contract: "cert", contractDay: "2026-12-11" }),
  rowOf("e3", { companyName: "계약일없음", rep: "서민석", visitDay: "2026-12-09", contract: "fund", contractDay: "" }),
  rowOf("e4", { companyName: "접수만", rep: "서민석", visitDay: "2026-12-10" }),
  rowOf("e5", { companyName: "지난달계약", rep: "장윤출", visitDay: "2026-11-10", contract: "cert", contractDay: "2026-11-25" }),
  rowOf("e6", { companyName: "지난달조회", rep: "서민석", visitDay: "2026-11-12", lookupDone: true }),
  rowOf("e7", { companyName: "옛날계약", rep: "장윤출", visitDay: "2026-10-06", contract: "fund" }),
];

const BASIS = "기간을 고르면 계약은 계약일 기준으로 셉니다(방문접수일이 기간 밖인 업체도 포함). 계약율 = 이 기간 계약 수 ÷ 이 기간 방문접수 수.";
const undatedText = (n: number) => `계약일 없는 계약 ${n}건은 기간 집계에서 뺐습니다(「전체」에서는 셉니다).`;

/** 「계약 분야」 카드(숫자 카드 네 번째) 글자 */
function kinds(): string {
  return root().querySelector('[data-kpi="contract"]')?.nextElementSibling?.textContent ?? "(없음)";
}
function repCell(name: string, label: string): string {
  return section("영업자별 성과").querySelector(`button[data-rep="${name}"] [data-label="${label}"]`)?.textContent ?? "(없음)";
}
function basisNote(): HTMLElement | null {
  return root().querySelector<HTMLElement>('[data-perf-note="contract-basis"]');
}
function weekIds(): string[] {
  return [...root().querySelectorAll("g[data-slot]")].map((g) => g.getAttribute("data-slot") ?? "");
}
function tipOf(week: string): string[] {
  hover(root().querySelector(`g[data-slot="${week}"]`));
  return [...root().querySelectorAll("[data-chart-tip] > div")].map((d) => d.textContent ?? "");
}
/** 주별 차트의 주마다 말풍선 「계약N건」 숫자 */
function weekContracts(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of weekIds()) {
    const line = tipOf(w).find((l) => /^계약\d+건$/.test(l)) ?? "";
    out[w] = Number(line.replace(/\D/g, ""));
  }
  return out;
}
/** 차트 설명글 아래 「계약일을 모르는 계약 N건은 그래프에 넣지 않았습니다」 안내(NO.1012) — 없으면 null */
function chartUndatedNote(): string | null {
  return root().querySelector('[data-flow-note="undated-contract"]')?.textContent ?? null;
}
function funnelBarWidth(name: "all" | "lookup" | "contract"): string {
  return root().querySelector<HTMLElement>(`[data-funnel="${name}"] [data-funnel-bar]`)?.style.width ?? "(없음)";
}

describe("계약일 기준(NO.1001)", () => {
  it("「이번 달」 — 방문접수일은 지난달·계약일은 이번 달인 줄은 계약 숫자·영업자별 계약·주별 계약에 들어가고 방문접수 숫자에는 안 들어간다", async () => {
    await open(dataOf({ rows: DATED }));
    period("이번 달");
    // 방문접수·조회는 방문접수일 — e2·e3·e4(e1 은 11/20 접수라 빠진다), 조회는 e2 하나
    expect(kpi("all")).toBe("방문접수3건기준이 되는 수");
    expect(kpi("lookup")).toBe("조회 완료1건조회율 33.3%");
    // 계약은 계약일 — e1(12/03 자금조달)·e2(12/11 기업인증). e3(계약일 없음)·e5(11월)·e7(옛 자료)은 빠지고, 계약율 = 이 기간 계약 2 ÷ 이 기간 방문접수 3
    expect(kpi("contract")).toBe("계약2건계약율 66.7%");
    expect(kinds()).toBe("계약 분야자금조달1건기업인증1건");
    // 영업자별 — 서민석 방문접수 2·계약 0, 장윤출 방문접수 1(e2)·계약 2(e1·e2)
    expect([repCell("서민석", "방문접수"), repCell("서민석", "조회"), repCell("서민석", "계약")]).toEqual(["2", "0", "0"]);
    expect([repCell("장윤출", "방문접수"), repCell("장윤출", "조회"), repCell("장윤출", "계약")]).toEqual(["1", "1", "2"]);
    expect(repCell("장윤출", "계약율")).toBe("200.0%");
    // 주별 — 계약은 계약일이 든 주: e1(12/03)은 11/30 주(그 주 방문접수 0건), e2(12/11)·방문접수 세 곳은 12/7 주
    expect(weekIds()).toEqual(["2026-11-30", "2026-12-07"]);
    expect(tipOf("2026-11-30")).toEqual(["11/30 주", "방문접수0건", "조회 완료0건", "계약1건", "누적 조회율—"]);
    expect(root().querySelector('[data-point="2026-11-30"] [data-mark="rate"]')).toBeNull();
    expect(tipOf("2026-12-07")).toEqual(["12/7 주", "방문접수3건", "조회 완료1건", "계약1건", "누적 조회율33.3%"]);
    expect(root().querySelectorAll('[data-point="2026-12-07"] [data-mark="rate"]')).toHaveLength(1);
  });

  it("「이번 달」 — 업체 표: 전체·조회 거르기는 방문접수일 줄, 계약·자금조달·기업인증 거르기는 계약일 줄(계약일 내림차순)", async () => {
    await open(dataOf({ rows: DATED }));
    period("이번 달");
    const table = () => section("방문접수 업체");
    expect(tableIds(table())).toEqual(["e4", "e3", "e2"]);
    click(root().querySelector('[data-kpi="contract"]'));
    expect(tableIds(table())).toEqual(["e2", "e1"]);
    expect(shownCount()).toBe("2");
    click(byText(table(), "button[aria-pressed]", "자금조달"));
    expect(tableIds(table())).toEqual(["e1"]);
    click(byText(table(), "button[aria-pressed]", "기업인증"));
    expect(tableIds(table())).toEqual(["e2"]);
    click(byText(table(), "button[aria-pressed]", "조회 완료"));
    expect(tableIds(table())).toEqual(["e2"]);
    click(byText(table(), "button[aria-pressed]", "조회 전"));
    expect(tableIds(table())).toEqual(["e4", "e3"]);
    // 계약일 열
    click(byText(table(), "button[aria-pressed]", "계약"));
    const last = (id: string) => [...table().querySelectorAll(`tr[data-row-id="${id}"] td`)].pop();
    expect(last("e1")?.textContent).toBe("12/03");
    expect(last("e1")?.getAttribute("title")).toBe("2026-12-03");
  });

  it("「이번 달」 — 영업자 펼침은 방문접수 줄과 계약 줄을 합쳐 보여 주고, 깔때기·영업자별 문구가 계약일 기준으로 바뀐다", async () => {
    await open(dataOf({ rows: DATED }));
    period("이번 달");
    click(section("영업자별 성과").querySelector('button[data-rep="장윤출"]'));
    const detail = document.getElementById(section("영업자별 성과").querySelector('button[data-rep="장윤출"]')?.getAttribute("aria-controls") ?? "");
    expect(detail?.textContent).toContain("장윤출 님 업체 2곳 — 이 기간 방문접수 1곳, 이 기간 계약 2곳");
    // 방문접수일이 기간 밖인 e1 도 계약 줄이라 펼침 표에 든다(방문접수일 내림차순)
    expect(tableIds(detail ?? document.body)).toEqual(["e2", "e1"]);
    expect(section("영업자별 성과").textContent).toContain("방문접수·조회·계약");
    expect(section("영업자별 성과").textContent).toContain("계약(계약일 기준)");
    expect(section("방문접수 → 조회 → 계약").textContent).toContain("계약은 계약일이 이 기간인 업체 수입니다");
    expect(section("방문접수 → 조회 → 계약").textContent).not.toContain("조회한 업체 중 계약");
  });

  it("「지난달」 — 같은 줄(e1)이 방문접수 숫자에는 들어가고 계약 숫자에는 안 들어간다", async () => {
    await open(dataOf({ rows: DATED }));
    period("지난달");
    // 방문접수 e1(11/20)·e5(11/10)·e6(11/12), 조회 e1·e6
    expect(kpi("all")).toBe("방문접수3건기준이 되는 수");
    expect(kpi("lookup")).toBe("조회 완료2건조회율 66.7%");
    // 계약은 계약일이 11월인 e5(기업인증) 하나 — e1 의 계약일은 12/03 이라 빠진다
    expect(kpi("contract")).toBe("계약1건계약율 33.3%");
    expect(kinds()).toBe("계약 분야자금조달0건기업인증1건");
    expect([repCell("장윤출", "방문접수"), repCell("장윤출", "계약")]).toEqual(["2", "1"]);
    expect([repCell("서민석", "방문접수"), repCell("서민석", "계약")]).toEqual(["1", "0"]);
    // 표 — 전체 거르기에는 e1 이 있고(방문접수일 내림차순), 계약 거르기에는 없다
    expect(tableIds(section("방문접수 업체"))).toEqual(["e1", "e6", "e5"]);
    click(root().querySelector('[data-kpi="contract"]'));
    expect(tableIds(section("방문접수 업체"))).toEqual(["e5"]);
    // 주별 — e1 은 방문접수 주(11/16)에 방문접수 1·계약 0, 계약은 e5 의 계약일 주(11/23)에만(그 주 방문접수 0건)
    expect(weekIds()).toEqual(["2026-11-09", "2026-11-16", "2026-11-23"]);
    expect(tipOf("2026-11-09")).toEqual(["11/9 주", "방문접수2건", "조회 완료1건", "계약0건", "누적 조회율50.0%"]);
    // 11/16 주까지 누적: 3건 중 2건 조회 = 66.7%
    expect(tipOf("2026-11-16")).toEqual(["11/16 주", "방문접수1건", "조회 완료1건", "계약0건", "누적 조회율66.7%"]);
    // 11/23 주는 신규 방문접수가 0건이어도 이전 누적(2 ÷ 3 = 66.7%)을 그대로 이어간다
    expect(tipOf("2026-11-23")).toEqual(["11/23 주", "방문접수0건", "조회 완료0건", "계약1건", "누적 조회율66.7%"]);
    // 영업자 펼침 — e1 은 이 기간 방문접수로 센다
    click(section("영업자별 성과").querySelector('button[data-rep="장윤출"]'));
    expect(section("영업자별 성과").textContent).toContain("장윤출 님 업체 2곳 — 이 기간 방문접수 2곳, 이 기간 계약 1곳");
  });

  it("계약일 없는 계약이 있으면 기간 모드 안내에 그 건수를 적고(옛 자료도 같다), 「전체」에서는 안내 줄 자체가 없다", async () => {
    await open(dataOf({ rows: DATED }));
    expect(basisNote()).toBeNull();
    for (const label of ["이번 달", "지난달", "최근 4주"]) {
      period(label);
      expect(basisNote()?.textContent).toBe(`${BASIS} ${undatedText(2)}`);
    }
    period("전체");
    expect(basisNote()).toBeNull();
  });

  it("계약일 없는 계약이 한 건이면 「계약일 없는 계약 1건은 기간 집계에서 뺐습니다(「전체」에서는 셉니다).」", async () => {
    await open(dataOf({ rows: DATED.filter((r) => r.id !== "e7") }));
    period("이번 달");
    expect(basisNote()?.textContent).toBe(`${BASIS} ${undatedText(1)}`);
    expect(basisNote()?.textContent).toContain("계약일 없는 계약 1건은 기간 집계에서 뺐습니다(「전체」에서는 셉니다).");
  });

  it("계약일 없는 계약이 없으면 안내에 기준 설명만 있다", async () => {
    await open();
    period("이번 달");
    expect(basisNote()?.textContent).toBe(BASIS);
    expect(basisNote()?.textContent).not.toContain("계약일 없는 계약");
  });

  it("계약일·방문접수일이 꼴만 맞고 달력에 없는 날이어도 「전체」 화면이 그려지고, 그 계약은 계약일 없는 계약으로 센다", async () => {
    const rows = [
      ...ROWS,
      rowOf("c9", { companyName: "자연상회", rep: "서민석", visitDay: "2026-12-11", contract: "fund", contractDay: "2026-13-01" }),
      rowOf("c10", { companyName: "차오름", rep: "서민석", visitDay: "2026-02-30" }),
    ];
    await open(dataOf({ rows }));
    expect(kpi("all")).toBe("방문접수10건기준이 되는 수");
    expect(kpi("contract")).toBe("계약4건계약율 40.0%");
    // 달력에 없는 계약일(c9)은 계약일 모르는 계약 — 그래프에 넣지 않고(NO.1012) 차트 설명글에 1건이라고 알린다. 카드는 4건 그대로
    expect(weekContracts()).toEqual({ "2026-11-02": 0, "2026-11-16": 0, "2026-11-30": 1, "2026-12-07": 1, "2026-12-14": 1 });
    expect(chartUndatedNote()).toBe("계약일을 모르는 계약 1건은 그래프에 넣지 않았습니다(위쪽 카드에는 셉니다).");
    period("이번 달");
    expect(kpi("all")).toBe("방문접수6건기준이 되는 수");
    expect(kpi("contract")).toBe("계약3건계약율 50.0%");
    expect(basisNote()?.textContent).toBe(`${BASIS} ${undatedText(1)}`);
  });

  it("기간 안내는 계약 목록 없음 안내 바로 아래에 같은 모양으로 뜬다", async () => {
    await open(dataOf({ rows: DATED, contractIndexBuiltAt: null }));
    const indexNote = root().querySelector('[data-perf-note="contract-index"]');
    expect(indexNote?.getAttribute("data-perf-note")).toBe("contract-index");
    expect(basisNote()).toBeNull();
    period("이번 달");
    expect(basisNote()?.previousElementSibling).toBe(indexNote);
    expect(basisNote()?.tagName).toBe("P");
    expect(basisNote()?.className).toBe(indexNote?.className);
  });

  it("영업자를 고르면 방문접수·계약 숫자가 둘 다 그 영업자 것만 남고, 계약일 없는 계약 건수도 그 영업자 것만 센다", async () => {
    await open(dataOf({ rows: DATED }));
    period("이번 달");
    expect(basisNote()?.textContent).toContain(undatedText(2));

    pickRep("장윤출");
    // 방문접수 e2 하나, 계약 e1·e2 둘(계약이 방문접수보다 많아도 그대로 센다). 계약일 없는 계약은 e7 하나
    expect(kpi("all")).toBe("방문접수1건기준이 되는 수");
    expect(kpi("lookup")).toBe("조회 완료1건조회율 100.0%");
    expect(kpi("contract")).toBe("계약2건계약율 200.0%");
    expect(kinds()).toBe("계약 분야자금조달1건기업인증1건");
    expect(basisNote()?.textContent).toBe(`${BASIS} ${undatedText(1)}`);
    expect(tableIds(section("방문접수 업체"))).toEqual(["e2"]);
    click(root().querySelector('[data-kpi="contract"]'));
    expect(tableIds(section("방문접수 업체"))).toEqual(["e2", "e1"]);
    expect(weekIds()).toEqual(["2026-11-30", "2026-12-07"]);
    // 계약 수가 방문접수 수보다 커도 깔때기 막대는 100% 에서 자른다
    expect(funnelBarWidth("all")).toBe("100%");
    expect(funnelBarWidth("contract")).toBe("100%");
    // 영업자별 성과 구역은 영업자를 골라도 그대로(기간만 따른다)
    expect(section("영업자별 성과").querySelectorAll("button[data-rep]")).toHaveLength(2);

    pickRep("서민석");
    expect(kpi("all")).toBe("방문접수2건기준이 되는 수");
    expect(kpi("lookup")).toBe("조회 완료0건조회율 0.0%");
    expect(kpi("contract")).toBe("계약0건계약율 0.0%");
    expect(basisNote()?.textContent).toBe(`${BASIS} ${undatedText(1)}`);
    expect(tableIds(section("방문접수 업체"))).toEqual([]);
    expect(weekIds()).toEqual(["2026-12-07"]);

    click(byText(root(), "button", "영업자 전체로"));
    expect(basisNote()?.textContent).toBe(`${BASIS} ${undatedText(2)}`);
    expect(kpi("contract")).toBe("계약2건계약율 66.7%");
  });

  it.each([
    ["이번 달", 2],
    ["지난달", 1],
    ["최근 4주", 3],
    ["전체", 5],
  ] as const)("「%s」 — 영업자별 계약 합계는 계약 숫자 카드와 같다", async (label, expected) => {
    await open(dataOf({ rows: DATED }));
    period(label);
    const sum = [...section("영업자별 성과").querySelectorAll('button[data-rep] [data-label="계약"]')].reduce((n, el) => n + Number(el.textContent), 0);
    expect(sum).toBe(expected);
    expect(/^계약(\d+)건/.exec(kpi("contract"))?.[1]).toBe(String(expected));
  });

  // 앱 바탕값(Tailwind)은 단추 커서가 기본 화살표라 단추마다 적어야 한다. 새 단추가 빠져도 걸리게 화면의 단추를 모두 센다.
  // 영업자 고르기 칸은 앱이 넘기는 부품이고 시안에서도 기본 커서라 뺀다.
  it("성과판의 단추는 모두 손가락 커서이고, 글 줄 높이 바탕은 시안처럼 1.45 다", async () => {
    await open();
    pickRep("장윤출");
    click(section("영업자별 성과").querySelector("button[data-rep]"));
    const buttons = [...root().querySelectorAll("button")].filter((b) => b.getAttribute("aria-label") !== "영업자");
    for (const label of ["이번 달", "조회 전", "영업자 전체로", "일별", "월별"]) {
      expect(buttons.some((b) => b.textContent === label)).toBe(true);
    }
    expect(buttons.filter((b) => !b.classList.contains("cursor-pointer")).map((b) => b.textContent)).toEqual([]);
    expect(root().querySelector("[data-perf-board]")?.classList.contains("leading-[1.45]")).toBe(true);
  });

  it("도구줄 — 이름표·묶음 이름이 「기간」이고, 오른쪽 글은 「전체」면 「전체 기간」뿐, 기간을 고르면 방문접수일·계약일 기준을 밝힌다", async () => {
    await open();
    const group = root().querySelector('div[role="group"]');
    expect(group?.getAttribute("aria-label")).toBe("기간");
    expect(group?.previousElementSibling?.textContent).toBe("기간");
    expect(root().querySelector('[aria-label="방문접수일 기간"]')).toBeNull();
    expect([...root().querySelectorAll("span")].some((s) => s.textContent === "방문접수일")).toBe(false);
    const hint = () => group?.parentElement?.lastElementChild?.textContent;
    expect(hint()).toBe("전체 기간");
    period("이번 달");
    expect(hint()).toBe("12/1 ~ 12/15 · 방문접수·조회는 방문접수일, 계약은 계약일 기준");
    period("지난달");
    expect(hint()).toBe("11/1 ~ 11/30 · 방문접수·조회는 방문접수일, 계약은 계약일 기준");
    period("최근 4주");
    expect(hint()).toBe("11/18 ~ 12/15 · 방문접수·조회는 방문접수일, 계약은 계약일 기준");
    period("전체");
    expect(hint()).toBe("전체 기간");
  });

  it("「전체」는 계약일을 보지 않는다 — 계약일 없는 계약·옛 자료 계약도 모두 세고 옛 문구 그대로다", async () => {
    await open(dataOf({ rows: DATED }));
    expect(kpi("all")).toBe("방문접수7건기준이 되는 수");
    expect(kpi("lookup")).toBe("조회 완료3건조회율 42.9%");
    expect(kpi("contract")).toBe("계약5건계약율 71.4%");
    expect(kinds()).toBe("계약 분야자금조달3건기업인증2건");
    expect(basisNote()).toBeNull();
    // 깔때기·영업자별 문구는 옛 것 그대로
    expect(section("방문접수 → 조회 → 계약").textContent).toContain("조회한 업체 중 계약");
    expect(section("방문접수 → 조회 → 계약").textContent).not.toContain("계약은 계약일이 이 기간인 업체 수입니다");
    expect(section("영업자별 성과").textContent).toContain("방문접수 중 조회·계약");
    expect(section("영업자별 성과").textContent).toContain("그중 계약");
    click(section("영업자별 성과").querySelector('button[data-rep="장윤출"]'));
    expect(section("영업자별 성과").textContent).toContain("장윤출 님이 방문접수한 업체 4곳");
    expect(section("영업자별 성과").textContent).not.toContain("이 기간 방문접수");
    // 계약 거르기 표는 계약일 내림차순, 계약일을 모르는 줄(e3·e7)은 들어온 순서로 맨 뒤
    click(root().querySelector('[data-kpi="contract"]'));
    expect(tableIds(section("방문접수 업체"))).toEqual(["e2", "e1", "e5", "e3", "e7"]);
    // 계약일 열 — 모르는 줄은 방문접수일 칸과 같은 「—」
    const last = (id: string) => [...section("방문접수 업체").querySelectorAll(`tr[data-row-id="${id}"] td`)].pop();
    expect([last("e2")?.textContent, last("e3")?.textContent, last("e7")?.textContent]).toEqual(["12/11", "—", "—"]);
    expect([last("e3")?.hasAttribute("title"), last("e7")?.hasAttribute("title")]).toEqual([false, false]);
  });

  // NO.1012 — 계약일 모르는 계약은 방문접수일 칸에 찍지 않는다(그날 계약한 것처럼 보이므로). 그래프 계약 합 + 안내 건수 = 카드 계약 수
  it("「전체」 — 계약일 없는 계약(e3·e7)은 주별 그래프에 찍지 않고 그 건수를 차트 설명글에 알린다. 그래프 합 3 + 안내 2 = 카드 5", async () => {
    await open(dataOf({ rows: DATED }));
    expect(kpi("contract")).toBe("계약5건계약율 71.4%");
    // e5(계약일 11/25) → 11/23 주, e1(계약일 12/03) → 11/30 주, e2(계약일 12/11) → 12/7 주. e7(10/06 접수·계약일 칸 없음)·e3(12/09 접수·계약일 빈 글자)은 빠진다
    expect(weekContracts()).toEqual({ "2026-10-05": 0, "2026-11-09": 0, "2026-11-16": 0, "2026-11-23": 1, "2026-11-30": 1, "2026-12-07": 1 });
    expect(chartUndatedNote()).toBe("계약일을 모르는 계약 2건은 그래프에 넣지 않았습니다(위쪽 카드에는 셉니다).");
  });

  it("기간을 고르면 계약일 없는 계약은 처음부터 기간 집계에서 빠지므로 차트 설명글에는 알리지 않는다(위쪽 안내 줄이 알린다)", async () => {
    await open(dataOf({ rows: DATED }));
    period("이번 달");
    expect(chartUndatedNote()).toBeNull();
    expect(basisNote()?.textContent).toContain("계약일 없는 계약");
  });

  it("「전체」 — contractDay 칸이 아예 없는 옛 응답이면 계약일을 모두 몰라 그래프에 계약을 찍지 않고, 카드는 5건 그대로다", async () => {
    const old = DATED.map((r) => {
      const copy: Partial<VisitPerformanceRow> = { ...r };
      delete copy.contractDay;
      return copy as VisitPerformanceRow;
    });
    await open(dataOf({ rows: old }));
    expect(kpi("contract")).toBe("계약5건계약율 71.4%");
    expect(weekContracts()).toEqual({ "2026-10-05": 0, "2026-11-09": 0, "2026-11-16": 0, "2026-12-07": 0 });
    expect(chartUndatedNote()).toBe("계약일을 모르는 계약 5건은 그래프에 넣지 않았습니다(위쪽 카드에는 셉니다).");
    expect(basisNote()).toBeNull();
  });
});

// 일루아처럼 진행 기록 창(renderDrawer)·고르기 칸(Select)을 안 넘기는 앱 — 줄은 읽기 전용, 고르기 칸은 기본 <select>.
// NO.1007 — 일별 범위(최근 7일·14일·30일·전체)와 평균 띠, 시작일이 있는 앱(컨설턴트 앱).
describe("일별 범위·평균·시작일(NO.1007)", () => {
  function flowSection(): HTMLElement {
    return section("조회·계약 흐름");
  }
  function rangeButtons(): HTMLButtonElement[] {
    return [...flowSection().querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="일별 범위"] button')];
  }
  function slots(): string[] {
    return [...root().querySelectorAll("g[data-slot]")].map((g) => g.getAttribute("data-slot") ?? "");
  }
  function grain(label: string): void {
    click(byText(flowSection(), '[role="tablist"] [role="tab"]', label));
  }
  function periodLabels(): string[] {
    return [...root().querySelectorAll('div[role="group"][aria-label="기간"] button')].map((b) => b.textContent ?? "");
  }

  it("범위 단추는 일별에서만 보이고 처음엔 「최근 30일」이다", async () => {
    await open();
    expect(rangeButtons()).toHaveLength(0);
    grain("일별");
    expect(rangeButtons().map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["최근 7일", "false"],
      ["최근 14일", "false"],
      ["최근 30일", "true"],
      ["전체", "false"],
    ]);
    grain("월별");
    expect(rangeButtons()).toHaveLength(0);
  });

  it("범위를 고르면 차트 칸만 줄고 카드 숫자·업체 표는 그대로다", async () => {
    await open(dataOf({ rows: [...ROWS, rowOf("c9", { visitDay: "2026-10-07" })] }));
    const before = [kpi("all"), kpi("lookup"), kpi("contract"), shownCount()];
    grain("일별");
    // 최근 30일 = 11/04 부터라 10/07 이 없다
    expect(slots()).toEqual(["2026-11-05", "2026-11-20", "2026-12-01", "2026-12-02", "2026-12-10", "2026-12-14", "2026-12-15"]);
    click(byText(flowSection(), "button", "최근 7일"));
    // 12/15 부터 7영업일 = 12/07 부터
    expect(slots()).toEqual(["2026-12-10", "2026-12-14", "2026-12-15"]);
    click(byText(flowSection(), "button", "최근 14일"));
    expect(slots()).toEqual(["2026-12-01", "2026-12-02", "2026-12-10", "2026-12-14", "2026-12-15"]);
    click(byText(flowSection(), "button", "전체"));
    expect(slots()[0]).toBe("2026-10-07");
    expect([kpi("all"), kpi("lookup"), kpi("contract"), shownCount()]).toEqual(before);
    // 주별로 갔다 와도 고른 범위는 그대로
    grain("주별");
    grain("일별");
    expect(rangeButtons().find((b) => b.getAttribute("aria-pressed") === "true")?.textContent).toBe("전체");
  });

  it("평균은 고른 단위·범위를 따라 바뀐다", async () => {
    await open();
    const value = (key: string) => flowSection().querySelector(`[data-average="${key}"]`)?.textContent ?? "(없음)";
    // 주별: 첫 방문접수가 11/05(목)라 11/02 주는 중간에 시작한 주로 빠지고, 11/09~12/07 다섯 주(빈 주 11/09·11/23 포함),
    // 이번 주(12/14) 제외 → 방문접수 4·조회 2·계약 2
    expect(flowSection().querySelector("[data-flow-average]")?.textContent).toContain("주 평균");
    expect(value("visit")).toContain("0.8건");
    expect(value("lookup")).toContain("0.4건");
    expect(value("contract")).toContain("0.4건");
    // 누적 조회율은 오늘(12/15) 끝점 기준 3 ÷ 6 = 50.0% (상단 카드와 일치)
    expect(value("rate")).toContain("50.0%");
    grain("일별");
    click(byText(flowSection(), "button", "최근 7일"));
    // 고른 범위의 첫 영업일 12/7 부터 12/7·8·9·10·11·14 여섯 영업일(오늘 제외, 앞쪽 0건인 날도 셈) → 방문접수 2·조회 2·계약 1
    expect(flowSection().querySelector("[data-flow-average]")?.textContent).toContain("하루 평균");
    expect(value("visit")).toContain("0.3건");
    expect(value("contract")).toContain("0.2건");
    expect(value("rate")).toContain("50.0%");
  });

  const SINCE_ROWS = [
    rowOf("s1", { companyName: "십이월접수", visitDay: "2026-12-02", lookupDone: true }),
    rowOf("s2", { companyName: "십일월접수", visitDay: "2026-11-20", lookupDone: true, contract: "fund", contractDay: "2026-12-03" }),
    rowOf("s3", { companyName: "계약일모름", visitDay: "2026-12-08", contract: "cert", contractDay: "" }),
  ];

  it("시작일이 있으면 「전체」도 그날부터 센다 — 11월 방문접수는 빠지고 12월 계약은 남으며, 첫 주 이름표는 12/1 주", async () => {
    await open(dataOf({ rows: SINCE_ROWS, since: "2026-12-01" }));
    expect(periodLabels()).toEqual(["전체", "이번 달", "최근 4주"]);
    expect(root().textContent).toContain("12/1 ~ 12/15 · 방문접수·조회는 방문접수일, 계약은 계약일 기준");
    expect(kpi("all")).toContain("2건");
    expect(kpi("lookup")).toContain("1건");
    expect(kpi("contract")).toContain("2건");
    expect(basisNote()).toBeNull();
    expect(slots()).toEqual(["2026-11-30", "2026-12-07"]);
    hover(root().querySelector('g[data-slot="2026-11-30"]'));
    expect(root().querySelector("[data-chart-tip] > div")?.textContent).toBe("12/1 주");
    // 깔때기는 계약을 조회한 업체의 부분으로 적지 않는다(계약일로 센 값이라)
    expect(section("방문접수 → 조회 → 계약").textContent).not.toContain("조회한 업체 중 계약");
  });

  it("시작일이 꼴만 맞고 달력에 없는 날이면 없는 것으로 본다", async () => {
    await open(dataOf({ rows: SINCE_ROWS, since: "2026-13-01" }));
    expect(periodLabels()).toEqual(["전체", "이번 달", "지난달", "최근 4주"]);
    expect(kpi("all")).toContain("3건");
  });

  it("고른 기간 단추가 사라지면 「전체」로 돌아간다", async () => {
    fetchMock.mockResolvedValue(okResponse(dataOf({ rows: SINCE_ROWS })));
    view = mount(<Tab refreshKey={0} />);
    await settle();
    period("지난달");
    expect(kpi("all")).toContain("1건");
    fetchMock.mockResolvedValue(okResponse(dataOf({ rows: SINCE_ROWS, since: "2026-12-01" })));
    view.render(<Tab refreshKey={1} />);
    await settle();
    expect(periodLabels()).toEqual(["전체", "이번 달", "최근 4주"]);
    expect(byText(root(), 'div[role="group"][aria-label="기간"] button', "전체").getAttribute("aria-pressed")).toBe("true");
    expect(kpi("all")).toContain("2건");
  });
});

describe("진행 기록 창이 없는 앱", () => {
  async function openBare(): Promise<Mounted> {
    fetchMock.mockResolvedValue(okResponse(dataOf()));
    view = mount(<PrimaryPerformanceTab endpoint={ENDPOINT} />);
    await settle();
    return view;
  }

  it("업체 줄이 눌리는 모양(손가락 커서·초점)을 띠지 않고, 눌러도·Enter 를 눌러도 아무 일이 없다", async () => {
    await openBare();
    const tr = section("방문접수 업체").querySelector<HTMLElement>('tr[data-row-id="c1"]');
    expect(tr?.getAttribute("tabindex")).toBeNull();
    expect(tr?.className ?? "").not.toContain("cursor-pointer");
    click(tr);
    keydown(tr, "Enter");
    expect(root().querySelector("[data-drawer]")).toBeNull();
    // 펼침 안쪽 줄도 같다
    click(section("영업자별 성과").querySelector('button[data-rep="서민석"]'));
    const inner = section("영업자별 성과").querySelector<HTMLElement>('tr[data-row-id="c6"]');
    expect(inner?.getAttribute("tabindex")).toBeNull();
    expect(inner?.className ?? "").not.toContain("cursor-pointer");
  });

  it("「줄을 누르면 … 진행 기록이 열립니다」 안내를 보이지 않는다", async () => {
    await openBare();
    expect(root().textContent).not.toContain("줄을 누르면 그 업체의 진행 기록이 열립니다");
    click(section("영업자별 성과").querySelector('button[data-rep="서민석"]'));
    expect(root().textContent).not.toContain("줄을 누르면 진행 기록이 열립니다");
  });

  it("고르기 칸을 안 넘기면 기본 <select> 로 영업자를 고른다 — 숫자는 같은 규칙으로 바뀐다", async () => {
    await openBare();
    const select = root().querySelector<HTMLSelectElement>('select[aria-label="영업자"]');
    expect([...(select?.options ?? [])].map((o) => o.textContent)).toEqual(["전체 영업자", "장윤출", "서민석", VISIT_REP_UNKNOWN]);
    if (!select) throw new Error("영업자 고르기 칸이 없습니다");
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      setter?.call(select, "서민석");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(section("방문접수 업체").textContent).toContain("영업자: 서민석");
  });
});

// NO.1012 — 탭 전체에서도 조회는 조회한 날 칸에 들어가고(흐름 차트), 위쪽 카드는 그 기간에 방문접수한 업체 중 조회된 곳을 센다(리뷰 P3).
describe("조회일 기준(NO.1012, 탭 안에서)", () => {
  // 오늘 = 2026-12-15(화). l1 은 지난달(11/27) 방문접수·12/02 조회, l2 는 12/08 방문접수·12/14 조회, l3 은 12/09 방문접수·조회 전.
  const LOOKED = [
    rowOf("l1", { rep: "장윤출", visitDay: "2026-11-27", lookupDone: true, lookupDay: "2026-12-02" }),
    rowOf("l2", { rep: "서민석", visitDay: "2026-12-08", lookupDone: true, lookupDay: "2026-12-14" }),
    rowOf("l3", { rep: "서민석", visitDay: "2026-12-09" }),
  ];

  it("「이번 달」 — 지난달 방문접수·이번 달 조회는 조회한 주 칸에 들고, 위쪽 카드의 조회에는 안 든다", async () => {
    await open(dataOf({ rows: LOOKED }));
    period("이번 달");
    expect(kpi("all")).toBe("방문접수2건기준이 되는 수");
    expect(kpi("lookup")).toBe("조회 완료1건조회율 50.0%");
    expect(weekIds()).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
    expect(tipOf("2026-11-30")).toEqual(expect.arrayContaining(["11/30 주", "방문접수0건", "조회 완료1건"]));
    expect(tipOf("2026-12-07")).toEqual(expect.arrayContaining(["12/7 주", "방문접수2건", "조회 완료0건"]));
    expect(tipOf("2026-12-14")).toEqual(expect.arrayContaining(["12/14 주 · 이번 주", "방문접수0건", "조회 완료1건"]));
  });

  it("영업자를 고르면 조회 칸도 그 영업자 줄만 센다", async () => {
    await open(dataOf({ rows: LOOKED }));
    period("이번 달");
    pickRep("서민석");
    expect(weekIds()).toEqual(["2026-12-07", "2026-12-14"]);
    expect(tipOf("2026-12-14")).toEqual(expect.arrayContaining(["방문접수0건", "조회 완료1건"]));
  });

  it("익익일 00시 기준(NO.1033 후속) — 화요일(12/22)에는 월요일(12/21) 접수가 제외되고 수요일(12/23) 00시부터 포함된다", async () => {
    const rows = [
      rowOf("n1", { rep: "장윤출", visitDay: "2026-12-18", lookupDone: true, lookupDay: "2026-12-21" }),
      rowOf("n2", { rep: "장윤출", visitDay: "2026-12-18" }),
      rowOf("n3", { rep: "서민석", visitDay: "2026-12-21" }),
    ];
    // 2026-12-22(화) 01:35 KST: 12/18(금) 접수는 월요일 종료로 포함, 12/21(월) 접수는 화요일 진행 중이라 제외 → 1 ÷ 2 = 50.0%
    await open(dataOf({ rows, generatedAt: "2026-12-22T01:35:00+09:00" }));
    expect(kpi("lookup")).toBe("조회 완료1건조회율 50.0%다음 영업일 종료 전 접수 1건 제외");
    expect(tipOf("2026-12-21")).toEqual(expect.arrayContaining(["누적 조회율50.0%"]));
    const tipTue = root().querySelector("[data-chart-tip]")?.textContent ?? "";
    expect(tipTue).toContain("누적 조회율 = 이 주까지 누적 조회 1건 ÷ 누적 방문접수 2건");
    expect(tipTue).toContain("누적 조회율은 다음 영업일 종료 전 접수 1건 제외 — 방문접수한 다음 영업일이 지난 뒤(익익일 00시)부터 셉니다.");

    // 2026-12-23(수) 00:00 KST: 12/21(월) 접수의 다음 영업일(화)이 지나 분모에 포함 → 1 ÷ 3 = 33.3%, 제외 0건
    view?.unmount();
    view = null;
    await open(dataOf({ rows, generatedAt: "2026-12-23T00:00:00+09:00" }));
    expect(kpi("lookup")).toBe("조회 완료1건조회율 33.3%");
    expect(tipOf("2026-12-21")).toEqual(expect.arrayContaining(["누적 조회율33.3%"]));
    expect(root().querySelector("[data-chart-tip]")?.textContent ?? "").toContain("누적 조회율 = 이 주까지 누적 조회 1건 ÷ 누적 방문접수 3건");
  });
});
