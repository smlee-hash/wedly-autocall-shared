// @vitest-environment jsdom
// NO.965 「성과」 탭 — 조회·계약 흐름 차트 시험(방문접수가 있는 주만 그리기·이번 주 점선·마우스/키보드 설명·풍선 자리·좁은 배치·일/주/월 탭).
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WeeklyChart from "./WeeklyChart";
import type { PerfGrain } from "./performance-view";
import { blur, click, focus, hover, keydown, mount, pointer, stubClientWidth, stubOffsetSize, unhover, weekOf, type Mounted } from "./perf-test-utils";

let view: Mounted | null = null;
let restoreWidth: (() => void) | null = null;
let restoreSize: (() => void) | null = null;
beforeEach(() => {
  restoreWidth = stubClientWidth(900);
});
afterEach(() => {
  view?.unmount();
  view = null;
  restoreWidth?.();
  restoreWidth = null;
  restoreSize?.();
  restoreSize = null;
});

// 방문접수가 있는 주만 넘어온다(시안처럼 빈 주를 채우지 않는다):
// 11/23 주(방문 2·조회 1·계약 1) → 12/07 주(3·3·0) → 12/14 주(이번 주, 1·0·0). 11/30 주는 방문접수가 없어 아예 없다.
const WEEKS = [
  weekOf("2026-11-23", { visit: 2, lookup: 1, contract: 1, fund: 1 }),
  weekOf("2026-12-07", { visit: 3, lookup: 3 }),
  weekOf("2026-12-14", { visit: 1, lookup: 0 }, { current: true }),
];

function col(start: string): SVGGElement {
  const el = view?.container.querySelector<SVGGElement>(`g[data-slot="${start}"]`);
  if (!el) throw new Error(`${start} 주 칸을 찾지 못했습니다`);
  return el;
}
function tipLines(): string[] {
  return [...(view?.container.querySelectorAll("[data-chart-tip] > div") ?? [])].map((d) => d.textContent ?? "");
}
function tipBox(): HTMLElement {
  const el = view?.container.querySelector<HTMLElement>("[data-chart-tip]");
  if (!el) throw new Error("설명 풍선을 찾지 못했습니다");
  return el;
}
function status(): HTMLElement {
  const el = view?.container.querySelector<HTMLElement>('[role="status"]');
  if (!el) throw new Error("설명 자리를 찾지 못했습니다");
  return el;
}

