import { describe, expect, it } from "vitest";
import {
  AUTOCALL_END_REASONS,
  END_REASON_LABEL,
  END_REASON_ORDER,
  END_REASON_SHORT_LABEL,
  END_REASON_UNKNOWN,
  END_REASON_UNKNOWN_LABEL,
  dialSecOf,
  endReasonFilterLabel,
  endReasonFilterValue,
  formatAnsweredRing,
  formatEndReasonCell,
  formatEndReasonDetail,
  formatReasonSplit,
  isEndReason,
  parseEndReasonFilter,
  sumReasonCounts,
} from "./end-reason";
import * as rules from "./index";

describe("끝난 이유 종류·이름", () => {
  it("업무폰 앱이 남기는 이유 여덟 가지 — ERP rules.ts END_REASONS 와 같은 값", () => {
    expect([...AUTOCALL_END_REASONS]).toEqual(["no-answer", "busy", "rejected", "hangup", "failed", "staff-stop", "incoming", "lost"]);
  });

  it("짧은 이름(표 칸)·긴 이름(거르기·통계)이 모든 이유에 있다", () => {
    expect(Object.keys(END_REASON_SHORT_LABEL).sort()).toEqual([...AUTOCALL_END_REASONS].sort());
    expect(Object.keys(END_REASON_LABEL).sort()).toEqual([...AUTOCALL_END_REASONS].sort());
    for (const r of AUTOCALL_END_REASONS) {
      expect(END_REASON_SHORT_LABEL[r].length > 0 && END_REASON_LABEL[r].length > 0).toBe(true);
    }
    expect(END_REASON_SHORT_LABEL["no-answer"]).toBe("부재");
    expect(END_REASON_SHORT_LABEL.rejected).toBe("거절");
    expect(END_REASON_SHORT_LABEL["staff-stop"]).toBe("멈춤");
    expect(END_REASON_SHORT_LABEL.hangup).toBe("직접 끊음");
    expect(END_REASON_LABEL["no-answer"]).toBe("끝까지 안 받음");
    expect(END_REASON_LABEL.rejected).toBe("상대 거절");
    expect(END_REASON_LABEL["staff-stop"]).toBe("영업자 멈춤");
    expect(END_REASON_LABEL.hangup).toBe("영업자가 끊음");
  });

  it("보이는 순서는 이유 여덟 가지를 한 번씩 담는다", () => {
    expect([...END_REASON_ORDER].sort()).toEqual([...AUTOCALL_END_REASONS].sort());
  });

  it("isEndReason — 아는 이유만 참", () => {
    expect(isEndReason("rejected")).toBe(true);
    expect(isEndReason("unknown")).toBe(false);
    expect(isEndReason("")).toBe(false);
    expect(isEndReason(null)).toBe(false);
    expect(isEndReason(undefined)).toBe(false);
    expect(isEndReason(3)).toBe(false);
  });
});

