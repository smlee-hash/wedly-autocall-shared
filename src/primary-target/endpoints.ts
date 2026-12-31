/**
 * 「1차 DB 오토콜」 화면이 **앱마다 다르게 받는 것**을 한자리에 모은 계약.
 *
 * 이 폴더의 부품 안에는 「어느 앱인지」를 묻는 코드가 한 줄도 없다. 통로 주소·앱에만 있는
 * 조각·앱마다 켜고 끄는 기능·앱마다 다른 글자는 전부 여기 정의한 네 묶음으로 **받는다**:
 *   · `PrimaryTargetEndpoints` — 부를 통로 주소(필수).
 *   · `PrimaryTargetSlots`     — 앱만 아는 조각을 끼워 넣는 자리(고르기 칸·접근 권한 창).
 *   · `PrimaryTargetFeatures`  — 앱마다 켜고 끄는 기능. 안 주면 모두 켠다(지금 일루아 앱 동작 그대로).
 *   · `PrimaryTargetTexts`     — 앱마다 다른 글자. 안 주면 지금 일루아 글자 그대로(`DEFAULT_PRIMARY_TARGET_TEXTS`).
 *
 * ★쓰는 쪽 주의: `endpoints`·`slots`·`features` 는 **모듈 최상단 상수**로 넘겨라.
 *  화면 안의 요청 함수는 처음 그릴 때의 값을 붙잡고(목록을 읽는 함수·검사기·시간 안내가 그렇다) 이후 다시 만들지
 *  않는다 — 그리는 자리에서 객체를 새로 만들면 나중에 바꾼 주소가 반영되지 않는다(앱이 도중에 주소를 바꿀 일은 없다는 전제).
 */
import type { ComponentType, ReactNode } from "react";
import type { AutocallSelect } from "../settings/types";
import type { DialWorkspaceContext } from "./dial-context";

export interface PrimaryTargetEndpoints {
  /** GET `?page&size&q`(기본 목록) · `?view=blocked&page&size&q`(수신거부·없는 번호 탭) */
  rows: string;
  /** GET(한 건 상세) · PATCH(필수 4칸 수정) — id 는 받은 그대로 넘어온다. 주소에 넣을 때의 인코딩은 이 함수가 한다. */
  row: (id: string) => string;
  /** POST — 목록·상세창에서 직접 방문접수 */
  rowVisit: (id: string) => string;
  /** POST — 상세창 메모 추가 */
  rowComments: (id: string) => string;
  /** GET `?from&to&userId` — 콜 통계 */
  stats: string;
  /**
   * 「영업자별 시간당 통화」 표 칸 순서(0.9.20) — GET 칸 순서·바꿀 권한 `{ success, data: { colOrder, version, canEdit } }` /
   * PUT `{ colOrder, baseVersion }`(200 `{ colOrder, version }` · 409 최신 순서 · 403 권한 없음). 없으면 기본 순서·끌 수 없음.
   */
  statsColOrder?: string;
  /** POST — 저장 전 날짜·시간 조건 검사 */
  scheduleCheck: string;
  /** GET — 오토콜 엔진 상태 */
  engineState: string;
  /** POST — 오토콜 시작 */
  engineRuns: string;
  /** POST — 도는 오토콜 멈춤 */
  engineStop: string;
  /** POST — 한 바퀴 처음부터 다시 걸기 */
  engineRound: string;
  /** POST — 통화 결과 저장 */
  engineAttemptResult: (attemptId: string) => string;
  /** POST(연결 번호 발급) · DELETE(업무폰 연결 해제) */
  enginePairing: string;
  /** 업무폰 앱 내려받기 — 이 주소로 바로 이동한다(window.location.href) */
  engineApp: string;
  /** POST `{ sig }` — 안내 확인·무장. 없으면 화면이 확인을 서버에 보내지 않는다 */
  engineNoticeAck?: string;
}

