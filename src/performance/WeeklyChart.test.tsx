// @vitest-environment jsdom
// NO.965 「성과」 탭 — 주별 조회·계약 흐름 차트 시험(방문접수가 있는 주만 그리기·이번 주 점선·마우스/키보드 설명·풍선 자리·좁은 배치).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import WeeklyChart from "./WeeklyChart";
import { blur, click, focus, hover, keydown, mount, stubClientWidth, stubOffsetSize, unhover, weekOf, type Mounted } from "./perf-test-utils";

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

function col(weekStart: string): SVGGElement {
  const el = view?.container.querySelector<SVGGElement>(`g[data-week="${weekStart}"]`);
  if (!el) throw new Error(`${weekStart} 주 칸을 찾지 못했습니다`);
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
    expect([...view.container.querySelectorAll("g[data-week]")].map((g) => g.getAttribute("data-week"))).toEqual(["2026-11-23", "2026-12-07", "2026-12-14"]);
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
    expect(view.container.querySelector("h2")?.textContent).toBe("주별 조회·계약 흐름");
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
    expect(view.container.querySelectorAll("g[data-week]")).toHaveLength(0);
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