describe("WeeklyChart 그리기", () => {
  it("방문접수가 있는 주만 칸·점이 있다 — 빈 주(11/30)를 0건으로 채우지 않는다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect([...view.container.querySelectorAll("g[data-slot]")].map((g) => g.getAttribute("data-slot"))).toEqual(["2026-11-23", "2026-12-07", "2026-12-14"]);
    expect(view.container.querySelector('[data-point="2026-11-30"]')).toBeNull();
    expect(view.container.querySelectorAll('[data-mark="rate"]')).toHaveLength(3);
    expect(view.container.querySelectorAll('[data-mark="lookup"]')).toHaveLength(3);
    expect(view.container.querySelectorAll('[data-mark="contract"]')).toHaveLength(3);
  });

  it("세 줄(조회율·조회 수·계약 수) 모두 이웃한 두 주마다 한 구간씩, 두 구간이다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelectorAll('line[data-series="rate"]')).toHaveLength(2);
    expect(view.container.querySelectorAll('line[data-series="lookup"]')).toHaveLength(2);
    expect(view.container.querySelectorAll('line[data-series="contract"]')).toHaveLength(2);
  });

  it("이번 주로 이어지는 마지막 구간만 점선(5 4)이고, 선 굵기는 2px 이다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const lookup = [...view.container.querySelectorAll('line[data-series="lookup"]')];
    expect(lookup.map((l) => l.getAttribute("stroke-dasharray"))).toEqual([null, "5 4"]);
    expect(lookup.map((l) => l.getAttribute("stroke-width"))).toEqual(["2", "2"]);
    const rate = [...view.container.querySelectorAll('line[data-series="rate"]')];
    expect(rate.map((l) => l.getAttribute("stroke-dasharray"))).toEqual([null, "5 4"]);
  });

  it("이번 주 점은 속이 빈 점(흰 칠 + 색 테두리), 지난 주 점은 색을 채운다 — WEDLY 색 이름으로만", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const lookupOf = (w: string) => view?.container.querySelector(`[data-point="${w}"] [data-mark="lookup"]`)?.getAttribute("class") ?? "";
    expect(lookupOf("2026-12-14")).toContain("fill-white");
    expect(lookupOf("2026-12-14")).toContain("stroke-wedly-bd-blue");
    expect(lookupOf("2026-12-07")).toContain("fill-wedly-bd-blue");
    expect(view.container.querySelector('[data-point="2026-12-07"] [data-mark="rate"]')?.getAttribute("class")).toContain("fill-wedly-navy");
    expect(view.container.querySelector('[data-point="2026-12-07"] [data-mark="contract"]')?.getAttribute("class")).toContain("fill-wedly-accent");
    // 색 값을 직접 쓰지 않는다
    expect(view.container.innerHTML).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/);
  });

  it("칸이 넓으면 점 옆에 조회율을 소수 첫째 자리까지 적는다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const rates = [...view.container.querySelectorAll("svg text")].map((t) => t.textContent ?? "").filter((t) => /\.\d%$/.test(t));
    expect(rates).toEqual(["50.0%", "100.0%", "0.0%"]);
  });

  // 계약은 계약일로 세므로(NO.1001) 한 묶음의 계약 수가 조회 수보다 많을 수 있다 — 그때 글자 자리가 그대로면 두 숫자가 겹친다.
  it("조회 수가 더 많거나 같으면 조회 수는 점 위·계약 수는 점 아래, 계약 수가 더 많으면 서로 바꿔 적는다", () => {
    view = mount(<WeeklyChart points={[weekOf("2026-11-23", { visit: 4, lookup: 3, contract: 1 }), weekOf("2026-12-07", { visit: 3, lookup: 2, contract: 2 }), weekOf("2026-12-14", { visit: 3, lookup: 2, contract: 3 }, { current: true })]} />);
    const gaps = (start: string) => {
      const g = view?.container.querySelector(`[data-point="${start}"]`);
      const [lookupText, contractText] = [...(g?.querySelectorAll("text") ?? [])].slice(-2);
      const lookupY = Number(g?.querySelector('[data-mark="lookup"]')?.getAttribute("cy"));
      const contractY = Number(g?.querySelector('[data-mark="contract"]')?.getAttribute("y")) + 4.5;
      return { lookup: Number(lookupText?.getAttribute("y")) - lookupY, contract: Number(contractText?.getAttribute("y")) - contractY, texts: [lookupText?.textContent, contractText?.textContent] };
    };
    expect(gaps("2026-11-23")).toEqual({ lookup: -10, contract: 17, texts: ["3", "1"] });
    expect(gaps("2026-12-07")).toEqual({ lookup: -10, contract: 17, texts: ["2", "2"] });
    expect(gaps("2026-12-14")).toEqual({ lookup: 17, contract: -10, texts: ["2", "3"] });
  });

  it("가로 이름표는 칸이 넓으면 「11/23 주」, 이번 주는 「12/14 (이번 주)」 — 빈 주 이름표는 없다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const labels = [...view.container.querySelectorAll("svg text")].map((t) => t.textContent ?? "").filter((t) => t.includes("/"));
    expect(labels).toEqual(["11/23 주", "12/07 주", "12/14 (이번 주)"]);
  });

  it("범례에 「선을 끊습니다」 안내가 없다(빈 주를 그리지 않으므로 끊길 일이 없다)", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.textContent).not.toContain("선을 끊습니다");
    expect(view.container.textContent).not.toContain("방문접수가 없는 주는");
  });

  it("범례 네 개(조회율·조회 수·계약 수·이번 주 점선)와 제목·차트 이름이 있다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const text = view.container.textContent ?? "";
    expect(view.container.querySelector("h2")?.textContent).toBe("조회·계약 흐름");
    expect(view.container.querySelector("svg")?.getAttribute("aria-label")).toBe("주별 조회율, 조회 수, 계약 수 꺾은선 차트");
    for (const legend of ["조회율 (위)", "조회 수 (아래)", "계약 수 (아래)", "이번 주(아직 조회가 진행 중이라 낮게 보일 수 있음)"]) {
      expect(text).toContain(legend);
    }
  });

  it("차트 높이는 358px, 범례 한 줄의 그림과 글자 사이는 5px 이다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelector("svg")?.getAttribute("class")).toContain("h-[358px]");
    const legendItem = [...view.container.querySelectorAll("span")].find((s) => s.textContent === "조회율 (위)");
    expect(legendItem?.className).toContain("gap-[5px]");
  });

  it("주가 하나도 없으면 점·선 없이 「이 기간에 방문접수하거나 계약한 업체가 없습니다.」만 보인다", () => {
    view = mount(<WeeklyChart points={[]} />);
    expect(view.container.querySelectorAll("g[data-slot]")).toHaveLength(0);
    expect(view.container.querySelectorAll("[data-mark]")).toHaveLength(0);
    expect(view.container.querySelectorAll("line[data-series]")).toHaveLength(0);
    expect(view.container.textContent).toContain("이 기간에 방문접수하거나 계약한 업체가 없습니다.");
    expect(view.container.textContent).not.toContain("이 기간에 방문접수한 업체가 없습니다.");
  });

  // NO.1001 J9 — 설명 문구(계약은 계약일의 주)
  it("설명 문구는 방문접수·조회는 방문접수한 주, 계약은 계약일이 든 주에 센다고 알린다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const note = [...view.container.querySelectorAll("p")].find((p) => (p.textContent ?? "").startsWith("가로는 주"));
    expect(note?.textContent).toBe(
      "가로는 주(월요일 시작)입니다. 방문접수·조회는 방문접수한 주, 계약은 계약일이 든 주에 셉니다. 위 차트는 그 주에 방문접수한 업체 중 지금까지 조회된 비율, 아래 차트는 조회된 업체 수와 계약된 업체 수입니다. 주에 마우스를 올리거나 누르면 그 주의 방문접수·조회·계약 건수가 함께 보입니다.",
    );
    expect(view.container.textContent).not.toContain("가로는 방문접수한 주입니다");
  });
});

