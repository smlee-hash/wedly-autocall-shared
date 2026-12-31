// ERP 새 「전화하기」 화면(slots.DialWorkspace)이 꾸러미 화면에서 받는 값과 손잡이.
// 걸기·멈춤·이어 걸기·저장 상태는 꾸러미가 그대로 갖고, 갈아 끼운 부품은 이 형식만 보고 그린다.
import type { CallVisitTimesView } from "./call-visit-times";
import type { buildRegionBadge, CallWindowTarget, NextWait } from "./primary-autocall-view";
import type { ScheduleValidator } from "./schedule-validation";
import type { SkipFold } from "./skip-fold";
import type { EngineState, ExternalPrimaryRow, ExternalPrimaryRowDetail, ExternalPrimaryRowsData } from "./types";
import type { ResultDraft, ResultSubmitPayload, ResultSubmitReply } from "./use-result-form";

/** 가운데 칸이 그릴 단계 — 통화 전 · 거는 중/통화 중 · 결과 고르기 · 다음 번호를 기다림 */
export type DialStage = "idle" | "calling" | "result" | "waiting-next";

/** 화면에서 지금 보는 곳 — 세 칸 · 대상 전체 표 · 콜 통계 · 차단 번호 */
export type DialView = "dial" | "table" | "stats" | "blocked";

/** 지금 화면의 으뜸 단추가 무엇이고 누를 수 있는지(옛 제어 막대와 같은 규칙) */
export interface DialPrimaryButton {
  kind: "stop" | "redial" | "restart" | "start";
  disabled: boolean;
  /** 눌러서 처리하는 중(「멈추는 중…」·「준비 중…」·「시작 중…」) */
  busy: boolean;
}

/** 「통화 끝내기」가 할 일 — hangup: 업무폰 통화만 끊음(이어 걸기 유지) · stop: 오토콜 멈춤 · none: 여기서는 끊을 수 없음 */
export type DialEndCallMode = "hangup" | "stop" | "none";

export interface DialWorkspaceContext {
  /** 지금 보는 곳 */
  view: DialView;
  /** 보는 곳을 바꾼다 — 세 칸으로 돌아오면 목록을 1쪽·검색 없음으로 되돌린다 */
  openView: (view: DialView) => void;

  /** 엔진 상태(통화·결과 대기·오늘 숫자·업무폰·연동). 처음 읽기 전에는 null */
  engine: EngineState | null;
  /** 엔진 상태를 마지막으로 읽지 못한 까닭 — 읽히면 빈 글 */
  engineError: string;
  /** 관리자가 ERP 에서 연동을 꺼서 걸 수 없다 */
  disabledByAdmin: boolean;
  /** 지정 DB 만 거는 담당자인지 — 화면 낱말(1차 DB/지정 DB)이 달라진다 */
  uploadList: boolean;

  /** 대상 목록(지금 쪽) — 처음 읽기 전에는 null */
  rowsData: ExternalPrimaryRowsData | null;
  /** 목록을 읽는 중(사람이 누른 읽기만) */
  rowsLoading: boolean;
  /** 목록을 읽지 못한 까닭 — 읽히면 빈 글 */
  rowsError: string;
  /** 엔진 상태와 목록을 다시 읽고, 읽히면 알린다 */
  refresh: () => void;
  /** 대상 목록의 다른 쪽을 읽는다(「더 보기」) — 실패하면 null */
  loadRowsPage: (page: number) => Promise<ExternalPrimaryRowsData | null>;
  /** 한 건 상세를 읽는다(통화 전 미리 보기) — 실패하면 null */
  loadRow: (entryId: string) => Promise<ExternalPrimaryRowDetail | null>;

  /** 지금 단계 */
  stage: DialStage;
  /** 지금 통화(거는 중·통화 중·결과 대기) — 없으면 null */
  call: CallWindowTarget | null;
  /** call 업체의 한 건 상세(읽기 전에는 목록 줄) — 없으면 null */
  callRow: ExternalPrimaryRow | ExternalPrimaryRowDetail | null;
  /** call 업체의 한 건 상세를 끝내 읽지 못했다 */
  callDetailFailed: boolean;

  /** 으뜸 단추 */
  primaryButton: DialPrimaryButton;
  /** 걸 수 없는 까닭 한 줄 — 막히지 않았으면 빈 글 */
  startReason: string;
  /** 저장 뒤 다음 번호를 기다리는 까닭 — call(통화가 끝나길)·notice(지역·시간 안내 확인)·dial(거는 중) */
  nextWait: NextWait;
  /** 「전화 걸기」 — 지역·시간 안내가 있으면 그 창이 먼저 뜬다 */
  start: () => void;
  /** 「오토콜 멈춤」 */
  stop: () => void;
  /** 빨간 「통화 끝내기」가 할 일 */
  endCallMode: DialEndCallMode;
  /** 빨간 「통화 끝내기」 */
  endCall: () => void;
  /** 통화를 끊는 요청을 보내는 중 */
  endingCall: boolean;
  /** 「처음부터 다시 걸기」 확인 창(오늘 건 번호 포함) */
  openRedial: () => void;
  /** 한 바퀴 끝 알림 창 */
  openRound: () => void;

