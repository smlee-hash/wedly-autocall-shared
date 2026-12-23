// @vitest-environment jsdom
// NO.1059 통화 창 선택형 시간표 — 누르면 방문일시가 채워지고, 예약 어려움·시간표 외 일시는 확인 팝업을 한 번 거친다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimaryResultModal, { type ResultDraft } from "./PrimaryResultModal";
import type { CallVisitTimesView } from "./call-visit-times";
import type { ScheduleValidator } from "./schedule-validation";
import type { ExternalPrimaryRow, SlackScheduleNoticeItem, SlackTimeConstraint } from "./types";
import { visitConfirmKey } from "./visit-time-slots";

const ADDR = "경기 이천시 부발읍 1";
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

const CONSTRAINT: SlackTimeConstraint = {
  dates: ["2026-12-23", "2026-12-24"],
  dateLabel: "12/23 (수), 12/24 (목)",
  minMinute: 540,
  maxMinute: 1020,
  allowLabel: "09:00~17:00",
  // 12/23 은 13시·16시만, 12/24 는 11시만 빠진다
  exclusions: [
    { startMinute: 540, endMinute: 779, label: "09:00~12:59", dates: ["2026-12-23"] },
    { startMinute: 840, endMinute: 959, label: "14:00~15:59", dates: ["2026-12-23"] },
    { startMinute: 660, endMinute: 719, label: "11:00~11:59", dates: ["2026-12-24"] },
  ],
  structured: true,
};
const noticeItem = (id: string, constraint: SlackTimeConstraint | null): SlackScheduleNoticeItem => ({
  id,
  regions: ["경기 이천시"],
  label: "경기 이천시",
  source: "slack",
  receivedAt: "2026-12-21T01:00:00.000Z",
  rawSummary: "",
  constraint,
});
const view = (...items: SlackScheduleNoticeItem[]): CallVisitTimesView => ({ status: "ready", region: "경기 이천시", items });
const TABLE_VIEW = view(noticeItem("i1", CONSTRAINT));
const CHIP_VIEW = view(noticeItem("i2", null));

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

const okSubmit = () => vi.fn<Submit>().mockResolvedValue({ ok: true });

function props(over: Partial<Props> = {}): Props {
  return {
    mode: "attempt",
    phase: "result",
    connected: true,
    companyName: "마루전기",
    phoneText: "010-****-2222",
    phoneMasked: "010-****-2222",
    addressText: ADDR,
    detailRow: ROW,
    callingDetail: ROW,
    initialPick: "가망",
    visitTimes: TABLE_VIEW,
    onClose: vi.fn(),
    onSubmit: okSubmit(),
    ...over,
  };
}
async function mount(over: Partial<Props> = {}) {
  const value = props(over);
  await act(async () => {
    root.render(<PrimaryResultModal {...value} />);
  });
  return value;
}

const normalized = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const slot = (label: string) => {
  const found = container.querySelector<HTMLButtonElement>(`button[aria-label^="${label}"]`);
  if (!found) throw new Error(`「${label}」 칸을 찾지 못했습니다`);
  return found;
};
const pressed = () =>
  Array.from(container.querySelectorAll('button[aria-pressed="true"][aria-label*="월 "]')).map((b) => b.getAttribute("aria-label"));
const dialog = () => container.querySelector<HTMLElement>("[data-visit-time-confirm]");
const buttonByText = (text: string, scope: ParentNode = container) => {
  const found = Array.from(scope.querySelectorAll("button")).find((b) => normalized(b) === text);
  if (!found) throw new Error(`「${text}」 단추를 찾지 못했습니다`);
  return found;
};
const dialogButton = (text: string) => {
  const box = dialog();
  if (!box) throw new Error("확인 팝업이 없습니다");
  return buttonByText(text, box);
};
const saveButton = () => {
  const found = Array.from(container.querySelectorAll("button")).find((b) => /^(결과 저장|방문접수 저장)$/.test(normalized(b)));
  if (!found) throw new Error("저장 단추를 찾지 못했습니다");
  return found;
};
const visitInput = () => {
  const input = container.querySelector<HTMLInputElement>('input[type="datetime-local"]');
  if (!input) throw new Error("방문일시 칸을 찾지 못했습니다");
  return input;
};
const hint = () => normalized(container.querySelector("[data-visit-time-hint]"));
const summary = () => normalized(container.querySelector("[data-visit-time-summary]"));

