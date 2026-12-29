// NO.775 업무폰 오토콜 — 공용 규칙 시험(ERP rules.test.ts 에서 이 꾸러미가 가진 함수·상수를 다루는 시험만 옮겼다, 기대값 그대로).
// 결과 이름·거는 시간 고르기 칸·연결 번호 모양·빼기 까닭 이름표·앱 판·메모 길이.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import * as rulesModule from "./rules";
import * as rulesIndex from "./index";
import {
  AUTOCALL_STAFF_RESULTS,
  AUTOCALL_NO_ANSWER_RESULT,
  AUTOCALL_ACCEPTED_RESULTS,
  AUTOCALL_EDITABLE_RESULTS,
  AUTOCALL_MACHINE_RESULT,
  AUTOCALL_VISIT_PLANNED_RESULT,
  EXCLUSION_DISPLAY_ORDER,
  EXCLUSION_LABELS,
  EXCLUSION_ORDER,
  HOUR_PRESETS,
  PAIRING_CODE_LENGTH,
  ROUND_DONE_STOP_REASON,
  RETRY_GAP_CHOICES,
  REDIAL_CHOICES,
  RETRY_MAX_CHOICES,
  RING_TIMEOUT_CHOICES,
  formatPairingCode,
  isAcceptedResult,
  isEditableResult,
  isOutdatedApp,
  MIN_APP_VERSION_LABEL,
  OUTDATED_APP_MESSAGE,
  isStaffResult,
  MEMO_MAX_LENGTH,
  resultBadgeVariant,
  rulesKeyOf,
  type AutocallSettings,
} from "./rules";

describe("설정 고르기 칸", () => {
  it("거는 시간은 평일 09~19·10~18 두 가지", () => {
    expect(HOUR_PRESETS).toEqual([
      { start: "09:00", end: "19:00" },
      { start: "10:00", end: "18:00" },
    ]);
  });

  it("끊는 시간·다시 걸기 횟수·간격은 화면 고르기 칸의 값만 있다", () => {
    expect(RING_TIMEOUT_CHOICES).toEqual([20, 25, 30, 35, 40, 45, 50]);
    expect(RETRY_MAX_CHOICES).toEqual([0, 1, 2, 3]);
    expect(RETRY_GAP_CHOICES).toEqual([1, 2, 3]);
  });

  it("통화한 번호 쉬는 기간(0.6.0)은 없어졌다 — 고르기 칸 값·기본값을 내보내지 않는다", () => {
    for (const mod of [rulesModule, rulesIndex]) {
      expect(mod).not.toHaveProperty("COOLDOWN_DAYS_CHOICES");
      expect(mod).not.toHaveProperty("DEFAULT_COOLDOWN_DAYS");
    }
  });
});

describe("업무폰 연결 번호", () => {
  it("연결 번호는 8자리", () => {
    expect(PAIRING_CODE_LENGTH).toBe(8);
  });

  it("화면에는 4-4 로 나눠 보인다", () => {
    expect(formatPairingCode("M4K7Q2XP")).toBe("M4K7-Q2XP");
  });
});

