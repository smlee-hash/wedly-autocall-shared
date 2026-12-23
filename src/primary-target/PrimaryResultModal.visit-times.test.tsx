// NO.998 통화 창 「고객 지역」·「방문 가능 시간」 — 통화 창(attempt)에 지역 줄과 방문 가능 시간 구역을 그린다.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrimaryResultModal from "./PrimaryResultModal";
import NoticeTimeChips from "./NoticeTimeChips";
import type { CallVisitTimesView } from "./call-visit-times";
import type { ExternalPrimaryRow, SlackScheduleNoticeItem } from "./types";

const ROW: ExternalPrimaryRow = {
  id: "e1",
  companyName: "마루전기",
  ceoName: "김대표",
  phone: "010-1111-2222",
  businessAddress: "경기 이천시 부발읍 1",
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

const ICHEON: SlackScheduleNoticeItem = {
  id: "i1",
  regions: ["경기 이천시", "경기 안성시"],
  label: "경기 이천시 · 경기 안성시",
  source: "slack",
  receivedAt: "2026-12-15T01:00:00.000Z",
  rawSummary: "이천·안성 12/17 9~17시, 12~13시 빼고",
  constraint: {
    dates: ["12/17"],
    dateLabel: "12/17 (목)",
    minMinute: 540,
    maxMinute: 1020,
    allowLabel: "09:00~17:00",
    exclusions: [
      { startMinute: 720, endMinute: 780, label: "12:00~13:00" },
      { startMinute: 601, endMinute: 659, label: "사이 빈 시간", gap: true },
    ],
    structured: true,
  },
};

const ANYTIME: SlackScheduleNoticeItem = {
  id: "i2",
  regions: ["경기 이천시"],
  label: "경기 이천시",
  source: "manual",
  receivedAt: "2026-12-15T02:00:00.000Z",
  rawSummary: "",
  constraint: null,
};

type ModalProps = Partial<Parameters<typeof PrimaryResultModal>[0]>;

function attempt(props: ModalProps = {}): string {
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
      phase="calling"
      connected
      {...props}
    />,
  );
}

const ready = (region: string | null | undefined, items: SlackScheduleNoticeItem[]): CallVisitTimesView => ({
  status: "ready",
  region,
  items,
});

const labelsInOrder = (html: string) => [...html.matchAll(/<dt[^>]*>([^<]+)<\/dt>/g)].map((m) => m[1]);

/** 「방문 가능 시간」 구역(data-call-visit-times) 안쪽 HTML — 없으면 null. */
function visitSection(html: string): string | null {
  const start = html.indexOf("data-call-visit-times");
  if (start < 0) return null;
  const open = html.lastIndexOf("<", start);
  const tag = html.slice(open + 1).match(/^[a-z]+/)?.[0] ?? "section";
  // 같은 태그 짝 맞추기 — 구역 끝까지 자른다.
  let depth = 0;
  const re = new RegExp(`<(/?)${tag}\\b`, "g");
  re.lastIndex = open;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[1] === "/" ? -1 : 1;
    if (depth === 0) return html.slice(open, html.indexOf(">", m.index) + 1);
  }
  return html.slice(open);
}