// NO.1001 J9 — 계약일 기준이라 방문접수가 0건인 주(11/30)가 끼어 온다: 조회율 원·값은 빼고, 조회 수·계약 수는 그대로 그린다.
describe("WeeklyChart 방문접수 0건인 주(계약만 있는 주)", () => {
  const MIXED = [
    weekOf("2026-11-23", { visit: 2, lookup: 1 }),
    weekOf("2026-11-30", { contract: 2, fund: 1, cert: 1 }),
    weekOf("2026-12-14", { visit: 1, lookup: 1 }, { current: true }),
  ];

  it("조회율 원(rate)은 방문접수가 있는 주에만 있고, 조회 수·계약 수 점은 모든 주에 있다", () => {
    view = mount(<WeeklyChart points={MIXED} />);
    expect(view.container.querySelectorAll('[data-mark="rate"]')).toHaveLength(2);
    expect(view.container.querySelector('[data-point="2026-11-30"] [data-mark="rate"]')).toBeNull();
    expect(view.container.querySelectorAll('[data-point="2026-11-23"] [data-mark="rate"]')).toHaveLength(1);
    expect(view.container.querySelectorAll('[data-point="2026-12-14"] [data-mark="rate"]')).toHaveLength(1);
    expect(view.container.querySelectorAll('[data-mark="lookup"]')).toHaveLength(3);
    expect(view.container.querySelectorAll('[data-mark="contract"]')).toHaveLength(3);
  });

  it("조회율 값 글자도 방문접수가 있는 주에만 적고(「—」·「0.0%」를 적지 않는다), 조회 수·계약 수 글자는 그대로 적는다", () => {
    const mounted = mount(<WeeklyChart points={MIXED} />);
    view = mounted;
    const texts = (week: string) => [...mounted.container.querySelectorAll(`[data-point="${week}"] text`)].map((t) => t.textContent);
    // 순서: (조회율), 조회 수, 계약 수
    expect(texts("2026-11-23")).toEqual(["50.0%", "1", "0"]);
    expect(texts("2026-11-30")).toEqual(["0", "2"]);
    expect(texts("2026-12-14")).toEqual(["100.0%", "1", "0"]);
    const all = [...view.container.querySelectorAll("svg text")].map((t) => t.textContent);
    expect(all).not.toContain("—");
    expect(all.filter((t) => /\.\d%$/.test(t ?? ""))).toEqual(["50.0%", "100.0%"]);
  });

  it("조회율 선은 방문접수 0건인 주를 건너뛰어 앞뒤를 한 구간으로 잇고, 조회 수·계약 수 선은 두 구간이다", () => {
    view = mount(<WeeklyChart points={MIXED} />);
    const rate = [...view.container.querySelectorAll('line[data-series="rate"]')];
    expect(rate).toHaveLength(1);
    // 이번 주로 이어지는 구간이라 점선
    expect(rate[0].getAttribute("stroke-dasharray")).toBe("5 4");
    expect(view.container.querySelectorAll('line[data-series="lookup"]')).toHaveLength(2);
    expect(view.container.querySelectorAll('line[data-series="contract"]')).toHaveLength(2);
  });

  it("방문접수 0건인 주도 칸이 있고, 마우스를 올리면 그 주 계약 건수가 보인다", () => {
    view = mount(<WeeklyChart points={MIXED} />);
    hover(col("2026-11-30"));
    expect(tipLines()).toEqual(["11/30 주", "방문접수0건", "조회 완료0건", "계약2건", "조회율—"]);
    expect(col("2026-11-30").getAttribute("aria-label")).toBe("11/30 주: 방문접수 0건, 조회 0건, 계약 2건, 조회율 —");
  });

  it("방문접수가 모든 주에 있으면(계약일 기준이 아닐 때) 조회율 원이 주마다 있다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelectorAll('[data-mark="rate"]')).toHaveLength(3);
  });
});

