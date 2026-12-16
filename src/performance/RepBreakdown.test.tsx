// @vitest-environment jsdom
// NO.965 「성과」 탭 — 영업자별 성과 시험(순서·건수 적음 안내·펼침 aria·초점 되돌림·업체 줄 누르기·빈 화면·「기록 없음」).
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VISIT_REP_UNKNOWN } from "./types";
import RepBreakdown, { FEW_VISITS_BELOW } from "./RepBreakdown";
import { click, mount, rowOf, type Mounted } from "./perf-test-utils";
import { groupByRep } from "./performance-view";

let view: Mounted | null = null;
afterEach(() => {
  view?.unmount();
  view = null;
});

// 장윤출 6건(조회 3·계약 2), 서민석 2건, 기록 없음 1건
const ROWS = [
  rowOf("a1", { rep: "장윤출", visitDay: "2026-12-15", lookupDone: true, contract: "fund" }),
  rowOf("a2", { rep: "장윤출", visitDay: "2026-12-14", lookupDone: true, contract: "cert" }),
  rowOf("a3", { rep: "장윤출", visitDay: "2026-12-12", lookupDone: true }),
  rowOf("a4", { rep: "장윤출", visitDay: "2026-12-10" }),
  rowOf("a5", { rep: "장윤출", visitDay: "2026-12-09" }),
  rowOf("a6", { rep: "장윤출", visitDay: "2026-12-08" }),
  rowOf("b1", { rep: "서민석", visitDay: "2026-12-11", lookupDone: true }),
  rowOf("b2", { rep: "서민석", visitDay: "2026-12-03" }),
  rowOf("n1", { rep: VISIT_REP_UNKNOWN, visitDay: "2026-11-05", lookupDone: true }),
];

function repButton(name: string): HTMLButtonElement {
  const el = view?.container.querySelector<HTMLButtonElement>(`button[data-rep="${name}"]`);
  if (!el) throw new Error(`${name} 줄을 찾지 못했습니다`);
  return el;
}

function Stateful({ onOpenRow }: { onOpenRow: () => void }) {
  const [open, setOpen] = React.useState<ReadonlySet<string>>(() => new Set());
  return (
    <RepBreakdown
      groups={groupByRep(ROWS)}
      open={open}
      onToggle={(rep) =>
        setOpen((prev) => {
          const next = new Set(prev);
          if (next.has(rep)) next.delete(rep);
          else next.add(rep);
          return next;
        })
      }
      onOpenRow={onOpenRow}
    />
  );
}

