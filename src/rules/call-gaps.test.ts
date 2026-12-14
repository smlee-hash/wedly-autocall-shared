import { describe, expect, it } from "vitest";
import { CALL_GAP_BREAKS_KST, callGapBreakIntervalsMs, effectiveGapSec, mergeMsIntervals } from "./call-gaps";
import * as rules from "./index";

// 서울 시각 → 밀리초
const kst = (iso: string) => Date.parse(`${iso}+09:00`);

describe("effectiveGapSec — 점심·쉬는 시간·휴가를 뺀 통화 사이 공백", () => {
  it("쉬는 구간과 안 겹치면 그대로", () => {
    expect(effectiveGapSec(kst("2026-12-14T10:00:00"), kst("2026-12-14T10:30:00"))).toBe(1800);
  });

  it("점심 12:00~13:00 이 통째로 들어가면 그만큼 뺀다", () => {
    expect(effectiveGapSec(kst("2026-12-14T11:50:00"), kst("2026-12-14T13:10:00"))).toBe(20 * 60);
  });

  it("점심 일부만 겹치면 겹친 만큼만", () => {
    expect(effectiveGapSec(kst("2026-12-14T12:40:00"), kst("2026-12-14T13:05:00"))).toBe(5 * 60);
  });

  it("쉬는 시간 15:00~15:20 도 뺀다", () => {
    expect(effectiveGapSec(kst("2026-12-14T14:55:00"), kst("2026-12-14T15:30:00"))).toBe(15 * 60);
  });

  it("휴가 구간과 쉬는 구간이 겹치면 한 번만 뺀다", () => {
    const leave = [{ start: kst("2026-12-14T12:30:00"), end: kst("2026-12-14T14:00:00") }];
    // 11:00~16:00 = 300분 − (12:00~14:00 120분) − (15:00~15:20 20분) = 160분
    expect(effectiveGapSec(kst("2026-12-14T11:00:00"), kst("2026-12-14T16:00:00"), leave)).toBe(160 * 60);
  });

  it("휴가가 범위 밖까지 걸쳐도 범위 안만 뺀다", () => {
    const leave = [{ start: kst("2026-12-14T09:00:00"), end: kst("2026-12-14T10:10:00") }];
    expect(effectiveGapSec(kst("2026-12-14T10:00:00"), kst("2026-12-14T10:30:00"), leave)).toBe(20 * 60);
  });

  it("날짜를 넘기면 날마다의 점심·쉬는 시간을 뺀다", () => {
    const sec = effectiveGapSec(kst("2026-12-14T11:00:00"), kst("2026-12-15T16:00:00"));
    expect(sec).toBe(29 * 3600 - 2 * (60 + 20) * 60);
  });

  it("거꾸로·같은 시각·숫자가 아니면 0", () => {
    expect(effectiveGapSec(kst("2026-12-14T10:00:00"), kst("2026-12-14T09:00:00"))).toBe(0);
    expect(effectiveGapSec(kst("2026-12-14T10:00:00"), kst("2026-12-14T10:00:00"))).toBe(0);
    expect(effectiveGapSec(Number.NaN, kst("2026-12-14T10:00:00"))).toBe(0);
  });

  it("공백이 통째로 쉬는 시간 안이면 0", () => {
    expect(effectiveGapSec(kst("2026-12-14T12:10:00"), kst("2026-12-14T12:50:00"))).toBe(0);
  });

  it("초 단위 소수는 그대로 둔다(기존 공백 계산과 같다)", () => {
    expect(effectiveGapSec(kst("2026-12-14T10:00:00"), kst("2026-12-14T10:00:01") + 500)).toBe(1.5);
  });
});

describe("callGapBreakIntervalsMs·mergeMsIntervals", () => {
  it("하루 범위면 구간 두 개", () => {
    const list = callGapBreakIntervalsMs(kst("2026-12-14T09:00:00"), kst("2026-12-14T18:00:00"));
    expect(list).toEqual([
      { start: kst("2026-12-14T12:00:00"), end: kst("2026-12-14T13:00:00") },
      { start: kst("2026-12-14T15:00:00"), end: kst("2026-12-14T15:20:00") },
    ]);
  });

  it("서울 자정 직전·직후도 서울 날짜로 고른다", () => {
    const list = callGapBreakIntervalsMs(kst("2026-12-14T23:50:00"), kst("2026-12-15T00:10:00"));
    expect(list[0].start).toBe(kst("2026-12-14T12:00:00"));
    expect(list[list.length - 1].end).toBe(kst("2026-12-15T15:20:00"));
  });

  it("서울 자정에서 끝나는 하루 범위는 다음 날 구간을 넣지 않는다", () => {
    const list = callGapBreakIntervalsMs(kst("2026-12-14T00:00:00"), kst("2026-12-15T00:00:00"));
    expect(list).toEqual([
      { start: kst("2026-12-14T12:00:00"), end: kst("2026-12-14T13:00:00") },
      { start: kst("2026-12-14T15:00:00"), end: kst("2026-12-14T15:20:00") },
    ]);
    expect(callGapBreakIntervalsMs(kst("2026-12-14T23:00:00"), kst("2026-12-15T00:00:00.001"))).toHaveLength(4);
  });

  it("겹치거나 맞닿은 구간은 합친다", () => {
    expect(mergeMsIntervals([{ start: 5, end: 8 }, { start: 1, end: 3 }, { start: 3, end: 4 }, { start: 7, end: 9 }, { start: 9, end: 9 }]))
      .toEqual([{ start: 1, end: 4 }, { start: 5, end: 9 }]);
  });

  it("구간 값은 점심·쉬는 시간 둘이고 규칙 진입점으로 내보낸다", () => {
    expect(CALL_GAP_BREAKS_KST.map((b) => `${b.label} ${b.start}~${b.end}`)).toEqual(["점심 12:00~13:00", "쉬는 시간 15:00~15:20"]);
    expect(rules.effectiveGapSec).toBe(effectiveGapSec);
    expect(rules.CALL_GAP_BREAKS_KST).toBe(CALL_GAP_BREAKS_KST);
  });
});
