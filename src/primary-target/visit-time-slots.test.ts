// NO.1059 통화 창 선택형 시간표 — 정시 칸 판정·날짜 묶음·폴백·문구.
import { describe, expect, it } from "vitest";
import { buildAvailableTimeRows } from "./available-times";
import type { SlackScheduleNoticeItem, SlackTimeConstraint, SlackTimeExclusion } from "./types";
import {
  buildVisitSlotBoard,
  formatVisitAt,
  isVisitTimeWarning,
  visitConfirmKey,
  visitConfirmNeeded,
  visitTimeHint,
  visitTimeStatus,
  type VisitSlotDay,
} from "./visit-time-slots";

/** 서울 2026-12-22 12:00 */
const NOW = Date.UTC(2026, 11, 22, 3, 0);

const ex = (startMinute: number, endMinute: number, over: Partial<SlackTimeExclusion> = {}): SlackTimeExclusion => ({
  startMinute,
  endMinute,
  label: `${startMinute}~${endMinute}`,
  ...over,
});

const constraint = (over: Partial<SlackTimeConstraint> = {}): SlackTimeConstraint => ({
  dates: ["12/23"],
  dateLabel: "12/23 (수)",
  minMinute: 540,
  maxMinute: 1020,
  allowLabel: "09:00~17:00",
  exclusions: [],
  structured: true,
  ...over,
});

const item = (id: string, c: SlackTimeConstraint | null): SlackScheduleNoticeItem => ({
  id,
  regions: ["경기 이천시"],
  label: "경기 이천시",
  source: "slack",
  receivedAt: "2026-12-21T01:00:00.000Z",
  rawSummary: "",
  constraint: c,
});

const board = (...constraints: (SlackTimeConstraint | null)[]) =>
  buildVisitSlotBoard(
    constraints.map((c, i) => item(`i${i + 1}`, c)),
    NOW,
  );
const openTimes = (day: VisitSlotDay | undefined) => (day?.slots ?? []).filter((s) => s.available).map((s) => s.time);
const allTimes = (day: VisitSlotDay | undefined) => (day?.slots ?? []).map((s) => s.time);

const BASE_TIMES = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"];

