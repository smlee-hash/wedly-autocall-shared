// NO.1014 오토콜 응대 코칭 — 서버 통로(ERP /api/autocall/coaching/*·일루아 중계)와 화면이 함께 쓰는 줄 모양.
// 2026-12-17 대표 결정(노션 9절): 통화 뒤 팝업·「분석 중」·칩은 없다. 분석은 서버가 뒤에서 하고 결과는 「반론 응대 모음」 탭(유형별 응대 · 내 통화 코칭)에서만 본다.
// 화면 부품이 없는 경로라 서버가 `@wedly/autocall-shared/coaching/types` 로 가져와도 번들이 무거워지지 않는다.
// 계산 규칙(순위·응대 고르기·모음 거르기·카드 상태)은 같은 폴더의 coaching-view.ts 가 정한다.

/** 반론 유형 — ERP 기존 통화 학습 사례(CallStudyCase) 분류 6개와 같은 열쇠. */
export const OBJECTION_KINDS = ["price", "trust", "timing", "fit", "decision", "other"] as const;
export type ObjectionKind = (typeof OBJECTION_KINDS)[number];

/** 화면에 쓰는 유형 이름(시안 「반론 응대 모음」 왼쪽 열 글자 그대로). */
export const OBJECTION_KIND_LABEL: Record<ObjectionKind, string> = {
  price: "비용 · 수수료",
  trust: "신뢰 · 번호 출처",
  timing: "시기 · 지금 바빠요",
  fit: "적합성 · 우리는 해당 없음",
  decision: "결정 · 상의 후 연락",
  other: "그 밖",
};

/**
 * 한 통화 분석의 상태(서버 안에서만 쓴다 — 화면에는 내보내지 않는다).
 *  · queued/running: 분석 중.
 *  · done: 끝남 — 반론이 1개 이상이면 「내 통화 코칭」 목록에 오른다.
 *  · no_speech: 고객 말이 없어 분석하지 않음.
 *  · failed: 분석 실패 — 같은 통화는 다시 부르지 않는다.
 *  · skipped_budget: 이번 달 분석 한도에 닿아 건너뜀.
 */
export type CoachStatus = "queued" | "running" | "done" | "no_speech" | "failed" | "skipped_budget";

/** 분석 단계(서버 기록용) — 녹음 올라옴 / 고객 말 받아 적는 중 / 반론 찾기 / 우수 응대 고르기. */
export const COACH_STAGES = ["uploaded", "transcribing", "finding", "picking"] as const;
export type CoachStage = (typeof COACH_STAGES)[number];

/** 우수 응대 하나(모음·코칭 카드에 같은 모양으로 쓴다). 고객 이름·전화·상호는 서버가 이미 「○○」로 가렸다. */
export interface CoachExample {
  id: string;
  kind: ObjectionKind;
  /** 이 응대가 받은 고객 말(가림 처리됨) */
  customerQuote: string;
  /** 우수 응대자가 한 말(가림 처리됨) */
  replyText: string;
  /** replyText 안에서 강조할 조각들(시안 <mark>) — replyText 에 그대로 들어 있는 글자만 */
  highlights: string[];
  staffUserId: string;
  staffName: string;
  /** 모음을 만든 날의 직원 순위(1부터) */
  staffRank: number;
  /** 0~1 — 방문접수 ÷ 연결 통화 */
  visitRate: number;
  /** 0~1 — 조회완료 ÷ 방문접수 */
  lookupRate: number;
  /** 「이 통화 결과」 알약들, 앞에서 뒤로(예: ["방문접수", "조회완료"], ["재통화", "방문접수"]) */
  outcomes: string[];
  /** 듣기 조각 길이(초). 조각이 없으면 null — 듣기 단추를 숨긴다 */
  clipSec: number | null;
}

/** 이 통화에서 나온 반론 하나 */
export interface CoachObjection {
  kind: ObjectionKind;
  /** 고객이 한 말(가림 처리됨) */
  quote: string;
  /** 통화 몇 초에 나왔나 */
  atSec: number;
  /** 짧은 맥락(예: 「인사 직후」) — 화면에 「통화 N초 · 맥락」으로 쓴다 */
  context: string;
  /** 내 응대(가림 처리됨). 응대가 없었으면 빈 글자 */
  myReply: string;
  /** 차이 한 줄(60자 안팎). 비교할 우수 응대가 없으면 빈 글자 */
  gapLine: string;
  /** 이 반론에 붙일 우수 응대 1~2개 — 본인 응대는 빼고 다음 순위로 채웠다 */
  examples: CoachExample[];
}

