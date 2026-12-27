import { describe, expect, it } from "vitest";
import {
  AUTOCALL_ENDED_BY,
  ENDED_BY_COLUMN_LABEL,
  ENDED_BY_LABEL,
  ENDED_BY_NONE,
  ENDED_BY_QUERY_KEY,
  SHORT_CALL_LABEL,
  SHORT_CALL_MAX_SEC,
  STAFF_HANGUP_COLUMN_LABEL,
  STAFF_HANGUP_FILTER_LABEL,
  STAFF_HANGUP_NOTE,
  formatEndedBy,
  isEndedBy,
  isShortCall,
  isStaffHangup,
} from "./ended-by";
import * as rules from "./index";

describe("종료 주체 값·이름(NO.976)", () => {
  it("값 넷 — ERP 서버가 통화 줄 endedBy 에 싣는 값", () => {
    expect([...AUTOCALL_ENDED_BY]).toEqual(["staff", "customer", "erp-stop", "unknown"]);
  });

  it("값마다 화면 글이 있다 — unknown 은 「—」", () => {
    expect(ENDED_BY_LABEL).toEqual({ staff: "영업자 선끊기", customer: "고객 종료", "erp-stop": "ERP 멈춤", unknown: "—" });
    expect(ENDED_BY_NONE).toBe("—");
  });

  it("칸·거르기·짧은 통화 글", () => {
    expect(ENDED_BY_COLUMN_LABEL).toBe("종료 주체");
    expect(STAFF_HANGUP_FILTER_LABEL).toBe("영업자 선끊기만 보기");
    expect(STAFF_HANGUP_COLUMN_LABEL).toBe("영업자 선끊기");
    expect(ENDED_BY_QUERY_KEY).toBe("endedBy");
    expect(SHORT_CALL_MAX_SEC).toBe(10);
    expect(SHORT_CALL_LABEL).toBe("짧은 통화");
    expect(STAFF_HANGUP_NOTE).toBe(
      "영업자 선끊기 = 연결된 통화 중 영업자가 먼저 끊은 통화 수(기계 응답 결과와 ERP 멈춤은 빼고, 종료 주체 기록이 없는 지난 통화·옛 앱 통화는 세지 않음)",
    );
  });

  it("isEndedBy — 아는 값만 참", () => {
    for (const v of AUTOCALL_ENDED_BY) expect(isEndedBy(v)).toBe(true);
    for (const v of ["", "STAFF", "hangup", null, undefined, 1]) expect(isEndedBy(v)).toBe(false);
  });

  it("formatEndedBy — 아는 값은 이름, 빈 값·모르는 값은 「—」", () => {
    expect(formatEndedBy("staff")).toBe("영업자 선끊기");
    expect(formatEndedBy("customer")).toBe("고객 종료");
    expect(formatEndedBy("erp-stop")).toBe("ERP 멈춤");
    expect(formatEndedBy("unknown")).toBe("—");
    expect(formatEndedBy("")).toBe("—");
    expect(formatEndedBy("other")).toBe("—");
    expect(formatEndedBy(null)).toBe("—");
    expect(formatEndedBy(undefined)).toBe("—");
  });
});

describe("isShortCall — endedBy 칸이 있는 줄만, 0초 이상 10초 이하", () => {
  it("0초·10초는 짧은 통화, 11초는 아니다", () => {
    expect(isShortCall("staff", 0)).toBe(true);
    expect(isShortCall("customer", 10)).toBe(true);
    expect(isShortCall("customer", 11)).toBe(false);
  });

  it("빈 글도 칸이 있는 줄이다(기록 없는 연결 통화)", () => {
    expect(isShortCall("", 5)).toBe(true);
  });

  it("칸이 없으면(미연결·업무폰 통화·기계 응답 결과·옛 서버) 거짓", () => {
    expect(isShortCall(undefined, 0)).toBe(false);
    expect(isShortCall(null, 5)).toBe(false);
  });

  it("통화 시간이 음수·빈 값·유한하지 않으면 거짓", () => {
    expect(isShortCall("staff", -1)).toBe(false);
    expect(isShortCall("staff", null)).toBe(false);
    expect(isShortCall("staff", undefined)).toBe(false);
    expect(isShortCall("staff", Number.NaN)).toBe(false);
    expect(isShortCall("staff", Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe("isStaffHangup — ERP 통계·목록 거르기가 같이 쓴다", () => {
  it("staff 이고 기계 응답이 아닐 때만 참", () => {
    expect(isStaffHangup("staff", false)).toBe(true);
    expect(isStaffHangup("staff", true)).toBe(false);
    for (const v of ["customer", "erp-stop", "unknown", "", null, undefined]) expect(isStaffHangup(v, false)).toBe(false);
  });
});

describe("규칙 진입점", () => {
  it("\"@wedly/autocall-shared/rules\" 에서 그대로 쓴다", () => {
    expect(rules.AUTOCALL_ENDED_BY).toBe(AUTOCALL_ENDED_BY);
    expect(rules.ENDED_BY_LABEL).toBe(ENDED_BY_LABEL);
    expect(rules.ENDED_BY_NONE).toBe(ENDED_BY_NONE);
    expect(rules.ENDED_BY_COLUMN_LABEL).toBe(ENDED_BY_COLUMN_LABEL);
    expect(rules.STAFF_HANGUP_FILTER_LABEL).toBe(STAFF_HANGUP_FILTER_LABEL);
    expect(rules.STAFF_HANGUP_COLUMN_LABEL).toBe(STAFF_HANGUP_COLUMN_LABEL);
    expect(rules.ENDED_BY_QUERY_KEY).toBe(ENDED_BY_QUERY_KEY);
    expect(rules.SHORT_CALL_MAX_SEC).toBe(SHORT_CALL_MAX_SEC);
    expect(rules.SHORT_CALL_LABEL).toBe(SHORT_CALL_LABEL);
    expect(rules.STAFF_HANGUP_NOTE).toBe(STAFF_HANGUP_NOTE);
    expect(rules.formatEndedBy).toBe(formatEndedBy);
    expect(rules.isEndedBy).toBe(isEndedBy);
    expect(rules.isShortCall).toBe(isShortCall);
    expect(rules.isStaffHangup).toBe(isStaffHangup);
  });
});
