// NO.813 「낱말 여러 개 넣기」 — 쉼표로 적은 낱말마다 「고른 칸 · 포함하지 않음 · 낱말」 조건 줄을 만든다(시험: bulk-words.test.ts).
// 줄은 따로 쌓이므로 모두 AND 로 걸린다 — 낱말 하나라도 들어간 줄은 빠진다. 공용 필터 칸의 뜻(한 줄에 낱말 하나)은 그대로 둔다.
// 서버가 받는 조건은 20줄·값 200자까지라(run-filters.ts) 넘는 낱말은 넣지 않고 그 수를 알려 준다.
import { genItemId, type FilterItem } from "@wedly/ui-shared";

// 서버(ERP run-filters.ts)가 받는 조건 줄 수·값 글자 수 상한과 같은 값 — 서버 값을 바꾸면 여기도 같이 바꾼다
export const MAX_CONDITIONS = 20;
export const MAX_VALUE_LENGTH = 200;

export interface WordField {
  key: string;
  label: string;
  type: string;
}

export interface BulkAddResult {
  items: FilterItem[];
  added: number;
  /** 같은 칸에 같은 낱말의 「포함하지 않음」 줄이 이미 있어 건너뛴 수 */
  duplicate: number;
  /** 조건 줄 상한에 걸려 넣지 못한 수 */
  overflow: number;
  /** 값 글자 수 상한을 넘어 넣지 못한 수 */
  tooLong: number;
  /** 상한에 걸려 넣지 못한 낱말 — 입력칸에 남겨 무엇이 빠졌는지 보이게 한다 */
  left: string[];
}

/** 쉼표(, ， 、)·줄바꿈으로 나누고 앞뒤 빈칸을 지운다 — 빈 낱말은 버리고 같은 낱말은 한 번만 */
export function splitWords(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(/[,，、\n]/)) {
    const word = part.trim();
    if (word !== "" && !out.includes(word)) out.push(word);
  }
  return out;
}

const sameExclude = (it: FilterItem, field: string, word: string): boolean =>
  it.field === field && it.operator === "not_contains" && typeof it.value === "string" && it.value.trim() === word;

/** 낱말마다 「포함하지 않음」 줄을 기존 줄 뒤에 붙인다. 받은 목록은 고치지 않는다. */
export function addExcludeWords(items: readonly FilterItem[], field: string, raw: string): BulkAddResult {
  const next = [...items];
  const result = { added: 0, duplicate: 0, overflow: 0, tooLong: 0 };
  const left: string[] = [];
  for (const word of splitWords(raw)) {
    if (next.some((it) => sameExclude(it, field, word))) result.duplicate += 1;
    else if (word.length > MAX_VALUE_LENGTH) {
      result.tooLong += 1;
      left.push(word);
    } else if (next.length >= MAX_CONDITIONS) {
      result.overflow += 1;
      left.push(word);
    } else {
      next.push({ id: genItemId(), field, operator: "not_contains", value: word });
      result.added += 1;
    }
  }
  return { items: next, ...result, left };
}

/** 넣은 뒤 보이는 한 줄 — 넣은 게 있을 때만 저장 안내를 붙인다 */
export function bulkResultText(r: Pick<BulkAddResult, "added" | "duplicate" | "overflow" | "tooLong">): string {
  const parts = [r.added > 0 ? `낱말 ${r.added}개를 넣었습니다.` : "넣은 낱말이 없습니다."];
  if (r.duplicate > 0) parts.push(`이미 있는 ${r.duplicate}개는 건너뛰었습니다.`);
  if (r.overflow > 0) parts.push(`조건은 ${MAX_CONDITIONS}줄까지라 ${r.overflow}개는 넣지 못했습니다.`);
  if (r.tooLong > 0) parts.push(`${MAX_VALUE_LENGTH}자가 넘는 ${r.tooLong}개는 넣지 못했습니다.`);
  if (r.added > 0) parts.push("저장을 눌러야 적용됩니다.");
  return parts.join(" ");
}

/** 낱말을 넣을 수 있는 칸 — 글자 칸(상호명·글)만. 선택·날짜 칸은 「포함하지 않음」이 없다. */
export function wordFields<T extends WordField>(fields: readonly T[]): T[] {
  return fields.filter((f) => f.type === "title" || f.type === "text");
}

/** 처음 고른 칸 — 상호명(제목 칸)이 있으면 그것, 없으면 첫 칸 */
export function defaultWordField(fields: readonly WordField[]): string {
  return (fields.find((f) => f.type === "title") ?? fields[0])?.key ?? "";
}
