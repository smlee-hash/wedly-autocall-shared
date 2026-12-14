// @vitest-environment jsdom
// 0.9.13 NO.972 방문접수 주소지 고치기 — 1차 DB 줄에 주소가 이미 있어도 방문접수 저장 창에서 직원이 주소를 고칠 수 있어야 한다.
//  · 「방문접수」를 고르면(직접 방문접수 포함) 주소지 칸을 늘 보이고 지금 주소로 미리 채운다.
//  · 고쳤고 비어 있지 않을 때만 visitFields.주소지 로 싣는다 — 고치지 않고 저장하면 서버가 지금 주소를 그대로 둔다.
//  · 서버가 주소지가 비었다고 하면(VISIT_REQUIRED_FIELDS) 같은 주소지 칸으로 받는다 — 빠진 칸 상자에는 주소지를 다시 그리지 않는다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryResultModal, { type ResultDraft, type ResultSubmitReply } from "./PrimaryResultModal";
import type { ScheduleValidator } from "./schedule-validation";
import type { ExternalPrimaryRow } from "./types";

const ADDR = "서울 강남구 테헤란로 1";
const NEW_ADDR = "대전 유성구 대학로 2";

const ROW: ExternalPrimaryRow = {
  id: "e1",
  companyName: "마루전기",
  ceoName: "김대표",
  phone: "010-1111-2222",
  businessAddress: ADDR,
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

type Props = Parameters<typeof PrimaryResultModal>[0];
type Submit = Props["onSubmit"];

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
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

const okReply: ResultSubmitReply = { ok: true };
const missingReply = (missing: string[]): ResultSubmitReply => ({ ok: false, code: "VISIT_REQUIRED_FIELDS", missing });

function attemptProps(onSubmit: Submit, over: Partial<Props> = {}): Props {
  return {
    mode: "attempt",
    phase: "result",
    connected: true,
    companyName: "마루전기",
    phoneText: "010-****-2222",
    phoneMasked: "010-****-2222",
    addressText: ROW.businessAddress,
    detailRow: ROW,
    callingDetail: ROW,
    initialPick: "방문접수",
    onClose: vi.fn(),
    onSubmit,
    ...over,
  };
}

function directProps(onSubmit: Submit, over: Partial<Props> = {}): Props {
  return {
    mode: "direct-visit",
    companyName: "마루전기",
    phoneText: "010-1111-2222",
    addressText: ROW.businessAddress,
    detailRow: ROW,
    initialPick: "방문접수",
    onClose: vi.fn(),
    onSubmit,
    ...over,
  };
}

async function mount(props: Props) {
  await act(async () => {
    root.render(<PrimaryResultModal {...props} />);
  });
}

const normalized = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
const buttonByText = (text: string) => {
  const found = Array.from(container.querySelectorAll("button")).find((b) => normalized(b) === text);
  if (!found) throw new Error(`「${text}」 단추를 찾지 못했습니다`);
  return found;
};
const saveButton = () => {
  const found = Array.from(container.querySelectorAll("button")).find((b) => /^(결과 저장|방문접수 저장)$/.test(normalized(b)));
  if (!found) throw new Error("저장 단추를 찾지 못했습니다");
  return found;
};
/** 글자가 「주소지」로 시작하는 label 안의 입력칸 — 늘 보이는 주소 칸이든 빠진 칸 상자의 칸이든 모두 센다. */
const addressInputs = () =>
  Array.from(container.querySelectorAll("label"))
    .filter((l) => normalized(l).startsWith("주소지"))
    .map((l) => l.querySelector("input"))
    .filter((x): x is HTMLInputElement => x !== null);
const missingBox = () => container.textContent?.includes("통합 DB 관리 등록에 필요한 필수 칸이 비어 있습니다") ?? false;

async function click(button: HTMLButtonElement) {
  await act(async () => {
    button.click();
  });
}
async function typeAddress(value: string) {
  const [input] = addressInputs();
  if (!input) throw new Error("주소지 칸을 찾지 못했습니다");
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function typeMemo(value: string) {
  const area = container.querySelector("textarea");
  if (!area) throw new Error("메모 칸을 찾지 못했습니다");
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(area, value);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const sentPayload = (submit: ReturnType<typeof vi.fn>, nth = 0) => submit.mock.calls[nth]?.[0] as Record<string, unknown>;

describe("PrimaryResultModal — 방문접수 주소지 고치기(0.9.13 NO.972)", () => {
  it("방문접수를 고르면 빠진 칸이 없어도 지금 주소로 미리 채운 주소지 칸이 하나 보이고, 필수 칸 상자는 없다", async () => {
    await mount(attemptProps(vi.fn<Submit>()));
    expect(addressInputs()).toHaveLength(1);
    expect(addressInputs()[0].value).toBe(ADDR);
    expect(missingBox()).toBe(false);
  });

  it("방문접수가 아닌 결과에는 주소지 칸이 없다", async () => {
    await mount(attemptProps(vi.fn<Submit>(), { initialPick: "가망" }));
    expect(addressInputs()).toHaveLength(0);
  });

  it("주소를 고치지 않고 저장하면 visitFields 를 싣지 않는다", async () => {
    const submit = vi.fn<Submit>().mockResolvedValue(okReply);
    await mount(attemptProps(submit));
    await click(saveButton());
    expect(submit).toHaveBeenCalledTimes(1);
    expect(sentPayload(submit)).toEqual({ result: "방문접수", memo: "" });
  });

  it("주소를 고치면 앞뒤 빈칸을 떼어 visitFields.주소지 로 싣는다", async () => {
    const submit = vi.fn<Submit>().mockResolvedValue(okReply);
    await mount(attemptProps(submit));
    await typeAddress(`  ${NEW_ADDR} `);
    await click(saveButton());
    expect(sentPayload(submit)).toEqual({ result: "방문접수", memo: "", visitFields: { 주소지: NEW_ADDR } });
  });

  it("칸을 비우거나 앞뒤 빈칸만 다른 같은 주소로 되돌리면 싣지 않는다", async () => {
    const submit = vi.fn<Submit>().mockResolvedValue({ ok: false, message: "다시" });
    await mount(attemptProps(submit));
    await typeAddress("");
    await click(saveButton());
    await typeAddress(`  ${ADDR}  `);
    await click(saveButton());
    expect(submit.mock.calls.map(([p]) => p)).toEqual([
      { result: "방문접수", memo: "" },
      { result: "방문접수", memo: "" },
    ]);
  });

  it("다른 결과로 바꾸면 주소지 칸이 사라지고 고친 주소를 싣지 않는다", async () => {
    const submit = vi.fn<Submit>().mockResolvedValue(okReply);
    await mount(attemptProps(submit));
    await typeAddress(NEW_ADDR);
    await click(buttonByText("가망"));
    expect(addressInputs()).toHaveLength(0);
    await click(saveButton());
    expect(sentPayload(submit)).toEqual({ result: "가망", memo: "" });
  });

  it("업체 자료가 나중에 도착하면(고치기 전) 주소지 칸도 그 주소로 바뀐다", async () => {
    const submit = vi.fn<Submit>().mockResolvedValue(okReply);
    await mount(attemptProps(submit, { detailRow: null, callingDetail: null, addressText: "" }));
    expect(addressInputs()[0].value).toBe("");
    await mount(attemptProps(submit));
    expect(addressInputs()[0].value).toBe(ADDR);
    await click(saveButton());
    expect(sentPayload(submit)).toEqual({ result: "방문접수", memo: "" });
  });

  it("직원이 먼저 고친 뒤 업체 자료가 늦게 도착해도 고친 주소를 덮지 않고 그대로 싣는다", async () => {
    const submit = vi.fn<Submit>().mockResolvedValue(okReply);
    await mount(attemptProps(submit, { detailRow: null, callingDetail: null, addressText: "" }));
    await typeAddress(NEW_ADDR);
    await mount(attemptProps(submit));
    expect(addressInputs()[0].value).toBe(NEW_ADDR);
    await click(saveButton());
    expect(sentPayload(submit)).toEqual({ result: "방문접수", memo: "", visitFields: { 주소지: NEW_ADDR } });
  });

  it("지금 주소가 비어 있으면 처음 저장에서 바로 적은 주소를 싣는다", async () => {
    const submit = vi.fn<Submit>().mockResolvedValue(okReply);
    const empty = { ...ROW, businessAddress: "" };
    await mount(attemptProps(submit, { detailRow: empty, callingDetail: empty, addressText: "" }));
    await typeAddress(NEW_ADDR);
    await click(saveButton());
    expect(sentPayload(submit)).toEqual({ result: "방문접수", memo: "", visitFields: { 주소지: NEW_ADDR } });
  });

  it("주소를 고친 뒤 다른 결과로 바꾸면 날짜·시간 조건 검사는 숨은 고친 주소가 아니라 지금 주소로 한다", async () => {
    const validate = vi.fn<ScheduleValidator>().mockResolvedValue("ok");
    const submit = vi.fn<Submit>().mockResolvedValue(okReply);
    await mount(attemptProps(submit, { validateBeforeSave: validate }));
    await typeAddress(NEW_ADDR);
    await click(buttonByText("가망"));
    await typeMemo("다음 주 화요일 오후 2시 방문");
    await click(saveButton());
    expect(validate.mock.calls.map(([input]) => input.businessAddress)).toEqual([ADDR]);
    expect(sentPayload(submit)).toEqual({ result: "가망", memo: "다음 주 화요일 오후 2시 방문" });
  });

  it("방문접수에서 주소를 고쳤으면 날짜·시간 조건 검사도 고친 주소로 한다", async () => {
    const validate = vi.fn<ScheduleValidator>().mockResolvedValue("ok");
    const submit = vi.fn<Submit>().mockResolvedValue(okReply);
    await mount(attemptProps(submit, { validateBeforeSave: validate }));
    await typeAddress(NEW_ADDR);
    await typeMemo("다음 주 화요일 오후 2시 방문");
    await click(saveButton());
    expect(validate.mock.calls.map(([input]) => input.businessAddress)).toEqual([NEW_ADDR]);
    expect(sentPayload(submit)).toEqual({ result: "방문접수", memo: "다음 주 화요일 오후 2시 방문", visitFields: { 주소지: NEW_ADDR } });
  });

  it("서버가 주소지·사업자유형이 비었다고 하면 주소지 칸은 하나뿐이고, 필수 칸 상자에는 사업자유형만 그린다", async () => {
    const submit = vi.fn<Submit>().mockResolvedValueOnce(missingReply(["주소지", "사업자유형"])).mockResolvedValueOnce(okReply);
    const empty = { ...ROW, businessAddress: "", businessType: "" };
    await mount(attemptProps(submit, { detailRow: empty, callingDetail: empty, addressText: "" }));
    await click(saveButton());
    expect(missingBox()).toBe(true);
    expect(addressInputs()).toHaveLength(1);
    const typeGroup = container.querySelector('[role="group"][aria-label="사업자유형"]');
    expect(Array.from(typeGroup?.querySelectorAll("button") ?? []).map(normalized)).toEqual(["개인", "법인"]);
    await typeAddress("부산 해운대구 1");
    await click(buttonByText("법인"));
    await click(saveButton());
    expect(sentPayload(submit, 1)).toEqual({ result: "방문접수", memo: "", visitFields: { 주소지: "부산 해운대구 1", 사업자유형: "법인" } });
  });

  it("서버가 주소지만 비었다고 하면 필수 칸 상자는 그리지 않고 안내 문구에 주소지가 나온다", async () => {
    const submit = vi.fn<Submit>().mockResolvedValueOnce(missingReply(["주소지"]));
    const empty = { ...ROW, businessAddress: "" };
    await mount(attemptProps(submit, { detailRow: empty, callingDetail: empty, addressText: "" }));
    await click(saveButton());
    expect(missingBox()).toBe(false);
    expect(addressInputs()).toHaveLength(1);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("주소지");
  });

  it("서버가 주소지가 비었다고 했으면 미리 채운 주소를 고치지 않아도 싣는다 — 화면의 주소가 옛 값이라 같은 안내가 끝없이 돌지 않게", async () => {
    const submit = vi.fn<Submit>().mockResolvedValueOnce(missingReply(["주소지"])).mockResolvedValueOnce(okReply);
    await mount(attemptProps(submit));
    await click(saveButton());
    await click(saveButton());
    expect(sentPayload(submit, 1)).toEqual({ result: "방문접수", memo: "", visitFields: { 주소지: ADDR } });
  });

  it("적던 내용(draft)에 고친 주소가 있으면 그 주소로 다시 그리고 싣는다", async () => {
    const draft: ResultDraft = {
      pick: "방문접수",
      memo: "",
      visitAt: "",
      fields: { 주소지: NEW_ADDR },
      touched: { 주소지: true },
      missing: [],
    };
    const submit = vi.fn<Submit>().mockResolvedValue(okReply);
    await mount(attemptProps(submit, { initialPick: null, getDraft: () => draft }));
    expect(addressInputs()[0].value).toBe(NEW_ADDR);
    await click(saveButton());
    expect(sentPayload(submit)).toEqual({ result: "방문접수", memo: "", visitFields: { 주소지: NEW_ADDR } });
  });

  it("직접 방문접수 창도 같다 — 지금 주소로 미리 채우고, 고쳤을 때만 싣는다", async () => {
    const submit = vi.fn<Submit>().mockResolvedValue(okReply);
    await mount(directProps(submit));
    expect(addressInputs()).toHaveLength(1);
    expect(addressInputs()[0].value).toBe(ADDR);
    await click(saveButton());
    expect(sentPayload(submit)).toEqual({ result: "방문접수", memo: "" });
    await typeAddress(NEW_ADDR);
    await click(saveButton());
    expect(sentPayload(submit, 1)).toEqual({ result: "방문접수", memo: "", visitFields: { 주소지: NEW_ADDR } });
  });
});