describe("WeeklyChart 설명(마우스·키보드)", () => {
  it("처음에는 설명이 없고, 마우스를 올리면 그 주의 방문접수·조회·계약·조회율이 뜬다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelector("[data-chart-tip]")).toBeNull();
    hover(col("2026-12-07"));
    expect(tipLines()).toEqual(["12/07 주", "방문접수3건", "조회 완료3건", "계약0건", "조회율100.0%"]);
    expect(status().contains(tipBox())).toBe(true);
    expect(col("2026-12-07").getAttribute("aria-pressed")).toBe("true");
    expect(col("2026-11-23").getAttribute("aria-pressed")).toBe("false");
  });

  it("마우스를 떼면 설명이 사라진다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-11-23"));
    expect(tipLines()[0]).toBe("11/23 주");
    unhover(col("2026-11-23"));
    expect(view.container.querySelector("[data-chart-tip]")).toBeNull();
  });

  it("키보드 초점이 와도 같은 설명이 뜨고, 초점이 빠지거나 Esc 를 누르면 사라진다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(col("2026-12-07").getAttribute("tabindex")).toBe("0");
    focus(col("2026-12-07"));
    expect(tipLines()[0]).toBe("12/07 주");
    blur(col("2026-12-07"));
    expect(view.container.querySelector("[data-chart-tip]")).toBeNull();
    focus(col("2026-11-23"));
    expect(tipLines()[1]).toBe("방문접수2건");
    keydown(col("2026-11-23"), "Escape");
    expect(view.container.querySelector("[data-chart-tip]")).toBeNull();
  });

  it("누르면(터치) 설명이 뜬다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    click(col("2026-12-07"));
    expect(tipLines()[0]).toBe("12/07 주");
  });

  it("이번 주는 제목에 「이번 주」가 붙고, 칸 이름(aria-label)에 숫자가 모두 들어 있다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-12-14"));
    expect(tipLines()[0]).toBe("12/14 주 · 이번 주");
    expect(col("2026-12-14").getAttribute("aria-label")).toBe("12/14 주: 방문접수 1건, 조회 0건, 계약 0건, 조회율 0.0%");
  });

  it("넓은 배치에서는 설명이 차트 위에 떠 있고(absolute), 안내선은 눌린 주만 켜진다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-12-07"));
    const tip = tipBox();
    expect(tip.className).toContain("absolute");
    expect(tip.className).toContain("pointer-events-none");
    const guideClass = (w: string) => col(w).querySelector("[data-guide]")?.getAttribute("class") ?? "";
    expect(guideClass("2026-12-07")).toContain("opacity-100");
    expect(guideClass("2026-11-23")).toContain("opacity-0");
  });

  it("색 표시: 방문접수·조회·조회율은 9px 네모(모서리 3px), 계약만 8px 네모(모서리 2px) — 동그라미가 아니다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-12-07"));
    const markers = [...tipBox().querySelectorAll("[data-marker]")];
    expect(markers.map((m) => m.getAttribute("data-marker"))).toEqual(["dot", "dot", "square", "dot"]);
    for (const m of markers.filter((x) => x.getAttribute("data-marker") === "dot")) {
      expect(m.getAttribute("class")).toContain("size-[9px]");
      expect(m.getAttribute("class")).toContain("rounded-[3px]");
    }
    const square = markers.find((x) => x.getAttribute("data-marker") === "square");
    expect(square?.getAttribute("class")).toContain("size-2");
    expect(square?.getAttribute("class")).toContain("rounded-[2px]");
    expect(tipBox().innerHTML).not.toContain("rounded-full");
  });
});

describe("WeeklyChart 설명 풍선 자리(실제로 잰 크기)", () => {
  // 폭 900 → 세 주의 칸 폭 278 → 점 x 는 185 · 463 · 741
  it("안내선 오른쪽 18px 에 두고, 세로는 풍선 가운데를 두 칸 가운데(175)에 맞춘다", () => {
    restoreSize = stubOffsetSize(150, 100);
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-11-23"));
    expect(tipBox().style.left).toBe("203px");
    expect(tipBox().style.top).toBe("125px");
  });

  it("오른쪽이 모자라면 안내선 왼쪽 18px 에 둔다 — 풍선 폭이 클수록 더 일찍 왼쪽으로 넘어간다", () => {
    restoreSize = stubOffsetSize(150, 100);
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-12-14"));
    expect(tipBox().style.left).toBe("573px");
    unhover(col("2026-12-14"));
    restoreSize?.();
    restoreSize = stubOffsetSize(400, 100);
    hover(col("2026-12-07"));
    // 463 + 18 + 400 = 881 ≤ 896 → 아직 오른쪽
    expect(tipBox().style.left).toBe("481px");
    hover(col("2026-12-14"));
    // 741 + 18 + 400 = 1159 > 896 → 왼쪽 = 741 − 18 − 400
    expect(tipBox().style.left).toBe("323px");
  });

  it("풍선이 차트 상자보다 높으면 위·아래 4px 안쪽으로 가둔다", () => {
    restoreSize = stubOffsetSize(150, 400);
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-11-23"));
    // 위: max(175 − 200, 4) = 4, 아래 한계: 358 − 400 − 4 = −46 → 작은 쪽
    expect(tipBox().style.top).toBe("-46px");
  });

  it("좁은 배치에서는 직접 정한 자리를 두지 않는다(차트 아래에 붙는다)", () => {
    restoreWidth?.();
    restoreWidth = stubClientWidth(400);
    restoreSize = stubOffsetSize(150, 100);
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-12-07"));
    expect(tipBox().style.left).toBe("");
    expect(tipBox().style.top).toBe("");
  });
});

