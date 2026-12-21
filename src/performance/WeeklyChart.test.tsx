// @vitest-environment jsdom
// NO.965·NO.1007 「성과」 탭 — 조회·계약 흐름 차트 시험(방문접수가 있는 칸만 그리기·막대·숫자 자리·이번 칸 점선·마우스/키보드 설명·풍선 자리·좁은 배치·일/주/월 탭·일별 범위 단추·평균 띠).
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WeeklyChart from "./WeeklyChart";
import { WEEK_CHART } from "./performance-chart-geometry";
import type { FlowAverage, FlowPoint, PerfDayRange, PerfGrain } from "./performance-view";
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
// 11/23 주(방문 2·조회 1·계약 1) → 12/7 주(3·3·0) → 12/14 주(이번 주, 1·0·0). 11/30 주는 방문접수가 없어 아예 없다.
// 폭 900 → 칸 폭 284 → 점 x 는 176 · 460 · 744, 아래 칸 눈금은 최대 3건까지(0·1·2·3).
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
/** 한 점 안의 숫자 글자들(조회율·건수) — 그려진 순서 */
function valueTexts(start: string): SVGTextElement[] {
  return [...(view?.container.querySelectorAll<SVGTextElement>(`[data-point="${start}"] text[data-value]`) ?? [])];
}
function valueKeys(start: string): string[] {
  return valueTexts(start).map((t) => t.getAttribute("data-value") ?? "");
}
function valueContents(start: string): string[] {
  return valueTexts(start).map((t) => t.textContent ?? "");
}
/** 가로 이름표 글자들 */
function axisTexts(): string[] {
  return [...(view?.container.querySelectorAll("svg text[data-axis]") ?? [])].map((t) => t.textContent ?? "");
}
function bars(): SVGPathElement[] {
  return [...(view?.container.querySelectorAll<SVGPathElement>('path[data-mark="visit"]') ?? [])];
}