describe("결과 이름", () => {
  it("직원이 고르는 결과는 여덟 단추(NO.812 「방문접수」는 가망 다음, 0.9.14 NO.975 「기계 응답」은 맨 뒤), 안 받은 번호는 「부재」", () => {
    expect(AUTOCALL_STAFF_RESULTS).toEqual(["가망", "방문접수", "재통화", "보류", "관심 없음", "수신거부", "결번", "기계 응답"]);
    expect(AUTOCALL_NO_ANSWER_RESULT).toBe("부재");
  });

  it("직원 결과만 받는다 — 「부재」는 서버가 스스로 적는 값이라 직원이 보낼 수 없다", () => {
    for (const r of AUTOCALL_STAFF_RESULTS) expect(isStaffResult(r)).toBe(true);
    expect(isStaffResult("부재")).toBe(false);
    expect(isStaffResult(" 가망")).toBe(false);
    expect(isStaffResult(undefined)).toBe(false);
  });

  it("「기계 응답」은 이름이 하나 정해져 있고 직원 결과로 받는다(0.9.14)", () => {
    expect(AUTOCALL_MACHINE_RESULT).toBe("기계 응답");
    expect(isStaffResult("기계 응답")).toBe(true);
    expect(isStaffResult("기계응답")).toBe(false);
    expect(isAcceptedResult("기계 응답")).toBe(true);
  });

  it("결과 딱지 점 색 — 가망·방문접수·재통화 초록, 수신거부·결번 빨강, 부재 점 없음, 나머지 노랑(시안)", () => {
    expect(resultBadgeVariant("가망")).toBe("green");
    expect(resultBadgeVariant("방문접수")).toBe("green");
    expect(resultBadgeVariant("재통화")).toBe("green");
    expect(resultBadgeVariant("수신거부")).toBe("red");
    expect(resultBadgeVariant("결번")).toBe("red");
    expect(resultBadgeVariant("부재")).toBe("default");
    expect(resultBadgeVariant("보류")).toBe("yellow");
    expect(resultBadgeVariant("관심 없음")).toBe("yellow");
  });

  it("딱지 색 — 기계 응답은 보라(0.9.14), 다른 결과 색과 겹치지 않는다", () => {
    expect(resultBadgeVariant("기계 응답")).toBe("purple");
    const others = [...AUTOCALL_STAFF_RESULTS, "방문예정", "부재"].filter((r) => r !== "기계 응답");
    for (const r of others) expect(resultBadgeVariant(r)).not.toBe("purple");
  });
});

describe("결과 이름 — 저장된 결과 고치기(0.9.14, NO.975)", () => {
  it("녹음 목록에서 고칠 수 있는 결과는 가망·재통화·보류·관심 없음·기계 응답 다섯", () => {
    expect(AUTOCALL_EDITABLE_RESULTS).toEqual(["가망", "재통화", "보류", "관심 없음", "기계 응답"]);
    for (const r of AUTOCALL_EDITABLE_RESULTS) {
      expect(isEditableResult(r)).toBe(true);
      expect(isStaffResult(r)).toBe(true); // 고칠 수 있는 결과는 모두 직원 결과 안에 있다
    }
  });

  it("다른 곳에 영향을 주는 결과·모르는 값은 거짓 — 방문접수·수신거부·결번·부재·방문예정·null", () => {
    for (const r of ["방문접수", "수신거부", "결번", "부재", "방문예정"]) expect(isEditableResult(r)).toBe(false);
    for (const v of [null, undefined, "", " 가망", "기계응답", 1, {}]) expect(isEditableResult(v)).toBe(false);
  });
});

describe("결과 이름 — 하이브 오토콜 DB 의 「방문예정」(0.7.0)", () => {
  it("방문예정은 이름이 하나 정해져 있다", () => {
    expect(AUTOCALL_VISIT_PLANNED_RESULT).toBe("방문예정");
  });

  it("서버가 받는 결과 전체 = 직원 결과 여덟 + 방문예정(맨 뒤)", () => {
    expect(AUTOCALL_ACCEPTED_RESULTS).toEqual([...AUTOCALL_STAFF_RESULTS, "방문예정"]);
  });

  it("받는 결과만 참 — 방문예정·직원 결과는 참, 「부재」·앞뒤 빈칸·모르는 값은 거짓", () => {
    for (const r of AUTOCALL_ACCEPTED_RESULTS) expect(isAcceptedResult(r)).toBe(true);
    expect(isAcceptedResult("방문예정")).toBe(true);
    expect(isAcceptedResult("가망")).toBe(true);
    expect(isAcceptedResult("부재")).toBe(false);
    expect(isAcceptedResult(" 방문예정")).toBe(false);
    expect(isAcceptedResult("방문 예정")).toBe(false);
    expect(isAcceptedResult("")).toBe(false);
    expect(isAcceptedResult(undefined)).toBe(false);
    expect(isAcceptedResult(null)).toBe(false);
    expect(isAcceptedResult(1)).toBe(false);
  });

  it("직원 결과 목록·판정 — 방문예정은 단추에 없고, 0.9.14 에서 맨 뒤에 기계 응답이 늘었다", () => {
    expect(AUTOCALL_STAFF_RESULTS).toEqual(["가망", "방문접수", "재통화", "보류", "관심 없음", "수신거부", "결번", "기계 응답"]);
    expect(AUTOCALL_STAFF_RESULTS).not.toContain("방문예정");
    expect(isStaffResult("방문예정")).toBe(false);
  });

  it("딱지 색 — 방문예정은 파랑, 옛 결과 색은 그대로", () => {
    expect(resultBadgeVariant("방문예정")).toBe("blue");
    expect(resultBadgeVariant("방문접수")).toBe("green");
  });
});

