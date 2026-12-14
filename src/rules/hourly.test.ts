import { describe, expect, it } from "vitest";
import { HOURLY_MIN_ACTIVE_SEC, activeWorkSec, computeHourlyRates, formatPerHour } from "./hourly";
import * as rules from "./index";

// 서울 시각 → 밀리초
const kst = (iso: string) => Date.parse(`${iso}+09:00`);

describe("activeWorkSec — 첫 통화 ~ 마지막 통화 끝에서 점심·쉬는 시간·휴가를 뺀 실근무 시간(초)", () => {
  it("서울 09:00~18:00 = 9시간 − 점심 1시간 − 쉬는 시간 20분 = 27600초", () => {
    // UTC 00:00~09:00 = 서울 09:00~18:00
    expect(activeWorkSec(Date.UTC(2026, 11, 14, 0, 0), Date.UTC(2026, 11, 14, 9, 0))).toBe(27600);
  });

  it("그 사람의 휴가 구간(서울 16:00~17:00)을 더 빼면 24000초", () => {
    const leave = [{ start: kst("2026-12-14T16:00:00"), end: kst("2026-12-14T17:00:00") }];
    expect(activeWorkSec(Date.UTC(2026, 11, 14, 0, 0), Date.UTC(2026, 11, 14, 9, 0), leave)).toBe(24000);
  });

  it("휴가가 점심과 겹친 만큼은 한 번만 뺀다", () => {
    // 서울 09:00~18:00, 휴가 11:30~13:30 → 점심 12:00~13:00 이 휴가 안이라 휴가 120분 + 쉬는 시간 20분만 빠진다
    const leave = [{ start: kst("2026-12-14T11:30:00"), end: kst("2026-12-14T13:30:00") }];
    expect(activeWorkSec(kst("2026-12-14T09:00:00"), kst("2026-12-14T18:00:00"), leave)).toBe(9 * 3600 - 120 * 60 - 20 * 60);
  });

  it("거꾸로 된 시각·같은 시각·숫자가 아니면 0", () => {
    expect(activeWorkSec(kst("2026-12-14T18:00:00"), kst("2026-12-14T09:00:00"))).toBe(0);
    expect(activeWorkSec(kst("2026-12-14T10:00:00"), kst("2026-12-14T10:00:00"))).toBe(0);
    expect(activeWorkSec(Number.NaN, kst("2026-12-14T10:00:00"))).toBe(0);
    expect(activeWorkSec(kst("2026-12-14T10:00:00"), Number.NaN)).toBe(0);
  });

  it("통화가 점심시간 안에서만 있었으면 0", () => {
    expect(activeWorkSec(kst("2026-12-14T12:10:00"), kst("2026-12-14T12:50:00"))).toBe(0);
  });

  it("점심·쉬는 시간과 안 겹치는 구간은 그대로(정수 초)", () => {
    expect(activeWorkSec(kst("2026-12-14T10:00:00"), kst("2026-12-14T10:30:00"))).toBe(1800);
    // 초 아래 값은 반올림해 정수로 돌려준다
    expect(activeWorkSec(kst("2026-12-14T10:00:00"), kst("2026-12-14T10:00:01") + 400)).toBe(1);
  });
});

describe("computeHourlyRates — 건수 ÷ 실근무 시간(시), 소수 1자리", () => {
  const counts = { calls: 50, connectedCalls: 20, notConnected: 25, machineCalls: 5 };

  it("실근무 30분(1800초) 미만이면 네 값 모두 null 이고 나눈 실근무 시간만 남는다", () => {
    expect(HOURLY_MIN_ACTIVE_SEC).toBe(1800);
    expect(computeHourlyRates(counts, 1799)).toEqual({
      activeSec: 1799,
      callsPerHour: null,
      connectedPerHour: null,
      notConnectedPerHour: null,
      machinePerHour: null,
    });
  });

  it("딱 30분(1800초)이면 값을 낸다 — 경계는 포함", () => {
    const r = computeHourlyRates({ calls: 10, connectedCalls: 4, notConnected: 5, machineCalls: 1 }, 1800);
    expect(r).toEqual({ activeSec: 1800, callsPerHour: 20, connectedPerHour: 8, notConnectedPerHour: 10, machinePerHour: 2 });
  });

  it("7200초(2시간)에 전화 50·연결 20·미연결 25·기계 5 → 시간당 25.0·10.0·12.5·2.5", () => {
    const r = computeHourlyRates(counts, 7200);
    expect(r).toEqual({ activeSec: 7200, callsPerHour: 25, connectedPerHour: 10, notConnectedPerHour: 12.5, machinePerHour: 2.5 });
    expect([r.callsPerHour, r.connectedPerHour, r.notConnectedPerHour, r.machinePerHour].map(formatPerHour)).toEqual(["25.0", "10.0", "12.5", "2.5"]);
  });

  it("소수 1자리로 반올림한다 — 3시간에 10건 = 3.3", () => {
    const r = computeHourlyRates({ calls: 10, connectedCalls: 10, notConnected: 0, machineCalls: 0 }, 3600 * 3);
    expect(r.callsPerHour).toBe(3.3);
    expect(r.connectedPerHour).toBe(3.3);
    expect(r.notConnectedPerHour).toBe(0);
  });

  it("실근무 시간이 음수·숫자 아님이면 0초로 보고 null", () => {
    for (const bad of [-100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(computeHourlyRates(counts, bad)).toEqual({
        activeSec: 0,
        callsPerHour: null,
        connectedPerHour: null,
        notConnectedPerHour: null,
        machinePerHour: null,
      });
    }
  });

  it("초 아래 값은 반올림해 activeSec 에 담는다", () => {
    expect(computeHourlyRates(counts, 7200.4).activeSec).toBe(7200);
  });

  it("건수가 음수면 0 으로 본다", () => {
    expect(computeHourlyRates({ calls: -5, connectedCalls: 0, notConnected: 0, machineCalls: 0 }, 3600).callsPerHour).toBe(0);
  });
});

describe("formatPerHour — 시간당 값 글자", () => {
  it("소수 1자리로 보인다", () => {
    expect(formatPerHour(3)).toBe("3.0");
    expect(formatPerHour(12.3)).toBe("12.3");
    expect(formatPerHour(0)).toBe("0.0");
    expect(formatPerHour(2.5)).toBe("2.5");
  });

  it("null·undefined·숫자 아님은 「-」", () => {
    expect(formatPerHour(null)).toBe("-");
    expect(formatPerHour(undefined)).toBe("-");
    expect(formatPerHour(Number.NaN)).toBe("-");
    expect(formatPerHour(Number.POSITIVE_INFINITY)).toBe("-");
  });
});

describe("규칙 진입점", () => {
  it("시간당 함수·상수를 서버에서도 불러 쓸 수 있게 내보낸다", () => {
    expect(rules.activeWorkSec).toBe(activeWorkSec);
    expect(rules.computeHourlyRates).toBe(computeHourlyRates);
    expect(rules.formatPerHour).toBe(formatPerHour);
    expect(rules.HOURLY_MIN_ACTIVE_SEC).toBe(HOURLY_MIN_ACTIVE_SEC);
  });
});