describe("WeeklyChart 좁은 배치", () => {
  it("상자 폭이 560px 보다 좁으면 설명을 차트 아래에 두 칸으로 붙이고, 칸이 96px 보다 좁으면 이름표를 짧게 쓴다", () => {
    restoreWidth?.();
    // 세 칸이 (300 − 왼쪽 46 − 오른쪽 20) ÷ 3 = 78px 로 96px 보다 좁다(차트 최소 폭)
    restoreWidth = stubClientWidth(300);
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelector("[data-narrow]")?.getAttribute("data-narrow")).toBe("true");
    hover(col("2026-12-07"));
    const tip = tipBox();
    expect(tip.className).toContain("grid-cols-2");
    expect(tip.className).not.toContain("absolute");
    const labels = [...view.container.querySelectorAll("svg text")].map((t) => t.textContent ?? "").filter((t) => t.includes("/") || t.includes("이번"));
    expect(labels).toEqual(["11/23", "12/07", "이번 주"]);
  });

  it("560px 부터는 넓은 배치다", () => {
    restoreWidth?.();
    restoreWidth = stubClientWidth(560);
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelector("[data-narrow]")?.getAttribute("data-narrow")).toBe("false");
  });
});

// 묶는 단위 탭(일별·주별·월별) — 점은 부르는 쪽이 단위에 맞게 묶어 넘기고, 이 차트는 이름·설명·범례를 단위에 맞게 보여 준다.
const DAYS = [
  weekOf("2026-12-13", { visit: 2, lookup: 1, contract: 1, fund: 1 }),
  weekOf("2026-12-14", { visit: 3, lookup: 3 }),
  weekOf("2026-12-15", { visit: 1, lookup: 0 }, { current: true }),
];
const MONTHS = [
  weekOf("2026-10-01", { visit: 4, lookup: 2 }),
  weekOf("2026-11-01", { visit: 5, lookup: 5, contract: 2, cert: 2 }),
  weekOf("2026-12-01", { visit: 2, lookup: 1 }, { current: true }),
];
const DAY_NOTE =
  "가로는 날짜입니다. 방문접수·조회는 방문접수한 날, 계약은 계약일에 셉니다. 위 차트는 그날 방문접수한 업체 중 지금까지 조회된 비율, 아래 차트는 조회된 업체 수와 계약된 업체 수입니다. 날짜에 마우스를 올리거나 누르면 그날의 방문접수·조회·계약 건수가 함께 보입니다.";
const MONTH_NOTE =
  "가로는 달입니다. 방문접수·조회는 방문접수한 달, 계약은 계약일이 든 달에 셉니다. 위 차트는 그 달에 방문접수한 업체 중 지금까지 조회된 비율, 아래 차트는 조회된 업체 수와 계약된 업체 수입니다. 달에 마우스를 올리거나 누르면 그 달의 방문접수·조회·계약 건수가 함께 보입니다.";

function tabButtons(): HTMLButtonElement[] {
  return [...(view?.container.querySelectorAll<HTMLButtonElement>('[role="tablist"] [role="tab"]') ?? [])];
}
function noteStartingWith(prefix: string): string | undefined {
  return [...(view?.container.querySelectorAll("p") ?? [])].find((p) => (p.textContent ?? "").startsWith(prefix))?.textContent ?? undefined;
}
function axisTexts(): string[] {
  return [...(view?.container.querySelectorAll("svg text") ?? [])].map((t) => t.textContent ?? "").filter((t) => /\d\/\d|월|오늘|이번/.test(t));
}

/** 부모가 고른 단위를 쥐는 흉내 — 탭을 누르면 단위가 바뀌어 다시 그려진다 */
function Harness({ initial = "week" }: { initial?: PerfGrain }) {
  const [grain, setGrain] = useState<PerfGrain>(initial);
  return <WeeklyChart points={WEEKS} grain={grain} onGrain={setGrain} />;
}

