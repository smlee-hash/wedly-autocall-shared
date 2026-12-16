// NO.965 「성과」 탭 — 주별 차트 좌표 계산 시험(React·DOM 없음).
import { describe, expect, it } from "vitest";
import { CURRENT_NAME, layoutWeekChart, slotIndexAt, tipPosition, weekSegments, WEEK_CHART } from "./performance-chart-geometry";
import { weekOf } from "./perf-test-utils";

describe("layoutWeekChart", () => {
  it("주가 없으면 점 없이 빈 눈금만 돌려준다(폭 0 이면 최소 폭 300, 좁은 배치)", () => {
    const l = layoutWeekChart([], 0);
    expect(l.points).toEqual([]);
    expect(l.width).toBe(300);
    expect(l.narrow).toBe(true);
    expect(l.slot).toBe(0);
    expect(l.showValues).toBe(false);
    expect(l.axisLabels).toEqual([]);
    expect(l.countGrid.map((g) => g.label)).toEqual(["0", ""]);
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
    expect(l.points.map((p) => p.x)).toEqual([46 + 139, 46 + 278 + 139, 46 + 556 + 139]);
    // 위 칸 top 36·높이 104 → 0% 는 140, 50% 는 88, 100% 는 36
    expect(l.rateGrid.map((g) => g.y)).toEqual([140, 88, 36]);
    expect(l.points[0].rate).toBe(50);
    expect(l.points[0].yRate).toBe(88);
    expect(l.points[1].yRate).toBe(36);
    expect(l.points[2].yRate).toBe(140);
    expect(l.showValues).toBe(true);
  });

  it("조회가 0건인 주는 조회율 0%(맨 아래 140)·조회 수·계약 수 점은 맨 아래 314 에 둔다", () => {
    const weeks = [weekOf("2026-11-30", { visit: 2, lookup: 2, contract: 1 }), weekOf("2026-12-07", { visit: 3 }), weekOf("2026-12-14", { visit: 1, lookup: 1 })];
    const l = layoutWeekChart(weeks, 900);
    const none = l.points[1];
    expect(none.rate).toBe(0);
    expect(none.yRate).toBe(140);
    // 아래 칸 top 198·높이 116 → 0건은 맨 아래 314
    expect(none.yLookup).toBe(314);
    expect(none.yContract).toBe(314);
  });

  it("방문접수가 0건인 주가 넘어와도(주별 점은 늘 방문접수가 있는 주만 오지만) 시안처럼 조회율 0%로 둔다", () => {
    const l = layoutWeekChart([weekOf("2026-12-07")], 900);
    expect(l.points[0].rate).toBe(0);
    expect(l.points[0].yRate).toBe(140);
  });

  it("아래 칸 세로 눈금은 가장 큰 건수를 덮는 [1·2·5]×10ⁿ 간격이고 가장 큰 건수가 맨 위에 닿는다", () => {
    const weeks = [weekOf("2026-11-30", { visit: 20, lookup: 0 }), weekOf("2026-12-07", { visit: 20, lookup: 10, contract: 3 })];
    const l = layoutWeekChart(weeks, 900);
    expect(l.countGrid.map((g) => g.label)).toEqual(["0", "5", "10"]);
    expect(l.points[1].yLookup).toBe(198);
    expect(l.points[0].yLookup).toBe(314);
    expect(l.points[1].yContract).toBe(314 - (3 / 10) * 116);
  });

  it("칸이 넓으면(96px 이상) 「12/07 주」「12/14 (이번 주)」, 좁으면 짧은 이름", () => {
    const weeks = [weekOf("2026-11-30", { visit: 1 }), weekOf("2026-12-07", { visit: 1 }), weekOf("2026-12-14", { visit: 1 }, { current: true })];
    // 900px: 칸 폭 278 → 넓은 이름. 300px: 칸 폭 78 → 짧은 이름
    expect(layoutWeekChart(weeks, 900).axisLabels.map((a) => a.text)).toEqual(["11/30 주", "12/07 주", "12/14 (이번 주)"]);
    expect(layoutWeekChart(weeks, 300).axisLabels.map((a) => a.text)).toEqual(["11/30", "12/07", "이번 주"]);
  });

  it("칸이 44px 보다 좁으면 이름표를 건너뛰어 쓰되 마지막 칸은 늘 적는다", () => {
    const weeks = Array.from({ length: 30 }, (_, i) => weekOf(`2026-0${(i % 9) + 1}-01`, { visit: 1 }));
    const l = layoutWeekChart(weeks, 900);
    // 칸 폭 27.8 → 2칸마다 하나. 26 까지는 짝수 칸, 그다음은 마지막(29)
    expect(l.axisLabels.map((a) => a.index)).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 29]);
    expect(l.showValues).toBe(false);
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
    expect(l.axisLabels.map((a) => a.text)).toEqual(["25년 12월", "26년 1월 (이번 달)"]);
  });

  it("연도가 붙은 긴 월 이름(「26년 11월」)은 칸이 60px 보다 좁으면 건너뛰어 서로 겹치지 않는다", () => {
    const starts = ["2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01", "2027-01-01"];
    const months = starts.map((d, i) => weekOf(d, { visit: 1 }, { current: i === starts.length - 1 }));
    const l = layoutWeekChart(months, 360, "month");
    expect(l.slot).toBe(49);
    expect(l.axisLabels.map((a) => a.text)).toEqual(["26년 8월", "26년 10월", "이번 달"]);
    // 한 해 안이면 「11월」처럼 짧으니 같은 폭에서도 모두 적는다
    const oneYear = ["2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"].map((d, i) => weekOf(d, { visit: 1 }, { current: i === 5 }));
    expect(layoutWeekChart(oneYear, 360, "month").axisLabels.map((a) => a.text)).toEqual(["7월", "8월", "9월", "10월", "11월", "이번 달"]);
  });

  it("일별 이름표: 넓으면 「12/15 (오늘)」, 좁으면 「오늘」", () => {
    // 900px: 칸 폭 278 → 넓은 이름. 300px: 칸 폭 78 → 짧은 이름
    expect(layoutWeekChart(days, 900, "day").axisLabels.map((a) => a.text)).toEqual(["12/13", "12/14", "12/15 (오늘)"]);
    expect(layoutWeekChart(days, 300, "day").axisLabels.map((a) => a.text)).toEqual(["12/13", "12/14", "오늘"]);
  });

  it("월별 이름표: 넓으면 「12월 (이번 달)」, 좁으면 「이번 달」, 지난 달은 넓든 좁든 「11월」", () => {
    expect(layoutWeekChart(months, 900, "month").axisLabels.map((a) => a.text)).toEqual(["10월", "11월", "12월 (이번 달)"]);
    expect(layoutWeekChart(months, 300, "month").axisLabels.map((a) => a.text)).toEqual(["10월", "11월", "이번 달"]);
  });

  it("주별 이름표는 그대로다(넓으면 「12/14 (이번 주)」, 좁으면 「이번 주」)", () => {
    const weeks = [weekOf("2026-11-30", { visit: 1 }), weekOf("2026-12-07", { visit: 1 }), weekOf("2026-12-14", { visit: 1 }, { current: true })];
    expect(layoutWeekChart(weeks, 900, "week").axisLabels.map((a) => a.text)).toEqual(["11/30 주", "12/07 주", "12/14 (이번 주)"]);
    expect(layoutWeekChart(weeks, 300, "week").axisLabels.map((a) => a.text)).toEqual(["11/30", "12/07", "이번 주"]);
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
  const layout = layoutWeekChart([weekOf("2026-11-30"), weekOf("2026-12-07"), weekOf("2026-12-14")], 366); // 칸 폭 100: 46~146, 146~246, 246~346

  it("칸 안의 자리는 그 칸, 경계는 오른쪽 칸이다", () => {
    expect(layout.slot).toBe(100);
    expect([46, 145.9, 146, 245.9, 246, 345].map((x) => slotIndexAt(layout, x))).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it("왼쪽 눈금 글자나 오른쪽 여백으로 나가면 가장 가까운 끝 칸이다", () => {
    expect([-20, 0, 346, 900].map((x) => slotIndexAt(layout, x))).toEqual([0, 0, 2, 2]);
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

// NO.1001 J8 — 계약일 기준이라 방문접수가 없는(visit 0) 주가 끼어 올 수 있다. 조회율 선은 그 점을 건너뛰고 앞뒤를 잇는다.
describe("hasVisit·조회율 선 건너뛰기", () => {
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

  it("조회율 선은 visit 0 인 가운데 점을 건너뛰어 앞뒤 점을 한 선으로 잇는다", () => {
    const segs = weekSegments(points, "rate");
    expect(segs.map((s) => s.key)).toEqual(["rate-2026-11-23", "rate-2026-12-07"]);
    expect(segs[0]).toMatchObject({ x1: points[0].x, y1: points[0].yRate, x2: points[2].x, y2: points[2].yRate });
    expect(segs[1]).toMatchObject({ x1: points[2].x, y1: points[2].yRate, x2: points[3].x, y2: points[3].yRate });
  });

  it("dashed 는 이어지는 뒤 점의 current 다 — 건너뛴 점이 아니라 고른 점끼리 본다", () => {
    expect(weekSegments(points, "rate").map((s) => s.dashed)).toEqual([false, true]);
    // 뒤 점이 이번 주이고 그 앞 점이 visit 0 이어도 앞뒤(고른 점)를 잇는 한 구간만 점선
    const tail = layoutWeekChart(
      [weekOf("2026-11-23", { visit: 2, lookup: 1 }), weekOf("2026-11-30", { contract: 1 }), weekOf("2026-12-14", { visit: 1, lookup: 1 }, { current: true })],
      900,
    ).points;
    const segs = weekSegments(tail, "rate");
    expect(segs).toHaveLength(1);
    expect(segs[0]).toMatchObject({ x1: tail[0].x, x2: tail[2].x, dashed: true });
  });

  it("조회 수·계약 수 선은 지금처럼 모든 이웃을 잇는다(visit 0 인 점도 건너뛰지 않는다)", () => {
    for (const series of ["lookup", "contract"] as const) {
      const segs = weekSegments(points, series);
      expect(segs).toHaveLength(3);
      expect(segs.map((s) => s.key)).toEqual([`${series}-2026-11-23`, `${series}-2026-11-30`, `${series}-2026-12-07`]);
      expect(segs.map((s) => s.dashed)).toEqual([false, false, true]);
    }
  });

  it("방문접수가 있는 점이 하나 이하면 조회율 구간이 없다", () => {
    expect(weekSegments(points.filter((p) => p.hasVisit).slice(0, 1), "rate")).toEqual([]);
    expect(weekSegments(points.filter((p) => !p.hasVisit), "rate")).toEqual([]);
    expect(weekSegments([points[0], points[1]], "rate")).toEqual([]);
  });

  it("visit 0 인 주도 아래 칸 점(조회 수·계약 수)은 제자리에 있다", () => {
    expect(points[1].yContract).toBeLessThan(points[1].yLookup);
    expect(points[1].yLookup).toBe(314);
  });
});

describe("설명 풍선 자리(tipPosition — 실제로 잰 풍선 크기)", () => {
  const box = { boxWidth: 900, boxHeight: 358 };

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
    expect(tipPosition({ boxWidth: 300, boxHeight: 358, pointX: 120, tipWidth: 200, tipHeight: 100 }).left).toBe(4);
  });

  it("세로는 풍선 가운데를 두 칸의 가운데(36 ~ 314 의 가운데 175)에 맞춘다", () => {
    expect(tipPosition({ ...box, pointX: 100, tipWidth: 150, tipHeight: 100 }).top).toBe(125);
    expect(tipPosition({ ...box, pointX: 100, tipWidth: 150, tipHeight: 50 }).top).toBe(150);
  });

  it("세로는 상자 위·아래 4px 안쪽으로 가둔다", () => {
    // 풍선이 아주 커서 가운데를 맞추면 위로 나가는 경우: 위 한계 4 와 아래 한계 358 − 높이 − 4 중 작은 쪽
    expect(tipPosition({ ...box, pointX: 100, tipWidth: 150, tipHeight: 350 }).top).toBe(4);
    expect(tipPosition({ ...box, pointX: 100, tipWidth: 150, tipHeight: 360 }).top).toBe(-6);
    // 상자가 낮으면 아래 한계가 먼저 걸린다
    expect(tipPosition({ boxWidth: 900, boxHeight: 200, pointX: 100, tipWidth: 150, tipHeight: 100 }).top).toBe(96);
  });
});