describe("WeeklyChart 그리기", () => {
  it("방문접수가 있는 주만 칸·점이 있다 — 빈 주(11/30)를 0건으로 채우지 않는다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect([...view.container.querySelectorAll("g[data-slot]")].map((g) => g.getAttribute("data-slot"))).toEqual(["2026-11-23", "2026-12-07", "2026-12-14"]);
    expect(view.container.querySelector('[data-point="2026-11-30"]')).toBeNull();
    expect(view.container.querySelectorAll('[data-mark="rate"]')).toHaveLength(3);
    expect(view.container.querySelectorAll('[data-mark="lookup"]')).toHaveLength(3);
    expect(view.container.querySelectorAll('[data-mark="contract"]')).toHaveLength(3);
    expect(bars()).toHaveLength(3);
  });

  it("세 줄(조회율·조회 수·계약 수) 모두 이웃한 두 주마다 한 구간씩, 두 구간이다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelectorAll('line[data-series="rate"]')).toHaveLength(2);
    expect(view.container.querySelectorAll('line[data-series="lookup"]')).toHaveLength(2);
    expect(view.container.querySelectorAll('line[data-series="contract"]')).toHaveLength(2);
    // 막대에는 data-series 가 없다(선만 갖는다)
    expect(view.container.querySelectorAll("path[data-series]")).toHaveLength(0);
  });

  it("이번 주로 이어지는 마지막 구간만 점선(5 4)이고, 선 굵기는 조회율·조회 2px, 계약 3px 이다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const lookup = [...view.container.querySelectorAll('line[data-series="lookup"]')];
    expect(lookup.map((l) => l.getAttribute("stroke-dasharray"))).toEqual([null, "5 4"]);
    expect(lookup.map((l) => l.getAttribute("stroke-width"))).toEqual(["2", "2"]);
    const rate = [...view.container.querySelectorAll('line[data-series="rate"]')];
    expect(rate.map((l) => l.getAttribute("stroke-dasharray"))).toEqual([null, "5 4"]);
    expect(rate.map((l) => l.getAttribute("stroke-width"))).toEqual(["2", "2"]);
    const contract = [...view.container.querySelectorAll('line[data-series="contract"]')];
    expect(contract.map((l) => l.getAttribute("stroke-dasharray"))).toEqual([null, "5 4"]);
    expect(contract.map((l) => l.getAttribute("stroke-width"))).toEqual(["3", "3"]);
  });

  it("조회 선은 청록, 계약 선은 파랑, 조회율 선은 남색 — WEDLY 색 이름으로만", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelector('line[data-series="lookup"]')?.getAttribute("class")).toContain("stroke-wedly-teal");
    expect(view.container.querySelector('line[data-series="contract"]')?.getAttribute("class")).toContain("stroke-wedly-accent");
    expect(view.container.querySelector('line[data-series="rate"]')?.getAttribute("class")).toContain("stroke-wedly-navy");
  });

  it("이번 주 점은 속이 빈 점(흰 칠 + 색 테두리 2px), 지난 주 점은 색을 채우고 흰 테두리 1.5px — WEDLY 색 이름으로만", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const markOf = (w: string, mark: string) => view?.container.querySelector(`[data-point="${w}"] [data-mark="${mark}"]`);
    const current = markOf("2026-12-14", "lookup");
    expect(current?.getAttribute("class")).toContain("fill-white");
    expect(current?.getAttribute("class")).toContain("stroke-wedly-teal");
    expect(current?.getAttribute("stroke-width")).toBe("2");
    const past = markOf("2026-12-07", "lookup");
    expect(past?.getAttribute("class")).toContain("fill-wedly-teal");
    expect(past?.getAttribute("class")).toContain("stroke-white");
    expect(past?.getAttribute("stroke-width")).toBe("1.5");
    expect(markOf("2026-12-07", "rate")?.getAttribute("class")).toContain("fill-wedly-navy");
    expect(markOf("2026-12-07", "contract")?.getAttribute("class")).toContain("fill-wedly-accent");
    expect(markOf("2026-12-14", "rate")?.getAttribute("class")).toContain("fill-white");
    expect(markOf("2026-12-14", "rate")?.getAttribute("class")).toContain("stroke-wedly-navy");
    expect(markOf("2026-12-14", "contract")?.getAttribute("class")).toContain("stroke-wedly-accent");
    // 색 값·Tailwind 기본 색 이름을 직접 쓰지 않는다
    expect(view.container.innerHTML).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/);
    expect(view.container.innerHTML).not.toMatch(/\b(?:fill|stroke|bg|text|border)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/);
  });

  it("점 크기: 조회율 점 반지름 3.5, 조회 점 반지름 4, 계약 점은 9px 둥근 네모(모서리 2)", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelector('[data-point="2026-12-07"] [data-mark="rate"]')?.getAttribute("r")).toBe("3.5");
    expect(view.container.querySelector('[data-point="2026-12-07"] [data-mark="lookup"]')?.getAttribute("r")).toBe("4");
    const square = view.container.querySelector('[data-point="2026-12-07"] [data-mark="contract"]');
    expect(square?.tagName.toLowerCase()).toBe("rect");
    expect([square?.getAttribute("width"), square?.getAttribute("height"), square?.getAttribute("rx")]).toEqual(["9", "9", "2"]);
  });

  // 방문접수 막대 — 폭 max(3, min(44, 칸×0.62)), 윗모서리만 둥글다(반지름 4). 현재 칸은 흰 속 + 점선 테두리
  it("방문접수 막대는 방문접수가 있는 칸마다 하나이고, 폭 44px·윗모서리 4px 둥글다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(bars()).toHaveLength(3);
    // 12/07: 점 x 460, 방문접수 3건 = 맨 위(204) → 438 ~ 482
    expect(bars()[1].getAttribute("d")).toBe("M438 380V208Q438 204 442 204H478Q482 204 482 208V380");
    expect(bars()[2].getAttribute("d")?.startsWith("M722 380V")).toBe(true);
  });

  it("지난 칸 막대는 옅은 파랑, 현재 칸 막대는 흰 속 + 파란 점선(4 3) 테두리 1.5px", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(bars()[1].getAttribute("class")).toContain("fill-wedly-bg-blue");
    expect(bars()[1].getAttribute("stroke-dasharray")).toBeNull();
    expect(bars()[2].getAttribute("class")).toContain("fill-white");
    expect(bars()[2].getAttribute("class")).toContain("stroke-wedly-bd-blue");
    expect(bars()[2].getAttribute("stroke-dasharray")).toBe("4 3");
    expect(bars()[2].getAttribute("stroke-width")).toBe("1.5");
  });

  it("막대는 안내선(눌린 칸 칠)보다 위에 그려진다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const guide = col("2026-12-07").querySelector("[data-guide]");
    expect(guide?.tagName).toBe("rect");
    expect(Boolean((guide?.compareDocumentPosition(bars()[0]) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it("조회율은 정수 %로 점 위·이웃보다 낮은 점은 아래에 적는다(글자 11px·600·남색·흰 테두리)", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const rates = [...view.container.querySelectorAll('text[data-value="rate"]')];
    expect(rates.map((t) => t.textContent)).toEqual(["50%", "100%", "0%"]);
    expect(rates.map((t) => t.getAttribute("y"))).toEqual(["103", "33", "149"]);
    expect(rates.map((t) => t.getAttribute("x"))).toEqual(["176", "460", "744"]);
    expect(rates[0].getAttribute("font-size")).toBe("11");
    expect(rates[0].getAttribute("font-weight")).toBe("600");
    expect(rates[0].getAttribute("class")).toContain("fill-wedly-navy");
    expect(rates[0].getAttribute("class")).toContain("[paint-order:stroke]");
    expect(rates[0].getAttribute("class")).toContain("stroke-white");
    expect(rates[0].getAttribute("stroke-width")).toBe("3");
    expect(rates[0].getAttribute("stroke-linejoin")).toBe("round");
    // 소수 첫째 자리 꼴(50.0%)은 차트 글자에 없다 — 설명 풍선에서만 쓴다
    const all = [...view.container.querySelectorAll("svg text")].map((t) => t.textContent ?? "");
    expect(all.filter((t) => /\.\d%$/.test(t))).toEqual([]);
  });

  it("건수 숫자는 방문접수·조회·계약을 0건 빼고 적고, 방문접수는 보조 글자색 500, 조회·계약은 진한 자기 색 700 이다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(valueKeys("2026-11-23")).toEqual(["rate", "visit", "lookup", "contract"]);
    expect(valueContents("2026-11-23")).toEqual(["50%", "2", "1", "1"]);
    // 계약 0건은 적지 않는다
    expect(valueKeys("2026-12-07")).toEqual(["rate", "visit", "lookup"]);
    expect(valueContents("2026-12-07")).toEqual(["100%", "3", "3"]);
    // 방문접수만 있는 칸
    expect(valueKeys("2026-12-14")).toEqual(["rate", "visit"]);
    expect(valueContents("2026-12-14")).toEqual(["0%", "1"]);
    const [, visit, lookup, contract] = valueTexts("2026-11-23");
    expect([visit.getAttribute("class"), visit.getAttribute("font-weight")]).toEqual([expect.stringContaining("fill-wedly-t2"), "500"]);
    expect([lookup.getAttribute("class"), lookup.getAttribute("font-weight")]).toEqual([expect.stringContaining("fill-wedly-teal-ink"), "700"]);
    expect([contract.getAttribute("class"), contract.getAttribute("font-weight")]).toEqual([expect.stringContaining("fill-wedly-accent-ink"), "700"]);
    for (const t of [visit, lookup, contract]) {
      expect(t.getAttribute("class")).toContain("[paint-order:stroke]");
      expect(t.getAttribute("stroke-width")).toBe("3");
    }
  });

  it("조회 점과 방문접수 막대 끝이 같은 높이여도 숫자가 겹치지 않게 갈라 적는다(12/07: 방문접수 위·조회 아래)", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    // 12/07 은 방문접수 3건·조회 3건 — 점 높이가 같다. 방문접수 숫자는 -14, 조회 숫자는 +13 에 놓이고 글자 밑선은 +4
    expect(valueTexts("2026-12-07").slice(1).map((t) => t.getAttribute("y"))).toEqual(["194", "221"]);
  });

  it("한 칸 안의 건수 숫자는 서로 12.5px 이상 떨어진다(모든 칸)", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    for (const start of ["2026-11-23", "2026-12-07", "2026-12-14"]) {
      const ys = valueTexts(start)
        .filter((t) => t.getAttribute("data-value") !== "rate")
        .map((t) => Number(t.getAttribute("y")))
        .sort((a, b) => a - b);
      for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(12.5 - 1e-9);
    }
  });

  it("가로 이름표는 칸이 넓으면 「11/23 주」, 이번 주는 「이번 주」(굵은 남색) — 빈 주 이름표는 없다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(axisTexts()).toEqual(["11/23 주", "12/7 주", "이번 주"]);
    const labels = [...view.container.querySelectorAll("svg text[data-axis]")];
    expect(labels.map((t) => t.getAttribute("font-weight"))).toEqual(["400", "400", "600"]);
    expect(labels[2].getAttribute("class")).toContain("fill-wedly-navy");
    expect(labels[0].getAttribute("class")).toContain("fill-wedly-muted");
    expect(labels.every((t) => t.getAttribute("font-size") === "11" && t.getAttribute("y") === "410")).toBe(true);
    expect(view.container.textContent).not.toContain("(이번 주)");
  });

  it("눈금 글자는 10.5px 보조색(투명 0.8), 눈금선은 옅은 회색 1px(0 기준선만 1.5px)이다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    // 눈금선만(데이터 선은 data-series 가 있고, 칸 머리 범례의 선은 한 겹 더 안쪽에 있다)
    const lines = [...view.container.querySelectorAll("svg > g > line:not([data-series])")];
    expect(lines.map((l) => l.getAttribute("stroke-width"))).toEqual(["1.5", "1", "1", "1.5", "1", "1", "1"]);
    expect(lines.every((l) => (l.getAttribute("class") ?? "").includes("stroke-wedly-bg-gray"))).toBe(true);
    const ticks = [...view.container.querySelectorAll("svg > g > text")];
    expect(ticks.map((t) => t.textContent)).toEqual(["0%", "50%", "100%", "0", "1", "2", "3"]);
    expect(ticks[0].getAttribute("font-size")).toBe("10.5");
    expect(ticks[0].getAttribute("class")).toContain("fill-wedly-muted");
    expect(ticks[0].getAttribute("class")).toContain("opacity-80");
  });

  it("조회율 면은 남색이 위에서 아래로 옅어지는 그라데이션이고, 방문접수가 이어진 칸 위에 한 장 깔린다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const gradient = view.container.querySelector("defs")?.firstElementChild;
    expect(gradient?.id).toMatch(/^perf-area-[A-Za-z0-9_-]+$/);
    expect(gradient?.getAttribute("gradientUnits")).toBe("userSpaceOnUse");
    expect([gradient?.getAttribute("y1"), gradient?.getAttribute("y2")]).toEqual(["42", "134"]);
    const stops = [...(gradient?.children ?? [])];
    expect(stops.map((s) => s.getAttribute("stop-opacity"))).toEqual(["0.16", "0.02"]);
    expect(stops.every((s) => (s.getAttribute("class") ?? "").includes("[stop-color:var(--color-wedly-navy)]"))).toBe(true);
    const areas = [...view.container.querySelectorAll("path[data-area]")];
    expect(areas).toHaveLength(1);
    expect(areas[0].getAttribute("fill")).toBe(`url(#${gradient?.id})`);
    // 바닥(134)에서 시작해 바닥으로 닫힌다
    expect(areas[0].getAttribute("d")).toMatch(/^M[\d.]+ 134L.*L[\d.]+ 134Z$/);
  });

  it("칸 안내(눌린 칸 칠)는 위 칸 머리부터 아래 칸 바닥까지, 모서리 4px, 옅은 회색 0.55 이다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const guide = col("2026-12-07").querySelector("[data-guide]");
    expect([guide?.getAttribute("x"), guide?.getAttribute("y"), guide?.getAttribute("width"), guide?.getAttribute("height")]).toEqual(["318", "34", "284", "346"]);
    expect(guide?.getAttribute("rx")).toBe("4");
    expect(guide?.getAttribute("fill-opacity")).toBe("0.55");
    expect(guide?.getAttribute("class")).toContain("fill-wedly-bg-gray");
  });

  it("칸마다 세로 한 줄 전체가 누르는 자리다(위 칸 머리 -24 부터 아래 칸 바닥 +0 까지, 이웃과 빈틈 없음)", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const hits = [...view.container.querySelectorAll("rect[data-hit]")];
    expect(hits.map((r) => r.getAttribute("x"))).toEqual(["34", "318", "602"]);
    expect(hits.map((r) => r.getAttribute("width"))).toEqual(["284", "284", "284"]);
    expect(hits[0].getAttribute("y")).toBe("18");
    expect(hits[0].getAttribute("height")).toBe("378");
  });

  it("범례에 「선을 끊습니다」 안내가 없다(빈 주를 그리지 않으므로 끊길 일이 없다)", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.textContent).not.toContain("선을 끊습니다");
    expect(view.container.textContent).not.toContain("방문접수가 없는 주는");
  });

  it("칸 머리 범례(차트 안): 위 칸은 조회율, 아래 칸은 방문접수·조회·계약·단위 — 차트 아래에는 점선 범례 하나만 남는다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const svgTexts = [...view.container.querySelectorAll("svg text")].map((t) => t.textContent ?? "");
    for (const legend of ["누적 조회율", "방문접수", "조회", "계약", "단위: 건"]) expect(svgTexts).toContain(legend);
    const moves = [...view.container.querySelectorAll("svg g[transform]")].map((g) => g.getAttribute("transform"));
    expect(moves).toEqual(["translate(34 14)", "translate(34 168)", "translate(76 0)", "translate(134 0)"]);
    const unit = [...view.container.querySelectorAll("svg text")].find((t) => t.textContent === "단위: 건");
    expect(unit?.getAttribute("x")).toBe("190");
    // 예전 이름표는 없다
    for (const old of ["조회율 (위)", "조회 수 (아래)", "계약 수 (아래)"]) expect(view.container.textContent).not.toContain(old);
    const dashed = [...view.container.querySelectorAll("span")].find((s) => (s.textContent ?? "").includes("아직 조회가 진행 중"));
    expect(dashed?.textContent).toBe("이번 주(아직 조회가 진행 중이라 낮게 보일 수 있음)");
    expect(dashed?.parentElement?.children).toHaveLength(1);
  });

  it("제목·차트 이름·높이: 「조회·계약 흐름」, 「주별 조회율, 방문접수, 조회, 계약 차트」, h-[420px], 범례 글자 간격 5px", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelector("h2")?.textContent).toBe("조회·계약 흐름");
    const svg = view.container.querySelector("svg");
    expect(svg?.getAttribute("aria-label")).toBe("주별 조회율, 방문접수, 조회, 계약 차트");
    expect(svg?.getAttribute("class")).toContain("h-[420px]");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 900 420");
    const legendItem = [...view.container.querySelectorAll("span")].find((s) => (s.textContent ?? "").startsWith("이번 주("));
    expect(legendItem?.className).toContain("gap-[5px]");
  });

  it("주가 하나도 없으면 점·선·막대 없이 「이 기간의 영업일에 방문접수·조회·계약한 업체가 없습니다.」만 보인다", () => {
    view = mount(<WeeklyChart points={[]} />);
    expect(view.container.querySelectorAll("g[data-slot]")).toHaveLength(0);
    expect(view.container.querySelectorAll("[data-mark]")).toHaveLength(0);
    expect(view.container.querySelectorAll("line[data-series]")).toHaveLength(0);
    expect(view.container.querySelectorAll("path[data-area]")).toHaveLength(0);
    expect(view.container.querySelectorAll("text[data-value]")).toHaveLength(0);
    expect(view.container.textContent).toContain("이 기간의 영업일에 방문접수·조회·계약한 업체가 없습니다.");
    expect(view.container.textContent).not.toContain("이 기간에 방문접수하거나 계약한 업체가 없습니다.");
    const message = [...view.container.querySelectorAll("svg text")].find((t) => (t.textContent ?? "").includes("업체가 없습니다"));
    expect([message?.getAttribute("x"), message?.getAttribute("y")]).toEqual(["450", "92"]);
  });

  it("좁은 배치에서는 빈 문구를 두 줄로 나눠 그린다(합치면 같은 문장)", () => {
    restoreWidth?.();
    restoreWidth = stubClientWidth(300);
    view = mount(<WeeklyChart points={[]} />);
    const parts = [...view.container.querySelectorAll("svg text tspan")].map((t) => t.textContent);
    expect(parts).toEqual(["이 기간의 영업일에 ", "방문접수·조회·계약한 업체가 없습니다."]);
    expect(parts.join("")).toBe("이 기간의 영업일에 방문접수·조회·계약한 업체가 없습니다.");
  });

  // NO.1007·NO.1012 — 설명 문구: 주말·공휴일 제외, 방문접수는 방문접수한 주, 조회는 조회한 주, 계약은 계약일이 든 주.
  // 칸 조회율·주 평균 조회율이 무엇인지와 카드·표의 조회가 무엇을 세는지도 알린다
  it("설명 문구는 방문접수는 방문접수한 주, 조회는 조회한 주, 계약은 계약일이 든 주에 센다고 알리고 조회율·평균의 뜻을 적는다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    const note = [...view.container.querySelectorAll("p")].find((p) => (p.textContent ?? "").startsWith("주말·공휴일 제외"));
    expect(note?.textContent).toBe(
      "주말·공휴일 제외 · 방문접수는 방문접수한 주, 조회는 조회한 주(방문접수보다 먼저 조회했으면 방문접수한 주), 계약은 계약일이 든 주 기준입니다. " +
        "위쪽 누적 조회율 선은 고른 기간에서 그 주까지의 누적 조회 ÷ 누적 방문접수입니다. " +
        "방문접수한 다음 영업일이 끝나기 전(익익일 00시 전, 금요일 접수는 화요일 00시 전)에는 그 접수를 조회율에서 뺍니다. " +
        "위쪽 카드와 아래쪽 표는 주말·공휴일도 포함해 셉니다.",
    );
    expect(view.container.textContent).not.toContain("가로는");
    expect(view.container.textContent).not.toContain("최근 7일·14일·30일도 영업일로");
  });

  it("첫 주의 이름표는 labelDay(시작일)로 적는다 — 「11/30 주」가 아니라 「12/1 주」", () => {
    const first: FlowPoint = { ...weekOf("2026-11-30", { visit: 1, lookup: 1 }), labelDay: "2026-12-01" };
    view = mount(<WeeklyChart points={[first, weekOf("2026-12-07", { visit: 1, lookup: 1 }), weekOf("2026-12-14", { visit: 1 }, { current: true })]} />);
    expect(axisTexts()).toEqual(["12/1 주", "12/7 주", "이번 주"]);
    expect(col("2026-11-30").getAttribute("aria-label")).toBe("12/1 주: 방문접수 1건, 조회 1건, 계약 0건, 누적 조회율 100.0%");
    hover(col("2026-11-30"));
    expect(tipLines()[0]).toBe("12/1 주");
    expect(view.container.textContent).not.toContain("11/30");
  });
});

