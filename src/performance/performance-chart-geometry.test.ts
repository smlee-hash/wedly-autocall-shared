// NO.965·NO.1007 「성과」 탭 — 조회·계약 흐름 차트 좌표 계산 시험(React·DOM 없음).
import { describe, expect, it } from "vitest";
import { BIG_SLOT, CURRENT_NAME, layoutWeekChart, rateRuns, slotIndexAt, tipPosition, weekSegments, WEEK_CHART } from "./performance-chart-geometry";
import { COUNT_TEXT_GAP } from "./performance-chart-labels";
import { weekOf } from "./perf-test-utils";

/** 2026-01-05(월)부터 n 주 — 월요일 시작 날짜들 */
function mondays(n: number): string[] {
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 0, 5 + 7 * i)).toISOString().slice(0, 10));
}

describe("WEDLY 차트 상수(승인 시안 숫자)", () => {
  it("높이 420, 왼쪽 34·오른쪽 14, 위 칸 top 42·높이 92, 아래 칸 top 204·높이 176", () => {
    expect(WEEK_CHART).toMatchObject({
      height: 420,
      left: 34,
      right: 14,
      minWidth: 300,
      narrowBelow: 560,
      rate: { top: 42, h: 92 },
      counts: { top: 204, h: 176 },
      axisLabelY: 410,
      rateTitleY: 14,
      countsTitleY: 168,
      tipGap: 18,
      tipEdge: 4,
    });
    expect(BIG_SLOT).toBe(16);
  });
});

