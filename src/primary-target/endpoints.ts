/**
 * 「1차 DB 오토콜」 화면이 **앱마다 다르게 받는 것**을 한자리에 모은 계약.
 *
 * 이 폴더의 부품 안에는 「어느 앱인지」를 묻는 코드가 한 줄도 없다. 통로 주소·앱에만 있는
 * 조각·앱마다 켜고 끄는 기능은 전부 여기 정의한 세 묶음으로 **받는다**:
 *   · `PrimaryTargetEndpoints` — 부를 통로 주소(필수).
 *   · `PrimaryTargetSlots`     — 앱만 아는 조각을 끼워 넣는 자리(고르기 칸·접근 권한 창).
 *   · `PrimaryTargetFeatures`  — 앱마다 켜고 끄는 기능. 안 주면 모두 켠다(지금 일루아 앱 동작 그대로).
 *
 * ★쓰는 쪽 주의: `endpoints`·`slots`·`features` 는 **모듈 최상단 상수**로 넘겨라.
 *  화면 안의 요청 함수는 처음 그릴 때의 값을 붙잡고(목록을 읽는 함수·검사기·시간 안내가 그렇다) 이후 다시 만들지
 *  않는다 — 그리는 자리에서 객체를 새로 만들면 나중에 바꾼 주소가 반영되지 않는다(앱이 도중에 주소를 바꿀 일은 없다는 전제).
 */
import type { ReactNode } from "react";
import type { AutocallSelect } from "../settings/types";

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
 * 일루아 컨설턴트 앱의 현재 주소 그대로 — 앱 껍데기가 이 상수를 넘긴다(시험도 이 값으로 돈다).
 * ERP 는 자기 주소로 같은 모양의 상수를 만들어 넘긴다.
 */
export const APP_PRIMARY_TARGET_ENDPOINTS: PrimaryTargetEndpoints = {
  rows: "/api/primary-autocall/rows",
  row: (id) => `/api/primary-autocall/rows/${encodeURIComponent(id)}`,
  rowVisit: (id) => `/api/primary-autocall/rows/${encodeURIComponent(id)}/visit`,
  rowComments: (id) => `/api/primary-autocall/rows/${encodeURIComponent(id)}/comments`,
  stats: "/api/primary-autocall/stats",
  scheduleCheck: "/api/primary-autocall/schedule-check",
  engineState: "/api/primary-autocall/autocall/state",
  engineRuns: "/api/primary-autocall/autocall/runs",
  engineStop: "/api/primary-autocall/autocall/runs/current/stop",
  engineRound: "/api/primary-autocall/autocall/round",
  engineAttemptResult: (attemptId) => `/api/primary-autocall/autocall/attempts/${encodeURIComponent(attemptId)}/result`,
  enginePairing: "/api/primary-autocall/autocall/pairing",
  engineApp: "/api/primary-autocall/autocall/app",
};
