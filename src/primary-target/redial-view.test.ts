import { describe, expect, it } from "vitest";
import { canOfferRedial, startBlockedReason, type RedialOffer, type StartBlockState } from "./redial-view";

const offer = (over: Partial<RedialOffer> = {}): RedialOffer => ({ available: 3, used: 0, limit: 1, ...over });

describe("canOfferRedial — 「오토콜 시작」 자리에 다시 걸기 단추를 낼지", () => {
  it("걸 번호가 0건이고 다시 걸 번호가 있으며 오늘 횟수가 남았으면 낸다", () => {
    expect(canOfferRedial({ callable: 0, redial: offer(), round: undefined })).toBe(true);
  });

  it("걸 번호가 남아 있으면 내지 않는다", () => {
    expect(canOfferRedial({ callable: 1, redial: offer(), round: undefined })).toBe(false);
  });

  it("서버가 다시 걸기 정보를 주지 않으면(오늘 건 번호가 없음·옛 서버) 내지 않는다", () => {
    expect(canOfferRedial({ callable: 0, redial: undefined, round: undefined })).toBe(false);
  });

  it("다시 걸 번호가 0건이거나 오늘 횟수를 다 썼으면 내지 않는다", () => {
    expect(canOfferRedial({ callable: 0, redial: offer({ available: 0 }), round: undefined })).toBe(false);
    expect(canOfferRedial({ callable: 0, redial: offer({ used: 1 }), round: undefined })).toBe(false);
    expect(canOfferRedial({ callable: 0, redial: offer({ limit: 0 }), round: undefined })).toBe(false);
  });

  it("한 바퀴가 끝났는데 오늘 건 번호가 아닌 것도 있으면 지금처럼 「처음부터 다시 걸기」가 먼저다", () => {
    expect(canOfferRedial({ callable: 0, redial: offer(), round: { done: true, called: 4, allToday: false } })).toBe(false);
  });

  it("한 바퀴가 끝났고 전부 오늘 건 번호면 낸다", () => {
    expect(canOfferRedial({ callable: 0, redial: offer(), round: { done: true, called: 4, allToday: true } })).toBe(true);
  });
});

describe("startBlockedReason — 「오토콜 시작」이 막힌 까닭 한 줄", () => {
  const state = (over: Partial<StartBlockState> = {}): StartBlockState => ({
    loaded: true,
    disabledByAdmin: false,
    deviceLinked: true,
    deviceOnline: true,
    hasCurrentCall: false,
    callable: 5,
    calledToday: 0,
    redial: undefined,
    ...over,
  });

  it("막히지 않았거나 아직 다 읽지 못했으면 빈 글", () => {
    expect(startBlockedReason(state())).toBe("");
    expect(startBlockedReason(state({ loaded: false, callable: 0, deviceOnline: false }))).toBe("");
  });

  it("관리자 설정 → 업무폰 → 끝나지 않은 통화 순서로 먼저 걸리는 것을 알린다", () => {
    expect(startBlockedReason(state({ disabledByAdmin: true, deviceOnline: false, hasCurrentCall: true, callable: 0 }))).toBe("관리자 설정에서 연동이 꺼져 있습니다.");
    expect(startBlockedReason(state({ deviceOnline: false, hasCurrentCall: true, callable: 0 }))).toBe("업무폰 연결이 끊겨 있습니다.");
    expect(startBlockedReason(state({ hasCurrentCall: true, callable: 0 }))).toBe("끝나지 않은 통화가 있습니다.");
  });

  it("오늘 건 번호 때문에 0건이면 모두 걸었다고 알린다", () => {
    expect(startBlockedReason(state({ callable: 0, calledToday: 7, redial: offer() }))).toBe("오늘 걸 번호를 모두 걸었습니다.");
    expect(startBlockedReason(state({ callable: 0, calledToday: 7 }))).toBe("오늘 걸 번호를 모두 걸었습니다.");
  });

  it("오늘 다시 걸기를 이미 다 썼으면 단추가 없는 까닭을 그렇게 알린다", () => {
    expect(startBlockedReason(state({ callable: 0, calledToday: 7, redial: offer({ used: 1 }) }))).toBe("오늘 다시 걸기 횟수를 모두 썼습니다.");
    expect(startBlockedReason(state({ callable: 0, calledToday: 7, redial: offer({ used: 1, available: 0 }) }))).toBe("오늘 다시 걸기 횟수를 모두 썼습니다.");
    // 관리자가 다시 걸기를 「안 함」으로 둔 것은 다 쓴 것이 아니다
    expect(startBlockedReason(state({ callable: 0, calledToday: 7, redial: offer({ used: 0, limit: 0 }) }))).toBe("오늘 걸 번호를 모두 걸었습니다.");
  });

  it("오늘 건 번호가 없는데 0건이면 지금 걸 수 있는 번호가 없다고만 한다", () => {
    expect(startBlockedReason(state({ callable: 0, calledToday: 0 }))).toBe("지금 걸 수 있는 번호가 없습니다.");
    expect(startBlockedReason(state({ callable: 0, calledToday: 0, redial: offer({ used: 1, available: 0 }) }))).toBe("지금 걸 수 있는 번호가 없습니다.");
  });

  it("부재 뒤 기다리는 번호만 남았는데 오늘 횟수를 다 썼으면 횟수를 다 쓴 것이 까닭이다", () => {
    expect(startBlockedReason(state({ callable: 0, calledToday: 0, redial: offer({ used: 1, available: 5 }) }))).toBe("오늘 다시 걸기 횟수를 모두 썼습니다.");
  });

  it("업무폰을 한 번도 연결하지 않았으면 끊겼다고 하지 않고 연결하라고 알린다", () => {
    expect(startBlockedReason(state({ deviceLinked: false, deviceOnline: false }))).toBe("업무폰을 먼저 연결해 주세요.");
  });
});
