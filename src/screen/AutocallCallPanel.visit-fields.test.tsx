// @vitest-environment jsdom
// 방문접수 저장 때 서버가 「통합협업 등록에 필요한 칸이 비었다」(VISIT_REQUIRED_FIELDS)고 돌려주면, 통화 칸이 빠진 칸만 입력칸으로 보인다.
// 채워 다시 저장하면 visitFields 를 함께 보낸다. 화면 시험은 통화 칸을 그려 보고, 요청 시험은 훅이 보내는 본문과 받은 실패 답을 본다.
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutocallCallPanel } from "./AutocallCallPanel";
import type { AutocallScreenState } from "./autocall-view";
import { useAutocall, type Reply, type UseAutocall } from "./use-autocall";

const STATE: AutocallScreenState = {
  device: null,
  run: null,
  current: null,
  pendingResult: { id: "att-1", entryId: "e1", companyName: "시험상사", phoneMasked: "010-****-1234", status: "ended", talkSec: 30 },
  today: { totals: { calls: 1, connected: 1, noAnswer: 0, spentSec: 30 }, rows: [] },
  settings: { ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, cooldownDays: 30, hours: { start: "09:00", end: "19:00" }, excludeStatuses: [], targetFilters: [] },
  withinHours: true,
  lists: [],
  lastStop: null,
  serverNow: "2026-12-02T01:00:00.000Z",
  canEditSettings: false,
  statusOptions: [],
  myFilter: { filters: [], updatedAt: null, updatedByName: "" },
};

const REQUIRED_MESSAGE = "방문접수로 바꾸려면 먼저 입력해 주세요 (빠진 칸: 주소지, 사업자유형)";
const noop = () => undefined;
const idle = () => Promise.resolve<Reply<unknown>>({ ok: true, data: null });

type SaveFn = (attemptId: string, result: string, memo: string, visitFields?: Record<string, string>) => Promise<Reply<unknown>>;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.unstubAllGlobals();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

function mountPanel(onSave: SaveFn) {
  return act(async () => {
    root.render(
      <AutocallCallPanel
        state={STATE}
        serverNowMs={Date.parse(STATE.serverNow)}
        justSaved={false}
        startDisabled={false}
        busy={{ start: false, stop: false, result: false }}
        onStop={idle}
        onStart={idle}
        onSaveResult={onSave}
        onResultSaved={noop}
        onDismissSaved={noop}
        onOpenEntry={noop}
        offsetClassName=""
      />,
    );
  });
}

const buttons = () => Array.from(container.querySelectorAll("button"));
const findButton = (text: string): HTMLButtonElement | undefined => buttons().find((b) => b.textContent?.trim() === text);

function need<T>(found: T | null | undefined, name: string): T {
  if (found === null || found === undefined) throw new Error(`${name} 을(를) 찾지 못했습니다`);
  return found;
}

// label 글자로 입력칸을 찾는다 — 이름이 label 로 이어져 있어야 찾아진다
function field(name: string): HTMLInputElement | null {
  const label = Array.from(container.querySelectorAll("label")).find((l) => l.textContent?.trim() === name);
  const control = label?.control;
  return control instanceof HTMLInputElement ? control : null;
}

async function click(button: HTMLButtonElement): Promise<void> {
  await act(async () => {
    button.click();
  });
}

