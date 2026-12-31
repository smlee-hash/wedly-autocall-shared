// 컨설턴트 앱 「1차 DB 오토콜」 전용 화면 타입 정의.
import type { EndReasonCounts } from "../rules/end-reason";
import type { OnlineSource } from "./online-source";
import type { RedialOffer } from "./redial-view";

export interface ExternalPrimaryComment {
  id: string;
  name: string;
  text: string;
  createdAt: string;
  source?: string;
}

export interface ExternalPrimaryVisitInfo {
  taxEntryId: string;
  progressStatus: string;
  salesRep: string;
  visitBy: string;
  visitedAt: string;
}

export interface ExternalPrimaryRow {
  id: string;
  companyName: string;
  ceoName: string;
  phone: string;
  businessAddress: string;
  businessType: string;
  bizno: string;
  progressStatus: string;
  dbCategory: string;
  mainBusiness: string;
  lastYearRevenue: string;
  employeeCount: string;
  customerMessage: string;
  registeredAt: string;
  /** 구글 시트에 처음 들어온 날짜(YYYY-MM-DD). 시트에서 찾지 못하면 빈 글자이고, 칸을 아직 안 주는 ERP 에서는 없다 */
  sheetFirstAt?: string;
  /** NO.1062 지정 DB(업로드) 줄을 올린 날(YYYY-MM-DD). 1차 DB 줄은 빈 글자이고, 옛 ERP 에는 없다 */
  uploadedAt?: string;
  visitTaxEntryId: string;
  visitLinkedAt: string;
  visited: boolean;
  latestMemo: string;
  commentCount: number;
  callable: boolean;
  rank: number | null;
  skipReason: string | null;
  skipReasonLabel: string;
  /** 지금 걸지 않는 슬랙 활성 지역 밖 줄 — 보기·찾기만 되고 걸지 않는다. 칸을 아직 안 주는 옛 ERP 에서는 없다 */
  otherRegion?: boolean;
  /** 고객이 직접 신청한 온라인 DB 와 그 매체. 온라인이 아니면 null, 옛 ERP 에는 없다 */
  online?: OnlineSource | null;
}

export interface ExternalPrimaryRowDetail extends ExternalPrimaryRow {
  comments: ExternalPrimaryComment[];
  visit: ExternalPrimaryVisitInfo | null;
  /** 상세 창에서 고를 수 있는 진행상태(방문접수 제외 — 방문접수는 「방문접수」 단추로). 칸을 아직 안 주는 옛 ERP 에서는 없고, 그때는 진행상태를 글자로만 보인다 */
  progressStatusOptions?: string[];
  /** 진행상태를 못 바꾸는 까닭 — visited 방문접수로 통합 DB 에 넘어감, do-not-call 수신거부·결번 번호. 바꿀 수 있으면 null, 옛 ERP 에서는 없다 */
  progressStatusLock?: "visited" | "do-not-call" | null;
  /** NO.1062 올린 파일의 「참고 정보」 칸 — 받은 차례대로 보인다(이름이 겹칠 수 있다). 옛 ERP 에는 없다 */
  uploadExtra?: Array<{ label: string; value: string }>;
}

export interface ExternalPrimaryPageInfo {
  number: number;
  size: number;
  total: number;
  pages: number;
  query: string;
}

export interface ExternalPrimaryFilterSummary {
  enabled: boolean;
  autoContinue: boolean;
  tabId: string;
  tabLabel: string;
  targetFilterLabels: string[];
  staffFilterLabels: string[];
  excludeStatuses: string[];
  slackAutoEnabled: boolean;
  slackRegions: string[];
  hours: { start: string; end: string };
  ringTimeoutSec: number;
  retryMax: number;
  retryGapDays: number;
  /** NO.1062 이 직원에게 지정한 DB — 없으면(null) 1차 DB 를 쓴다. 옛 ERP 에는 없다 */
  assignedDb?: { id: string; name: string; description: string } | null;
}

