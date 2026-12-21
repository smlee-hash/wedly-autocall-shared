import { describe, expect, it } from "vitest";
import { VISIT_REP_UNKNOWN, type VisitPerformanceRow } from "./types";
import {
  addDays,
  computePeriodStats,
  computeStats,
  dayInPeriod,
  dayRangeStart,
  averageStart,
  flowAverage,
  formatPct,
  groupByRep,
  groupByRepPeriod,
  inContractPeriod,
  inLookupPeriod,
  inPeriod,
  isLookupRateDue,
  isUndatedContract,
  isUndatedLookup,
  kstToday,
  lookupPointDay,
  lookupRateBase,
  matchesTableFilter,
  mondayOf,
  niceTicks,
  periodOptions,
  periodRangeLabel,
  rateOf,
  repOptions,
  shortDay,
  sortByContractDayDesc,
  sortByDayDesc,
  flowPoints,
  PERF_GRAINS,
  weeklyPoints,
  type PerfPeriod,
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

// NO.1001 J1 — 날짜 글자만 보는 기간 판정. inPeriod 는 이 함수를 방문접수일에 부른다.
describe("dayInPeriod", () => {
  const today = "2026-12-15";
  const periods: PerfPeriod[] = ["all", "thisMonth", "lastMonth", "last4w"];
  it("전체는 날짜 꼴이 아닌 글자도 참", () => {
    expect(dayInPeriod("", "all", today)).toBe(true);
    expect(dayInPeriod("2026-12", "all", today)).toBe(true);
  });
  it("기간을 고르면 빈 글자·날짜 꼴이 아닌 글자는 거짓", () => {
    for (const p of ["thisMonth", "lastMonth", "last4w"] as const) {
      for (const d of ["", "2026-12", "12/10", "2026-12-1", "2026-12-10T00:00"]) expect(dayInPeriod(d, p, today)).toBe(false);
    }
  });
  it("이번 달·지난달·최근 4주가 inPeriod 와 같은 날짜에서 같은 답이다", () => {
    const days = ["", "2025-12-31", "2026-10-31", "2026-11-01", "2026-11-17", "2026-11-18", "2026-11-30", "2026-12-01", "2026-12-15", "2026-12-31", "2027-01-01"];
    for (const p of periods) {
      for (const d of days) expect(dayInPeriod(d, p, today)).toBe(inPeriod({ visitDay: d }, p, today));
    }
  });
  it("경계 값 — 이번 달 1일·지난달 말일·오늘−27일", () => {
    expect(dayInPeriod("2026-12-01", "thisMonth", today)).toBe(true);
    expect(dayInPeriod("2026-11-30", "thisMonth", today)).toBe(false);
    expect(dayInPeriod("2026-11-30", "lastMonth", today)).toBe(true);
    expect(dayInPeriod("2025-12-31", "lastMonth", "2026-01-10")).toBe(true);
    expect(dayInPeriod("2026-11-18", "last4w", today)).toBe(true);
    expect(dayInPeriod("2026-11-17", "last4w", today)).toBe(false);
  });
});

// NO.1001 J2 — 계약이 기간 안인지는 계약일로 본다.
describe("inContractPeriod", () => {
  const today = "2026-12-15";
  it("계약이 없으면 「전체」에서도 거짓", () => {
    expect(inContractPeriod({ contract: null, visitDay: "", contractDay: "2026-12-10" }, "all", today)).toBe(false);
    expect(inContractPeriod({ contract: null, visitDay: "" }, "all", today)).toBe(false);
    expect(inContractPeriod({ contract: null, visitDay: "", contractDay: "2026-12-10" }, "thisMonth", today)).toBe(false);
  });
  it("계약이 있고 계약일이 빈 글자면 「전체」는 참, 기간을 고르면 거짓", () => {
    const r = { contract: "fund" as const, visitDay: "", contractDay: "" };
    expect(inContractPeriod(r, "all", today)).toBe(true);
    expect(inContractPeriod(r, "thisMonth", today)).toBe(false);
    expect(inContractPeriod(r, "lastMonth", today)).toBe(false);
    expect(inContractPeriod(r, "last4w", today)).toBe(false);
  });
  it("방문접수일은 지난달·계약일은 이번 달이면 이번 달은 참, 지난달은 거짓", () => {
    const r = row({ visitDay: "2026-11-20", contract: "cert", contractDay: "2026-12-03" });
    expect(inContractPeriod(r, "thisMonth", today)).toBe(true);
    expect(inContractPeriod(r, "lastMonth", today)).toBe(false);
    expect(inContractPeriod(r, "last4w", today)).toBe(true);
    expect(inContractPeriod(r, "all", today)).toBe(true);
    // 방문접수일 기준 판정은 그대로 — 지난달에만 든다
    expect(inPeriod(r, "thisMonth", today)).toBe(false);
    expect(inPeriod(r, "lastMonth", today)).toBe(true);
  });
  it("계약일이 undefined 인 옛 자료는 기간을 고르면 거짓, 「전체」는 참", () => {
    const r = row({ contract: "fund" });
    expect(r.contractDay).toBeUndefined();
    expect(inContractPeriod(r, "all", today)).toBe(true);
    for (const p of ["thisMonth", "lastMonth", "last4w"] as const) expect(inContractPeriod(r, p, today)).toBe(false);
  });
});

// NO.1001 J3 — 계약은 있는데 계약일을 모르는 줄
describe("isUndatedContract", () => {
  it("계약이 있고 계약일이 빈 글자·undefined·날짜 꼴이 아니면 참", () => {
    expect(isUndatedContract({ contract: "fund", contractDay: "" })).toBe(true);
    expect(isUndatedContract({ contract: "cert" })).toBe(true);
    expect(isUndatedContract({ contract: "fund", contractDay: undefined })).toBe(true);
    expect(isUndatedContract({ contract: "fund", contractDay: "2026-12" })).toBe(true);
  });
  it("계약일이 날짜 꼴이면 거짓", () => {
    expect(isUndatedContract({ contract: "fund", contractDay: "2026-12-03" })).toBe(false);
  });
  it("계약이 없으면 계약일이 없어도 거짓", () => {
    expect(isUndatedContract({ contract: null, contractDay: "" })).toBe(false);
    expect(isUndatedContract({ contract: null })).toBe(false);
    expect(isUndatedContract({ contract: null, contractDay: "2026-12-03" })).toBe(false);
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

// NO.1001 J4 — 방문접수·조회는 첫 목록, 계약·자금조달·기업인증은 둘째 목록으로 센다.
describe("computePeriodStats", () => {
  it("visit·lookup 은 첫 목록만, contract·fund·cert 는 둘째 목록만 센다(첫 목록의 계약·둘째 목록의 조회는 세지 않는다)", () => {
    const visitRows = [row({ lookupDone: true }), row({ lookupDone: true, contract: "fund" }), row()];
    const contractRows = [row({ contract: "fund", lookupDone: true }), row({ contract: "cert" }), row({ contract: "cert" }), row()];
    expect(computePeriodStats(visitRows, contractRows)).toEqual({ visit: 3, lookup: 2, contract: 3, fund: 1, cert: 2 });
  });
  it("둘째 목록에서 계약이 없는 줄은 건너뛴다", () => {
    expect(computePeriodStats([], [row(), row({ lookupDone: true })])).toEqual({ visit: 0, lookup: 0, contract: 0, fund: 0, cert: 0 });
  });
  it("두 목록이 비면 모두 0", () => {
    expect(computePeriodStats([], [])).toEqual({ visit: 0, lookup: 0, contract: 0, fund: 0, cert: 0 });
  });
  it("계약 줄이 방문접수 줄보다 많아도(계약일 기준) 그대로 센다", () => {
    expect(computePeriodStats([row()], [row({ contract: "fund" }), row({ contract: "fund" }), row({ contract: "cert" })])).toEqual({
      visit: 1,
      lookup: 0,
      contract: 3,
      fund: 2,
      cert: 1,
    });
  });
  it("contractRows = visitRows 중 계약 있는 줄이면 computeStats 와 같다", () => {
    const rows = [row({ lookupDone: true, contract: "fund" }), row({ contract: "cert" }), row({ lookupDone: true }), row()];
    expect(computePeriodStats(rows, rows.filter((r) => r.contract))).toEqual(computeStats(rows));
    expect(computePeriodStats([], [])).toEqual(computeStats([]));
  });
});

// NO.1001 J7 — 계약 거르기 표 정렬
describe("sortByContractDayDesc", () => {
  it("계약일 내림차순, 날짜 꼴이 아닌 줄(빈 글자·undefined·잘못된 꼴)은 맨 뒤", () => {
    const out = sortByContractDayDesc([
      row({ companyName: "가", contract: "fund", contractDay: "" }),
      row({ companyName: "나", contract: "fund", contractDay: "2026-12-01" }),
      row({ companyName: "다", contract: "cert", contractDay: "2026-12-10" }),
      row({ companyName: "라", contract: "cert" }),
      row({ companyName: "마", contract: "fund", contractDay: "2026-12" }),
    ]);
    expect(out.map((r) => r.companyName)).toEqual(["다", "나", "가", "라", "마"]);
  });
  it("같은 날짜·날짜 없는 줄끼리는 들어온 순서를 그대로 둔다", () => {
    const out = sortByContractDayDesc([
      row({ companyName: "나", contractDay: "2026-12-10" }),
      row({ companyName: "가", contractDay: "2026-12-10" }),
      row({ companyName: "하", contractDay: "" }),
      row({ companyName: "다" }),
      row({ companyName: "라", contractDay: "2026-12-10" }),
    ]);
    expect(out.map((r) => r.companyName)).toEqual(["나", "가", "라", "하", "다"]);
  });
  it("방문접수일이 아니라 계약일로 줄 세우고, 받은 목록은 바꾸지 않는다", () => {
    const input = [
      row({ companyName: "가", visitDay: "2026-12-10", contractDay: "2026-12-01" }),
      row({ companyName: "나", visitDay: "2026-12-01", contractDay: "2026-12-09" }),
    ];
    expect(sortByContractDayDesc(input).map((r) => r.companyName)).toEqual(["나", "가"]);
    expect(input.map((r) => r.companyName)).toEqual(["가", "나"]);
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
  it("달력에 없는 방문접수일(2026-13-01·2026-02-30)은 날짜 없는 줄처럼 맨 뒤다(표에 「—」로 보이는 줄이 날짜 줄 사이에 끼지 않는다)", () => {
    const out = sortByDayDesc([
      row({ visitDay: "2026-13-01", companyName: "나쁜달" }),
      row({ visitDay: "2026-12-10", companyName: "가" }),
      row({ visitDay: "2026-02-30", companyName: "나쁜날" }),
      row({ visitDay: "2026-11-01", companyName: "나" }),
    ]);
    expect(out.map((r) => r.companyName)).toEqual(["가", "나", "나쁜달", "나쁜날"]);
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

// NO.1001 J5 — 기간 모드 영업자별 묶음(방문접수 줄·계약 줄 두 목록)
describe("groupByRepPeriod", () => {
  it("방문접수 없이 계약만 있는 영업자도 묶음으로 나오고 visit 0·contract 1 이다", () => {
    const visitRows = [row({ rep: "김영업", lookupDone: true })];
    const contractOnly = row({ rep: "박영업", visitDay: "2026-11-20", contract: "fund", contractDay: "2026-12-03" });
    const groups = groupByRepPeriod(visitRows, [contractOnly]);
    expect(groups.map((g) => g.rep)).toEqual(["김영업", "박영업"]);
    expect(groups[1].stats).toEqual({ visit: 0, lookup: 0, contract: 1, fund: 1, cert: 0 });
    expect(groups[1].rows).toEqual([contractOnly]);
    expect(groups[0].stats).toEqual({ visit: 1, lookup: 1, contract: 0, fund: 0, cert: 0 });
  });
  it("같은 id 가 두 목록에 다 있어도 rows 에 한 번만 담고, 방문·계약은 각자 한 번씩 센다", () => {
    const both = row({ rep: "김영업", contract: "cert", contractDay: "2026-12-03", lookupDone: true });
    const groups = groupByRepPeriod([both], [both]);
    expect(groups).toHaveLength(1);
    expect(groups[0].rows.map((r) => r.id)).toEqual([both.id]);
    expect(groups[0].stats).toEqual({ visit: 1, lookup: 1, contract: 1, fund: 0, cert: 1 });
  });
  it("묶음 안 업체는 방문접수 줄과 계약 줄의 합집합을 방문접수일 내림차순으로 낸다", () => {
    const a = row({ rep: "김영업", visitDay: "2026-12-05", companyName: "가" });
    const b = row({ rep: "김영업", visitDay: "2026-12-09", companyName: "나", contract: "fund", contractDay: "2026-12-09" });
    const c = row({ rep: "김영업", visitDay: "2026-11-20", companyName: "다", contract: "cert", contractDay: "2026-12-02" });
    const groups = groupByRepPeriod([a, b], [b, c]);
    expect(groups[0].rows.map((r) => r.companyName)).toEqual(["나", "가", "다"]);
    expect(groups[0].stats).toMatchObject({ visit: 2, contract: 2, fund: 1, cert: 1 });
  });
  it("방문접수 많은 순 — 계약이 더 많아도 방문접수 수로 줄을 선다", () => {
    const visitRows = [row({ rep: "박영업" }), row({ rep: "김영업" }), row({ rep: "김영업" })];
    const contractRows = [
      row({ rep: "최영업", contract: "fund", contractDay: "2026-12-01" }),
      row({ rep: "최영업", contract: "fund", contractDay: "2026-12-02" }),
      row({ rep: "최영업", contract: "cert", contractDay: "2026-12-03" }),
    ];
    expect(groupByRepPeriod(visitRows, contractRows).map((g) => g.rep)).toEqual(["김영업", "박영업", "최영업"]);
  });
  it("같은 수는 처음 나온 순서 — 방문접수 줄을 먼저 훑고 그다음 계약 줄", () => {
    const visitRows = [row({ rep: "박영업" }), row({ rep: "김영업" })];
    const contractRows = [
      row({ rep: "이영업", contract: "fund", contractDay: "2026-12-01" }),
      row({ rep: "김영업", contract: "fund", contractDay: "2026-12-02" }),
      row({ rep: "박영업", contract: "cert", contractDay: "2026-12-03" }),
      row({ rep: "정영업", contract: "cert", contractDay: "2026-12-04" }),
    ];
    // 박·김은 방문 1건씩(방문접수 줄에서 박이 먼저), 이·정은 0건(계약 줄에서 이가 먼저)
    expect(groupByRepPeriod(visitRows, contractRows).map((g) => g.rep)).toEqual(["박영업", "김영업", "이영업", "정영업"]);
  });
  it("「전체」 꼴 입력(계약 줄 = 방문접수 줄 중 계약 있는 것)이면 groupByRep 과 같은 결과다", () => {
    const rows = [
      row({ rep: "박영업", visitDay: "2026-12-02", contract: "fund" }),
      row({ rep: "김영업", visitDay: "2026-12-09", lookupDone: true }),
      row({ rep: "김영업", visitDay: "2026-12-05", lookupDone: true, contract: "cert" }),
      row({ rep: VISIT_REP_UNKNOWN, visitDay: "" }),
      row({ rep: "박영업", visitDay: "2026-12-11" }),
      row({ rep: "박영업", visitDay: "2026-12-11" }),
    ];
    expect(groupByRepPeriod(rows, rows.filter((r) => r.contract))).toEqual(groupByRep(rows));
    expect(groupByRepPeriod([], [])).toEqual([]);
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
    expect(pts.map((p) => p.start)).toEqual(["2026-11-23", "2026-12-14"]);
    expect(pts.map((p) => p.current)).toEqual([false, true]);
    expect(pts[0].stats).toMatchObject({ visit: 2, lookup: 1 });
    expect(pts[1]).toMatchObject({ current: true, stats: { visit: 1, contract: 1, fund: 1 } });
    expect(pts.every((p) => p.stats.visit > 0)).toBe(true);
  });

  // NO.1001 J6 — 셋째 인수(contractRows)가 있으면 계약은 계약일의 주에 센다.
  describe("셋째 인수(계약 줄) — 계약은 계약일의 주", () => {
    const today = "2026-12-15"; // 화요일 — 이번 주 월요일은 12-14
    it("방문접수 주와 계약일 주가 다르면 각자의 주에 센다(방문접수 주는 계약 0, 계약일 주는 방문접수 0)", () => {
      const moved = row({ visitDay: "2026-11-24", lookupDone: true, contract: "fund", contractDay: "2026-12-15" });
      const pts = weeklyPoints([moved], today, [moved]);
      expect(pts.map((p) => p.start)).toEqual(["2026-11-23", "2026-12-14"]);
      expect(pts[0].stats).toEqual({ visit: 1, lookup: 1, contract: 0, fund: 0, cert: 0 });
      expect(pts[1].stats).toEqual({ visit: 0, lookup: 0, contract: 1, fund: 1, cert: 0 });
    });
    it("같은 주에 방문접수와 계약이 같이 있으면 한 점으로 합친다", () => {
      const a = row({ visitDay: "2026-12-08", contract: "cert", contractDay: "2026-12-10" });
      const b = row({ visitDay: "2026-12-09", lookupDone: true });
      const pts = weeklyPoints([a, b], today, [a]);
      expect(pts).toHaveLength(1);
      expect(pts[0]).toMatchObject({ start: "2026-12-07", current: false, stats: { visit: 2, lookup: 1, contract: 1, cert: 1 } });
    });
    // NO.1012 — 대표님 「계약일 없는 계약이 방문접수일 칸에 들어가지 않음」. 예전에는 방문접수일의 주에 셌다.
    it("계약일 없는 계약(빈 글자·undefined·날짜 꼴이 아님)은 어느 주에도 세지 않는다 — 방문접수일의 주에 넣지 않는다", () => {
      const visit = row({ visitDay: "2026-12-10", contract: "cert", contractDay: "" });
      const noDay = row({ visitDay: "2026-12-10", contract: "fund" });
      const badDay = row({ visitDay: "2026-12-10", contract: "fund", contractDay: "2026-12" });
      const pts = weeklyPoints([visit], today, [visit, noDay, badDay]);
      expect(pts).toHaveLength(1);
      expect(pts[0]).toMatchObject({ start: "2026-12-07", stats: { visit: 1, lookup: 0, contract: 0, fund: 0, cert: 0 } });
      // 계약 줄만 있으면 점이 생기지 않는다
      expect(weeklyPoints([], today, [visit, noDay, badDay])).toEqual([]);
      expect(weeklyPoints([], today, [row({ visitDay: "", contract: "fund", contractDay: "" })])).toEqual([]);
    });
    it("계약이 없는 줄은 계약일이 있어도 계약으로 세지 않는다", () => {
      const plain = row({ visitDay: "2026-12-10", contract: null, contractDay: "2026-11-02" });
      const pts = weeklyPoints([plain], today, [plain]);
      expect(pts.map((p) => p.start)).toEqual(["2026-12-07"]);
      expect(pts[0].stats.contract).toBe(0);
    });
    it("주는 두 쪽 주의 합집합이고 오래된 주부터 나온다", () => {
      const a = row({ visitDay: "2026-12-14" });
      const b = row({ visitDay: "2026-11-10", contract: "fund", contractDay: "2026-11-30" });
      const c = row({ visitDay: "2026-10-01", contract: "cert", contractDay: "2026-12-08" });
      const pts = weeklyPoints([a], today, [c, b]);
      expect(pts.map((p) => p.start)).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
      expect(pts.map((p) => p.stats.visit)).toEqual([0, 0, 1]);
      expect(pts.map((p) => p.stats.contract)).toEqual([1, 1, 0]);
    });
    it("current 는 오늘이 든 주(월요일 2026-12-14)만 참이다 — 계약만 있는 주도 같다", () => {
      const onlyContract = row({ visitDay: "2026-10-01", contract: "fund", contractDay: "2026-12-14" });
      const earlier = row({ visitDay: "2026-12-01", contract: "fund", contractDay: "2026-12-01" });
      const pts = weeklyPoints([earlier], today, [earlier, onlyContract]);
      expect(pts.map((p) => [p.start, p.current])).toEqual([
        ["2026-11-30", false],
        ["2026-12-14", true],
      ]);
    });
    it("계약 목록을 빈 배열로 넘기면 방문접수 줄에 계약이 있어도 계약은 0 이다(셋째 인수가 우선)", () => {
      const pts = weeklyPoints([row({ visitDay: "2026-12-10", contract: "fund", contractDay: "2026-12-10" })], today, []);
      expect(pts[0].stats.contract).toBe(0);
    });
    it("셋째 인수 없이 부르면 계약도 방문접수일의 주에 센다(계약일을 보지 않는다)", () => {
      const pts = weeklyPoints([row({ visitDay: "2026-12-10", contract: "fund", contractDay: "2026-12-20" }), row({ visitDay: "2026-12-10", contract: "cert" })], today);
      expect(pts.map((p) => p.start)).toEqual(["2026-12-07"]);
      expect(pts[0].stats).toMatchObject({ visit: 2, contract: 2, fund: 1, cert: 1 });
    });
    it("계약 줄 = 방문접수 줄 중 계약 있는 것이고 계약일이 방문접수일과 같은 주면 셋째 인수 없을 때와 같은 점이다", () => {
      const rows = [
        row({ visitDay: "2026-11-24", lookupDone: true, contract: "fund", contractDay: "2026-11-25" }),
        row({ visitDay: "2026-11-25" }),
        row({ visitDay: "2026-12-15", contract: "cert", contractDay: "2026-12-14" }),
      ];
      expect(weeklyPoints(rows, today, rows.filter((r) => r.contract))).toEqual(weeklyPoints(rows, today));
    });
  });
});

// 조회·계약 흐름 차트의 일별·주별·월별 탭 — 같은 줄을 날짜·주(월요일)·달(1일)로 묶는다.
describe("flowPoints — 일별·주별·월별 묶기", () => {
  const today = "2026-12-15";

  it("탭은 일별·주별·월별 순서다", () => {
    expect(PERF_GRAINS.map((g) => [g.key, g.label])).toEqual([
      ["day", "일별"],
      ["week", "주별"],
      ["month", "월별"],
    ]);
  });

  it("일별은 날짜마다 한 점 — 방문접수·조회는 방문접수일, 계약은 계약일에 세고, 오늘이 current 다", () => {
    const a = row({ visitDay: "2026-12-10", lookupDone: true });
    const b = row({ visitDay: "2026-12-10" });
    const c = row({ visitDay: "2026-12-11", contract: "fund", contractDay: "2026-12-15" });
    const pts = flowPoints([a, b, c], today, [c], "day");
    expect(pts.map((p) => [p.start, p.stats.visit, p.stats.lookup, p.stats.contract, p.current])).toEqual([
      ["2026-12-10", 2, 1, 0, false],
      ["2026-12-11", 1, 0, 0, false],
      ["2026-12-15", 0, 0, 1, true],
    ]);
  });

  it("일별은 줄이 없는 날(주말 등)을 0건으로 채우지 않는다", () => {
    const pts = flowPoints([row({ visitDay: "2026-12-04" }), row({ visitDay: "2026-12-07" })], today, undefined, "day");
    expect(pts.map((p) => p.start)).toEqual(["2026-12-04", "2026-12-07"]);
  });

  it("월별은 달마다 한 점(그 달 1일) — 계약은 계약일이 든 달에 세고, 이번 달이 current 다", () => {
    const a = row({ visitDay: "2026-11-03", lookupDone: true });
    const b = row({ visitDay: "2026-11-30", contract: "cert", contractDay: "2026-12-02" });
    const c = row({ visitDay: "2026-12-01", lookupDone: true });
    const pts = flowPoints([a, b, c], today, [b], "month");
    expect(pts.map((p) => [p.start, p.stats.visit, p.stats.lookup, p.stats.contract, p.stats.cert, p.current])).toEqual([
      ["2026-11-01", 2, 1, 0, 0, false],
      ["2026-12-01", 1, 1, 1, 1, true],
    ]);
  });

  it("월별은 해가 바뀌어도 달 순서대로 낸다", () => {
    const pts = flowPoints([row({ visitDay: "2026-01-05" }), row({ visitDay: "2025-12-29" })], "2026-01-10", undefined, "month");
    expect(pts.map((p) => [p.start, p.current])).toEqual([
      ["2025-12-01", false],
      ["2026-01-01", true],
    ]);
  });

  it("주별은 weeklyPoints 와 같은 점이다", () => {
    const rows = [
      row({ visitDay: "2026-11-24", lookupDone: true, contract: "fund", contractDay: "2026-12-01" }),
      row({ visitDay: "2026-12-15" }),
    ];
    const contracts = rows.filter((r) => r.contract);
    expect(flowPoints(rows, today, contracts, "week")).toEqual(weeklyPoints(rows, today, contracts));
  });

  it.each(["day", "month"] as const)("%s — 달력에 없는 날짜는 던지지 않고 점에 넣지 않는다", (grain) => {
    const pts = flowPoints([row({ visitDay: "2026-02-30" }), row({ visitDay: "" }), row({ visitDay: "2026-12-10" })], today, undefined, grain);
    expect(pts).toHaveLength(1);
    expect(pts[0].stats.visit).toBe(1);
  });

  it("세 탭 모두 방문접수 합과 계약 합이 같다(묶는 단위만 다르다)", () => {
    const rows = [
      row({ visitDay: "2026-11-03", lookupDone: true }),
      row({ visitDay: "2026-11-27", contract: "fund", contractDay: "2026-12-03" }),
      row({ visitDay: "2026-12-14", lookupDone: true, contract: "cert", contractDay: "2026-12-15" }),
    ];
    const contracts = rows.filter((r) => r.contract);
    const sums = (["day", "week", "month"] as const).map((g) => {
      const pts = flowPoints(rows, today, contracts, g);
      return [pts.reduce((s, p) => s + p.stats.visit, 0), pts.reduce((s, p) => s + p.stats.lookup, 0), pts.reduce((s, p) => s + p.stats.contract, 0)];
    });
    expect(sums).toEqual([
      [3, 2, 2],
      [3, 2, 2],
      [3, 2, 2],
    ]);
  });
});

// NO.1007 — 대표님 「차트에서 주말과 공휴일 날짜는 전부 제외하고 적용해주고」
describe("flowPoints — 주말·공휴일 기록은 세지 않는다", () => {
  const today = "2026-12-17"; // 목
  const fri = row({ visitDay: "2026-12-11", lookupDone: true });
  const sat = row({ visitDay: "2026-12-12", lookupDone: true, contract: "fund", contractDay: "2026-12-14" });
  const sun = row({ visitDay: "2026-12-13" });
  const mon = row({ visitDay: "2026-12-14", contract: "cert", contractDay: "2026-12-19" }); // 계약일이 토요일
  const hangul = row({ visitDay: "2026-10-09", lookupDone: true }); // 금, 한글날
  const substitute = row({ visitDay: "2026-10-05" }); // 월, 개천절 대체공휴일

  it("일별 — 토·일·공휴일 칸이 아예 없고 영업일만 이어진다", () => {
    const rows = [fri, sat, sun, mon, hangul, substitute, row({ visitDay: "2026-10-08" })];
    expect(flowPoints(rows, today, undefined, "day").map((p) => p.start)).toEqual(["2026-10-08", "2026-12-11", "2026-12-14"]);
  });

  it.each(["week", "month"] as const)("%s — 방문접수·조회는 방문접수일이 영업일인 줄만 센다", (grain) => {
    const pts = flowPoints([fri, sat, sun, mon, hangul, substitute], today, undefined, grain);
    expect(pts.reduce((n, p) => n + p.stats.visit, 0)).toBe(2);
    expect(pts.reduce((n, p) => n + p.stats.lookup, 0)).toBe(1);
  });

  it("계약은 계약일이 영업일인지로 정한다 — 방문접수가 주말이어도 계약일이 영업일이면 세고, 계약일이 주말이면 뺀다", () => {
    const pts = flowPoints([fri, sat, sun, mon], today, [sat, mon], "day");
    expect(pts.map((p) => [p.start, p.stats.visit, p.stats.contract])).toEqual([
      ["2026-12-11", 1, 0],
      ["2026-12-14", 1, 1],
    ]);
  });

  it("묶는 단위를 바꿔도 세 값의 합은 같다", () => {
    const rows = [fri, sat, sun, mon, hangul, row({ visitDay: "2026-10-08", lookupDone: true })];
    const sums = (["day", "week", "month"] as const).map((g) => {
      const pts = flowPoints(rows, today, [sat, mon], g);
      return [pts.reduce((s, p) => s + p.stats.visit, 0), pts.reduce((s, p) => s + p.stats.lookup, 0), pts.reduce((s, p) => s + p.stats.contract, 0)];
    });
    expect(sums).toEqual([
      [3, 2, 1],
      [3, 2, 1],
      [3, 2, 1],
    ]);
  });

  it("쉬는 날 기록만 있으면 점이 없다", () => {
    expect(flowPoints([sat, sun, hangul], today, undefined, "week")).toEqual([]);
  });

  it("오늘이 주말이면 일별에는 「오늘」 점이 없고, 주별 「이번 주」 점은 그대로다", () => {
    const rows = [mon, row({ visitDay: "2026-12-19" })];
    expect(flowPoints(rows, "2026-12-19", undefined, "day").map((p) => [p.start, p.current])).toEqual([["2026-12-14", false]]);
    expect(flowPoints(rows, "2026-12-19", undefined, "week").map((p) => [p.start, p.current, p.stats.visit])).toEqual([["2026-12-14", true, 1]]);
  });
});

describe("시작일(since) — 컨설턴트 앱은 12월 수치부터", () => {
  const today = "2026-12-17"; // 목
  const since = "2026-12-01"; // 화

  it("「전체」도 시작일부터만 참이고, 시작일이 없으면 예전과 같다", () => {
    expect(dayInPeriod("2026-11-30", "all", today, since)).toBe(false);
    expect(dayInPeriod("2026-12-01", "all", today, since)).toBe(true);
    expect(dayInPeriod("", "all", today, since)).toBe(false);
    expect(dayInPeriod("2026-13-01", "all", today, since)).toBe(false);
    expect(dayInPeriod("", "all", today)).toBe(true);
  });
  it("다른 기간도 시작일 앞날은 뺀다 — 최근 4주(11/20~)의 11월 기록", () => {
    expect(dayInPeriod("2026-11-25", "last4w", today)).toBe(true);
    expect(dayInPeriod("2026-11-25", "last4w", today, since)).toBe(false);
    expect(dayInPeriod("2026-12-02", "last4w", today, since)).toBe(true);
    expect(inPeriod({ visitDay: "2026-11-25" }, "last4w", today, since)).toBe(false);
  });
  it("계약은 계약일이 시작일부터면 센다(방문접수가 11월이어도). 계약일을 모르면 방문접수일로 본다", () => {
    const kept = { contract: "fund" as const, visitDay: "2026-11-20", contractDay: "2026-12-03" };
    const before = { contract: "fund" as const, visitDay: "2026-11-20", contractDay: "2026-11-25" };
    expect(inContractPeriod(kept, "all", today, since)).toBe(true);
    expect(inContractPeriod(before, "all", today, since)).toBe(false);
    expect(inContractPeriod(before, "all", today)).toBe(true);
    expect(inContractPeriod({ contract: "cert", visitDay: "2026-12-02", contractDay: "" }, "all", today, since)).toBe(true);
    expect(inContractPeriod({ contract: "cert", visitDay: "2026-11-30" }, "all", today, since)).toBe(false);
    expect(inContractPeriod({ contract: null, visitDay: "2026-12-02", contractDay: "2026-12-02" }, "all", today, since)).toBe(false);
  });
  it("「지난달」 단추는 지난달이 통째로 시작일 앞인 동안만 빠진다", () => {
    expect(periodOptions(today).map((p) => p.key)).toEqual(["all", "thisMonth", "lastMonth", "last4w"]);
    expect(periodOptions(today, since).map((p) => p.key)).toEqual(["all", "thisMonth", "last4w"]);
    expect(periodOptions("2027-01-04", since).map((p) => p.key)).toEqual(["all", "thisMonth", "lastMonth", "last4w"]);
  });
  it("범위 안내도 시작일부터 적는다", () => {
    expect(periodRangeLabel("all", today, since)).toBe("12/1 ~ 12/17");
    expect(periodRangeLabel("last4w", today, since)).toBe("12/1 ~ 12/17");
    expect(periodRangeLabel("last4w", "2027-01-20", since)).toBe("12/24 ~ 1/20");
    expect(periodRangeLabel("lastMonth", "2027-01-04", since)).toBe("12/1 ~ 12/31");
  });
  it("시작일이 주 가운데면 첫 주 이름표만 시작일로 적는다(묶음 첫날은 월요일 그대로)", () => {
    const rows = [row({ visitDay: "2026-12-02" }), row({ visitDay: "2026-12-08" })];
    expect(flowPoints(rows, today, undefined, "week", since).map((p) => [p.start, p.labelDay])).toEqual([
      ["2026-11-30", "2026-12-01"],
      ["2026-12-07", undefined],
    ]);
    expect(flowPoints(rows, today, undefined, "week").map((p) => p.labelDay)).toEqual([undefined, undefined]);
    expect(flowPoints(rows, today, undefined, "month", since).map((p) => p.labelDay)).toEqual([undefined]);
  });
});

describe("dayRangeStart — 일별 최근 7일·14일·30일은 영업일로 센다", () => {
  it("오늘을 첫째 날로 거꾸로 센다(토·일을 건너뛴다)", () => {
    // 12/17(목)부터 7영업일: 17·16·15·14·11·10·9
    expect(dayRangeStart("7", "all", "2026-12-17")).toBe("2026-12-09");
    expect(dayRangeStart("14", "all", "2026-12-17")).toBe("2026-11-30");
    expect(dayRangeStart("30", "all", "2026-12-17")).toBe("2026-11-06");
  });
  it("공휴일도 건너뛴다 — 성탄절(금) 다음 월요일", () => {
    // 28(월)·24(목)·23·22·21·18·17
    expect(dayRangeStart("7", "thisMonth", "2026-12-28")).toBe("2026-12-17");
  });
  it("오늘이 쉬는 날이면 그 앞 영업일부터 센다", () => {
    expect(dayRangeStart("7", "all", "2026-12-20")).toBe("2026-12-10"); // 18·17·16·15·14·11·10
  });
  it("「지난달」을 고르면 지난달 말일부터 거꾸로 센다", () => {
    expect(dayRangeStart("7", "lastMonth", "2026-12-17")).toBe("2026-11-20"); // 30·27·26·25·24·23·20
  });
  it("「전체」는 한계가 없다", () => {
    expect(dayRangeStart("all", "all", "2026-12-17")).toBe("");
  });
});

describe("flowAverage — 한 칸(하루·한 주·한 달) 평균", () => {
  const today = "2026-12-17"; // 목

  it("점이 없으면 null", () => {
    expect(flowAverage([], "day", "all", today)).toBeNull();
  });
  it("일별 — 오늘을 빼고, 기록이 없는 영업일은 0건으로 넣고, 주말은 세지 않는다", () => {
    // 12/11(금) 3건, 12/14(월) 1건, 12/17(오늘) 9건 → 11·14·15·16 = 네 영업일, 방문접수 4건
    const rows = [
      row({ visitDay: "2026-12-11", lookupDone: true }),
      row({ visitDay: "2026-12-11", lookupDone: true }),
      row({ visitDay: "2026-12-11" }),
      row({ visitDay: "2026-12-14", contract: "fund", contractDay: "2026-12-14" }),
      ...Array.from({ length: 9 }, () => row({ visitDay: today })),
    ];
    const points = flowPoints(rows, today, rows.filter((r) => r.contract), "day");
    expect(flowAverage(points, "day", "all", today)).toEqual({ count: 4, withoutCurrent: true, cut: "none", visit: 1, lookup: 0.5, contract: 0.25, rate: 50, rateExcluded: 9 });
  });
  it("주별 — 이번 주를 빼고, 사이에 빈 주도 한 주로 센다", () => {
    const rows = [row({ visitDay: "2026-11-25" }), row({ visitDay: "2026-11-26", lookupDone: true }), row({ visitDay: "2026-12-08" }), row({ visitDay: today })];
    // 11/23 주 2건, 11/30 주 0건, 12/07 주 1건
    expect(flowAverage(flowPoints(rows, today, undefined, "week"), "week", "all", today)).toEqual({
      count: 3,
      withoutCurrent: true,
      cut: "none",
      visit: 1,
      lookup: 1 / 3,
      contract: 0,
      rate: 33.3,
      rateExcluded: 1,
    });
  });
  it("고른 기간이 가운데를 자른 첫 주·끝 주는 빼고 온전한 주만 센다", () => {
    const days = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"];
    const decDays = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-14"];
    const rows = [...days, ...decDays].map((visitDay) => row({ visitDay }));
    // 「최근 4주」는 11/20(금)부터 — 11/16 주는 금요일 하루만 들어 있어 뺀다. 11/23·11/30·12/7 세 주, 12건
    expect(flowAverage(flowPoints(rows, today, undefined, "week"), "week", "last4w", today, "2026-11-20")).toMatchObject({ count: 3, visit: 4, cut: "dropped" });
    // 「지난달」은 11/30(월)까지 — 11/30 주는 하루만 들어 있어 뺀다. 11/2·9·16·23 네 주
    const nov = [row({ visitDay: "2026-11-03" }), row({ visitDay: "2026-11-24" }), row({ visitDay: "2026-11-30" })];
    expect(flowAverage(flowPoints(nov, today, undefined, "week"), "week", "lastMonth", today, "2026-11-01")).toMatchObject({ count: 4, visit: 0.5, cut: "dropped" });
  });
  it("온전한 주·달이 하나도 없으면 일부만 든 칸이라도 쓰고 그렇다고 알린다", () => {
    const since = flowPoints([row({ visitDay: "2026-12-08" }), row({ visitDay: "2026-12-10" }), row({ visitDay: today })], today, undefined, "week", "2026-12-08");
    expect(flowAverage(since, "week", "all", today, "2026-12-08")).toMatchObject({ count: 1, withoutCurrent: true, visit: 2, cut: "only" });
    // 다음 주가 되면 12/14 주가 온전해져 그 주만 센다
    const next = flowPoints([row({ visitDay: "2026-12-08" }), row({ visitDay: "2026-12-10" }), row({ visitDay: today })], "2026-12-22", undefined, "week", "2026-12-08");
    expect(flowAverage(next, "week", "all", "2026-12-22", "2026-12-08")).toMatchObject({ count: 1, visit: 1, cut: "dropped" });
    const nov = flowPoints([row({ visitDay: "2026-11-25" })], today, undefined, "month");
    expect(flowAverage(nov, "month", "last4w", today, "2026-11-20")).toMatchObject({ count: 1, visit: 1, cut: "only" });
  });
  it("잘린 날이 주말·공휴일뿐이면 온전한 칸이고, 일별 칸은 잘리지 않는다", () => {
    // 10/5(월)은 개천절 대체공휴일 — 10/6(화)부터 봐도 그 주 영업일이 모두 들어 있다
    const oct = flowPoints([row({ visitDay: "2026-10-06" })], "2026-10-14", undefined, "week");
    expect(flowAverage(oct, "week", "all", "2026-10-14", "2026-10-06")).toMatchObject({ count: 1, visit: 1, cut: "none" });
    const day = flowPoints([row({ visitDay: "2026-12-10" })], today, undefined, "day");
    expect(flowAverage(day, "day", "all", today, "2026-12-09")).toMatchObject({ count: 6, cut: "none" });
    expect(flowAverage(day, "day", "all", today, "2026-12-11")).toMatchObject({ count: 5, cut: "none" });
  });
  it("월별 — 이번 달을 뺀다. 이번 달뿐이면 그 달 값을 그대로 쓴다(누적 조회율은 차트 마지막 시점 기준)", () => {
    const nov = [row({ visitDay: "2026-11-25" }), row({ visitDay: "2026-11-26" })];
    const dec = [row({ visitDay: "2026-12-08", lookupDone: true })];
    // 건수 평균은 11월만(2건), 누적 조회율은 12월 마지막 시점까지 전체 누적(1 ÷ 3 = 33.3%)
    expect(flowAverage(flowPoints([...nov, ...dec], today, undefined, "month"), "month", "all", today)).toMatchObject({ count: 1, withoutCurrent: true, visit: 2, rate: 33.3 });
    expect(flowAverage(flowPoints(dec, today, undefined, "month"), "month", "all", today)).toMatchObject({ count: 1, withoutCurrent: false, visit: 1, rate: 100 });
  });
  it("「지난달」은 지난달 말일까지만 센다", () => {
    const rows = [row({ visitDay: "2026-11-26" }), row({ visitDay: "2026-11-27" })];
    // 11/26·27·30 = 세 영업일
    expect(flowAverage(flowPoints(rows, today, undefined, "day"), "day", "lastMonth", today)).toMatchObject({ count: 3, withoutCurrent: true });
  });
  it("누적 조회율은 차트 마지막 시점까지의 누적 조회 ÷ 누적 방문접수이고(중복 합산 안 함), 방문접수가 없으면 null", () => {
    const rows = [row({ visitDay: "2026-12-14", lookupDone: true }), ...Array.from({ length: 3 }, () => row({ visitDay: "2026-12-15" }))];
    // 오늘(12/17) 기준 12/14·12/15 모두 다음 영업일 도래 → 1 ÷ 4 = 25%, excluded 0
    expect(flowAverage(flowPoints(rows, today, undefined, "day"), "day", "all", today)).toMatchObject({ rate: 25, rateExcluded: 0 });
    const only = row({ visitDay: "2026-12-12", contract: "fund", contractDay: "2026-12-14" });
    expect(flowAverage(flowPoints([], today, [only], "day"), "day", "all", today)).toMatchObject({ visit: 0, rate: null });
  });
});

describe("averageStart — 평균을 세기 시작하는 날", () => {
  const today = "2026-12-17"; // 목
  const rows = [row({ visitDay: "" }), row({ visitDay: "2026-12-16" }), row({ visitDay: "2026-11-18" })];

  it("범위가 없는 「전체」는 자료의 첫 방문접수일부터 — 방문접수일이 하나도 없으면 빈 글자", () => {
    expect(averageStart(rows, "week", "30", "all", today)).toBe("2026-11-18");
    expect(averageStart(rows, "day", "all", "all", today)).toBe("2026-11-18");
    expect(averageStart([rows[0]], "week", "30", "all", today)).toBe("");
  });
  it("기록을 11/18(수)에 시작했으면 「전체」와 「지난달」이 같은 11월·같은 주를 똑같이 다룬다", () => {
    const visits = ["2026-11-18", "2026-11-19", "2026-11-23", "2026-11-24", "2026-11-30", "2026-12-01"].map((visitDay) => row({ visitDay }));
    const average = (grain: "week" | "month", period: PerfPeriod) => {
      const points = flowPoints(visits.filter((r) => inPeriod(r, period, today)), today, undefined, grain);
      return flowAverage(points, grain, period, today, averageStart(visits, grain, "30", period, today));
    };
    // 월별 — 11월은 18일부터만 기록이 있어 둘 다 「일부만 든 달」로 알린다
    expect(average("month", "all")).toMatchObject({ count: 1, visit: 5, cut: "only" });
    expect(average("month", "lastMonth")).toMatchObject({ count: 1, visit: 5, cut: "only" });
    // 주별 — 사흘치만 든 11/16 주는 둘 다 뺀다. 「전체」는 11/23·11/30·12/7 세 주, 「지난달」은 11/23 한 주
    expect(average("week", "all")).toMatchObject({ count: 3, visit: 4 / 3, cut: "dropped" });
    expect(average("week", "lastMonth")).toMatchObject({ count: 1, visit: 2, cut: "dropped" });
  });
  it("일별 범위·기간 첫날·시작일 중 가장 늦은 날", () => {
    expect(averageStart(rows, "day", "7", "all", today)).toBe("2026-12-09");
    expect(averageStart(rows, "day", "30", "thisMonth", today)).toBe("2026-12-01");
    expect(averageStart(rows, "week", "7", "thisMonth", today)).toBe("2026-12-01"); // 일별 범위는 일별에만
    expect(averageStart(rows, "day", "30", "all", today, "2026-12-08")).toBe("2026-12-08");
  });
  it("기록을 시작하기 전 날은 0건으로 세지 않는다 — 자료의 첫 방문접수일부터", () => {
    expect(averageStart(rows, "day", "30", "all", today)).toBe("2026-11-18");
    expect(averageStart(rows, "day", "all", "lastMonth", today)).toBe("2026-11-18");
  });
  it("기록이 적은 영업자도 범위 앞쪽 0건인 영업일을 나누는 날 수에 넣는다", () => {
    // 12/9~12/16 여섯 영업일 중 어제 하루만 1건
    const points = flowPoints([rows[1]], today, undefined, "day");
    expect(flowAverage(points, "day", "all", today)).toMatchObject({ count: 1, visit: 1 });
    expect(flowAverage(points, "day", "all", today, "2026-12-09")).toMatchObject({ count: 6, withoutCurrent: true, visit: 1 / 6 });
    // 오늘 기록뿐이어도 앞쪽 영업일이 있으면 오늘을 뺀 평균(0건)이다
    expect(flowAverage(flowPoints([row({ visitDay: today })], today, undefined, "day"), "day", "all", today, "2026-12-09")).toMatchObject({ count: 6, withoutCurrent: true, visit: 0, rate: null });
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

describe("꼴만 맞고 달력에 없는 날짜(2026-13-01·0000-00-00·2026-02-30)는 날짜 없음으로 본다", () => {
  const BAD = ["2026-13-01", "0000-00-00", "2026-12-32", "2026-02-30"];
  it.each(BAD)("계약일 %s — 주별 점이 던지지 않고 그 계약은 어느 주에도 세지 않는다(NO.1012)", (bad) => {
    const contractRows = [row({ visitDay: "2026-12-10", contract: "fund", contractDay: bad })];
    expect(weeklyPoints([], "2026-12-15", contractRows)).toEqual([]);
    expect(weeklyPoints([row({ visitDay: "2026-12-10" })], "2026-12-15", contractRows).map((p) => [p.start, p.stats.contract])).toEqual([["2026-12-07", 0]]);
  });
  it.each(BAD)("방문접수일 %s — 주별 점이 던지지 않고 그 줄은 주에 넣지 않는다", (bad) => {
    expect(weeklyPoints([row({ visitDay: bad })], "2026-12-15")).toEqual([]);
    expect(weeklyPoints([row({ visitDay: bad }), row({ visitDay: "2026-12-10" })], "2026-12-15").map((p) => p.start)).toEqual(["2026-12-07"]);
  });
  it.each(BAD)("계약일·방문접수일 둘 다 %s — 주가 없다", (bad) => {
    expect(weeklyPoints([], "2026-12-15", [row({ visitDay: bad, contract: "cert", contractDay: bad })])).toEqual([]);
  });
  it.each(BAD)("%s — 기간 안에 들지 않고 계약일 없는 계약으로 센다", (bad) => {
    expect(dayInPeriod(bad, "thisMonth", "2026-12-15")).toBe(false);
    expect(dayInPeriod(bad, "last4w", "2026-12-15")).toBe(false);
    expect(dayInPeriod(bad, "all", "2026-12-15")).toBe(true);
    expect(inContractPeriod({ contract: "fund", visitDay: "", contractDay: bad }, "thisMonth", "2026-12-15")).toBe(false);
    expect(isUndatedContract({ contract: "fund", contractDay: bad })).toBe(true);
  });
  it.each(BAD)("%s — 표 이름표는 「—」, 계약일 정렬은 맨 뒤", (bad) => {
    expect(shortDay(bad)).toBe("—");
    const a = row({ contract: "fund", contractDay: bad });
    const b = row({ contract: "fund", contractDay: "2026-11-02" });
    expect(sortByContractDayDesc([a, b]).map((r) => r.id)).toEqual([b.id, a.id]);
  });
  it("윤년 2/29 는 진짜 날짜로 센다", () => {
    expect(shortDay("2028-02-29")).toBe("02/29");
    expect(dayInPeriod("2028-02-29", "thisMonth", "2028-02-10")).toBe(true);
    expect(shortDay("2027-02-29")).toBe("—");
  });
});

// NO.1012 — 대표님 「조회는 조회한 날, 계약은 계약한 날 기준으로 그날 칸에 바로 보이게」.
describe("조회일(lookupDay) — 흐름 차트의 조회는 조회한 날 칸에 센다", () => {
  const today = "2026-12-17"; // 목

  it("lookupPointDay — 조회 완료가 아니면 빈 글자, 조회일이 방문접수일 뒤면 조회일, 앞이면 방문접수일, 모르면 방문접수일", () => {
    expect(lookupPointDay({ lookupDone: false, lookupDay: "2026-12-17", visitDay: "2026-12-15" })).toBe("");
    expect(lookupPointDay({ lookupDone: true, lookupDay: "2026-12-17", visitDay: "2026-12-15" })).toBe("2026-12-17");
    expect(lookupPointDay({ lookupDone: true, lookupDay: "2026-12-15", visitDay: "2026-12-15" })).toBe("2026-12-15");
    // 방문 전에 이미 조회한 업체 — 방문접수한 날에 센다(지난 칸이 새 방문접수 때문에 나중에 바뀌지 않게)
    expect(lookupPointDay({ lookupDone: true, lookupDay: "2026-08-01", visitDay: "2026-12-15" })).toBe("2026-12-15");
    expect(lookupPointDay({ lookupDone: true, lookupDay: "", visitDay: "2026-12-15" })).toBe("2026-12-15");
    expect(lookupPointDay({ lookupDone: true, visitDay: "2026-12-15" })).toBe("2026-12-15");
    expect(lookupPointDay({ lookupDone: true, lookupDay: "2026-02-30", visitDay: "2026-12-15" })).toBe("2026-12-15");
    // 방문접수일을 모르면 방문접수 막대처럼 그래프에 넣지 않는다(달력에 없는 날 그대로 — 칸으로 묶이지 않는다)
    expect(lookupPointDay({ lookupDone: true, lookupDay: "2026-12-16", visitDay: "" })).toBe("");
    expect(lookupPointDay({ lookupDone: true, lookupDay: "2026-12-16", visitDay: "2026-02-30" })).toBe("2026-02-30");
  });

  it("방문접수일을 모르는 줄의 이른 조회일이 평균을 세기 시작하는 날보다 앞 칸을 만들지 않는다(리뷰 P3)", () => {
    const a = row({ visitDay: "", lookupDone: true, lookupDay: "2026-12-01" });
    const b = row({ visitDay: "2026-12-15" });
    const pts = flowPoints([a, b], today, [], "day", "", [a, b]);
    expect(pts.map((p) => p.start)).toEqual(["2026-12-15"]);
    expect(flowAverage(pts, "day", "all", today, averageStart([a, b], "day", "all", "all", today))?.count).toBe(2);
  });

  it("isUndatedLookup — 조회 완료인데 조회일이 달력에 있는 날이 아닌 줄만 참", () => {
    expect(isUndatedLookup({ lookupDone: true, lookupDay: "" })).toBe(true);
    expect(isUndatedLookup({ lookupDone: true })).toBe(true);
    expect(isUndatedLookup({ lookupDone: true, lookupDay: "2026-13-01" })).toBe(true);
    expect(isUndatedLookup({ lookupDone: true, lookupDay: "2026-12-16" })).toBe(false);
    expect(isUndatedLookup({ lookupDone: false, lookupDay: "" })).toBe(false);
  });

  it("inLookupPeriod — 조회한 날로 기간을 거른다(방문접수일이 지난달이어도 이번 달에 조회했으면 이번 달)", () => {
    const moved = row({ visitDay: "2026-11-28", lookupDone: true, lookupDay: "2026-12-02" });
    expect(inLookupPeriod(moved, "thisMonth", today)).toBe(true);
    expect(inLookupPeriod(moved, "lastMonth", today)).toBe(false);
    expect(inLookupPeriod(moved, "all", today)).toBe(true);
    expect(inLookupPeriod(row({ visitDay: "2026-12-10", lookupDone: false, lookupDay: "2026-12-10" }), "all", today)).toBe(false);
    // 시작일(since) — 조회한 날이 시작일부터여야 센다
    expect(inLookupPeriod(moved, "all", today, "2026-12-03")).toBe(false);
    expect(inLookupPeriod(moved, "all", today, "2026-12-01")).toBe(true);
  });

  it("방문접수 12/15·조회 12/17 — 12/15 칸 조회 0, 12/17 칸 조회 1(방문접수 없이도 칸이 생긴다)", () => {
    const a = row({ visitDay: "2026-12-15", lookupDone: true, lookupDay: "2026-12-17" });
    const b = row({ visitDay: "2026-12-15" });
    const pts = flowPoints([a, b], today, [], "day", "", [a, b]);
    expect(pts.map((p) => [p.start, p.stats.visit, p.stats.lookup, p.current])).toEqual([
      ["2026-12-15", 2, 0, false],
      ["2026-12-17", 0, 1, true],
    ]);
  });

  it("지난 칸의 조회 수는 나중의 조회로 바뀌지 않는다 — 어제 조회가 끝난 뒤 오늘 다른 업체를 조회해도 어제 칸은 그대로", () => {
    const yesterday = row({ visitDay: "2026-12-15", lookupDone: true, lookupDay: "2026-12-16" });
    const before = flowPoints([yesterday], "2026-12-16", [], "day", "", [yesterday]);
    const lateLookup = row({ visitDay: "2026-12-15", lookupDone: true, lookupDay: "2026-12-17" });
    const after = flowPoints([yesterday, lateLookup], today, [], "day", "", [yesterday, lateLookup]);
    const lookupOn = (pts: ReturnType<typeof flowPoints>, day: string) => pts.find((p) => p.start === day)?.stats.lookup ?? 0;
    expect(lookupOn(before, "2026-12-15")).toBe(0);
    expect(lookupOn(after, "2026-12-15")).toBe(0);
    expect(lookupOn(before, "2026-12-16")).toBe(1);
    expect(lookupOn(after, "2026-12-16")).toBe(1);
    expect(lookupOn(after, "2026-12-17")).toBe(1);
  });

  it("조회일을 모르는 조회는 방문접수일 칸에 세고 그 칸에 lookupUndated 로 건수를 단다", () => {
    const known = row({ visitDay: "2026-12-14", lookupDone: true, lookupDay: "2026-12-16" });
    const unknown = row({ visitDay: "2026-12-14", lookupDone: true, lookupDay: "" });
    const old = row({ visitDay: "2026-12-14", lookupDone: true });
    const pts = flowPoints([known, unknown, old], today, [], "day", "", [known, unknown, old]);
    expect(pts.map((p) => [p.start, p.stats.lookup, p.lookupUndated])).toEqual([
      ["2026-12-14", 2, 2],
      ["2026-12-16", 1, undefined],
    ]);
  });

  it("방문 전에 조회한 업체는 방문접수일 칸에 센다", () => {
    const early = row({ visitDay: "2026-12-16", lookupDone: true, lookupDay: "2026-09-01" });
    const pts = flowPoints([early], today, [], "day", "", [early]);
    expect(pts.map((p) => [p.start, p.stats.visit, p.stats.lookup])).toEqual([["2026-12-16", 1, 1]]);
  });

  it("주말·공휴일에 올라온 조회는 흐름 차트에 세지 않는다(방문접수·계약과 같다)", () => {
    const sat = row({ visitDay: "2026-12-11", lookupDone: true, lookupDay: "2026-12-12" });
    const pts = flowPoints([sat], today, [], "day", "", [sat]);
    expect(pts.map((p) => [p.start, p.stats.visit, p.stats.lookup])).toEqual([["2026-12-11", 1, 0]]);
  });

  it("주별·월별도 조회한 날이 든 주·달에 센다", () => {
    const a = row({ visitDay: "2026-11-27", lookupDone: true, lookupDay: "2026-12-01" });
    const week = flowPoints([a], today, [], "week", "", [a]);
    expect(week.map((p) => [p.start, p.stats.visit, p.stats.lookup])).toEqual([
      ["2026-11-23", 1, 0],
      ["2026-11-30", 0, 1],
    ]);
    const month = flowPoints([a], today, [], "month", "", [a]);
    expect(month.map((p) => [p.start, p.stats.visit, p.stats.lookup])).toEqual([
      ["2026-11-01", 1, 0],
      ["2026-12-01", 0, 1],
    ]);
  });

  it("조회 줄 목록(여섯째 인수)을 안 주면 예전처럼 방문접수 줄의 조회 완료를 방문접수일에 센다", () => {
    const a = row({ visitDay: "2026-12-15", lookupDone: true, lookupDay: "2026-12-17" });
    expect(flowPoints([a], today, [], "day").map((p) => [p.start, p.stats.lookup])).toEqual([["2026-12-15", 1]]);
  });

  it("조회 줄 목록 중 조회 완료가 아닌 줄은 세지 않는다", () => {
    const a = row({ visitDay: "2026-12-15", lookupDone: false, lookupDay: "2026-12-16" });
    expect(flowPoints([a], today, [], "day", "", [a]).map((p) => [p.start, p.stats.lookup])).toEqual([["2026-12-15", 0]]);
  });

  it("흐름 차트 누적 조회율 — 각 날짜 시점까지의 누적 조회 ÷ 누적 방문접수(100%를 넘지 않는다)", () => {
    // 오늘(12/18) 기준 12/15(다음 영업일 12/16)·12/16(다음 영업일 12/17) 모두 종료됨. 12/15 시점은 조회 0/2(0%), 12/16 시점은 조회 3/3(100%)
    const rows = [
      row({ visitDay: "2026-12-15", lookupDone: true, lookupDay: "2026-12-16" }),
      row({ visitDay: "2026-12-15", lookupDone: true, lookupDay: "2026-12-16" }),
      row({ visitDay: "2026-12-16", lookupDone: true, lookupDay: "2026-12-16" }),
    ];
    const pts = flowPoints(rows, "2026-12-18", [], "day", "", rows);
    expect(pts.map((p) => [p.start, p.stats.visit, p.stats.lookup, p.rateBase])).toEqual([
      ["2026-12-15", 2, 0, { visit: 2, lookup: 0, excluded: 0 }],
      ["2026-12-16", 1, 3, { visit: 3, lookup: 3, excluded: 0 }],
    ]);
    expect(flowAverage(pts, "day", "all", "2026-12-18")).toMatchObject({ count: 3, visit: 1, lookup: 1, rate: 100, rateExcluded: 0 });
  });

  it("운영 12/17 모양 — 오늘 방문접수 24건, 오늘 조회 7건(12/15·12/16 방문 업체)", () => {
    const v15 = Array.from({ length: 12 }, (_, i) => row({ visitDay: "2026-12-15", lookupDone: i < 2, lookupDay: i < 2 ? "2026-12-17" : "" }));
    const v16 = Array.from({ length: 19 }, (_, i) => row({ visitDay: "2026-12-16", lookupDone: i < 5, lookupDay: i < 5 ? "2026-12-17" : "" }));
    const v17 = Array.from({ length: 24 }, () => row({ visitDay: today }));
    const rows = [...v15, ...v16, ...v17];
    const pts = flowPoints(rows, today, [], "day", "", rows);
    expect(pts.map((p) => [p.start, p.stats.visit, p.stats.lookup])).toEqual([
      ["2026-12-15", 12, 0],
      ["2026-12-16", 19, 0],
      ["2026-12-17", 24, 7],
    ]);
  });
});

describe("조회율 — 다음 영업일이 끝나기 전(익익일 00시 전) 방문접수는 뺀다(NO.1033)", () => {
  it("월~목 접수는 다음 영업일이 지난 익익일 00시부터 넣는다", () => {
    expect(isLookupRateDue("2026-12-15", "2026-12-15")).toBe(false); // 화요일 당일
    expect(isLookupRateDue("2026-12-15", "2026-12-16")).toBe(false); // 수요일(다음 영업일 진행 중)
    expect(isLookupRateDue("2026-12-15", "2026-12-17")).toBe(true); // 목요일(익익일 00시)
    expect(isLookupRateDue("2026-12-15", "2026-12-30")).toBe(true);
    // 목요일(12/17) 접수 → 금요일(12/18)까지 제외, 토요일(12/19 00시)부터 포함
    expect(isLookupRateDue("2026-12-17", "2026-12-18")).toBe(false);
    expect(isLookupRateDue("2026-12-17", "2026-12-19")).toBe(true);
    // 월요일(12/21) 접수 → 화요일(12/22)까지 제외, 수요일(12/23 00시)부터 포함
    expect(isLookupRateDue("2026-12-21", "2026-12-22")).toBe(false);
    expect(isLookupRateDue("2026-12-21", "2026-12-23")).toBe(true);
  });

  it("금요일 접수는 금·토·일·월 빼고 월요일이 지난 화요일 00시부터 넣는다", () => {
    for (const today of ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"]) expect(isLookupRateDue("2026-12-18", today)).toBe(false);
    expect(isLookupRateDue("2026-12-18", "2026-12-22")).toBe(true);
  });

  it("연휴 전날 접수는 연휴 뒤 첫 영업일이 지난 다음 날 00시부터 — 12/24(목) 접수는 12/29(화)부터, 12/31(목) 접수는 1/5(화)부터", () => {
    expect(isLookupRateDue("2026-12-24", "2026-12-25")).toBe(false);
    expect(isLookupRateDue("2026-12-24", "2026-12-28")).toBe(false);
    expect(isLookupRateDue("2026-12-24", "2026-12-29")).toBe(true);
    expect(isLookupRateDue("2026-12-31", "2027-01-01")).toBe(false);
    expect(isLookupRateDue("2026-12-31", "2027-01-04")).toBe(false);
    expect(isLookupRateDue("2026-12-31", "2027-01-05")).toBe(true);
  });

  it("토·일·공휴일 접수는 그 뒤 첫 영업일이 지난 다음 날 00시부터", () => {
    expect(isLookupRateDue("2026-12-19", "2026-12-21")).toBe(false);
    expect(isLookupRateDue("2026-12-19", "2026-12-22")).toBe(true);
    expect(isLookupRateDue("2026-12-25", "2026-12-28")).toBe(false);
    expect(isLookupRateDue("2026-12-25", "2026-12-29")).toBe(true);
  });

  it("방문접수일이 비었거나 달력에 없는 날이면 판정할 수 없어 지금처럼 넣는다", () => {
    expect(isLookupRateDue("", "2026-12-18")).toBe(true);
    expect(isLookupRateDue("2026-02-30", "2026-12-18")).toBe(true);
  });

  it("오늘을 모르면(빈 글자) 모두 넣는다", () => {
    expect(isLookupRateDue("2026-12-18", "")).toBe(true);
  });

  it("lookupRateBase — 뺀 줄은 조회 완료여도 분자에서도 빠지고, 뺀 건수를 센다", () => {
    const rows = [
      row({ visitDay: "2026-12-17", lookupDone: true }),
      row({ visitDay: "2026-12-17" }),
      row({ visitDay: "2026-12-18", lookupDone: true }), // 금요일 접수 → 월요일(12/21)까지 제외, 화요일(12/22)부터 포함
      row({ visitDay: "2026-12-18" }),
      row({ visitDay: "", lookupDone: true }),
    ];
    expect(lookupRateBase(rows, "2026-12-21")).toEqual({ visit: 3, lookup: 2, excluded: 2 });
    expect(lookupRateBase(rows, "2026-12-22")).toEqual({ visit: 5, lookup: 3, excluded: 0 });
    expect(lookupRateBase([], "2026-12-22")).toEqual({ visit: 0, lookup: 0, excluded: 0 });
  });

  it("지난달처럼 끝난 기간은 뺄 줄이 없어 조회율이 예전과 같다", () => {
    const nov = [
      row({ visitDay: "2026-11-27", lookupDone: true }), // 금요일 접수
      row({ visitDay: "2026-11-30" }),
      row({ visitDay: "2026-11-30", lookupDone: true }),
    ];
    const base = lookupRateBase(nov, "2026-12-20");
    expect(base).toEqual({ visit: 3, lookup: 2, excluded: 0 });
    const s = computeStats(nov);
    expect(rateOf(base.lookup, base.visit)).toBe(rateOf(s.lookup, s.visit));
  });

  it("groupByRepPeriod — 오늘을 주면 영업자마다 조회율 기준(rateBase)을 따로 세고, 건수(stats)는 그대로", () => {
    const visits = [
      row({ rep: "갑", visitDay: "2026-12-17", lookupDone: true }),
      row({ rep: "갑", visitDay: "2026-12-18" }),
      row({ rep: "을", visitDay: "2026-12-18", lookupDone: true }),
    ];
    const groups = groupByRepPeriod(visits, [], "2026-12-19");
    expect(groups.map((g) => [g.rep, g.stats.visit, g.stats.lookup, g.rateBase])).toEqual([
      ["갑", 2, 1, { visit: 1, lookup: 1, excluded: 1 }],
      ["을", 1, 1, { visit: 0, lookup: 0, excluded: 1 }],
    ]);
  });

  it("groupByRep·groupByRepPeriod — 오늘을 안 주면 모두 넣는다(rateBase = 건수)", () => {
    const visits = [row({ rep: "갑", visitDay: "2026-12-18", lookupDone: true }), row({ rep: "갑", visitDay: "" })];
    expect(groupByRepPeriod(visits, [])[0].rateBase).toEqual({ visit: 2, lookup: 1, excluded: 0 });
    expect(groupByRep(visits)[0].rateBase).toEqual({ visit: 2, lookup: 1, excluded: 0 });
  });

  it("flowPoints 일별 — 각 날짜 시점의 누적 조회율: 오늘 칸에 익익일 도래 접수 2건(조회 1건)이 반영되고 당일·전일 접수는 제외된다", () => {
    const today = "2026-12-17"; // 목요일 — 12/15(화) 접수는 수요일(12/16)이 지나 도래, 12/16·12/17 접수는 제외
    const rows = [
      row({ visitDay: "2026-12-15", lookupDone: true, lookupDay: "2026-12-17" }),
      row({ visitDay: "2026-12-15" }),
      row({ visitDay: today, lookupDone: true, lookupDay: today }), // 오늘 접수·오늘 조회 → 조회율에서 뺀다
      row({ visitDay: today }),
      row({ visitDay: today }),
    ];
    const pts = flowPoints(rows, today, [], "day", "", rows);
    expect(pts.map((p) => [p.start, p.stats.visit, p.stats.lookup, p.rateBase])).toEqual([
      ["2026-12-15", 2, 0, { visit: 2, lookup: 0, excluded: 0 }],
      ["2026-12-17", 3, 2, { visit: 2, lookup: 1, excluded: 3 }],
    ]);
    // 오늘 끝점의 누적 조회율은 상단 카드 lookupRateBase(rows, today) 와 정확히 일치한다
    expect(pts[1].rateBase).toEqual(lookupRateBase(rows, today));
  });

  it("주말에 보면 금요일 칸 시점의 누적 조회율에서 금요일 접수가 빠지고 목요일 접수 기준으로 계산된다", () => {
    const today = "2026-12-19"; // 토요일
    const rows = [
      row({ visitDay: "2026-12-17", lookupDone: true, lookupDay: "2026-12-18" }),
      row({ visitDay: "2026-12-17", lookupDone: true, lookupDay: "2026-12-18" }),
      row({ visitDay: "2026-12-18", lookupDone: true, lookupDay: "2026-12-18" }),
      row({ visitDay: "2026-12-18" }),
    ];
    const pts = flowPoints(rows, today, [], "day", "", rows);
    expect(pts.map((p) => [p.start, p.current, p.rateBase])).toEqual([
      ["2026-12-17", false, { visit: 2, lookup: 0, excluded: 0 }],
      ["2026-12-18", false, { visit: 2, lookup: 2, excluded: 2 }],
    ]);
    expect(flowAverage(pts, "day", "all", today)).toMatchObject({ count: 2, visit: 2, lookup: 1.5, rate: 100, rateExcluded: 2 });
  });

  it("미래 조회일이 과거 날짜의 누적 조회율에 미리 반영되지 않는다(시점 고정)", () => {
    const today = "2026-12-22"; // 화요일 — 12/18(금) 접수는 월요일(12/21)이 지나 도래, 12/21(월) 접수는 화요일(12/22) 진행 중이라 제외
    const rows = [
      row({ visitDay: "2026-12-16", lookupDone: true, lookupDay: "2026-12-21" }), // 12/16 접수, 12/21 조회
      row({ visitDay: "2026-12-17" }),
      row({ visitDay: "2026-12-18", lookupDone: true, lookupDay: "2026-12-21" }), // 12/18(금) 접수, 12/21(월) 조회
      row({ visitDay: "2026-12-21" }), // 전날(월) 접수 — 화요일(12/22)까지는 제외, 수요일(12/23) 00시부터 포함
    ];
    const pts = flowPoints(rows, today, [], "day", "", rows);
    expect(pts.map((p) => [p.start, p.rateBase])).toEqual([
      ["2026-12-16", { visit: 1, lookup: 0, excluded: 0 }],
      ["2026-12-17", { visit: 2, lookup: 0, excluded: 0 }],
      ["2026-12-18", { visit: 3, lookup: 0, excluded: 0 }], // 12/21 조회는 아직 일어나지 않은 시점
      ["2026-12-21", { visit: 3, lookup: 2, excluded: 1 }], // 12/21 조회 2건 반영, 12/21 신규 접수 1건 제외
    ]);
    expect(pts[3].rateBase).toEqual(lookupRateBase(rows, today));
  });

  it("주별 이번 주 칸도 누적 조회율에서 다음 영업일 종료 전 접수를 뺀다", () => {
    const today = "2026-12-19";
    const rows = [
      row({ visitDay: "2026-12-17", lookupDone: true, lookupDay: "2026-12-18" }),
      row({ visitDay: "2026-12-17" }),
      row({ visitDay: "2026-12-18", lookupDone: true, lookupDay: "2026-12-18" }),
    ];
    const [week] = flowPoints(rows, today, [], "week", "", rows);
    expect(week).toMatchObject({ start: "2026-12-14", current: true, stats: { visit: 3, lookup: 2 }, rateBase: { visit: 2, lookup: 1, excluded: 1 } });
  });

  it("조회일 칸을 쓰지 않는 예전 부르기(lookupRows 없음)도 시점별 누적 조회율로 계산한다", () => {
    const today = "2026-12-18"; // 금요일 — 12/16(수) 접수는 도래, 12/17·12/18 접수는 제외
    const rows = [row({ visitDay: "2026-12-18", lookupDone: true }), row({ visitDay: "2026-12-16", lookupDone: true }), row({ visitDay: "2026-12-16" })];
    const [week] = weeklyPoints(rows, today);
    expect(week.rateBase).toEqual({ visit: 2, lookup: 1, excluded: 1 });
  });

  it("화요일에 지난주 금요일 접수가 도래하고 월·화 신규 접수가 없으면 rateExcluded 는 0 이고 전체 누적 조회율과 같다", () => {
    const today = "2026-12-22"; // 화요일 — 지난주 금요일 접수(다음 영업일 월요일 12/21 종료)가 이제 들어간다
    const rows = [
      row({ visitDay: "2026-12-17", lookupDone: true, lookupDay: "2026-12-18" }),
      row({ visitDay: "2026-12-18", lookupDone: true, lookupDay: "2026-12-21" }),
      row({ visitDay: "2026-12-18" }),
    ];
    const pts = flowPoints(rows, today, [], "day", "", rows);
    // 12/21 점은 조회만 있어 방문접수 0건이지만 누적 조회율은 2 ÷ 3 = 66.7% 로 이어진다
    expect(pts[pts.length - 1]).toMatchObject({ start: "2026-12-21", stats: { visit: 0, lookup: 1 }, rateBase: { visit: 3, lookup: 2, excluded: 0 } });
    const avg = flowAverage(pts, "day", "all", today);
    expect(avg).toMatchObject({ rate: rateOf(2, 3), rateExcluded: 0 });
  });
});
