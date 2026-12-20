// NO.1007 1차 DB 「성과」 탭 — 조회·계약 흐름 차트의 숫자·이름표 자리 고르기 시험(React·DOM 없음).
import { describe, expect, it } from "vitest";
import {
  axisLabelEvery,
  axisLabelWidth,
  COUNT_TEXT_GAP,
  countStep,
  isShownAt,
  placeCounts,
  rateStep,
  rateTextY,
  type CountSpot,
  type RateNeighbor,
} from "./performance-chart-labels";

// 아래 칸의 맨 위·맨 아래 y — 승인 시안과 같다(top 204, 높이 176)
const TOP = 204;
const BASE = 380;

function spotOf(over: Partial<CountSpot>): CountSpot {
  return { visit: 0, lookup: 0, contract: 0, yVisit: BASE, yLookup: BASE, yContract: BASE, ...over };
}

describe("placeCounts — 건수 숫자 자리", () => {
  it("건수가 모두 0건이면 숫자를 하나도 적지 않는다", () => {
    expect(placeCounts(spotOf({}), TOP, BASE)).toEqual([]);
  });

  it("세 건수가 서로 멀면 방문접수는 막대 위 9px, 조회는 점 아래 13px, 계약은 점 위 13px 에 둔다(첫 후보)", () => {
    const spot = spotOf({ visit: 4, lookup: 3, contract: 2, yVisit: 250, yLookup: 300, yContract: 340 });
    expect(placeCounts(spot, TOP, BASE)).toEqual([
      { key: "visit", y: 241 },
      { key: "lookup", y: 313 },
      { key: "contract", y: 327 },
    ]);
  });

  it("0건인 건수는 적지 않는다(순서는 방문접수·조회·계약)", () => {
    const spot = spotOf({ visit: 1, contract: 1, yVisit: 250, yContract: 340 });
    expect(placeCounts(spot, TOP, BASE)).toEqual([
      { key: "visit", y: 241 },
      { key: "contract", y: 327 },
    ]);
    expect(placeCounts(spotOf({ contract: 1, yContract: 340 }), TOP, BASE).map((p) => p.key)).toEqual(["contract"]);
  });

  it("조회 점과 계약 점이 같은 높이면 조회는 아래(+13), 계약은 위(-13)로 갈라 적는다", () => {
    const spot = spotOf({ lookup: 2, contract: 2, yLookup: 300, yContract: 300 });
    expect(placeCounts(spot, TOP, BASE)).toEqual([
      { key: "lookup", y: 313 },
      { key: "contract", y: 287 },
    ]);
  });

  it("방문접수 막대 끝과 조회 점이 5px 차이여도 두 숫자는 서로 12.5px 이상 떨어진다", () => {
    const spot = spotOf({ visit: 3, lookup: 2, yVisit: 300, yLookup: 305 });
    const out = placeCounts(spot, TOP, BASE);
    expect(out).toEqual([
      { key: "visit", y: 291 },
      { key: "lookup", y: 318 },
    ]);
    expect(Math.abs(out[0].y - out[1].y)).toBeGreaterThanOrEqual(COUNT_TEXT_GAP);
  });

  it("방문접수 숫자 자리가 조회 점과 11px 안으로 붙으면 다음 후보(-14)로 비킨다", () => {
    // 첫 후보 291 은 점(300)과 9px — 벌점 40. 두 번째 후보 286 은 점과 14px — 순서 벌점 3 뿐
    expect(placeCounts(spotOf({ visit: 1, yVisit: 300, yLookup: 300 }), TOP, BASE)).toEqual([{ key: "visit", y: 286 }]);
  });

  it("방문접수만 있는 칸은 막대 위 9px 에 한 개만 적는다", () => {
    expect(placeCounts(spotOf({ visit: 1, yVisit: 300 }), TOP, BASE)).toEqual([{ key: "visit", y: 291 }]);
  });

  it("맨 위까지 닿은 막대 위에도 숫자가 들어간다(위 칸 한계 top - 30 안쪽)", () => {
    const out = placeCounts(spotOf({ visit: 9, yVisit: TOP }), TOP, BASE);
    expect(out).toEqual([{ key: "visit", y: 195 }]);
    expect(out[0].y).toBeGreaterThanOrEqual(TOP - 30);
  });

  it("바닥선 아래로는 내려가지 않는다 — 바닥에 붙은 조회 점의 숫자는 위(-13)로 올린다", () => {
    const out = placeCounts(spotOf({ lookup: 1, yLookup: BASE, yVisit: BASE }), TOP, BASE);
    expect(out).toEqual([{ key: "lookup", y: 367 }]);
    expect(out[0].y).toBeLessThanOrEqual(BASE - 5);
  });

  it("바닥에 붙은 계약 점의 숫자는 점 위 13px 에 적는다", () => {
    expect(placeCounts(spotOf({ contract: 1, yContract: BASE }), TOP, BASE)).toEqual([{ key: "contract", y: 367 }]);
  });
});

