// 섭외 지역·시간 조건에서 제외 시간을 뺀 「실제 가능한 시간」 계산 단위 시험.
import { describe, expect, it } from "vitest";
import { buildAvailableTimeRows } from "./available-times";
import type { SlackTimeConstraint } from "./types";

describe("buildAvailableTimeRows — 허용 시간에서 제외를 뺀 가능한 시간만 산출", () => {
  it("경기 이천시 실사례: 10:00~17:00 에서 6개 제외 구간을 빼면 12:00~13:00, 16:00~17:00 만 남는다", () => {
    const constraint: SlackTimeConstraint = {
      dates: ["12/18"],
      dateLabel: "12/18 (금)",
      minMinute: 600,
      maxMinute: 1020,
      allowLabel: "10:00 ~ 17:00",
      exclusions: [
        { dates: ["12/18"], startMinute: 600, endMinute: 659, label: "12/18 10:00~10:59 제외" },
        { dates: ["12/18"], startMinute: 540, endMinute: 599, label: "12/18 09:00~09:59 제외" },
        { dates: ["12/18"], startMinute: 840, endMinute: 899, label: "12/18 14:00~14:59 제외" },
        { dates: ["12/18"], startMinute: 900, endMinute: 959, label: "12/18 15:00~15:59 제외" },
        { dates: ["12/18"], startMinute: 660, endMinute: 719, label: "12/18 11:00~11:59 제외" },
        { dates: ["12/18"], startMinute: 780, endMinute: 839, label: "12/18 13:00~13:59 제외" },
      ],
      structured: true,
    };
    expect(buildAvailableTimeRows(constraint)).toEqual([
      { dateLabel: "12/18 (금)", slots: ["12:00 ~ 13:00", "16:00 ~ 17:00"] },
    ]);
  });

  it("경기 용인시 실사례: 12/21 11:00~17:00 에서 12/21 09:00~14:00 만 빼고 다른 날짜(12/22) 제외는 무시한다", () => {
    const constraint: SlackTimeConstraint = {
      dates: ["12/21"],
      dateLabel: "12/21 (월)",
      minMinute: 660,
      maxMinute: 1020,
      allowLabel: "11:00 ~ 17:00",
      exclusions: [
        { dates: ["12/21"], startMinute: 540, endMinute: 840, label: "12/21 09:00~14:00 제외" },
        { dates: ["12/22"], startMinute: 540, endMinute: 600, label: "12/22 09:00~10:00 제외" },
        { dates: ["12/22"], startMinute: 780, endMinute: 839, label: "12/22 13:00~13:59 제외" },
      ],
      structured: true,
    };
    expect(buildAvailableTimeRows(constraint)).toEqual([
      { dateLabel: "12/21 (월)", slots: ["14:00 ~ 17:00"] },
    ]);
  });

  it("경남 김해시 실사례(12/22 전 시간 가능 + 12/21 종일 제외): 요청 날짜와 무관한 제외를 걸러 「전 시간 가능」만 남긴다", () => {
    const constraint: SlackTimeConstraint = {
      dates: ["12/22"],
      dateLabel: "12/22 (화)",
      minMinute: null,
      maxMinute: null,
      allowLabel: "전 시간 가능",
      exclusions: [{ dates: ["12/21"], startMinute: 0, endMinute: 1439, label: "12/21 종일 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(constraint)).toEqual([
      { dateLabel: "12/22 (화)", slots: ["전 시간 가능"] },
    ]);
  });

  it("경남 김해시 전 시간 가능 + 당일 복수 제외(09:00~11:00, 13:00~15:00): 09:00 이전 · 11:00~13:00 · 15:00 이후", () => {
    const constraint: SlackTimeConstraint = {
      dates: ["12/18"],
      dateLabel: "12/18 (금)",
      minMinute: null,
      maxMinute: null,
      allowLabel: "전 시간 가능",
      exclusions: [
        { dates: ["12/18"], startMinute: 600, endMinute: 660, label: "12/18 10:00~11:00 제외" },
        { dates: ["12/18"], startMinute: 540, endMinute: 660, label: "12/18 09:00~11:00 제외" },
        { dates: ["12/18"], startMinute: 780, endMinute: 900, label: "12/18 13:00~15:00 제외" },
      ],
      structured: true,
    };
    expect(buildAvailableTimeRows(constraint)).toEqual([
      { dateLabel: "12/18 (금)", slots: ["09:00 이전", "11:00 ~ 13:00", "15:00 이후"] },
    ]);
  });

  it("경기 포천시 실사례: 13:00~17:00 가 09:00~17:00 제외로 전부 덮이면 slots 는 빈 배열이다", () => {
    const constraint: SlackTimeConstraint = {
      dates: ["12/18"],
      dateLabel: "12/18 (금)",
      minMinute: 780,
      maxMinute: 1020,
      allowLabel: "13:00 ~ 17:00",
      exclusions: [{ dates: ["12/18"], startMinute: 540, endMinute: 1020, label: "12/18 09:00~17:00 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(constraint)).toEqual([{ dateLabel: "12/18 (금)", slots: [] }]);
  });

  it("여러 날짜에 제외가 다르게 걸리면 가능한 날짜별로 나눠 보여 준다", () => {
    const constraint: SlackTimeConstraint = {
      dates: ["12/21", "12/22"],
      dateLabel: "12/21 (월), 12/22 (화)",
      minMinute: 600,
      maxMinute: 1020,
      allowLabel: "10:00 ~ 17:00",
      exclusions: [{ dates: ["12/21"], startMinute: 600, endMinute: 840, label: "12/21 10:00~14:00 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(constraint)).toEqual([
      { dateLabel: "12/21 (월)", slots: ["14:00 ~ 17:00"] },
      { dateLabel: "12/22 (화)", slots: ["10:00 ~ 17:00"] },
    ]);
  });

  it("외부 전달에서 gap 제외가 빠진 다중 구간 allowLabel 도 정확히 복원해 제외를 뺀다", () => {
    const constraint: SlackTimeConstraint = {
      dates: ["12/22"],
      dateLabel: "12/22 (화)",
      minMinute: 660,
      maxMinute: 1020,
      allowLabel: "11:00 ~ 11:59, 15:00 ~ 17:00",
      exclusions: [{ dates: ["12/22"], startMinute: 900, endMinute: 960, label: "12/22 15:00~16:00 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(constraint)).toEqual([
      { dateLabel: "12/22 (화)", slots: ["11:00 ~ 12:00", "16:00 ~ 17:00"] },
    ]);
  });
});