export interface ExternalPrimaryRowsData {
  filterSummary: ExternalPrimaryFilterSummary;
  counts: {
    total: number;
    filtered: number;
    callable: number;
    skipped: Record<string, number>;
    /** 노출 수(filtered)에 든 다른 지역 줄 수 — 칸을 아직 안 주는 옛 ERP 에서는 없다 */
    otherRegion?: number;
    /** 「수신거부·없는 번호」 탭 줄 수 — 오토콜이 걸지 않는 번호라 filtered 에 들지 않는다. 옛 ERP 에서는 없다 */
    blocked?: number;
  };
  /** next.online 은 옛 ERP 에는 없다 */
  next: { id: string; companyName: string; online?: OnlineSource | null } | null;
  round?: {
    done: boolean;
    called: number;
    allToday: boolean;
  };
  /** NO.1090 「오늘 건 번호」를 다시 걸 수 있는 정보 — 다시 걸 것이 없거나 옛 ERP 면 없다 */
  redial?: RedialOffer;
  page: ExternalPrimaryPageInfo;
  rows: ExternalPrimaryRow[];
  serverNow: string;
}

export interface EngineState {
  device: {
    model: string;
    appVersion: string;
    dialerRole: boolean;
    lastSeenAt: string | null;
    online: boolean;
  } | null;
  run: {
    id: string;
    listId: string;
    listLabel: string;
    filterCount: number;
    status: string;
    startedAt: string;
  } | null;
  current: {
    id: string;
    entryId: string;
    companyName: string;
    phoneMasked: string;
    status: string;
    startedAt: string;
    answeredAt: string | null;
    /** 0.9.2 지금 「결번 — 저장하고 다음 번호」를 눌러 저장할 수 있다(울리는 중). 칸을 아직 안 주는 옛 ERP 에서는 없다 */
    canMarkDeadNumber?: boolean;
    /** 0.9.2 이미 울리는 중 결번으로 저장했다(폰이 다음 물음에서 끊는다). 칸을 아직 안 주는 옛 ERP 에서는 없다 */
    deadNumberMarked?: boolean;
  } | null;
  pendingResult: {
    id: string;
    entryId: string;
    companyName: string;
    phoneMasked: string;
    status: string;
    talkSec: number;
  } | null;
  today: {
    totals: {
      calls: number;
      connected: number;
      noAnswer: number;
      spentSec: number;
      /** 오늘 이 직원의 방문접수 수 — 통화 결과·「방문접수」 단추·ERP 대신 입력을 업체마다 한 번(NO.927). 옛 서버는 보내지 않는다. */
      visits?: number;
      /** 오늘 기계 응답 수(0.9.14, NO.975) — 자동 응답·음성 사서함으로 끝난 통화. 옛 서버는 보내지 않는다. */
      machine?: number;
      /** 오늘 총 발신 시간(초, 0.9.17, NO.989) = 울린 시간 + 통화 시간(기계 응답 포함). 옛 서버는 보내지 않는다. */
      dialSec?: number;
      /** 오늘 미연결 끝난 이유별 건수(0.9.17, NO.989). 옛 서버는 보내지 않는다. */
      notConnectedByReason?: EndReasonCounts;
    };
    rows: Array<{
      id: string;
      at: string;
      companyName: string;
      phoneMasked: string;
      result: string | null;
      ringSec: number;
      talkSec: number;
      connected: boolean;
    }>;
  };
  withinHours: boolean;
  lastStop: { stopReason: string; endedAt: string | null } | null;
  primary?: {
    enabled: boolean;
    autoContinue: boolean;
    /** 슬랙 지역 연동 켜짐 — 칸을 아직 안 주는 옛 ERP 에서는 없다(그때는 목록 요약의 값을 쓴다) */
    slackAutoEnabled?: boolean;
    /** 지금 걸고 있는 슬랙 활성 지역 */
    slackRegions?: string[];
    /** NO.874 슬랙 섭외 요청의 날짜·시간 조건 — 연동이 꺼져 있으면 null, 칸을 아직 안 주는 옛 ERP 에서는 없다 */
    slackSchedule?: SlackScheduleNotice | null;
    /** NO.981 서버가 기록한 이 직원의 안내 확인 서명과 업무폰 다음 번호 보류 여부 — 칸을 아직 안 주는 옛 ERP 에서는 없다 */
    slackNoticeAck?: SlackNoticeAck | null;
    /** NO.1062 이 직원에게 지정한 DB — 목록 답이 오기 전 화면 글에 쓴다. 옛 ERP 에는 없다 */
    assignedDb?: { id: string; name: string } | null;
  };
  serverNow: string;
}