describe("WeeklyChart 묶는 단위 탭", () => {
  it("onGrain 을 안 주면 탭 줄도 탭 패널 표시도 없다(예전 그림 그대로)", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelector('[role="tablist"]')).toBeNull();
    expect(view.container.querySelector('[role="tab"]')).toBeNull();
    expect(view.container.querySelector('[role="tabpanel"]')).toBeNull();
  });

  it("onGrain 을 주면 「일별·주별·월별」 탭 셋이 있고, 고른 단위(주별)만 aria-selected·tabIndex 0 이다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" onGrain={() => {}} />);
    const list = view.container.querySelector('[role="tablist"]');
    expect(list?.getAttribute("aria-label")).toBe("묶는 단위");
    expect(tabButtons().map((b) => b.textContent)).toEqual(["일별", "주별", "월별"]);
    expect(tabButtons().map((b) => b.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    expect(tabButtons().map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
    expect(tabButtons().map((b) => b.getAttribute("type"))).toEqual(["button", "button", "button"]);
  });

  it("탭은 h2 와 같은 머리 줄 오른쪽에 있다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" onGrain={() => {}} />);
    const header = view.container.querySelector("h2")?.parentElement;
    expect(header?.className).toContain("justify-between");
    expect(header?.contains(view.container.querySelector('[role="tablist"]'))).toBe(true);
  });

  it("고른 탭은 남색 바탕·흰 글자, 나머지는 보조 글자색 — WEDLY 색 이름으로만", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="month" onGrain={() => {}} />);
    const [day, , month] = tabButtons();
    expect(month.className).toContain("bg-wedly-navy");
    expect(month.className).toContain("text-white");
    expect(day.className).toContain("text-wedly-t2");
    expect(day.className).not.toContain("bg-wedly-navy");
    expect(view.container.innerHTML).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/);
  });

  it("차트 상자가 탭 패널이고, 고른 탭이 그 이름이며 모든 탭이 그 패널을 가리킨다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="day" onGrain={() => {}} />);
    const panel = view.container.querySelector<HTMLElement>('[role="tabpanel"]');
    expect(panel?.id).toMatch(/-panel$/);
    expect(panel?.querySelector("svg")?.getAttribute("aria-label")).toBe("일별 조회율, 조회 수, 계약 수 꺾은선 차트");
    expect(panel?.getAttribute("aria-labelledby")).toBe(tabButtons()[0].id);
    expect(tabButtons().map((b) => b.getAttribute("aria-controls"))).toEqual([panel?.id, panel?.id, panel?.id]);
    expect(new Set(tabButtons().map((b) => b.id)).size).toBe(3);
  });

  it("탭을 누르면 그 단위로 onGrain 을 부른다", () => {
    const onGrain = vi.fn();
    view = mount(<WeeklyChart points={WEEKS} grain="week" onGrain={onGrain} />);
    click(tabButtons()[0]);
    expect(onGrain).toHaveBeenLastCalledWith("day");
    click(tabButtons()[2]);
    expect(onGrain).toHaveBeenLastCalledWith("month");
    expect(onGrain).toHaveBeenCalledTimes(2);
  });

  it("오른쪽 화살표는 다음 탭을 고르고 그 탭에 초점을 옮긴다 — 끝에서는 맨 앞으로 돈다", () => {
    const onGrain = vi.fn();
    view = mount(<WeeklyChart points={WEEKS} grain="week" onGrain={onGrain} />);
    keydown(tabButtons()[1], "ArrowRight");
    expect(onGrain).toHaveBeenLastCalledWith("month");
    expect(document.activeElement).toBe(tabButtons()[2]);
    keydown(tabButtons()[2], "ArrowRight");
    expect(onGrain).toHaveBeenLastCalledWith("day");
    expect(document.activeElement).toBe(tabButtons()[0]);
  });

  it("왼쪽 화살표는 앞 탭을 고르고 그 탭에 초점을 옮긴다 — 맨 앞에서는 맨 끝으로 돈다", () => {
    const onGrain = vi.fn();
    view = mount(<WeeklyChart points={WEEKS} grain="week" onGrain={onGrain} />);
    keydown(tabButtons()[1], "ArrowLeft");
    expect(onGrain).toHaveBeenLastCalledWith("day");
    expect(document.activeElement).toBe(tabButtons()[0]);
    keydown(tabButtons()[0], "ArrowLeft");
    expect(onGrain).toHaveBeenLastCalledWith("month");
    expect(document.activeElement).toBe(tabButtons()[2]);
  });

  it("Home 은 맨 앞 탭(일별), End 는 맨 끝 탭(월별)으로 간다", () => {
    const onGrain = vi.fn();
    view = mount(<WeeklyChart points={WEEKS} grain="week" onGrain={onGrain} />);
    keydown(tabButtons()[1], "End");
    expect(onGrain).toHaveBeenLastCalledWith("month");
    expect(document.activeElement).toBe(tabButtons()[2]);
    keydown(tabButtons()[2], "Home");
    expect(onGrain).toHaveBeenLastCalledWith("day");
    expect(document.activeElement).toBe(tabButtons()[0]);
  });

  it("그 밖의 키는 단위를 바꾸지 않는다", () => {
    const onGrain = vi.fn();
    view = mount(<WeeklyChart points={WEEKS} grain="week" onGrain={onGrain} />);
    keydown(tabButtons()[1], "ArrowDown");
    keydown(tabButtons()[1], "a");
    expect(onGrain).not.toHaveBeenCalled();
  });

  it("부모가 단위를 쥐면 화살표를 누른 대로 고른 탭(aria-selected·tabIndex)이 따라 바뀐다", () => {
    view = mount(<Harness />);
    keydown(tabButtons()[1], "ArrowRight");
    expect(tabButtons().map((b) => b.getAttribute("aria-selected"))).toEqual(["false", "false", "true"]);
    expect(tabButtons().map((b) => b.tabIndex)).toEqual([-1, -1, 0]);
    expect(document.activeElement).toBe(tabButtons()[2]);
    expect(view.container.querySelector('[role="tabpanel"]')?.getAttribute("aria-labelledby")).toBe(tabButtons()[2].id);
    expect(view.container.querySelector("svg")?.getAttribute("aria-label")).toBe("월별 조회율, 조회 수, 계약 수 꺾은선 차트");
    click(tabButtons()[0]);
    expect(tabButtons().map((b) => b.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
  });

  it("단위를 바꾸면 열려 있던 설명 풍선이 닫힌다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" onGrain={() => {}} />);
    hover(col("2026-12-07"));
    expect(tipLines()[0]).toBe("12/07 주");
    view.render(<WeeklyChart points={WEEKS} grain="month" onGrain={() => {}} />);
    expect(view.container.querySelector("[data-chart-tip]")).toBeNull();
  });
});

