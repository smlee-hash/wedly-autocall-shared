import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrimaryResultModal, { type ResultDraft } from "./PrimaryResultModal";
import type { ExternalPrimaryRow } from "./types";

const ROW: ExternalPrimaryRow = {
  id: "e1",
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
  callable: true,
  rank: 1,
  skipReason: null,
  skipReasonLabel: "",
};

const noop = async () => ({ ok: true });

type AttemptProps = Partial<Parameters<typeof PrimaryResultModal>[0]>;

function attempt(props: AttemptProps = {}): string {
  return renderToStaticMarkup(
    <PrimaryResultModal
      mode="attempt"
      companyName="마루전기"
      phoneText="010-****-2222"
      addressText=""
      phoneMasked="010-****-2222"
      detailRow={null}
      callingDetail={ROW}
      onClose={() => undefined}
      onSubmit={noop}
      {...props}
    />,
  );
}

/** 저장 단추 태그 안쪽(속성) — 단추 글자가 「결과 저장」인 단추. */
function saveButtonAttrs(html: string): string {
  const match = html.match(/<button([^>]*)>(?:결과 저장|방문접수 저장|저장 중…)<\/button>/);
  if (!match) throw new Error("저장 단추가 그려져야 한다");
  return match[1];
}

const labelsInOrder = (html: string) => [...html.matchAll(/<dt[^>]*>([^<]+)<\/dt>/g)].map((m) => m[1]);