describe("layoutWeekChart", () => {
  it("주가 없으면 점 없이 빈 눈금만 돌려준다(폭 0 이면 최소 폭 300, 좁은 배치)", () => {
    const l = layoutWeekChart([], 0);
    expect(l.points).toEqual([]);
    expect(l.width).toBe(300);
    expect(l.height).toBe(420);
    expect(l.narrow).toBe(true);
    expect(l.slot).toBe(0);
    expect(l.big).toBe(false);
    expect(l.axisLabels).toEqual([]);
    expect(l.countGrid.map((g) => g.label)).toEqual(["0", ""]);
    expect(l.countGrid.map((g) => g.y)).toEqual([380, 204]);
    expect(l.rateGrid.map((g) => g.label)).toEqual(["0%", "50%", "100%"]);
  });

  it("560px 아래는 좁은 배치, 560px 부터는 넓은 배치", () => {
    expect(layoutWeekChart([weekOf("2026-12-07", { visit: 1 })], 559).narrow).toBe(true);
    expect(layoutWeekChart([weekOf("2026-12-07", { visit: 1 })], 560).narrow).toBe(false);
  });

  it("넓은 폭에서 칸 폭·가운데 x·조회율 눈금 y 가 시안 숫자와 같다", () => {
    const weeks = [
      weekOf("2026-11-30", { visit: 2, lookup: 1 }),
      weekOf("2026-12-07", { visit: 4, lookup: 4, contract: 2 }),
      weekOf("2026-12-14", { visit: 1, lookup: 0 }, { current: true }),
    ];
    const l = layoutWeekChart(weeks, 900);
    expect(l.slot).toBe((900 - WEEK_CHART.left - WEEK_CHART.right) / 3);
    expect(l.slot).toBe(284);
    expect(l.points.map((p) => p.x)).toEqual([34 + 142, 34 + 284 + 142, 34 + 568 + 142]);
    // 위 칸 top 42·높이 92 → 0% 는 134, 50% 는 88, 100% 는 42
    expect(l.rateGrid.map((g) => g.y)).toEqual([134, 88, 42]);
    expect(l.rateGrid.map((g) => g.zero)).toEqual([true, false, false]);
    expect(l.points[0].rate).toBe(50);
    expect(l.points[0].yRate).toBe(88);
    expect(l.points[1].yRate).toBe(42);
    expect(l.points[2].yRate).toBe(134);
    expect(l.big).toBe(true);
  });

  it("조회율은 정수 %로 반올림한다(1/3 → 33, 2/3 → 67)", () => {
    const l = layoutWeekChart([weekOf("2026-11-30", { visit: 3, lookup: 1 }), weekOf("2026-12-07", { visit: 3, lookup: 2 })], 900);
    expect(l.points.map((p) => p.rate)).toEqual([33, 67]);
    expect(l.points[0].yRate).toBeCloseTo(134 - 0.33 * 92, 9);
    expect(l.points[0].rateText?.text).toBe("33%");
    expect(l.points[1].rateText?.text).toBe("67%");
  });

  // NO.1012 — 조회는 조회한 날 칸에 세므로 칸 조회가 칸 방문접수보다 많을 수 있다
  it("조회율이 100% 를 넘는 칸은 rate·숫자는 그대로(300%), 점 높이는 100%(42)에 붙인다 — 위 칸 밖으로 나가지 않는다", () => {
    const l = layoutWeekChart([weekOf("2026-12-07", { visit: 2, lookup: 1 }), weekOf("2026-12-14", { visit: 1, lookup: 3 })], 900);
    expect(l.points[1].rate).toBe(300);
    expect(l.points[1].yRate).toBe(42);
    expect(l.points[1].rateText?.text).toBe("300%");
    expect(l.points[1].rateText?.y).toBeGreaterThanOrEqual(WEEK_CHART.rate.top - 14);
  });

  it("조회일을 몰라 방문접수한 칸에 센 조회 수(lookupUndated)를 점에 싣는다 — 없으면 0", () => {
    const l = layoutWeekChart([{ ...weekOf("2026-12-07", { visit: 2, lookup: 2 }), lookupUndated: 1 }, weekOf("2026-12-14", { visit: 1 })], 900);
    expect(l.points.map((p) => p.lookupUndated)).toEqual([1, 0]);
  });

  it("조회가 0건인 주는 조회율 0%(맨 아래 134)·조회 수·계약 수 점은 맨 아래 380 에 둔다", () => {
    const weeks = [weekOf("2026-11-30", { visit: 2, lookup: 2, contract: 1 }), weekOf("2026-12-07", { visit: 3 }), weekOf("2026-12-14", { visit: 1, lookup: 1 })];
    const l = layoutWeekChart(weeks, 900);
    const none = l.points[1];
    expect(none.rate).toBe(0);
    expect(none.yRate).toBe(134);
    // 아래 칸 top 204·높이 176 → 0건은 맨 아래 380
    expect(none.yLookup).toBe(380);
    expect(none.yContract).toBe(380);
  });

  it("방문접수가 0건인 칸은 조회율 0%(자리만)·hasVisit false·조회율 숫자 없음 — 그릴 때 막대·점·값을 거른다", () => {
    const l = layoutWeekChart([weekOf("2026-12-07")], 900);
    expect(l.points[0].hasVisit).toBe(false);
    expect(l.points[0].rate).toBe(0);
    expect(l.points[0].yRate).toBe(134);
    expect(l.points[0].rateText).toBeNull();
    expect(l.points[0].countTexts).toEqual([]);
  });

  it("아래 칸 세로 눈금은 방문접수·조회·계약 중 가장 큰 건수를 덮는 [1·2·5]×10ⁿ 간격이다", () => {
    const weeks = [weekOf("2026-11-30", { visit: 20, lookup: 0 }), weekOf("2026-12-07", { visit: 20, lookup: 10, contract: 3 })];
    const l = layoutWeekChart(weeks, 900);
    expect(l.countGrid.map((g) => g.label)).toEqual(["0", "5", "10", "15", "20"]);
    expect(l.countGrid.map((g) => g.y)).toEqual([380, 336, 292, 248, 204]);
    expect(l.countGrid.map((g) => g.zero)).toEqual([true, false, false, false, false]);
    // 방문접수 20 이 맨 위에 닿는다
    expect(l.points[0].yVisit).toBe(204);
    expect(l.points[1].yLookup).toBe(292);
    expect(l.points[0].yLookup).toBe(380);
    expect(l.points[1].yContract).toBeCloseTo(380 - (3 / 20) * 176, 9);
  });

  it("방문접수보다 계약이 많으면 눈금이 계약을 덮는다", () => {
    const l = layoutWeekChart([weekOf("2026-12-07", { visit: 2, lookup: 1, contract: 6 })], 900);
    expect(l.countGrid.map((g) => g.label)).toEqual(["0", "2", "4", "6"]);
    expect(l.points[0].yContract).toBe(204);
    expect(l.points[0].yVisit).toBeCloseTo(380 - (2 / 6) * 176, 9);
  });

  it("칸 폭이 16px 이상이면 big(모든 칸에 점·막대), 그보다 좁으면 현재 칸에만 작은 점", () => {
    const many = (n: number) => mondays(n).map((d) => weekOf(d, { visit: 1 }));
    // 폭 300 → 칸 합 252px
    expect(layoutWeekChart(many(15), 300).slot).toBeCloseTo(16.8, 9);
    expect(layoutWeekChart(many(15), 300).big).toBe(true);
    expect(layoutWeekChart(many(16), 300).slot).toBeCloseTo(15.75, 9);
    expect(layoutWeekChart(many(16), 300).big).toBe(false);
  });

  it("점 이름은 시작일 labelDay 로 만든다 — 없으면 start, 있으면(시작일이 주 가운데) labelDay", () => {
    const first = { ...weekOf("2026-11-30", { visit: 1, lookup: 1 }), labelDay: "2026-12-01" };
    const l = layoutWeekChart([first, weekOf("2026-12-07", { visit: 1 }), weekOf("2026-12-14", { visit: 1 }, { current: true })], 900);
    expect(l.points.map((p) => p.start)).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
    expect(l.points.map((p) => p.labelDay)).toEqual(["2026-12-01", "2026-12-07", "2026-12-14"]);
    expect(l.points.map((p) => p.name)).toEqual(["12/1 주", "12/7 주", "12/14 주"]);
    // 가로 이름표도 labelDay 를 쓴다(넓으면 「12/1 주」, 좁으면 「12/01」)
    expect(l.axisLabels.map((a) => a.text)).toEqual(["12/1 주", "12/7 주", "이번 주"]);
    expect(layoutWeekChart([first, weekOf("2026-12-07", { visit: 1 }), weekOf("2026-12-14", { visit: 1 }, { current: true })], 300).axisLabels.map((a) => a.text)).toEqual([
      "12/1",
      "12/7",
      "12/14",
    ]);
  });
});