/** 「내 통화 코칭」 한 줄 — 분석이 끝나고 반론이 1개 이상 나온 내 통화 */
export interface CoachCall {
  attemptId: string;
  /** 상호(가림 처리됨, 예: 「한빛○○상사」). 모르면 빈 글자 */
  companyLabel: string;
  /** 통화 길이(초) */
  talkSec: number;
  /** 결과를 저장한 시각(ISO) */
  savedAt: string;
  /** 1개 이상 */
  objections: CoachObjection[];
  /** 이 통화의 저장된 결과 이름(예: 「방문접수」). 모르면 null */
  outcomeLabel: string | null;
  /** 내가 누른 도움 표시 — 우수 응대 id → 표시 */
  feedback: Record<string, CoachVote>;
}

export type CoachVote = "helpful" | "not_fit";

/** GET my-calls — 최근 30일 · 반론이 나온 내 통화 · 최근 순 · 최대 50개. 새 결과 알림·숫자 표시는 없다(탭을 열 때 읽는다). */
export interface MyCoachCalls {
  calls: CoachCall[];
}

/** 반론 응대 모음의 유형 하나 */
export interface ObjectionLibraryKind {
  kind: ObjectionKind;
  /** 최근 30일 이 유형 반론이 나온 횟수 */
  count30d: number;
  /** 대표 고객 말(가장 자주·최근) — 카드 제목 */
  quote: string;
  /** 우수 응대 순위 순 최대 4개 — 화면이 본인 응대를 빼고 3개를 고르도록(pickExamples) 한 개를 더 준다 */
  examples: CoachExample[];
}

/** GET library */
export interface ObjectionLibrary {
  kinds: ObjectionLibraryKind[];
  /** 모음을 마지막으로 만든 시각(ISO). 아직 없으면 null */
  builtAt: string | null;
}

/** 관리자 설정 — 서버가 저장하고 하루 한 번 모음을 만들 때 쓴다. */
export interface CoachConfig {
  /** 방문접수 비중 0~100(10씩). 조회 비중은 100 - 이 값 */
  visitWeight: number;
  /** 기간(일) */
  periodDays: CoachPeriodDays;
  /** 순위에 넣을 최소 연결 통화 10~100(10씩) */
  minCalls: number;
  /** 함께 볼 직원 — ERP + 컨설턴트 앱 함께 / 앱별로 따로 */
  scope: CoachScope;
}

export const COACH_PERIOD_DAYS = [14, 30, 90] as const;
export type CoachPeriodDays = (typeof COACH_PERIOD_DAYS)[number];
export type CoachScope = "together" | "per-app";

export const DEFAULT_COACH_CONFIG: CoachConfig = { visitWeight: 50, periodDays: 30, minCalls: 30, scope: "together" };

export type CoachApp = "erp" | "illua";

export const COACH_APP_LABEL: Record<CoachApp, string> = { erp: "ERP", illua: "컨설턴트 앱" };

/** 직원 한 명의 기간 내 숫자(서버가 센다) */
export interface StaffCounts {
  userId: string;
  name: string;
  app: CoachApp;
  /** 연결 통화 수 */
  connected: number;
  /** 방문접수 수 */
  visits: number;
  /** 방문접수 가운데 조회완료 수 */
  lookups: number;
}

/** 순위표 한 줄(화면·서버 모두 coaching-view.rankStaff 로 만든다) */
export interface StaffRankRow extends StaffCounts {
  /** 0~1 */
  visitRate: number;
  /** 0~1 */
  lookupRate: number;
  /** 종합 점수(×100, 반올림 전). 순위 제외면 null */
  score: number | null;
  /** 1부터. 순위 제외면 null. 앱별로 따로면 앱 안에서의 순위 */
  rank: number | null;
  /** 코칭 문구를 가져오는 직원(상위 3명, 앱별로 따로면 앱마다 3명) */
  coaching: boolean;
}

/** GET settings(관리자만) */
export interface CoachingSettingsData {
  config: CoachConfig;
  /** 기간별 직원 숫자 — 기간을 바꾸면 화면이 다시 부르지 않고 바로 다시 계산한다 */
  stats: Record<`${CoachPeriodDays}`, StaffCounts[]>;
  budget: CoachBudgetState;
}

export interface CoachBudgetState {
  /** 한국 시각 달(YYYY-MM) */
  periodKey: string;
  capUsd: number;
  spentUsd: number;
  /** 한도에 닿아 새 분석을 멈췄다 */
  paused: boolean;
}

/** 앱이 정하는 주소 묶음 — 모듈 최상단 상수로 만들어 넘긴다(렌더마다 새로 만들지 않는다). */
export interface CoachingEndpoints {
  /** GET → MyCoachCalls */
  myCalls: string;
  /** POST { attemptId, exampleId, vote } */
  feedback: string;
  /** GET → ObjectionLibrary */
  library: string;
  /** 관리자만. GET → CoachingSettingsData, PUT { config: CoachConfig } → CoachingSettingsData */
  settings?: string;
  /** GET 듣기 조각(audio, Range) */
  clip: (exampleId: string) => string;
}