describe("PrimaryResultModal — 통화 창 하나(attempt)", () => {
  it("통화 단계(발신 중) — 제목·상태 딱지·다섯 칸 순서(구글 시트 첫 등록일 포함)·저장 안내", () => {
    const html = attempt({ phase: "calling", connected: false, initialPick: "부재" });
    expect(html).toContain("지금 전화 거는 업체");
    expect(html).toContain("발신 중");
    expect(html).not.toContain("통화 연결됨");
    expect(html).not.toContain("통화 끝남");
    expect(labelsInOrder(html)).toEqual(["기업명", "대표자명", "연락처", "주소", "구글 시트 첫 등록일"]);
    expect(html).toContain("통화가 끝나면 저장할 수 있습니다");
  });

  it("통화 단계(받음) — 통화 연결됨", () => {
    const html = attempt({ phase: "calling", connected: true });
    expect(html).toContain("지금 전화 거는 업체");
    expect(html).toContain("통화 연결됨");
    expect(html).not.toContain("발신 중");
  });

  it("통화 단계에서도 결과 고르기·메모·방문일시를 적을 수 있지만 「결과 저장」은 눌리지 않는다", () => {
    const html = attempt({ phase: "calling", connected: true, initialPick: "부재" });
    expect(html).toContain('aria-label="통화 결과"');
    expect(html).toContain("<textarea");
    expect(html).toContain('type="datetime-local"');
    // 결과 단추는 눌린다(저장 중이 아니므로 disabled 가 없다)
    const pickButtons = [...html.matchAll(/<button([^>]*)aria-pressed="[^"]*"([^>]*)>/g)];
    expect(pickButtons.length).toBeGreaterThan(0);
    for (const [, a, b] of pickButtons) expect(`${a}${b}`).not.toContain('disabled=""');
    // 결과를 골랐어도 통화 단계의 저장 단추는 막혀 있다
    expect(saveButtonAttrs(html)).toContain('disabled=""');
  });

  it("결과 단계 — 제목은 「통화 결과 저장」, 상태 딱지는 「통화 끝남」, 저장 안내가 없고 결과를 고르면 저장이 눌린다", () => {
    const html = attempt({ phase: "result", connected: true, initialPick: "부재" });
    expect(html).toContain("통화 결과 저장");
    expect(html).toContain("통화 끝남");
    expect(html).not.toContain("지금 전화 거는 업체");
    expect(html).not.toContain("통화가 끝나면 저장할 수 있습니다");
    expect(labelsInOrder(html)).toEqual(["기업명", "대표자명", "연락처", "주소", "구글 시트 첫 등록일"]);
    expect(saveButtonAttrs(html)).not.toContain('disabled=""');
    // 결과를 고르지 않으면 저장은 막혀 있다(예전과 같다)
    expect(saveButtonAttrs(attempt({ phase: "result" }))).toContain('disabled=""');
  });

  it("단계를 안 주면 결과 단계 — 예전 호출과 같다", () => {
    const html = attempt({ initialPick: "부재" });
    expect(html).toContain("통화 결과 저장");
    expect(html).toContain("통화 끝남");
  });

  it("방문접수를 고르면 저장 단추 글자가 「방문접수 저장」 — 통화 단계에서도 미리 고른 채 안내만 붙는다", () => {
    const calling = attempt({ phase: "calling", connected: true, initialPick: "방문접수" });
    expect(calling).toContain("방문접수 저장");
    expect(saveButtonAttrs(calling)).toContain('disabled=""');
    const result = attempt({ phase: "result", connected: true, initialPick: "방문접수" });
    expect(saveButtonAttrs(result)).not.toContain('disabled=""');
  });

  it("업체 자료를 읽는 동안은 가린 번호와 「불러오는 중…」, 끝내 못 읽으면 「불러오지 못했습니다」", () => {
    const loading = attempt({ phase: "calling", callingDetail: null, detailRow: null });
    expect(loading).toContain("010-****-2222");
    expect(loading).toContain("불러오는 중…");
    const failed = attempt({ phase: "calling", callingDetail: null, detailRow: null, detailLoadFailed: true });
    expect(failed).toContain("불러오지 못했습니다");
    expect(failed).not.toContain("불러오는 중…");
  });

  it("맨 위 정보는 네 칸 표 하나 — 예전의 한 줄(상호·번호·주소)은 그리지 않는다", () => {
    const html = attempt({ phase: "result", connected: true });
    expect(html).toContain("김대표");
    expect(html).toContain("010-1111-2222");
    expect(html).toContain("서울 강남구 테헤란로 1");
    expect(html.match(/<dl/g)).toHaveLength(1);
    expect(html).not.toContain("주소 미입력");
  });
});

describe("PrimaryResultModal — 닫았다 다시 떠도 적던 내용 이어받기(getDraft)", () => {
  // 통화 창은 전화를 거는 순간부터 결과 저장까지 같은 시도 번호의 창 하나다. 닫으면 창 안 상태가 사라지므로,
  // 클라이언트가 기억해 둔 draft 를 getDraft 함수로 받아 처음 값으로 그린다(결과 선택지에 「부재」는 없다 — 「재통화」로 시험한다).
  const DRAFT: ResultDraft = {
    pick: "재통화",
    memo: "QA 메모",
    visitAt: "2026-12-09T10:30",
    fields: {},
    touched: {},
    missing: [],
  };
  /** getDraft 로 그대로 돌려주는 함수. */
  const give = (d: ResultDraft | null) => () => d;

  /** 방문일시 입력칸 태그 전체. */
  const visitAtInput = (html: string): string => {
    const match = html.match(/<input[^>]*type="datetime-local"[^>]*>/);
    if (!match) throw new Error("방문일시 입력칸이 그려져야 한다");
    return match[0];
  };
  /** 눌림 표시(aria-pressed="true")가 붙은 결과 단추의 글자들. */
  const pressedChoices = (html: string): string[] =>
    [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

  it("통화 단계 — getDraft 가 draft 를 돌려주면 메모 칸·방문일시 칸 값·고른 결과가 그대로 나온다", () => {
    const html = attempt({ phase: "calling", connected: true, getDraft: give(DRAFT) });
    expect(html).toMatch(/<textarea[^>]*>QA 메모<\/textarea>/);
    expect(visitAtInput(html)).toContain('value="2026-12-09T10:30"');
    expect(pressedChoices(html)).toEqual(["재통화"]);
    // 방문일시가 차 있으면 「지우기」가 붙는다
    expect(html).toContain("지우기");
    // 통화 단계의 저장은 여전히 막혀 있다
    expect(saveButtonAttrs(html)).toContain('disabled=""');
  });

  it("결과 단계로 다시 떠도 같은 draft 를 이어받고, 결과를 골라 놨으니 저장이 눌린다", () => {
    const html = attempt({ phase: "result", connected: true, getDraft: give(DRAFT) });
    expect(html).toMatch(/<textarea[^>]*>QA 메모<\/textarea>/);
    expect(visitAtInput(html)).toContain('value="2026-12-09T10:30"');
    expect(pressedChoices(html)).toEqual(["재통화"]);
    expect(saveButtonAttrs(html)).not.toContain('disabled=""');
  });

  it("getDraft 가 없거나 null 을 돌려주면 메모·방문일시·고른 결과가 모두 비어 있다", () => {
    for (const html of [
      attempt({ phase: "calling", connected: true }),
      attempt({ phase: "calling", connected: true, getDraft: give(null) }),
      attempt({ phase: "calling", connected: true, getDraft: () => undefined as unknown as null }),
    ]) {
      expect(html).not.toContain("QA 메모");
      expect(html).toMatch(/<textarea[^>]*><\/textarea>/);
      expect(visitAtInput(html)).not.toContain("2026-12-09");
      expect(pressedChoices(html)).toEqual([]);
      expect(html).not.toContain("지우기");
    }
  });

  it("고른 결과는 draft.pick 이 initialPick 보다 앞서고, draft.pick 이 비었을 때만 initialPick 으로 돌아간다", () => {
    const over = attempt({ phase: "result", initialPick: "가망", getDraft: give({ ...DRAFT, pick: "보류" }) });
    expect(pressedChoices(over)).toEqual(["보류"]);
    const fallback = attempt({ phase: "result", initialPick: "가망", getDraft: give({ ...DRAFT, pick: null }) });
    expect(pressedChoices(fallback)).toEqual(["가망"]);
    // draft 의 메모·방문일시는 pick 이 비어 있어도 그대로 나온다
    expect(fallback).toMatch(/<textarea[^>]*>QA 메모<\/textarea>/);
  });

  it("방문접수를 골라 둔 draft 는 방문접수 안내와 「방문접수 저장」 단추까지 이어받는다", () => {
    const html = attempt({ phase: "calling", connected: true, getDraft: give({ ...DRAFT, pick: "방문접수" }) });
    expect(pressedChoices(html)).toEqual(["방문접수"]);
    expect(html).toContain("ERP 통합 DB 관리에 자동 등록됩니다");
    expect(html).toContain("방문접수 저장");
  });

  it("저장이 막혀 물어 둔 필수 칸(missing)도 이어받는다 — 「필수 칸」 안내 상자와 적던 값이 다시 나온다", () => {
    const restored = attempt({
      phase: "result",
      connected: true,
      getDraft: give({
        ...DRAFT,
        pick: "방문접수",
        fields: { 상호명: "마루전기(주)", 연락처: "010-9999-0000" },
        touched: { 상호명: true, 연락처: true },
        missing: ["상호명", "연락처"],
      }),
    });
    expect(restored).toContain("통합 DB 관리 등록에 필요한 필수 칸이 비어 있습니다");
    expect(restored).toContain("상호명 (필수)");
    expect(restored).toContain("연락처 (필수)");
    expect(restored).toMatch(/<input[^>]*value="마루전기\(주\)"[^>]*>/);
    expect(restored).toMatch(/<input[^>]*value="010-9999-0000"[^>]*>/);
    // 물어 둔 칸이 없으면 안내 상자는 그려지지 않는다
    const none = attempt({
      phase: "result",
      connected: true,
      getDraft: give({ ...DRAFT, pick: "방문접수", missing: [] }),
    });
    expect(none).not.toContain("통합 DB 관리 등록에 필요한 필수 칸이 비어 있습니다");
    // 방문접수가 아닌 결과로 바꿔 둔 draft 는 물어 둔 칸을 기억만 하고 보이지 않는다
    const other = attempt({
      phase: "result",
      connected: true,
      getDraft: give({ ...DRAFT, pick: "재통화", missing: ["상호명"] }),
    });
    expect(other).not.toContain("통합 DB 관리 등록에 필요한 필수 칸이 비어 있습니다");
  });

  it("getDraft 는 첫 그리기에서 한 번만 부른다", () => {
    let calls = 0;
    attempt({
      phase: "calling",
      connected: true,
      getDraft: () => {
        calls += 1;
        return DRAFT;
      },
    });
    expect(calls).toBe(1);
  });

  it("직접 방문접수(direct-visit)는 getDraft 를 줘도 부르지 않고, 없이 그린 것과 똑같다", () => {
    const render = (extra: AttemptProps) =>
      renderToStaticMarkup(
        <PrimaryResultModal
          mode="direct-visit"
          companyName="마루전기"
          phoneText="010-1111-2222"
          addressText="서울 강남구 테헤란로 1"
          detailRow={ROW}
          initialPick="방문접수"
          onClose={() => undefined}
          onSubmit={noop}
          {...extra}
        />,
      );
    let calls = 0;
    const withDraft = render({
      getDraft: () => {
        calls += 1;
        return { ...DRAFT, pick: "보류" };
      },
    });
    expect(calls).toBe(0);
    expect(withDraft).toBe(render({}));
    expect(withDraft).not.toContain("QA 메모");
    expect(withDraft).not.toContain('type="datetime-local"');
    expect(withDraft).toContain("방문접수 저장");
  });
});

describe("PrimaryResultModal — 직접 방문접수는 예전 그대로", () => {
  const direct = () =>
    renderToStaticMarkup(
      <PrimaryResultModal
        mode="direct-visit"
        companyName="마루전기"
        phoneText="010-1111-2222"
        addressText="서울 강남구 테헤란로 1"
        detailRow={ROW}
        initialPick="방문접수"
        onClose={() => undefined}
        onSubmit={noop}
      />,
    );

  it("제목·초록 딱지·한 줄 정보·방문접수 저장 단추가 그대로고, 통화 창 표시는 없다", () => {
    const html = direct();
    expect(html).toContain("방문접수 처리");
    expect(html).toContain("통합 DB 관리 자동 등록");
    expect(html).toContain("마루전기");
    expect(html).toContain("010-1111-2222");
    expect(html).toContain("서울 강남구 테헤란로 1");
    expect(html).not.toContain("<dl");
    expect(html).not.toContain("지금 전화 거는 업체");
    expect(html).not.toContain("통화가 끝나면 저장할 수 있습니다");
    expect(html).not.toContain("통화 결과 선택");
    expect(html).not.toContain('type="datetime-local"');
    expect(saveButtonAttrs(html)).not.toContain('disabled=""');
    expect(html).toContain("방문접수 저장");
  });
});