// NO.874 「섭외 날짜·시간 안내」 — ERP 가 슬랙 #협업-하이브 요청에서 읽은 날짜·시간 조건(슬랙 채널·메시지 위치는 빠져 있다).
export interface SlackTimeExclusion {
  startMinute: number;
  endMinute: number;
  label: string;
  /** 이 제외가 걸리는 날짜(YYYY-MM-DD) — 없으면 전체 날짜에 걸린다 */
  dates?: string[];
  /** 여러 허용 시간 사이 빈 시간 */
  gap?: true;
}

export interface SlackTimeConstraint {
  dates: string[];
  dateLabel: string;
  minMinute: number | null;
  maxMinute: number | null;
  allowLabel: string;
  exclusions: SlackTimeExclusion[];
  structured: boolean;
}

export interface SlackScheduleNoticeItem {
  id: string;
  regions: string[];
  label: string;
  source: "slack" | "manual";
  receivedAt: string;
  rawSummary: string;
  constraint: SlackTimeConstraint | null;
}

export interface SlackScheduleNotice {
  version: number;
  updatedAt: string;
  items: SlackScheduleNoticeItem[];
  /** 서버가 만료 정리 뒤 계산한 변경 서명 — 칸을 아직 안 주는 옛 서버에서는 없다 */
  noticeSig?: string;
}

/** 서버가 기록한 이 직원의 안내 확인 서명과 업무폰 다음 번호를 붙잡고 있는지 여부 */
export interface SlackNoticeAck {
  sig: string | null;
  holding: boolean;
  /** 열린 running 실행이 이 확인 기록에 묶여 있지 않다 — 화면이 확인 기록을 다시 보내 묶는다(옛 서버는 칸 없음) */
  needsArm?: boolean;
}

/** 저장 전 검사에서 조건과 어긋난 내용 — ERP 경고 창과 같은 칸 */
export interface ScheduleMismatch {
  matchedItem: SlackScheduleNoticeItem;
  detectedLabel: string;
  reasons: string[];
  highlights: string[];
  rawText: string;
}

export interface ScheduleCheckResult {
  /** 이 주소가 들어가는 활성 요청 id — 안내 창의 「지금 통화 업체」 표시에 쓴다 */
  matchedItemIds: string[];
  mismatch: ScheduleMismatch | null;
  /** ERP 가 주소로 판정한 고객 지역 — 옛 ERP 는 칸 없음, null 은 판정 불가 */
  region?: string | null;
}

/** NO.998 통화 창 「고객 지역」·「방문 가능 시간」용 답 — 지역과 그 주소가 들어가는 활성 요청 id */
export interface CustomerVisitTimesAnswer {
  matchedItemIds: string[];
  region?: string | null;
}

export const VISIT_FIELD_ORDER = ["상호명", "연락처", "주소지", "사업자유형"] as const;
export type VisitFieldName = (typeof VISIT_FIELD_ORDER)[number];

/** 통화 출처 — 리플로(외부 업무폰) 통화인지, WEDLY 직원 통화인지(NO.924). 칸을 안 주는 서버 응답에는 없다(없으면 리플로로 본다). */
export type PrimaryCallSource = "replo" | "wedly";