describe("layoutWeekChart 가로 이름표", () => {
  const weeks = [weekOf("2026-11-23", { visit: 1 }), weekOf("2026-12-07", { visit: 1 }), weekOf("2026-12-14", { visit: 1 }, { current: true })];

  it("넓으면 「11/23 주」, 현재 칸은 「이번 주」(굵게) — 「12/14 (이번 주)」 꼴은 없다", () => {
    const l = layoutWeekChart(weeks, 900);
    expect(l.axisLabels.map((a) => a.text)).toEqual(["11/23 주", "12/7 주", "이번 주"]);
    expect(l.axisLabels.map((a) => a.current)).toEqual([false, false, true]);
    expect(l.axisLabels.map((a) => a.x)).toEqual(l.points.map((p) => p.x));
  });

  it("좁으면(300px, 칸 84px) 「 주」를 뗀 날짜 이름이고 현재 칸도 날짜 이름이다", () => {
    const l = layoutWeekChart(weeks, 300);
    expect(l.slot).toBe(84);
    expect(l.axisLabels.map((a) => a.text)).toEqual(["11/23", "12/7", "12/14"]);
    expect(l.axisLabels.map((a) => a.current)).toEqual([false, false, true]);
  });

  it("이름표가 칸보다 넓으면 마지막 칸부터 거꾸로 간격마다 적는다(주 30개·폭 900 → 칸 28.4px·간격 2)", () => {
    const thirty = mondays(30).map((d, i) => weekOf(d, { visit: 1 }, { current: i === 29 }));
    const l = layoutWeekChart(thirty, 900);
    expect(l.slot).toBeCloseTo(28.4, 9);
    expect(l.axisLabels.map((a) => a.index)).toEqual([1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29]);
    // 마지막 칸은 늘 적는다
    expect(l.axisLabels[l.axisLabels.length - 1]).toMatchObject({ index: 29, text: "이번 주", current: true });
  });

  it("월별 두 해에 걸치는 긴 이름(「26년 11월」)은 칸이 60px 보다 좁으면 건너뛴다", () => {
    const starts = ["2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01", "2027-01-01"];
    const months = starts.map((d, i) => weekOf(d, { visit: 1 }, { current: i === starts.length - 1 }));
    const l = layoutWeekChart(months, 360, "month");
    expect(l.slot).toBe(52);
    expect(l.axisLabels.map((a) => a.index)).toEqual([1, 3, 5]);
    // 좁은 배치라 현재 칸도 날짜 이름
    expect(l.axisLabels.map((a) => a.text)).toEqual(["26년 9월", "26년 11월", "27년 1월"]);
    // 한 해 안이면 「11월」처럼 짧으니 같은 폭에서도 모두 적는다
    const oneYear = ["2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"].map((d, i) => weekOf(d, { visit: 1 }, { current: i === 5 }));
    expect(layoutWeekChart(oneYear, 360, "month").axisLabels.map((a) => a.text)).toEqual(["7월", "8월", "9월", "10월", "11월", "12월"]);
  });
});