describe("formatEndReasonCell — 안 받은 통화의 「통화 시간」 칸", () => {
  it("이유 · N초 울림", () => {
    expect(formatEndReasonCell("rejected", 14)).toBe("거절 · 14초 울림");
    expect(formatEndReasonCell("hangup", 49)).toBe("직접 끊음 · 49초 울림");
    expect(formatEndReasonCell("no-answer", 50)).toBe("부재 · 50초 울림");
    expect(formatEndReasonCell("staff-stop", 8)).toBe("멈춤 · 8초 울림");
  });

  it("60초 넘으면 분·초", () => {
    expect(formatEndReasonCell("no-answer", 65)).toBe("부재 · 1분 5초 울림");
    expect(formatEndReasonCell("no-answer", 120)).toBe("부재 · 2분 울림");
  });

  it("소수는 버린다", () => {
    expect(formatEndReasonCell("rejected", 14.9)).toBe("거절 · 14초 울림");
  });

  it("울린 시간이 0·빈 값·숫자 아님이면 이유만", () => {
    expect(formatEndReasonCell("failed", 0)).toBe("연결 실패");
    expect(formatEndReasonCell("failed", null)).toBe("연결 실패");
    expect(formatEndReasonCell("failed", undefined)).toBe("연결 실패");
    expect(formatEndReasonCell("failed", Number.NaN)).toBe("연결 실패");
    expect(formatEndReasonCell("failed", -3)).toBe("연결 실패");
  });

  it("모르는 이유·빈 이유여도 울린 시간이 있으면 「N초 울림」 — 이유를 남기기 전의 옛 통화", () => {
    expect(formatEndReasonCell(null, 14)).toBe("14초 울림");
    expect(formatEndReasonCell(undefined, 65)).toBe("1분 5초 울림");
    expect(formatEndReasonCell("weird", 14)).toBe("14초 울림");
    expect(formatEndReasonCell("unknown", 14)).toBe("14초 울림");
  });

  it("모르는 이유에 울린 시간도 0·빈 값이면 null — 화면은 지금 글을 그대로 쓴다(옛 서버)", () => {
    expect(formatEndReasonCell(null, 0)).toBeNull();
    expect(formatEndReasonCell(undefined, undefined)).toBeNull();
    expect(formatEndReasonCell("weird", null)).toBeNull();
    expect(formatEndReasonCell("unknown", Number.NaN)).toBeNull();
  });
});

describe("formatEndReasonDetail — 상세 창의 긴 이름", () => {
  it("「상대 거절 · 14초 울림」", () => {
    expect(formatEndReasonDetail("rejected", 14)).toBe("상대 거절 · 14초 울림");
    expect(formatEndReasonDetail("no-answer", 50)).toBe("끝까지 안 받음 · 50초 울림");
    expect(formatEndReasonDetail("hangup", 49.9)).toBe("영업자가 끊음 · 49초 울림");
  });

  it("울린 시간이 0·빈 값이면 긴 이름만", () => {
    expect(formatEndReasonDetail("failed", 0)).toBe("연결 실패");
    expect(formatEndReasonDetail("staff-stop", null)).toBe("영업자 멈춤");
  });

  it("모르는 이유·빈 이유여도 울린 시간이 있으면 「이유 기록 없음 · N초 울림」", () => {
    expect(formatEndReasonDetail("ringing", 10)).toBe(`${END_REASON_UNKNOWN_LABEL} · 10초 울림`);
    expect(formatEndReasonDetail(null, 50)).toBe(`${END_REASON_UNKNOWN_LABEL} · 50초 울림`);
  });

  it("모르는 이유에 울린 시간도 0·빈 값이면 null", () => {
    expect(formatEndReasonDetail("ringing", 0)).toBeNull();
    expect(formatEndReasonDetail(null, null)).toBeNull();
    expect(formatEndReasonDetail(undefined, undefined)).toBeNull();
  });
});

describe("formatAnsweredRing — 받은 통화의 울린 시간", () => {
  it("N초 울린 뒤 받음", () => {
    expect(formatAnsweredRing(12)).toBe("12초 울린 뒤 받음");
    expect(formatAnsweredRing(75)).toBe("1분 15초 울린 뒤 받음");
  });

  it("0·빈 값·숫자 아님이면 null", () => {
    expect(formatAnsweredRing(0)).toBeNull();
    expect(formatAnsweredRing(null)).toBeNull();
    expect(formatAnsweredRing(undefined)).toBeNull();
    expect(formatAnsweredRing(Number.NaN)).toBeNull();
  });
});