/**
 * 앱만 아는 조각을 끼워 넣는 자리. 안 넘기면 그 자리는 없는 것으로 그린다.
 */
export interface PrimaryTargetSlots {
  /**
   * 콜 통계 「전체 담당자」 고르기 칸. 앱의 고르기 칸(CustomSelect)을 그대로 넘긴다.
   * 안 넘기면 기본 `<select>` 를 쓴다.
   */
  Select?: AutocallSelect;
  /**
   * 최고 관리자의 「접근 권한 설정」 창. 안 넘기면 「접근 권한 설정」 단추를 그리지 않는다.
   * 화면은 단추를 눌러 열린 동안에만 이 함수를 부른다 — 저장이 끝나면 `onSaved`(창을 닫고 알림을 띄운다),
   * 그냥 닫으면 `onClose` 를 부른다. 그리는 중에 불리는 함수이므로 훅을 쓰지 말고 창 요소(`<AccessManageModal … />`)만 돌려준다.
   */
  accessManage?: (props: { onClose: () => void; onSaved: () => void }) => ReactNode;
  /**
   * 새 「전화하기」 화면(ERP). 넘기면 제목·탭 줄, 현황 4열, 제어 카드, 상태 띠, 통화 창 자리에 이 부품을 그린다 —
   * 걸기·멈춤·이어 걸기·저장 상태는 화면이 그대로 갖고 `ctx`(dial-context.ts)로 넘긴다. 안 넘기면 지금 화면 그대로.
   */
  DialWorkspace?: ComponentType<{ ctx: DialWorkspaceContext }>;
}

/**
 * 앱마다 켜고 끄는 기능. 값을 안 주면(undefined) 켠 것으로 본다 — 기본은 지금 일루아 앱의 동작 그대로.
 */
export interface PrimaryTargetFeatures {
  /** 업무폰 연결 칸(연결하기·연결됨·오프라인 딱지)과 연결 번호·연결 해제 창. 끄면 제어 막대에서 딱지를 그리지 않는다. */
  devicePairing?: boolean;
  /** 「업무폰 앱 받기」 단추와 연결 번호 창의 「안드로이드 앱 다운로드」 */
  appDownload?: boolean;
  /** 최고 관리자에게 보이는 「ERP 필터 설정 열기」 링크와 한 바퀴 끝 창 「새 필터 설정」의 새 탭 열기 */
  erpFilterLink?: boolean;
}

/**
 * 앱마다 다르게 보여야 하는 글자. 값을 안 주면(undefined) 기본 글자(`DEFAULT_PRIMARY_TARGET_TEXTS`)를 쓴다 —
 * 기본은 0.9.0 까지 화면에 박혀 있던 일루아 앱의 글자와 한 글자도 다르지 않다.
 * 화면은 그릴 때마다 이 값을 읽으므로(주소 묶음과 달리 처음 값을 붙잡지 않는다) 모듈 상수가 아니어도 되지만, 가능하면 상수로 넘긴다.
 */
export interface PrimaryTargetTexts {
  /** 화면 맨 위 「담당자 ○○」 — 로그인 이름(`userName`)이 비었을 때 대신 보이는 이름 */
  fallbackStaffName?: string;
  /** ERP 연동이 꺼져 있을 때 목록 칸·수신거부 탭에 보이는 굵은 안내 글 */
  integrationOff?: string;
  /** 화면 맨 위 큰 제목(0.9.5). 보기 전환 탭 묶음의 화면 읽기 이름에도 「○○ 보기 전환」으로 쓴다. 메뉴 이름과 맞춘다(ERP 「오토콜 대상」). */
  pageTitle?: string;
  /** 큰 제목 아래 설명 줄 앞부분(0.9.5) — 뒤에 「 · 담당자 ○○」가 붙는다. */
  pageSubtitle?: string;
  /** 연동이 꺼졌을 때 굵은 안내 글 아래 작은 글(0.9.5) — 어디서 켜는지 */
  integrationOffHint?: string;
  /** 조건에 맞는 업체가 없을 때 작은 안내 글(0.9.5) — 필터를 어디서 고치는지 */
  filterAdjustHint?: string;
  /** 표 아래 줄 앞부분(0.9.5) — 뒤에 「 · 30초마다 자동 동기화」가 붙는다. 목록이 어느 필터 기준인지 */
  filterBasis?: string;
  /** 콜 통계 탭에서 고른 기간에 통화 기록이 없을 때 표 안 글(0.9.5) */
  statsEmpty?: string;
  /** 한 바퀴 끝 창의 「새 필터 설정」을 눌렀는데 ERP 필터 설정을 새 탭으로 열지 않을 때 띄우는 알림(0.9.5) — 필터를 어디서 바꾸는지 */
  newFilterHint?: string;
}