describe("buildVisitSlotBoard — 날짜별 정시 칸", () => {
  it("기본은 09:00~16:00 여덟 칸이고 날짜·칸 id·읽기 글자를 만든다", () => {
    const { days, fallbackItems } = board(constraint({ exclusions: [ex(720, 780)] }));
    expect(fallbackItems).toEqual([]);
    expect(days).toHaveLength(1);
    const [day] = days;
    expect(day.dateKey).toBe("2026-12-23");
    expect(day.dateLabel).toBe("12월 23일 (수)");
    expect(allTimes(day)).toEqual(BASE_TIMES);
    // 제외는 끝 분까지 포함한다(12:00~13:00 이면 13:00 도 뺀다) — 저장 전 검사와 같다
    expect(openTimes(day)).toEqual(["09:00", "10:00", "11:00", "14:00", "15:00", "16:00"]);
    expect(day.availableCount).toBe(6);
    expect(day.slots[0]).toEqual({
      id: "2026-12-23T09:00",
      time: "09:00",
      available: true,
      ariaLabel: "12월 23일 (수) 09:00 가능",
    });
    expect(day.slots[4]).toEqual({
      id: "2026-12-23T13:00",
      time: "13:00",
      available: false,
      ariaLabel: "12월 23일 (수) 13:00 예약 어려움",
    });
  });

  it("레퍼런스 예시 — 13시·16시만 남으면 2개 가능", () => {
    const { days } = board(constraint({ exclusions: [ex(540, 779), ex(840, 959)] }));
    expect(openTimes(days[0])).toEqual(["13:00", "16:00"]);
    expect(days[0].availableCount).toBe(2);
  });

  it("요청 하나에 날짜가 여럿이면 날짜마다 한 묶음 — 오름차순, 같은 날은 한 번만", () => {
    const { days } = board(constraint({ dates: ["12/24", "2026-12-23", "12/23"], exclusions: [ex(540, 1020, { dates: ["12/23"] })] }));
    expect(days.map((d) => d.dateLabel)).toEqual(["12월 23일 (수)", "12월 24일 (목)"]);
    expect(days.map((d) => d.availableCount)).toEqual([0, 8]);
  });

  it("가능 시간이 모두 빠진 날짜도 여덟 칸을 모두 회색으로 남긴다", () => {
    const { days } = board(constraint({ exclusions: [ex(0, 1439)] }));
    expect(allTimes(days[0])).toEqual(BASE_TIMES);
    expect(openTimes(days[0])).toEqual([]);
    expect(days[0].availableCount).toBe(0);
  });

  it("날짜가 지정된 제외는 그 날짜에만 — 적는 방식(12/23 · 2026-12-23)이 달라도 같은 날로 본다", () => {
    const { days } = board(
      constraint({ dates: ["12/23", "12/24"], exclusions: [ex(600, 660, { dates: ["2026-12-24"] }), ex(840, 840, { dates: [] })] }),
    );
    expect(openTimes(days[0])).toEqual(["09:00", "10:00", "11:00", "12:00", "13:00", "15:00", "16:00"]);
    expect(openTimes(days[1])).toEqual(["09:00", "12:00", "13:00", "15:00", "16:00"]);
  });

  it("사이 빈 시간(gap)은 허용이 갈라진 자리라 예약 어려움이다", () => {
    const { days } = board(constraint({ allowLabel: "09:00~11:00, 14:00~17:00", exclusions: [ex(661, 839, { gap: true })] }));
    expect(openTimes(days[0])).toEqual(["09:00", "10:00", "14:00", "15:00", "16:00"]);
  });

  it("허용 끝 시각 정각은 가능 구간이 아니다(09:00~17:00 의 17:00 칸이 없는 것과 같은 기준)", () => {
    const { days } = board(constraint({ maxMinute: 900, allowLabel: "09:00~15:00" }));
    expect(openTimes(days[0])).toEqual(["09:00", "10:00", "11:00", "12:00", "13:00", "14:00"]);
  });

  it("날짜만 있고 시간 조건이 없으면 기본 시간 전부 가능", () => {
    const { days, fallbackItems } = board(constraint({ minMinute: null, maxMinute: null, allowLabel: "" }));
    expect(fallbackItems).toEqual([]);
    expect(openTimes(days[0])).toEqual(BASE_TIMES);
  });

  it("해가 바뀌는 때의 「1/4」는 오늘과 가까운 해로 읽는다", () => {
    const { days } = buildVisitSlotBoard([item("i1", constraint({ dates: ["1/4"] }))], Date.UTC(2026, 11, 30, 3, 0));
    expect(days[0].dateKey).toBe("2027-01-04");
    expect(days[0].dateLabel).toBe("1월 4일 (월)");
  });
});