// NO.1001 J9·NO.1007 — 계약일 기준이라 방문접수가 0건인 주(11/30)가 끼어 온다: 막대·조회율 점·조회율 값은 빼고, 조회 수·계약 수는 그대로 그린다. 조회율 선·면은 그 칸에서 끊는다.
describe("WeeklyChart 방문접수 0건인 주(계약만 있는 주)", () => {
  const MIXED = [
    weekOf("2026-11-23", { visit: 2, lookup: 1 }),
    weekOf("2026-11-30", { contract: 2, fund: 1, cert: 1 }),
    weekOf("2026-12-14", { visit: 1, lookup: 1 }, { current: true }),
  ];

  it("조회율 점(rate)과 방문접수 막대는 방문접수가 있는 주에만 있고, 조회 수·계약 수 점은 모든 주에 있다", () => {
    view = mount(<WeeklyChart points={MIXED} />);
    expect(view.container.querySelectorAll('[data-mark="rate"]')).toHaveLength(2);
    expect(view.container.querySelector('[data-point="2026-11-30"] [data-mark="rate"]')).toBeNull();
    expect(view.container.querySelectorAll('[data-point="2026-11-23"] [data-mark="rate"]')).toHaveLength(1);
    expect(view.container.querySelectorAll('[data-point="2026-12-14"] [data-mark="rate"]')).toHaveLength(1);
    expect(view.container.querySelectorAll('[data-mark="lookup"]')).toHaveLength(3);
    expect(view.container.querySelectorAll('[data-mark="contract"]')).toHaveLength(3);
    expect(bars()).toHaveLength(2);
  });

  it("조회율 값 글자도 방문접수가 있는 주에만 적고(「—」·「0%」를 적지 않는다), 계약 건수 글자는 그대로 적는다", () => {
    view = mount(<WeeklyChart points={MIXED} />);
    expect(valueContents("2026-11-23")).toEqual(["50%", "2", "1"]);
    expect(valueKeys("2026-11-30")).toEqual(["contract"]);
    expect(valueContents("2026-11-30")).toEqual(["2"]);
    expect(valueContents("2026-12-14")).toEqual(["100%", "1", "1"]);
    const all = [...view.container.querySelectorAll("svg text")].map((t) => t.textContent);
    expect(all).not.toContain("—");
    expect([...view.container.querySelectorAll('text[data-value="rate"]')].map((t) => t.textContent)).toEqual(["50%", "100%"]);
  });

  it("조회율 선은 방문접수 0건인 주에서 끊겨 구간이 없고(앞뒤를 잇지 않는다), 조회 수·계약 수 선은 두 구간이다", () => {
    view = mount(<WeeklyChart points={MIXED} />);
    expect(view.container.querySelectorAll('line[data-series="rate"]')).toHaveLength(0);
    expect(view.container.querySelectorAll('line[data-series="lookup"]')).toHaveLength(2);
    expect(view.container.querySelectorAll('line[data-series="contract"]')).toHaveLength(2);
    // 면도 점이 하나뿐인 묶음이라 칠하지 않는다
    expect(view.container.querySelectorAll("path[data-area]")).toHaveLength(0);
  });

  it("방문접수가 이어진 구간마다 조회율 선·면이 따로 그려지고, 이번 칸으로 이어지는 선만 점선이다", () => {
    view = mount(
      <WeeklyChart
        points={[
          weekOf("2026-11-09", { visit: 1, lookup: 1 }),
          weekOf("2026-11-16", { visit: 3, lookup: 3, contract: 1 }),
          weekOf("2026-11-23", { contract: 1 }),
          weekOf("2026-11-30", { visit: 1, lookup: 1 }),
          weekOf("2026-12-07", { visit: 2, lookup: 2 }, { current: true }),
        ]}
      />,
    );
    const rate = [...view.container.querySelectorAll('line[data-series="rate"]')];
    expect(rate).toHaveLength(2);
    expect(rate.map((l) => l.getAttribute("stroke-dasharray"))).toEqual([null, "5 4"]);
    // 첫 구간(11/09~11/16)은 칸 0·1, 둘째 구간(11/30~12/07)은 칸 3·4 — 사이 칸(2)을 건너 잇지 않는다
    const slot = (900 - 34 - 14) / 5;
    const xOf = (i: number) => 34 + slot * i + slot / 2;
    const ends = rate.map((l) => [Number(l.getAttribute("x1")), Number(l.getAttribute("x2"))]);
    expect(ends).toHaveLength(2);
    [xOf(0), xOf(1)].forEach((x, i) => expect(ends[0][i]).toBeCloseTo(x, 6));
    [xOf(3), xOf(4)].forEach((x, i) => expect(ends[1][i]).toBeCloseTo(x, 6));
    expect(view.container.querySelectorAll("path[data-area]")).toHaveLength(2);
    // 0건인 칸에도 계약 숫자는 적는다
    expect(valueContents("2026-11-23")).toEqual(["1"]);
  });

  it("방문접수 0건인 주도 칸이 있고, 마우스를 올리면 그 주 계약 건수가 보인다", () => {
    view = mount(<WeeklyChart points={MIXED} />);
    hover(col("2026-11-30"));
    expect(tipLines()).toEqual(["11/30 주", "방문접수0건", "조회 완료0건", "계약2건", "누적 조회율—"]);
    expect(col("2026-11-30").getAttribute("aria-label")).toBe("11/30 주: 방문접수 0건, 조회 0건, 계약 2건, 누적 조회율 —");
  });

  it("방문접수가 모든 주에 있으면(계약일 기준이 아닐 때) 조회율 점이 주마다 있고 조회율 선은 이웃마다 있다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelectorAll('[data-mark="rate"]')).toHaveLength(3);
    expect(view.container.querySelectorAll('line[data-series="rate"]')).toHaveLength(2);
  });
});