describe("빼기 까닭 이름표", () => {
  it("까닭 순서와 화면 이름표가 정해져 있다", () => {
    expect(EXCLUSION_ORDER).toEqual(["invalid-phone", "refused", "dead-number", "contracted", "other-owner", "visit-refused", "no-refund", "looked-up", "status", "duplicate", "not-interested", "called-today", "retry-wait", "round-called"]);
    expect(EXCLUSION_LABELS).toEqual({
      "invalid-phone": "번호 없음·잘못된 번호",
      refused: "수신거부",
      "dead-number": "결번",
      contracted: "계약한 업체",
      "other-owner": "다른 담당·하이브 업체",
      "visit-refused": "방문거절·계약불가 업체",
      "no-refund": "환급금 없음 업체",
      "looked-up": "이미 조회한 업체",
      status: "진행상태로 빠짐",
      duplicate: "목록 안 같은 번호",
      "not-interested": "관심 없음",
      "called-today": "오늘 이미 건 번호",
      "retry-wait": "부재 다시 걸기 기다림",
      "round-called": "이번 바퀴에 이미 건 번호",
    });
    expect(EXCLUSION_DISPLAY_ORDER).toEqual(["round-called", "refused", "not-interested", "dead-number", "contracted", "other-owner", "visit-refused", "no-refund", "looked-up", "called-today", "retry-wait", "invalid-phone", "status", "duplicate"]);
    expect([...EXCLUSION_DISPLAY_ORDER].sort()).toEqual([...EXCLUSION_ORDER].sort());
  });

  it("「이번 바퀴에 이미 건 번호」(round-called)는 빼는 차례 맨 끝, 화면 차례 맨 앞 — 다른 까닭이 먼저 센다", () => {
    expect(EXCLUSION_ORDER[EXCLUSION_ORDER.length - 1]).toBe("round-called");
    expect(EXCLUSION_DISPLAY_ORDER[0]).toBe("round-called");
    expect(EXCLUSION_LABELS["round-called"]).toBe("이번 바퀴에 이미 건 번호");
  });

  it("「관심 없음」(not-interested)은 오늘·이번 바퀴 까닭보다 먼저 세고, 화면에서는 「수신거부」 바로 뒤 (NO.1068)", () => {
    expect(EXCLUSION_LABELS["not-interested"]).toBe("관심 없음");
    expect(EXCLUSION_ORDER.indexOf("not-interested")).toBeLessThan(EXCLUSION_ORDER.indexOf("called-today"));
    expect(EXCLUSION_ORDER.indexOf("not-interested")).toBeLessThan(EXCLUSION_ORDER.indexOf("round-called"));
    expect(EXCLUSION_DISPLAY_ORDER.indexOf("not-interested")).toBe(EXCLUSION_DISPLAY_ORDER.indexOf("refused") + 1);
  });

  it("기존 이력 까닭 셋(NO.1043)은 「다른 담당」 바로 뒤에 방문거절 → 환급금 없음 → 이미 조회 차례로 센다", () => {
    for (const order of [EXCLUSION_ORDER, EXCLUSION_DISPLAY_ORDER] as const) {
      const at = order.indexOf("other-owner");
      expect(order.slice(at + 1, at + 4)).toEqual(["visit-refused", "no-refund", "looked-up"]);
    }
  });

  it("한 바퀴 끝 멈춤 이유는 round-done", () => {
    expect(ROUND_DONE_STOP_REASON).toBe("round-done");
  });

  it("「통화한 번호 쉬는 기간」 까닭(recent-call)은 어느 차례에도 이름표에도 없다 — 「부재 다시 걸기 기다림」이 「오늘 이미 건 번호」 바로 뒤", () => {
    expect(EXCLUSION_ORDER).not.toContain("recent-call");
    expect(EXCLUSION_DISPLAY_ORDER).not.toContain("recent-call");
    expect(EXCLUSION_LABELS).not.toHaveProperty("recent-call");
    expect(EXCLUSION_ORDER.indexOf("retry-wait")).toBe(EXCLUSION_ORDER.indexOf("called-today") + 1);
    expect(EXCLUSION_DISPLAY_ORDER.indexOf("retry-wait")).toBe(EXCLUSION_DISPLAY_ORDER.indexOf("called-today") + 1);
  });
});

