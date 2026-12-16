// @vitest-environment jsdom
// NO.965 「성과」 탭 — 방문접수 업체 표 시험(거르기 알약·정렬·영업자 알약·줄 누르기·빈 화면).
import { afterEach, describe, expect, it, vi } from "vitest";
import PerformanceTable from "./PerformanceTable";
import { byText, click, keydown, mount, rowOf, type Mounted } from "./perf-test-utils";

let view: Mounted | null = null;
afterEach(() => {
  view?.unmount();
  view = null;
});

const ROWS = [
  rowOf("x1", { companyName: "가나다상회", visitDay: "2026-12-02", lookupDone: true, contract: "fund", rep: "장윤출" }),
  rowOf("x2", { companyName: "나라식품", visitDay: "2026-12-15", lookupDone: true, contract: "cert", rep: "서민석" }),
  rowOf("x3", { companyName: "다온물산", visitDay: "2026-12-10", lookupDone: false, rep: "장윤출" }),
  rowOf("x4", { companyName: "라온테크", visitDay: "", lookupDone: false, rep: "기록 없음" }),
  rowOf("x5", { companyName: "", visitDay: "2026-12-10", lookupDone: true, rep: "서민석" }),
];

function ids(): string[] {
  return [...(view?.container.querySelectorAll("tr[data-row-id]") ?? [])].map((tr) => tr.getAttribute("data-row-id") ?? "");
}
function cells(id: string): string[] {
  const tr = view?.container.querySelector(`tr[data-row-id="${id}"]`);
  return [...(tr?.querySelectorAll("td") ?? [])].map((td) => td.textContent ?? "");
}
function chip(label: string): HTMLButtonElement {
  return byText<HTMLButtonElement>(view?.container ?? document.body, "button[aria-pressed]", label);
}

const noop = () => {};