export interface PrimaryCallStatRow {
  day: string;
  userId: string;
  name: string;
  /** 그 줄의 출처(NO.924). 칸을 안 주는 서버 응답에는 없다 */
  source?: PrimaryCallSource;
  firstCallAt: string | null;
  lastCallAt: string | null;
  calls: number;
  connectedCalls: number;
  notConnected: number;
  connectRate: number | null;
  totalSec: number;
  talkSec: number;
  avgTalkSec: number | null;
  avgGapSec: number | null;
  maxGapSec: number | null;
  visitCount: number;
  /** 그날 슬랙 휴가 표시(예: 「오후 반차 13:00~18:00」). 휴가가 없으면 null, 칸을 안 주는 옛 응답에는 없다(NO.967) */
  leave?: string | null;
  /** 업무폰 전체 통화 셈(오토콜 앱 1.4 가 폰 통화 기록을 올린 계정만). 기록이 없으면 null, 옛 응답에는 없다(NO.967) */
  workPhone?: PrimaryWorkPhoneCounts | null;
  /**
   * 기계 응답(자동 응답·음성 사서함) 통화 수(NO.975, 0.9.14). 서버가 실제 연결(connectedCalls)에서 이미 뺀 값이라
   * 전화 건 수(calls) = 실제 연결 + 미연결(notConnected) + 기계 응답이 된다. 옛 응답에는 없다 — 화면은 「-」.
   */
  machineCalls?: number;
  /** 기계 응답 허비 시간(초) = 기계 응답 통화의 울린 시간 + 연결 시간(끝난 시각 − 건 시각). 옛 응답에는 없다(NO.975) */
  machineSec?: number;
  /**
   * 실근무 시간(초, NO.975 추가 요청 0.9.14) = 첫 통화 ~ 마지막 통화 끝 − 점심·쉬는 시간·휴가.
   * 통화 없는 줄은 null, 칸을 안 주는 옛 서버 응답에는 없다 — 화면은 「-」.
   */
  activeSec?: number | null;
  /** 총 발신 시간(초, NO.989, 0.9.17) = 울린 시간 + 통화 시간(기계 응답 포함). 옛 서버 응답에는 없다 */
  dialSec?: number;
  /** 미연결 끝난 이유별 건수(NO.989, 0.9.17). 옛 서버 응답에는 없다 */
  notConnectedByReason?: EndReasonCounts;
  /** 영업자가 먼저 끊은 통화 수(NO.976, 0.9.44) — 셈 기준은 rules 의 STAFF_HANGUP_NOTE. 옛 응답에는 없다(화면은 「-」) */
  staffHangups?: number;
}

/**
 * 업무폰 통화 기록에서 센 오토콜 밖 통화(NO.967). 시간은 초.
 * - inCalls·inSec: 받아서 연결된 전화와 그 통화 시간
 * - missed: 부재중(울렸지만 안 받음) · rejected: 거절·차단
 * - manualOut·manualOutSec: 오토콜이 아니라 직접 건 전화와 그 통화 시간(오토콜이 건 전화는 한 번만 — 여기서 뺀다)
 */
export interface PrimaryWorkPhoneCounts {
  inCalls: number;
  inSec: number;
  missed: number;
  rejected: number;
  manualOut: number;
  manualOutSec: number;
}

/**
 * 영업자별 기계 응답 현황 한 줄(NO.975, 0.9.14) — 기간 합산.
 * machineRate: 발신 대비 기계 응답 % 소수 1자리 — 발신(calls)이 0 이면 null.
 */
export interface PrimaryMachineByStaff {
  userId: string;
  name: string;
  source: PrimaryCallSource;
  calls: number;
  machineCalls: number;
  machineSec: number;
  machineRate: number | null;
}

/**
 * 시간당 값(NO.975 추가 요청, 0.9.14) — `@wedly/autocall-shared/rules` 의 `HourlyRates` 와 같은 꼴.
 * 실근무 시간(activeSec)이 30분보다 짧으면 네 값 모두 null(화면 「-」).
 */
export interface PrimaryHourlyRates {
  activeSec: number;
  callsPerHour: number | null;
  connectedPerHour: number | null;
  notConnectedPerHour: number | null;
  machinePerHour: number | null;
}

/**
 * 영업자별 시간당 통화 한 줄(NO.975 추가 요청, 0.9.14) — 고른 기간의 실근무 시간·건수를 합쳐 나눈 값.
 * activeSec: 기간 안 날마다의 실근무 시간 합(초). connectRate: 실제 연결 ÷ 전화 건 수 % 소수 1자리 — 전화 건 수가 0 이면 null.
 */
export interface PrimaryHourlyByStaff {
  userId: string;
  name: string;
  source: PrimaryCallSource;
  activeSec: number;
  calls: number;
  connectedCalls: number;
  notConnected: number;
  machineCalls: number;
  connectRate: number | null;
  callsPerHour: number | null;
  connectedPerHour: number | null;
  notConnectedPerHour: number | null;
  machinePerHour: number | null;
  /**
   * 0.9.18 영업자별 핵심 칸(대표님 지시 2026-12-16 — 방문 접수 수 많은 순). 모두 선택 칸이라 옛 서버 응답에는 없다(화면은 「-」).
   * visitCount: 기간 안 방문접수 처리 수. firstCallAt·lastCallAt: 기간 안 가장 이른 통화 시작·가장 늦은 통화 끝(ISO, 통화 없으면 null).
   * totalSec: 전화 건 시간(울린 시간 + 통화 시간, 기계 응답 포함). talkSec: 실제 통화 시간.
   * avgTalkSec: 1콜당 평균 통화 시간 = 실제 통화 시간 ÷ 실제 연결 수. avgGapSec: 다음 통화 대기 시간(같은 날 앞 통화 끝 ~ 다음 통화 시작 평균).
   */
  visitCount?: number;
  firstCallAt?: string | null;
  lastCallAt?: string | null;
  totalSec?: number;
  talkSec?: number;
  avgTalkSec?: number | null;
  avgGapSec?: number | null;
}