/** 0.9.0 까지 화면 코드에 박혀 있던 글자 그대로 — 일루아 화면이 안 바뀐다. */
export const DEFAULT_PRIMARY_TARGET_TEXTS: Required<PrimaryTargetTexts> = {
  fallbackStaffName: "리플로",
  integrationOff: "현재 컨설턴트 앱 1차 DB 오토콜 연동이 꺼져 있습니다",
  pageTitle: "1차 DB 오토콜",
  pageSubtitle: "ERP 1차 DB 오토콜 필터에 맞는 업체만 자동으로 표시됩니다",
  integrationOffHint: "관리자에게 ERP 1차 DB 오토콜 설정에서 연동을 켜 달라고 요청해 주세요.",
  filterAdjustHint: "ERP 1차 DB 오토콜 설정에서 대상 지역이나 기준 탭을 조정해 주세요.",
  filterBasis: "ERP 1차 DB 오토콜 필터 기준",
  statsEmpty: "선택한 기간에 1차 DB 오토콜 통화 기록이 없습니다.",
  newFilterHint: "오토콜 필터는 ERP 관리자만 바꿀 수 있습니다. 관리자에게 바꿔 달라고 요청해 주세요.",
};

/** 앱이 준 글자(일부만 줘도 된다)에 기본 글자를 채운다 — 안 준 것·undefined·빈 글자는 기본 글자. */
export function resolvePrimaryTargetTexts(texts: PrimaryTargetTexts | undefined): Required<PrimaryTargetTexts> {
  const pick = (value: string | undefined, fallback: string) => (value && value.trim() ? value : fallback);
  return {
    fallbackStaffName: texts?.fallbackStaffName ?? DEFAULT_PRIMARY_TARGET_TEXTS.fallbackStaffName,
    integrationOff: texts?.integrationOff ?? DEFAULT_PRIMARY_TARGET_TEXTS.integrationOff,
    // 제목·설명 줄이 비면 화면 맨 위가 텅 비므로 빈 글자도 기본 글자로 채운다.
    pageTitle: pick(texts?.pageTitle, DEFAULT_PRIMARY_TARGET_TEXTS.pageTitle),
    pageSubtitle: pick(texts?.pageSubtitle, DEFAULT_PRIMARY_TARGET_TEXTS.pageSubtitle),
    integrationOffHint: pick(texts?.integrationOffHint, DEFAULT_PRIMARY_TARGET_TEXTS.integrationOffHint),
    filterAdjustHint: pick(texts?.filterAdjustHint, DEFAULT_PRIMARY_TARGET_TEXTS.filterAdjustHint),
    filterBasis: pick(texts?.filterBasis, DEFAULT_PRIMARY_TARGET_TEXTS.filterBasis),
    statsEmpty: pick(texts?.statsEmpty, DEFAULT_PRIMARY_TARGET_TEXTS.statsEmpty),
    newFilterHint: pick(texts?.newFilterHint, DEFAULT_PRIMARY_TARGET_TEXTS.newFilterHint),
  };
}

