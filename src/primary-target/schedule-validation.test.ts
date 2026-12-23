import { describe, expect, it, vi } from "vitest";
import {
  attemptSourceLabel,
  buildScheduleCheckBody,
  checkBeforeSave,
  createScheduleValidator,
  createScheduleWarningGate,
  fetchCustomerVisitTimes,
  fetchCustomerVisitTimesWithRetry,
  fetchMatchedItemIds,
  requestScheduleCheck,
  VISIT_TIMES_RETRY_MS,
} from "./schedule-validation";
import { APP_PRIMARY_TARGET_ENDPOINTS } from "./endpoints";
import type { ScheduleCheckResult, ScheduleMismatch } from "./types";

// 앱이 넘기는 검사 주소 — 요청 함수는 주소를 갖지 않고 options.url 로 받는다.
const SCHEDULE_CHECK_URL = APP_PRIMARY_TARGET_ENDPOINTS.scheduleCheck;

const MISMATCH: ScheduleMismatch = {
  matchedItem: {
    id: "slack-1",
    regions: ["화성"],
    label: "화성",
    source: "slack",
    receivedAt: "2026-12-09T01:00:00.000Z",
    rawSummary: "화요일 오전만 가능",
    constraint: null,
  },
  detectedLabel: "12월 16일(수) 14:00",
  reasons: ["요청 날짜(12월 15일)와 다릅니다"],
  highlights: ["12월 16일"],
  rawText: "12월 16일 14시 방문",
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("buildScheduleCheckBody — 저장 전 보낼 값", () => {
  it("메모와 방문일시가 모두 비면(공백뿐이어도) 검사하지 않는다", () => {
    expect(buildScheduleCheckBody({ memo: "", visitAt: "", fieldAddress: "경기 화성시", rowAddress: "서울" })).toBeNull();
    expect(buildScheduleCheckBody({ memo: "  \n ", visitAt: "  ", rowAddress: "서울" })).toBeNull();
    expect(buildScheduleCheckBody({ memo: "" })).toBeNull();
  });

  it("메모나 방문일시 중 하나만 있어도 보낸다 — 메모는 앞뒤 공백을 걷는다", () => {
    expect(buildScheduleCheckBody({ memo: "  다음 주 방문  ", visitAt: "", rowAddress: "서울 강남구" })).toEqual({
      memo: "다음 주 방문",
      visitAt: "",
      businessAddress: "서울 강남구",
    });
    expect(buildScheduleCheckBody({ memo: "", visitAt: "2026-12-15T14:00", rowAddress: "서울 강남구" })).toEqual({
      memo: "",
      visitAt: "2026-12-15T14:00",
      businessAddress: "서울 강남구",
    });
  });

  it("주소는 폼에 적은 주소지가 먼저, 비어 있으면 그 줄의 사업장 주소를 쓴다", () => {
    expect(buildScheduleCheckBody({ memo: "m", fieldAddress: " 경기 화성시 ", rowAddress: "서울" })?.businessAddress).toBe(
      "경기 화성시",
    );
    expect(buildScheduleCheckBody({ memo: "m", fieldAddress: "   ", rowAddress: " 서울 " })?.businessAddress).toBe("서울");
    expect(buildScheduleCheckBody({ memo: "m" })?.businessAddress).toBe("");
  });
});

describe("attemptSourceLabel — 경고 창에 보일 출처", () => {
  it("방문일시만 있고 메모가 없으면 「오토콜 방문일시」, 그 밖에는 「오토콜 결과 메모」", () => {
    expect(attemptSourceLabel("", "2026-12-15T14:00")).toBe("오토콜 방문일시");
    expect(attemptSourceLabel("  ", "2026-12-15T14:00")).toBe("오토콜 방문일시");
    expect(attemptSourceLabel("메모", "2026-12-15T14:00")).toBe("오토콜 결과 메모");
    expect(attemptSourceLabel("메모", "")).toBe("오토콜 결과 메모");
  });
});

describe("requestScheduleCheck — ERP 검사 요청(가짜 응답)", () => {
  const body = { memo: "m", visitAt: "2026-12-15T14:00", businessAddress: "경기 화성시" };

  it("POST JSON 으로 앱 통로에 보내고 matchedItemIds·mismatch 를 돌려준다", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { success: true, data: { matchedItemIds: ["slack-1"], mismatch: MISMATCH } }),
    );
    const out = await requestScheduleCheck(body, { url: SCHEDULE_CHECK_URL, fetchImpl });
    expect(out).toEqual({ matchedItemIds: ["slack-1"], mismatch: MISMATCH });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(SCHEDULE_CHECK_URL);
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify(body));
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
  });

  it("어긋남이 없으면 mismatch 는 null", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { success: true, data: { matchedItemIds: [], mismatch: null } }),
    );
    expect(await requestScheduleCheck(body, { url: SCHEDULE_CHECK_URL, fetchImpl })).toEqual({ matchedItemIds: [], mismatch: null });
  });

  it("통로가 없거나(404)·서버 오류(500)·success:false·통신 실패는 모두 null", async () => {
    const cases: Array<() => Promise<Response>> = [
      async () => jsonResponse(404, { success: false, error: { code: "NOT_FOUND", message: "x" } }),
      async () => jsonResponse(500, { success: false }),
      async () => jsonResponse(200, { success: false, error: { code: "X", message: "x" } }),
      async () => new Response("<html>", { status: 200 }),
      async () => {
        throw new TypeError("network");
      },
    ];
    for (const make of cases) {
      expect(await requestScheduleCheck(body, { url: SCHEDULE_CHECK_URL, fetchImpl: vi.fn<typeof fetch>(make) })).toBeNull();
    }
  });

  it("깨진 mismatch 는 어긋남 없음으로 본다 — 저장을 막지 않는다", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { success: true, data: { matchedItemIds: ["a", 1], mismatch: { detectedLabel: "x" } } }),
    );
    expect(await requestScheduleCheck(body, { url: SCHEDULE_CHECK_URL, fetchImpl })).toEqual({ matchedItemIds: [], mismatch: null });
  });

  it("응답이 시간 안에 오지 않으면 끊고 null — 저장이 멈추지 않는다", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    expect(await requestScheduleCheck(body, { url: SCHEDULE_CHECK_URL, fetchImpl, timeoutMs: 20 })).toBeNull();
  });
});

