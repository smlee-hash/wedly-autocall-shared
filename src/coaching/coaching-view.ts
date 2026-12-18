// NO.1014 오토콜 응대 코칭 — 직원 순위·우수 응대 고르기·모음 거르기·설정 검사.
// React·DOM·fetch 가 없는 순수 함수라 서버(ERP)도 `@wedly/autocall-shared/coaching/view` 로 같은 계산을 쓴다.
import { COACH_PERIOD_DAYS, DEFAULT_COACH_CONFIG, OBJECTION_KIND_LABEL } from "./types";
import type {
  CoachApp,
  CoachConfig,
  CoachExample,
  CoachPeriodDays,
  CoachScope,
  ObjectionKind,
  ObjectionLibraryKind,
  StaffCounts,
  StaffRankRow,
} from "./types";

/** 코칭 문구를 가져오는 상위 직원 수 */
const COACH_TOP = 3;

/** 앱별로 따로 볼 때 줄을 늘어놓는 앱 순서 */
const APP_ORDER: CoachApp[] = ["erp", "illua"];

type RankConfig = Pick<CoachConfig, "visitWeight" | "minCalls" | "scope">;

/** userId 글자 순(언어 설정과 상관없이 서버·화면이 같게) */
function compareId(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** 연결 통화 많은 순 → 같으면 userId 순 */
function byConnectedThenId(a: StaffCounts, b: StaffCounts): number {
  return b.connected - a.connected || compareId(a.userId, b.userId);
}

/** 숫자만 있는 줄에 비율을 채운다(점수·순위는 아직 없음). 받은 객체는 건드리지 않는다. */
function toRow(s: StaffCounts): StaffRankRow {
  return {
    userId: s.userId,
    name: s.name,
    app: s.app,
    connected: s.connected,
    visits: s.visits,
    lookups: s.lookups,
    visitRate: s.connected > 0 ? s.visits / s.connected : 0,
    lookupRate: s.visits > 0 ? s.lookups / s.visits : 0,
    score: null,
    rank: null,
    coaching: false,
  };
}

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** 순위에 든 직원 한 묶음 — 이 묶음만의 평균으로 점수를 내고 순서를 매긴다. */
function rankGroup(group: StaffRankRow[], visitWeight: number): StaffRankRow[] {
  if (group.length === 0) return [];
  const avgV = mean(group.map((r) => r.visitRate));
  const avgL = mean(group.map((r) => r.lookupRate));
  const w = visitWeight / 100;
  const scored = group.map((row) => ({
    row,
    score: ((avgV > 0 ? row.visitRate / avgV : 0) * w + (avgL > 0 ? row.lookupRate / avgL : 0) * (1 - w)) * 100,
  }));
  scored.sort((a, b) => b.score - a.score || byConnectedThenId(a.row, b.row));
  return scored.map(({ row, score }, i) => ({ ...row, score, rank: i + 1, coaching: i < COACH_TOP }));
}

/**
 * 직원 순위표. 점수 = (내 방문접수율 ÷ 평균) × 방문 비중 + (내 조회율 ÷ 평균) × 조회 비중, ×100(반올림하지 않는다).
 * 평균은 연결 통화가 minCalls 이상인 직원만으로 낸다. 줄 순서: 순위 줄(앱별이면 ERP → 컨설턴트 앱) → 순위 밖 줄.
 */
export function rankStaff(stats: StaffCounts[], config: RankConfig): StaffRankRow[] {
  const rows = stats.map(toRow);
  const ranked = rows.filter((r) => r.connected >= config.minCalls);
  const outside = rows.filter((r) => r.connected < config.minCalls).sort(byConnectedThenId);
  const groups = config.scope === "per-app" ? APP_ORDER.map((app) => ranked.filter((r) => r.app === app)) : [ranked];
  return [...groups.flatMap((g) => rankGroup(g, config.visitWeight)), ...outside];
}

/** 점수 글자 — 반올림 정수, 순위 밖은 「–」 */
export function formatScore(score: number | null): string {
  return score === null ? "–" : String(Math.round(score));
}

/** 비율(0~1) 글자 — 정수 퍼센트 */
export function formatRate(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

/** 점수 막대 폭(%) — 1위 점수 대비, 0~100 */
export function scoreBarPct(score: number | null, topScore: number): number {
  if (score === null || topScore <= 0) return 0;
  return Math.min(100, Math.max(0, (score / topScore) * 100));
}

/** 이 유형의 우수 응대를 순위 순으로 limit 개. 본인 응대는 빼고 다음 순위로 채운다. */
export function pickExamples(examples: CoachExample[], kind: ObjectionKind, viewerUserId: string, limit: number): CoachExample[] {
  return examples
    .filter((e) => e.kind === kind && e.staffUserId !== viewerUserId)
    .sort((a, b) => a.staffRank - b.staffRank)
    .slice(0, Math.max(0, limit));
}

/**
 * 반론 응대 모음 거르기. 유형을 고르면 그 유형만, 검색어는 띄어쓴 낱말 중 하나라도 맞으면 남긴다
 * (대표 고객 말·유형 이름·응대 안의 고객 말과 응대 글에서 찾고, 끝말을 뗀 꼴과 유형 대표 낱말로도 찾는다). 결과는 자주 나온 순.
 */
export function filterLibrary(kinds: ObjectionLibraryKind[], selected: ObjectionKind | "all", query: string): ObjectionLibraryKind[] {
  const words = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== "");
  const kept = kinds.filter((k) => {
    if (selected !== "all" && k.kind !== selected) return false;
    if (words.length === 0) return true;
    const haystack = [k.quote, OBJECTION_KIND_LABEL[k.kind], ...k.examples.flatMap((e) => [e.customerQuote, e.replyText])]
      .join("\n")
      .toLowerCase();
    const keywords = KIND_KEYWORDS[k.kind];
    return words.some((word) =>
      queryStems(word).some(
        (stem) => haystack.includes(stem) || keywords.some((kw) => stem.includes(kw) || (stem.length >= 2 && kw.startsWith(stem))),
      ),
    );
  });
  return kept.sort((a, b) => b.count30d - a.count30d);
}

/** 검색 낱말 끝에 붙는 말(긴 것부터). 떼고 나서 2글자 이상 남을 때만 뗀다 — 「비싸요」→「비싸」, 「바빠서요」→「바빠」. */
const QUERY_ENDINGS = ["는데요", "거든요", "데요", "어요", "아요", "에요", "예요", "세요", "서요", "해요", "네요", "는데", "요", "면", "다", "서", "데"];

/** 낱말 그대로 + 끝말을 뗀 꼴 */
function queryStems(word: string): string[] {
  for (const ending of QUERY_ENDINGS) {
    if (word.endsWith(ending) && word.length - ending.length >= 2) return [word, word.slice(0, -ending.length)];
  }
  return [word];
}

/**
 * 유형마다 고객이 흔히 쓰는 낱말 — 모음에 실린 고객 말 몇 줄과 꼴이 달라도(「비싼데요」·「바쁘다」) 그 유형을 찾게 한다.
 * 검색 낱말이 이 낱말을 품거나, 두 글자 이상 검색 낱말이 이 낱말의 앞부분이면 맞다.
 */
const KIND_KEYWORDS: Record<ObjectionKind, string[]> = {
  price: ["비싸", "비싼", "수수료", "얼마", "금액", "가격", "비용", "돈"],
  trust: ["번호", "어디서", "사기", "의심", "믿", "피싱"],
  timing: ["바빠", "바쁘", "바쁜", "나중", "시간", "지금은"],
  fit: ["해당", "벤처", "필요 없", "필요없", "우리는"],
  decision: ["상의", "세무사", "생각해", "연락드"],
  other: [],
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** min~max 안의 10의 배수 정수인가 */
function isTenStep(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max && value % 10 === 0;
}

function isPeriodDays(value: unknown): value is CoachPeriodDays {
  return COACH_PERIOD_DAYS.some((days) => days === value);
}

function isScope(value: unknown): value is CoachScope {
  return value === "together" || value === "per-app";
}

/** 관리자 저장 요청 검사(엄격) — 네 칸이 모두 맞아야 한다. 틀리거나 객체가 아니면 null, 남는 칸은 버린다. */
export function parseCoachConfig(raw: unknown): CoachConfig | null {
  const rec = asRecord(raw);
  if (rec === null) return null;
  const { visitWeight, minCalls, periodDays, scope } = rec;
  if (!isTenStep(visitWeight, 0, 100) || !isTenStep(minCalls, 10, 100) || !isPeriodDays(periodDays) || !isScope(scope)) return null;
  return { visitWeight, periodDays, minCalls, scope };
}

/** 저장된 설정 읽기(관대) — 칸마다 규칙에 맞으면 그 값, 아니면 기본값의 그 칸 */
export function normalizeCoachConfig(raw: unknown): CoachConfig {
  const rec: Record<string, unknown> = asRecord(raw) ?? {};
  const { visitWeight, minCalls, periodDays, scope } = rec;
  return {
    visitWeight: isTenStep(visitWeight, 0, 100) ? visitWeight : DEFAULT_COACH_CONFIG.visitWeight,
    periodDays: isPeriodDays(periodDays) ? periodDays : DEFAULT_COACH_CONFIG.periodDays,
    minCalls: isTenStep(minCalls, 10, 100) ? minCalls : DEFAULT_COACH_CONFIG.minCalls,
    scope: isScope(scope) ? scope : DEFAULT_COACH_CONFIG.scope,
  };
}
