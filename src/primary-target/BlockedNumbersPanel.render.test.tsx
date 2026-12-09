// 「수신거부·없는 번호」 탭 — 이 목록은 보기만 하고(걸기·방문접수 단추 없음), 불러오기에 실패하면 옛 줄·「없습니다」 대신
// 오류와 「다시 불러오기」만 보이며, 쪽·검색어를 빨리 바꿔도 늦게 온 옛 답은 버린다.
// 이 저장소의 시험은 node 환경뿐이라(브라우저 흉내 없음) 목록 칸은 정적 렌더로, 불러오기·옛 답 버리기는
// 화면이 쓰는 같은 도우미로, 화면이 그 도우미를 같은 모양으로 쓰는지는 소스 계약으로 잠근다.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BlockedRowsBody } from "./BlockedNumbersPanel";
import {
  BLOCKED_LOAD_FAILED,
  BLOCKED_LOAD_OFFLINE,
  blockedBodyState,
  createLatestOnly,
  loadBlockedPage,
  type BlockedBodyState,
} from "./blocked-view";
import { APP_PRIMARY_TARGET_ENDPOINTS } from "./endpoints";
import type { ExternalPrimaryRow } from "./types";

// 앱이 넘기는 목록 주소 — 도우미는 주소를 갖지 않고 받는다.
const ROWS_URL = APP_PRIMARY_TARGET_ENDPOINTS.rows;

const ROW: ExternalPrimaryRow = {
  id: "b1",
  companyName: "마루전기",
  ceoName: "김대표",
  phone: "010-1111-2222",
  businessAddress: "서울 강남구 테헤란로 1",
  businessType: "법인",
  bizno: "",
  progressStatus: "대기",
  dbCategory: "",
  mainBusiness: "",
  lastYearRevenue: "",
  employeeCount: "",
  customerMessage: "",
  registeredAt: "2026-12-01",
  visitTaxEntryId: "",
  visitLinkedAt: "",
  visited: false,
  latestMemo: "",
  commentCount: 0,
  callable: false,
  rank: 1,
  skipReason: "refused",
  skipReasonLabel: "수신거부",
};

function body(state: BlockedBodyState, opts: { rows?: ExternalPrimaryRow[]; error?: string; query?: string } = {}) {
  return renderToStaticMarkup(
    <table>
      <tbody>
        <BlockedRowsBody
          state={state}
          rows={opts.rows ?? []}
          query={opts.query ?? ""}
          error={opts.error ?? ""}
          onRetry={() => undefined}
        />
      </tbody>
    </table>,
  );
}

describe("수신거부·없는 번호 목록 칸", () => {
  it("줄에는 전화 걸기·방문접수 같은 단추나 링크가 없다(보기만)", () => {
    const html = body("rows", {
      rows: [ROW, { ...ROW, id: "b2", companyName: "푸른상사", skipReason: "dead-number", skipReasonLabel: "" }],
    });
    expect(html).toContain("마루전기");
    expect(html).toContain("푸른상사");
    expect(html).toContain("수신거부");
    expect(html).toContain("결번");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("tel:");
    expect(html).not.toContain("onclick");
  });

  it("불러오기 실패면 오류와 「다시 불러오기」만 보이고 「없습니다」나 옛 줄은 보이지 않는다", () => {
    const html = body("error", { rows: [ROW], error: "목록을 불러오지 못했습니다." });
    expect(html).toContain('role="alert"');
    expect(html).toContain("목록을 불러오지 못했습니다.");
    expect(html).toContain(">다시 불러오기</button>");
    expect(html).not.toContain("없습니다</p>");
    expect(html).not.toContain("마루전기");
  });

  it("비어 있으면 검색어 유무에 따라 「없습니다」 글을 고른다", () => {
    expect(body("empty")).toContain("수신거부·없는 번호가 없습니다");
    expect(body("empty", { query: "가나" })).toContain("검색 결과가 없습니다");
    expect(body("loading")).toContain("불러오는 중입니다");
    expect(body("disabled")).toContain("연동이 꺼져 있습니다");
  });
});