/**
 * 일루아 컨설턴트 앱의 현재 주소 그대로 — 앱 껍데기가 이 상수를 넘긴다(시험도 이 값으로 돈다).
 * ERP 는 자기 주소로 같은 모양의 상수를 만들어 넘긴다.
 */
export const APP_PRIMARY_TARGET_ENDPOINTS: PrimaryTargetEndpoints = {
  rows: "/api/primary-autocall/rows",
  row: (id) => `/api/primary-autocall/rows/${encodeURIComponent(id)}`,
  rowVisit: (id) => `/api/primary-autocall/rows/${encodeURIComponent(id)}/visit`,
  rowComments: (id) => `/api/primary-autocall/rows/${encodeURIComponent(id)}/comments`,
  stats: "/api/primary-autocall/stats",
  statsColOrder: "/api/primary-autocall/stats/col-order",
  scheduleCheck: "/api/primary-autocall/schedule-check",
  engineState: "/api/primary-autocall/autocall/state",
  engineRuns: "/api/primary-autocall/autocall/runs",
  engineStop: "/api/primary-autocall/autocall/runs/current/stop",
  engineRound: "/api/primary-autocall/autocall/round",
  engineAttemptResult: (attemptId) => `/api/primary-autocall/autocall/attempts/${encodeURIComponent(attemptId)}/result`,
  enginePairing: "/api/primary-autocall/autocall/pairing",
  engineApp: "/api/primary-autocall/autocall/app",
  engineNoticeAck: "/api/primary-autocall/autocall/notice-ack",
};

/**
 * 「통화 녹음」 카드(NO.943, 0.9.9)가 부르는 주소 — 목록 JSON 과 녹음 파일(재생·내려받기).
 * ERP 는 안쪽 주소(`ERP_CALL_RECORDING_ENDPOINTS`), 일루아는 자기 연결 통로(`APP_CALL_RECORDING_ENDPOINTS`)를 넘긴다.
 * 위 주소 묶음과 같이 **모듈 맨 위 상수**로 넘긴다 — 그릴 때마다 새로 만들면 카드가 매번 다시 읽는다.
 */
export interface CallRecordingEndpoints {
  /** GET 목록 — 뒤에 `?date=&userId=&result=&has=1&q=` 가 붙는다. 응답 `{ success, data: CallRecordingList }`. */
  list: string;
  /** GET 녹음 파일 — `download` 가 참이면 내려받기(attachment), 아니면 그 자리 재생(inline·구간 이동). */
  audio: (attemptId: string, download: boolean) => string;
  /**
   * PATCH 저장된 통화의 결과 고치기(0.9.14, NO.975) — 몸통 `{ "result": "<새 결과>" }`,
   * 성공 `{ success: true, data: { attemptId, result, previous, changed } }`, 실패 `{ success: false, error: { code, message } }`(message 는 그대로 보인다).
   * 안 주면(옛 앱) 카드는 「수정」 단추를 그리지 않는다.
   */
  result?: (attemptId: string) => string;
}

export const ERP_CALL_RECORDING_ENDPOINTS: CallRecordingEndpoints = {
  list: "/api/autocall/recordings",
  audio: (attemptId, download) => `/api/autocall/recordings/${encodeURIComponent(attemptId)}/audio${download ? "?dl=1" : ""}`,
  result: (attemptId) => `/api/autocall/recordings/${encodeURIComponent(attemptId)}`,
};

export const APP_CALL_RECORDING_ENDPOINTS: CallRecordingEndpoints = {
  list: "/api/primary-autocall/recordings",
  audio: (attemptId, download) =>
    `/api/primary-autocall/recordings/${encodeURIComponent(attemptId)}/audio${download ? "?dl=1" : ""}`,
  result: (attemptId) => `/api/primary-autocall/recordings/${encodeURIComponent(attemptId)}`,
};