describe("createScheduleValidator — ok · edit · force", () => {
  const input = {
    memo: "m",
    visitAt: "",
    businessAddress: "경기 화성시",
    sourceLabel: "오토콜 결과 메모",
    companyName: "마루전기",
  };

  it("검사가 실패하거나 어긋남이 없으면 ok — 경고 창을 띄우지 않는다", async () => {
    const confirmMismatch = vi.fn();
    const failed = createScheduleValidator({ check: async () => null, confirmMismatch });
    expect(await failed(input)).toBe("ok");
    const clean = createScheduleValidator({
      check: async () => ({ matchedItemIds: [], mismatch: null }) satisfies ScheduleCheckResult,
      confirmMismatch,
    });
    expect(await clean(input)).toBe("ok");
    expect(confirmMismatch).not.toHaveBeenCalled();
  });

  it("어긋나면 업체·출처와 함께 경고 창에 묻고 직원의 결정(edit·force)을 그대로 돌려준다", async () => {
    const check = vi.fn(async () => ({ matchedItemIds: ["slack-1"], mismatch: MISMATCH }) satisfies ScheduleCheckResult);
    for (const decision of ["edit", "force"] as const) {
      const confirmMismatch = vi.fn(async () => decision);
      const validate = createScheduleValidator({ check, confirmMismatch });
      expect(await validate(input)).toBe(decision);
      expect(confirmMismatch).toHaveBeenCalledWith({
        mismatch: MISMATCH,
        companyName: "마루전기",
        sourceLabel: "오토콜 결과 메모",
      });
    }
    // ERP 에는 메모·방문일시·주소만 보낸다(업체 이름·출처 이름은 보내지 않는다)
    expect(check).toHaveBeenCalledWith({ memo: "m", visitAt: "", businessAddress: "경기 화성시" });
  });
});