describe("WeeklyChart 일별", () => {
  it("차트 이름은 「일별 …」, 제목은 「조회·계약 흐름」, 설명 문구는 날짜 기준이다", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" />);
    expect(view.container.querySelector("h2")?.textContent).toBe("조회·계약 흐름");
    expect(view.container.querySelector("svg")?.getAttribute("aria-label")).toBe("일별 조회율, 조회 수, 계약 수 꺾은선 차트");
    expect(noteStartingWith("가로는")).toBe(DAY_NOTE);
  });

  it("오늘 칸의 설명 풍선 제목은 「12/15 · 오늘」, 지난 날은 「12/14」이고 칸 이름(aria-label)은 「12/15: …」다", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" />);
    hover(col("2026-12-15"));
    expect(tipLines()).toEqual(["12/15 · 오늘", "방문접수1건", "조회 완료0건", "계약0건", "조회율0.0%"]);
    expect(col("2026-12-15").getAttribute("aria-label")).toBe("12/15: 방문접수 1건, 조회 0건, 계약 0건, 조회율 0.0%");
    hover(col("2026-12-13"));
    expect(tipLines()[0]).toBe("12/13");
  });

  it("범례 점선 글자는 「오늘(아직 조회가 진행 중이라 낮게 보일 수 있음)」이고 「이번 주」는 없다", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" />);
    const text = view.container.textContent ?? "";
    expect(text).toContain("오늘(아직 조회가 진행 중이라 낮게 보일 수 있음)");
    expect(text).not.toContain("이번 주");
  });

  it("가로 이름표는 「12/13」「12/14」「12/15 (오늘)」이고, 마지막 오늘 구간만 점선이다", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" />);
    expect(axisTexts()).toEqual(["12/13", "12/14", "12/15 (오늘)"]);
    expect([...view.container.querySelectorAll('line[data-series="lookup"]')].map((l) => l.getAttribute("stroke-dasharray"))).toEqual([null, "5 4"]);
  });
});

describe("WeeklyChart 월별", () => {
  it("차트 이름은 「월별 …」, 설명 문구는 달 기준이다", () => {
    view = mount(<WeeklyChart points={MONTHS} grain="month" />);
    expect(view.container.querySelector("svg")?.getAttribute("aria-label")).toBe("월별 조회율, 조회 수, 계약 수 꺾은선 차트");
    expect(noteStartingWith("가로는")).toBe(MONTH_NOTE);
  });

  it("이번 달 칸의 설명 풍선 제목은 「12월 · 이번 달」, 지난 달은 「11월」이고 칸 이름(aria-label)은 「11월: …」다", () => {
    view = mount(<WeeklyChart points={MONTHS} grain="month" />);
    hover(col("2026-12-01"));
    expect(tipLines()).toEqual(["12월 · 이번 달", "방문접수2건", "조회 완료1건", "계약0건", "조회율50.0%"]);
    hover(col("2026-11-01"));
    expect(tipLines()[0]).toBe("11월");
    expect(col("2026-11-01").getAttribute("aria-label")).toBe("11월: 방문접수 5건, 조회 5건, 계약 2건, 조회율 100.0%");
  });

  it("범례 점선 글자는 「이번 달(…)」이고 가로 이름표는 「10월」「11월」「12월 (이번 달)」이다", () => {
    view = mount(<WeeklyChart points={MONTHS} grain="month" />);
    expect(view.container.textContent).toContain("이번 달(아직 조회가 진행 중이라 낮게 보일 수 있음)");
    expect(axisTexts()).toEqual(["10월", "11월", "12월 (이번 달)"]);
  });

  it("점들이 두 해에 걸치면 이름에 「25년」「26년」이 붙는다", () => {
    view = mount(<WeeklyChart points={[weekOf("2025-12-01", { visit: 1 }), weekOf("2026-01-01", { visit: 1 }, { current: true })]} grain="month" />);
    hover(col("2026-01-01"));
    expect(tipLines()[0]).toBe("26년 1월 · 이번 달");
    expect(col("2025-12-01").getAttribute("aria-label")).toContain("25년 12월: 방문접수 1건");
  });
});

