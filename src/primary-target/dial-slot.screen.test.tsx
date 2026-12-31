// @vitest-environment jsdom
// ERP 새 「전화하기」 화면 — slots.DialWorkspace 를 주면 본문 자리에 그 부품을 그리고 통화 창은 띄우지 않는다.
//  · 슬롯 부품은 ctx(단계·통화·으뜸 단추·손잡이)만 보고 그린다. 걸기·멈춤·이어 걸기·저장 상태는 화면이 그대로 갖는다.
//  · 「통화 끝내기」는 업무폰 통화만 끊는다 — 결과를 저장하면 지금처럼 다음 번호를 이어 건다.
//  · 저장 훅(useResultForm)의 callbackDate 는 「재통화」일 때만 싣는다. 저장이 실패하면 적은 글이 남는다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryAutocallScreen from "./PrimaryAutocallScreen";
import {
  buildDialResultToast,
  dialEndCallMode,
  dialPrimaryButton,
  dialResultLabel,
  dialStage,
  type DialWorkspaceContext,
} from "./dial-context";
import type { PrimaryTargetEndpoints } from "./endpoints";
import type { EngineState, ExternalPrimaryFilterSummary, ExternalPrimaryRowsData } from "./types";
import {
  useResultForm,
  type ResultDraft,
  type ResultForm,
  type ResultSubmitPayload,
  type ResultSubmitReply,
  type UseResultFormOptions,
} from "./use-result-form";

const DIALING = {
  id: "att-9",
  entryId: "e1",
  companyName: "시험상사",
  phoneMasked: "010-****-1234",
  status: "dialing",
  startedAt: "2026-12-09T01:00:00.000Z",
  answeredAt: null,
};
const ANSWERED = { ...DIALING, status: "active", answeredAt: "2026-12-09T01:00:03.000Z" };
const PENDING = { id: "att-9", entryId: "e1", companyName: "시험상사", phoneMasked: "010-****-1234", status: "ended", talkSec: 42 };
const RUN = { id: "r1", listId: "recall", listLabel: "재통화", filterCount: 0, status: "running", startedAt: "2026-12-09T00:50:00.000Z" };
const ENGINE: EngineState = {
  device: { model: "Galaxy", appVersion: "1.0", dialerRole: true, lastSeenAt: null, online: true },
  run: null,
  current: null,
  pendingResult: null,
  today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
  withinHours: true,
  lastStop: null,
  primary: { enabled: true, autoContinue: true },
  serverNow: "2026-12-09T01:00:05.000Z",
};

const FILTER: ExternalPrimaryFilterSummary = {
  enabled: true,
  autoContinue: true,
  tabId: "t1",
  tabLabel: "상담조회",
  targetFilterLabels: [],
  staffFilterLabels: [],
  excludeStatuses: [],
  slackAutoEnabled: false,
  slackRegions: [],
  hours: { start: "09:00", end: "19:00" },
  ringTimeoutSec: 20,
  retryMax: 2,
  retryGapDays: 1,
};

const ROWS: ExternalPrimaryRowsData = {
  filterSummary: FILTER,
  counts: { total: 3, filtered: 3, callable: 3, skipped: {} },
  next: null,
  page: { number: 1, size: 50, total: 3, pages: 1, query: "" },
  rows: [],
  serverNow: "2026-12-09T01:00:05.000Z",
};

const ENDPOINTS: PrimaryTargetEndpoints = {
  rows: "/t/rows",
  row: (id) => `/t/rows/${id}`,
  rowVisit: (id) => `/t/rows/${id}/visit`,
  rowComments: (id) => `/t/rows/${id}/comments`,
  stats: "/t/stats",
  scheduleCheck: "/t/schedule-check",
  engineState: "/t/engine/state",
  engineRuns: "/t/engine/runs",
  engineStop: "/t/engine/stop",
  engineRound: "/t/engine/round",
  engineAttemptResult: (id) => `/t/engine/attempts/${id}/result`,
  enginePairing: "/t/engine/pairing",
  engineApp: "/t/engine/app",
};

let container: HTMLDivElement;
let root: Root;
let ctx: DialWorkspaceContext | null = null;

function CaptureSlot(props: { ctx: DialWorkspaceContext }) {
  ctx = props.ctx;
  return <div data-testid="dial-slot">{props.ctx.stage}</div>;
}
const SLOTS = { DialWorkspace: CaptureSlot };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  ctx = null;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

