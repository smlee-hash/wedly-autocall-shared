// @vitest-environment jsdom
// NO.965 「성과」 탭 — 방문접수 → 조회 → 계약 깔때기 화면 시험.
import { afterEach, describe, expect, it, vi } from "vitest";
import PerformanceFunnel, { funnelWidth } from "./PerformanceFunnel";
import { click, mount, statsOf, type Mounted } from "./perf-test-utils";

let view: Mounted | null = null;
afterEach(() => {
  view?.unmount();
  view = null;
});

describe("funnelWidth", () => {
  it("방문접수 수를 100으로 놓은 비율이고, 건수가 있으면 최소 1.5%", () => {
    expect(funnelWidth(50, 100)).toBe(50);
    expect(funnelWidth(100, 100)).toBe(100);
    expect(funnelWidth(1, 200)).toBe(1.5);
  });

  it("건수가 0 이거나 방문접수가 0 이면 폭 0", () => {
    expect(funnelWidth(0, 10)).toBe(0);
    expect(funnelWidth(5, 0)).toBe(0);
    expect(funnelWidth(0, 0)).toBe(0);
  });

  // NO.1001 J10 — 계약일 기준이면 계약 수가 방문접수 수보다 클 수 있다
  it("건수가 방문접수 수보다 커도 폭은 100 을 넘지 않는다(최소 1.5 규칙은 그대로)", () => {
    expect(funnelWidth(3, 2)).toBe(100);
    expect(funnelWidth(250, 100)).toBe(100);
    expect(funnelWidth(100, 100)).toBe(100);
    expect(funnelWidth(1, 1)).toBe(100);
    expect(funnelWidth(1, 1000)).toBe(1.5);
    expect(funnelWidth(0, 1000)).toBe(0);
  });
});

function step(name: "all" | "lookup" | "contract"): HTMLButtonElement {
  const el = view?.container.querySelector<HTMLButtonElement>(`[data-funnel="${name}"]`);
  if (!el) throw new Error(`${name} 막대를 찾지 못했습니다`);
  return el;
}

