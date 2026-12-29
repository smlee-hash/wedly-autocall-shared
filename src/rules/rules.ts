// NO.775 업무폰 오토콜 — 화면·서버가 같이 쓰는 순수 규칙(ERP rules.ts 에서 옮긴 것, 시험: rules.test.ts).
// 서버에서도 불러 쓰므로 "use client"·React·fetch·브라우저 전역·crypto·prisma·next 서버 모듈을 들이지 않는다.
import type { FilterCondition } from "@wedly/ui-shared";

// ── 결과 이름 ──

/**
 * 0.9.14 NO.975 「기계 응답」 — 받은 쪽이 사람이 아니라 자동 응답·음성 사서함인 통화.
 * 콜 통계에서는 실제 연결·연결률·실제 통화 시간·평균 통화·방문접수 전환율에서 빠지고, 영업자별 허비 시간으로 따로 셈한다.
 */
export const AUTOCALL_MACHINE_RESULT = "기계 응답" as const;

/** 직원이 결과 창에서 고르는 여덟 단추 — NO.812 「방문접수」는 가망 다음(DB CHECK 는 2026-11-25-autocall-result-visit.sql), 0.9.14 「기계 응답」은 맨 뒤. */
export const AUTOCALL_STAFF_RESULTS = ["가망", "방문접수", "재통화", "보류", "관심 없음", "수신거부", "결번", AUTOCALL_MACHINE_RESULT] as const;
export type AutocallStaffResult = (typeof AUTOCALL_STAFF_RESULTS)[number];
/** 안 받은 번호에 서버가 스스로 적는 결과 — 직원이 보낼 수 있는 값이 아니다. */
export const AUTOCALL_NO_ANSWER_RESULT = "부재";
export type AutocallResult = AutocallStaffResult | typeof AUTOCALL_NO_ANSWER_RESULT;

export function isStaffResult(v: unknown): v is AutocallStaffResult {
  return AUTOCALL_STAFF_RESULTS.some((r) => r === v);
}

/**
 * 0.7.0 하이브 「오토콜 DB」 결과 단추 「방문예정」 — 저장하면 정부지원금 컨설팅에 방문예정으로 등록된다.
 * ERP·일루아 결과 고르기 단추(AUTOCALL_STAFF_RESULTS)에는 없다 — 하이브 앱이 renderResult 로 직접 그린다.
 */
export const AUTOCALL_VISIT_PLANNED_RESULT = "방문예정";
/** 서버가 결과로 받는 값 전체 — 직원 결과 여덟 + 방문예정. 「부재」는 서버가 스스로 적는 값이라 들지 않는다. */
export const AUTOCALL_ACCEPTED_RESULTS = [...AUTOCALL_STAFF_RESULTS, AUTOCALL_VISIT_PLANNED_RESULT] as const;
export type AutocallAcceptedResult = (typeof AUTOCALL_ACCEPTED_RESULTS)[number];

export function isAcceptedResult(v: unknown): v is AutocallAcceptedResult {
  return AUTOCALL_ACCEPTED_RESULTS.some((r) => r === v);
}

/**
 * 0.9.14 이미 저장된 통화의 결과를 녹음 목록에서 고칠 때 오가는 결과 — 지금 결과와 새 결과가 둘 다 이 목록에 있어야 고칠 수 있다.
 * 방문접수·수신거부·결번·부재·방문예정은 다른 곳(방문 등록·번호 차단·다시 걸기 기록)에 영향을 줘서 여기서 고치지 못하게 막는다.
 * 화면은 이 목록으로 「수정」 단추의 고르기 칸을 채우고, 서버가 줄마다 「고칠 수 있음」(editable)을 정하는 데도 같은 목록을 쓴다.
 */
export const AUTOCALL_EDITABLE_RESULTS = ["가망", "재통화", "보류", "관심 없음", AUTOCALL_MACHINE_RESULT] as const;
export type AutocallEditableResult = (typeof AUTOCALL_EDITABLE_RESULTS)[number];

export function isEditableResult(v: unknown): v is AutocallEditableResult {
  return AUTOCALL_EDITABLE_RESULTS.some((r) => r === v);
}

// ── 설정 ──

