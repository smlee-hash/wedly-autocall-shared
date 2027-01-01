// 「온라인 DB」 표시 — 고객이 먼저 상담 문의를 남긴 업체. 직원이 통화 전에 온라인용 스크립트를 고르게 한다.

export interface OnlineSource {
  channel: "web" | "meta";
  /** 매체 이름(네이버·인스타그램 등). 기록이 없으면 "". 자료로만 받고 화면에는 쓰지 않는다 */
  media: string;
}

// 어느 매체로 들어와도 고객이 먼저 문의한 것은 같아서 글을 하나로 둔다 — 매체·신청 통로를 붙이면 서로 다른 DB 로 읽힌다(대표 결정 2027-01-01)
/** 딱지와 카드 제목 */
export const ONLINE_DB_LABEL = "온라인 DB";
/** 카드 설명 */
export const ONLINE_DB_GUIDE = "고객이 먼저 상담 문의를 남긴 곳입니다. 온라인 DB용 스크립트로 통화하세요.";
