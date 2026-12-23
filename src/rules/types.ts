// 화면과 서버가 주고받는 응답 타입 — ERP 서버(runs.ts·settings.ts)가 내보내는 모양과 같다. 타입만 있어 서버에서도 불러 쓴다.
import type { FilterCondition } from "@wedly/ui-shared";
import type { AutocallSettings, ExclusionReason } from "./rules";

/** NO.803 그 직원이 저장한 오토콜 필터 한 줄(ERP settings.ts 의 StaffFilter). */
export interface StaffFilter {
  /** 저장값이 없으면 []. 꼴이 틀린 저장값이면 null — 부른 쪽이 넓혀 걸지 않고 멈춘다. */
  filters: FilterCondition[] | null;
  updatedAt: string | null;
  /** 마지막으로 고친 사람 — 관리자가 고쳤으면 관리자 이름. */
  updatedByName: string;
}

export interface AutocallState {
  device: { model: string; appVersion: string; dialerRole: boolean; lastSeenAt: string | null; online: boolean } | null;
  /** filterCount — 시작 때 실은 내 필터 수(기록). 막대는 지금 저장값(myFilter)으로 「내 필터 N개」를 보인다. 하이브·일루아는 대기열 줄 수. */
  run: { id: string; listId: string; listLabel: string; filterCount: number; status: string; startedAt: string } | null;
  /** startedAt — 화면이 울린 초를 세는 기준(폰이 알린 발신 시작, 없으면 시도를 만든 때). entryId — 1차 DB 화면이 그 업체 상세창을 여는 줄 id. */
  /**
   * 0.9.2 canMarkDeadNumber — 지금 「결번 — 저장하고 다음 번호」를 눌러 저장할 수 있다(폰이 발신 시작을 알렸고 결과가 아직 없으며 울리는 중).
   * deadNumberMarked — 이미 울리는 중 결번으로 저장했다(폰이 다음 물음에서 끊는다). 옛 서버는 두 칸을 안 보내므로 선택 칸이다 — 없거나 false 면 단추를 그리지 않는다.
   */
  current: { id: string; entryId: string; companyName: string; phoneMasked: string; status: string; startedAt: string; answeredAt: string | null; canMarkDeadNumber?: boolean; deadNumberMarked?: boolean } | null;
  pendingResult: { id: string; entryId: string; companyName: string; phoneMasked: string; status: string; talkSec: number } | null;
  today: {
    /** machine — 오늘 기계 응답 수(0.9.14, NO.975). 옛 서버는 보내지 않는다 — 없거나 0 이면 「오늘 기록」 창이 기계 응답을 적지 않는다. */
    totals: { calls: number; connected: number; noAnswer: number; spentSec: number; machine?: number };
    /** connected — 상대가 받았는지. 결과 없이 끝난 줄(result null)을 「결과 입력 기다림」·「멈춤」으로 가르는 데 쓴다. */
    rows: { id: string; at: string; companyName: string; phoneMasked: string; result: string | null; ringSec: number; talkSec: number; connected: boolean }[];
  };
  settings: AutocallSettings;
  withinHours: boolean;
  lists: { id: string; label: string }[];
  /** 열린 실행이 없을 때만 — 지난 실행이 왜 멈췄는지. */
  lastStop: { stopReason: string; endedAt: string | null } | null;
  /** 서버 지금 시각 — 화면이 울린 초·통화 시간을 직원 PC 시계가 아니라 이 값에 맞춰 센다. */
  serverNow: string;
  /** NO.803 그 직원이 저장한 내 오토콜 필터 — 설정 창·막대 「내 필터 N개」. filters null 이면 저장값을 읽지 못한 것. */
  myFilter: StaffFilter;
}

/** 관리자 설정 창 「직원별 오토콜 필터」 한 줄. */
export interface StaffFilterRow {
  userId: string;
  userName: string;
  hasDevice: boolean;
  /** 저장한 필터가 없으면 [] — 화면은 「필터 없음」. 저장값을 읽지 못했으면 null. */
  filters: FilterCondition[] | null;
  updatedAt: string | null;
  updatedByName: string;
  /** 고른 탭에서 지금 걸 수 있는 수 — 없는 탭이거나 필터를 읽지 못했으면 null. */
  callable: number | null;
}

/** 목록 미리 세기 응답 */
export interface AutocallPreview {
  total: number;
  callable: number;
  skipped: Record<ExclusionReason, number>;
  /** 탭 + 관리자 대상 조건까지 맞는 DB 수(직원 화면 필터 전) — NO.797 */
  targetTotal: number;
  /** 0.8.0 한 바퀴 요약 — 옛 서버는 보내지 않는다(없으면 바퀴를 모르는 것으로 본다). */
  round?: AutocallRound;
}

/**
 * 0.8.0 같은 필터의 「한 바퀴」 요약 — 바퀴는 직원·필터(목록 + 내 오토콜 필터 + 관리자 대상 조건)마다 따로 센다.
 * done: 걸 수 있는 번호가 0 이고 이번 바퀴에 건 번호가 1개 이상(필터 안 번호를 한 번씩 다 걸었다).
 * called: 이번 바퀴에 오토콜로 건 번호 수(빼는 까닭과 상관없이).
 * allToday: done 이면서 이번 바퀴에 건 번호가 모두 오늘 건 번호 — 처음부터 다시 걸면 내일부터 걸린다(부재 기다림이 섞이면 거짓).
 *   「관심 없음」으로 빠진 번호는 다시 걸지 않으므로 이 판정에서 뺀다 — 나머지에 오늘 건 번호가 하나도 없으면 거짓이다(0.9.37).
 */
export interface AutocallRound {
  done: boolean;
  called: number;
  allToday: boolean;
}

/** 상태 읽기 응답 — 서버 상태에 관리자 칸 둘이 붙어 온다. */
export type AutocallScreenState = AutocallState & { canEditSettings: boolean; statusOptions: string[] };