async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
  const setter = need(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set, "value 쓰기 함수");
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function typeMemo(value: string): Promise<void> {
  const memo = need(container.querySelector("textarea"), "메모 칸");
  const setter = need(Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set, "value 쓰기 함수");
  await act(async () => {
    setter.call(memo, value);
    memo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const saveButton = () => need(findButton("저장"), "저장 단추");
const alertText = () => container.querySelector('[role="alert"]')?.textContent ?? "";
const typeGroup = () => container.querySelector('[role="group"][aria-label="사업자유형"]');

describe("통화 칸 — 방문접수에 필요한 칸 입력", () => {
  it("(a) 빠진 칸만 입력칸으로 보이고, 다 채워야 저장되며, 채운 값이 visitFields 로 간다", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: REQUIRED_MESSAGE, code: "VISIT_REQUIRED_FIELDS", missing: ["주소지", "사업자유형"] });
    onSave.mockResolvedValueOnce({ ok: true, data: null });
    await mountPanel(onSave);

    // 처음에는 입력칸이 없다
    expect(typeGroup()).toBeNull();
    expect(field("주소지")).toBeNull();

    await click(need(findButton("방문접수"), "방문접수 단추"));
    await typeMemo("통화 메모");
    await click(saveButton());

    // 서버가 말한 빠진 칸만 — 주소지 글 칸과 사업자유형 단추 둘. 상호명·연락처는 없다.
    expect(onSave.mock.calls[0]).toEqual(["att-1", "방문접수", "통화 메모"]);
    expect(alertText()).toBe(REQUIRED_MESSAGE);
    expect(container.textContent).toContain("통합협업 등록에 필요한 칸");
    expect(container.textContent).toContain("채운 값은 1차 DB에도 저장됩니다.");
    const address = need(field("주소지"), "주소지 칸");
    expect(address.placeholder).toBe("사업장 주소");
    expect(address.maxLength).toBe(200);
    expect(field("상호명")).toBeNull();
    expect(field("연락처")).toBeNull();
    const group = need(typeGroup(), "사업자유형 묶음");
    expect(Array.from(group.querySelectorAll("button")).map((b) => b.textContent)).toEqual(["개인", "법인"]);
    expect(saveButton().disabled).toBe(true);

    // 하나만 채우면 아직 꺼져 있고, 공백만 쳐도 빈 것으로 본다
    await typeInto(address, "   ");
    await click(need(findButton("법인"), "법인 단추"));
    expect(need(findButton("법인"), "법인 단추").getAttribute("aria-pressed")).toBe("true");
    expect(need(findButton("개인"), "개인 단추").getAttribute("aria-pressed")).toBe("false");
    expect(saveButton().disabled).toBe(true);

    await typeInto(address, " 서울 강남구 테헤란로 1 ");
    expect(saveButton().disabled).toBe(false);

    await click(saveButton());
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave.mock.calls[1]).toEqual(["att-1", "방문접수", "통화 메모", { 주소지: "서울 강남구 테헤란로 1", 사업자유형: "법인" }]);
  });

  it("(a) 입력칸은 상호명·연락처·주소지·사업자유형 순서이고, 연락처는 전화 입력칸이다", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: "빠진 칸이 있습니다", code: "VISIT_REQUIRED_FIELDS", missing: ["사업자유형", "연락처", "상호명", "주소지"] });
    await mountPanel(onSave);
    await click(need(findButton("방문접수"), "방문접수 단추"));
    await click(saveButton());

    const names = ["상호명", "연락처", "주소지"].map((name) => need(field(name), `${name} 칸`));
    const order = Array.from(container.querySelectorAll("label, [role='group'][aria-label='사업자유형']"));
    expect(order.map((el) => el.getAttribute("aria-label") ?? el.textContent?.trim())).toEqual(["상호명", "연락처", "주소지", "사업자유형"]);
    expect(names[0].placeholder).toBe("상호명");
    expect(names[0].maxLength).toBe(100);
    expect(names[1].type).toBe("tel");
    expect(names[1].inputMode).toBe("tel");
    expect(names[1].placeholder).toBe("010-0000-0000");
    expect(names[1].maxLength).toBe(30);
  });

  it("(a) 같은 칸이 또 비었다고 돌아와도 이미 쳐 둔 값은 남는다", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: REQUIRED_MESSAGE, code: "VISIT_REQUIRED_FIELDS", missing: ["주소지", "사업자유형"] });
    onSave.mockResolvedValueOnce({ ok: false, message: REQUIRED_MESSAGE, code: "VISIT_REQUIRED_FIELDS", missing: ["주소지", "사업자유형"] });
    await mountPanel(onSave);
    await click(need(findButton("방문접수"), "방문접수 단추"));
    await click(saveButton());
    await typeInto(need(field("주소지"), "주소지 칸"), "서울 어딘가");
    await click(need(findButton("개인"), "개인 단추"));
    await click(saveButton());

    expect(need(field("주소지"), "주소지 칸").value).toBe("서울 어딘가");
    expect(need(findButton("개인"), "개인 단추").getAttribute("aria-pressed")).toBe("true");
  });

  it("(b) 다른 code 의 실패는 글만 보이고 입력칸은 없다", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: "이미 저장된 결과입니다", code: "ALREADY_SAVED", missing: ["주소지"] });
    await mountPanel(onSave);
    await click(need(findButton("방문접수"), "방문접수 단추"));
    await click(saveButton());

    expect(alertText()).toBe("이미 저장된 결과입니다");
    expect(typeGroup()).toBeNull();
    expect(field("주소지")).toBeNull();
    expect(container.textContent).not.toContain("통합협업 등록에 필요한 칸");
  });

  it("(b) code 가 같아도 아는 이름이 하나도 없으면 입력칸은 없다", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: "빠진 칸: 계좌", code: "VISIT_REQUIRED_FIELDS", missing: ["계좌"] });
    await mountPanel(onSave);
    await click(need(findButton("방문접수"), "방문접수 단추"));
    await click(saveButton());

    expect(alertText()).toBe("빠진 칸: 계좌");
    expect(container.textContent).not.toContain("통합협업 등록에 필요한 칸");
    expect(saveButton().disabled).toBe(false);
  });

  it("(c) 입력칸이 보인 뒤 다른 결과를 고르면 숨고, 저장은 visitFields 없이 간다", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: REQUIRED_MESSAGE, code: "VISIT_REQUIRED_FIELDS", missing: ["주소지", "사업자유형"] });
    onSave.mockResolvedValueOnce({ ok: true, data: null });
    await mountPanel(onSave);
    await click(need(findButton("방문접수"), "방문접수 단추"));
    await click(saveButton());
    await typeInto(need(field("주소지"), "주소지 칸"), "서울 어딘가");
    expect(need(field("주소지"), "주소지 칸").value).toBe("서울 어딘가");

    await click(need(findButton("가망"), "가망 단추"));
    expect(field("주소지")).toBeNull();
    expect(typeGroup()).toBeNull();
    expect(saveButton().disabled).toBe(false);

    await click(saveButton());
    expect(onSave.mock.calls[1]).toEqual(["att-1", "가망", ""]);
  });

  it("(c) 방문접수로 되돌아오면 입력칸이 다시 보이고 쳐 둔 값도 남아 있다", async () => {
    const onSave = vi.fn<SaveFn>();
    onSave.mockResolvedValueOnce({ ok: false, message: REQUIRED_MESSAGE, code: "VISIT_REQUIRED_FIELDS", missing: ["주소지", "사업자유형"] });
    await mountPanel(onSave);
    await click(need(findButton("방문접수"), "방문접수 단추"));
    await click(saveButton());
    await typeInto(need(field("주소지"), "주소지 칸"), "서울 어딘가");
    await click(need(findButton("가망"), "가망 단추"));
    await click(need(findButton("방문접수"), "방문접수 단추"));

    expect(need(field("주소지"), "주소지 칸").value).toBe("서울 어딘가");
    expect(need(typeGroup(), "사업자유형 묶음").querySelectorAll("button").length).toBe(2);
  });
});