function need<T>(found: T | null | undefined, name: string): T {
  if (found === null || found === undefined) throw new Error(`${name} 을(를) 찾지 못했습니다`);
  return found;
}
const context = () => need(ctx, "슬롯이 받은 ctx");

interface Post {
  url: string;
  body: string;
}

/** engine 은 읽을 때마다 새로 부른다 — 시험 도중 상태를 바꿀 수 있다. */
function installFetch(engine: () => EngineState, options: { rows?: ExternalPrimaryRowsData; onPost?: (url: string) => void } = {}): Post[] {
  const posts: Post[] = [];
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if ((init?.method ?? "GET") === "POST") {
        posts.push({ url, body: String(init?.body ?? "") });
        options.onPost?.(url);
        return json(200, { success: true, data: {} });
      }
      if (url.startsWith("/t/engine/state")) return json(200, { success: true, data: engine() });
      if (url.startsWith("/t/rows?") || url === "/t/rows") return json(200, { success: true, data: options.rows ?? ROWS });
      return json(404, { success: false, error: { code: "NOT_FOUND", message: "없음" } });
    }),
  );
  return posts;
}

async function mountScreen(): Promise<void> {
  await act(async () => {
    root.render(
      <PrimaryAutocallScreen userName="시험" partner="" isSuper isExclusive erpBaseUrl="" endpoints={ENDPOINTS} slots={SLOTS} />,
    );
  });
  await wait(0);
}

const runUrls = (posts: Post[]) => posts.map((p) => p.url);