describe("layoutWeekChart 숫자 자리", () => {
  it("칸이 넓으면 방문접수가 있는 모든 칸에 조회율 숫자를 정수 %로 적는다(점 위, 이웃보다 낮은 점은 아래)", () => {
    const weeks = [
      weekOf("2026-11-30", { visit: 2, lookup: 1 }),
      weekOf("2026-12-07", { visit: 4, lookup: 4, contract: 2 }),
      weekOf("2026-12-14", { visit: 1, lookup: 0 }, { current: true }),
    ];
    const l = layoutWeekChart(weeks, 900);
    expect(l.points.map((p) => p.rateText)).toEqual([
      { text: "50%", y: 103, anchor: "middle" },
      { text: "100%", y: 33, anchor: "middle" },
      { text: "0%", y: 149, anchor: "middle" },
    ]);
  });

  it("건수 숫자는 0건을 빼고 적는다 — 방문접수만 있는 칸은 막대 위 9px", () => {
    const weeks = [
      weekOf("2026-11-30", { visit: 2, lookup: 1 }),
      weekOf("2026-12-07", { visit: 4, lookup: 4, contract: 2 }),
      weekOf("2026-12-14", { visit: 1, lookup: 0 }, { current: true }),
    ];
    const l = layoutWeekChart(weeks, 900);
    expect(l.points[2].countTexts).toEqual([{ key: "visit", y: 327 }]);
    expect(l.points[0].countTexts.map((t) => t.key)).toEqual(["visit", "lookup"]);
    expect(l.points[1].countTexts.map((t) => t.key)).toEqual(["visit", "lookup", "contract"]);
  });

  it("한 칸 안의 건수 숫자는 서로 12.5px 이상 떨어진다", () => {
    const l = layoutWeekChart([weekOf("2026-12-07", { visit: 10, lookup: 6, contract: 3 })], 900);
    const ys = l.points[0].countTexts.map((t) => t.y);
    expect(ys).toHaveLength(3);
    expect(l.points[0].countTexts.map((t) => t.key)).toEqual(["visit", "lookup", "contract"]);
    const sorted = [...ys].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(COUNT_TEXT_GAP - 1e-9);
  });

  it("방문접수 0건인 칸은 조회율 숫자가 없고 계약 건수 숫자만 있다", () => {
    const l = layoutWeekChart([weekOf("2026-12-07", { contract: 2 })], 900);
    expect(l.points[0].rateText).toBeNull();
    expect(l.points[0].countTexts.map((t) => t.key)).toEqual(["contract"]);
  });

  it("칸이 17~34px 이면 조회율 숫자는 마지막 칸부터 두 칸마다(칸 25.2px)", () => {
    const ten = mondays(10).map((d) => weekOf(d, { visit: 2, lookup: 1 }));
    const l = layoutWeekChart(ten, 300);
    expect(l.slot).toBeCloseTo(25.2, 9);
    expect(l.points.map((p) => p.rateText !== null)).toEqual([false, true, false, true, false, true, false, true, false, true]);
    expect(l.points[9].rateText?.anchor).toBe("middle");
  });

  it("칸이 17px 보다 좁으면 마지막 칸만 적고 좁은 배치에서는 오른쪽 끝에 맞춘다(text-anchor end)", () => {
    const twenty = mondays(20).map((d) => weekOf(d, { visit: 2, lookup: 1 }));
    const narrow = layoutWeekChart(twenty, 300);
    expect(narrow.points.map((p) => p.rateText !== null).filter(Boolean)).toHaveLength(1);
    expect(narrow.points[19].rateText?.anchor).toBe("end");
    // 넓은 배치(폭 560)에서 칸이 12.8px 로 좁아도 마지막 칸만 적되 가운데 맞춤이다
    const wide = layoutWeekChart(Array.from({ length: 40 }, (_, i) => weekOf(new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), { visit: 1 })), 560);
    expect(wide.narrow).toBe(false);
    expect(wide.slot).toBeCloseTo(12.8, 9);
    expect(wide.points.filter((p) => p.rateText !== null).map((p) => p.index)).toEqual([39]);
    expect(wide.points[39].rateText?.anchor).toBe("middle");
  });

  it("건수 숫자는 칸이 좁으면 마지막 칸부터 두 칸마다(최대 1건이면 12px 필요 → 칸 10.08px 은 두 칸마다)", () => {
    const l = layoutWeekChart(Array.from({ length: 25 }, (_, i) => weekOf(new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), { visit: 1 })), 300);
    expect(l.slot).toBeCloseTo(10.08, 9);
    expect(l.points.map((p) => p.countTexts.length > 0).slice(-5)).toEqual([true, false, true, false, true]);
  });

  it("칸이 아주 좁으면(90일, 폭 300 → 2.8px) 조회율·건수 숫자는 마지막 칸에만 있다", () => {
    const days = Array.from({ length: 90 }, (_, i) => weekOf(new Date(Date.UTC(2026, 8, 17 + i)).toISOString().slice(0, 10), { visit: 1 }, { current: i === 89 }));
    const l = layoutWeekChart(days, 300);
    expect(l.slot).toBeCloseTo(2.8, 9);
    expect(l.big).toBe(false);
    expect(l.points.filter((p) => p.rateText !== null).map((p) => p.index)).toEqual([89]);
    expect(l.points.filter((p) => p.countTexts.length > 0).map((p) => p.index)).toEqual([89]);
  });

  // NO.1033 — 오늘 방문접수는 다음 영업일 전이라 오늘 칸에 조회율이 없는 일이 흔하다.
  // 숫자 간격은 맨 끝 칸이 아니라 조회율이 있는 마지막 칸부터 센다(그 칸이 맨 끝이면 예전과 같다).
  it("칸이 17px 보다 좁고 마지막 칸이 다음 영업일 전 접수뿐이면 조회율이 있는 마지막 칸에 숫자를 적는다", () => {
    const days = Array.from({ length: 30 }, (_, i) =>
      weekOf(
        new Date(Date.UTC(2026, 10, 16 + i)).toISOString().slice(0, 10),
        { visit: 2, lookup: 1 },
        i === 29 ? { current: true, rateBase: { visit: 0, lookup: 0, excluded: 2 } } : {},
      ),
    );
    const l = layoutWeekChart(days, 390, "day");
    expect(l.slot).toBeCloseTo(11.4, 9);
    expect(l.rateTail).toBe(28);
    expect(l.points.filter((p) => p.rateText !== null).map((p) => p.index)).toEqual([28]);
    expect(l.points[28].rateText?.text).toBe("50%");
  });

  it("칸이 17~34px 이고 마지막 칸이 다음 영업일 전 접수뿐이면 조회율이 있는 마지막 칸부터 두 칸마다 적는다", () => {
    const ten = mondays(10).map((d, i) =>
      weekOf(d, { visit: 2, lookup: 1 }, i === 9 ? { current: true, rateBase: { visit: 0, lookup: 0, excluded: 2 } } : {}),
    );
    const l = layoutWeekChart(ten, 300);
    expect(l.slot).toBeCloseTo(25.2, 9);
    expect(l.rateTail).toBe(8);
    expect(l.points.map((p) => p.rateText !== null)).toEqual([true, false, true, false, true, false, true, false, true, false]);
  });

  it("조회율이 있는 칸이 하나도 없으면 rateTail 은 -1 이고 조회율 숫자도 없다", () => {
    const l = layoutWeekChart([weekOf("2026-12-14", { visit: 1 }, { current: true, rateBase: { visit: 0, lookup: 0, excluded: 1 } })], 900);
    expect(l.rateTail).toBe(-1);
    expect(l.points[0].rateText).toBe(null);
  });

  it("마지막 칸에 조회율이 있으면 rateTail 은 마지막 칸이다(예전 동작 그대로)", () => {
    const ten = mondays(10).map((d) => weekOf(d, { visit: 2, lookup: 1 }));
    expect(layoutWeekChart(ten, 300).rateTail).toBe(9);
    expect(layoutWeekChart([], 0).rateTail).toBe(-1);
  });
});