describe("rateTextY — 조회율 숫자 높이", () => {
  const P = (hasRate: boolean, yRate: number): RateNeighbor => ({ hasRate, yRate });

  it("기본은 점 위 9px", () => {
    // 가운데 점(80)은 이웃(100)보다 높다 → 위에 적는다
    expect(rateTextY([P(true, 100), P(true, 80), P(true, 100)], 1, 42)).toBe(71);
  });

  it("이웃이 더 높이 있고 이웃이 모두 같거나 더 높으면 점 아래 15px 에 적는다", () => {
    const points = [P(true, 100), P(true, 80), P(true, 100)];
    expect(rateTextY(points, 0, 42)).toBe(115);
    expect(rateTextY(points, 2, 42)).toBe(115);
  });

  it("위 칸 맨 위(top - 12)까지 올라갈 자리가 없으면 점 아래 17px 에 적는다", () => {
    // 39 - 9 = 30 은 top - 12 = 30 보다 크지 않다 → 아래
    expect(rateTextY([P(true, 39)], 0, 42)).toBe(56);
    // 40 - 9 = 31 > 30 → 아직 위
    expect(rateTextY([P(true, 40)], 0, 42)).toBe(31);
  });

  it("조회율 점이 없는 칸(방문접수 0건·다음 영업일 전 접수만)은 이웃으로 치지 않는다", () => {
    expect(rateTextY([P(true, 100), P(false, 50), P(true, 100)], 0, 42)).toBe(91);
  });
});

describe("숫자를 적는 간격(rateStep·countStep·isShownAt)", () => {
  it("조회율 숫자: 칸 폭 34px 이상이면 매 칸(1), 17px 이상이면 두 칸마다(2), 그보다 좁으면 마지막만(0)", () => {
    expect([40, 34, 33.9, 17, 16.9].map(rateStep)).toEqual([1, 1, 2, 2, 0]);
  });

  it("건수 숫자: 가장 큰 건수의 자릿수 × 7 + 5 가 필요한 폭이다(12 → 19px)", () => {
    expect([19, 18.9, 10, 9.5, 9.4].map((slot) => countStep(slot, 12))).toEqual([1, 2, 2, 2, 0]);
    // 한 자리 수는 12px, 세 자리 수는 26px
    expect(countStep(12, 5)).toBe(1);
    expect(countStep(11.9, 5)).toBe(2);
    expect(countStep(26, 100)).toBe(1);
    expect(countStep(25.9, 100)).toBe(2);
  });

  it("isShownAt — 마지막 칸이 0번이고, 간격 1 은 매 칸·2 는 짝수 번·0 은 마지막만", () => {
    expect([0, 1, 2, 3].map((back) => isShownAt(back, 1))).toEqual([true, true, true, true]);
    expect([0, 1, 2, 3, 4].map((back) => isShownAt(back, 2))).toEqual([true, false, true, false, true]);
    expect([0, 1, 2, 3].map((back) => isShownAt(back, 0))).toEqual([true, false, false, false]);
  });
});

describe("가로 이름표 간격(axisLabelWidth·axisLabelEvery)", () => {
  it("이름표 폭: 일 34 · 주 34(좁은 배치)/52(넓은 배치) · 월 34(두 해에 걸치면 60)", () => {
    expect(axisLabelWidth("day", false, false)).toBe(34);
    expect(axisLabelWidth("day", true, true)).toBe(34);
    expect(axisLabelWidth("week", true, false)).toBe(34);
    expect(axisLabelWidth("week", false, false)).toBe(52);
    expect(axisLabelWidth("month", false, false)).toBe(34);
    expect(axisLabelWidth("month", false, true)).toBe(60);
  });

  it("간격 = 이름표 폭 ÷ 칸 폭 을 올림(최소 1)", () => {
    expect(axisLabelEvery(284, 52)).toBe(1);
    expect(axisLabelEvery(52, 52)).toBe(1);
    expect(axisLabelEvery(28.4, 52)).toBe(2);
    expect(axisLabelEvery(52, 60)).toBe(2);
    expect(axisLabelEvery(2.8, 34)).toBe(13);
    expect(axisLabelEvery(1000, 34)).toBe(1);
  });
});