describe("formatReasonSplit — 미연결 이유별 건수 한 줄", () => {
  it("많은 순·0건 빼고·짧은 이름", () => {
    expect(
      formatReasonSplit({ "no-answer": 18, "staff-stop": 12, rejected: 7, hangup: 4, failed: 1, busy: 0 }),
    ).toBe("부재 18 · 멈춤 12 · 거절 7 · 직접 끊음 4 · 연결 실패 1");
  });

  it("건수가 같으면 정해 둔 순서", () => {
    expect(formatReasonSplit({ rejected: 3, "no-answer": 3, failed: 3 })).toBe("부재 3 · 거절 3 · 연결 실패 3");
  });

  it("이유 기록이 없는 통화는 맨 뒤 「이유 기록 없음」", () => {
    expect(formatReasonSplit({ [END_REASON_UNKNOWN]: 9, rejected: 2 })).toBe(`거절 2 · ${END_REASON_UNKNOWN_LABEL} 9`);
  });

  it("천 건이 넘으면 쉼표 — 바로 위 「미연결 12,345건」 줄과 같은 꼴", () => {
    expect(formatReasonSplit({ "no-answer": 12345, [END_REASON_UNKNOWN]: 1000 })).toBe(`부재 12,345 · ${END_REASON_UNKNOWN_LABEL} 1,000`);
  });

  it("모르는 열쇠·음수·숫자 아님은 뺀다", () => {
    expect(formatReasonSplit({ weird: 5, rejected: -1, busy: Number.NaN, failed: 2 } as Record<string, number>)).toBe("연결 실패 2");
  });

  it("비었거나 없으면 빈 글", () => {
    expect(formatReasonSplit({})).toBe("");
    expect(formatReasonSplit(null)).toBe("");
    expect(formatReasonSplit(undefined)).toBe("");
  });

  it("sumReasonCounts — 아는 이유와 기록 없음의 합", () => {
    expect(sumReasonCounts({ "no-answer": 18, rejected: 7, [END_REASON_UNKNOWN]: 2, weird: 5 } as Record<string, number>)).toBe(27);
    expect(sumReasonCounts(null)).toBe(0);
  });
});

describe("끝난 이유 거르기 값 — 기존 result 칸에 end:<이유> 로 싣는다", () => {
  it("만들기·읽기가 짝이 맞는다", () => {
    for (const r of AUTOCALL_END_REASONS) {
      expect(parseEndReasonFilter(endReasonFilterValue(r))).toBe(r);
    }
    expect(endReasonFilterValue("rejected")).toBe("end:rejected");
  });

  it("다른 값은 null — 결과 거르기로 본다", () => {
    expect(parseEndReasonFilter("부재")).toBeNull();
    expect(parseEndReasonFilter("end:")).toBeNull();
    expect(parseEndReasonFilter("end:weird")).toBeNull();
    expect(parseEndReasonFilter("end:unknown")).toBeNull();
    expect(parseEndReasonFilter("END:rejected")).toBeNull();
    expect(parseEndReasonFilter(" end:rejected")).toBeNull();
    expect(parseEndReasonFilter(null)).toBeNull();
    expect(parseEndReasonFilter(undefined)).toBeNull();
  });

  it("선택지 이름", () => {
    expect(endReasonFilterLabel("rejected")).toBe("끝난 이유 · 상대 거절");
    expect(endReasonFilterLabel("no-answer")).toBe("끝난 이유 · 끝까지 안 받음");
  });
});

describe("dialSecOf — 총 발신 시간에 더할 한 통의 값", () => {
  it("울린 시간 + 통화 시간", () => {
    expect(dialSecOf(12, 80)).toBe(92);
    expect(dialSecOf(14, 0)).toBe(14);
  });

  it("빈 값·음수·숫자 아님은 0 으로", () => {
    expect(dialSecOf(null, 30)).toBe(30);
    expect(dialSecOf(undefined, undefined)).toBe(0);
    expect(dialSecOf(-5, Number.NaN)).toBe(0);
  });
});

describe("규칙 진입점에서 내보낸다", () => {
  it("rules/index 에 있다", () => {
    expect(rules.formatEndReasonCell).toBe(formatEndReasonCell);
    expect(rules.formatEndReasonDetail).toBe(formatEndReasonDetail);
    expect(rules.formatReasonSplit).toBe(formatReasonSplit);
    expect(rules.parseEndReasonFilter).toBe(parseEndReasonFilter);
    expect(rules.AUTOCALL_END_REASONS).toBe(AUTOCALL_END_REASONS);
  });
});
