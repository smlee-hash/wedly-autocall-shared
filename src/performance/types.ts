// NO.965 1차 DB 「성과」 탭 — 서버 통로(ERP GET /api/primary-db/performance·일루아 중계)와 화면이 함께 쓰는 줄 모양.
// 계산 규칙은 ERP services/primary-visit-performance.service.ts, 화면 집계는 이 폴더의 performance-view.ts 가 정한다.

/** 성과 탭이 세는 계약 종류 — 자금조달(정부지원금·정책)과 기업인증만. 경정청구·노무·특허·기장은 세지 않는다. */
export type VisitContractKind = "fund" | "cert";

export const VISIT_CONTRACT_KIND_LABEL: Record<VisitContractKind, string> = {
  fund: "자금조달",
  cert: "기업인증",
};

/** 영업자(방문접수를 등록한 사람)를 알 수 없는 줄의 이름 */
export const VISIT_REP_UNKNOWN = "기록 없음";

/** 방문접수 업체 한 곳 — 연락처는 싣지 않는다. */
export interface VisitPerformanceRow {
  /** 1차 DB 줄 번호 */
  id: string;
  /** 업체 이름(1차 DB 「02상호명」) */
  companyName: string;
  /** 사업장 주소(businessAddress → 52사업장주소지) — 진행 기록 창 머리에 쓴다 */
  businessAddress: string;
  /** 방문접수일(한국 날짜 YYYY-MM-DD). 모르면 "" */
  visitDay: string;
  /** 영업자 — 모르면 VISIT_REP_UNKNOWN */
  rep: string;
  /** 1차 DB 조회상태가 「조회완료」 */
  lookupDone: boolean;
  /**
   * 조회일(한국 날짜 YYYY-MM-DD, NO.1012) — 택스봇 조회 현황 표에서 이 업체(자기 줄·방문접수 짝 줄의 연락처·사업자번호)가
   * 처음 나온 줄의 「등록일자」. 조회 완료가 아니거나 조회일을 모르면 빈 글자("").
   * 이 칸이 없는(undefined) 옛 자료도 그대로 받는다 — undefined 는 「조회일 모름」과 같다(흐름 차트가 방문접수일에 센다).
   */
  lookupDay?: string;
  /** 자금조달·기업인증 계약. 없으면 null */
  contract: VisitContractKind | null;
  /**
   * 계약일(한국 날짜 YYYY-MM-DD). 계약이 없거나 계약일을 모르면 빈 글자("").
   * 이 칸이 없는(undefined) 옛 자료도 그대로 받는다 — undefined 는 「계약일 모름」과 같다.
   */
  contractDay?: string;
  /** 통합 협업 줄과 연결됨 — 진행 기록 창이 그 줄의 기록(경정청구 제외)을 덧붙일지 */
  visitLinked: boolean;
}

export interface VisitPerformanceData {
  rows: VisitPerformanceRow[];
  /** 통로가 자료를 만든 시각(ISO) */
  generatedAt: string;
  /** 계약 색인을 만든 시각(ISO). 색인이 없으면 null — 그때 계약은 진행상태 보조 판정만 쓴다 */
  contractIndexBuiltAt: string | null;
  /**
   * 이 날짜(한국 날짜 YYYY-MM-DD)부터 쌓인 수치만 보여 준다(NO.1007 — 컨설턴트 앱). 서버가 그 앞 줄을 빼고 함께 보낸다.
   * 없으면(ERP) 처음부터 전부 보여 준다.
   */
  since?: string;
}