describe("PrimaryAutocallScreen — 새 「전화하기」 화면 자리(slots.DialWorkspace)", () => {
  it("거는 중 — 통화 창·옛 본문 없이 슬롯에 단계·통화·으뜸 단추를 넘긴다", async () => {
    installFetch(() => ({ ...ENGINE, run: RUN, current: DIALING }));
    await mountScreen();
    expect(container.querySelector('[data-testid="dial-slot"]')?.textContent).toBe("calling");
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[aria-label="자동 오토콜 제어"]')).toBeNull();
    expect(container.querySelector("table")).toBeNull();
    expect(context().view).toBe("dial");
    expect(context().call?.id).toBe("att-9");
    expect(context().call?.phase).toBe("calling");
    expect(context().call?.connected).toBe(false);
    expect(context().primaryButton).toEqual({ kind: "stop", disabled: false, busy: false });
    expect(context().endCallMode).toBe("stop");
  });

  it("통화 전 — 걸 수 있으면 「전화 걸기」가 켜지고, start 는 시작 주소로 간다", async () => {
    const posts = installFetch(() => ENGINE);
    await mountScreen();
    expect(context().stage).toBe("idle");
    expect(context().primaryButton).toEqual({ kind: "start", disabled: false, busy: false });
    await act(async () => {
      context().start();
    });
    await wait(0);
    expect(runUrls(posts)).toEqual([ENDPOINTS.engineRuns]);
  });

  it("업무폰이 끊겼으면 으뜸 단추가 꺼진다", async () => {
    installFetch(() => ({ ...ENGINE, device: { ...ENGINE.device!, online: false } }));
    await mountScreen();
    expect(context().primaryButton.disabled).toBe(true);
  });

  it("목록으로 옮기면 지금 표를 그리고, 세 칸으로 돌아오면 표를 내린다", async () => {
    installFetch(() => ENGINE);
    await mountScreen();
    await act(async () => {
      context().openView("table");
    });
    await wait(0);
    expect(context().view).toBe("table");
    expect(container.querySelectorAll("table")).toHaveLength(1);
    await act(async () => {
      context().openView("dial");
    });
    await wait(0);
    expect(context().view).toBe("dial");
    expect(container.querySelector("table")).toBeNull();
  });

  it("받은 통화의 「통화 끝내기」 — 통화만 끊고, 결과를 저장하면 다음 번호를 이어 건다", async () => {
    let phase: "talking" | "ended" | "saved" = "talking";
    const posts = installFetch(
      () => {
        if (phase === "talking") return { ...ENGINE, run: { ...RUN, status: "connected" }, current: ANSWERED };
        const lastStop = { stopReason: "connected", endedAt: "2026-12-09T01:01:00.000Z" };
        return phase === "ended" ? { ...ENGINE, pendingResult: PENDING, lastStop } : { ...ENGINE, lastStop };
      },
      {
        onPost: (url) => {
          if (url === ENDPOINTS.engineStop) phase = "ended";
          if (url === ENDPOINTS.engineAttemptResult("att-9")) phase = "saved";
        },
      },
    );
    await mountScreen();
    expect(context().endCallMode).toBe("hangup");
    await act(async () => {
      context().endCall();
    });
    await wait(0);
    expect(context().stage).toBe("result");
    expect(context().call?.phase).toBe("result");
    await act(async () => {
      await context().submitResult({ result: "부재", memo: "" });
    });
    await wait(0);
    await wait(0);
    expect(runUrls(posts)).toEqual([ENDPOINTS.engineStop, ENDPOINTS.engineAttemptResult("att-9"), ENDPOINTS.engineRuns]);
  });

  it("받은 통화의 끊는 중 틈(run=null·폰 종료 전)에는 endCallMode가 none이고 오토콜을 멈추지 않는다", async () => {
    let phase: "talking" | "closing" | "ended" | "saved" = "talking";
    const lastStop = { stopReason: "connected", endedAt: "2026-12-09T01:01:00.000Z" };
    const posts = installFetch(
      () => {
        if (phase === "talking") return { ...ENGINE, run: { ...RUN, status: "connected" }, current: ANSWERED };
        if (phase === "closing") {
          return { ...ENGINE, run: null, current: ANSWERED, pendingResult: { ...PENDING, status: "active" }, lastStop };
        }
        return phase === "ended" ? { ...ENGINE, pendingResult: PENDING, lastStop } : { ...ENGINE, lastStop };
      },
      {
        onPost: (url) => {
          if (url === ENDPOINTS.engineStop) phase = "closing";
          if (url === ENDPOINTS.engineAttemptResult("att-9")) phase = "saved";
        },
      },
    );
    await mountScreen();
    expect(context().endCallMode).toBe("hangup");
    await act(async () => {
      context().endCall();
    });
    await wait(0);
    // 폰이 끊기 전 중간 상태: 받은 통화가 stop 으로 떨어지면 안 된다
    expect(context().endCallMode).toBe("none");
    await act(async () => {
      context().endCall();
    });
    await wait(0);
    phase = "ended";
    await act(async () => {
      context().refresh();
    });
    await wait(0);
    expect(context().stage).toBe("result");
    await act(async () => {
      await context().submitResult({ result: "부재", memo: "" });
    });
    await wait(0);
    await wait(0);
    expect(runUrls(posts)).toEqual([ENDPOINTS.engineStop, ENDPOINTS.engineAttemptResult("att-9"), ENDPOINTS.engineRuns]);
  });

  it("오토콜 실행 중(run=running)이지만 발신 전 대기 구간은 stage가 waiting-next다", async () => {
    installFetch(() => ({ ...ENGINE, run: RUN, current: null, pendingResult: null }));
    await mountScreen();
    expect(context().stage).toBe("waiting-next");
  });

  it("「오토콜 멈춤」을 누른 통화는 결과를 저장해도 다음 번호를 걸지 않는다", async () => {
    let phase: "talking" | "ended" | "saved" = "talking";
    const posts = installFetch(
      () => {
        if (phase === "talking") return { ...ENGINE, run: { ...RUN, status: "connected" }, current: ANSWERED };
        const lastStop = { stopReason: "connected", endedAt: "2026-12-09T01:01:00.000Z" };
        return phase === "ended" ? { ...ENGINE, pendingResult: PENDING, lastStop } : { ...ENGINE, lastStop };
      },
      {
        onPost: (url) => {
          if (url === ENDPOINTS.engineStop) phase = "ended";
          if (url === ENDPOINTS.engineAttemptResult("att-9")) phase = "saved";
        },
      },
    );
    await mountScreen();
    await act(async () => {
      context().stop();
    });
    await wait(0);
    await act(async () => {
      await context().submitResult({ result: "부재", memo: "" });
    });
    await wait(0);
    await wait(0);
    expect(runUrls(posts)).toEqual([ENDPOINTS.engineStop, ENDPOINTS.engineAttemptResult("att-9")]);
  });

  it("저장한 결과 대기는 서버가 아직 같은 것을 돌려줘도 다시 띄우지 않는다", async () => {
    installFetch(() => ({ ...ENGINE, pendingResult: PENDING }));
    await mountScreen();
    expect(context().stage).toBe("result");
    await act(async () => {
      await context().submitResult({ result: "부재", memo: "" });
    });
    await wait(0);
    expect(context().call).toBeNull();
    expect(context().stage).not.toBe("result");
  });

  it("저장하면 「{업체}: 「{결과}」로 남겼습니다」를 알린다 — 새 화면의 낱말로", async () => {
    installFetch(() => ({ ...ENGINE, pendingResult: PENDING }));
    await mountScreen();
    await act(async () => {
      await context().submitResult({ result: "부재", memo: "" });
    });
    await wait(0);
    expect(document.body.textContent).toContain("시험상사: 「못 받음」로 남겼습니다");
    expect(document.body.textContent).not.toContain("통화 결과(부재)를 저장했습니다");
  });

  it("적어 둔 것은 통화 번호별로 남는다", async () => {
    installFetch(() => ({ ...ENGINE, pendingResult: PENDING }));
    await mountScreen();
    const draft: ResultDraft = { pick: "재통화", memo: "내일 오전", visitAt: "", fields: {}, touched: {}, missing: [] };
    await act(async () => {
      context().onDraftChange({ ...draft, callbackDate: "2026-12-10" });
    });
    expect(context().getDraft()).toMatchObject({ pick: "재통화", memo: "내일 오전", callbackDate: "2026-12-10" });
  });
});