describe("createScheduleValidator — 시간표에서 이미 확인한 방문일시(NO.1059)", () => {
  const VISIT_AT = "2026-12-23T09:00";
  const input = {
    memo: "",
    visitAt: VISIT_AT,
    businessAddress: "경기 화성시",
    sourceLabel: "오토콜 방문일시",
    companyName: "마루전기",
    visitAtConfirmed: true,
  };
  const REASON_VISIT = "허용 시간(13:00~14:00)을 벗어납니다";
  const mismatch = (over: Partial<ScheduleMismatch>): ScheduleCheckResult => ({
    matchedItemIds: ["slack-1"],
    mismatch: { ...MISMATCH, detectedLabel: "12월 23일(수) 오전 9:00", reasons: [REASON_VISIT], ...over },
  });
  const clean: ScheduleCheckResult = { matchedItemIds: ["slack-1"], mismatch: null };
  /** 보낸 값에 따라 답을 고른다 — both: 메모+방문일시 · visit: 방문일시만 · memo: 메모만 */
  const setup = (answers: Partial<Record<"both" | "visit" | "memo", ScheduleCheckResult | null>>) => {
    const check = vi.fn(async (body: { memo: string; visitAt: string; businessAddress: string }) => {
      const key = body.memo === "" ? "visit" : body.visitAt === "" ? "memo" : "both";
      const answer = answers[key];
      return answer === undefined ? clean : answer;
    });
    const confirmMismatch = vi.fn(async () => "edit" as const);
    return { check, confirmMismatch, validate: createScheduleValidator({ check, confirmMismatch }) };
  };

  it("메모가 비었으면 다시 검사하지 않고 저장한다 — 같은 사유로 두 번 묻지 않는다", async () => {
    const { check, confirmMismatch, validate } = setup({ visit: mismatch({}) });
    expect(await validate(input)).toBe("ok");
    expect(check).not.toHaveBeenCalled();
    expect(confirmMismatch).not.toHaveBeenCalled();
  });

  it("메모에 날짜·시간이 없어 어긋난 까닭이 확인한 일시뿐이면 묻지 않는다", async () => {
    const same = mismatch({});
    const { check, confirmMismatch, validate } = setup({ both: same, visit: same });
    expect(await validate({ ...input, memo: "주차 안내 필요" })).toBe("ok");
    expect(confirmMismatch).not.toHaveBeenCalled();
    // 확인 표시·업체 이름은 ERP 로 보내지 않는다
    for (const [body] of check.mock.calls) expect(Object.keys(body).sort()).toEqual(["businessAddress", "memo", "visitAt"]);
  });

  it("메모가 확인한 일시를 되풀이해 적은 것뿐이면 묻지 않는다", async () => {
    const same = mismatch({});
    const { confirmMismatch, validate } = setup({ both: same, visit: same, memo: same });
    expect(await validate({ ...input, memo: "12/23 오전 9시 방문하기로 함" })).toBe("ok");
    expect(confirmMismatch).not.toHaveBeenCalled();
  });

  it("메모에 적은 다른 일시가 따로 어긋나면 기존 경고를 그대로 띄운다", async () => {
    const both = mismatch({ detectedLabel: "12월 23일(수), 12월 30일(수) 오전 9:00 ~ 오후 3:00" });
    const { confirmMismatch, validate } = setup({ both, visit: mismatch({}), memo: mismatch({ detectedLabel: "12월 30일(수) 오후 3:00" }) });
    expect(await validate({ ...input, memo: "12/30 오후 3시에 가능", sourceLabel: "오토콜 결과 메모" })).toBe("edit");
    expect(confirmMismatch).toHaveBeenCalledTimes(1);
    expect(confirmMismatch).toHaveBeenCalledWith({ mismatch: both.mismatch, companyName: "마루전기", sourceLabel: "오토콜 결과 메모" });
  });

  it("메모만으로는 안 어긋나도 합쳐서 새 사유가 생기면 경고한다", async () => {
    const both = mismatch({ detectedLabel: "12월 23일(수) 오전 9:00 ~ 오후 2:00", reasons: [REASON_VISIT, "제외 시간(14:00~15:00)에 해당합니다"] });
    const { confirmMismatch, validate } = setup({ both, visit: mismatch({}) });
    expect(await validate({ ...input, memo: "오후 2시도 가능" })).toBe("edit");
    expect(confirmMismatch).toHaveBeenCalledTimes(1);
  });

  it("메모에 적은 다른 시각이 어긋나지 않으면 확인한 일시만으로는 묻지 않는다", async () => {
    const both = mismatch({ detectedLabel: "12월 23일(수) 오전 9:00 ~ 오후 1:00" });
    const { confirmMismatch, validate } = setup({ both, visit: mismatch({}) });
    expect(await validate({ ...input, memo: "오후 1시도 가능" })).toBe("ok");
    expect(confirmMismatch).not.toHaveBeenCalled();
  });

  it("견줄 검사가 실패하면 빠뜨리지 않도록 경고를 띄운다", async () => {
    const both = mismatch({ detectedLabel: "12월 23일(수), 12월 30일(수) 오전 9:00" });
    for (const failed of ["visit", "memo"] as const) {
      const { confirmMismatch, validate } = setup({ both, visit: mismatch({}), [failed]: null });
      expect(await validate({ ...input, memo: "12/30 도 가능" })).toBe("edit");
      expect(confirmMismatch).toHaveBeenCalledTimes(1);
    }
  });

  it("합친 검사가 통과하거나 실패하면 더 묻지 않는다", async () => {
    for (const both of [clean, null]) {
      const { check, confirmMismatch, validate } = setup({ both });
      expect(await validate({ ...input, memo: "메모" })).toBe("ok");
      expect(check).toHaveBeenCalledTimes(1);
      expect(confirmMismatch).not.toHaveBeenCalled();
    }
  });

  it("확인 표시가 없으면 전과 같다 — 방문일시만 있어도 검사하고 경고한다", async () => {
    const { check, confirmMismatch, validate } = setup({ visit: mismatch({}) });
    expect(await validate({ ...input, visitAtConfirmed: undefined })).toBe("edit");
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith({ memo: "", visitAt: VISIT_AT, businessAddress: "경기 화성시" });
    expect(confirmMismatch).toHaveBeenCalledTimes(1);
  });
});