describe("buildVisitSlotBoard — 09시 전·17시 뒤로 넓은 조건", () => {
  it("08:00~19:00 이면 08:00~18:00 까지 빠짐없이 늘린다", () => {
    const { days } = board(constraint({ minMinute: 480, maxMinute: 1140, allowLabel: "08:00~19:00" }));
    expect(allTimes(days[0])).toEqual(["08:00", ...BASE_TIMES, "17:00", "18:00"]);
    expect(days[0].availableCount).toBe(11);
  });

  it("정각이 아닌 경계는 들어가는 정시까지만 늘린다", () => {
    const early = board(constraint({ minMinute: 510, maxMinute: 1020, allowLabel: "08:30~17:00" }));
    expect(allTimes(early.days[0])).toEqual(BASE_TIMES);
    const late = board(constraint({ minMinute: 540, maxMinute: 1110, allowLabel: "09:00~18:30" }));
    expect(allTimes(late.days[0])).toEqual([...BASE_TIMES, "17:00", "18:00"]);
    expect(openTimes(late.days[0])).toEqual([...BASE_TIMES, "17:00", "18:00"]);
  });

  it("좁은 조건이어도 기본 여덟 칸은 줄이지 않는다", () => {
    const { days } = board(constraint({ minMinute: 780, maxMinute: 840, allowLabel: "13:00~14:00" }));
    expect(allTimes(days[0])).toEqual(BASE_TIMES);
    expect(openTimes(days[0])).toEqual(["13:00"]);
  });

  it("끝이 열린 「13:00 이후」·「15:00 이전」은 밤·새벽 칸을 펼치지 않는다", () => {
    const after = board(constraint({ minMinute: 780, maxMinute: null, allowLabel: "13:00 이후" }));
    expect(allTimes(after.days[0])).toEqual(BASE_TIMES);
    expect(openTimes(after.days[0])).toEqual(["13:00", "14:00", "15:00", "16:00"]);
    const before = board(constraint({ minMinute: null, maxMinute: 900, allowLabel: "15:00 이전" }));
    expect(allTimes(before.days[0])).toEqual(BASE_TIMES);
    expect(openTimes(before.days[0])).toEqual(["09:00", "10:00", "11:00", "12:00", "13:00", "14:00"]);
  });

  it("「18:00 이후」·「08:00 이전」처럼 기본 시간과 겹치지 않으면 그쪽 끝까지 펼친다", () => {
    const evening = board(constraint({ minMinute: 1080, maxMinute: null, allowLabel: "18:00 이후" }));
    expect(openTimes(evening.days[0])).toEqual(["18:00", "19:00", "20:00", "21:00", "22:00", "23:00"]);
    expect(allTimes(evening.days[0])[0]).toBe("09:00");
    const dawn = board(constraint({ minMinute: null, maxMinute: 480, allowLabel: "08:00 이전" }));
    expect(allTimes(dawn.days[0])[0]).toBe("00:00");
    expect(openTimes(dawn.days[0])).toEqual(["00:00", "01:00", "02:00", "03:00", "04:00", "05:00", "06:00", "07:00"]);
  });

  it("「08:00 이후」·「18:00 이전」은 적힌 시각 쪽 칸만 늘리고 열린 쪽은 그대로 둔다", () => {
    const after = board(constraint({ minMinute: 480, maxMinute: null, allowLabel: "08:00 이후" }));
    expect(allTimes(after.days[0])).toEqual(["08:00", ...BASE_TIMES]);
    expect(openTimes(after.days[0])).toEqual(["08:00", ...BASE_TIMES]);
    const before = board(constraint({ minMinute: null, maxMinute: 1080, allowLabel: "18:00 이전" }));
    expect(allTimes(before.days[0])).toEqual([...BASE_TIMES, "17:00"]);
    expect(openTimes(before.days[0])).toEqual([...BASE_TIMES, "17:00"]);
  });

  it("넓은 조건은 그 요청의 날짜에만 — 다른 날짜는 여덟 칸 그대로", () => {
    const { days } = board(
      constraint({ dates: ["12/23"], minMinute: 480, maxMinute: 1140, allowLabel: "08:00~19:00" }),
      constraint({ dates: ["12/24"] }),
    );
    expect(allTimes(days[0])).toHaveLength(11);
    expect(allTimes(days[1])).toEqual(BASE_TIMES);
  });
});