// ── 저장 훅 ──────────────────────────────────────────────

let form: ResultForm | null = null;
function FormHarness(props: UseResultFormOptions) {
  form = useResultForm(props);
  return null;
}
const currentForm = () => need(form, "저장 훅");

async function mountForm(options: Partial<UseResultFormOptions> & { onSubmit: UseResultFormOptions["onSubmit"] }): Promise<void> {
  await act(async () => {
    root.render(<FormHarness mode="attempt" companyName="시험상사" phoneText="010-****-1234" addressText="" {...options} />);
  });
}

const submitSpy = (reply: ResultSubmitReply = { ok: true }) =>
  vi.fn<(payload: ResultSubmitPayload) => Promise<ResultSubmitReply>>(async () => reply);

async function choose(pick: string, memo: string, callbackDate: string) {
  await act(async () => {
    currentForm().setPick(pick);
    currentForm().setMemo(memo);
    currentForm().setCallbackDate(callbackDate);
  });
  await act(async () => {
    await currentForm().handleSave();
  });
}

describe("useResultForm — 다시 전화할 날과 저장 실패", () => {
  it("「재통화」에서 고른 날은 callbackDate 로 함께 간다", async () => {
    const onSubmit = submitSpy();
    await mountForm({ onSubmit });
    await choose("재통화", "내일 다시", "2026-12-10");
    expect(onSubmit).toHaveBeenCalledWith({ result: "재통화", memo: "내일 다시", callbackDate: "2026-12-10" });
  });

  it("날을 골랐어도 다른 결과면 callbackDate 를 싣지 않는다", async () => {
    const onSubmit = submitSpy();
    await mountForm({ onSubmit });
    await choose("부재", "", "2026-12-10");
    expect(onSubmit).toHaveBeenCalledWith({ result: "부재", memo: "" });
  });

  it("날을 고르지 않은 「재통화」는 본문에 칸 자체가 없다(지금과 같은 본문)", async () => {
    const onSubmit = submitSpy();
    await mountForm({ onSubmit });
    await choose("재통화", "", "");
    expect(Object.keys(onSubmit.mock.calls[0][0])).toEqual(["result", "memo"]);
  });

  it("저장이 실패하면 적은 글·고른 결과·날이 남고 까닭을 보인다 — 저장됨 알림은 없다", async () => {
    const onSubmit = submitSpy({ ok: false, message: "저장에 실패했습니다." });
    const onSaved = vi.fn();
    await mountForm({ onSubmit, onSaved });
    await choose("재통화", "남아야 하는 글", "2026-12-10");
    expect(currentForm().memo).toBe("남아야 하는 글");
    expect(currentForm().pick).toBe("재통화");
    expect(currentForm().callbackDate).toBe("2026-12-10");
    expect(currentForm().error).toBe("저장에 실패했습니다.");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("적는 내용 알림 — 날을 고르기 전에는 지금 칸 그대로, 고른 뒤에는 날이 함께 남는다", async () => {
    const drafts: ResultDraft[] = [];
    await mountForm({ onSubmit: submitSpy(), onDraftChange: (d) => drafts.push(d) });
    expect(Object.keys(drafts.at(-1)!)).toEqual(["pick", "memo", "visitAt", "visitConfirmed", "fields", "touched", "missing"]);
    await act(async () => {
      currentForm().setCallbackDate("2026-12-12");
    });
    expect(drafts.at(-1)!.callbackDate).toBe("2026-12-12");
    await act(async () => {
      currentForm().setMemo("더 적음");
    });
    expect(drafts.at(-1)).toMatchObject({ memo: "더 적음", callbackDate: "2026-12-12" });
    await act(async () => {
      currentForm().setCallbackDate("");
    });
    expect(drafts.at(-1)!.callbackDate).toBeUndefined();
  });

  it("이어받은 날은 되살아난다", async () => {
    await mountForm({
      onSubmit: submitSpy(),
      getDraft: () => ({ pick: "재통화", memo: "", visitAt: "", fields: {}, touched: {}, missing: [], callbackDate: "2026-12-14" }),
    });
    expect(currentForm().callbackDate).toBe("2026-12-14");
  });
});

describe("dial-context — 새 화면의 결과 낱말", () => {
  it("저장 값은 그대로 두고 「재통화」「부재」만 「다시 전화」「못 받음」으로 보인다", () => {
    expect(["방문접수", "재통화", "관심 없음", "부재", "결번"].map(dialResultLabel)).toEqual([
      "방문접수",
      "다시 전화",
      "관심 없음",
      "못 받음",
      "결번",
    ]);
    expect(buildDialResultToast("한빛", "재통화")).toBe("한빛: 「다시 전화」로 남겼습니다");
  });
});

describe("dial-context — 단계·으뜸 단추·「통화 끝내기」 규칙", () => {
  const target = (phase: "calling" | "result", connected: boolean) => ({
    id: "a",
    entryId: "e",
    companyName: "c",
    phoneMasked: "p",
    phase,
    connected,
  });
  const base = {
    barAction: "start" as const,
    redialOffered: false,
    busyAction: "",
    deviceOnline: true,
    hasCurrentCall: false,
    callable: 3,
    filterEnabled: true,
    disabledByAdmin: false,
  };

  it("단계 — 통화가 있으면 그 단계, 없으면 다음 번호 대기/통화 전", () => {
    expect(dialStage(target("calling", false), false)).toBe("calling");
    expect(dialStage(target("result", true), true)).toBe("result");
    expect(dialStage(null, true)).toBe("waiting-next");
    expect(dialStage(null, false)).toBe("idle");
  });

  it("「통화 끝내기」 — 받은 통화는 끊기, 받기 전은 오토콜 멈춤, 그 밖은 없음", () => {
    expect(dialEndCallMode(target("calling", true), "connected", "stop")).toBe("hangup");
    expect(dialEndCallMode(target("calling", false), "running", "stop")).toBe("stop");
    expect(dialEndCallMode(target("calling", true), undefined, "stop")).toBe("none");
    expect(dialEndCallMode(target("calling", true), "stopped", "stop")).toBe("none");
    expect(dialEndCallMode(target("calling", true), "stopped", "start")).toBe("none");
    expect(dialEndCallMode(target("result", true), "stopped", "stop")).toBe("none");
    expect(dialEndCallMode(null, "running", "stop")).toBe("none");
  });

  it("으뜸 단추 — 옛 막대와 같은 조건", () => {
    expect(dialPrimaryButton(base)).toEqual({ kind: "start", disabled: false, busy: false });
    expect(dialPrimaryButton({ ...base, callable: 0 }).disabled).toBe(true);
    expect(dialPrimaryButton({ ...base, hasCurrentCall: true }).disabled).toBe(true);
    expect(dialPrimaryButton({ ...base, filterEnabled: false }).disabled).toBe(true);
    expect(dialPrimaryButton({ ...base, disabledByAdmin: true }).disabled).toBe(true);
    expect(dialPrimaryButton({ ...base, redialOffered: true, callable: 0 })).toEqual({ kind: "redial", disabled: false, busy: false });
    expect(dialPrimaryButton({ ...base, barAction: "restart", callable: 0 })).toEqual({ kind: "restart", disabled: false, busy: false });
    expect(dialPrimaryButton({ ...base, barAction: "stop", busyAction: "stop" })).toEqual({ kind: "stop", disabled: true, busy: true });
  });
});