describe("WeeklyChart 설명(마우스·키보드)", () => {
  it("처음에는 설명이 없고, 마우스를 올리면 그 주의 방문접수·조회·계약·조회율이 뜬다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelector("[data-chart-tip]")).toBeNull();
    hover(col("2026-12-07"));
    expect(tipLines()).toEqual(["12/7 주", "방문접수3건", "조회 완료3건", "계약0건", "누적 조회율100.0%"]);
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
    expect(tipLines()[0]).toBe("12/7 주");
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
    expect(tipLines()[0]).toBe("12/7 주");
  });

  it("이번 주는 제목에 「이번 주」가 붙고, 칸 이름(aria-label)에 숫자가 모두 들어 있다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-12-14"));
    expect(tipLines()[0]).toBe("12/14 주 · 이번 주");
    expect(col("2026-12-14").getAttribute("aria-label")).toBe("12/14 주: 방문접수 1건, 조회 0건, 계약 0건, 누적 조회율 0.0%");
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
  // 폭 900 → 세 주의 칸 폭 284 → 점 x 는 176 · 460 · 744, 상자 높이 420 → 두 칸 가운데 211
  it("안내선 오른쪽 18px 에 두고, 세로는 풍선 가운데를 두 칸 가운데(211)에 맞춘다", () => {
    restoreSize = stubOffsetSize(150, 100);
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-11-23"));
    expect(tipBox().style.left).toBe("194px");
    expect(tipBox().style.top).toBe("161px");
  });

  it("오른쪽이 모자라면 안내선 왼쪽 18px 에 둔다 — 풍선 폭이 클수록 더 일찍 왼쪽으로 넘어간다", () => {
    restoreSize = stubOffsetSize(150, 100);
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-12-14"));
    // 744 + 18 + 150 = 912 > 896 → 왼쪽 = 744 − 18 − 150
    expect(tipBox().style.left).toBe("576px");
    unhover(col("2026-12-14"));
    restoreSize?.();
    restoreSize = stubOffsetSize(400, 100);
    hover(col("2026-12-07"));
    // 460 + 18 + 400 = 878 ≤ 896 → 아직 오른쪽
    expect(tipBox().style.left).toBe("478px");
    hover(col("2026-12-14"));
    // 744 + 18 + 400 = 1162 > 896 → 왼쪽 = 744 − 18 − 400
    expect(tipBox().style.left).toBe("326px");
  });

  it("풍선이 차트 상자보다 높으면 위·아래 4px 안쪽으로 가둔다", () => {
    restoreSize = stubOffsetSize(150, 416);
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-11-23"));
    // 위: max(211 − 208, 4) = 4, 아래 한계: 420 − 416 − 4 = 0 → 작은 쪽
    expect(tipBox().style.top).toBe("0px");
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
  it("상자 폭이 560px 보다 좁으면 설명을 차트 아래에 두 칸으로 붙이고, 이름표는 날짜 이름(현재 칸도)으로 쓴다", () => {
    restoreWidth?.();
    // 세 칸이 (300 − 왼쪽 34 − 오른쪽 14) ÷ 3 = 84px (차트 최소 폭)
    restoreWidth = stubClientWidth(300);
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelector("[data-narrow]")?.getAttribute("data-narrow")).toBe("true");
    hover(col("2026-12-07"));
    const tip = tipBox();
    expect(tip.className).toContain("grid-cols-2");
    expect(tip.className).not.toContain("absolute");
    expect(axisTexts()).toEqual(["11/23", "12/7", "12/14"]);
    expect([...view.container.querySelectorAll("svg text[data-axis]")].map((t) => t.getAttribute("font-weight"))).toEqual(["400", "400", "600"]);
  });

  it("칸이 84px 로 넉넉하면 좁은 배치여도 모든 칸에 조회율·건수 숫자를 적고 가운데 맞춤이다", () => {
    restoreWidth?.();
    restoreWidth = stubClientWidth(300);
    view = mount(<WeeklyChart points={WEEKS} />);
    const rates = [...view.container.querySelectorAll('text[data-value="rate"]')];
    expect(rates.map((t) => t.textContent)).toEqual(["50%", "100%", "0%"]);
    expect(rates.map((t) => t.getAttribute("text-anchor"))).toEqual(["middle", "middle", "middle"]);
    expect(valueKeys("2026-11-23")).toEqual(["rate", "visit", "lookup", "contract"]);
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
const NOTE_TAIL = "위쪽 카드와 아래쪽 표는 주말·공휴일도 포함해 셉니다.";
const DAY_BASIS =
  "방문접수는 방문접수한 날, 조회는 조회한 날(방문접수보다 먼저 조회했으면 방문접수한 날), 계약은 계약일 기준입니다. " +
  "위쪽 누적 조회율 선은 고른 기간에서 그 날까지의 누적 조회 ÷ 누적 방문접수입니다. " +
  "방문접수한 다음 영업일이 끝나기 전(익익일 00시 전, 금요일 접수는 화요일 00시 전)에는 그 접수를 조회율에서 뺍니다.";
const DAY_NOTE = `주말·공휴일 제외 · ${DAY_BASIS} ${NOTE_TAIL}`;
const DAY_RANGE_NOTE = `주말·공휴일 제외(최근 7일·14일·30일도 영업일로 셉니다) · ${DAY_BASIS} ${NOTE_TAIL}`;
const MONTH_NOTE =
  "주말·공휴일 제외 · 방문접수는 방문접수한 달, 조회는 조회한 달(방문접수보다 먼저 조회했으면 방문접수한 달), 계약은 계약일이 든 달 기준입니다. " +
  `위쪽 누적 조회율 선은 고른 기간에서 그 달까지의 누적 조회 ÷ 누적 방문접수입니다. 방문접수한 다음 영업일이 끝나기 전(익익일 00시 전, 금요일 접수는 화요일 00시 전)에는 그 접수를 조회율에서 뺍니다. ${NOTE_TAIL}`;

function tabButtons(): HTMLButtonElement[] {
  return [...(view?.container.querySelectorAll<HTMLButtonElement>('[role="tablist"] [role="tab"]') ?? [])];
}
function noteStartingWith(prefix: string): string | undefined {
  return [...(view?.container.querySelectorAll("p") ?? [])].find((p) => (p.textContent ?? "").startsWith(prefix))?.textContent ?? undefined;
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
    expect(panel?.querySelector("svg")?.getAttribute("aria-label")).toBe("일별 조회율, 방문접수, 조회, 계약 차트");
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
    expect(view.container.querySelector("svg")?.getAttribute("aria-label")).toBe("월별 조회율, 방문접수, 조회, 계약 차트");
    click(tabButtons()[0]);
    expect(tabButtons().map((b) => b.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
  });

  it("단위를 바꾸면 열려 있던 설명 풍선이 닫힌다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" onGrain={() => {}} />);
    hover(col("2026-12-07"));
    expect(tipLines()[0]).toBe("12/7 주");
    view.render(<WeeklyChart points={WEEKS} grain="month" onGrain={() => {}} />);
    expect(view.container.querySelector("[data-chart-tip]")).toBeNull();
  });
});