  /** 통화 결과 저장(결과 대기 통화) */
  submitResult: (payload: ResultSubmitPayload) => Promise<ResultSubmitReply>;
  /** 저장 전 날짜·시간 검사기(NO.874) */
  validatorFor: (companyName: string) => ScheduleValidator;
  /** 지금 통화에 적어 둔 것 읽기 */
  getDraft: () => ResultDraft | null;
  /** 지금 통화에 적은 것 남기기 — 창을 옮겨 다녀도 남는다 */
  onDraftChange: (draft: ResultDraft) => void;
  /** 「고객 지역」·「방문 가능 시간」 */
  visitTimes: CallVisitTimesView;
  /** 울리는 중 「결번 — 저장하고 다음 번호」 */
  markDeadNumber: (attemptId: string) => Promise<boolean>;

  /** 업무폰 연결·해제 창(연결 전이면 번호 발급) — 앱이 연결 기능을 끄면 null */
  openDevice: (() => void) | null;
  /** 업무폰 연결 번호를 만드는 중 */
  pairing: boolean;
  /** 오늘 통화 내역 창 */
  openTodayCalls: () => void;
  /** 업무폰 앱 받기 주소 — 기능을 끄면 빈 글 */
  appDownloadHref: string;
  /** 접근 권한 설정 창 — 창을 넘긴 앱의 최고 관리자에게만 */
  openAccess: (() => void) | null;
  /** 업체 상세 서랍 */
  openDetail: (entryId: string) => void;
  /** 방문 직접 접수 창 */
  openDirectVisit: (row: ExternalPrimaryRow) => void;

  /** 지금 거는 지역 안내 — 없으면 null */
  regionBadge: ReturnType<typeof buildRegionBadge>;
  /** 섭외 지역·시간 안내 — 안내가 없으면(연동 꺼짐·옛 ERP) null */
  timeNotice: { count: number; deferred: boolean; open: () => void } | null;
  /** 「빠지는 번호」 — 오토콜이 도는 동안은 null */
  skipFold: SkipFold | null;
  /** 가장 최근에 멈춘 까닭 — 도는 중이거나 결과 대기면 빈 글 */
  lastStopText: string;
  /** 오늘 방문접수 건수(직접 접수 포함) */
  todayVisits: number;
}

/** 새 「전화하기」 화면의 결과 낱말 — 저장 값은 그대로 두고 보이는 말만 바꾼다(승인 시안) */
const DIAL_RESULT_LABEL: Record<string, string> = { 재통화: "다시 전화", 부재: "못 받음" };

export function dialResultLabel(result: string): string {
  return DIAL_RESULT_LABEL[result] ?? result;
}

/** 새 화면의 저장 알림 — 「{업체}: 「{결과}」로 남겼습니다」 */
export function buildDialResultToast(companyName: string, result: string): string {
  return `${companyName}: 「${dialResultLabel(result)}」로 남겼습니다`;
}

export function dialStage(call: CallWindowTarget | null, waitingNext: boolean): DialStage {
  if (call) return call.phase === "result" ? "result" : "calling";
  return waitingNext ? "waiting-next" : "idle";
}

/** 옛 제어 막대의 네 단추(멈춤·다시 걸기·처음부터 다시 걸기·시작)와 막는 조건을 그대로 옮긴 것 */
export function dialPrimaryButton(state: {
  barAction: "stop" | "restart" | "start";
  redialOffered: boolean;
  busyAction: string;
  deviceOnline: boolean;
  hasCurrentCall: boolean;
  callable: number;
  filterEnabled: boolean;
  disabledByAdmin: boolean;
}): DialPrimaryButton {
  const { busyAction } = state;
  if (state.barAction === "stop") {
    return { kind: "stop", disabled: busyAction === "stop", busy: busyAction === "stop" };
  }
  const startBlocked =
    busyAction === "start" || !state.deviceOnline || state.hasCurrentCall || !state.filterEnabled || state.disabledByAdmin;
  if (state.redialOffered) {
    return {
      kind: "redial",
      disabled: startBlocked || busyAction === "round",
      busy: busyAction === "round" || busyAction === "start",
    };
  }
  if (state.barAction === "restart") {
    return { kind: "restart", disabled: busyAction === "round" || !state.deviceOnline, busy: busyAction === "round" };
  }
  return { kind: "start", disabled: startBlocked || state.callable === 0, busy: busyAction === "start" };
}

/**
 * 서버의 멈춤 통로는 받은 통화(실행 connected)를 「받음」으로 닫고, 업무폰은 다음 물음에서 그 통화를 끊는다.
 * 아직 받지 않은 통화는 멈춤 말고 끊을 길이 없어 오토콜 멈춤과 같다.
 */
export function dialEndCallMode(
  call: CallWindowTarget | null,
  runStatus: string | undefined,
  barAction: "stop" | "restart" | "start",
): DialEndCallMode {
  if (!call || call.phase !== "calling") return "none";
  if (call.connected) return runStatus === "connected" ? "hangup" : "none";
  return barAction === "stop" ? "stop" : "none";
}