describe("PrimaryResultModal — 통화 창 「고객 지역」·「방문 가능 시간」(NO.998)", () => {
  it("visitTimes 를 주지 않으면 지금 그대로 — 지역 줄·방문 가능 시간 구역이 없다", () => {
    const html = attempt();
    expect(labelsInOrder(html)).toEqual(["기업명", "대표자명", "연락처", "주소", "구글 시트 첫 등록일"]);
    expect(html).not.toContain("고객 지역");
    expect(html).not.toContain("방문 가능 시간");
    expect(html).not.toContain("data-call-visit-times");
  });

  it("지역 줄은 「주소」 바로 다음 — 판정한 지역 글자를 그대로 보인다", () => {
    const html = attempt({ visitTimes: ready("경기 이천시", [ICHEON]) });
    expect(labelsInOrder(html)).toEqual(["기업명", "대표자명", "연락처", "주소", "고객 지역", "구글 시트 첫 등록일"]);
    expect(html).toMatch(/<dt[^>]*>고객 지역<\/dt><dd[^>]*>경기 이천시<\/dd>/);
  });

  it("방문 가능 시간 구역 — 날짜가 있는 요청은 제외 시간을 뺀 정시 시간표로 보인다(NO.1059)", () => {
    const html = attempt({ visitTimes: ready("경기 이천시", [ICHEON]) });
    const section = visitSection(html);
    expect(section?.startsWith("<section ")).toBe(true);
    expect(section).toContain("방문 가능 시간");
    expect(section).toMatch(/12월 17일 \([일월화수목금토]\)/);
    expect(section).toContain("5개 가능");
    for (const time of ["09:00", "11:00", "14:00", "15:00", "16:00"]) expect(section).toMatch(new RegExp(`aria-label="[^"]* ${time} 가능"`));
    for (const time of ["10:00", "12:00", "13:00"]) expect(section).toMatch(new RegExp(`aria-label="[^"]* ${time} 예약 어려움"`));
    // 시간표로 옮긴 요청은 지역 제목·범위 칩을 되풀이하지 않는다
    expect(section).not.toContain("경기 이천시 · 경기 안성시");
    expect(section).not.toContain("가능 · ");
    expect(section).not.toContain("✕");
    expect(section).not.toContain("사이 빈 시간");
    // 요청 원문(rawSummary)은 통화 창 어디에도 보이지 않는다
    expect(ICHEON.rawSummary).not.toBe("");
    expect(html).not.toContain(ICHEON.rawSummary);
  });

  it("이전 내용을 보이고 있으면(stale) 카드 아래 「최신 요청을 불러오지 못했습니다 — 이전 내용입니다」", () => {
    const html = attempt({ visitTimes: { status: "ready", region: "경기 이천시", items: [ICHEON], stale: true } });
    const section = visitSection(html) ?? "";
    expect(section).toContain("5개 가능");
    expect(section).toContain("최신 요청을 불러오지 못했습니다 — 이전 내용입니다");
    expect(section.indexOf("5개 가능")).toBeLessThan(section.indexOf("최신 요청을 불러오지 못했습니다"));
    expect(visitSection(attempt({ visitTimes: ready("경기 이천시", [ICHEON]) }))).not.toContain("최신 요청을 불러오지 못했습니다");
  });

  it("요청이 여러 건이면 날짜가 있는 요청의 시간표 다음에 날짜 없는 요청의 칩이 보인다", () => {
    const html = attempt({ visitTimes: ready("경기 이천시", [ICHEON, ANYTIME]) });
    const section = visitSection(html) ?? "";
    const first = section.indexOf("12월 17일");
    const second = section.indexOf("시간 제한 없음");
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
  });

  it("시간 조건이 없는 요청은 「시간 제한 없음」 칩", () => {
    const section = visitSection(attempt({ visitTimes: ready("경기 이천시", [ANYTIME]) })) ?? "";
    expect(section).toContain("시간 제한 없음");
  });

  it("맞는 요청이 없으면 「이 지역은 정해진 방문 시간 요청이 없습니다」", () => {
    const section = visitSection(attempt({ visitTimes: ready("경기 이천시", []) })) ?? "";
    expect(section).toContain("이 지역은 정해진 방문 시간 요청이 없습니다");
  });

  it("주소가 비었거나 지역을 못 읽으면 지역 줄과 구역 모두 「주소 확인 필요」 — 지역 줄은 빨간 글자", () => {
    const html = attempt({ visitTimes: ready(null, []) });
    expect(html).toMatch(/<dt[^>]*>고객 지역<\/dt><dd class="[^"]*text-wedly-red-ink[^"]*">주소 확인 필요<\/dd>/);
    const section = visitSection(html) ?? "";
    expect(section).toContain("주소 확인 필요");
    expect(section).not.toContain("이 지역은 정해진 방문 시간 요청이 없습니다");
  });

  it("옛 ERP(지역 칸 없음)면 지역 줄은 그리지 않고 방문 가능 시간만 보인다", () => {
    const html = attempt({ visitTimes: ready(undefined, []) });
    expect(html).not.toContain("고객 지역");
    expect(visitSection(html) ?? "").toContain("이 지역은 정해진 방문 시간 요청이 없습니다");
  });

  it("불러오는 중·실패 문구", () => {
    const loading = attempt({ visitTimes: { status: "loading" } });
    expect(loading).toMatch(/<dt[^>]*>고객 지역<\/dt><dd[^>]*>불러오는 중…<\/dd>/);
    expect(visitSection(loading) ?? "").toContain("불러오는 중…");
    const failed = attempt({ visitTimes: { status: "failed" } });
    expect(failed).toMatch(/<dt[^>]*>고객 지역<\/dt><dd[^>]*>불러오지 못했습니다<\/dd>/);
    expect(visitSection(failed) ?? "").toContain("방문 가능 시간을 불러오지 못했습니다");
  });

  it("결과 단계(통화 끝남)에서도 그대로 보인다", () => {
    const html = attempt({ phase: "result", connected: false, visitTimes: ready("경기 이천시", [ICHEON]) });
    expect(visitSection(html) ?? "").toContain("12월 17일");
  });

  it("직접 방문접수 창(direct-visit)에는 그리지 않는다", () => {
    const html = renderToStaticMarkup(
      <PrimaryResultModal
        mode="direct-visit"
        companyName="마루전기"
        phoneText="010-****-2222"
        addressText="경기 이천시 부발읍 1"
        phoneMasked="010-****-2222"
        detailRow={ROW}
        onClose={() => undefined}
        onSubmit={noop}
        visitTimes={ready("경기 이천시", [ICHEON])}
      />,
    );
    expect(html).not.toContain("고객 지역");
    expect(html).not.toContain("data-call-visit-times");
  });
});

