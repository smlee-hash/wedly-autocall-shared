// 「수신거부·없는 번호」 탭 — 오토콜이 절대 걸지 않는 번호를 모아 보기만 하는 목록의 순수 도우미.
import type { ExternalPrimaryRow, ExternalPrimaryRowsData } from "./types";

export const BLOCKED_TAB_LABEL = "수신거부·없는 번호";

/** 이 탭 목록은 ERP 에 view=blocked 로 따로 묻는다 — 기본 오토콜 목록과 섞이지 않는다. */
export function buildBlockedRowsQuery(page: number, q: string, size: number): string {
  const params = new URLSearchParams({
    view: "blocked",
    page: String(page),
    size: String(size),
  });
  if (q) params.set("q", q);
  return params.toString();
}

/** 줄이 왜 이 탭에 있는지 — ERP 가 준 이름표를 먼저 쓰고, 없으면 까닭 값으로 정한다. */
export function blockedReasonText(row: Pick<ExternalPrimaryRow, "skipReason" | "skipReasonLabel">): string {
  if (row.skipReasonLabel) return row.skipReasonLabel;
  return row.skipReason === "dead-number" ? "결번" : "수신거부";
}

/** 탭 단추 옆 숫자 — 칸을 아직 안 주는 옛 ERP 면 숫자를 보이지 않는다. */
export function blockedCountBadge(count: number | undefined): string {
  if (count === undefined || !Number.isFinite(count) || count < 0) return "";
  return Math.floor(count).toLocaleString("ko-KR");
}

/** 목록 칸에 무엇을 보일지 — 불러오는 중 → 실패 → 연동 꺼짐 → 비어 있음 → 줄 순서로 정한다.
 *  실패면 옛 줄이나 「없습니다」 대신 오류와 「다시 불러오기」만 보인다. */
export type BlockedBodyState = "loading" | "error" | "disabled" | "empty" | "rows";

export function blockedBodyState(s: {
  loading: boolean;
  hasData: boolean;
  error: string;
  disabled: boolean;
  rowCount: number;
}): BlockedBodyState {
  if (s.loading && !s.hasData) return "loading";
  if (s.error && !s.loading) return "error";
  if (s.disabled) return "disabled";
  return s.rowCount === 0 ? "empty" : "rows";
}

export type BlockedLoadResult = { ok: true; data: ExternalPrimaryRowsData } | { ok: false; message: string };

export const BLOCKED_LOAD_FAILED = "수신거부·없는 번호 목록을 불러오지 못했습니다.";
export const BLOCKED_LOAD_OFFLINE = "연결이 끊겨 목록을 불러오지 못했습니다. 인터넷을 확인한 뒤 다시 불러와 주세요.";

/** 한 쪽을 묻는다 — 실패도 글로 돌려주고 던지지 않는다. `rowsUrl` 은 앱이 넘긴 목록 주소(`endpoints.rows`)다. */
export async function loadBlockedPage(
  fetchImpl: typeof fetch,
  rowsUrl: string,
  page: number,
  q: string,
  size: number,
): Promise<BlockedLoadResult> {
  try {
    const res = await fetchImpl(`${rowsUrl}?${buildBlockedRowsQuery(page, q, size)}`, {
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success || !json.data) {
      return {
        ok: false,
        message: json?.error?.message || BLOCKED_LOAD_FAILED,
      };
    }
    return { ok: true, data: json.data as ExternalPrimaryRowsData };
  } catch {
    return { ok: false, message: BLOCKED_LOAD_OFFLINE };
  }
}

/** 마지막으로 보낸 요청의 답만 받는 문 — 쪽·검색어를 빨리 바꾸면 늦게 온 옛 답은 버린다. */
export function createLatestOnly(): {
  begin(): number;
  isLatest(ticket: number): boolean;
  cancel(): void;
} {
  let latest = 0;
  return {
    begin() {
      latest += 1;
      return latest;
    },
    isLatest(ticket) {
      return ticket === latest;
    },
    /** 창을 닫거나 다음 요청으로 넘어갈 때 — 나가 있는 답을 모두 버린다 */
    cancel() {
      latest += 1;
    },
  };
}