export type HoursPreset = { start: string; end: string };
/** 관리자 화면 고르기 칸에 있는 거는 시간 — 평일만, 시작 포함·끝 제외. */
export const HOUR_PRESETS: readonly HoursPreset[] = [
  { start: "09:00", end: "19:00" },
  { start: "10:00", end: "18:00" },
];

export interface AutocallSettings {
  ringTimeoutSec: number;
  /** 첫 부재 뒤 다시 걸 차례로 앞당기는 횟수 — 넘으면 빼지 않고 다른 번호와 같이 건 지 오래된 순으로 돌아간다. */
  retryMax: number;
  /** 부재 뒤 다시 걸기까지 기다릴 날 수. */
  retryGapDays: number;
  /** NO.1090 「오늘 건 번호도 처음부터 다시 걸기」를 하루에 몇 번 허용하는지(0 = 안 함). 1차 DB(ERP·일루아) 설정에만 있다 — 없으면 그 앱에는 이 기능이 없다. */
  redialPerDay?: number;
  /** NO.1115 걸 번호를 다 걸면 버튼 없이 새 바퀴를 저절로 열지. redialPerDay 처럼 1차 DB 설정에만 있다 — 없으면 그 앱에는 이 기능이 없다. */
  autoRedial?: boolean;
  hours: HoursPreset;
  excludeStatuses: string[];
  /** NO.797 오토콜 대상 조건 — 1차 DB 화면 필터와 같은 꼴. 빈 목록이면 조건 없음(탭 안 모든 줄). */
  targetFilters: FilterCondition[];
}

// 화면 고르기 칸에 있는 값만 받는다 — 숫자 타입 정수만이라 글자 "25"·1.5 는 틀린 값이다.
export const RING_TIMEOUT_CHOICES: readonly number[] = [20, 25, 30, 35, 40, 45, 50];
export const RETRY_MAX_CHOICES: readonly number[] = [0, 1, 2, 3];
export const RETRY_GAP_CHOICES: readonly number[] = [1, 2, 3];
/** NO.1090 하루 「오늘 건 번호 다시 걸기」 허용 횟수 — 0 은 안 함. 같은 번호는 하루 1 + 이 값까지만 건다. */
export const REDIAL_CHOICES: readonly number[] = [0, 1, 2, 3];

/**
 * 걸 수 있는 번호 수에 영향을 주는 규칙 값만 담은 글자 — 다시 걸기 횟수·간격, 제외 진행상태.
 * 같은 값이면(설정 객체가 새로 와도, 제외 진행상태 순서만 달라도) 같은 글자라 「규칙이 바뀌었나」를 이 글자만 견줘 안다.
 * 울림 시간·거는 시간은 번호 수와 상관없어 넣지 않고, 대상 조건은 화면이 따로 열쇠로 본다.
 */
export function rulesKeyOf(s: Pick<AutocallSettings, "retryMax" | "retryGapDays" | "excludeStatuses" | "redialPerDay">): string {
  return JSON.stringify([s.retryMax, s.retryGapDays, [...s.excludeStatuses].sort(), ...(s.redialPerDay === undefined ? [] : [s.redialPerDay])]);
}

// ── 업무폰 연결 번호 ──

// 만드는 쪽(pairing-keys.ts)과 검사하는 쪽이 같은 값을 쓰게 여기 한 곳에만 둔다
export const PAIRING_CODE_LENGTH = 8;

/** 화면에는 4-4 로 나눠 보인다. */
export function formatPairingCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

// ── 후보 고르기 ──

/**
 * 먼저 걸린 까닭 하나만 센다 — 이 차례가 정본이다.
 * not-interested(0.9.37, NO.1068): 직원이 마지막으로 고른 통화 결과가 「관심 없음」인 번호 — 기간 없이 빼고, 결과가 다른 값으로 바뀌면 다시 걸 대상이다.
 *   내일이나 다음 바퀴에 다시 걸리는 번호로 보이지 않게 오늘·이번 바퀴 까닭보다 먼저 센다.
 * visit-refused·no-refund·looked-up(0.9.46, NO.1043): 같은 회사(연락처 또는 사업자번호)의 기존 이력 — 통합 협업의 방문거절·계약불가, 환급금 없음, 이미 조회·진행한 업체.
 *   셋 다 맞으면 더 구체적인 까닭(방문거절 → 환급금 없음 → 이미 조회)을 센다. 관리자 대상 조건과 상관없이 늘 뺀다.
 * round-called(0.8.0): 이번 바퀴(그 직원·그 필터의 바퀴 시작 뒤)에 오토콜로 이미 건 번호 — 다시 걸 차례인 부재 번호는 빼지 않는다. 맨 끝이라 다른 까닭이 먼저 센다.
 */
