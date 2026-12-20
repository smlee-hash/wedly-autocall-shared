import { describe, expect, it } from "vitest";
import { getHoliday, HOLIDAYS_MAX_YEAR, isBusinessDay, isRedDay, nextBusinessDay } from "./holidays";

describe("getHoliday — ERP 알림톡 달력에서 옮긴 공휴일표(NO.1007)", () => {
  it("고정 공휴일·음력·대체공휴일·선거일", () => {
    expect(getHoliday("2026-01-01")).toBe("신정");
    expect(getHoliday("2026-12-25")).toBe("성탄절");
    expect(getHoliday("2026-09-25")).toBe("추석");
    expect(getHoliday("2026-06-03")).toBe("전국동시지방선거");
    expect(getHoliday("2026-10-05")).toBe("개천절 대체공휴일");
  });
  it("평일·빈 값은 null", () => {
    expect(getHoliday("2026-12-17")).toBeNull();
    expect(getHoliday("")).toBeNull();
  });
  it("2027년 평일(월~금) 공휴일은 한국천문연구원 2027년 달력과 같다", () => {
    const found: string[] = [];
    for (let t = Date.UTC(2027, 0, 1); t <= Date.UTC(2027, 11, 31); t += 86_400_000) {
      const day = new Date(t).getUTCDay();
      const key = new Date(t).toISOString().slice(0, 10);
      if (day !== 0 && day !== 6 && getHoliday(key) !== null) found.push(key);
    }
    expect(found).toEqual([
      "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-01", "2027-05-03", "2027-05-05", "2027-05-13", "2027-07-19",
      "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16", "2027-10-04", "2027-10-11", "2027-12-27",
    ]);
  });
  it("표가 담은 마지막 해를 값으로 알린다", () => {
    expect(HOLIDAYS_MAX_YEAR).toBe(2027);
  });
});

describe("isRedDay — 달력의 빨간 날(토요일은 빼지 않는다)", () => {
  it("일요일이나 공휴일만 참", () => {
    expect(isRedDay("2026-06-10", 0)).toBe(true);
    expect(isRedDay("2026-06-06", 6)).toBe(true);
    expect(isRedDay("2026-12-19", 6)).toBe(false);
    expect(isRedDay("2026-06-10", 3)).toBe(false);
  });
});

describe("isBusinessDay — 토·일·공휴일이 아닌 날", () => {
  it("월~금은 영업일, 토·일은 아니다", () => {
    expect(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"].map(isBusinessDay)).toEqual([true, true, true, true, true]);
    expect(isBusinessDay("2026-12-19")).toBe(false);
    expect(isBusinessDay("2026-12-20")).toBe(false);
  });
  it("평일에 든 공휴일·대체공휴일도 아니다", () => {
    expect(isBusinessDay("2026-10-09")).toBe(false); // 금, 한글날
    expect(isBusinessDay("2026-10-05")).toBe(false); // 월, 개천절 대체
    expect(isBusinessDay("2027-01-01")).toBe(false); // 금, 신정
  });
  it("달력에 없는 글자는 영업일로 세지 않는다", () => {
    expect(isBusinessDay("")).toBe(false);
    expect(isBusinessDay("2026-13-40")).toBe(false);
    expect(isBusinessDay("2026-02-30")).toBe(false);
  });
});

describe("nextBusinessDay — 그날 다음의 첫 영업일(NO.1033)", () => {
  it("월~목은 바로 다음 날", () => {
    expect(nextBusinessDay("2026-12-14")).toBe("2026-12-15"); // 월 → 화
    expect(nextBusinessDay("2026-12-17")).toBe("2026-12-18"); // 목 → 금
  });
  it("금요일은 토·일을 건너 월요일", () => {
    expect(nextBusinessDay("2026-12-18")).toBe("2026-12-21");
  });
  it("토·일도 그 뒤 첫 영업일", () => {
    expect(nextBusinessDay("2026-12-19")).toBe("2026-12-21");
    expect(nextBusinessDay("2026-12-20")).toBe("2026-12-21");
  });
  it("연휴 전날은 연휴 뒤 첫 영업일 — 성탄절(금)·신정(금)", () => {
    expect(nextBusinessDay("2026-12-24")).toBe("2026-12-28");
    expect(nextBusinessDay("2026-12-25")).toBe("2026-12-28");
    expect(nextBusinessDay("2026-12-31")).toBe("2027-01-04");
  });
  it("추석 연휴(9/24~9/26)·개천절 대체공휴일(10/5) 앞날", () => {
    expect(nextBusinessDay("2026-09-23")).toBe("2026-09-28");
    expect(nextBusinessDay("2026-10-02")).toBe("2026-10-06");
  });
  it("달력에 없는 글자는 빈 글자", () => {
    expect(nextBusinessDay("")).toBe("");
    expect(nextBusinessDay("2026-02-30")).toBe("");
    expect(nextBusinessDay("기록 없음")).toBe("");
  });
});
