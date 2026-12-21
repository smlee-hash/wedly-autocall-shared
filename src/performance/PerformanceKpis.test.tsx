// @vitest-environment jsdom
// NO.965 「성과」 탭 — 맨 위 숫자 카드 네 장 시험.
import { afterEach, describe, expect, it, vi } from "vitest";
import PerformanceKpis from "./PerformanceKpis";
import { click, mount, statsOf, type Mounted } from "./perf-test-utils";

let view: Mounted | null = null;
afterEach(() => {
  view?.unmount();
  view = null;
});

function card(kind: "all" | "lookup" | "contract"): HTMLButtonElement {
  const el = view?.container.querySelector<HTMLButtonElement>(`[data-kpi="${kind}"]`);
  if (!el) throw new Error(`${kind} 카드를 찾지 못했습니다`);
  return el;
}

describe("PerformanceKpis", () => {
  const stats = statsOf({ visit: 8, lookup: 5, contract: 3, fund: 2, cert: 1 });

  it("방문접수·조회 완료·계약 카드가 건수와 비율을 보이고, 네 번째 카드는 분야별 건수를 보인다", () => {
    view = mount(<PerformanceKpis stats={stats} filter="all" onPick={() => {}} />);
    expect(card("all").textContent).toBe("방문접수8건기준이 되는 수");
    expect(card("lookup").textContent).toBe("조회 완료5건조회율 62.5%");
    expect(card("contract").textContent).toBe("계약3건계약율 37.5%");
    const types = [...view.container.querySelectorAll("div")].find((d) => d.textContent === "계약 분야자금조달2건기업인증1건");
    expect(types?.querySelector("button")).toBeNull();
  });

  it("방문접수가 0건이면 비율은 「—」", () => {
    view = mount(<PerformanceKpis stats={statsOf()} filter="all" onPick={() => {}} />);
    expect(card("lookup").textContent).toBe("조회 완료0건조회율 —");
    expect(card("contract").textContent).toBe("계약0건계약율 —");
  });

  it("지금 업체 표 거르기와 같은 카드만 눌린 것으로 알린다", () => {
    view = mount(<PerformanceKpis stats={stats} filter="lookup" onPick={() => {}} />);
    expect(card("all").getAttribute("aria-pressed")).toBe("false");
    expect(card("lookup").getAttribute("aria-pressed")).toBe("true");
    expect(card("contract").getAttribute("aria-pressed")).toBe("false");
    view.render(<PerformanceKpis stats={stats} filter="all" onPick={() => {}} />);
    expect(card("all").getAttribute("aria-pressed")).toBe("true");
  });

  it("카드를 누르면 그 거르기 값으로 onPick 을 부른다", () => {
    const onPick = vi.fn();
    view = mount(<PerformanceKpis stats={stats} filter="all" onPick={onPick} />);
    click(card("contract"));
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith("contract");
    click(card("all"));
    expect(onPick).toHaveBeenLastCalledWith("all");
  });

  it("네 장 모두 시안 카드 모양(한 겹·12px 모서리·1px 테두리·그림자 없음)이고 마우스를 올리면 파란 테두리가 된다", () => {
    // 눌린 카드가 없는 거르기(자금조달)로 그려 눌림 색이 기본 테두리를 덮지 않게 한다
    view = mount(<PerformanceKpis stats={stats} filter="fund" onPick={() => {}} />);
    const fourth = view.container.querySelector<HTMLElement>(".cursor-default");
    const cards = [card("all"), card("lookup"), card("contract"), fourth];
    expect(cards).toHaveLength(4);
    for (const el of cards) {
      const className = el?.className ?? "";
      expect(className).toContain("rounded-xl");
      expect(className).toContain("border-wedly-bd");
      expect(className).toContain("hover:border-wedly-bd-blue");
      expect(className).not.toContain("shadow");
    }
    // 네 번째 카드는 누르는 카드가 아니라서 손 모양이 아니다
    expect(fourth?.tagName).toBe("DIV");
  });

  it("눌린 카드는 강조 테두리 + 안쪽 1px 강조 고리이고, 눌리지 않은 카드는 고리가 없다", () => {
    view = mount(<PerformanceKpis stats={stats} filter="lookup" onPick={() => {}} />);
    expect(card("lookup").className).toContain("border-wedly-accent");
    expect(card("lookup").className).toContain("ring-1");
    expect(card("lookup").className).toContain("ring-inset");
    expect(card("all").className).not.toContain("ring-inset");
    expect(card("contract").className).not.toContain("ring-inset");
  });
});

// NO.1033 — 조회율은 다음 영업일이 오지 않은 방문접수를 뺀 바탕으로 낸다. 건수·계약율은 그대로
describe("PerformanceKpis 다음 영업일 전 접수(NO.1033)", () => {
  const stats = statsOf({ visit: 8, lookup: 5, contract: 3, fund: 2, cert: 1 });

  it("rateBase 를 주면 조회율은 그 바탕(4 ÷ 6)으로 내고, 뺀 건수를 카드 아래에 알린다 — 건수·계약율은 그대로", () => {
    view = mount(<PerformanceKpis stats={stats} rateBase={{ visit: 6, lookup: 4, excluded: 2 }} filter="all" onPick={() => {}} />);
    expect(card("all").textContent).toBe("방문접수8건기준이 되는 수");
    expect(card("lookup").textContent).toBe("조회 완료5건조회율 66.7%다음 영업일 종료 전 접수 2건 제외");
    expect(card("lookup").querySelector('[data-perf-note="rate-excluded"]')?.textContent).toBe("다음 영업일 종료 전 접수 2건 제외");
    expect(card("contract").textContent).toBe("계약3건계약율 37.5%");
  });

  it("뺀 접수가 0건이면 알림이 없고, 바탕이 0건이면 조회율은 「—」다", () => {
    view = mount(<PerformanceKpis stats={stats} rateBase={{ visit: 8, lookup: 5, excluded: 0 }} filter="all" onPick={() => {}} />);
    expect(card("lookup").textContent).toBe("조회 완료5건조회율 62.5%");
    expect(view.container.querySelector('[data-perf-note="rate-excluded"]')).toBeNull();
    view.render(<PerformanceKpis stats={statsOf({ visit: 1, lookup: 1 })} rateBase={{ visit: 0, lookup: 0, excluded: 1 }} filter="all" onPick={() => {}} />);
    expect(card("lookup").textContent).toBe("조회 완료1건조회율 —다음 영업일 종료 전 접수 1건 제외");
  });
});

