// @vitest-environment jsdom
// NO.965 「성과」 탭 — 방문접수 업체 표 시험(거르기 알약·정렬·영업자 알약·줄 누르기·빈 화면).
import { afterEach, describe, expect, it, vi } from "vitest";
import PerformanceTable from "./PerformanceTable";
import { PerformanceRowsTable } from "./PerformanceRowsTable";
import { byText, click, keydown, mount, rowOf, type Mounted } from "./perf-test-utils";

let view: Mounted | null = null;
afterEach(() => {
  view?.unmount();
  view = null;
});

// 계약 줄(x1·x2)에는 계약일을 둔다(NO.1001 — 계약 거르기 표는 계약일 내림차순, 표 끝에 「계약일」 열)
const ROWS = [
  rowOf("x1", { companyName: "가나다상회", visitDay: "2026-12-02", lookupDone: true, contract: "fund", contractDay: "2026-12-05", rep: "장윤출" }),
  rowOf("x2", { companyName: "나라식품", visitDay: "2026-12-15", lookupDone: true, contract: "cert", contractDay: "2026-12-16", rep: "서민석" }),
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

  it("칸마다 업체·날짜·영업자·조회·계약·계약 분야 딱지·계약일을 보인다(없으면 「—」)", () => {
    view = mount(<PerformanceTable rows={ROWS} filter="all" onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
    expect(cells("x1")).toEqual(["가나다상회", "12/02", "장윤출", "조회 완료", "계약", "자금조달", "12/05"]);
    expect(cells("x2")).toEqual(["나라식품", "12/15", "서민석", "조회 완료", "계약", "기업인증", "12/16"]);
    expect(cells("x3")).toEqual(["다온물산", "12/10", "장윤출", "조회 전", "—", "—", "—"]);
    expect(cells("x4")).toEqual(["라온테크", "—", "기록 없음", "조회 전", "—", "—", "—"]);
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
    expect([...view.container.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["업체", "방문접수일", "영업자", "조회", "계약", "계약 분야", "계약일"]);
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

  // NO.1001 J12 — 계약 거르기(계약·자금조달·기업인증)는 계약일로 거른 줄(contractRows)을 계약일 내림차순으로 보여 준다.
  describe("계약일 기준(contractRows)", () => {
    // contractRows 에는 rows 에 없는 줄(k1·k2 — 방문접수일이 기간 밖)과 계약일 없는 줄(k3)이 든다
    const k1 = rowOf("k1", { companyName: "먼저접수", visitDay: "2026-11-10", lookupDone: false, contract: "fund", contractDay: "2026-12-03", rep: "장윤출" });
    const k2 = rowOf("k2", { companyName: "옛날접수", visitDay: "2026-10-01", lookupDone: true, contract: "cert", contractDay: "2026-12-20", rep: "서민석" });
    const k3 = rowOf("k3", { companyName: "날짜모름", visitDay: "2026-12-12", contract: "fund", contractDay: "", rep: "장윤출" });
    const CONTRACT_ROWS = [k1, ROWS[0], k3, k2];

    function mountWith(filter: "all" | "lookup" | "nolookup" | "contract" | "fund" | "cert", contractRows?: typeof ROWS) {
      view = mount(<PerformanceTable rows={ROWS} contractRows={contractRows} filter={filter} onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
    }

    it.each([
      ["contract", ["k2", "x1", "k1", "k3"]],
      ["fund", ["x1", "k1", "k3"]],
      ["cert", ["k2"]],
    ] as const)("거르기 「%s」는 contractRows(rows 에 없는 줄 포함)를 계약일 내림차순으로 보여 주고 계약일 없는 줄은 맨 뒤다", (filter, expected) => {
      mountWith(filter, CONTRACT_ROWS);
      expect(ids()).toEqual([...expected]);
      expect(view?.container.textContent).toContain(`${expected.length}곳 표시`);
    });

    it("「전체」·「조회 완료」·「조회 전」 거르기는 contractRows 를 보지 않고 rows 를 방문접수일 내림차순으로 보여 준다", () => {
      mountWith("all", CONTRACT_ROWS);
      expect(ids()).toEqual(["x2", "x3", "x5", "x1", "x4"]);
      view?.render(<PerformanceTable rows={ROWS} contractRows={CONTRACT_ROWS} filter="lookup" onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
      expect(ids()).toEqual(["x2", "x5", "x1"]);
      view?.render(<PerformanceTable rows={ROWS} contractRows={CONTRACT_ROWS} filter="nolookup" onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
      expect(ids()).toEqual(["x3", "x4"]);
    });

    it("contractRows 를 안 넘기면 계약 거르기도 rows 를 쓰되 정렬은 계약일 순이다(방문접수일 순이 아니다)", () => {
      const p1 = rowOf("p1", { visitDay: "2026-12-10", contract: "fund", contractDay: "2026-12-01" });
      const p2 = rowOf("p2", { visitDay: "2026-12-01", contract: "cert", contractDay: "2026-12-09" });
      const p3 = rowOf("p3", { visitDay: "2026-12-12" });
      view = mount(<PerformanceTable rows={[p1, p2, p3]} filter="all" onFilter={noop} rep="" onClearRep={noop} />);
      expect(ids()).toEqual(["p3", "p1", "p2"]);
      view.render(<PerformanceTable rows={[p1, p2, p3]} filter="contract" onFilter={noop} rep="" onClearRep={noop} />);
      expect(ids()).toEqual(["p2", "p1"]);
      view.render(<PerformanceTable rows={[p1, p2, p3]} filter="fund" onFilter={noop} rep="" onClearRep={noop} />);
      expect(ids()).toEqual(["p1"]);
    });

    it("contractRows 가 빈 배열이면 계약 거르기는 빈 표다(rows 로 되돌아가지 않는다)", () => {
      mountWith("contract", []);
      expect(ids()).toEqual([]);
      expect(view?.container.querySelector("tbody")?.textContent).toBe("조건에 맞는 업체가 없습니다.");
      expect(view?.container.textContent).toContain("0곳 표시");
    });

    it("계약일 칸은 짧은 날짜(MM/DD)이고 title 에 전체 날짜가 있으며, 계약일을 모르면 「—」에 title 이 없다", () => {
      mountWith("contract", CONTRACT_ROWS);
      const dayCell = (id: string): Element | undefined => [...(view?.container.querySelectorAll(`tr[data-row-id="${id}"] td`) ?? [])].pop();
      expect(dayCell("k2")?.textContent).toBe("12/20");
      expect(dayCell("k2")?.getAttribute("title")).toBe("2026-12-20");
      expect(dayCell("x1")?.textContent).toBe("12/05");
      expect(dayCell("x1")?.getAttribute("title")).toBe("2026-12-05");
      expect(dayCell("k3")?.textContent).toBe("—");
      expect(dayCell("k3")?.hasAttribute("title")).toBe(false);
      expect(dayCell("k3")?.className).toContain("tabular-nums");
      // 방문접수일 칸과 같은 꼴(날짜 없으면 「—」)
      view?.render(<PerformanceTable rows={ROWS} filter="all" onFilter={noop} rep="" onClearRep={noop} onOpen={noop} />);
      expect(cells("x4")[1]).toBe("—");
      expect(cells("x3")[cells("x3").length - 1]).toBe("—");
      expect(view?.container.querySelector('tr[data-row-id="x3"] td:last-child')?.hasAttribute("title")).toBe(false);
    });

    it("달력에 없는 계약일(2026-13-01)은 「—」이고 title 에 그 글자를 보이지 않는다", () => {
      const bad = rowOf("b1", { companyName: "나쁜날짜", visitDay: "2026-12-12", contract: "fund", contractDay: "2026-13-01", rep: "장윤출" });
      mountWith("contract", [bad]);
      const cell = view?.container.querySelector('tr[data-row-id="b1"] td:last-child');
      expect(cell?.textContent).toBe("—");
      expect(cell?.hasAttribute("title")).toBe(false);
    });

    it("「계약일」은 맨 끝 th 이고 scope=col 이며 다른 th 와 같은 클래스다", () => {
      mountWith("all");
      const ths = [...(view?.container.querySelectorAll("th") ?? [])];
      const last = ths[ths.length - 1];
      expect(last.textContent).toBe("계약일");
      expect(last.getAttribute("scope")).toBe("col");
      expect(last.className).toBe(ths[0].className);
    });
  });

  describe("PerformanceRowsTable 빈 줄 칸 수", () => {
    it("영업자 칸이 있으면 7칸, 없으면 6칸을 합친다", () => {
      view = mount(<PerformanceRowsTable rows={[]} showRep label="표" maxHeightClass="max-h-[100px]" />);
      expect(view.container.querySelector("tbody td")?.getAttribute("colspan")).toBe("7");
      expect(view.container.querySelectorAll("th")).toHaveLength(7);
      view.render(<PerformanceRowsTable rows={[]} showRep={false} label="표" maxHeightClass="max-h-[100px]" />);
      expect(view.container.querySelector("tbody td")?.getAttribute("colspan")).toBe("6");
      expect(view.container.querySelectorAll("th")).toHaveLength(6);
    });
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
