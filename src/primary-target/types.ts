// 컨설턴트 앱 「1차 DB 오토콜」 전용 화면 타입 정의.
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
}

export interface ExternalPrimaryRowDetail extends ExternalPrimaryRow {
  comments: ExternalPrimaryComment[];
  visit: ExternalPrimaryVisitInfo | null;
  /** 상세 창에서 고를 수 있는 진행상태(방문접수 제외 — 방문접수는 「방문접수」 단추로). 칸을 아직 안 주는 옛 ERP 에서는 없고, 그때는 진행상태를 글자로만 보인다 */
  progressStatusOptions?: string[];
  /** 진행상태를 못 바꾸는 까닭 — visited 방문접수로 통합 DB 에 넘어감, do-not-call 수신거부·결번 번호. 바꿀 수 있으면 null, 옛 ERP 에서는 없다 */
  progressStatusLock?: "visited" | "do-not-call" | null;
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
  next: { id: string; companyName: string } | null;
  round?: {
    done: boolean;
    called: number;
    allToday: boolean;
  };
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
  };
  rows: PrimaryCallStatRow[];
  /** 담당자 목록. source 칸은 칸을 안 주는 서버 응답에는 없다(NO.924) */
  staffList: Array<{ userId: string; name: string; source?: PrimaryCallSource }>;
  /** WEDLY 직원 줄이 섞인 응답(컨설턴트 앱 최고 관리자)만 true(NO.924). 없으면 false — 지금 화면 그대로 */
  includesWedly?: boolean;
  serverNow: string;
}