async function click(button: HTMLButtonElement) {
  await act(async () => {
    button.focus();
    button.click();
  });
}
async function typeInto(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  await act(async () => {
    setter?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const typeVisitAt = (value: string) => typeInto(visitInput(), value);
const typeMemo = async (value: string) => {
  const area = container.querySelector("textarea");
  if (!area) throw new Error("메모 칸을 찾지 못했습니다");
  await typeInto(area, value);
};

describe("선택형 시간표 — 그리기", () => {
  it("머리줄 범례·보조 안내·날짜별 묶음과 4열 표를 그린다", async () => {
    await mount();
    const section = container.querySelector("[data-call-visit-times]");
    const text = normalized(section);
    expect(text.indexOf("방문 가능 시간")).toBeGreaterThanOrEqual(0);
    const legend = section?.querySelector("[data-visit-time-legend]");
    expect(Array.from(legend?.children ?? []).map(normalized)).toEqual(["가능", "선택", "예약 어려움"]);
    expect(text).toContain("회색 시간도 안내를 확인한 후 접수할 수 있습니다.");
    expect(text).toContain("12월 23일 (수)");
    expect(text).toContain("2개 가능");
    expect(text).toContain("12월 24일 (목)");
    expect(text).toContain("7개 가능");
    const tables = Array.from(section?.querySelectorAll("table") ?? []);
    expect(tables.map((t) => t.getAttribute("aria-label"))).toEqual(["12월 23일 (수) 방문 시간", "12월 24일 (목) 방문 시간"]);
    expect(Array.from(tables[0].rows).map((r) => r.cells.length)).toEqual([4, 4]);
    expect(Array.from(tables[0].querySelectorAll("button")).map(normalized)).toEqual([
      "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00",
    ]);
    // 회색 칸도 막지 않는다
    expect(slot("12월 23일 (수) 09:00 예약 어려움").disabled).toBe(false);
    expect(pressed()).toEqual([]);
    // 표로 옮긴 요청은 범위 칩을 되풀이하지 않는다
    expect(text).not.toContain("~");
  });

  it("칸 수가 4의 배수가 아니면 마지막 줄 빈 자리를 채워 열 폭을 지킨다", async () => {
    await mount({ visitTimes: view(noticeItem("i1", { ...CONSTRAINT, dates: ["2026-12-23"], exclusions: [], minMinute: 480, allowLabel: "08:00~17:00" })) });
    const table = container.querySelector("[data-call-visit-times] table") as HTMLTableElement;
    expect(Array.from(table.rows).map((r) => r.cells.length)).toEqual([4, 4, 4]);
    expect(table.querySelectorAll("button")).toHaveLength(9);
  });

  it("표가 없는 요청(시간 제한 없음)은 전과 같다 — 칩만 있고 표·범례·안내 문구·요약이 없다", async () => {
    await mount({ visitTimes: CHIP_VIEW });
    expect(container.querySelector("[data-call-visit-times] table")).toBeNull();
    expect(container.querySelector("[data-visit-time-legend]")).toBeNull();
    expect(container.querySelector("[data-visit-time-hint]")).toBeNull();
    expect(container.querySelector("[data-visit-time-summary]")).toBeNull();
    expect(container.textContent).toContain("방문일시 (선택)");
    expect(container.textContent).not.toContain("직접 수정 가능");
  });

  it("표와 칩 요청이 섞이면 표 아래에 칩 카드가 남는다", async () => {
    await mount({ visitTimes: view(noticeItem("i2", null), noticeItem("i1", CONSTRAINT)) });
    const section = container.querySelector("[data-call-visit-times]");
    // 문서 순서 — 표 둘 다음에 칩 카드의 지역 이름이 온다
    const order = Array.from(section?.querySelectorAll("table, span") ?? []).flatMap((el) =>
      el.tagName === "TABLE" ? ["표"] : normalized(el) === "경기 이천시" ? ["칩"] : [],
    );
    expect(order).toEqual(["표", "표", "칩"]);
  });

  it("직접 방문접수 창에는 시간표가 없다", async () => {
    await mount({ mode: "direct-visit", initialPick: "방문접수" });
    expect(container.querySelector("table")).toBeNull();
    expect(container.querySelector("[data-visit-time-summary]")).toBeNull();
  });
});

describe("선택형 시간표 — 방문일시와 연동", () => {
  it("가능 칸은 팝업 없이 바로 선택되고 방문일시·안내·요약이 함께 바뀐다", async () => {
    await mount();
    expect(hint()).toBe("표에서 시간을 선택하면 자동으로 입력됩니다.");
    await click(slot("12월 23일 (수) 13:00"));
    expect(dialog()).toBeNull();
    expect(visitInput().value).toBe("2026-12-23T13:00");
    expect(pressed()).toEqual(["12월 23일 (수) 13:00 가능"]);
    expect(normalized(slot("12월 23일 (수) 13:00"))).toBe("✓ 13:00");
    expect(hint()).toBe("시간표에서 선택하거나 직접 수정할 수 있습니다.");
    expect(summary()).toBe("선택한 방문 일시 12월 23일 (수) 오후 1시");
    // 다른 가능 칸을 누르면 하나만 옮겨 간다
    await click(slot("12월 24일 (목) 09:00"));
    expect(pressed()).toEqual(["12월 24일 (목) 09:00 가능"]);
    expect(visitInput().value).toBe("2026-12-24T09:00");
  });

  it("예약 어려움 칸은 확인 팝업부터 — 「다시 선택」이 처음 초점이고, 누르면 앞 선택이 그대로다", async () => {
    await mount();
    await click(slot("12월 23일 (수) 13:00"));
    await click(slot("12월 23일 (수) 09:00"));
    const box = dialog();
    expect(box?.getAttribute("role")).toBe("alertdialog");
    expect(normalized(box)).toContain("이 시간으로 접수할까요?");
    expect(normalized(box)).toContain("2026년 12월 23일 (수) 오전 9시");
    expect(normalized(box)).toContain("선택한 시간은 예약이 어려운 시간대입니다. 그래도 접수할 수 있습니다.");
    expect(document.activeElement).toBe(dialogButton("다시 선택"));
    // 아직 바뀌지 않았다
    expect(visitInput().value).toBe("2026-12-23T13:00");
    await click(dialogButton("다시 선택"));
    expect(dialog()).toBeNull();
    expect(pressed()).toEqual(["12월 23일 (수) 13:00 가능"]);
    expect(visitInput().value).toBe("2026-12-23T13:00");
    // 닫히면 누르던 칸으로 초점이 돌아간다
    expect(document.activeElement).toBe(slot("12월 23일 (수) 09:00"));
  });

  it("「계속 진행」이면 선택되고 주황 안내가 나오며, 같은 칸을 다시 눌러도 또 묻지 않는다", async () => {
    await mount();
    await click(slot("12월 23일 (수) 09:00"));
    await click(dialogButton("계속 진행"));
    expect(dialog()).toBeNull();
    expect(pressed()).toEqual(["12월 23일 (수) 09:00 예약 어려움"]);
    expect(visitInput().value).toBe("2026-12-23T09:00");
    expect(hint()).toBe("선택한 시간은 예약이 어려운 시간대입니다.");
    expect(summary()).toBe("선택한 방문 일시 12월 23일 (수) 오전 9시");
    await click(slot("12월 23일 (수) 09:00"));
    expect(dialog()).toBeNull();
    expect(visitInput().value).toBe("2026-12-23T09:00");
  });

  it("직접 고치면 표와 맞춘다 — 표에 있으면 선택, 30분 단위·다른 날짜면 풀리고 시간표 외 안내", async () => {
    await mount();
    await typeVisitAt("2026-12-24T10:00");
    expect(pressed()).toEqual(["12월 24일 (목) 10:00 가능"]);
    await typeVisitAt("2026-12-24T10:30");
    expect(pressed()).toEqual([]);
    expect(hint()).toBe("시간표에 없는 일시라 예약 가능 여부를 확인할 수 없습니다.");
    expect(summary()).toBe("선택한 방문 일시 12월 24일 (목) 오전 10시 30분");
    await typeVisitAt("2026-12-23T09:00");
    expect(pressed()).toEqual(["12월 23일 (수) 09:00 예약 어려움"]);
    expect(dialog()).toBeNull();
  });

  it("「지우기」는 방문일시·선택·확인을 함께 비운다", async () => {
    await mount();
    expect(container.textContent).toContain("직접 수정 가능");
    await click(slot("12월 23일 (수) 09:00"));
    await click(dialogButton("계속 진행"));
    await click(buttonByText("지우기"));
    expect(visitInput().value).toBe("");
    expect(pressed()).toEqual([]);
    expect(hint()).toBe("표에서 시간을 선택하면 자동으로 입력됩니다.");
    // 지운 뒤에는 같은 칸도 다시 묻는다
    await click(slot("12월 23일 (수) 09:00"));
    expect(dialog()?.getAttribute("role")).toBe("alertdialog");
  });

  it("고르지 않았을 때 요약은 「방문접수」 결과에만 나온다", async () => {
    await mount({ initialPick: "가망" });
    expect(summary()).toBe("");
    await click(buttonByText("방문접수"));
    expect(summary()).toBe("시간을 선택해 주세요");
  });
});

describe("선택형 시간표 — 저장", () => {
  it("방문일시 없이도 다른 결과를 저장한다", async () => {
    const { onSubmit } = await mount();
    await click(saveButton());
    expect(dialog()).toBeNull();
    expect(onSubmit).toHaveBeenCalledWith({ result: "가망", memo: "" });
  });

  it("가능 칸은 확인 없이 저장하고, 저장 전 검사에는 확인 표시를 싣지 않는다", async () => {
    const validateBeforeSave = vi.fn<ScheduleValidator>().mockResolvedValue("ok");
    const { onSubmit } = await mount({ validateBeforeSave });
    await click(slot("12월 23일 (수) 13:00"));
    await click(saveButton());
    expect(dialog()).toBeNull();
    expect(validateBeforeSave.mock.calls[0][0].visitAtConfirmed ?? false).toBe(false);
    expect(onSubmit).toHaveBeenCalledWith({ result: "가망", memo: "", visitAt: "2026-12-23T13:00" });
  });

  it("시간표 외 일시는 저장할 때 한 번 묻는다 — 「다시 선택」은 저장하지 않고 누르던 저장 단추로, 「계속 진행」은 이어서 저장", async () => {
    const validateBeforeSave = vi.fn<ScheduleValidator>().mockResolvedValue("ok");
    const { onSubmit, onClose } = await mount({ validateBeforeSave });
    await typeVisitAt("2026-12-30T14:00");
    await click(saveButton());
    expect(normalized(dialog())).toContain("2026년 12월 30일 (수) 오후 2시");
    expect(normalized(dialog())).toContain("시간표에 없는 일시라 예약 가능 여부를 확인할 수 없습니다. 그래도 접수할 수 있습니다.");
    expect(validateBeforeSave).not.toHaveBeenCalled();
    await click(dialogButton("다시 선택"));
    expect(dialog()).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(visitInput().value).toBe("2026-12-30T14:00");
    expect(document.activeElement).toBe(saveButton());

    await click(saveButton());
    await click(dialogButton("계속 진행"));
    expect(dialog()).toBeNull();
    expect(validateBeforeSave).toHaveBeenCalledTimes(1);
    expect(validateBeforeSave.mock.calls[0][0]).toMatchObject({ visitAt: "2026-12-30T14:00", visitAtConfirmed: true });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({ result: "가망", memo: "", visitAt: "2026-12-30T14:00" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("예약 어려움 시간을 직접 적었으면 저장할 때 묻고, 칸을 눌러 확인했으면 저장할 때 또 묻지 않는다", async () => {
    const validateBeforeSave = vi.fn<ScheduleValidator>().mockResolvedValue("ok");
    const { onSubmit } = await mount({ validateBeforeSave });
    await typeVisitAt("2026-12-23T09:00");
    await click(saveButton());
    expect(normalized(dialog())).toContain("선택한 시간은 예약이 어려운 시간대입니다.");
    await click(dialogButton("다시 선택"));
    await click(slot("12월 23일 (수) 10:00"));
    await click(dialogButton("계속 진행"));
    await click(saveButton());
    expect(dialog()).toBeNull();
    expect(validateBeforeSave).toHaveBeenCalledTimes(1);
    expect(validateBeforeSave.mock.calls[0][0]).toMatchObject({ visitAt: "2026-12-23T10:00", visitAtConfirmed: true });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("확인한 뒤 직접 고쳤다가 되돌리면 확인이 풀려 다시 묻는다", async () => {
    await mount();
    await click(slot("12월 23일 (수) 09:00"));
    await click(dialogButton("계속 진행"));
    await typeVisitAt("2026-12-23T09:30");
    await typeVisitAt("2026-12-23T09:00");
    await click(saveButton());
    expect(dialog()?.getAttribute("role")).toBe("alertdialog");
  });

  it("확인한 회색 시간에 초점이 남고, 가능한 시간을 고르면 확인이 풀려 그 회색 시간을 다시 묻는다", async () => {
    await mount();
    await click(slot("12월 23일 (수) 09:00"));
    await click(dialogButton("계속 진행"));
    expect(document.activeElement).toBe(slot("12월 23일 (수) 09:00"));
    // 바로 다시 누르면 이미 확인한 시간이라 묻지 않는다.
    await click(slot("12월 23일 (수) 09:00"));
    expect(dialog()).toBeNull();

    await click(slot("12월 23일 (수) 13:00"));
    await click(slot("12월 23일 (수) 09:00"));
    expect(dialog()?.getAttribute("role")).toBe("alertdialog");
  });

  it("주소지를 바꿨으면 확인 표시를 싣지 않는다 — 새 주소의 저장 전 검사가 그대로 돈다", async () => {
    const validateBeforeSave = vi.fn<ScheduleValidator>().mockResolvedValue("ok");
    await mount({ validateBeforeSave, initialPick: "방문접수" });
    await click(slot("12월 23일 (수) 09:00"));
    await click(dialogButton("계속 진행"));
    const address = Array.from(container.querySelectorAll("label"))
      .find((l) => normalized(l).startsWith("주소지"))
      ?.querySelector("input");
    if (!address) throw new Error("주소지 칸을 찾지 못했습니다");
    await typeInto(address, "대전 유성구 대학로 2");
    await click(saveButton());
    expect(validateBeforeSave).toHaveBeenCalledTimes(1);
    expect(validateBeforeSave.mock.calls[0][0].businessAddress).toBe("대전 유성구 대학로 2");
    expect(validateBeforeSave.mock.calls[0][0].visitAtConfirmed ?? false).toBe(false);
  });

  it("저장 전 검사가 「수정」이면 저장하지 않고, 다시 저장할 때 확인 팝업은 또 뜨지 않는다", async () => {
    const validateBeforeSave = vi.fn<ScheduleValidator>().mockResolvedValueOnce("edit").mockResolvedValue("ok");
    const { onSubmit } = await mount({ validateBeforeSave });
    await typeMemo("1/5 오후 3시에 다시 통화");
    await click(slot("12월 23일 (수) 09:00"));
    await click(dialogButton("계속 진행"));
    await click(saveButton());
    expect(onSubmit).not.toHaveBeenCalled();
    await click(saveButton());
    expect(dialog()).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("표가 없으면 저장도 전과 같다 — 확인 팝업 없이 바로 검사하고 저장한다", async () => {
    const validateBeforeSave = vi.fn<ScheduleValidator>().mockResolvedValue("ok");
    const { onSubmit } = await mount({ validateBeforeSave, visitTimes: CHIP_VIEW });
    await typeVisitAt("2026-12-30T14:00");
    await click(saveButton());
    expect(dialog()).toBeNull();
    expect(validateBeforeSave.mock.calls[0][0].visitAtConfirmed ?? false).toBe(false);
    expect(onSubmit).toHaveBeenCalledWith({ result: "가망", memo: "", visitAt: "2026-12-30T14:00" });
  });

  it("확인 팝업이 떠 있는 동안 바깥을 눌러도 닫히지 않고, 저장을 두 번 부르지 않는다", async () => {
    const { onSubmit, onClose } = await mount();
    await typeVisitAt("2026-12-30T14:00");
    await click(saveButton());
    const box = dialog();
    await act(async () => {
      box?.click();
    });
    expect(dialog()?.getAttribute("role")).toBe("alertdialog");
    expect(onClose).not.toHaveBeenCalled();
    const accept = dialogButton("계속 진행");
    await act(async () => {
      accept.click();
      accept.click();
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

// 첨부 원본의 창은 ESC 로 닫힌다(「다시 선택」과 같다). 화면 전체의 ESC 처리는 document 에서 듣고 통화 창을 닫으므로 거기까지 가면 안 된다.
describe("선택형 시간표 — 확인 팝업의 ESC", () => {
  const outerEscape = vi.fn();
  const listen = (e: KeyboardEvent) => {
    if (e.key === "Escape") outerEscape();
  };
  beforeEach(() => {
    outerEscape.mockClear();
    document.addEventListener("keydown", listen);
  });
  afterEach(() => {
    document.removeEventListener("keydown", listen);
  });
  const escape = async (type: "keydown" | "keyup", init: KeyboardEventInit = {}) => {
    await act(async () => {
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent(type, { key: "Escape", bubbles: true, cancelable: true, ...init }),
      );
    });
  };

  it("칸에서 연 팝업은 ESC 로 닫히고 앞 선택이 그대로다 — 통화 창은 닫히지 않는다", async () => {
    const { onClose } = await mount();
    await click(slot("12월 23일 (수) 13:00"));
    await click(slot("12월 23일 (수) 09:00"));
    await escape("keydown");
    expect(dialog()).toBeNull();
    expect(pressed()).toEqual(["12월 23일 (수) 13:00 가능"]);
    expect(visitInput().value).toBe("2026-12-23T13:00");
    expect(document.activeElement).toBe(slot("12월 23일 (수) 09:00"));
    expect(outerEscape).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("누르고 있어 되풀이해 오는 ESC 도 통화 창까지 가지 않고, 손을 뗀 뒤 새로 누른 ESC 는 전처럼 간다", async () => {
    await mount();
    await click(slot("12월 23일 (수) 09:00"));
    await escape("keydown");
    await escape("keydown", { repeat: true });
    await escape("keydown", { repeat: true });
    expect(outerEscape).not.toHaveBeenCalled();
    await escape("keyup");
    await escape("keydown");
    expect(outerEscape).toHaveBeenCalledTimes(1);
  });

  it("ESC 를 누른 채 다른 키를 떼도 되풀이해 오는 ESC 는 통화 창까지 가지 않는다", async () => {
    await mount();
    await click(slot("12월 23일 (수) 09:00"));
    await escape("keydown");
    await escape("keyup", { key: "Enter" });
    await escape("keydown", { repeat: true });
    expect(outerEscape).not.toHaveBeenCalled();
  });

  it("떼는 신호를 놓쳐도 새로 누른 ESC 는 전처럼 간다", async () => {
    await mount();
    await click(slot("12월 23일 (수) 09:00"));
    await escape("keydown");
    await escape("keydown");
    expect(outerEscape).toHaveBeenCalledTimes(1);
  });

  it("저장할 때 뜬 팝업도 ESC 면 저장하지 않고 적은 일시가 남으며, 다시 저장하면 또 묻는다", async () => {
    const { onSubmit } = await mount();
    await typeVisitAt("2026-12-30T14:00");
    await click(saveButton());
    await escape("keydown");
    expect(dialog()).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(visitInput().value).toBe("2026-12-30T14:00");
    expect(document.activeElement).toBe(saveButton());
    await click(saveButton());
    expect(dialog()?.getAttribute("role")).toBe("alertdialog");
  });

  it("팝업 뒤 배경은 첨부 원본의 색이고, 방문일시 아래 안내는 바뀔 때 읽어 준다", async () => {
    await mount();
    expect(container.querySelector("[data-visit-time-hint]")?.getAttribute("aria-live")).toBe("polite");
    await click(slot("12월 23일 (수) 09:00"));
    expect(dialog()?.className).toContain("bg-[#10213765]");
  });

  it("제목은 WEDLY 글자 층을 쓰고, 안내 줄·날짜·하단 요약·팝업 본문과 단추의 글자 크기는 첨부 원본과 같다", async () => {
    await mount();
    const title = container.querySelector("[data-call-visit-times] h3");
    expect(title?.className).toContain("text-wedly-sub");
    expect(title?.className).toContain("font-bold");
    const hint = container.querySelector("[data-visit-time-hint]");
    expect(hint?.className).toContain("text-[12px]");
    expect(hint?.className).toContain("text-[#65758b]");
    const dateLabel = Array.from(container.querySelectorAll("[data-call-visit-times] strong")).find(
      (el) => el.textContent === "12월 23일 (수)",
    );
    expect(dateLabel?.className).toContain("text-[14px] font-bold");
    await click(slot("12월 23일 (수) 13:00"));
    expect(container.querySelector("[data-visit-time-summary] strong")?.className).toContain("text-[14px]");
    const summaryLabel = container.querySelector("[data-visit-time-summary] span");
    expect(summaryLabel?.className).toContain("text-[12px]");
    expect(summaryLabel?.className).toContain("font-medium");
    const editable = Array.from(container.querySelectorAll("label span")).find((el) => el.textContent === "직접 수정 가능");
    expect(editable?.className).toBe("text-[12px] text-[#65758b]");
    await click(slot("12월 23일 (수) 09:00"));
    expect(dialog()?.querySelector("h2")?.className).toContain("text-wedly-section");
    expect(dialog()?.querySelector("strong")?.className).not.toContain("text-wedly-value");
    for (const label of ["다시 선택", "계속 진행"]) {
      expect(dialogButton(label).className).toContain("text-[14px] font-[650] max-[551px]:text-[13px]");
    }
  });

  it("안내 글은 머리 줄에 붙고 첫 날짜와는 17px 떨어지며, 시간·팝업·저장 단추는 손 모양 커서다 — 첨부 원본과 같다", async () => {
    await mount();
    const heading = container.querySelector("[data-visit-time-legend]")?.parentElement?.parentElement;
    const guide = heading?.lastElementChild;
    expect(guide?.textContent).toBe("회색 시간도 안내를 확인한 후 접수할 수 있습니다.");
    expect(heading?.className).toBe("");
    expect(guide?.className.split(" ")).toContain("m-0");
    expect(heading?.parentElement?.className).toBe("flex flex-col gap-[17px]");
    expect(heading?.nextElementSibling?.querySelector("table")?.getAttribute("aria-label")).toBe("12월 23일 (수) 방문 시간");
    expect(slot("12월 23일 (수) 13:00").className.split(" ")).toContain("cursor-pointer");
    expect(saveButton().className.split(" ")).toContain("cursor-pointer");
    await click(slot("12월 23일 (수) 09:00"));
    for (const label of ["다시 선택", "계속 진행"]) {
      expect(dialogButton(label).className.split(" ")).toContain("cursor-pointer");
    }
  });
});

describe("선택형 시간표 — 창을 닫았다 다시 열 때", () => {
  it("고른 방문일시와 확인한 상태를 알리고, 되살리면 선택·확인이 그대로다", async () => {
    const onDraftChange = vi.fn<(draft: ResultDraft) => void>();
    await mount({ onDraftChange });
    await click(slot("12월 23일 (수) 09:00"));
    await click(dialogButton("계속 진행"));
    const draft = onDraftChange.mock.calls.at(-1)?.[0];
    if (!draft) throw new Error("적던 내용을 알리지 않았습니다");
    expect(draft.visitAt).toBe("2026-12-23T09:00");
    expect(draft.visitConfirmed).toBe(visitConfirmKey("limited", "2026-12-23T09:00"));

    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    const { onSubmit } = await mount({ getDraft: () => draft });
    expect(visitInput().value).toBe("2026-12-23T09:00");
    expect(pressed()).toEqual(["12월 23일 (수) 09:00 예약 어려움"]);
    await click(saveButton());
    expect(dialog()).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("확인 상태가 없는 옛 초안도 그대로 되살린다", async () => {
    await mount({
      getDraft: () => ({ pick: "가망", memo: "", visitAt: "2026-12-23T09:00", fields: {}, touched: {}, missing: [] }),
    });
    expect(pressed()).toEqual(["12월 23일 (수) 09:00 예약 어려움"]);
    await click(saveButton());
    expect(dialog()?.getAttribute("role")).toBe("alertdialog");
  });
});
