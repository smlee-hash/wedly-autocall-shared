// 온라인 DB 표시의 글 — 매체 이름·칩·카드 제목·설명, 그리고 통화 띠가 「제목에 적힌 그 업체」의 매체만 고르는지.
import { describe, expect, it } from "vitest";
import {
  onlineBadgeText,
  onlineCardDescription,
  onlineCardTitle,
  onlineMediaName,
  type OnlineSource,
} from "./online-source";
import { buildLiveBannerCopy, liveBannerOnline } from "./primary-autocall-view";
import type { EngineState } from "./types";

const WEB: OnlineSource = { channel: "web", media: "네이버" };
const META: OnlineSource = { channel: "meta", media: "인스타그램" };

describe("온라인 DB 표시 글", () => {
  it("매체 이름은 앞뒤 빈칸을 뺀 값이다", () => {
    expect(onlineMediaName({ channel: "web", media: "  네이버 " })).toBe("네이버");
    expect(onlineMediaName(META)).toBe("인스타그램");
  });

  it("매체 기록이 없으면 메타는 「메타 리드폼」, 웹은 「매체 기록 없음」", () => {
    expect(onlineMediaName({ channel: "meta", media: "" })).toBe("메타 리드폼");
    expect(onlineMediaName({ channel: "meta", media: "   " })).toBe("메타 리드폼");
    expect(onlineMediaName({ channel: "web", media: "" })).toBe("매체 기록 없음");
  });

  it("칩·카드 제목·설명 글", () => {
    expect(onlineBadgeText(WEB)).toBe("온라인 · 네이버");
    expect(onlineCardTitle(WEB)).toBe("온라인 DB · 네이버");
    expect(onlineCardDescription(WEB)).toBe("고객이 웹사이트 신청서로 직접 상담을 신청한 곳입니다. 온라인 DB용 스크립트로 통화하세요.");
    expect(onlineCardDescription(META)).toBe("고객이 메타 리드폼으로 직접 상담을 신청한 곳입니다. 온라인 DB용 스크립트로 통화하세요.");
  });
});

// ── 통화 띠의 업체와 매체 짝 ─────────────────────────────────────

const BASE: EngineState = {
  device: null,
  run: { id: "r1", listId: "recall", listLabel: "재통화", filterCount: 0, status: "running", startedAt: "2026-12-30T00:00:00.000Z" },
  current: null,
  pendingResult: null,
  today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
  withinHours: true,
  lastStop: null,
  serverNow: "2026-12-30T01:00:00.000Z",
};
const call = (entryId: string, companyName: string, status = "dialing") => ({
  id: `att-${entryId}`,
  entryId,
  companyName,
  phoneMasked: "010-****-1234",
  status,
  startedAt: "2026-12-30T01:00:00.000Z",
  answeredAt: null,
});
const pending = (entryId: string, companyName: string) => ({ id: `att-${entryId}`, entryId, companyName, phoneMasked: "010-****-9999", status: "completed", talkSec: 30 });
const ONLINE: Record<string, OnlineSource | null> = { e1: WEB, e2: META, e3: null };
const lookup = (id: string) => ONLINE[id];
const NEXT = { id: "e2", companyName: "다음상사", online: META };

describe("liveBannerOnline — 띠 제목에 적힌 업체의 매체만 고른다", () => {
  it("거는 중·통화 연결 — 지금 거는 업체", () => {
    expect(liveBannerOnline({ ...BASE, current: call("e1", "첫상사") }, null, NEXT, lookup)).toEqual(WEB);
    expect(liveBannerOnline({ ...BASE, current: call("e1", "첫상사", "active") }, null, NEXT, lookup)).toEqual(WEB);
  });

  it("결과를 기다리는 업체가 있으면 그 업체(띠 제목이 그 업체다)", () => {
    const engine = { ...BASE, current: call("e1", "첫상사"), pendingResult: pending("e2", "둘상사") };
    expect(buildLiveBannerCopy(engine, null, null)?.title).toContain("둘상사");
    expect(liveBannerOnline(engine, null, null, lookup)).toEqual(META);
  });

  it("결과 저장 뒤 통화가 아직 이어지면 지금 통화 업체, 끝났으면 다음 업체", () => {
    const live = { ...BASE, current: call("e1", "첫상사", "active") };
    expect(liveBannerOnline(live, "call", NEXT, lookup)).toEqual(WEB);
    expect(liveBannerOnline(BASE, "call", NEXT, lookup)).toEqual(META);
    expect(liveBannerOnline(BASE, "dial", NEXT, lookup)).toEqual(META);
    expect(liveBannerOnline(BASE, "notice", NEXT, lookup)).toEqual(META);
  });

  it("다음 업체가 없거나 그 업체에 표시가 없으면 없다 — 지금 거는 업체의 것을 빌려 쓰지 않는다", () => {
    expect(liveBannerOnline({ ...BASE, current: call("e1", "첫상사") }, "dial", null, lookup)).toBeNull();
    expect(liveBannerOnline({ ...BASE, current: call("e1", "첫상사") }, "notice", { id: "e2", companyName: "둘상사" }, lookup)).toBeNull();
  });

  it("지금 거는 업체 번호와 맞는 값이 없거나 온라인이 아니면 없다", () => {
    expect(liveBannerOnline({ ...BASE, current: call("e9", "모르는상사") }, null, NEXT, lookup)).toBeNull();
    expect(liveBannerOnline({ ...BASE, current: call("e3", "아닌상사") }, null, NEXT, lookup)).toBeNull();
  });

  it("업체가 정해지지 않은 띠(지역 변경 보류·부재·준비 중)와 돌지 않는 상태에는 없다", () => {
    expect(liveBannerOnline(BASE, null, NEXT, lookup)).toBeNull();
    expect(liveBannerOnline({ ...BASE, primary: { enabled: true, autoContinue: true, slackNoticeAck: { sig: "s", holding: true } } }, null, NEXT, lookup)).toBeNull();
    expect(liveBannerOnline(null, null, NEXT, lookup)).toBeNull();
  });
});