describe("createScheduleWarningGate — 경고 창 열림 상태와 직원의 결정", () => {
  const args = { mismatch: MISMATCH, companyName: "마루전기", sourceLabel: "오토콜 결과 메모" };

  it("경고를 띄우고 「그대로 저장」이면 force 로 끝나며 창이 닫힌다", async () => {
    const gate = createScheduleWarningGate();
    expect(gate.getWarning()).toBeNull();
    const decision = gate.confirmMismatch(args);
    expect(gate.getWarning()).toEqual(args);
    gate.onForceSave();
    expect(await decision).toBe("force");
    expect(gate.getWarning()).toBeNull();
  });

  it("「입력 수정하기」면 edit 로 끝나며 창이 닫힌다", async () => {
    const gate = createScheduleWarningGate();
    const decision = gate.confirmMismatch(args);
    gate.onEdit();
    expect(await decision).toBe("edit");
    expect(gate.getWarning()).toBeNull();
  });

  it("경고가 떠 있는데 새 경고가 오면 앞 검사는 edit 로 끝나고 창은 새 경고를 보인다", async () => {
    const gate = createScheduleWarningGate();
    const first = gate.confirmMismatch(args);
    const second = gate.confirmMismatch({ ...args, companyName: "다른전기" });
    expect(await first).toBe("edit");
    expect(gate.getWarning()?.companyName).toBe("다른전기");
    gate.onForceSave();
    expect(await second).toBe("force");
  });

  it("창이 없는데 단추 결정이 와도 아무 일 없다 — 구독자도 부르지 않는다", () => {
    const gate = createScheduleWarningGate();
    const listener = vi.fn();
    gate.subscribe(listener);
    gate.onEdit();
    gate.onForceSave();
    expect(listener).not.toHaveBeenCalled();
  });

  it("상태가 바뀔 때만 구독자에게 알리고, 구독을 풀면 더는 알리지 않는다", () => {
    const gate = createScheduleWarningGate();
    const listener = vi.fn();
    const unsubscribe = gate.subscribe(listener);
    void gate.confirmMismatch(args);
    expect(listener).toHaveBeenCalledTimes(1);
    const shown = gate.getWarning();
    expect(gate.getWarning()).toBe(shown); // 같은 상태에서는 같은 값
    gate.onEdit();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    void gate.confirmMismatch(args);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("checkBeforeSave — 저장 단추가 쓰는 관문 (경고 창 → 입력 수정하기 / 그대로 저장)", () => {
  const body = { memo: "화요일 방문", visitAt: "", businessAddress: "경기 화성시", sourceLabel: "오토콜 결과 메모" };

  /** 저장 단추가 하는 일을 그대로 옮긴 것 — 관문이 edit 이 아니면 저장을 한 번 부른다 */
  async function pressSave(
    validate: Parameters<typeof checkBeforeSave>[0],
    input: Parameters<typeof checkBeforeSave>[1],
    save: () => Promise<void>,
  ) {
    if ((await checkBeforeSave(validate, input)) === "edit") return;
    await save();
  }

  it("검사기가 없거나 보낼 값이 없으면 검사기를 부르지 않고 ok", async () => {
    const validate = vi.fn(async () => "edit" as const);
    expect(await checkBeforeSave(undefined, body)).toBe("ok");
    expect(await checkBeforeSave(validate, null)).toBe("ok");
    expect(validate).not.toHaveBeenCalled();
  });

  it("어긋남 경고에서 「입력 수정하기」면 저장은 0번", async () => {
    const save = vi.fn(async () => {});
    const confirmMismatch = vi.fn(async () => "edit" as const);
    const validate = createScheduleValidator({
      check: async () => ({ matchedItemIds: ["slack-1"], mismatch: MISMATCH }),
      confirmMismatch,
    });
    await pressSave((input) => validate({ ...input, companyName: "마루전기" }), body, save);
    expect(confirmMismatch).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledTimes(0);
  });

  it("어긋남 경고에서 「그대로 저장」이면 저장은 1번", async () => {
    const save = vi.fn(async () => {});
    const validate = createScheduleValidator({
      check: async () => ({ matchedItemIds: ["slack-1"], mismatch: MISMATCH }),
      confirmMismatch: async () => "force",
    });
    await pressSave((input) => validate({ ...input, companyName: "마루전기" }), body, save);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("검사 통로가 실패(null)해도 경고 없이 저장은 1번 — 검사는 저장을 막지 않는다", async () => {
    const save = vi.fn(async () => {});
    const confirmMismatch = vi.fn(async () => "edit" as const);
    const failingFetch = vi.fn<typeof fetch>(async () => jsonResponse(502, { success: false }));
    const validate = createScheduleValidator({
      check: (checkBody) => requestScheduleCheck(checkBody, { url: SCHEDULE_CHECK_URL, fetchImpl: failingFetch }),
      confirmMismatch,
    });
    await pressSave((input) => validate({ ...input, companyName: "마루전기" }), body, save);
    expect(failingFetch).toHaveBeenCalledTimes(1);
    expect(confirmMismatch).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("검사기가 뜻밖에 예외를 던져도 ok — 저장 단추가 멈추지 않는다", async () => {
    const validate = vi.fn(async () => {
      throw new Error("boom");
    });
    expect(await checkBeforeSave(validate, body)).toBe("ok");
  });
});

describe("fetchMatchedItemIds — 안내 창 「지금 통화 업체」 표시용", () => {
  it("주소만 보낸다 — 메모·방문일시는 비운다", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { success: true, data: { matchedItemIds: ["slack-1", "slack-2"], mismatch: null } }),
    );
    expect(await fetchMatchedItemIds("  경기 화성시 동탄대로 1  ", { url: SCHEDULE_CHECK_URL, fetchImpl })).toEqual(["slack-1", "slack-2"]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchImpl.mock.calls[0][1]?.body))).toEqual({
      memo: "",
      visitAt: "",
      businessAddress: "경기 화성시 동탄대로 1",
    });
  });

  it("주소가 비었으면 요청하지 않고 빈 목록", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse(200, { success: true, data: { matchedItemIds: ["x"] } }));
    expect(await fetchMatchedItemIds("   ", { url: SCHEDULE_CHECK_URL, fetchImpl })).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("요청이 실패해도 빈 목록 — 안내 창은 그대로 뜬다", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new TypeError("network");
    });
    expect(await fetchMatchedItemIds("경기 화성시", { url: SCHEDULE_CHECK_URL, fetchImpl })).toEqual([]);
  });
});

