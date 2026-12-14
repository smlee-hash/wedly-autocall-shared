// NO.981 슬랙 섭외 요청 안내의 변경 서명 — 서버(ERP)와 화면(일루아·ERP)이 같은 함수로 「내용이 바뀌었는가」를 판정한다.
// React·fetch·브라우저 전역 없음("@wedly/autocall-shared/rules" 로 서버에서도 불러 쓴다).

export interface NoticeSigExclusion {
  startMinute: number;
  endMinute: number;
  dates?: string[];
}

export interface NoticeSigConstraint {
  dates: string[];
  minMinute: number | null;
  maxMinute: number | null;
  exclusions: NoticeSigExclusion[];
}

export interface NoticeSigItem {
  regions: string[];
  constraint: NoticeSigConstraint | null;
}

export interface NoticeSigEntry {
  region: string;
  key: string;
}

const NOTICE_SIG_RE = /^[a-z0-9-]{1,64}$/;

const cmpStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function fnv1a32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * 요청 목록을 지역별 정규화 항목으로 펼친다.
 * 표시용 칸(id·label·rawSummary·receivedAt·source·dateLabel·allowLabel·structured·gap·제외 label)은 빼고,
 * 지역·날짜·허용 시간·제외 구간(gap: true 포함)만으로 key 를 만들어 중복을 제거한 뒤 key 오름차순으로 돌려준다.
 * 입력 배열과 안쪽 배열은 건드리지 않는다.
 */
export function noticeSigEntries(items: readonly NoticeSigItem[]): NoticeSigEntry[] {
  const seen = new Map<string, NoticeSigEntry>();
  for (const item of items) {
    const c = item.constraint;
    const dates = c ? [...c.dates].sort(cmpStr) : [];
    const minMinute = c ? c.minMinute : null;
    const maxMinute = c ? c.maxMinute : null;
    const exclusions = c
      ? c.exclusions
          .map((ex) => {
            const tuple: [number, number, string[]] = [
              ex.startMinute,
              ex.endMinute,
              ex.dates ? [...ex.dates].sort(cmpStr) : [],
            ];
            return { tuple, serialized: JSON.stringify(tuple) };
          })
          .sort((a, b) => cmpStr(a.serialized, b.serialized))
          .map((e) => e.tuple)
      : [];

    for (const rawRegion of item.regions) {
      const region = rawRegion.trim();
      if (region === "") continue;
      const key = JSON.stringify([region, dates, minMinute, maxMinute, exclusions]);
      if (!seen.has(key)) {
        seen.set(key, { region, key });
      }
    }
  }
  return [...seen.values()].sort((a, b) => cmpStr(a.key, b.key));
}

/**
 * 슬랙 섭외 요청의 변경 서명 — 연동 꺼짐이면 null, 켜짐·0개면 "n0-empty", 그 밖은 `n<개수>-<FNV-1a 8자리 소문자 16진수>`.
 */
export function slackNoticeSignature(autoEnabled: boolean, items: readonly NoticeSigItem[]): string | null {
  if (!autoEnabled) return null;
  const entries = noticeSigEntries(items);
  if (entries.length === 0) return "n0-empty";
  const joined = entries.map((e) => e.key).join("\n");
  const hex = fnv1a32(joined).toString(16).padStart(8, "0");
  return `n${entries.length}-${hex}`;
}

/** 서버·저장소에서 받은 값이 유효한 변경 서명 글꼴인지 확인한다. */
export function isNoticeSig(value: unknown): value is string {
  return typeof value === "string" && NOTICE_SIG_RE.test(value);
}