describe("RepBreakdown", () => {
  it("방문접수 많은 순으로 한 줄씩 그리고, 줄마다 건수·비율을 소리로도 읽을 수 있게 알린다", () => {
    view = mount(<RepBreakdown groups={groupByRep(ROWS)} open={new Set()} onToggle={() => {}} onOpenRow={() => {}} />);
    const names = [...view.container.querySelectorAll("button[data-rep]")].map((b) => b.getAttribute("data-rep"));
    expect(names).toEqual(["장윤출", "서민석", VISIT_REP_UNKNOWN]);
    expect(repButton("장윤출").getAttribute("aria-label")).toBe("장윤출: 방문접수 6건, 조회 3건, 계약 2건, 조회율 50.0%, 계약율 33.3%");
    expect(repButton("서민석").getAttribute("aria-label")).toBe("서민석: 방문접수 2건, 조회 1건, 계약 0건, 조회율 50.0%, 계약율 0.0%");
  });

  it("숫자 칸과 비율 칸에 건수·비율이 그대로 들어간다", () => {
    view = mount(<RepBreakdown groups={groupByRep(ROWS)} open={new Set()} onToggle={() => {}} onOpenRow={() => {}} />);
    const cell = (label: string) => repButton("장윤출").querySelector(`[data-label="${label}"]`)?.textContent;
    expect(cell("방문접수")).toBe("6");
    expect(cell("조회")).toBe("3");
    expect(cell("계약")).toBe("2");
    expect(cell("조회율")).toBe("50.0%");
    expect(cell("계약율")).toBe("33.3%");
  });

  it("막대는 가장 많은 영업자의 방문접수 수를 100으로 놓은 폭이다", () => {
    view = mount(<RepBreakdown groups={groupByRep(ROWS)} open={new Set()} onToggle={() => {}} onOpenRow={() => {}} />);
    const widths = (name: string) => [...repButton(name).querySelectorAll<HTMLElement>('span[aria-hidden="true"] > span')].map((s) => parseFloat(s.style.width));
    expect(widths("장윤출")).toEqual([100, 50, expect.closeTo(33.333, 2)]);
    expect(widths("서민석")).toEqual([expect.closeTo(33.333, 2), expect.closeTo(16.667, 2), 0]);
  });

  it("방문접수가 5건 미만인 영업자만 「건수가 적어 비율은 참고만」을 단다", () => {
    expect(FEW_VISITS_BELOW).toBe(5);
    const four = Array.from({ length: 4 }, (_, i) => rowOf(`f${i}`, { rep: "네건" }));
    const five = Array.from({ length: 5 }, (_, i) => rowOf(`g${i}`, { rep: "다섯건" }));
    view = mount(<RepBreakdown groups={groupByRep([...four, ...five])} open={new Set()} onToggle={() => {}} onOpenRow={() => {}} />);
    expect(repButton("네건").textContent).toContain("건수가 적어 비율은 참고만");
    expect(repButton("다섯건").textContent).not.toContain("건수가 적어 비율은 참고만");
  });

  it("접힌 줄은 aria-expanded=false 이고 시안처럼 aria-controls 는 늘 붙는다(가리키는 상자는 펼칠 때만 그린다)", () => {
    view = mount(<RepBreakdown groups={groupByRep(ROWS)} open={new Set()} onToggle={() => {}} onOpenRow={() => {}} />);
    expect(repButton("장윤출").getAttribute("aria-expanded")).toBe("false");
    const controls = repButton("장윤출").getAttribute("aria-controls") ?? "";
    expect(controls).toMatch(/-detail-\d+$/);
    expect(document.getElementById(controls)).toBeNull();
    expect(view.container.querySelectorAll("table")).toHaveLength(0);
  });

  it("펼친 줄은 aria-expanded=true, aria-controls 가 가리키는 칸에 그 영업자 업체 표(영업자 칸 없이)가 있다", () => {
    view = mount(<RepBreakdown groups={groupByRep(ROWS)} open={new Set(["장윤출"])} onToggle={() => {}} onOpenRow={() => {}} />);
    const btn = repButton("장윤출");
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    const detail = document.getElementById(btn.getAttribute("aria-controls") ?? "");
    expect(detail?.textContent).toContain("님이 방문접수한 업체 6곳");
    expect(detail?.textContent).toContain("줄을 누르면 진행 기록이 열립니다");
    const ids = [...(detail?.querySelectorAll("tr[data-row-id]") ?? [])].map((tr) => tr.getAttribute("data-row-id"));
    // 방문접수일 내림차순
    expect(ids).toEqual(["a1", "a2", "a3", "a4", "a5", "a6"]);
    const heads = [...(detail?.querySelectorAll("th") ?? [])].map((th) => th.textContent);
    expect(heads).toEqual(["업체", "방문접수일", "조회", "계약", "계약 분야"]);
    // 다른 영업자 표는 접힌 채
    expect(repButton("서민석").getAttribute("aria-expanded")).toBe("false");
    expect(view.container.querySelectorAll("table")).toHaveLength(1);
  });

  it("「기록 없음」 영업자도 머리 글이 다른 영업자와 같은 틀 「기록 없음 님이 방문접수한 업체 N곳」이다", () => {
    view = mount(<RepBreakdown groups={groupByRep(ROWS)} open={new Set([VISIT_REP_UNKNOWN])} onToggle={() => {}} onOpenRow={() => {}} />);
    const detail = document.getElementById(repButton(VISIT_REP_UNKNOWN).getAttribute("aria-controls") ?? "");
    expect(detail?.textContent).toContain("기록 없음 님이 방문접수한 업체 1곳");
    expect(detail?.textContent).not.toContain("영업자 기록이 없는 업체");
  });

  it("줄을 누르면 onToggle 에 영업자 이름을 넘긴다", () => {
    const onToggle = vi.fn();
    view = mount(<RepBreakdown groups={groupByRep(ROWS)} open={new Set()} onToggle={onToggle} onOpenRow={() => {}} />);
    click(repButton("서민석"));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith("서민석");
  });

  it("펼치고 접어도 누른 영업자 줄에 키보드 초점이 남는다", () => {
    view = mount(<Stateful onOpenRow={() => {}} />);
    click(repButton("장윤출"));
    expect(repButton("장윤출").getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(repButton("장윤출"));
    click(repButton("서민석"));
    expect(repButton("서민석").getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(repButton("서민석"));
    click(repButton("장윤출"));
    expect(repButton("장윤출").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(repButton("장윤출"));
    expect(view.container.querySelectorAll("table")).toHaveLength(1);
  });

  it("펼친 표의 업체 줄을 누르면 그 줄 정보와 누른 줄 요소를 onOpenRow 로 넘긴다", () => {
    const onOpenRow = vi.fn();
    view = mount(<RepBreakdown groups={groupByRep(ROWS)} open={new Set(["서민석"])} onToggle={() => {}} onOpenRow={onOpenRow} />);
    const tr = view.container.querySelector<HTMLElement>('tr[data-row-id="b1"]');
    click(tr);
    expect(onOpenRow).toHaveBeenCalledTimes(1);
    expect(onOpenRow).toHaveBeenCalledWith(ROWS[6], tr);
  });

  it("영업자가 하나도 없으면 안내 글만 보인다", () => {
    view = mount(<RepBreakdown groups={[]} open={new Set()} onToggle={() => {}} onOpenRow={() => {}} />);
    expect(view.container.querySelectorAll("button[data-rep]")).toHaveLength(0);
    expect(view.container.textContent).toContain("이 기간에 방문접수한 업체가 없습니다.");
  });

  it("제목·설명·범례(방문접수/그중 조회 완료/그중 계약/비율 기준)가 시안 그대로다", () => {
    view = mount(<RepBreakdown groups={[]} open={new Set()} onToggle={() => {}} onOpenRow={() => {}} />);
    const text = view.container.textContent ?? "";
    expect(view.container.querySelector("h2")?.textContent).toBe("영업자별 성과");
    expect(text).toContain("영업자는 방문접수를 등록한 사람입니다. 이름 줄을 누르면 그 영업자가 방문접수한 업체 목록이 줄 아래에 펼쳐집니다. 다시 누르면 접힙니다.");
    expect(text).toContain("방문접수 중 조회·계약");
    expect(text).toContain("그중 조회 완료");
    expect(text).toContain("그중 계약");
    expect(text).toContain("조회율·계약율 = 방문접수 수 대비");
  });
});