describe("WeeklyChart 주별(탭이 있어도 그대로)", () => {
  it("단위를 안 주면 주별이다 — 설명 풍선 제목 「12/14 주 · 이번 주」, 범례 「이번 주(…)」", () => {
    view = mount(<WeeklyChart points={WEEKS} onGrain={() => {}} />);
    hover(col("2026-12-14"));
    expect(tipLines()[0]).toBe("12/14 주 · 이번 주");
    expect(view.container.textContent).toContain("이번 주(아직 조회가 진행 중이라 낮게 보일 수 있음)");
    expect(tabButtons().map((b) => b.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
  });
});

describe("날이 많아 칸이 아주 좁을 때(일별 90일, 폭 300)", () => {
  // 2026-09-17 ~ 2026-12-15 — 하루도 빠짐없이 90일. 칸 폭은 (300-46-20)/90 = 2.6px
  const DAYS = Array.from({ length: 90 }, (_, i) =>
    weekOf(new Date(Date.UTC(2026, 8, 17 + i)).toISOString().slice(0, 10), { visit: 1 }, { current: i === 89 }),
  );
  function chart(): SVGSVGElement {
    const el = view?.container.querySelector<SVGSVGElement>('svg[role="group"]');
    if (!el) throw new Error("차트를 찾지 못했습니다");
    return el;
  }
  function tipTitleText(): string | null {
    return view?.container.querySelector("[data-chart-tip] > div")?.textContent ?? null;
  }
  beforeEach(() => {
    restoreWidth?.();
    restoreWidth = stubClientWidth(300);
    view = mount(<WeeklyChart points={DAYS} grain="day" onGrain={() => {}} />);
    chart().getBoundingClientRect = () => new DOMRect(10, 0, 300, 358);
  });

  it("누르는 자리는 칸 폭을 꽉 채워 이웃 칸과 빈틈이 없다", () => {
    const hits = [...chart().querySelectorAll("rect[data-hit]")].map((r) => ({ x: Number(r.getAttribute("x")), w: Number(r.getAttribute("width")) }));
    expect(hits).toHaveLength(90);
    expect(hits[0].x).toBe(46);
    for (let i = 0; i < hits.length; i++) {
      expect(hits[i].w).toBeCloseTo(2.6, 6);
      if (i > 0) expect(hits[i].x).toBeCloseTo(hits[i - 1].x + hits[i - 1].w, 6);
    }
  });

  it("손가락을 옆으로 밀면 그 자리 날짜의 설명이 따라온다", () => {
    pointer(chart(), "pointerdown", { x: 60, y: 100 });
    pointer(chart(), "pointermove", { x: 10 + 46 + 2.6 * 40 + 1, y: 102 });
    expect(tipTitleText()).toBe("10/27");
    pointer(chart(), "pointermove", { x: 10 + 46 + 2.6 * 41 + 1, y: 102 });
    expect(tipTitleText()).toBe("10/28");
    pointer(chart(), "pointermove", { x: 309, y: 102 });
    expect(tipTitleText()).toBe("12/15 · 오늘");
  });

  it("위아래로 밀거나(화면 이동) 살짝 떨린 것은 설명을 띄우지 않는다", () => {
    pointer(chart(), "pointerdown", { x: 100, y: 100 });
    pointer(chart(), "pointermove", { x: 103, y: 101 });
    pointer(chart(), "pointermove", { x: 110, y: 160 });
    expect(tipTitleText()).toBe(null);
  });

  it("손가락을 뗀 뒤나 마우스 포인터의 움직임은 밀기로 보지 않는다", () => {
    pointer(chart(), "pointerdown", { x: 60, y: 100 });
    pointer(chart(), "pointerup", { x: 60, y: 100 });
    pointer(chart(), "pointermove", { x: 160, y: 100 });
    expect(tipTitleText()).toBe(null);
    pointer(chart(), "pointerdown", { x: 60, y: 100 }, "mouse");
    pointer(chart(), "pointermove", { x: 160, y: 100 }, "mouse");
    expect(tipTitleText()).toBe(null);
  });

  it("위아래 화면 이동과 두 손가락 확대는 브라우저에 맡긴다", () => {
    const names = (chart().getAttribute("class") ?? "").split(" ");
    expect(names.filter((n) => n.startsWith("touch-"))).toEqual(["touch-pan-y", "touch-pinch-zoom"]);
  });
});
