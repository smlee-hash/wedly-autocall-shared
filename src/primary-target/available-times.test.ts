// 섭외 지역·시간 조건에서 제외 시간을 뺀 「실제 가능한 시간」 계산 단위 시험(독립 리뷰 P1·P2 경계값 회귀 포함).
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

  it("경남 김해시 실사례(12/22 전 시간 가능 + 12/21 종일 제외): 고정 방문 범위 「09:00 ~ 17:00」으로 표시한다", () => {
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
      { dateLabel: "12/22 (화)", slots: ["09:00 ~ 17:00"] },
    ]);
  });

  it("경남 김해시 전 시간 가능 + 당일 복수 제외(09:00~11:00, 13:00~15:00): 고정 범위(09:00~17:00) 안에서 11:00~13:00 · 15:00~17:00", () => {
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
      { dateLabel: "12/18 (금)", slots: ["11:00 ~ 13:00", "15:00 ~ 17:00"] },
    ]);

    const boundaryBeforeStart: SlackTimeConstraint = {
      ...constraint,
      exclusions: [{ dates: ["12/18"], startMinute: 480, endMinute: 540, label: "12/18 08:00~09:00 제외" }],
    };
    expect(buildAvailableTimeRows(boundaryBeforeStart)).toEqual([
      { dateLabel: "12/18 (금)", slots: ["09:00 ~ 17:00"] },
    ]);

    const fullWorkdayExcluded: SlackTimeConstraint = {
      ...constraint,
      exclusions: [{ dates: ["12/18"], startMinute: 540, endMinute: 1020, label: "12/18 09:00~17:00 제외" }],
    };
    expect(buildAvailableTimeRows(fullWorkdayExcluded)).toEqual([{ dateLabel: "12/18 (금)", slots: [] }]);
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

  it("P1-1: ERP buildGapExclusions(prevEnd+1..currStart-1) 복원 시 1분 오차·유령 슬롯이 생기지 않는다", () => {
    const twoRanges: SlackTimeConstraint = {
      dates: ["12/15"],
      dateLabel: "12/15 (화)",
      minMinute: 600,
      maxMinute: 1020,
      allowLabel: "10:00 ~ 12:00, 15:00 ~ 17:00",
      exclusions: [{ startMinute: 721, endMinute: 899, label: "12:01~14:59 제외", gap: true }],
      structured: true,
    };
    expect(buildAvailableTimeRows(twoRanges)).toEqual([
      { dateLabel: "12/15 (화)", slots: ["10:00 ~ 12:00", "15:00 ~ 17:00"] },
    ]);

    const morningExcluded: SlackTimeConstraint = {
      ...twoRanges,
      exclusions: [
        ...twoRanges.exclusions,
        { dates: ["12/15"], startMinute: 600, endMinute: 719, label: "10:00~11:59 제외" },
      ],
    };
    expect(buildAvailableTimeRows(morningExcluded)).toEqual([
      { dateLabel: "12/15 (화)", slots: ["15:00 ~ 17:00"] },
    ]);

    const openEdges: SlackTimeConstraint = {
      dates: ["12/15"],
      dateLabel: "12/15 (화)",
      minMinute: null,
      maxMinute: null,
      allowLabel: "11:00 이전, 15:00 이후",
      exclusions: [{ startMinute: 661, endMinute: 899, label: "11:01~14:59 제외", gap: true }],
      structured: true,
    };
    expect(buildAvailableTimeRows(openEdges)).toEqual([
      { dateLabel: "12/15 (화)", slots: ["11:00 이전", "15:00 이후"] },
    ]);
  });

  it("P1-2: allowLabel 이 비어 있어도 exclusions 만 있으면 고정 범위(09:00~17:00) 기준으로 제외를 빼고, 공백 allowLabel 은 시간 조건 없음(null)으로 둔다", () => {
    const onlyExcl: SlackTimeConstraint = {
      dates: ["12/21"],
      dateLabel: "12/21 (월)",
      minMinute: null,
      maxMinute: null,
      allowLabel: "",
      exclusions: [{ dates: ["12/21"], startMinute: 600, endMinute: 720, label: "10:00~12:00 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(onlyExcl)).toEqual([
      { dateLabel: "12/21 (월)", slots: ["09:00 ~ 10:00", "12:00 ~ 17:00"] },
    ]);

    const wholeDayExcl: SlackTimeConstraint = {
      ...onlyExcl,
      exclusions: [{ dates: ["12/21"], startMinute: 0, endMinute: 1439, label: "12/21 종일 제외" }],
    };
    expect(buildAvailableTimeRows(wholeDayExcl)).toEqual([{ dateLabel: "12/21 (월)", slots: [] }]);

    const whitespaceOnly: SlackTimeConstraint = {
      dates: ["12/21"],
      dateLabel: "12/21 (월)",
      minMinute: null,
      maxMinute: null,
      allowLabel: "   ",
      exclusions: [],
      structured: true,
    };
    expect(buildAvailableTimeRows(whitespaceOnly)).toEqual([{ dateLabel: "12/21 (월)", slots: null }]);
  });

  it("P1-3: structured:false 자유 문구는 종일로 추측해 거짓 가능 시간을 만들지 않고 원문과 제외 안내를 보존한다", () => {
    const freeText: SlackTimeConstraint = {
      dates: ["12/21"],
      dateLabel: "12/21 (월)",
      minMinute: null,
      maxMinute: null,
      allowLabel: "오전 중 협의",
      exclusions: [{ dates: ["12/21"], startMinute: 600, endMinute: 720, label: "10:00~12:00 제외" }],
      structured: false,
    };
    expect(buildAvailableTimeRows(freeText)).toEqual([
      { dateLabel: "12/21 (월)", slots: ["오전 중 협의"], fallbackExclusions: ["10:00~12:00 제외"] },
    ]);

    const commaFreeText: SlackTimeConstraint = {
      dates: ["12/21"],
      dateLabel: "12/21 (월)",
      minMinute: null,
      maxMinute: null,
      allowLabel: "오전 협의, 오후 가능",
      exclusions: [],
      structured: false,
    };
    expect(buildAvailableTimeRows(commaFreeText)).toEqual([
      { dateLabel: "12/21 (월)", slots: ["오전 협의, 오후 가능"] },
    ]);
  });

  it("P1-4: 가운뎃점(·) 다중 구간, 「이후 · 이전」 교집합, 쉼표 없는 gap 조건을 정확히 처리한다", () => {
    const middotRanges: SlackTimeConstraint = {
      dates: ["12/17"],
      dateLabel: "12/17 (목)",
      minMinute: 600,
      maxMinute: 1020,
      allowLabel: "10:00 ~ 12:00 · 14:00 ~ 17:00",
      exclusions: [{ dates: ["12/17"], startMinute: 900, endMinute: 960, label: "15:00~16:00 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(middotRanges)).toEqual([
      { dateLabel: "12/17 (목)", slots: ["10:00 ~ 12:00", "14:00 ~ 15:00", "16:00 ~ 17:00"] },
    ]);

    const gapNoComma: SlackTimeConstraint = {
      dates: ["12/17"],
      dateLabel: "12/17 (목)",
      minMinute: 540,
      maxMinute: 1020,
      allowLabel: "09:00 ~ 17:00",
      exclusions: [{ startMinute: 601, endMinute: 659, label: "사이 빈 시간", gap: true }],
      structured: true,
    };
    expect(buildAvailableTimeRows(gapNoComma)).toEqual([
      { dateLabel: "12/17 (목)", slots: ["09:00 ~ 10:00", "11:00 ~ 17:00"] },
    ]);

    const afterBeforePair: SlackTimeConstraint = {
      dates: ["12/21"],
      dateLabel: "12/21 (월)",
      minMinute: 600,
      maxMinute: 1020,
      allowLabel: "10:00 이후, 17:00 이전",
      exclusions: [{ dates: ["12/21"], startMinute: 720, endMinute: 780, label: "12:00~13:00 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(afterBeforePair)).toEqual([
      { dateLabel: "12/21 (월)", slots: ["10:00 ~ 12:00", "13:00 ~ 17:00"] },
    ]);
  });

  it("P2-5·6·7: 포맷된 슬롯 기준 병합, 날짜 경계 요일 추출, 날짜 없는 요청의 기본 칩·다중 날짜 묶음을 지킨다", () => {
    const boundarySame: SlackTimeConstraint = {
      dates: ["12/21", "12/22"],
      dateLabel: "12/21 (월), 12/22 (화)",
      minMinute: 660,
      maxMinute: 1020,
      allowLabel: "11:00 ~ 17:00",
      exclusions: [{ dates: ["12/21"], startMinute: 540, endMinute: 660, label: "12/21 09:00~11:00 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(boundarySame)).toEqual([
      { dateLabel: "12/21 (월), 12/22 (화)", slots: ["11:00 ~ 17:00"] },
    ]);

    const dateBoundary: SlackTimeConstraint = {
      dates: ["11/2", "1/2"],
      dateLabel: "11/2 (월), 1/2 (토)",
      minMinute: 600,
      maxMinute: 1020,
      allowLabel: "10:00 ~ 17:00",
      exclusions: [{ dates: ["1/2"], startMinute: 600, endMinute: 720, label: "1/2 10~12 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(dateBoundary)).toEqual([
      { dateLabel: "11/2 (월)", slots: ["10:00 ~ 17:00"] },
      { dateLabel: "1/2 (토)", slots: ["12:00 ~ 17:00"] },
    ]);

    const noDateOutOfRange: SlackTimeConstraint = {
      dates: [],
      dateLabel: "",
      minMinute: 600,
      maxMinute: 1020,
      allowLabel: "10:00 ~ 17:00",
      exclusions: [{ dates: ["12/21"], startMinute: 480, endMinute: 540, label: "12/21 08:00~09:00 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(noDateOutOfRange)).toEqual([{ dateLabel: "", slots: ["10:00 ~ 17:00"] }]);

    const noDateGrouped: SlackTimeConstraint = {
      dates: [],
      dateLabel: "",
      minMinute: 600,
      maxMinute: 1020,
      allowLabel: "10:00 ~ 17:00",
      exclusions: [{ dates: ["12/21", "12/22", "12/23"], startMinute: 720, endMinute: 780, label: "12~13 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(noDateGrouped)).toEqual([
      { dateLabel: "기본", slots: ["10:00 ~ 17:00"] },
      { dateLabel: "12/21, 12/22, 12/23", slots: ["10:00 ~ 12:00", "13:00 ~ 17:00"] },
    ]);
  });

  it("P2-8: 역전 구간·0분 구간·명시적 10:01 시작·단일 분 제외를 오판하지 않는다", () => {
    const inverted: SlackTimeConstraint = {
      dates: ["12/21"],
      dateLabel: "12/21 (월)",
      minMinute: 1020,
      maxMinute: 600,
      allowLabel: "",
      exclusions: [],
      structured: true,
    };
    expect(buildAvailableTimeRows(inverted)).toEqual([{ dateLabel: "12/21 (월)", slots: [] }]);

    const explicit601: SlackTimeConstraint = {
      dates: ["12/21"],
      dateLabel: "12/21 (월)",
      minMinute: 601,
      maxMinute: 1020,
      allowLabel: "10:01 ~ 17:00",
      exclusions: [{ dates: ["12/21"], startMinute: 720, endMinute: 780, label: "12:00~13:00 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(explicit601)).toEqual([
      { dateLabel: "12/21 (월)", slots: ["10:01 ~ 12:00", "13:00 ~ 17:00"] },
    ]);

    const singleMinExcl: SlackTimeConstraint = {
      dates: ["12/21"],
      dateLabel: "12/21 (월)",
      minMinute: 600,
      maxMinute: 1020,
      allowLabel: "10:00 ~ 17:00",
      exclusions: [{ dates: ["12/21"], startMinute: 870, endMinute: 870, label: "14시 30분 제외" }],
      structured: true,
    };
    expect(buildAvailableTimeRows(singleMinExcl)).toEqual([
      { dateLabel: "12/21 (월)", slots: ["10:00 ~ 14:30", "14:31 ~ 17:00"] },
    ]);
  });
});
