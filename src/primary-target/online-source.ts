// 「온라인 DB」 표시 — 고객이 웹사이트 신청서·메타 리드폼으로 직접 신청한 업체와 그 매체. 직원이 통화 전에 온라인용 스크립트를 고르게 한다.

export interface OnlineSource {
  channel: "web" | "meta";
  /** 매체 이름(네이버·인스타그램 등). 기록이 없으면 "" — 방문자가 만들 수 있는 글자라 화면에는 글자로만 그린다 */
  media: string;
}

/** 매체 이름 — 기록이 없으면 신청 통로를 말한다 */
export function onlineMediaName(online: OnlineSource): string {
  return online.media.trim() || (online.channel === "meta" ? "메타 리드폼" : "매체 기록 없음");
}

export function onlineBadgeText(online: OnlineSource): string {
  return `온라인 · ${onlineMediaName(online)}`;
}

export function onlineCardTitle(online: OnlineSource): string {
  return `온라인 DB · ${onlineMediaName(online)}`;
}

export function onlineCardDescription(online: OnlineSource): string {
  const via = online.channel === "meta" ? "메타 리드폼으로" : "웹사이트 신청서로";
  return `고객이 ${via} 직접 상담을 신청한 곳입니다. 온라인 DB용 스크립트로 통화하세요.`;
}
