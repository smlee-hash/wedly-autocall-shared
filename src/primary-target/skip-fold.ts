// 「빠지는 번호 N개」 접기 — 공용 막대(AutocallBar)와 같은 줄·같은 차례·같은 글. 줄은 공용 까닭 표(차례·이름)로 만든다.
import { EXCLUSION_DISPLAY_ORDER, EXCLUSION_LABELS } from "../rules";

export const NO_SKIP_TEXT = "빠지는 번호가 없습니다";

export interface SkipFoldRow {
  key: string;
  label: string;
  count: number;
}

export interface SkipFold {
  /** 걸린 번호가 있는 까닭만, 공용 화면 차례대로 */
  rows: SkipFoldRow[];
  total: number;
}

/**
 * 접기 내용 — 오토콜이 도는 동안(running)이나 목록이 아직 건너뜀 칸을 안 줬으면 접기 자체가 없다(null).
 * 숫자가 아닌 값·유한하지 않은 값은 0 으로 보고, 화면에 늘어놓지 않는 까닭(recent-call 등)은 줄이 되지 않는다.
 */
export function buildSkipFold(skipped: Record<string, number> | null | undefined, running: boolean): SkipFold | null {
  if (running || skipped === null || skipped === undefined) return null;
  const rows: SkipFoldRow[] = [];
  for (const reason of EXCLUSION_DISPLAY_ORDER) {
    const raw: unknown = skipped[reason];
    const count = typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
    if (count === 0) continue;
    rows.push({ key: reason, label: EXCLUSION_LABELS[reason], count });
  }
  return { rows, total: rows.reduce((sum, row) => sum + row.count, 0) };
}

export function skipButtonLabel(total: number): string {
  return `빠지는 번호 ${total.toLocaleString("ko-KR")}개`;
}

/** 이번 바퀴에 이미 건 번호 줄만 진한 남색 — 공용 막대와 같다 */
export function skipRowClass(key: string): string {
  return key === "round-called"
    ? "flex justify-between gap-2 text-wedly-sub text-wedly-navy"
    : "flex justify-between gap-2 text-wedly-sub text-wedly-t2";
}

/** 접기를 펼쳤을 때 줄 목록 칸의 모양 — 공용 막대와 같다(위 간격은 놓는 쪽이 정한다: 이 앱의 막대는 칸 사이 간격이 이미 있다) */
export const SKIP_LIST_CLASS =
  "grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-4 gap-y-1.5 rounded-wedly-btn border border-wedly-bd bg-wedly-bg-page px-3 py-2.5";