describe("함께 쓰는 기준 값", () => {
  it("앱 판이 1.3.0 보다 앞이면 옛 판 — 스스로 새 판을 받는 1.3.0 을 깔아야 오토콜을 시작한다", () => {
    for (const v of ["1.0.0", "0.9.9", "1.0.12", " 1.0.0 ", "1.1.0", "1.1.9", "1.2.0", "1.2.12", " 1.2.0 "]) expect(isOutdatedApp(v)).toBe(true);
    for (const v of ["1.3.0", "1.3.1", "1.10.0", "2.0.0", " 1.3.0 "]) expect(isOutdatedApp(v)).toBe(false);
    // 모르는 꼴은 막지 않는다
    for (const v of ["", "1.0", "1.0.0-beta", "새 판"]) expect(isOutdatedApp(v)).toBe(false);
    // 화면 안내와 서버 409 가 같은 글을 쓴다 — 판 글자가 기준과 어긋나지 않게
    expect(MIN_APP_VERSION_LABEL).toBe("1.3.0");
    expect(OUTDATED_APP_MESSAGE).toBe("업무폰 오토콜 앱을 새 판(1.3.0)으로 설치해야 오토콜을 시작할 수 있습니다");
  });
  it("메모는 2000자까지 — 결과 저장과 히스토리 한 줄이 같은 값을 쓴다", () => {
    expect(MEMO_MAX_LENGTH).toBe(2000);
  });
});

describe("규칙 열쇠(rulesKeyOf) — 걸 수 있는 번호 수에 영향을 주는 규칙 값만 담는다", () => {
  const BASE: AutocallSettings = {
    ringTimeoutSec: 25,
    retryMax: 2,
    retryGapDays: 1,
    hours: { start: "09:00", end: "19:00" },
    excludeStatuses: ["상담중", "계약완료"],
    targetFilters: [],
  };

  it("다시 걸기 횟수·간격·제외 진행상태 중 하나라도 다르면 다른 글자다", () => {
    const base = rulesKeyOf(BASE);
    expect(rulesKeyOf({ ...BASE, retryMax: 3 })).not.toBe(base);
    expect(rulesKeyOf({ ...BASE, retryGapDays: 2 })).not.toBe(base);
    expect(rulesKeyOf({ ...BASE, excludeStatuses: ["상담중"] })).not.toBe(base);
  });

  it("글자에는 다시 걸기 횟수·간격·제외 진행상태만 든다 — 쉬는 기간 칸은 없다", () => {
    expect(JSON.parse(rulesKeyOf(BASE))).toEqual([2, 1, ["상담중", "계약완료"].sort()]);
  });

  it("같은 값이면 설정 객체가 새로 와도 같은 글자다", () => {
    expect(rulesKeyOf({ ...BASE, excludeStatuses: [...BASE.excludeStatuses] })).toBe(rulesKeyOf(BASE));
  });

  it("제외 진행상태는 순서가 달라도 같은 값이면 같은 글자이고, 받은 배열의 순서는 바꾸지 않는다", () => {
    const reversed = ["계약완료", "상담중"];
    expect(rulesKeyOf({ ...BASE, excludeStatuses: reversed })).toBe(rulesKeyOf(BASE));
    expect(reversed).toEqual(["계약완료", "상담중"]);
  });

  it("울림 시간·거는 시간·대상 조건은 글자에 영향을 주지 않는다", () => {
    const other: AutocallSettings = {
      ...BASE,
      ringTimeoutSec: 50,
      hours: { start: "10:00", end: "18:00" },
      targetFilters: [{ field: "02상호명", operator: "contains", value: "병원" }],
    };
    expect(rulesKeyOf(other)).toBe(rulesKeyOf(BASE));
  });
});