describe("목록 칸 상태 순서 — 불러오는 중 → 실패 → 연동 꺼짐 → 비어 있음 → 줄", () => {
  const base = { loading: false, hasData: true, error: "", disabled: false, rowCount: 3 };

  it("처음 불러오는 중이면 불러오는 중, 쪽을 넘기는 중이면 옛 줄을 그대로 둔다", () => {
    expect(blockedBodyState({ ...base, loading: true, hasData: false, rowCount: 0 })).toBe("loading");
    expect(blockedBodyState({ ...base, loading: true })).toBe("rows");
  });

  it("실패는 연동 꺼짐·비어 있음보다 먼저 보이고, 다시 불러오는 동안은 불러오는 중이다", () => {
    expect(blockedBodyState({ ...base, hasData: false, error: "실패", rowCount: 0 })).toBe("error");
    expect(blockedBodyState({ ...base, error: "실패", disabled: true })).toBe("error");
    expect(blockedBodyState({ ...base, loading: true, hasData: false, error: "실패", rowCount: 0 })).toBe("loading");
  });

  it("실패가 없으면 연동 꺼짐 → 비어 있음 → 줄 순서다", () => {
    expect(blockedBodyState({ ...base, disabled: true })).toBe("disabled");
    expect(blockedBodyState({ ...base, rowCount: 0 })).toBe("empty");
    expect(blockedBodyState(base)).toBe("rows");
  });
});

describe("한 쪽 불러오기", () => {
  const okData = { rows: [ROW], page: { number: 2, size: 50, total: 51, pages: 2, query: "" } };

  it("늘 view=blocked 로 묻고 성공이면 받은 내용을 돌려준다", async () => {
    const asked: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return new Response(JSON.stringify({ success: true, data: okData }), { status: 200 });
    }) as typeof fetch;
    const result = await loadBlockedPage(fetchImpl, ROWS_URL, 2, "가나", 50);
    expect(asked).toEqual(["/api/primary-autocall/rows?view=blocked&page=2&size=50&q=%EA%B0%80%EB%82%98"]);
    expect(result).toEqual({ ok: true, data: okData });
  });

  it("서버가 실패로 답하면 그 글을, 글이 없거나 형식이 깨졌으면 기본 글을 돌려준다(던지지 않는다)", async () => {
    const withMessage = vi.fn(
      async () => new Response(JSON.stringify({ success: false, error: { message: "권한이 없습니다" } }), { status: 403 }),
    );
    expect(await loadBlockedPage(withMessage as unknown as typeof fetch, ROWS_URL, 1, "", 50)).toEqual({
      ok: false,
      message: "권한이 없습니다",
    });
    const broken = vi.fn(async () => new Response("<html>", { status: 502 }));
    expect(await loadBlockedPage(broken as unknown as typeof fetch, ROWS_URL, 1, "", 50)).toEqual({
      ok: false,
      message: BLOCKED_LOAD_FAILED,
    });
  });

  it("연결이 끊기면 연결 안내 글을 돌려준다(던지지 않는다)", async () => {
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await loadBlockedPage(offline as unknown as typeof fetch, ROWS_URL, 1, "", 50)).toEqual({
      ok: false,
      message: BLOCKED_LOAD_OFFLINE,
    });
  });
});

describe("늦게 온 옛 답 버리기", () => {
  it("마지막으로 보낸 요청의 답만 받는다", () => {
    const gate = createLatestOnly();
    const first = gate.begin();
    const second = gate.begin();
    expect(gate.isLatest(first)).toBe(false);
    expect(gate.isLatest(second)).toBe(true);
  });

  it("창을 닫거나 다음 요청으로 넘어가면(cancel) 나가 있는 답을 모두 버린다", () => {
    const gate = createLatestOnly();
    const ticket = gate.begin();
    gate.cancel();
    expect(gate.isLatest(ticket)).toBe(false);
    expect(gate.isLatest(gate.begin())).toBe(true);
  });

  it("화면은 그 문으로 옛 답을 거르고, 실패하면 옛 줄을 버리며, 다시 불러오기가 같은 쪽도 다시 묻는다", () => {
    const src = readFileSync(new URL("./BlockedNumbersPanel.tsx", import.meta.url), "utf8");
    expect(src).toContain("if (!gate.isLatest(ticket)) return;");
    expect(src).toContain("return () => gate.cancel();");
    expect(src).toMatch(/\} else \{\s*\/\/[^\n]*\n\s*setData\(null\);\s*setError\(result\.message\);/);
    expect(src).toContain("}, [rowsUrl, page, query, reload]);");
    expect(src).toContain("onRetry={() => setReload((n) => n + 1)}");
    // 실패로 줄 정보가 없으면 쪽 정보는 지금 쪽 번호로 돌아가 「이전」을 누를 수 있다
    expect(src).toMatch(/const pageInfo = data\?\.page \?\? \{\s*number: page,/);
  });
});