describe("PerformanceTable", () => {
  it("방문접수일 내림차순(날짜 없는 줄은 맨 뒤, 같은 날은 들어온 순서 그대로)으로 보이고 「N곳 표시」를 적는다", () => {
    view = mount(<PerformanceTable rows={ROWS} filter="all" onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
    // 12/15 x2, 12/10 다온물산(x3)·이름 없는 줄(x5) — 이름으로 다시 줄 세우지 않고 들어온 순서, 12/02 x1, 날짜 없는 x4 는 맨 뒤
    expect(ids()).toEqual(["x2", "x3", "x5", "x1", "x4"]);
    expect(view.container.textContent).toContain("5곳 표시");
  });

  it("칸마다 업체·날짜·영업자·조회·계약·계약 분야 딱지를 보인다(없으면 「—」)", () => {
    view = mount(<PerformanceTable rows={ROWS} filter="all" onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
    expect(cells("x1")).toEqual(["가나다상회", "12/02", "장윤출", "조회 완료", "계약", "자금조달"]);
    expect(cells("x2")).toEqual(["나라식품", "12/15", "서민석", "조회 완료", "계약", "기업인증"]);
    expect(cells("x3")).toEqual(["다온물산", "12/10", "장윤출", "조회 전", "—", "—"]);
    expect(cells("x4")).toEqual(["라온테크", "—", "기록 없음", "조회 전", "—", "—"]);
    // 업체 이름이 비어 있으면 시안처럼 빈 칸으로 둔다
    expect(cells("x5")[0]).toBe("");
  });

  it.each([
    ["all", ["x2", "x3", "x5", "x1", "x4"]],
    ["lookup", ["x2", "x5", "x1"]],
    ["nolookup", ["x3", "x4"]],
    ["contract", ["x2", "x1"]],
    ["fund", ["x1"]],
    ["cert", ["x2"]],
  ] as const)("거르기 「%s」는 해당하는 업체만 남긴다", (filter, expected) => {
    view = mount(<PerformanceTable rows={ROWS} filter={filter} onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
    expect(ids()).toEqual([...expected]);
    expect(view.container.textContent).toContain(`${expected.length}곳 표시`);
  });

  it("알약 여섯 개가 시안 순서로 있고 지금 거르기만 눌려 있다", () => {
    view = mount(<PerformanceTable rows={ROWS} filter="nolookup" onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
    const pills = [...view.container.querySelectorAll("button[aria-pressed]")].map((b) => [b.textContent, b.getAttribute("aria-pressed")]);
    expect(pills).toEqual([
      ["전체", "false"],
      ["조회 완료", "false"],
      ["조회 전", "true"],
      ["계약", "false"],
      ["자금조달", "false"],
      ["기업인증", "false"],
    ]);
  });

  it("알약을 누르면 onFilter 에 그 값을 넘긴다", () => {
    const onFilter = vi.fn();
    view = mount(<PerformanceTable rows={ROWS} filter="all" onFilter={onFilter} rep="" onClearRep={noop} onOpen={noop} />);
    click(chip("기업인증"));
    expect(onFilter).toHaveBeenCalledTimes(1);
    expect(onFilter).toHaveBeenCalledWith("cert");
  });

  it("영업자를 골랐을 때만 「영업자: 이름」 알약과 「영업자 전체로」가 보이고, 누르면 onClearRep", () => {
    const onClearRep = vi.fn();
    view = mount(<PerformanceTable rows={ROWS} filter="all" onFilter={noop} rep="" onClearRep={onClearRep} onOpen={noop} />);
    expect(view.container.textContent).not.toContain("영업자 전체로");
    view.render(<PerformanceTable rows={ROWS} filter="all" onFilter={noop} rep="장윤출" onClearRep={onClearRep} onOpen={noop} />);
    expect(view.container.textContent).toContain("영업자: 장윤출");
    click(byText(view.container, "button", "영업자 전체로"));
    expect(onClearRep).toHaveBeenCalledTimes(1);
  });

  it("줄을 누르거나 Enter·Space 를 누르면 줄 정보와 그 줄 요소로 onOpen 을 부른다", () => {
    const onOpen = vi.fn();
    view = mount(<PerformanceTable rows={ROWS} filter="all" onFilter={noop} rep="" onClearRep={noop} onOpen={onOpen} />);
    const tr = view.container.querySelector<HTMLElement>('tr[data-row-id="x3"]');
    expect(tr?.getAttribute("tabindex")).toBe("0");
    click(tr);
    expect(onOpen).toHaveBeenLastCalledWith(ROWS[2], tr);
    keydown(tr, "Enter");
    expect(onOpen).toHaveBeenCalledTimes(2);
    keydown(tr, " ");
    expect(onOpen).toHaveBeenCalledTimes(3);
    keydown(tr, "a");
    expect(onOpen).toHaveBeenCalledTimes(3);
  });

  it("조건에 맞는 업체가 없으면 「조건에 맞는 업체가 없습니다.」 한 줄과 0곳", () => {
    view = mount(<PerformanceTable rows={[ROWS[0]]} filter="nolookup" onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
    expect(ids()).toEqual([]);
    expect(view.container.querySelector("tbody")?.textContent).toBe("조건에 맞는 업체가 없습니다.");
    expect(view.container.textContent).toContain("0곳 표시");
  });

  it("표 머리는 시안 순서이고, 제목·설명은 시안 그대로다(경정청구 기록은 보이지 않는다는 안내 포함)", () => {
    view = mount(<PerformanceTable rows={ROWS} filter="all" onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
    expect([...view.container.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["업체", "방문접수일", "영업자", "조회", "계약", "계약 분야"]);
    expect(view.container.querySelector("h2")?.textContent).toBe("방문접수 업체");
    expect(view.container.textContent).toContain("줄을 누르면 그 업체의 진행 기록이 열립니다. 경정청구 기록은 보이지 않습니다.");
  });

  it("카드는 한 겹(12px 모서리·1px 테두리), 표 틀은 10px 모서리·최대 높이 430px, 표 머리 칸에는 글자 크기를 따로 적지 않는다", () => {
    view = mount(<PerformanceTable rows={ROWS} filter="all" onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
    const card = view.container.querySelector<HTMLElement>('[role="region"]');
    expect(card?.className).toContain("rounded-xl");
    expect(card?.className).toContain("border-wedly-bd");
    expect(card?.className).not.toContain("shadow");
    const frame = view.container.querySelector("table")?.parentElement;
    expect(frame?.className).toContain("rounded-[10px]");
    expect(frame?.className).toContain("max-h-[430px]");
    expect(view.container.querySelector("table")?.className).toContain("text-[12.5px]");
    expect(view.container.querySelector("thead")?.className).toContain("text-wedly-tablehead");
    for (const th of view.container.querySelectorAll("th")) expect(th.className).not.toMatch(/\btext-(\[|xs|sm|base|wedly-(section|sub|hint|label|tablehead))/);
  });

  it("「조회 전」 딱지는 회색 바탕에 보통 굵기·진한 보조 글자색이다", () => {
    view = mount(<PerformanceTable rows={ROWS} filter="all" onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
    const badge = [...view.container.querySelectorAll("tr[data-row-id='x3'] span")].find((s) => s.textContent === "조회 전");
    expect(badge?.className).toContain("bg-wedly-bg-gray");
    expect(badge?.className).toContain("font-medium");
    expect(badge?.className).toContain("text-wedly-t2");
    expect(badge?.className).toContain("rounded-md");
    expect(badge?.className).toContain("text-[11.5px]");
  });
});