// NO.998 통화 창 「고객 지역」·「방문 가능 시간」 — 같은 검사 통로가 지역 이름도 돌려준다.
describe("requestScheduleCheck — 지역(region) 읽기", () => {
  const body = { memo: "", visitAt: "", businessAddress: "경기 이천시 부발읍 1" };
  const answer = (region: unknown, withKey = true) =>
    vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { success: true, data: { matchedItemIds: ["a"], mismatch: null, ...(withKey ? { region } : {}) } }),
    );

  it("글자면 앞뒤 공백을 걷어 싣는다", async () => {
    expect(await requestScheduleCheck(body, { url: SCHEDULE_CHECK_URL, fetchImpl: answer(" 경기 이천시 ") })).toEqual({
      matchedItemIds: ["a"],
      mismatch: null,
      region: "경기 이천시",
    });
  });

  it("null 이나 빈 글자면 null(주소로 지역을 못 읽음)", async () => {
    expect((await requestScheduleCheck(body, { url: SCHEDULE_CHECK_URL, fetchImpl: answer(null) }))?.region).toBeNull();
    expect((await requestScheduleCheck(body, { url: SCHEDULE_CHECK_URL, fetchImpl: answer("  ") }))?.region).toBeNull();
  });

  it("옛 ERP 처럼 region 칸이 없거나 엉뚱한 값이면 region 키 자체를 싣지 않는다", async () => {
    const legacy = await requestScheduleCheck(body, { url: SCHEDULE_CHECK_URL, fetchImpl: answer(undefined, false) });
    expect(legacy).toEqual({ matchedItemIds: ["a"], mismatch: null });
    expect(legacy !== null && "region" in legacy).toBe(false);
    const odd = await requestScheduleCheck(body, { url: SCHEDULE_CHECK_URL, fetchImpl: answer(5) });
    expect(odd !== null && "region" in odd).toBe(false);
  });
});

