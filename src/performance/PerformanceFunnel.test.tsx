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

  it("제목과 설명은 시안 그대로다", () => {
    view = mount(<PerformanceFunnel stats={statsOf()} filter="all" onPick={() => {}} />);
    expect(view.container.querySelector("h2")?.textContent).toBe("방문접수 → 조회 → 계약");
    expect(view.container.textContent).toContain("막대 길이는 방문접수 수를 100으로 놓은 비율입니다. 막대를 누르면 아래 업체 목록이 그 업체만 보여 줍니다.");
  });
});