describe("WeeklyChart 일별", () => {
  it("차트 이름은 「일별 …」, 제목은 「조회·계약 흐름」, 설명 문구는 날짜 기준이다(범위 단추가 없으면 7일·14일·30일 안내도 없다)", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" />);
    expect(view.container.querySelector("h2")?.textContent).toBe("조회·계약 흐름");
    expect(view.container.querySelector("svg")?.getAttribute("aria-label")).toBe("일별 조회율, 방문접수, 조회, 계약 차트");
    expect(noteStartingWith("주말·공휴일 제외")).toBe(DAY_NOTE);
  });

  it("범위 단추를 주면 설명 문구에 「(최근 7일·14일·30일도 영업일로 셉니다)」가 붙는다", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" onRange={() => {}} />);
    expect(noteStartingWith("주말·공휴일 제외")).toBe(DAY_RANGE_NOTE);
  });

  it("오늘 칸의 설명 풍선 제목은 「12/15 · 오늘」, 지난 날은 「12/14」이고 칸 이름(aria-label)은 「12/15: …」다", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" />);
    hover(col("2026-12-15"));
    expect(tipLines()).toEqual(["12/15 · 오늘", "방문접수1건", "조회 완료0건", "계약0건", "누적 조회율0.0%"]);
    expect(col("2026-12-15").getAttribute("aria-label")).toBe("12/15: 방문접수 1건, 조회 0건, 계약 0건, 누적 조회율 0.0%");
    hover(col("2026-12-13"));
    expect(tipLines()[0]).toBe("12/13");
  });

  it("범례 점선 글자는 「오늘(아직 조회가 진행 중이라 낮게 보일 수 있음)」이고 「이번 주」는 없다", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" />);
    const text = view.container.textContent ?? "";
    expect(text).toContain("오늘(아직 조회가 진행 중이라 낮게 보일 수 있음)");
    expect(text).not.toContain("이번 주");
  });

  it("가로 이름표는 「12/13」「12/14」「오늘」이고, 마지막 오늘 구간만 점선이다", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" />);
    expect(axisTexts()).toEqual(["12/13", "12/14", "오늘"]);
    expect([...view.container.querySelectorAll('line[data-series="lookup"]')].map((l) => l.getAttribute("stroke-dasharray"))).toEqual([null, "5 4"]);
  });
});