describe("fetchCustomerVisitTimes — 통화 창 「고객 지역」·「방문 가능 시간」용", () => {
  it("주소만 보내고(메모·방문일시는 비움) 지역과 맞는 요청 id 를 돌려준다", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { success: true, data: { matchedItemIds: ["a", "b"], mismatch: null, region: "경기 이천시" } }),
    );
    expect(await fetchCustomerVisitTimes("  경기 이천시 부발읍 1 ", { url: SCHEDULE_CHECK_URL, fetchImpl })).toEqual({
      region: "경기 이천시",
      matchedItemIds: ["a", "b"],
    });
    expect(JSON.parse(String(fetchImpl.mock.calls[0][1]?.body))).toEqual({
      memo: "",
      visitAt: "",
      businessAddress: "경기 이천시 부발읍 1",
    });
  });

  it("주소가 비었으면 묻지 않고 지역 null·요청 0건(주소 확인 필요)", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse(200, { success: true, data: { matchedItemIds: ["x"] } }));
    expect(await fetchCustomerVisitTimes("   ", { url: SCHEDULE_CHECK_URL, fetchImpl })).toEqual({ region: null, matchedItemIds: [] });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("요청이 실패하면 null(불러오지 못함) — 옛 ERP 면 region 키 없이 요청 id 만", async () => {
    const failing = vi.fn<typeof fetch>(async () => {
      throw new TypeError("network");
    });
    expect(await fetchCustomerVisitTimes("경기 이천시", { url: SCHEDULE_CHECK_URL, fetchImpl: failing })).toBeNull();
    const legacy = vi.fn<typeof fetch>(async () => jsonResponse(200, { success: true, data: { matchedItemIds: ["a"], mismatch: null } }));
    const out = await fetchCustomerVisitTimes("경기 이천시", { url: SCHEDULE_CHECK_URL, fetchImpl: legacy });
    expect(out).toEqual({ matchedItemIds: ["a"] });
    expect(out !== null && "region" in out).toBe(false);
  });
});