describe("NO.1090 오늘 건 번호 다시 걸기 횟수", () => {
  const BASE: AutocallSettings = {
    ringTimeoutSec: 25,
    retryMax: 2,
    retryGapDays: 1,
    hours: { start: "09:00", end: "19:00" },
    excludeStatuses: [],
    targetFilters: [],
  };

  it("고를 수 있는 값은 안 함·1·2·3번이다", () => {
    expect(REDIAL_CHOICES).toEqual([0, 1, 2, 3]);
  });

  it("다시 걸기 횟수가 있으면 열쇠에 넣어 저장 뒤 화면이 수를 다시 읽고, 없는 설정(하이브)은 열쇠가 그대로다", () => {
    expect(JSON.parse(rulesKeyOf(BASE))).toEqual([2, 1, []]);
    expect(rulesKeyOf({ ...BASE, redialPerDay: 1 })).not.toBe(rulesKeyOf(BASE));
    expect(rulesKeyOf({ ...BASE, redialPerDay: 1 })).not.toBe(rulesKeyOf({ ...BASE, redialPerDay: 2 }));
  });
});

/** rules 폴더가 불러오면 안 되는 주소. 고정 입구(`design`)의 부품은 화면 전용이라 `import type` 만 받는다. */
function disallowedImports(src: string): string[] {
  return [...src.matchAll(/(import|export)\s+(type\s)?[^"';]*?from\s+"([^"]+)"/g)]
    .filter(([, , typeOnly, spec]) => {
      if (spec === "@wedly/ui-shared" || spec.startsWith("./")) return false;
      return !(typeOnly && /^@wedly\/ui-shared\/design(?:\/[a-z0-9-]+)*$/.test(spec));
    })
    .map(([, , , spec]) => spec);
}

describe("rules 는 화면에서도 서버에서도 불러 쓴다 — 서버 전용·화면 전용 모듈을 들이지 않는다", () => {
  it("crypto·prisma·next 서버 모듈을 불러오지 않는다", () => {
    const src = readFileSync(path.join(__dirname, "rules.ts"), "utf8");
    const imports = [...src.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    for (const bad of ["crypto", "node:crypto", "@/lib/prisma", "server-only", "next/headers"]) {
      expect(imports, `rules.ts 가 ${bad} 를 불러온다`).not.toContain(bad);
    }
  });

  it("rules.ts·types.ts 는 「use client」·React·next 를 쓰지 않고 가져오기는 ui-shared 타입과 안쪽 파일뿐이다", () => {
    for (const file of ["rules.ts", "types.ts", "index.ts"]) {
      const src = readFileSync(path.join(__dirname, file), "utf8");
      // 줄 맨 앞의 지시문만 본다 — 머리 주석에 적힌 글자는 세지 않는다
      expect(src, `${file} 에 use client 가 있다`).not.toMatch(/^\s*["']use client["']/m);
      expect(disallowedImports(src), `${file} 가 쓰면 안 되는 모듈을 불러온다`).toEqual([]);
    }
  });

  it("디자인 고정 입구는 타입만 받고 키트 내부 폴더는 막는다", () => {
    expect(disallowedImports('import type { ColumnDef } from "@wedly/ui-shared/design/data-table";')).toEqual([]);
    expect(disallowedImports('import type { FilterCondition } from "@wedly/ui-shared";\nexport * from "./types";')).toEqual([]);
    for (const bad of [
      'import { Button } from "@wedly/ui-shared/design/button";',
      'import { type ColumnDef, DataTable } from "@wedly/ui-shared/design/data-table";',
      'import type { ButtonProps } from "@wedly/ui-shared/boardui/button";',
      'import type { ButtonProps } from "@wedly/ui-shared/sources/kit/button";',
      'import { useState } from "react";',
    ]) {
      expect(disallowedImports(bad), bad).toHaveLength(1);
    }
  });
});
