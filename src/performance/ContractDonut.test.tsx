// @vitest-environment jsdom
// NO.965 「성과」 탭 — 계약 분야 도넛과 범례 시험(비었을 때·분야 하나·분야 둘, 범례 누르기, 비율).
import { afterEach, describe, expect, it, vi } from "vitest";
import ContractDonut, { donutSlicePath } from "./ContractDonut";
import { click, mount, statsOf, type Mounted } from "./perf-test-utils";

let view: Mounted | null = null;
afterEach(() => {
  view?.unmount();
  view = null;
});

function legend(kind: "fund" | "cert"): HTMLButtonElement {
  const el = view?.container.querySelector<HTMLButtonElement>(`[data-kind="${kind}"]`);
  if (!el) throw new Error(`${kind} 범례를 찾지 못했습니다`);
  return el;
}

describe("donutSlicePath", () => {
  it("위(-90도)에서 오른쪽(0도)까지 사분원의 바깥 호·안쪽 호 경로", () => {
    expect(donutSlicePath(-Math.PI / 2, 0)).toBe("M 75.00 13.00 A 62 62 0 0 1 137.00 75.00 L 115.00 75.00 A 40 40 0 0 0 75.00 35.00 Z");
  });

  it("조각이 반원보다 크면 큰 호 표시(1)를 쓴다", () => {
    expect(donutSlicePath(-Math.PI / 2, Math.PI)).toContain("A 62 62 0 1 1");
    expect(donutSlicePath(-Math.PI / 2, 0)).toContain("A 62 62 0 0 1");
  });
});

describe("ContractDonut", () => {
  it("계약이 없으면 빈 회색 고리와 안내 글, 가운데 0, 비율 「—」", () => {
    view = mount(<ContractDonut stats={statsOf({ visit: 5 })} filter="all" onPick={() => {}} />);
    expect(view.container.querySelector('[data-ring="empty"]')?.getAttribute("r")).toBe("51");
    expect(view.container.querySelectorAll("[data-slice]")).toHaveLength(0);
    expect(view.container.textContent).toContain("이 기간에는 계약이 없습니다.");
    expect(legend("fund").textContent).toBe("자금조달0건—");
    expect(legend("cert").textContent).toBe("기업인증0건—");
    expect(view.container.querySelector("svg")?.textContent).toBe("0계약");
  });

  it("분야가 하나뿐이면 조각 없이 한 색 고리, 그 분야 100.0%", () => {
    view = mount(<ContractDonut stats={statsOf({ visit: 9, contract: 4, cert: 4 })} filter="all" onPick={() => {}} />);
    expect(view.container.querySelector('[data-ring="cert"]')?.getAttribute("r")).toBe("51");
    expect(view.container.querySelectorAll("[data-slice]")).toHaveLength(0);
    expect(legend("cert").textContent).toBe("기업인증4건100.0%");
    expect(legend("fund").textContent).toBe("자금조달0건0.0%");
    expect(view.container.textContent).not.toContain("이 기간에는 계약이 없습니다.");
  });

  it("분야가 둘이면 부채꼴 조각 둘(위에서 시계 방향, 자금조달 먼저), 가운데는 합계", () => {
    view = mount(<ContractDonut stats={statsOf({ visit: 9, contract: 4, fund: 3, cert: 1 })} filter="all" onPick={() => {}} />);
    const slices = [...view.container.querySelectorAll("[data-slice]")];
    expect(slices.map((s) => s.getAttribute("data-slice"))).toEqual(["fund", "cert"]);
    expect(slices[0].getAttribute("d")?.startsWith("M 75.00 13.00 A 62 62 0 1 1")).toBe(true);
    expect(slices[1].getAttribute("d")?.startsWith("M 13.00 75.00 A 62 62 0 0 1")).toBe(true);
    expect(view.container.querySelector("svg")?.textContent).toBe("4계약");
    expect(legend("fund").textContent).toBe("자금조달3건75.0%");
    expect(legend("cert").textContent).toBe("기업인증1건25.0%");
  });

  it("범례를 누르면 그 분야로 거르고, 이미 그 분야로 걸러져 있으면 「전체」로 푼다", () => {
    const onPick = vi.fn();
    view = mount(<ContractDonut stats={statsOf({ contract: 4, fund: 3, cert: 1 })} filter="all" onPick={onPick} />);
    click(legend("fund"));
    expect(onPick).toHaveBeenLastCalledWith("fund");

    view.render(<ContractDonut stats={statsOf({ contract: 4, fund: 3, cert: 1 })} filter="fund" onPick={onPick} />);
    expect(legend("fund").getAttribute("aria-pressed")).toBe("true");
    expect(legend("cert").getAttribute("aria-pressed")).toBe("false");
    click(legend("fund"));
    expect(onPick).toHaveBeenLastCalledWith("all");
    click(legend("cert"));
    expect(onPick).toHaveBeenLastCalledWith("cert");
    expect(onPick).toHaveBeenCalledTimes(3);
  });

  it("차트는 이름이 붙은 그림(role=img)이고, 경정청구는 세지 않는다는 설명이 있다", () => {
    view = mount(<ContractDonut stats={statsOf()} filter="all" onPick={() => {}} />);
    expect(view.container.querySelector("svg")?.getAttribute("role")).toBe("img");
    expect(view.container.querySelector("svg")?.getAttribute("aria-label")).toBe("계약 분야 비율");
    expect(view.container.textContent).toContain("경정청구 계약은 세지 않습니다. 분야를 누르면 그 분야 업체만 봅니다.");
  });
});