describe("PerformanceFunnel", () => {
  it("세 줄의 건수·비율·막대 폭과 아래 설명 두 줄을 그린다", () => {
    view = mount(<PerformanceFunnel stats={statsOf({ visit: 8, lookup: 5, contract: 3 })} filter="all" onPick={() => {}} />);
    expect(step("all").textContent).toBe("방문접수8건");
    expect(step("lookup").textContent).toBe("조회5건 · 조회율 62.5%");
    expect(step("contract").textContent).toBe("계약3건 · 계약율 37.5%");
    expect(step("all").querySelector<HTMLElement>("[data-funnel-bar]")?.style.width).toBe("100%");
    expect(step("lookup").querySelector<HTMLElement>("[data-funnel-bar]")?.style.width).toBe("62.5%");
    expect(step("contract").querySelector<HTMLElement>("[data-funnel-bar]")?.style.width).toBe("37.5%");
    expect(view.container.textContent).toContain("조회 안 된 업체 3건");
    expect(view.container.textContent).toContain("조회한 업체 중 계약 60.0%");
  });

  it("방문접수가 0건이면 막대 폭 0·비율 「—」로 그린다", () => {
    view = mount(<PerformanceFunnel stats={statsOf()} filter="all" onPick={() => {}} />);
    expect(step("lookup").textContent).toBe("조회0건 · 조회율 —");
    expect(step("lookup").querySelector<HTMLElement>("[data-funnel-bar]")?.style.width).toBe("0%");
    expect(view.container.textContent).toContain("조회한 업체 중 계약 —");
  });

  it("막대 줄을 누르면 그 거르기 값으로 onPick 을 부르고, 지금 거르기와 같은 줄만 눌린 것으로 알린다", () => {
    const onPick = vi.fn();
    view = mount(<PerformanceFunnel stats={statsOf({ visit: 4, lookup: 2, contract: 1 })} filter="lookup" onPick={onPick} />);
    expect(step("all").getAttribute("aria-pressed")).toBe("false");
    expect(step("lookup").getAttribute("aria-pressed")).toBe("true");
    expect(step("contract").getAttribute("aria-pressed")).toBe("false");
    click(step("contract"));
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith("contract");
  });

  it("계약 수가 방문접수 수보다 커도 막대 폭은 100% 를 넘지 않고, 글자는 실제 값 그대로다", () => {
    view = mount(<PerformanceFunnel stats={statsOf({ visit: 2, lookup: 1, contract: 5 })} filter="all" onPick={() => {}} contractByDate />);
    for (const name of ["all", "lookup", "contract"] as const) {
      expect(parseFloat(step(name).querySelector<HTMLElement>("[data-funnel-bar]")?.style.width ?? "")).toBeLessThanOrEqual(100);
    }
    expect(step("lookup").querySelector<HTMLElement>("[data-funnel-bar]")?.style.width).toBe("50%");
    expect(step("contract").querySelector<HTMLElement>("[data-funnel-bar]")?.style.width).toBe("100%");
    expect(step("contract").textContent).toBe("계약5건 · 계약율 250.0%");
  });

  it("contractByDate 가 참이면 아래 줄이 「계약은 계약일이 이 기간인 업체 수입니다」로 바뀌고 옛 줄은 없다", () => {
    view = mount(<PerformanceFunnel stats={statsOf({ visit: 8, lookup: 5, contract: 3 })} filter="all" onPick={() => {}} contractByDate />);
    expect(view.container.textContent).toContain("계약은 계약일이 이 기간인 업체 수입니다");
    expect(view.container.textContent).not.toContain("조회한 업체 중 계약");
    // 나머지 줄은 그대로
    expect(view.container.textContent).toContain("조회 안 된 업체 3건");
    expect(step("contract").textContent).toBe("계약3건 · 계약율 37.5%");
  });

  it("contractByDate 가 없거나 거짓이면 옛 문구 「조회한 업체 중 계약 …」 그대로다", () => {
    view = mount(<PerformanceFunnel stats={statsOf({ visit: 8, lookup: 5, contract: 3 })} filter="all" onPick={() => {}} />);
    expect(view.container.textContent).toContain("조회한 업체 중 계약 60.0%");
    expect(view.container.textContent).not.toContain("계약은 계약일이 이 기간인 업체 수입니다");
    view.render(<PerformanceFunnel stats={statsOf({ visit: 8, lookup: 5, contract: 3 })} filter="all" onPick={() => {}} contractByDate={false} />);
    expect(view.container.textContent).toContain("조회한 업체 중 계약 60.0%");
    expect(view.container.textContent).not.toContain("계약은 계약일이 이 기간인 업체 수입니다");
  });

  it("제목과 설명은 시안 그대로다", () => {
    view = mount(<PerformanceFunnel stats={statsOf()} filter="all" onPick={() => {}} />);
    expect(view.container.querySelector("h2")?.textContent).toBe("방문접수 → 조회 → 계약");
    expect(view.container.textContent).toContain("막대 길이는 방문접수 수를 100으로 놓은 비율입니다. 막대를 누르면 아래 업체 목록이 그 업체만 보여 줍니다.");
  });
});

// NO.1033 — 조회율 글자만 다음 영업일 전 접수를 뺀 바탕으로 낸다. 막대 길이·건수·계약율은 그대로
describe("PerformanceFunnel 다음 영업일 전 접수(NO.1033)", () => {
  it("rateBase 를 주면 조회율 글자는 그 바탕(4 ÷ 6)이고, 막대 폭·계약율·조회 안 된 업체 수는 그대로다", () => {
    const stats = statsOf({ visit: 8, lookup: 5, contract: 3 });
    view = mount(<PerformanceFunnel stats={stats} rateBase={{ visit: 6, lookup: 4, excluded: 2 }} filter="all" onPick={() => {}} />);
    expect(step("lookup").textContent).toBe("조회5건 · 조회율 66.7%");
    expect(step("contract").textContent).toBe("계약3건 · 계약율 37.5%");
    expect(step("lookup").querySelector<HTMLElement>("[data-funnel-bar]")?.style.width).toBe("62.5%");
    expect(view.container.textContent).toContain("조회 안 된 업체 3건 · 조회율은 다음 영업일 종료 전 접수 2건 제외");
    expect(view.container.querySelector('[data-perf-note="rate-excluded"]')?.textContent).toBe(" · 조회율은 다음 영업일 종료 전 접수 2건 제외");
  });

  it("뺀 접수가 0건이면 알림이 없다", () => {
    view = mount(<PerformanceFunnel stats={statsOf({ visit: 8, lookup: 5, contract: 3 })} rateBase={{ visit: 8, lookup: 5, excluded: 0 }} filter="all" onPick={() => {}} />);
    expect(step("lookup").textContent).toBe("조회5건 · 조회율 62.5%");
    expect(view.container.querySelector('[data-perf-note="rate-excluded"]')).toBeNull();
  });
});

