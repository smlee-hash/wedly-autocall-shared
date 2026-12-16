import { describe, expect, it } from "vitest";
import { VISIT_REP_UNKNOWN, type VisitPerformanceRow } from "./types";
import {
  addDays,
  computeStats,
  formatPct,
  groupByRep,
  inPeriod,
  kstToday,
  matchesTableFilter,
  mondayOf,
  niceTicks,
  periodRangeLabel,
  rateOf,
  repOptions,
  shortDay,
  sortByDayDesc,
  weeklyPoints,
} from "./performance-view";

let seq = 0;
function row(over: Partial<VisitPerformanceRow> = {}): VisitPerformanceRow {
  seq += 1;
  return {
    id: `r${seq}`,
    companyName: `업체${seq}`,
    businessAddress: "",
    visitDay: "2026-12-10",
    rep: "김영업",
    lookupDone: false,
    contract: null,
    visitLinked: true,
    ...over,
  };
}

describe("kstToday", () => {
  it("UTC 15시 이후는 한국 다음 날", () => {
    expect(kstToday(new Date("2026-12-14T15:00:00Z"))).toBe("2026-12-15");
    expect(kstToday(new Date("2026-12-14T14:59:59Z"))).toBe("2026-12-14");
  });
});

describe("addDays·mondayOf", () => {
  it("달·해를 넘긴다", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("월요일 시작 주", () => {
    expect(mondayOf("2026-12-14")).toBe("2026-12-14"); // 월
    expect(mondayOf("2026-12-20")).toBe("2026-12-14"); // 일
    expect(mondayOf("2026-12-13")).toBe("2026-12-07"); // 일
    expect(mondayOf("2027-01-01")).toBe("2026-12-28"); // 금, 해 넘김
  });
});

describe("inPeriod", () => {
  const today = "2026-12-15";
  it("전체는 날짜 없는 줄도 든다", () => {
    expect(inPeriod({ visitDay: "" }, "all", today)).toBe(true);
  });
  it("기간을 고르면 날짜 없는 줄은 빠진다", () => {
    for (const p of ["thisMonth", "lastMonth", "last4w"] as const) expect(inPeriod({ visitDay: "" }, p, today)).toBe(false);
  });
  it("이번 달", () => {
    expect(inPeriod({ visitDay: "2026-12-01" }, "thisMonth", today)).toBe(true);
    expect(inPeriod({ visitDay: "2026-11-30" }, "thisMonth", today)).toBe(false);
    // 시안과 같이 오늘 이후 날짜에도 위쪽 한계를 두지 않는다(같은 달이면 든다)
    expect(inPeriod({ visitDay: "2026-12-31" }, "thisMonth", today)).toBe(true);
    expect(inPeriod({ visitDay: "2027-01-01" }, "thisMonth", today)).toBe(false);
  });
  it("지난달 — 해 넘김 포함", () => {
    expect(inPeriod({ visitDay: "2026-11-30" }, "lastMonth", today)).toBe(true);
    expect(inPeriod({ visitDay: "2026-10-31" }, "lastMonth", today)).toBe(false);
    expect(inPeriod({ visitDay: "2025-12-31" }, "lastMonth", "2026-01-10")).toBe(true);
    expect(inPeriod({ visitDay: "2026-12-01" }, "lastMonth", today)).toBe(false);
  });
  it("최근 4주 = 오늘−27일부터(위쪽 한계 없음)", () => {
    expect(inPeriod({ visitDay: "2026-11-18" }, "last4w", today)).toBe(true);
    expect(inPeriod({ visitDay: "2026-11-17" }, "last4w", today)).toBe(false);
    expect(inPeriod({ visitDay: "2026-12-15" }, "last4w", today)).toBe(true);
    expect(inPeriod({ visitDay: "2026-12-20" }, "last4w", today)).toBe(true);
  });
});

describe("periodRangeLabel", () => {
  it("범위 안내 글자", () => {
    expect(periodRangeLabel("all", "2026-12-15")).toBe("전체 기간");
    expect(periodRangeLabel("thisMonth", "2026-12-15")).toBe("12/1 ~ 12/15");
    expect(periodRangeLabel("lastMonth", "2026-12-15")).toBe("11/1 ~ 11/30");
    expect(periodRangeLabel("lastMonth", "2026-01-05")).toBe("12/1 ~ 12/31");
    expect(periodRangeLabel("last4w", "2026-12-15")).toBe("11/18 ~ 12/15");
  });
});

describe("computeStats·비율", () => {
  it("계약 종류별로 센다", () => {
    const s = computeStats([
      row({ lookupDone: true, contract: "fund" }),
      row({ lookupDone: true, contract: "cert" }),
      row({ lookupDone: true }),
      row(),
    ]);
    expect(s).toEqual({ visit: 4, lookup: 3, contract: 2, fund: 1, cert: 1 });
  });
  it("소수 첫째 자리·0으로 나누면 —", () => {
    expect(formatPct(52, 110)).toBe("47.3%");
    expect(formatPct(0, 5)).toBe("0.0%");
    expect(formatPct(3, 3)).toBe("100.0%");
    expect(formatPct(0, 0)).toBe("—");
    expect(rateOf(0, 0)).toBeNull();
    expect(rateOf(1, 3)).toBe(33.3);
  });
});

describe("sortByDayDesc", () => {
  it("날짜 내림차순, 날짜 없는 줄은 맨 뒤", () => {
    const out = sortByDayDesc([
      row({ visitDay: "", companyName: "가" }),
      row({ visitDay: "2026-12-01", companyName: "나" }),
      row({ visitDay: "2026-12-10", companyName: "다" }),
    ]);
    expect(out.map((r) => r.companyName)).toEqual(["다", "나", "가"]);
  });
  it("같은 날짜는 들어온 순서를 그대로 둔다(이름 순으로 다시 줄 세우지 않는다)", () => {
    const out = sortByDayDesc([
      row({ visitDay: "2026-12-10", companyName: "나" }),
      row({ visitDay: "2026-12-10", companyName: "가" }),
      row({ visitDay: "", companyName: "하" }),
      row({ visitDay: "", companyName: "다" }),
      row({ visitDay: "2026-12-10", companyName: "다" }),
    ]);
    expect(out.map((r) => r.companyName)).toEqual(["나", "가", "다", "하", "다"]);
  });
});

describe("groupByRep·repOptions", () => {
  const rows = [
    row({ rep: "박영업" }),
    row({ rep: "김영업" }),
    row({ rep: "김영업", lookupDone: true }),
    row({ rep: VISIT_REP_UNKNOWN }),
    row({ rep: "박영업" }),
  ];
  it("방문접수 많은 순만 — 같은 수는 처음 나온 순서를 지킨다(이름 순·기록 없음 맨 뒤 규칙 없음)", () => {
    const groups = groupByRep(rows);
    // 박영업 2 · 김영업 2 · 기록 없음 1 — 박영업이 먼저 나왔으므로 같은 2건 중 앞
    expect(groups.map((g) => g.rep)).toEqual(["박영업", "김영업", VISIT_REP_UNKNOWN]);
    expect(groups[1].stats).toMatchObject({ visit: 2, lookup: 1 });
  });
  it("「기록 없음」도 건수로만 줄을 선다", () => {
    const groups = groupByRep([row({ rep: VISIT_REP_UNKNOWN }), row({ rep: VISIT_REP_UNKNOWN }), row({ rep: "김영업" })]);
    expect(groups.map((g) => g.rep)).toEqual([VISIT_REP_UNKNOWN, "김영업"]);
  });
  it("묶음 안 업체는 방문접수일 내림차순", () => {
    const groups = groupByRep([
      row({ rep: "김영업", visitDay: "2026-12-01", companyName: "가" }),
      row({ rep: "김영업", visitDay: "2026-12-09", companyName: "나" }),
    ]);
    expect(groups[0].rows.map((r) => r.companyName)).toEqual(["나", "가"]);
  });
  it("고르기 목록은 건수 순 이름들 + 맨 끝 「기록 없음」(줄이 없어도 둔다)", () => {
    expect(repOptions(rows)).toEqual(["박영업", "김영업", VISIT_REP_UNKNOWN]);
    expect(repOptions([row({ rep: "최영업" })])).toEqual(["최영업", VISIT_REP_UNKNOWN]);
  });
});

describe("weeklyPoints", () => {
  it("줄이 없으면 빈 목록", () => {
    expect(weeklyPoints([], "2026-12-15")).toEqual([]);
    expect(weeklyPoints([row({ visitDay: "" })], "2026-12-15")).toEqual([]);
  });
  it("방문접수가 있는 주만 오름차순으로 낸다(사이의 빈 주를 채우지 않는다)", () => {
    const pts = weeklyPoints(
      [
        row({ visitDay: "2026-11-24", lookupDone: true }),
        row({ visitDay: "2026-11-25" }),
        row({ visitDay: "2026-12-15", contract: "fund" }),
        row({ visitDay: "" }),
      ],
      "2026-12-15",
    );
    expect(pts.map((p) => p.weekStart)).toEqual(["2026-11-23", "2026-12-14"]);
    expect(pts.map((p) => p.current)).toEqual([false, true]);
    expect(pts[0].stats).toMatchObject({ visit: 2, lookup: 1 });
    expect(pts[1]).toMatchObject({ current: true, stats: { visit: 1, contract: 1, fund: 1 } });
    expect(pts.every((p) => p.stats.visit > 0)).toBe(true);
  });
});

describe("matchesTableFilter", () => {
  const a = row({ lookupDone: true, contract: "cert" });
  const b = row();
  it("거르기 칩", () => {
    expect(matchesTableFilter(a, "all")).toBe(true);
    expect(matchesTableFilter(a, "lookup")).toBe(true);
    expect(matchesTableFilter(b, "nolookup")).toBe(true);
    expect(matchesTableFilter(a, "contract")).toBe(true);
    expect(matchesTableFilter(b, "contract")).toBe(false);
    expect(matchesTableFilter(a, "cert")).toBe(true);
    expect(matchesTableFilter(a, "fund")).toBe(false);
  });
});

describe("shortDay·niceTicks", () => {
  it("짧은 날짜", () => {
    expect(shortDay("2026-12-05")).toBe("12/05");
    expect(shortDay("")).toBe("—");
  });
  it("눈금은 0부터 최댓값을 덮고 5개 이하", () => {
    expect(niceTicks(0)).toEqual([0, 1]);
    expect(niceTicks(3)).toEqual([0, 1, 2, 3]);
    expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(23)).toEqual([0, 10, 20, 30]);
    for (const m of [1, 4, 9, 11, 37, 99, 101, 640]) {
      const t = niceTicks(m);
      expect(t[0]).toBe(0);
      expect(t[t.length - 1]).toBeGreaterThanOrEqual(m);
      expect(t.length).toBeLessThanOrEqual(5);
    }
  });
});