// ── 요청 — 훅이 보내는 본문과 받은 실패 답 ──

interface Sent {
  url: string;
  body: unknown;
}

const SOURCE = { kind: "entries", entryIds: ["e1"], label: "시험 목록" } as const;

describe("useAutocall.saveResult — visitFields 와 실패 답의 code·missing", () => {
  let sent: Sent[];
  let resultBody: unknown;

  function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    sent.push({ url, body });
    const answer = url === "/api/autocall/state" ? { success: true, data: STATE } : resultBody;
    return Promise.resolve({ ok: true, json: () => Promise.resolve(answer) } as Response);
  }

  async function mountHook(): Promise<UseAutocall> {
    const out: { api: UseAutocall | null } = { api: null };
    function Probe() {
      const api = useAutocall({ source: SOURCE });
      useEffect(() => {
        out.api = api;
      });
      return null;
    }
    await act(async () => {
      root.render(<Probe />);
    });
    return need(out.api, "훅");
  }

  const resultCalls = () => sent.filter((s) => s.url === "/api/autocall/attempts/att%2F1/result");

  beforeEach(() => {
    sent = [];
    resultBody = { success: true, data: {} };
    vi.stubGlobal("fetch", vi.fn(fakeFetch));
  });

  it("visitFields 를 주면 본문에 싣고, 안 주거나 비어 있으면 싣지 않는다", async () => {
    const api = await mountHook();
    await act(async () => {
      await api.saveResult("att/1", "방문접수", "메모", { 상호명: "시험상사", 사업자유형: "개인" });
    });
    await act(async () => {
      await api.saveResult("att/1", "가망", "메모");
    });
    await act(async () => {
      await api.saveResult("att/1", "가망", "메모", {});
    });

    expect(resultCalls().map((c) => c.body)).toStrictEqual([
      { result: "방문접수", memo: "메모", visitFields: { 상호명: "시험상사", 사업자유형: "개인" } },
      { result: "가망", memo: "메모" },
      { result: "가망", memo: "메모" },
    ]);
  });

  it("서버가 code·missing 을 주면 실패 답에 담아 돌려준다(글이 아닌 것은 걸러 낸다)", async () => {
    resultBody = { success: false, error: { code: "VISIT_REQUIRED_FIELDS", message: "빠진 칸: 사업자유형", missing: ["사업자유형", 3, null, "주소지"] } };
    const api = await mountHook();
    let reply: Reply<unknown> | null = null;
    await act(async () => {
      reply = await api.saveResult("att/1", "방문접수", "");
    });
    expect(reply).toStrictEqual({ ok: false, message: "빠진 칸: 사업자유형", code: "VISIT_REQUIRED_FIELDS", missing: ["사업자유형", "주소지"] });
  });

  it("code·missing 이 없으면 지금과 같은 모양(message 만)이다", async () => {
    resultBody = { success: false, error: { message: "저장하지 못했습니다" } };
    const api = await mountHook();
    let reply: Reply<unknown> | null = null;
    await act(async () => {
      reply = await api.saveResult("att/1", "가망", "");
    });
    expect(reply).toStrictEqual({ ok: false, message: "저장하지 못했습니다" });
  });

  it("missing 이 배열이 아니면 담지 않는다", async () => {
    resultBody = { success: false, error: { code: "VISIT_REQUIRED_FIELDS", message: "빠진 칸이 있습니다", missing: "주소지" } };
    const api = await mountHook();
    let reply: Reply<unknown> | null = null;
    await act(async () => {
      reply = await api.saveResult("att/1", "방문접수", "");
    });
    expect(reply).toStrictEqual({ ok: false, message: "빠진 칸이 있습니다", code: "VISIT_REQUIRED_FIELDS" });
  });
});