describe("fetchCustomerVisitTimesWithRetry — 실패하면 한 번만 다시 묻는다", () => {
  const ok = { success: true, data: { matchedItemIds: ["a"], mismatch: null, region: "경기 이천시" } };

  it("첫 요청이 되면 기다리지 않고 그 답", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse(200, ok));
    const sleep = vi.fn(async () => {});
    expect(await fetchCustomerVisitTimesWithRetry("경기 이천시", { url: SCHEDULE_CHECK_URL, fetchImpl }, { sleep })).toEqual({
      region: "경기 이천시",
      matchedItemIds: ["a"],
    });
    expect(sleep).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("첫 요청이 실패하면 3초(VISIT_TIMES_RETRY_MS) 쉬고 한 번 더 — 두 번째 답을 쓴다", async () => {
    expect(VISIT_TIMES_RETRY_MS).toBe(3000);
    let calls = 0;
    const fetchImpl = vi.fn<typeof fetch>(async () => (++calls === 1 ? jsonResponse(502, { success: false }) : jsonResponse(200, ok)));
    const sleep = vi.fn(async () => {});
    expect(await fetchCustomerVisitTimesWithRetry("경기 이천시", { url: SCHEDULE_CHECK_URL, fetchImpl }, { sleep })).toEqual({
      region: "경기 이천시",
      matchedItemIds: ["a"],
    });
    expect(sleep).toHaveBeenCalledWith(3000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("두 번 다 실패하면 null — 세 번째는 없다", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse(500, { success: false }));
    const sleep = vi.fn(async () => {});
    expect(await fetchCustomerVisitTimesWithRetry("경기 이천시", { url: SCHEDULE_CHECK_URL, fetchImpl }, { sleep })).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("다시 묻기 전에 그만두라 하면(창이 닫힘·업체가 바뀜) 다시 묻지 않고 null", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse(500, { success: false }));
    let alive = true;
    const out = await fetchCustomerVisitTimesWithRetry(
      "경기 이천시",
      { url: SCHEDULE_CHECK_URL, fetchImpl },
      {
        sleep: async () => {
          alive = false;
        },
        shouldRetry: () => alive,
      },
    );
    expect(out).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("주소가 비었으면 묻지도 쉬지도 않는다", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse(200, ok));
    const sleep = vi.fn(async () => {});
    expect(await fetchCustomerVisitTimesWithRetry(" ", { url: SCHEDULE_CHECK_URL, fetchImpl }, { sleep })).toEqual({
      region: null,
      matchedItemIds: [],
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(sleep).not.toHaveBeenCalled();
  });
});