export interface PrimaryCallStatsData {
  range: { from: string; to: string };
  scope: "all" | "self";
  summary: {
    calls: number;
    connectedCalls: number;
    notConnected: number;
    connectRate: number | null;
    totalSec: number;
    talkSec: number;
    avgTalkSec: number | null;
    avgGapSec: number | null;
    maxGapSec: number | null;
    visitCount: number;
    visitRate: number | null;
    byResult: Record<string, number>;
    /** 줄들의 업무폰 셈 합. 업무폰 기록이 한 줄도 없으면 null, 옛 응답에는 없다(NO.967) */
    workPhone?: PrimaryWorkPhoneCounts | null;
    /** 줄들의 기계 응답 수 합(NO.975, 0.9.14). 옛 응답에는 없다 — 없으면 기계 응답 카드를 그리지 않는다 */
    machineCalls?: number;
    /** 줄들의 기계 응답 허비 시간(초) 합(NO.975). 옛 응답에는 없다 */
    machineSec?: number;
    /**
     * 시간당 통화(NO.975 추가 요청, 0.9.14) — 줄 건수 합 ÷ 줄 실근무 시간 합이라 여러 명이면 「1명 기준」(한 사람이 한 시간에 건 평균).
     * 옛 응답에는 없다 — 없으면 「시간당 통화」 카드를 그리지 않는다.
     */
    hourly?: PrimaryHourlyRates | null;
    /** 총 발신 시간(초, NO.989, 0.9.17) = 울린 시간 + 통화 시간(기계 응답 포함). 옛 서버 응답에는 없다 */
    dialSec?: number;
    /** 미연결 끝난 이유별 건수(NO.989, 0.9.17). 옛 서버 응답에는 없다 */
    notConnectedByReason?: EndReasonCounts;
    /** 줄들의 영업자 선끊기 수 합(NO.976, 0.9.44). 옛 응답에는 없다 — 없으면 카드 줄·바닥글 안내를 그리지 않는다 */
    staffHangups?: number;
  };
  rows: PrimaryCallStatRow[];
  /** 담당자 목록. source 칸은 칸을 안 주는 서버 응답에는 없다(NO.924) */
  staffList: Array<{ userId: string; name: string; source?: PrimaryCallSource }>;
  /**
   * 영업자별 기계 응답 현황(NO.975, 0.9.14) — 고른 기간을 합친 값, 서버가 허비 시간 많은 순으로 정렬해 보낸다(화면은 순서 그대로).
   * 빈 배열이면 고른 기간에 기계 응답이 없다는 뜻이고, 옛 응답에는 칸 자체가 없다(그때는 현황 표를 그리지 않는다).
   */
  machineByStaff?: PrimaryMachineByStaff[];
  /**
   * 영업자별 시간당 통화(NO.975 추가 요청, 0.9.14) — 고른 기간 합산, 통화나 방문접수가 1건 이상인 영업자만.
   * 0.9.18 부터 화면이 방문 접수 수 많은 순으로 다시 세운다(같으면 서버가 보낸 순서 — 서버는 방문 접수 수 → 시간당 전화 순).
   * 빈 배열이면 고른 기간에 통화한 영업자가 없다는 뜻이고, 옛 응답에는 칸 자체가 없다(그때는 이 구역을 그리지 않는다).
   */
  hourlyByStaff?: PrimaryHourlyByStaff[];
  /** WEDLY 직원 줄이 섞인 응답(컨설턴트 앱 최고 관리자)만 true(NO.924). 없으면 false — 지금 화면 그대로 */
  includesWedly?: boolean;
  serverNow: string;
}
