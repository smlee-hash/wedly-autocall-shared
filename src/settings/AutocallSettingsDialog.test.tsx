// @vitest-environment jsdom
// 공용 설정 창 — 줄 모드(entries)는 관리자와 직원이 보는 것이 다르고, 목록 모드(list)는 ERP 설정 창 그대로다.
// 서버는 부르지 않는다: 앱이 넘기는 저장·읽기 함수는 시험용 대역으로 갈아 끼워 무엇을 받았는지만 본다.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import type { FilterCondition } from "@wedly/ui-shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AutocallSettings, StaffFilterRow } from "../rules";
import type { Reply, SavedStaffFilter, StaffFilterList } from "../screen/use-autocall";
import { AutocallSettingsDialog, type AutocallSettingsDialogProps } from "./AutocallSettingsDialog";
import { ENTRIES_HINT, popoverRoom, SEARCH_HINT } from "./SettingsCard";
import type { AutocallSelectProps, AutocallSettingsInput } from "./types";

const SETTINGS: AutocallSettings = {
  ringTimeoutSec: 25,
  retryMax: 2,
  retryGapDays: 1,
  cooldownDays: 30,
  hours: { start: "09:00", end: "19:00" },
  excludeStatuses: ["상담중"],
  targetFilters: [],
};
const NAME_FILTER: FilterCondition = { field: "02상호명", operator: "contains", value: "테스트" };
const FIELDS = [{ key: "02상호명", label: "상호명", type: "title" }];

const ROWS: StaffFilterRow[] = [
  { userId: "u1", userName: "테스트 직원", hasDevice: true, filters: [NAME_FILTER], updatedAt: "2026-11-30T01:00:00.000Z", updatedByName: "테스트 관리자", callable: 99 },
  { userId: "u2", userName: "필터 모름 직원", hasDevice: false, filters: null, updatedAt: null, updatedByName: "", callable: null },
  { userId: "u3", userName: "필터 없음 직원", hasDevice: true, filters: [], updatedAt: null, updatedByName: "", callable: 55 },
];

// 앱의 고르기 칸 대역 — 고른 값의 이름만 단추에 보인다
function FakeSelect({ id, value, options, disabled }: AutocallSelectProps) {
  return (
    <button type="button" id={id} aria-haspopup="listbox" disabled={disabled}>
      {options.find((o) => o.value === value)?.label ?? ""}
    </button>
  );
}