describe("WeeklyChart 월별", () => {
  it("차트 이름은 「월별 …」, 설명 문구는 달 기준이다", () => {
    view = mount(<WeeklyChart points={MONTHS} grain="month" />);
    expect(view.container.querySelector("svg")?.getAttribute("aria-label")).toBe("월별 조회율, 방문접수, 조회, 계약 차트");
    expect(noteStartingWith("주말·공휴일 제외")).toBe(MONTH_NOTE);
  });

  it("이번 달 칸의 설명 풍선 제목은 「12월 · 이번 달」, 지난 달은 「11월」이고 칸 이름(aria-label)은 「11월: …」다", () => {
    view = mount(<WeeklyChart points={MONTHS} grain="month" />);
    hover(col("2026-12-01"));
    expect(tipLines()).toEqual(["12월 · 이번 달", "방문접수2건", "조회 완료1건", "계약0건", "누적 조회율50.0%"]);
    hover(col("2026-11-01"));
    expect(tipLines()[0]).toBe("11월");
    expect(col("2026-11-01").getAttribute("aria-label")).toBe("11월: 방문접수 5건, 조회 5건, 계약 2건, 누적 조회율 100.0%");
  });

  it("범례 점선 글자는 「이번 달(…)」이고 가로 이름표는 「10월」「11월」「이번 달」이다", () => {
    view = mount(<WeeklyChart points={MONTHS} grain="month" />);
    expect(view.container.textContent).toContain("이번 달(아직 조회가 진행 중이라 낮게 보일 수 있음)");
    expect(axisTexts()).toEqual(["10월", "11월", "이번 달"]);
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

describe("WeeklyChart 일별 범위 단추", () => {
  function chipGroup(): HTMLElement | null {
    return view?.container.querySelector<HTMLElement>('[role="group"][aria-label="일별 범위"]') ?? null;
  }
  function chips(): HTMLButtonElement[] {
    return [...(chipGroup()?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
  }

  it("일별이고 onRange 를 주면 「최근 7일·최근 14일·최근 30일·전체」 단추 넷이 보이고, 고른 범위만 눌려 있다", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" range="14" onRange={() => {}} />);
    expect(chips().map((b) => b.textContent)).toEqual(["최근 7일", "최근 14일", "최근 30일", "전체"]);
    expect(chips().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false", "false"]);
    expect(chipGroup()?.className).toContain("mt-2.5");
    expect(chipGroup()?.className).toContain("flex-wrap");
  });

  it("range 를 안 주면 눌린 단추가 없다", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" onRange={() => {}} />);
    expect(chips().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "false", "false"]);
  });

  it("단추를 누르면 그 범위로 onRange 를 부른다", () => {
    const onRange = vi.fn<(next: PerfDayRange) => void>();
    view = mount(<WeeklyChart points={DAYS} grain="day" range="all" onRange={onRange} />);
    click(chips()[0]);
    expect(onRange).toHaveBeenLastCalledWith("7");
    click(chips()[2]);
    expect(onRange).toHaveBeenLastCalledWith("30");
    click(chips()[3]);
    expect(onRange).toHaveBeenLastCalledWith("all");
    click(chips()[1]);
    expect(onRange).toHaveBeenLastCalledWith("14");
    expect(onRange).toHaveBeenCalledTimes(4);
  });

  it("주별·월별에서는 onRange 를 줘도 단추가 없고, 일별이어도 onRange 가 없으면 없다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" onRange={() => {}} />);
    expect(chipGroup()).toBeNull();
    view.render(<WeeklyChart points={MONTHS} grain="month" onRange={() => {}} />);
    expect(chipGroup()).toBeNull();
    view.render(<WeeklyChart points={DAYS} grain="day" />);
    expect(chipGroup()).toBeNull();
  });

  it("단추 줄은 머리 줄 아래·설명 문구 위에 있다", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" onGrain={() => {}} onRange={() => {}} />);
    const header = view.container.querySelector("h2")?.parentElement;
    const note = [...view.container.querySelectorAll("p")].find((p) => (p.textContent ?? "").startsWith("주말·공휴일 제외"));
    const group = chipGroup();
    expect(Boolean((header?.compareDocumentPosition(group as Node) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(Boolean((group?.compareDocumentPosition(note as Node) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    // 단위 탭 안에는 들어가지 않는다
    expect(view.container.querySelector('[role="tablist"]')?.contains(group)).toBe(false);
  });
});

describe("WeeklyChart 평균 띠", () => {
  const AVERAGE: FlowAverage = { count: 5, withoutCurrent: true, cut: "none", visit: 2.5, lookup: 1.2, contract: 0.4, rate: 48, rateExcluded: 0 };
  function strip(): HTMLElement {
    const el = view?.container.querySelector<HTMLElement>("[data-flow-average]");
    if (!el) throw new Error("평균 띠를 찾지 못했습니다");
    return el;
  }
  function averageValues(): Record<string, string | null | undefined> {
    return Object.fromEntries([...strip().querySelectorAll("[data-average]")].map((row) => [row.getAttribute("data-average"), row.querySelector("dd")?.textContent]));
  }

  it("average 를 주면 설명 문구 아래·차트 위에 띠가 보이고 값 네 개(방문접수·조회·계약 건, 조회율 %)가 소수 첫째 자리로 적힌다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" average={AVERAGE} />);
    expect([...strip().querySelectorAll("[data-average]")].map((r) => r.getAttribute("data-average"))).toEqual(["visit", "lookup", "contract", "rate"]);
    expect(averageValues()).toEqual({ visit: "2.5건", lookup: "1.2건", contract: "0.4건", rate: "48.0%" });
    expect([...strip().querySelectorAll("dt")].map((t) => t.textContent)).toEqual(["방문접수", "조회", "계약", "누적 조회율"]);
    const note = [...view.container.querySelectorAll("p")].find((p) => (p.textContent ?? "").startsWith("주말·공휴일 제외"));
    const chart = view.container.querySelector("[data-narrow]");
    expect(Boolean((note?.compareDocumentPosition(strip()) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(Boolean((strip().compareDocumentPosition(chart as Node) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it("드문 계약(0.1건 미만)은 「0.0건」이 되지 않게 소수 두 자리로 적고, 0 은 0.0건이다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="day" average={{ ...AVERAGE, lookup: 0, contract: 1 / 29 }} />);
    expect(averageValues()).toMatchObject({ lookup: "0.0건", contract: "0.03건" });
  });

  it("제목과 작은 글: 하루 평균(오늘 제외 · 0건인 날 포함) · 주 평균(이번 주 제외 · 0건인 주 포함) · 월 평균(이번 달 제외 · 0건인 달 포함)", () => {
    view = mount(<WeeklyChart points={DAYS} grain="day" average={AVERAGE} />);
    expect(strip().textContent).toContain("하루 평균");
    expect(strip().textContent).toContain("오늘 제외 · 0건인 날 포함");
    view.render(<WeeklyChart points={WEEKS} grain="week" average={AVERAGE} />);
    expect(strip().textContent).toContain("주 평균");
    expect(strip().textContent).not.toContain("하루 평균");
    expect(strip().textContent).toContain("이번 주 제외 · 0건인 주 포함");
    view.render(<WeeklyChart points={MONTHS} grain="month" average={AVERAGE} />);
    expect(strip().textContent).toContain("월 평균");
    expect(strip().textContent).toContain("이번 달 제외 · 0건인 달 포함");
  });

  it("일부만 든 주·달을 뺐거나 그것뿐이면 작은 글로 알리고, 아주 작은 평균은 0건처럼 보이지 않는다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" average={{ ...AVERAGE, cut: "dropped", contract: 1 / 201 }} />);
    expect(strip().textContent).toContain("이번 주·일부만 든 주 제외 · 0건인 주 포함");
    expect(averageValues()).toMatchObject({ contract: "0.01건 미만" });
    view.render(<WeeklyChart points={MONTHS} grain="month" average={{ ...AVERAGE, cut: "only" }} />);
    expect(strip().textContent).toContain("온전한 달이 없어 일부만 든 달로 계산");
  });
  it("진행 중인 칸뿐이라 빼지 못했으면 「아직 진행 중」이라 적는다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" average={{ ...AVERAGE, withoutCurrent: false }} />);
    expect(strip().textContent).toContain("아직 진행 중");
    expect(strip().textContent).not.toContain("제외");
  });

  it("다음 영업일 전 접수를 조회율에서 뺐으면(NO.1033) 띠에 「누적 조회율은 다음 영업일 전 접수 N건 제외」를 적고, 0건이면 적지 않는다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="day" average={{ ...AVERAGE, rateExcluded: 3 }} />);
    expect(strip().querySelector('[data-perf-note="rate-excluded"]')?.textContent).toBe("누적 조회율은 다음 영업일 종료 전 접수 3건 제외");
    expect(averageValues()).toMatchObject({ rate: "48.0%" });
    view.render(<WeeklyChart points={WEEKS} grain="day" average={AVERAGE} />);
    expect(strip().querySelector('[data-perf-note="rate-excluded"]')).toBeNull();
  });

  it("조회율이 null(방문접수 0건)이면 「—」로 적는다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" average={{ ...AVERAGE, visit: 0, lookup: 0, rate: null }} />);
    expect(averageValues()).toEqual({ visit: "0.0건", lookup: "0.0건", contract: "0.4건", rate: "—" });
  });

  it("average 가 null 이거나 없으면 띠가 없다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" average={null} />);
    expect(view.container.querySelector("[data-flow-average]")).toBeNull();
    view.render(<WeeklyChart points={WEEKS} grain="week" />);
    expect(view.container.querySelector("[data-flow-average]")).toBeNull();
  });

  it("값 글자는 13px 굵게 남색 숫자 자리 맞춤, 이름은 12px 보조색이고 색 표시는 차트와 같은 WEDLY 색이다(계약만 8px 네모)", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" average={AVERAGE} />);
    const dd = strip().querySelector("dd");
    for (const name of ["text-[13px]", "font-bold", "text-wedly-navy", "tabular-nums"]) expect(dd?.className).toContain(name);
    const dt = strip().querySelector("dt");
    expect(dt?.className).toContain("text-[12px]");
    expect(dt?.className).toContain("text-wedly-t2");
    const marks = [...strip().querySelectorAll("dt i")];
    expect(marks.map((m) => m.getAttribute("class"))).toEqual([
      expect.stringContaining("bg-wedly-bg-blue"),
      expect.stringContaining("bg-wedly-teal"),
      expect.stringContaining("bg-wedly-accent"),
      expect.stringContaining("bg-wedly-navy"),
    ]);
    expect(marks[2].getAttribute("class")).toContain("size-2");
    expect(marks[2].getAttribute("class")).toContain("rounded-[2px]");
    expect(marks[0].getAttribute("class")).toContain("size-[9px]");
    expect(strip().className).toContain("bg-wedly-bg-gray");
    expect(strip().className).toContain("rounded-lg");
    expect(strip().className).toContain("px-3");
    expect(strip().className).toContain("py-2");
  });

  it("넓으면 한 줄로 늘어서고, 좁으면(390px) 값 네 개가 두 칸 두 줄이 된다", () => {
    view = mount(<WeeklyChart points={WEEKS} grain="week" average={AVERAGE} />);
    expect(strip().querySelector("dl")?.className).not.toContain("grid-cols-2");
    expect(strip().className).toContain("flex-wrap");
    view.unmount();
    restoreWidth?.();
    restoreWidth = stubClientWidth(390);
    view = mount(<WeeklyChart points={WEEKS} grain="week" average={AVERAGE} />);
    expect(view.container.querySelector("[data-narrow]")?.getAttribute("data-narrow")).toBe("true");
    expect(strip().querySelector("dl")?.className).toContain("grid-cols-2");
    expect(strip().className).toContain("grid");
    expect([...strip().querySelectorAll("[data-average]")]).toHaveLength(4);
  });
});

describe("날이 많아 칸이 아주 좁을 때(일별 90일, 폭 300)", () => {
  // 2026-09-17 ~ 2026-12-15 — 하루도 빠짐없이 90일. 칸 폭은 (300-34-14)/90 = 2.8px
  const DAYS_90 = Array.from({ length: 90 }, (_, i) =>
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
    view = mount(<WeeklyChart points={DAYS_90} grain="day" onGrain={() => {}} />);
    chart().getBoundingClientRect = () => new DOMRect(10, 0, 300, 420);
  });

  it("누르는 자리는 칸 폭을 꽉 채워 이웃 칸과 빈틈이 없다", () => {
    const hits = [...chart().querySelectorAll("rect[data-hit]")].map((r) => ({ x: Number(r.getAttribute("x")), w: Number(r.getAttribute("width")) }));
    expect(hits).toHaveLength(90);
    expect(hits[0].x).toBe(34);
    for (let i = 0; i < hits.length; i++) {
      expect(hits[i].w).toBeCloseTo(2.8, 6);
      if (i > 0) expect(hits[i].x).toBeCloseTo(hits[i - 1].x + hits[i - 1].w, 6);
    }
  });

  it("손가락을 옆으로 밀면 그 자리 날짜의 설명이 따라온다", () => {
    pointer(chart(), "pointerdown", { x: 60, y: 100 });
    pointer(chart(), "pointermove", { x: 10 + 34 + 2.8 * 40 + 1, y: 102 });
    expect(tipTitleText()).toBe("10/27");
    pointer(chart(), "pointermove", { x: 10 + 34 + 2.8 * 41 + 1, y: 102 });
    expect(tipTitleText()).toBe("10/28");
    pointer(chart(), "pointermove", { x: 309, y: 102 });
    expect(tipTitleText()).toBe("12/15 · 오늘");
  });

  it("밀어서 띄운 설명은 범위·기간이 바뀌어 점이 달라지면 닫힌다", () => {
    pointer(chart(), "pointerdown", { x: 60, y: 100 });
    pointer(chart(), "pointermove", { x: 309, y: 102 });
    pointer(chart(), "pointerup", { x: 309, y: 102 });
    expect(tipTitleText()).toBe("12/15 · 오늘");
    // 같은 점으로 다시 그리면 그대로 두고, 그날이 새 범위에 남아 있어도 점이 바뀌면 닫는다
    view?.render(<WeeklyChart points={DAYS_90} grain="day" onGrain={() => {}} range="30" />);
    expect(tipTitleText()).toBe("12/15 · 오늘");
    view?.render(<WeeklyChart points={DAYS_90.slice(-7)} grain="day" onGrain={() => {}} range="7" />);
    expect(tipTitleText()).toBe(null);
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

  // NO.1007 — 칸이 17px 보다 좁으면 숫자는 마지막 칸에만, 조회율 숫자는 오른쪽 끝에 맞춘다. 칸이 16px 보다 좁으면 현재 칸에만 작은 점.
  it("조회율·건수 숫자는 마지막 칸(오늘)에만 적고, 조회율 숫자는 오른쪽 끝에 맞춘다(text-anchor end)", () => {
    const values = [...chart().querySelectorAll("text[data-value]")];
    expect(values.map((t) => t.getAttribute("data-value"))).toEqual(["rate", "visit"]);
    expect(valueKeys("2026-12-15")).toEqual(["rate", "visit"]);
    expect(valueContents("2026-12-15")).toEqual(["0%", "1"]);
    expect(valueTexts("2026-12-15")[0].getAttribute("text-anchor")).toBe("end");
    expect(valueTexts("2026-12-15")[1].getAttribute("text-anchor")).toBe("middle");
  });

  it("작은 점은 오늘 칸에만 찍고(반지름 3·계약 6px 네모), 막대는 모든 칸에 얇게 그린다(오늘 막대는 실선 1px)", () => {
    expect(chart().querySelectorAll('[data-mark="rate"]')).toHaveLength(1);
    expect(chart().querySelectorAll('[data-mark="lookup"]')).toHaveLength(1);
    expect(chart().querySelectorAll('[data-mark="contract"]')).toHaveLength(1);
    expect(chart().querySelector('[data-point="2026-12-15"] [data-mark="rate"]')?.getAttribute("r")).toBe("3");
    expect(chart().querySelector('[data-point="2026-12-15"] [data-mark="lookup"]')?.getAttribute("r")).toBe("3");
    expect(chart().querySelector('[data-point="2026-12-15"] [data-mark="contract"]')?.getAttribute("width")).toBe("6");
    expect(bars()).toHaveLength(90);
    const today = bars()[89];
    expect(today.getAttribute("class")).toContain("fill-white");
    expect(today.getAttribute("stroke-width")).toBe("1");
    expect(today.getAttribute("stroke-dasharray")).toBeNull();
  });

  it("가로 이름표는 마지막 칸부터 13칸마다(이름표 34px ÷ 칸 2.8px 올림) 적는다", () => {
    const labels = [...chart().querySelectorAll("text[data-axis]")];
    expect(labels).toHaveLength(7);
    expect(labels[labels.length - 1].textContent).toBe("12/15");
    expect(labels[labels.length - 1].getAttribute("data-axis")).toBe("current");
  });
});

// NO.1012·NO.1033 후속 — 조회는 조회한 날 칸에 세고, 위쪽 조회율 선은 그 시점까지의 누적 조회율이다.
describe("WeeklyChart 조회일 기준(NO.1012)", () => {
  const RATE_NOTE_WEEK = "누적 조회율 = 이 주까지 누적 조회 3건 ÷ 누적 방문접수 3건";
  function tipNotes(): string[] {
    return [...(view?.container.querySelectorAll("[data-chart-tip] [data-chart-tip-note]") ?? [])].map((p) => p.textContent ?? "");
  }

  it("설명 풍선 숫자 줄 아래에 누적 조회율 계산식을 적는다 — 숫자 줄은 그대로", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-12-07"));
    expect(tipLines()).toEqual(["12/7 주", "방문접수3건", "조회 완료3건", "계약0건", "누적 조회율100.0%"]);
    expect(tipNotes()).toEqual([RATE_NOTE_WEEK]);
  });

  it("일별은 「이 날」, 월별은 「이 달」로 적는다", () => {
    view = mount(<WeeklyChart points={[weekOf("2026-12-16", { visit: 2, lookup: 1 }), weekOf("2026-12-17", { visit: 3, lookup: 2 }, { current: true })]} grain="day" />);
    hover(col("2026-12-17"));
    expect(tipNotes()).toEqual(["누적 조회율 = 이 날까지 누적 조회 2건 ÷ 누적 방문접수 3건"]);
    view.unmount();
    view = mount(<WeeklyChart points={[weekOf("2026-11-01", { visit: 2, lookup: 1 }), weekOf("2026-12-01", { visit: 3, lookup: 2 }, { current: true })]} grain="month" />);
    hover(col("2026-12-01"));
    expect(tipNotes()).toEqual(["누적 조회율 = 이 달까지 누적 조회 2건 ÷ 누적 방문접수 3건"]);
  });

  it("조회일을 몰라 방문접수한 칸에 센 조회가 있으면 그 칸 풍선에만 건수를 알린다", () => {
    const points: FlowPoint[] = [
      weekOf("2026-12-07", { visit: 3, lookup: 2 }),
      { ...weekOf("2026-12-14", { visit: 2, lookup: 2 }, { current: true }), lookupUndated: 1 },
    ];
    view = mount(<WeeklyChart points={points} />);
    hover(col("2026-12-14"));
    expect(tipNotes()).toEqual(["누적 조회율 = 이 주까지 누적 조회 2건 ÷ 누적 방문접수 2건", "조회일을 모르는 1건은 방문접수한 주에 셌습니다."]);
    unhover(col("2026-12-14"));
    hover(col("2026-12-07"));
    expect(tipNotes()).toEqual(["누적 조회율 = 이 주까지 누적 조회 2건 ÷ 누적 방문접수 3건"]);
  });

  it("누적 방문접수 0건인 칸은 조회율이 없어 조회율 설명도 붙이지 않는다", () => {
    const points = [weekOf("2026-12-07", { visit: 2, lookup: 1 }), weekOf("2026-12-14", { lookup: 2 }, { current: true })];
    view = mount(<WeeklyChart points={points} />);
    hover(col("2026-12-14"));
    expect(tipLines()).toEqual(["12/14 주 · 이번 주", "방문접수0건", "조회 완료2건", "계약0건", "누적 조회율—"]);
    expect(tipNotes()).toEqual([]);
  });

  it("조회율이 100% 를 넘는 칸이 들어와도 숫자는 그대로(300%) 적고 점은 100% 높이에 붙인다 — 위 칸 밖으로 나가지 않는다", () => {
    const points = [weekOf("2026-12-07", { visit: 2, lookup: 1 }), weekOf("2026-12-14", { visit: 1, lookup: 3 }, { current: true })];
    view = mount(<WeeklyChart points={points} />);
    expect(valueContents("2026-12-14")).toContain("300%");
    const dot = view.container.querySelector('[data-point="2026-12-14"] [data-mark="rate"]');
    expect(Number(dot?.getAttribute("cy"))).toBeCloseTo(WEEK_CHART.rate.top, 6);
    hover(col("2026-12-14"));
    expect(tipLines()).toContain("누적 조회율300.0%");
  });

  it("넓은 배치의 풍선 설명 글은 숫자 줄 폭을 늘리지 않고 그 폭 안에서 줄을 바꾼다(w-0 min-w-full), 좁은 배치는 두 칸을 다 쓴다", () => {
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-12-07"));
    const wide = view.container.querySelector("[data-chart-tip] [data-chart-tip-note]");
    expect(wide?.className).toContain("w-0 min-w-full whitespace-normal");
    expect(tipBox().className).toContain("min-w-[240px]");
    view.unmount();
    restoreWidth?.();
    restoreWidth = stubClientWidth(300);
    view = mount(<WeeklyChart points={WEEKS} />);
    hover(col("2026-12-07"));
    expect(view.container.querySelector("[data-chart-tip] [data-chart-tip-note]")?.className).toContain("col-span-full");
    expect(tipBox().className).not.toContain("min-w-[240px]");
  });

  it("계약일을 모르는 계약 수를 받으면 설명글 아래에 그래프에 넣지 않았다고 알리고, 0건이면 알리지 않는다", () => {
    view = mount(<WeeklyChart points={WEEKS} undatedContracts={2} />);
    expect(view.container.querySelector('[data-flow-note="undated-contract"]')?.textContent).toBe(
      "계약일을 모르는 계약 2건은 그래프에 넣지 않았습니다(위쪽 카드에는 셉니다).",
    );
    view.unmount();
    view = mount(<WeeklyChart points={WEEKS} />);
    expect(view.container.querySelector('[data-flow-note="undated-contract"]')).toBeNull();
  });
});

// NO.1033 — 방문접수한 다음 영업일이 오기 전인 접수는 칸 조회율(점·선·숫자·풍선·칸 이름)에서 뺀다. 막대·건수는 그대로
describe("WeeklyChart 다음 영업일 전 접수(NO.1033)", () => {
  // 12/7 주: 방문접수 4건 중 2건이 다음 영업일 전 → 조회율 바탕은 방문접수 2·조회 1(50%).
  // 12/14 주(이번 주): 방문접수 1건이 다음 영업일 전 → 조회율 바탕이 0건이라 조회율이 없다.
  const DUE_WEEKS = [
    weekOf("2026-11-30", { visit: 2, lookup: 1 }),
    weekOf("2026-12-07", { visit: 4, lookup: 1 }, { rateBase: { visit: 2, lookup: 1, excluded: 2 } }),
    weekOf("2026-12-14", { visit: 1, lookup: 0 }, { current: true, rateBase: { visit: 0, lookup: 0, excluded: 1 } }),
  ];
  function tipNotes(): string[] {
    return [...(view?.container.querySelectorAll("[data-chart-tip] [data-chart-tip-note]") ?? [])].map((p) => p.textContent ?? "");
  }

  it("풍선·칸 이름의 조회율은 뺀 뒤의 값(1 ÷ 2 = 50%)이고, 건수 줄은 그대로 다 센다", () => {
    view = mount(<WeeklyChart points={DUE_WEEKS} />);
    hover(col("2026-12-07"));
    expect(tipLines()).toEqual(["12/7 주", "방문접수4건", "조회 완료1건", "계약0건", "누적 조회율50.0%"]);
    expect(col("2026-12-07").getAttribute("aria-label")).toBe("12/7 주: 방문접수 4건, 조회 1건, 계약 0건, 누적 조회율 50.0%");
    expect(valueContents("2026-12-07")).toContain("50%");
  });

  it("뺀 접수가 있는 칸 풍선에만 「누적 조회율은 다음 영업일 전 접수 N건 제외」를 알린다", () => {
    view = mount(<WeeklyChart points={DUE_WEEKS} />);
    hover(col("2026-12-07"));
    expect(tipNotes()).toEqual([
      "누적 조회율 = 이 주까지 누적 조회 1건 ÷ 누적 방문접수 2건",
      "누적 조회율은 다음 영업일 종료 전 접수 2건 제외 — 방문접수한 다음 영업일이 지난 뒤(익익일 00시)부터 셉니다.",
    ]);
    unhover(col("2026-12-07"));
    hover(col("2026-11-30"));
    expect(tipNotes()).toHaveLength(1);
  });

  it("다음 영업일 전 접수뿐인 칸은 막대는 그리되 조회율 점·숫자·선이 없고 풍선 조회율은 「—」다", () => {
    view = mount(<WeeklyChart points={DUE_WEEKS} />);
    expect(view.container.querySelectorAll('path[data-mark="visit"]')).toHaveLength(3);
    // 이번 주 점 묶음에는 조회·계약 점만 있고 조회율 점은 없다
    expect([...view.container.querySelectorAll('[data-point="2026-12-14"] [data-mark]')].map((el) => el.getAttribute("data-mark"))).toEqual(["lookup", "contract"]);
    expect(valueKeys("2026-12-14")).not.toContain("rate");
    // 조회율 선은 11/30 → 12/7 한 구간뿐(이번 주로 이어지는 점선이 없다)
    expect(view.container.querySelectorAll('line[data-series="rate"]')).toHaveLength(1);
    hover(col("2026-12-14"));
    expect(tipLines()).toEqual(["12/14 주 · 이번 주", "방문접수1건", "조회 완료0건", "계약0건", "누적 조회율—"]);
    expect(tipNotes()).toEqual(["누적 조회율은 다음 영업일 종료 전 접수 1건 제외 — 방문접수한 다음 영업일이 지난 뒤(익익일 00시)부터 셉니다."]);
    expect(col("2026-12-14").getAttribute("aria-label")).toBe("12/14 주: 방문접수 1건, 조회 0건, 계약 0건, 누적 조회율 —");
  });

  it("칸이 좁아(일별 90일, 폭 300) 점을 한 칸에만 그릴 때 오늘이 다음 영업일 전 접수뿐이면 조회율 점·숫자는 조회율이 있는 마지막 날에 둔다", () => {
    restoreWidth?.();
    restoreWidth = stubClientWidth(300);
    // 2026-09-17 ~ 2026-12-15 — 마지막 날(12/15, 오늘)은 방문접수 1건이 다음 영업일 전이라 조회율이 없다
    const days = Array.from({ length: 90 }, (_, i) =>
      weekOf(
        new Date(Date.UTC(2026, 8, 17 + i)).toISOString().slice(0, 10),
        { visit: 1 },
        i === 89 ? { current: true, rateBase: { visit: 0, lookup: 0, excluded: 1 } } : {},
      ),
    );
    view = mount(<WeeklyChart points={days} grain="day" onGrain={() => {}} />);
    const rateDots = [...view.container.querySelectorAll('circle[data-mark="rate"]')].map((c) => c.closest("[data-point]")?.getAttribute("data-point"));
    expect(rateDots).toEqual(["2026-12-14"]);
    expect(valueKeys("2026-12-14")).toContain("rate");
    expect(valueKeys("2026-12-15")).not.toContain("rate");
    // 조회·계약 점은 지금처럼 오늘 칸에만 있다
    expect([...view.container.querySelectorAll('[data-point="2026-12-15"] [data-mark]')].map((el) => el.getAttribute("data-mark"))).toEqual(["lookup", "contract"]);
  });

  it("설명 문구가 다음 영업일 전 접수를 조회율에서 뺀다고 알린다", () => {
    view = mount(<WeeklyChart points={DUE_WEEKS} />);
    const note = [...view.container.querySelectorAll("p")].find((p) => (p.textContent ?? "").startsWith("주말·공휴일 제외"));
    expect(note?.textContent).toContain("방문접수한 다음 영업일이 끝나기 전(익익일 00시 전, 금요일 접수는 화요일 00시 전)에는 그 접수를 조회율에서 뺍니다.");
  });
});