describe("buildVisitSlotBoard — 여러 요청과 폴백", () => {
  it("같은 날짜의 요청이 여럿이면 하나라도 가능하면 가능(저장 전 검사와 같은 규칙)", () => {
    const { days } = board(
      constraint({ minMinute: 540, maxMinute: 660, allowLabel: "09:00~11:00" }),
      constraint({ minMinute: 900, maxMinute: 1020, allowLabel: "15:00~17:00" }),
    );
    expect(days).toHaveLength(1);
    expect(openTimes(days[0])).toEqual(["09:00", "10:00", "15:00", "16:00"]);
  });

  it("날짜 없는 정형 요청은 칩으로 남고, 다른 요청의 날짜 표에는 가능 시간으로 합쳐진다", () => {
    const dateless = constraint({ dates: [], dateLabel: "", minMinute: 840, maxMinute: 960, allowLabel: "14:00~16:00" });
    const { days, fallbackItems } = board(constraint({ minMinute: 540, maxMinute: 600, allowLabel: "09:00~10:00" }), dateless);
    expect(fallbackItems.map((i) => i.id)).toEqual(["i2"]);
    expect(days).toHaveLength(1);
    expect(openTimes(days[0])).toEqual(["09:00", "14:00", "15:00"]);
  });

  it("날짜 없는 요청·시간 제한 없음·비정형은 표 없이 받은 순서대로 칩으로 남긴다", () => {
    const { days, fallbackItems } = board(
      constraint({ dates: [], dateLabel: "" }),
      null,
      constraint({ structured: false, minMinute: null, maxMinute: null, allowLabel: "오전 위주로 협의" }),
      constraint({ structured: false }),
    );
    expect(days).toEqual([]);
    expect(fallbackItems.map((i) => i.id)).toEqual(["i1", "i2", "i3", "i4"]);
  });

  it("비정형·시간 제한 없음은 다른 요청의 날짜 표를 바꾸지 않는다", () => {
    const { days, fallbackItems } = board(
      constraint({ minMinute: 540, maxMinute: 600, allowLabel: "09:00~10:00" }),
      null,
      constraint({ structured: false }),
    );
    expect(openTimes(days[0])).toEqual(["09:00"]);
    expect(fallbackItems.map((i) => i.id)).toEqual(["i2", "i3"]);
  });

  it("못 읽는 날짜가 섞이면 읽은 날짜는 표로, 그 요청은 칩으로도 함께 보인다", () => {
    const { days, fallbackItems } = board(constraint({ dates: ["12/23", "다음 주"] }));
    expect(days.map((d) => d.dateKey)).toEqual(["2026-12-23"]);
    expect(fallbackItems.map((i) => i.id)).toEqual(["i1"]);
  });

  it("요청이 없으면 빈 표이고, 받은 자료는 바꾸지 않는다", () => {
    expect(buildVisitSlotBoard([], NOW)).toEqual({ days: [], fallbackItems: [] });
    const items = [item("i1", constraint({ dates: ["12/24", "12/23"], exclusions: [ex(720, 780)] }))];
    const before = JSON.stringify(items);
    buildVisitSlotBoard(items, NOW);
    expect(JSON.stringify(items)).toBe(before);
  });
});

describe("available-times 와 같은 결과", () => {
  const toMinute = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
  const cases: [string, SlackTimeConstraint][] = [
    ["점심 제외", constraint({ exclusions: [ex(720, 780)] })],
    ["방문접수 자동 제외 두 곳", constraint({ exclusions: [ex(540, 659, { dates: ["12/23"] }), ex(840, 959, { dates: ["12/23"] })] })],
    ["사이 빈 시간", constraint({ allowLabel: "09:00~11:00, 14:00~17:00", exclusions: [ex(661, 839, { gap: true })] })],
    ["반 시각 경계", constraint({ minMinute: 570, maxMinute: 990, allowLabel: "09:30~16:30", exclusions: [ex(750, 810)] })],
    ["모두 제외", constraint({ exclusions: [ex(540, 1020)] })],
  ];
  it.each(cases)("%s — 칩에 적힌 구간 안의 정시만 가능", (_name, c) => {
    const slots = buildAvailableTimeRows(c).flatMap((row) => row.slots ?? []);
    const ranges = slots.flatMap((text) => {
      const match = /^(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})$/.exec(text);
      return match ? [{ from: toMinute(match[1]), to: toMinute(match[2]) }] : [];
    });
    const [day] = board(c).days;
    for (const slot of day.slots) {
      const minute = toMinute(slot.time);
      const inChip = ranges.some((r) => r.from <= minute && minute < r.to);
      // 칩은 제외 끝 정각을 「13:00 ~」로 정돈해 적지만 저장 전 검사는 그 정각까지 뺀다 — 표는 검사 쪽을 따른다
      const onExclusionEnd = c.exclusions.some((e) => e.gap !== true && e.endMinute === minute);
      expect([slot.time, slot.available]).toEqual([slot.time, inChip && !onExclusionEnd]);
    }
  });
});