// 일·주·월 단위 — 점 이름(name)과 가로 이름표가 단위마다 다르다. 점의 start 는 날짜·그 주 월요일·그 달 1일이다.
describe("layoutWeekChart 단위(grain)", () => {
  const days = [weekOf("2026-12-13", { visit: 1 }), weekOf("2026-12-14", { visit: 1 }), weekOf("2026-12-15", { visit: 1 }, { current: true })];
  const months = [weekOf("2026-10-01", { visit: 1 }), weekOf("2026-11-01", { visit: 1 }), weekOf("2026-12-01", { visit: 1 }, { current: true })];

  it("단위를 안 주면 주별이다 — 점 이름은 「12/14 주」", () => {
    const l = layoutWeekChart([weekOf("2026-12-14", { visit: 1 })], 900);
    expect(l.points[0].name).toBe("12/14 주");
    expect(layoutWeekChart([weekOf("2026-12-14", { visit: 1 })], 900, "week").points[0].name).toBe("12/14 주");
  });

  it("점 이름: 일별은 「12/14」, 월별은 「12월」(앞 0 없음)", () => {
    expect(layoutWeekChart(days, 900, "day").points.map((p) => p.name)).toEqual(["12/13", "12/14", "12/15"]);
    expect(layoutWeekChart([weekOf("2026-09-01", { visit: 1 })], 900, "month").points[0].name).toBe("9월");
    expect(layoutWeekChart(months, 900, "month").points.map((p) => p.name)).toEqual(["10월", "11월", "12월"]);
  });

  it("월별 점들이 두 해에 걸치면 이름에 연도 뒤 두 자리를 붙인다(「25년 12월」)", () => {
    const l = layoutWeekChart([weekOf("2025-12-01", { visit: 1 }), weekOf("2026-01-01", { visit: 1 }, { current: true })], 900, "month");
    expect(l.points.map((p) => p.name)).toEqual(["25년 12월", "26년 1월"]);
    // 넓으면 현재 칸은 「이번 달」
    expect(l.axisLabels.map((a) => a.text)).toEqual(["25년 12월", "이번 달"]);
  });

  it("일별 이름표: 넓으면 현재 칸 「오늘」, 좁으면 날짜 이름(「12/15」)", () => {
    expect(layoutWeekChart(days, 900, "day").axisLabels.map((a) => a.text)).toEqual(["12/13", "12/14", "오늘"]);
    expect(layoutWeekChart(days, 300, "day").axisLabels.map((a) => a.text)).toEqual(["12/13", "12/14", "12/15"]);
  });

  it("월별 이름표: 넓으면 현재 칸 「이번 달」, 좁으면 「12월」, 지난 달은 넓든 좁든 「11월」", () => {
    expect(layoutWeekChart(months, 900, "month").axisLabels.map((a) => a.text)).toEqual(["10월", "11월", "이번 달"]);
    expect(layoutWeekChart(months, 300, "month").axisLabels.map((a) => a.text)).toEqual(["10월", "11월", "12월"]);
  });

  it("주별 이름표(넓으면 「이번 주」, 좁으면 「12/14」)", () => {
    const weeks = [weekOf("2026-11-30", { visit: 1 }), weekOf("2026-12-07", { visit: 1 }), weekOf("2026-12-14", { visit: 1 }, { current: true })];
    expect(layoutWeekChart(weeks, 900, "week").axisLabels.map((a) => a.text)).toEqual(["11/30 주", "12/7 주", "이번 주"]);
    expect(layoutWeekChart(weeks, 300, "week").axisLabels.map((a) => a.text)).toEqual(["11/30", "12/7", "12/14"]);
  });

  it("현재 묶음 이름: 오늘·이번 주·이번 달", () => {
    expect(CURRENT_NAME).toEqual({ day: "오늘", week: "이번 주", month: "이번 달" });
  });

  it("단위가 달라도 좌표 계산은 같다(칸 폭·x·조회율 y)", () => {
    const week = layoutWeekChart(days, 900, "week");
    const day = layoutWeekChart(days, 900, "day");
    expect(day.slot).toBe(week.slot);
    expect(day.points.map((p) => p.x)).toEqual(week.points.map((p) => p.x));
    expect(day.points.map((p) => p.yRate)).toEqual(week.points.map((p) => p.yRate));
  });
});

