// 한국 공휴일 — 이 표가 한 벌뿐인 정본이다(NO.1007에서 ERP src/lib/alimtalk/holidays.ts 를 옮겼다).
//  ① ERP 알림톡 발송 예정 달력 표시 + 자동발송 '주말·공휴일 제외' 판정(발송 행동 결정 데이터) ② 오토콜 성과 차트의 영업일 거르기.
//  ③ 오토콜 성과 탭 조회율 — 방문접수한 다음 영업일(nextBusinessDay)이 오기 전 접수는 조회율에서 뺀다(NO.1033).
// 고정 공휴일(MM-DD) + 음력/대체/선거 등 가변 공휴일(YYYY-MM-DD). 2025~2027 수록.
// ⚠ 유지보수: 대체공휴일·음력 공휴일은 매년 관보로 확정된다. 이 표가 마지막 수록 연도(2027)를 넘기면
//  그 뒤 자동발송이 실제 공휴일에 나갈 수 있으니, 매년 말 다음 해 공휴일을 공식 자료로 확인해 갱신할 것.

const FIXED: Record<string, string> = {
  "01-01": "신정",
  "03-01": "삼일절",
  "05-05": "어린이날",
  "06-06": "현충일",
  "08-15": "광복절",
  "10-03": "개천절",
  "10-09": "한글날",
  "12-25": "성탄절",
};

// 가변(음력·대체·임시·선거) — 연도별 실제 날짜
const VARIABLE: Record<string, string> = {
  // 2025
  "2025-01-27": "임시공휴일",
  "2025-01-28": "설날",
  "2025-01-29": "설날",
  "2025-01-30": "설날",
  "2025-03-03": "삼일절 대체공휴일",
  "2025-05-05": "부처님오신날",
  "2025-05-06": "대체공휴일",
  "2025-06-03": "제21대 대통령선거",
  "2025-10-05": "추석",
  "2025-10-06": "추석",
  "2025-10-07": "추석",
  "2025-10-08": "추석 대체공휴일",
  // 2026
  "2026-02-16": "설날",
  "2026-02-17": "설날",
  "2026-02-18": "설날",
  "2026-03-02": "삼일절 대체공휴일",
  "2026-05-24": "부처님오신날",
  "2026-05-25": "대체공휴일",
  "2026-06-03": "전국동시지방선거",
  "2026-08-17": "광복절 대체공휴일", // 08-15(토) 대체
  "2026-09-24": "추석",
  "2026-09-25": "추석",
  "2026-09-26": "추석",
  "2026-10-05": "개천절 대체공휴일", // 10-03(토) 대체
  // 2027
  "2027-02-06": "설날",
  "2027-02-07": "설날",
  "2027-02-08": "설날",
  "2027-02-09": "설날 대체공휴일",
  "2027-05-01": "노동절",
  "2027-05-03": "노동절 대체공휴일", // 05-01(토) 대체
  "2027-05-13": "부처님오신날",
  "2027-07-17": "제헌절",
  "2027-07-19": "제헌절 대체공휴일", // 07-17(토) 대체
  "2027-08-16": "광복절 대체공휴일", // 08-15(일) 대체
  "2027-09-14": "추석",
  "2027-09-15": "추석",
  "2027-09-16": "추석",
  "2027-10-04": "개천절 대체공휴일", // 10-03(일) 대체
  "2027-10-11": "한글날 대체공휴일", // 10-09(토) 대체
  "2027-12-27": "성탄절 대체공휴일", // 12-25(토) 대체
};

/**
 * 가변 공휴일(음력·대체·선거)이 수록된 **마지막 연도**.
 *
 * ★이 해를 넘기면 설날·추석·대체공휴일이 조용히 평일로 세어진다 — 오류도 로그도 없이
 *   "쉬는 날"이 사라져 목표 계산의 평일 수가 부풀고 경보가 둔해진다.
 *   그래서 쓰는 쪽이 기계적으로 알아챌 수 있게 값으로 내보낸다(적대적 리뷰 2026-08-04).
 */
export const HOLIDAYS_MAX_YEAR = 2027;

/** "YYYY-MM-DD" → 공휴일 이름(없으면 null) */
export function getHoliday(dateKey: string): string | null {
  if (!dateKey) return null;
  if (VARIABLE[dateKey]) return VARIABLE[dateKey];
  const mmdd = dateKey.slice(5); // MM-DD
  if (FIXED[mmdd]) return FIXED[mmdd];
  return null;
}

/** 일요일/공휴일 여부(빨간 날) */
export function isRedDay(dateKey: string, weekday: number): boolean {
  return weekday === 0 || getHoliday(dateKey) != null;
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" 가 영업일(토·일·공휴일이 아닌 날)인가. 달력에 없는 날짜·빈 글자는 거짓 */
export function isBusinessDay(dateKey: string): boolean {
  if (!DAY_KEY_RE.test(dateKey)) return false;
  const t = new Date(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(t.getTime()) || t.toISOString().slice(0, 10) !== dateKey) return false;
  return t.getUTCDay() !== 6 && !isRedDay(dateKey, t.getUTCDay());
}

/** 다음 영업일을 찾을 때 넘겨 볼 최대 날 수 — 가장 긴 연휴(설·추석+주말+대체)도 열흘 안이다 */
const NEXT_BUSINESS_DAY_LIMIT = 31;

/**
 * "YYYY-MM-DD" 다음의 첫 영업일(그날은 넣지 않는다) — 금요일이면 월요일, 연휴 전날이면 연휴 뒤 첫 영업일(NO.1033).
 * 달력에 없는 날짜·빈 글자는 빈 글자. 오토콜 성과 탭이 「방문접수한 다음 영업일이 왔는가」를 볼 때 쓴다.
 */
export function nextBusinessDay(dateKey: string): string {
  if (!DAY_KEY_RE.test(dateKey)) return "";
  const t = new Date(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(t.getTime()) || t.toISOString().slice(0, 10) !== dateKey) return "";
  for (let i = 1; i <= NEXT_BUSINESS_DAY_LIMIT; i++) {
    const next = new Date(t.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    if (isBusinessDay(next)) return next;
  }
  return "";
}