describe("NoticeTimeChips — 안내 창과 통화 창이 함께 쓰는 날짜·허용·제외 칩", () => {
  it("조건이 없으면 「시간 제한 없음」 칩 하나 — 안내 창과 같은 모양", () => {
    expect(renderToStaticMarkup(<NoticeTimeChips constraint={null} />)).toBe(
      '<div class="flex flex-wrap items-center gap-2">' +
        '<span class="inline-flex items-center break-keep rounded-lg border border-wedly-bd-green bg-wedly-bg-green px-3 py-1 text-wedly-section font-bold text-wedly-green-ink">시간 제한 없음</span>' +
        "</div>",
    );
  });

  it("날짜·가능 시간 칩 — 허용 시간에서 제외·빈 시간(gap)을 뺀 가능한 시간만 노출한다", () => {
    expect(renderToStaticMarkup(<NoticeTimeChips constraint={ICHEON.constraint} />)).toBe(
      '<div class="flex flex-wrap items-center gap-2">' +
        '<span class="inline-flex items-center break-keep rounded-lg bg-wedly-navy px-3 py-1 text-wedly-section font-bold text-white tabular-nums">12/17 (목)</span>' +
        '<span class="inline-flex items-center break-keep rounded-lg border border-wedly-bd-green bg-white px-3 py-1 text-wedly-section font-bold text-wedly-green-ink tabular-nums">가능 · 09:00 ~ 10:00</span>' +
        '<span class="inline-flex items-center break-keep rounded-lg border border-wedly-bd-green bg-white px-3 py-1 text-wedly-section font-bold text-wedly-green-ink tabular-nums">가능 · 11:00 ~ 12:00</span>' +
        '<span class="inline-flex items-center break-keep rounded-lg border border-wedly-bd-green bg-white px-3 py-1 text-wedly-section font-bold text-wedly-green-ink tabular-nums">가능 · 13:00 ~ 17:00</span>' +
        "</div>",
    );
  });

  it("날짜·허용 글자가 비면 그 칩은 그리지 않는다", () => {
    const html = renderToStaticMarkup(
      <NoticeTimeChips
        constraint={{ dates: [], dateLabel: "", minMinute: null, maxMinute: null, allowLabel: "", exclusions: [], structured: false }}
      />,
    );
    expect(html).toBe('<div class="flex flex-wrap items-center gap-2"></div>');
  });

  it("className 을 주면 바깥 div 클래스 뒤에 덧붙인다", () => {
    expect(renderToStaticMarkup(<NoticeTimeChips constraint={null} className="mt-2" />)).toContain(
      'class="flex flex-wrap items-center gap-2 mt-2"',
    );
  });
});