describe("slotIndexAt — 가로 자리가 든 칸", () => {
  const layout = layoutWeekChart([weekOf("2026-11-30"), weekOf("2026-12-07"), weekOf("2026-12-14")], 348); // 칸 폭 100: 34~134, 134~234, 234~334

  it("칸 안의 자리는 그 칸, 경계는 오른쪽 칸이다", () => {
    expect(layout.slot).toBe(100);
    expect([34, 133.9, 134, 233.9, 234, 333].map((x) => slotIndexAt(layout, x))).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it("왼쪽 눈금 글자나 오른쪽 여백으로 나가면 가장 가까운 끝 칸이다", () => {
    expect([-20, 0, 334, 900].map((x) => slotIndexAt(layout, x))).toEqual([0, 0, 2, 2]);
  });

  it("칸이 없으면 -1 이다", () => {
    expect(slotIndexAt(layoutWeekChart([], 366), 100)).toBe(-1);
  });
});

describe("weekSegments", () => {
  const weeks = [
    weekOf("2026-11-23", { visit: 2, lookup: 1 }),
    weekOf("2026-12-07", { visit: 3, lookup: 3, contract: 1 }),
    weekOf("2026-12-14", { visit: 1, lookup: 0 }, { current: true }),
  ];
  const points = layoutWeekChart(weeks, 900).points;

  it("세 줄 모두 이웃한 두 점마다 한 구간이다(점이 셋이면 둘)", () => {
    expect(weekSegments(points, "rate").map((s) => s.key)).toEqual(["rate-2026-11-23", "rate-2026-12-07"]);
    expect(weekSegments(points, "lookup")).toHaveLength(2);
    expect(weekSegments(points, "contract")).toHaveLength(2);
  });

  it("이번 주로 이어지는 마지막 구간만 점선이다", () => {
    const segs = weekSegments(points, "lookup");
    expect(segs.map((s) => s.dashed)).toEqual([false, true]);
  });

  it("점이 하나뿐이면 구간이 없다", () => {
    expect(weekSegments(points.slice(0, 1), "lookup")).toEqual([]);
  });
});

// NO.1001 J8·NO.1007 — 계약일 기준이라 방문접수가 없는(visit 0) 칸이 끼어 올 수 있다. 조회율 선·면은 그 칸에서 끊고, 건수 선은 모든 이웃을 잇는다.
describe("hasVisit·조회율 선 끊기", () => {
  const weeks = [
    weekOf("2026-11-23", { visit: 2, lookup: 1 }),
    weekOf("2026-11-30", { contract: 2, fund: 2 }),
    weekOf("2026-12-07", { visit: 3, lookup: 3 }),
    weekOf("2026-12-14", { visit: 1, lookup: 0 }, { current: true }),
  ];
  const points = layoutWeekChart(weeks, 900).points;

  it("hasVisit 는 stats.visit > 0 과 같다", () => {
    expect(points.map((p) => p.hasVisit)).toEqual([true, false, true, true]);
    expect(points.map((p) => p.hasVisit)).toEqual(weeks.map((w) => w.stats.visit > 0));
  });

  it("조회율 선은 방문접수 0건인 칸에서 끊는다 — 그 칸을 건너뛰어 앞뒤를 잇지 않는다", () => {
    const segs = weekSegments(points, "rate");
    expect(segs.map((s) => s.key)).toEqual(["rate-2026-12-07"]);
    expect(segs[0]).toMatchObject({ x1: points[2].x, y1: points[2].yRate, x2: points[3].x, y2: points[3].yRate });
  });

  it("dashed 는 이어지는 뒤 점의 current 다", () => {
    expect(weekSegments(points, "rate").map((s) => s.dashed)).toEqual([true]);
    const tail = layoutWeekChart([weekOf("2026-11-23", { visit: 2, lookup: 1 }), weekOf("2026-11-30", { visit: 1, lookup: 1 }), weekOf("2026-12-14", { visit: 1, lookup: 1 }, { current: true })], 900).points;
    expect(weekSegments(tail, "rate").map((s) => s.dashed)).toEqual([false, true]);
  });

  it("조회 수·계약 수 선은 모든 이웃을 잇는다(visit 0 인 점도 끊지 않는다)", () => {
    for (const series of ["lookup", "contract"] as const) {
      const segs = weekSegments(points, series);
      expect(segs).toHaveLength(3);
      expect(segs.map((s) => s.key)).toEqual([`${series}-2026-11-23`, `${series}-2026-11-30`, `${series}-2026-12-07`]);
      expect(segs.map((s) => s.dashed)).toEqual([false, false, true]);
    }
  });

  it("방문접수가 이어진 두 칸이 없으면 조회율 구간이 없다", () => {
    expect(weekSegments(points.filter((p) => p.hasVisit).slice(0, 1), "rate")).toEqual([]);
    expect(weekSegments(points.filter((p) => !p.hasVisit), "rate")).toEqual([]);
    expect(weekSegments([points[0], points[1]], "rate")).toEqual([]);
    expect(weekSegments([points[1], points[2]], "rate")).toEqual([]);
  });

  it("visit 0 인 칸도 아래 칸 점(조회 수·계약 수)은 제자리에 있다", () => {
    expect(points[1].yContract).toBeLessThan(points[1].yLookup);
    expect(points[1].yLookup).toBe(380);
  });
});

describe("rateRuns — 조회율 면을 칠 묶음", () => {
  it("방문접수가 모든 칸에 있으면 한 묶음이다", () => {
    const points = layoutWeekChart([weekOf("2026-11-23", { visit: 1 }), weekOf("2026-11-30", { visit: 1 }), weekOf("2026-12-07", { visit: 1 })], 900).points;
    expect(rateRuns(points).map((run) => run.map((p) => p.start))).toEqual([["2026-11-23", "2026-11-30", "2026-12-07"]]);
  });

  it("방문접수 0건인 칸에서 끊고, 점이 하나뿐인 묶음은 칠하지 않는다", () => {
    const points = layoutWeekChart(
      [weekOf("2026-11-23", { visit: 2, lookup: 1 }), weekOf("2026-11-30", { contract: 2 }), weekOf("2026-12-07", { visit: 3, lookup: 3 }), weekOf("2026-12-14", { visit: 1 }, { current: true })],
      900,
    ).points;
    expect(rateRuns(points).map((run) => run.map((p) => p.start))).toEqual([["2026-12-07", "2026-12-14"]]);
  });

  it("묶음이 둘이면 둘 다 돌려주고, 칸이 없거나 방문접수가 없으면 빈 목록이다", () => {
    const points = layoutWeekChart(
      [
        weekOf("2026-11-09", { visit: 1 }),
        weekOf("2026-11-16", { visit: 1 }),
        weekOf("2026-11-23", { contract: 1 }),
        weekOf("2026-11-30", { visit: 1 }),
        weekOf("2026-12-07", { visit: 1 }, { current: true }),
      ],
      900,
    ).points;
    expect(rateRuns(points).map((run) => run.map((p) => p.start))).toEqual([
      ["2026-11-09", "2026-11-16"],
      ["2026-11-30", "2026-12-07"],
    ]);
    expect(rateRuns([])).toEqual([]);
    expect(rateRuns(layoutWeekChart([weekOf("2026-12-07", { contract: 1 })], 900).points)).toEqual([]);
  });
});

describe("설명 풍선 자리(tipPosition — 실제로 잰 풍선 크기)", () => {
  const box = { boxWidth: 900, boxHeight: 420 };

  it("안내선 오른쪽 18px 에 둔다", () => {
    expect(tipPosition({ ...box, pointX: 100, tipWidth: 150, tipHeight: 100 }).left).toBe(118);
  });

  it("오른쪽이 모자라면 왼쪽에 둔다(경계 값 포함) — 풍선 폭을 어림하지 않고 잰 폭으로 가른다", () => {
    // 728 + 18 + 150 = 896 = 900 − 4 → 아직 오른쪽
    expect(tipPosition({ ...box, pointX: 728, tipWidth: 150, tipHeight: 100 }).left).toBe(746);
    // 729 + 18 + 150 = 897 > 896 → 왼쪽: 729 − 18 − 150
    expect(tipPosition({ ...box, pointX: 729, tipWidth: 150, tipHeight: 100 }).left).toBe(561);
    // 같은 점이라도 풍선이 더 넓으면 일찍 왼쪽으로 넘어간다
    expect(tipPosition({ ...box, pointX: 600, tipWidth: 270, tipHeight: 100 }).left).toBe(618);
    expect(tipPosition({ ...box, pointX: 600, tipWidth: 280, tipHeight: 100 }).left).toBe(302);
  });

  it("왼쪽으로 넘겨도 상자 왼쪽 끝 4px 밖으로는 나가지 않는다", () => {
    expect(tipPosition({ boxWidth: 300, boxHeight: 420, pointX: 120, tipWidth: 200, tipHeight: 100 }).left).toBe(4);
  });

  it("세로는 풍선 가운데를 두 칸의 가운데(42 ~ 380 의 가운데 211)에 맞춘다", () => {
    expect(tipPosition({ ...box, pointX: 100, tipWidth: 150, tipHeight: 100 }).top).toBe(161);
    expect(tipPosition({ ...box, pointX: 100, tipWidth: 150, tipHeight: 50 }).top).toBe(186);
  });

  it("세로는 상자 위·아래 4px 안쪽으로 가둔다", () => {
    // 풍선이 아주 커서 가운데를 맞추면 위로 나가는 경우: 위 한계 4 와 아래 한계 420 − 높이 − 4 중 작은 쪽
    expect(tipPosition({ ...box, pointX: 100, tipWidth: 150, tipHeight: 412 }).top).toBe(4);
    expect(tipPosition({ ...box, pointX: 100, tipWidth: 150, tipHeight: 420 }).top).toBe(-4);
    // 상자가 낮으면 아래 한계가 먼저 걸린다
    expect(tipPosition({ boxWidth: 900, boxHeight: 200, pointX: 100, tipWidth: 150, tipHeight: 100 }).top).toBe(96);
  });
});

// NO.1033 — 조회율은 칸의 rateBase(다음 영업일 전 접수를 뺀 방문접수·조회)로 낸다. 막대·건수는 stats 그대로다.
describe("조회율 바탕(rateBase)·hasRate", () => {
  const weeks = [
    weekOf("2026-12-17", { visit: 2, lookup: 1 }),
    weekOf("2026-12-18", { visit: 4, lookup: 1 }, { rateBase: { visit: 2, lookup: 1, excluded: 2 } }),
    weekOf("2026-12-19", { visit: 1, lookup: 2 }, { current: true, rateBase: { visit: 0, lookup: 0, excluded: 1 } }),
  ];
  const points = layoutWeekChart(weeks, 900).points;

  it("조회율은 rateBase 로 낸다 — 방문접수 4·조회 1 이어도 바탕이 2·1 이면 50%", () => {
    expect(points.map((p) => p.rate)).toEqual([50, 50, 0]);
    expect(points[1].rateText?.text).toBe("50%");
    expect(points[1].rateBase).toEqual({ visit: 2, lookup: 1, excluded: 2 });
  });

  it("방문접수가 있어도 모두 빠진 칸은 hasRate false — 조회율 숫자·선·면이 없고 막대·건수는 그대로다", () => {
    expect(points.map((p) => p.hasVisit)).toEqual([true, true, true]);
    expect(points.map((p) => p.hasRate)).toEqual([true, true, false]);
    expect(points[2].rateText).toBeNull();
    expect(points[2].countTexts.map((t) => t.key)).toEqual(expect.arrayContaining(["visit", "lookup"]));
    expect(weekSegments(points, "rate").map((s) => s.key)).toEqual(["rate-2026-12-17"]);
    expect(rateRuns(points).map((run) => run.map((p) => p.start))).toEqual([["2026-12-17", "2026-12-18"]]);
  });

  it("뺀 접수가 없으면 rateBase 는 stats 와 같아 조회율이 예전과 같다", () => {
    const plain = layoutWeekChart([weekOf("2026-11-30", { visit: 3, lookup: 1 })], 900).points[0];
    expect(plain.rateBase).toEqual({ visit: 3, lookup: 1, excluded: 0 });
    expect(plain.rate).toBe(33);
    expect(plain.hasRate).toBe(plain.hasVisit);
  });
});