export const EXCLUSION_ORDER = ["invalid-phone", "refused", "dead-number", "contracted", "other-owner", "visit-refused", "no-refund", "looked-up", "status", "duplicate", "not-interested", "called-today", "retry-wait", "round-called"] as const;
export type ExclusionReason = (typeof EXCLUSION_ORDER)[number];
/** 화면에 까닭별 개수를 늘어놓는 차례 — 직원이 알아야 할 것(거절·계약·다른 담당)이 앞이다. */
export const EXCLUSION_DISPLAY_ORDER: readonly ExclusionReason[] = [
  "round-called",
  "refused",
  "not-interested",
  "dead-number",
  "contracted",
  "other-owner",
  "visit-refused",
  "no-refund",
  "looked-up",
  "called-today",
  "retry-wait",
  "invalid-phone",
  "status",
  "duplicate",
];
export const EXCLUSION_LABELS: Record<ExclusionReason, string> = {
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
};

/** 0.8.0 오토콜이 필터 안 번호를 한 번씩 다 걸어 멈춘 까닭 — 서버 lastStop.stopReason 값. 업무폰에는 옛 앱도 아는 "empty" 로 보낸다. */
export const ROUND_DONE_STOP_REASON = "round-done";

// ── 업무폰 앱 판 ──

/**
 * 오토콜을 시작할 수 있는 가장 낮은 업무폰 앱 판.
 * 1.1.0 부터 기본 전화 앱 자리를 삼성 「전화」에 두어 통화 녹음이 켜지고, 1.2.0 부터 방문접수 통화 녹음을 ERP 에 올리고,
 * 1.3.0 부터 새 판을 스스로 설치한다 — 그 앞 판은 녹음이 붙지 않고 새 판도 받지 못해 시작을 막는다(2026-12-03 대표님 「새로 설치 안하면 오토콜 안되게 해」).
 */
const MIN_APP_VERSION = [1, 3, 0] as const;

/** 화면·서버 안내에 쓰는 가장 낮은 판 글자(「1.3.0」). */
export const MIN_APP_VERSION_LABEL = MIN_APP_VERSION.join(".");

/** 옛 판 앱이라 시작을 막을 때 화면(시작 단추 아래)과 서버(409 APP_OUTDATED)가 같이 쓰는 글. */
export const OUTDATED_APP_MESSAGE = `업무폰 오토콜 앱을 새 판(${MIN_APP_VERSION_LABEL})으로 설치해야 오토콜을 시작할 수 있습니다`;

/** 앱 판이 가장 낮은 판(1.3.0)보다 앞이면 참 — 「1.2.3」 꼴이 아니거나 비었으면(모르는 판) 막지 않는다. 시작 막기·화면 안내가 같이 쓴다. */
export function isOutdatedApp(version: string): boolean {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!match) return false;
  for (let i = 0; i < MIN_APP_VERSION.length; i++) {
    const part = Number(match[i + 1]);
    if (part !== MIN_APP_VERSION[i]) return part < MIN_APP_VERSION[i];
  }
  return false;
}

// ── 1차 DB 히스토리 한 줄 ──

/** 결과 메모 길이 상한 — 결과 저장 검사와 히스토리 한 줄이 같은 값을 쓴다. */
export const MEMO_MAX_LENGTH = 2000;

/** 결과 딱지(흰 칩+색 점)의 점 색 — 가망·방문접수·재통화 초록, 방문예정 파랑, 수신거부·결번 빨강, 기계 응답 보라(0.9.14), 부재는 점 없음, 나머지 노랑. */
export function resultBadgeVariant(result: string): "green" | "blue" | "red" | "yellow" | "purple" | "default" {
  if (result === AUTOCALL_VISIT_PLANNED_RESULT) return "blue";
  if (result === AUTOCALL_MACHINE_RESULT) return "purple";
  if (result === "가망" || result === "방문접수" || result === "재통화") return "green";
  if (result === "수신거부" || result === "결번") return "red";
  if (result === AUTOCALL_NO_ANSWER_RESULT) return "default";
  return "yellow";
}