// 값을 바꿀 수 있는 고르기 칸 대역 — 시험이 고를 값을 직접 넣는다
function PickSelect({ id, value, options, onChange, disabled }: AutocallSelectProps) {
  return (
    <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

const onSave = vi.fn<(settings: AutocallSettingsInput) => Promise<Reply<AutocallSettings>>>(() => Promise.resolve({ ok: true, data: SETTINGS }));
const onSaveMyFilter = vi.fn((filters: FilterCondition[]): Promise<Reply<SavedStaffFilter>> =>
  Promise.resolve({ ok: true, data: { userId: "me", filters, updatedAt: "2026-11-30T01:00:00.000Z", updatedByName: "테스트 직원" } }),
);
const loadStaffFilters = vi.fn<(listId?: string) => Promise<Reply<StaffFilterList>>>(() => Promise.resolve({ ok: true, data: { staff: ROWS } }));
const onSaveStaffFilter = vi.fn((userId: string, filters: FilterCondition[]): Promise<Reply<SavedStaffFilter>> =>
  Promise.resolve({ ok: true, data: { userId, filters, updatedAt: "2026-11-30T01:00:00.000Z", updatedByName: "테스트 관리자" } }),
);
const onClose = vi.fn();
// 조건이 없으면 7줄, 있으면 3줄이 맞는다고 치는 센 함수
const countRow = vi.fn((filters: FilterCondition[]): number => (filters.length === 0 ? 7 : 3));

function entriesProps(who: { canEdit: boolean }): AutocallSettingsDialogProps {
  return {
    scope: "entries",
    canEdit: who.canEdit,
    settings: SETTINGS,
    statusOptions: [],
    myFilter: { filters: [NAME_FILTER], updatedAt: null, updatedByName: "" },
    filterFields: FIELDS,
    getFilterOptions: () => [],
    Select: FakeSelect,
    withinHours: true,
    countRow,
    saving: false,
    savingFilter: false,
    onSave,
    onSaveMyFilter,
    loadStaffFilters,
    onSaveStaffFilter,
    onClose,
  };
}

function listProps(who: { canEdit: boolean }): AutocallSettingsDialogProps {
  return {
    canEdit: who.canEdit,
    settings: SETTINGS,
    statusOptions: ["상담중", "계약완료"],
    myFilter: { filters: [], updatedAt: null, updatedByName: "" },
    filterFields: FIELDS,
    getFilterOptions: () => [],
    Select: FakeSelect,
    listId: "tab-1",
    tabLabel: "시험 탭",
    saving: false,
    savingFilter: false,
    onSave,
    onSaveMyFilter,
    loadStaffFilters,
    onSaveStaffFilter,
    onClose,
  };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await React.act(async () => root.unmount());
  container.remove();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

async function show(props: AutocallSettingsDialogProps) {
  await React.act(async () => {
    root.render(<AutocallSettingsDialog {...props} />);
  });
  // 직원 목록 읽기 약속이 끝나 표가 그려질 때까지 한 번 더 비운다
  await React.act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

const dialogText = () => container.querySelector('[role="dialog"]')?.textContent ?? "";
const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
// 단추가 있으면 그 글자, 없으면 undefined — 있는지 없는지를 글자로 확인한다
const labelOf = (text: string) => button(text)?.textContent?.trim();
const staffRows = () => [...container.querySelectorAll("tbody tr")];
const cell = (row: Element, index: number) => row.querySelectorAll("td")[index]?.textContent?.trim() ?? "";
const heads = () => [...container.querySelectorAll("thead th")].map((th) => th.textContent?.trim());

describe("줄 모드(entries) — 관리자", () => {
  it("규칙·대상 조건 창과 직원별 필터 표가 함께 뜨고, 진행상태 묶음은 없다", async () => {
    await show(entriesProps({ canEdit: true }));
    const text = dialogText();
    expect(text).toContain("오토콜 설정");
    expect(text).toContain("관리자만 바꿀 수 있습니다");
    expect(text).toContain("안 받으면 끊는 시간");
    expect(text).toContain("오토콜 대상 조건");
    expect(text).toContain("직원별 오토콜 필터");
    expect(text).not.toContain("걸지 않는 1차 DB 진행상태");
    // 직원 창의 글은 관리자 창에 없다
    expect(text).not.toContain("내 오토콜에 걸 번호를 고릅니다");
    expect(button("내 필터 저장")).toBeUndefined();
  });

  it("직원 표 셋째 칸 이름이 「표에서 맞는 줄」이고 안내 글이 줄 모드 글이다", async () => {
    await show(entriesProps({ canEdit: true }));
    expect(heads()).toContain("표에서 맞는 줄");
    expect(heads()).not.toContain("걸 수 있는 번호");
    expect(dialogText()).toContain(ENTRIES_HINT);
    expect(dialogText()).not.toContain(SEARCH_HINT);
  });

  it("직원 목록은 목록 번호 없이 읽는다", async () => {
    await show(entriesProps({ canEdit: true }));
    expect(loadStaffFilters).toHaveBeenCalledTimes(1);
    expect(loadStaffFilters).toHaveBeenCalledWith();
  });

  it("표에서 맞는 줄은 서버 값(callable)이 아니라 앱이 넘긴 센 함수로 채우고, 필터를 못 읽은 직원은 「—」", async () => {
    await show(entriesProps({ canEdit: true }));
    const rows = staffRows();
    expect(rows).toHaveLength(3);
    expect(cell(rows[0], 0)).toContain("테스트 직원");
    expect(cell(rows[0], 2)).toBe("3");
    expect(cell(rows[1], 2)).toBe("—");
    expect(cell(rows[2], 2)).toBe("7");
    // 못 읽은 직원 줄은 센 함수를 부르지 않는다
    expect(countRow).toHaveBeenCalledWith([NAME_FILTER]);
    expect(countRow).toHaveBeenCalledWith([]);
    expect(countRow).toHaveBeenCalledTimes(2);
  });

  it("센 함수를 안 주면 표에서 맞는 줄은 모두 「—」", async () => {
    await show({ ...entriesProps({ canEdit: true }), countRow: undefined });
    for (const row of staffRows()) expect(cell(row, 2)).toBe("—");
  });

  it("「설정 저장」은 진행상태 제외 칸 없이 보낸다", async () => {
    await show(entriesProps({ canEdit: true }));
    await React.act(async () => {
      button("설정 저장")?.click();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    const sent = onSave.mock.calls[0][0];
    expect(Object.keys(sent)).not.toContain("excludeStatuses");
    expect(sent).toEqual({ ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, cooldownDays: 30, hours: { start: "09:00", end: "19:00" }, targetFilters: [] });
  });
});

describe("통화한 번호 쉬는 기간 칸", () => {
  const cooldownSelect = (): HTMLSelectElement => {
    const label = [...container.querySelectorAll("label")].find((l) => l.textContent?.trim() === "통화한 번호 쉬는 기간");
    const el = label === undefined ? null : document.getElementById(label.htmlFor);
    if (!(el instanceof HTMLSelectElement)) throw new Error("「통화한 번호 쉬는 기간」 선택칸을 찾지 못했습니다");
    return el;
  };
  const pick = async (el: HTMLSelectElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    await React.act(async () => {
      setter?.call(el, value);
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };

  it("「다시 걸기 간격」 바로 뒤에 선택칸이 보이고, 지금 값(30일)과 안내 글, 선택지 5개가 있다", async () => {
    await show({ ...entriesProps({ canEdit: true }), Select: PickSelect });
    const labels = [...container.querySelectorAll("label")].map((l) => l.textContent?.trim());
    expect(labels.indexOf("통화한 번호 쉬는 기간")).toBe(labels.indexOf("다시 걸기 간격") + 1);
    const select = cooldownSelect();
    expect(select.value).toBe("30");
    expect([...select.options].map((o) => o.textContent)).toEqual(["7일", "14일", "30일", "60일", "90일"]);
    expect(dialogText()).toContain("통화한 번호는 마지막 통화일부터 이 기간 동안 다시 걸지 않습니다");
  });

  it("줄 모드: 60일로 바꿔 저장하면 저장 입력에 cooldownDays: 60 이 들어간다", async () => {
    await show({ ...entriesProps({ canEdit: true }), Select: PickSelect });
    await pick(cooldownSelect(), "60");
    await React.act(async () => {
      button("설정 저장")?.click();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toEqual({ ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, cooldownDays: 60, hours: { start: "09:00", end: "19:00" }, targetFilters: [] });
  });

  it("목록 모드: 60일로 바꿔 저장해도 cooldownDays: 60 이 같이 간다", async () => {
    await show({ ...listProps({ canEdit: true }), Select: PickSelect });
    await pick(cooldownSelect(), "60");
    await React.act(async () => {
      button("설정 저장")?.click();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].cooldownDays).toBe(60);
  });
});

describe("규칙이 바뀌면 직원별 필터 표를 다시 읽는다(걸 수 있는 번호가 규칙에 따라 바뀐다)", () => {
  const rerender = async (props: AutocallSettingsDialogProps) => {
    await React.act(async () => {
      root.render(<AutocallSettingsDialog {...props} />);
    });
    await React.act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
  };

  it.each([
    ["줄 모드", entriesProps],
    ["목록 모드", listProps],
  ])("%s: 쉬는 기간이 바뀐 설정이 오면 직원 목록을 한 번 더 읽는다", async (_name, propsOf) => {
    await show(propsOf({ canEdit: true }));
    expect(loadStaffFilters).toHaveBeenCalledTimes(1);
    await rerender({ ...propsOf({ canEdit: true }), settings: { ...SETTINGS, cooldownDays: 7 } });
    expect(loadStaffFilters).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["줄 모드", entriesProps],
    ["목록 모드", listProps],
  ])("%s: 규칙이 그대로(새 객체·제외 진행상태 순서만 다름)면 다시 읽지 않는다", async (_name, propsOf) => {
    const two = ["상담중", "계약완료"];
    await show({ ...propsOf({ canEdit: true }), settings: { ...SETTINGS, excludeStatuses: two, targetFilters: [NAME_FILTER] } });
    await rerender({
      ...propsOf({ canEdit: true }),
      settings: { ...SETTINGS, ringTimeoutSec: 50, hours: { start: "10:00", end: "18:00" }, excludeStatuses: [...two].reverse(), targetFilters: [{ ...NAME_FILTER }] },
    });
    expect(loadStaffFilters).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["줄 모드", entriesProps],
    ["목록 모드", listProps],
  ])("%s: 규칙은 그대로이고 대상 조건만 바뀐 설정이 와도 직원 목록을 한 번 더 읽는다(서버가 대상 조건으로 센다)", async (_name, propsOf) => {
    await show(propsOf({ canEdit: true }));
    expect(loadStaffFilters).toHaveBeenCalledTimes(1);
    await rerender({ ...propsOf({ canEdit: true }), settings: { ...SETTINGS, targetFilters: [NAME_FILTER] } });
    expect(loadStaffFilters).toHaveBeenCalledTimes(2);
  });
});

describe("줄 모드(entries) — 직원", () => {
  it("설명 글이 직원용이고, 회사 규칙은 위에 읽기만 하고, 아래에서 내 필터를 고친다", async () => {
    await show(entriesProps({ canEdit: false }));
    const text = dialogText();
    expect(text).toContain("내 오토콜에 걸 번호를 고릅니다 · 바꾼 값은 다음에 시작할 때부터 따릅니다");
    expect(text).not.toContain("관리자만 바꿀 수 있습니다");
    // 읽기 전용 규칙 줄
    for (const word of ["안 받으면 끊는 시간", "25초", "부재 번호 다시 걸기", "2번", "다시 걸기 간격", "통화한 번호 쉬는 기간", "30일", "거는 시간", "평일 09:00 ~ 19:00", "지금 거는 시간"]) {
      expect(text).toContain(word);
    }
    // 내 필터 칸(줄 모드 안내 글)
    expect(text).toContain(ENTRIES_HINT);
    expect(labelOf("내 필터 저장")).toBe("내 필터 저장");
  });

  it("규칙·직원 표·진행상태 묶음은 없고 서버 읽기도 하지 않는다", async () => {
    await show(entriesProps({ canEdit: false }));
    const text = dialogText();
    expect(button("설정 저장")).toBeUndefined();
    expect(text).not.toContain("직원별 오토콜 필터");
    expect(text).not.toContain("오토콜 대상 조건");
    expect(text).not.toContain("걸지 않는 1차 DB 진행상태");
    expect(loadStaffFilters).not.toHaveBeenCalled();
    // 규칙 줄은 읽기만 — 고르기 칸이 하나도 없다(내 필터 아래 칸의 고르기 칸 제외)
    const ruleList = container.querySelector("dl");
    expect(ruleList?.textContent).toContain("안 받으면 끊는 시간");
    expect(ruleList?.querySelector("button, input, select, textarea")).toBeNull();
  });

  it("내 필터를 읽지 못했으면 다시 저장하라는 글이 보인다", async () => {
    await show({ ...entriesProps({ canEdit: false }), myFilter: { filters: null, updatedAt: null, updatedByName: "" } });
    expect(dialogText()).toContain("저장된 내 오토콜 필터를 읽지 못했습니다. 다시 골라 저장해 주세요.");
  });
});

describe("목록 모드(list) — ERP 와 같다", () => {
  it("관리자: 진행상태 묶음·걸 수 있는 번호 칸·탭 기준 안내가 그대로 있다", async () => {
    await show(listProps({ canEdit: true }));
    const text = dialogText();
    expect(text).toContain("관리자만 바꿀 수 있습니다");
    expect(text).toContain("걸지 않는 1차 DB 진행상태");
    expect(labelOf("상담중")).toBe("상담중");
    expect(labelOf("계약완료")).toBe("계약완료");
    expect(heads()).toContain("걸 수 있는 번호");
    expect(heads()).not.toContain("표에서 맞는 줄");
    expect(text).toContain("걸 수 있는 번호는 시험 탭 탭 기준입니다");
    expect(text).toContain(SEARCH_HINT);
    expect(text).not.toContain(ENTRIES_HINT);
  });

  it("관리자: 직원 목록은 그 탭 번호로 읽고, 걸 수 있는 번호는 서버 값을 그대로 보인다", async () => {
    await show(listProps({ canEdit: true }));
    expect(loadStaffFilters).toHaveBeenCalledWith("tab-1");
    const rows = staffRows();
    expect(cell(rows[0], 2)).toBe("99");
    expect(cell(rows[1], 2)).toBe("—");
  });

  it("관리자: 「설정 저장」은 진행상태 제외 칸까지 보낸다", async () => {
    await show(listProps({ canEdit: true }));
    await React.act(async () => {
      button("설정 저장")?.click();
    });
    expect(onSave.mock.calls[0][0]).toEqual(SETTINGS);
  });

  it("직원: 내 필터만 있고 규칙 줄·직원 표는 없다", async () => {
    await show(listProps({ canEdit: false }));
    const text = dialogText();
    expect(text).toContain("내 오토콜에 걸 번호를 고릅니다 · 도는 중에 바꾸면 다음 번호부터 따릅니다");
    expect(labelOf("내 필터 저장")).toBe("내 필터 저장");
    expect(container.querySelector("dl")).toBeNull();
    expect(text).not.toContain("직원별 오토콜 필터");
    expect(loadStaffFilters).not.toHaveBeenCalled();
  });
});

// 글자 그대로 쓴 안내가 빠지거나 바뀌면 바로 알린다
describe("안내 글 상수", () => {
  it("줄 모드 안내 글", () => {
    expect(ENTRIES_HINT).toBe("지금 표에 보이는 줄 가운데 이 조건에도 맞는 번호만 겁니다");
  });
});

// 직원 창은 짧아서 「+ 필터」 고르는 창(떠 있는 상자)이 창 몸통 안에서 잘렸다(NO.813).
// 고르는 창이 열린 동안 칸 아래 여백을 늘려 창이 같이 커지는지 본다. jsdom 은 크기를 재지 않으므로
// 칸은 내용 아래 끝 300 + 여백, 고르는 창은 아래 끝 500 으로 친다.
describe("고르는 창이 열린 동안 칸 아래 여백", () => {
  const rect = (bottom: number) => ({ x: 0, y: 0, top: 0, left: 0, right: 0, width: 0, height: bottom, bottom, toJSON: () => ({}) }) as DOMRect;
  const padOf = (el: Element) => Number.parseFloat((el as HTMLElement).style.paddingBottom) || 0;
  // jsdom 에 원래 있던 scrollIntoView(없으면 undefined) — 끝나면 그대로 되돌린다
  const originalScroll = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");
  let scrolled: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.classList.contains("top-full")) return rect(500);
      if (this.getAttribute("role") === "group") return rect(300 + padOf(this));
      return rect(0);
    });
    scrolled = vi.fn();
    (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView = scrolled;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalScroll) Object.defineProperty(Element.prototype, "scrollIntoView", originalScroll);
    else delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("「+ 필터」로 고르는 창이 열리면 칸 아래로 나간 만큼 여백이 생기고, 닫으면 없어진다", async () => {
    await show(entriesProps({ canEdit: false }));
    const add = button("필터");
    const group = add?.closest('[role="group"]') as HTMLElement | null;
    expect(group?.getAttribute("role")).toBe("group");
    expect(group?.style.paddingBottom).toBe("");
    await React.act(async () => {
      add?.click();
    });
    expect(container.querySelectorAll(".top-full")).toHaveLength(1);
    expect(group?.style.paddingBottom).toBe("208px");
    expect(scrolled).toHaveBeenCalledWith({ block: "nearest" });
    await React.act(async () => {
      button("닫기")?.click();
    });
    expect(container.querySelector(".top-full")).toBeNull();
    expect(group?.style.paddingBottom).toBe("");
  });

  it("관리자 대상 조건 칸도 같다", async () => {
    await show(listProps({ canEdit: true }));
    const add = button("필터");
    const group = add?.closest('[role="group"]') as HTMLElement | null;
    await React.act(async () => {
      add?.click();
    });
    expect(group?.style.paddingBottom).toBe("208px");
  });

  it("여백을 이미 둔 뒤 다시 재도 같은 값 — 여백만큼 빼고 잰다", () => {
    const group = document.createElement("div");
    group.setAttribute("role", "group");
    const popover = document.createElement("div");
    popover.className = "top-full";
    expect(popoverRoom(group, popover)).toBe(208);
    group.style.paddingBottom = "208px";
    expect(popoverRoom(group, popover)).toBe(208);
  });

  it("고르는 창이 칸 안에 들어오면 여백 없음", () => {
    const group = document.createElement("div");
    group.setAttribute("role", "group");
    const popover = document.createElement("div");
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      return rect(this === popover ? 280 : 300);
    });
    expect(popoverRoom(group, popover)).toBe(0);
  });
});