describe("고른 일시의 상태·문구·확인 열쇠", () => {
  const { days } = board(constraint({ exclusions: [ex(540, 779), ex(840, 959)] }));

  it("표의 칸이면 가능·예약 어려움, 표에 없는 날짜·30분 단위는 시간표 외, 비었거나 표가 없으면 none", () => {
    expect(visitTimeStatus(days, "2026-12-23T13:00")).toBe("available");
    expect(visitTimeStatus(days, "2026-12-23T09:00")).toBe("limited");
    expect(visitTimeStatus(days, "2026-12-23T13:30")).toBe("outside");
    expect(visitTimeStatus(days, "2026-12-30T13:00")).toBe("outside");
    expect(visitTimeStatus(days, "2026-12-23T17:00")).toBe("outside");
    expect(visitTimeStatus(days, "")).toBe("none");
    expect(visitTimeStatus(days, "   ")).toBe("none");
    expect(visitTimeStatus([], "2026-12-23T09:00")).toBe("none");
  });

  it("일시를 읽기 쉬운 글자로 바꾼다", () => {
    expect(formatVisitAt("2026-12-23T13:00")).toBe("12월 23일 (수) 오후 1시");
    expect(formatVisitAt("2026-12-23T09:00", { withYear: true })).toBe("2026년 12월 23일 (수) 오전 9시");
    expect(formatVisitAt("2026-12-23T13:30")).toBe("12월 23일 (수) 오후 1시 30분");
    expect(formatVisitAt("2026-12-23T12:00")).toBe("12월 23일 (수) 오후 12시");
    expect(formatVisitAt("2026-12-23T00:05")).toBe("12월 23일 (수) 오전 12시 5분");
    expect(formatVisitAt("2027-01-04T10:00")).toBe("1월 4일 (월) 오전 10시");
    for (const bad of ["", "내일", "2026-02-30T10:00", "2026-12-23", "2026-12-23T25:00"]) expect(formatVisitAt(bad)).toBe("");
  });

  it("상태별 안내 문구", () => {
    expect(visitTimeHint("none")).toBe("표에서 시간을 선택하면 자동으로 입력됩니다.");
    expect(visitTimeHint("available")).toBe("시간표에서 선택하거나 직접 수정할 수 있습니다.");
    expect(visitTimeHint("limited")).toBe("선택한 시간은 예약이 어려운 시간대입니다.");
    expect(visitTimeHint("outside")).toBe("시간표에 없는 일시라 예약 가능 여부를 확인할 수 없습니다.");
    expect(isVisitTimeWarning("limited")).toBe(true);
    expect(isVisitTimeWarning("outside")).toBe(true);
    expect(isVisitTimeWarning("available")).toBe(false);
    expect(isVisitTimeWarning("none")).toBe(false);
  });

  it("예약 어려움·시간표 외는 확인이 필요하고, 같은 일시·같은 사유로 확인했으면 다시 묻지 않는다", () => {
    const at = "2026-12-23T09:00";
    expect(visitConfirmNeeded(days, at, "")).toBe("limited");
    expect(visitConfirmNeeded(days, at, visitConfirmKey("limited", at))).toBeNull();
    // 다른 일시·다른 사유로 확인한 값은 쓰지 않는다
    expect(visitConfirmNeeded(days, at, visitConfirmKey("limited", "2026-12-23T10:00"))).toBe("limited");
    expect(visitConfirmNeeded(days, at, visitConfirmKey("outside", at))).toBe("limited");
    expect(visitConfirmNeeded(days, "2026-12-30T10:00", "")).toBe("outside");
    expect(visitConfirmNeeded(days, "2026-12-23T13:00", "")).toBeNull();
    expect(visitConfirmNeeded(days, "", "")).toBeNull();
    expect(visitConfirmNeeded([], at, "")).toBeNull();
  });
});
