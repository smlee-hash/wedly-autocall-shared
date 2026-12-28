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

const onSave = vi.fn<(settings: AutocallSettingsInput, expected?: AutocallSettingsInput) => Promise<Reply<AutocallSettings>>>(() => Promise.resolve({ ok: true, data: SETTINGS }));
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
    expect(sent).toEqual({ ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, targetFilters: [] });
  });
});

describe("NO.1090 「오늘 건 번호 다시 걸기」 칸 — 이 값을 아는 ERP 설정에만 있다", () => {
  const REDIAL_LABEL = "오늘 건 번호 다시 걸기";
  const redialSelect = (): HTMLSelectElement | null => {
    const label = [...container.querySelectorAll("label")].find((l) => l.textContent?.trim() === REDIAL_LABEL);
    // 시험 환경에는 CSS.escape 가 없고, useId 가 만든 값은 선택자에 그대로 못 쓴다 — 속성 값으로 찾는다
    return label ? container.querySelector<HTMLSelectElement>(`select[id="${label.htmlFor}"]`) : null;
  };

  it("값이 있으면 칸이 있고, 「안 함」·하루 n번 가운데 고른 값이 저장에 실린다", async () => {
    await show({ ...listProps({ canEdit: true }), settings: { ...SETTINGS, redialPerDay: 1 }, Select: PickSelect });
    const select = redialSelect();
    expect(select?.value).toBe("1");
    expect([...(select?.options ?? [])].map((o) => o.textContent)).toEqual(["안 함", "하루 1번", "하루 2번", "하루 3번"]);
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(select, "2");
      select?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await React.act(async () => {
      button("설정 저장")?.click();
    });
    expect(onSave.mock.calls[0][0]).toEqual({ ...SETTINGS, redialPerDay: 2 });
  });

  it("값이 없는 설정(하이브·일루아)에는 칸이 없고 저장에도 싣지 않는다", async () => {
    await show({ ...entriesProps({ canEdit: true }), Select: PickSelect });
    expect(redialSelect()).toBeNull();
    await React.act(async () => {
      button("설정 저장")?.click();
    });
    expect(onSave.mock.calls[0][0]).not.toHaveProperty("redialPerDay");
  });
});

describe("NO.1115 「다 걸면 자동으로 다시 걸기」 칸 — 이 값을 아는 ERP 설정에만 있다", () => {
  const selectBy = (name: string): HTMLSelectElement | null => {
    const label = [...container.querySelectorAll("label")].find((l) => l.textContent?.trim() === name);
    return label ? container.querySelector<HTMLSelectElement>(`select[id="${label.htmlFor}"]`) : null;
  };
  const choose = async (select: HTMLSelectElement | null, value: string) => {
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(select, value);
      select?.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  const AUTO_LABEL = "다 걸면 자동으로 다시 걸기";

  it("값이 있으면 켜기·끄기를 고를 수 있고, 끄면 false 가 저장에 실린다", async () => {
    await show({ ...listProps({ canEdit: true }), settings: { ...SETTINGS, autoRedial: true, redialPerDay: 1 }, Select: PickSelect });
    const select = selectBy(AUTO_LABEL);
    expect(select?.value).toBe("on");
    expect([...(select?.options ?? [])].map((o) => o.textContent)).toEqual(["켜기", "끄기"]);
    expect(dialogText()).toContain("오늘 건 번호만 남으면 이 횟수만큼 저절로 다시 겁니다");
    await choose(select, "off");
    // 끄면 오늘 건 번호 칸의 도움말도 직접 눌러야 한다는 글로 돌아온다
    expect(dialogText()).toContain("직원이 직접 눌러야 다시 겁니다");
    await React.act(async () => {
      button("설정 저장")?.click();
    });
    expect(onSave.mock.calls[0][0]).toEqual({ ...SETTINGS, autoRedial: false, redialPerDay: 1 });
  });

  it("값이 없는 설정(하이브·일루아)에는 칸이 없고 저장에도 싣지 않는다", async () => {
    await show({ ...entriesProps({ canEdit: true }), Select: PickSelect });
    expect(selectBy(AUTO_LABEL)).toBeNull();
    await React.act(async () => {
      button("설정 저장")?.click();
    });
    expect(onSave.mock.calls[0][0]).not.toHaveProperty("autoRedial");
  });

  it("줄 모드라도 서버가 값을 주어 칸이 보이면, 고친 값과 열 때 본 값이 모두 저장에 실린다", async () => {
    await show({ ...entriesProps({ canEdit: true }), settings: { ...SETTINGS, autoRedial: true, redialPerDay: 1 }, Select: PickSelect });
    await choose(selectBy(AUTO_LABEL), "off");
    await React.act(async () => {
      button("설정 저장")?.click();
    });
    const [sent, expected] = onSave.mock.calls[0];
    expect(sent).toMatchObject({ autoRedial: false, redialPerDay: 1 });
    expect(expected).toMatchObject({ autoRedial: true, redialPerDay: 1 });
    expect(sent).not.toHaveProperty("excludeStatuses");
    expect(expected).not.toHaveProperty("excludeStatuses");
  });
});

describe("통화한 번호 쉬는 기간 칸은 없어졌다(0.8.0)", () => {
  // 옛 서버(0.6.x)가 설정에 cooldownDays 를 더 실어 보내는 경우
  const LEGACY = Object.assign({}, SETTINGS, { cooldownDays: 60 });

  it.each([
    ["줄 모드", entriesProps],
    ["목록 모드", listProps],
  ])("%s: 선택칸도 안내 글도 없다", async (_name, propsOf) => {
    await show({ ...propsOf({ canEdit: true }), Select: PickSelect });
    const labels = [...container.querySelectorAll("label")].map((l) => l.textContent?.trim());
    expect(labels).not.toContain("통화한 번호 쉬는 기간");
    expect(labels).toContain("다시 걸기 간격");
    expect(labels).toContain("거는 시간");
    expect(dialogText()).not.toContain("쉬는 기간");
    expect(dialogText()).not.toContain("다시 걸지 않습니다");
  });

  it.each([
    ["줄 모드", entriesProps],
    ["목록 모드", listProps],
  ])("%s: 옛 서버가 cooldownDays 를 실어 줘도 저장 입력에는 싣지 않는다", async (_name, propsOf) => {
    await show({ ...propsOf({ canEdit: true }), settings: LEGACY });
    await React.act(async () => {
      button("설정 저장")?.click();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(Object.keys(onSave.mock.calls[0][0])).not.toContain("cooldownDays");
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
  ])("%s: 다시 걸기 간격이 바뀐 설정이 오면 직원 목록을 한 번 더 읽는다", async (_name, propsOf) => {
    await show(propsOf({ canEdit: true }));
    expect(loadStaffFilters).toHaveBeenCalledTimes(1);
    await rerender({ ...propsOf({ canEdit: true }), settings: { ...SETTINGS, retryGapDays: 2 } });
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
    for (const word of ["안 받으면 끊는 시간", "25초", "부재 번호 먼저 다시 걸기", "2번", "다시 걸기 간격", "거는 시간", "평일 09:00 ~ 19:00", "지금 거는 시간"]) {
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

// ── 2026-12-03 승인 시안 보완 — 직원 창은 저장하면 닫히고, 비우기는 고른 칸만 비운다. 창이 열리면 저장 단추가 초점을 받는다 ──

const SAVED_REPLY: Reply<SavedStaffFilter> = {
  ok: true,
  data: { userId: "me", filters: [NAME_FILTER], updatedAt: "2026-12-03T01:00:00.000Z", updatedByName: "테스트 직원" },
};
const removeButtons = () => container.querySelectorAll('button[aria-label="필터 삭제"]');
const press = (text: string) =>
  React.act(async () => {
    button(text)?.click();
  });
// 직원 창 두 가지 — 줄 모드·목록 모드 모두 저장된 내 필터 하나가 있는 채 연다
const STAFF_WINDOWS: Array<[string, () => AutocallSettingsDialogProps]> = [
  ["줄 모드", () => entriesProps({ canEdit: false })],
  ["목록 모드", () => ({ ...listProps({ canEdit: false }), myFilter: { filters: [NAME_FILTER], updatedAt: null, updatedByName: "" } })],
];

describe("직원 창 — 저장이 성공하면 창이 닫힌다", () => {
  it.each(STAFF_WINDOWS)("%s: 「내 필터 저장」이 성공하면 창을 닫는다(onClose 한 번) — 「저장했습니다」는 보이지 않는다", async (_name, propsOf) => {
    await show(propsOf());
    await press("내 필터 저장");
    expect(onSaveMyFilter).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(labelOf("저장했습니다")).toBeUndefined();
    expect(dialogText()).not.toContain("저장했습니다");
  });

  it.each(STAFF_WINDOWS)("%s: 저장이 실패하면 닫지 않고 서버 글을 창 안에 보인다", async (_name, propsOf) => {
    onSaveMyFilter.mockResolvedValueOnce({ ok: false, message: "그 사이 다른 곳에서 먼저 바뀌었습니다." });
    await show(propsOf());
    await press("내 필터 저장");
    expect(onClose).not.toHaveBeenCalled();
    expect(dialogText()).toContain("그 사이 다른 곳에서 먼저 바뀌었습니다.");
    expect(labelOf("내 필터 저장")).toBe("내 필터 저장");
  });

  it.each(STAFF_WINDOWS)("%s: 저장 중에 창을 ×·Esc 로 닫고 다른 창이 열린 뒤 성공이 늦게 와도 그 다른 창을 닫지 않는다", async (_name, propsOf) => {
    let release: (reply: Reply<SavedStaffFilter>) => void = () => undefined;
    onSaveMyFilter.mockImplementationOnce(
      () =>
        new Promise<Reply<SavedStaffFilter>>((resolve) => {
          release = resolve;
        }),
    );
    await show(propsOf());
    await press("내 필터 저장");
    expect(onSaveMyFilter).toHaveBeenCalledTimes(1);

    // 창을 닫고(×·Esc) 다른 창이 열렸다 — onClose 는 지금 열린 창을 닫는 함수라 늦은 성공이 부르면 안 된다
    await React.act(async () => {
      root.render(<div role="dialog">다른 창</div>);
    });
    await React.act(async () => {
      release(SAVED_REPLY);
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(dialogText()).toBe("다른 창");
  });

  it("관리자 창의 저장은 그대로 — 「저장했습니다」가 잠깐 보이고 창은 닫히지 않는다", async () => {
    await show(entriesProps({ canEdit: true }));
    await press("설정 저장");
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(labelOf("저장했습니다")).toBe("저장했습니다");
  });
});

describe("직원 창 — 「비우기」는 고른 칸만 비우고 저장은 하지 않는다", () => {
  it.each(STAFF_WINDOWS)("%s: 「비우기」를 눌러도 저장 요청이 없고, 고른 조건 칩만 사라진다", async (_name, propsOf) => {
    await show(propsOf());
    expect(removeButtons()).toHaveLength(1);
    await press("비우기");
    expect(removeButtons()).toHaveLength(0);
    expect(onSaveMyFilter).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(labelOf("내 필터 저장")).toBe("내 필터 저장");
  });

  it.each(STAFF_WINDOWS)("%s: 비운 뒤 「내 필터 저장」을 눌러야 빈 필터가 저장되고, 저장이 되면 창이 닫힌다", async (_name, propsOf) => {
    onSaveMyFilter.mockResolvedValueOnce({ ok: true, data: { userId: "me", filters: [], updatedAt: "2026-12-03T01:00:00.000Z", updatedByName: "테스트 직원" } });
    await show(propsOf());
    await press("비우기");
    await press("내 필터 저장");
    expect(onSaveMyFilter).toHaveBeenCalledTimes(1);
    expect(onSaveMyFilter.mock.calls[0][0]).toEqual([]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(STAFF_WINDOWS)("%s: 비우고 저장하지 않은 채 창을 닫았다 다시 열면 저장돼 있던 값이 그대로 보인다", async (_name, propsOf) => {
    await show(propsOf());
    await press("비우기");
    expect(removeButtons()).toHaveLength(0);

    await React.act(async () => {
      root.render(null);
    });
    await show(propsOf());
    expect(removeButtons()).toHaveLength(1);
    expect(onSaveMyFilter).not.toHaveBeenCalled();
  });

  it("관리자 직원별 필터의 「비우기」는 그대로 — 눌렀을 때 바로 저장한다", async () => {
    await show(entriesProps({ canEdit: true }));
    const row = staffRows().find((tr) => tr.textContent?.includes("테스트 직원"));
    await React.act(async () => {
      (row as HTMLElement).click();
    });
    await press("비우기");
    expect(onSaveStaffFilter).toHaveBeenCalledTimes(1);
    // 직원 줄을 열 때 본 필터(expected)도 같이 간다
    expect(onSaveStaffFilter.mock.calls[0]).toEqual(["u1", [], [NAME_FILTER]]);
  });
});

describe("직원 창 — 폭과 단추 크기(승인 시안)", () => {
  const dialogClass = () => container.querySelector('[role="dialog"]')?.className ?? "";

  it.each(STAFF_WINDOWS)("%s: 창 폭은 640px 이고, 관리자 창은 지금 폭 그대로다", async (_name, propsOf) => {
    await show(propsOf());
    expect(dialogClass()).toContain("max-w-[640px]");
    expect(dialogClass()).not.toContain("max-w-2xl");
  });

  it.each([
    ["줄 모드", entriesProps],
    ["목록 모드", listProps],
  ])("%s: 관리자 창 폭은 바뀌지 않는다", async (_name, propsOf) => {
    await show(propsOf({ canEdit: true }));
    expect(dialogClass()).toContain("max-w-2xl");
    expect(dialogClass()).not.toContain("max-w-[640px]");
  });

  it.each(STAFF_WINDOWS)("%s: 본문 좌우 여백이 넓은 화면 24px·640px 이하 16px 이다(머리도 같다)", async (_name, propsOf) => {
    await show(propsOf());
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.querySelector("#modal-title")?.closest(".px-6")?.className).toContain("max-[641px]:px-4");
    expect(button("내 필터 저장")?.closest(".p-4")?.firstElementChild?.className).toContain("min-[641px]:px-2");
  });

  it.each(STAFF_WINDOWS)("%s: 두 단추는 작은 크기(h-8), 묶음 간격은 gap-2 이고 위 여백 mt-1 이다", async (_name, propsOf) => {
    await show(propsOf());
    for (const text of ["비우기", "내 필터 저장"]) {
      expect(button(text)?.className).toContain("h-8");
      expect(button(text)?.className).not.toContain("h-9");
    }
    const group = button("내 필터 저장")?.parentElement;
    expect(group?.className).toContain("gap-2");
    expect(group?.className).not.toContain("gap-3");
    expect(group?.className).toContain("mt-1");
  });

  it("관리자 직원별 필터의 두 단추는 지금 크기(h-9)와 간격(gap-3) 그대로다", async () => {
    await show(entriesProps({ canEdit: true }));
    const row = staffRows().find((tr) => tr.textContent?.includes("테스트 직원"));
    await React.act(async () => {
      (row as HTMLElement).click();
    });
    for (const text of ["비우기", "필터 저장"]) expect(button(text)?.className).toContain("h-9");
    const group = button("필터 저장")?.parentElement;
    expect(group?.className).toContain("gap-3");
    expect(group?.className).not.toContain("mt-1");
  });
});

describe("창이 열리면 저장 단추가 초점을 받는다", () => {
  it.each([
    ["줄 모드 직원", () => entriesProps({ canEdit: false }), "내 필터 저장"],
    ["목록 모드 직원", () => listProps({ canEdit: false }), "내 필터 저장"],
    ["줄 모드 관리자", () => entriesProps({ canEdit: true }), "설정 저장"],
    ["목록 모드 관리자", () => listProps({ canEdit: true }), "설정 저장"],
  ] as Array<[string, () => AutocallSettingsDialogProps, string]>)("%s: 저장 단추에 초점이 있다", async (_name, propsOf, label) => {
    await show(propsOf());
    expect(document.activeElement).toBe(button(label));
  });

  it("글을 치는 칸에 초점이 있는 채 창이 열려도 초점을 옮기지 않는다", async () => {
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    await show(entriesProps({ canEdit: false }));
    expect(document.activeElement).toBe(field);
    field.remove();
  });
});

// ── 2026-12-02 리뷰 지적(4297 글) — 조건 고르는 창의 Esc·창 너비 변화·「저장했습니다」 해제 ──

const press2 = (name: string, target: Element | Document = document) =>
  React.act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  });

describe("조건 고르는 창의 Esc — 고르는 창만 닫고 설정 창은 그대로 둔다", () => {
  it.each([
    ["줄 모드 직원 창", () => entriesProps({ canEdit: false })],
    ["줄 모드 관리자 창", () => entriesProps({ canEdit: true })],
    ["목록 모드 관리자 창", () => listProps({ canEdit: true })],
  ] as Array<[string, () => AutocallSettingsDialogProps]>)("%s: 「+ 필터」 고르는 창이 열린 채 Esc 를 누르면 고르는 창만 닫히고, 한 번 더 누르면 설정 창이 닫힌다", async (_name, propsOf) => {
    await show(propsOf());
    await React.act(async () => {
      button("필터")?.click();
    });
    expect(container.querySelectorAll(".top-full")).toHaveLength(1);

    await press2("Escape");
    expect(container.querySelector(".top-full")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    // 설정 창은 그대로 떠 있다
    expect(container.querySelector('[role="dialog"]')?.getAttribute("aria-modal")).toBe("true");

    await press2("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("고르는 창이 닫혀 있으면 Esc 는 예전처럼 설정 창을 닫는다", async () => {
    await show(entriesProps({ canEdit: false }));
    await press2("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("고르는 창 안의 고르기 칸에 초점이 있어도 같다", async () => {
    await show(entriesProps({ canEdit: true }));
    await React.act(async () => {
      button("필터")?.click();
    });
    const select = container.querySelector(".top-full select");
    expect(select?.tagName).toBe("SELECT");
    (select as HTMLElement).focus();
    await press2("Escape", select as HTMLElement);
    expect(container.querySelector(".top-full")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("고르는 창이 열린 채 창 크기가 바뀌면 칸 아래 여백을 다시 잰다", () => {
  const rect = (bottom: number) => ({ x: 0, y: 0, top: 0, left: 0, right: 0, width: 0, height: bottom, bottom, toJSON: () => ({}) }) as DOMRect;
  const padOf = (el: Element) => Number.parseFloat((el as HTMLElement).style.paddingBottom) || 0;
  const originalScroll = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");
  let popoverBottom = 500;
  const resizeCallbacks: Array<() => void> = [];
  const observed: Element[] = [];

  beforeEach(() => {
    popoverBottom = 500;
    resizeCallbacks.length = 0;
    observed.length = 0;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.classList.contains("top-full")) return rect(popoverBottom);
      if (this.getAttribute("role") === "group") return rect(300 + padOf(this));
      return rect(0);
    });
    (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (originalScroll) Object.defineProperty(Element.prototype, "scrollIntoView", originalScroll);
    else delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  const openPicker = async () => {
    await show(entriesProps({ canEdit: false }));
    const add = button("필터");
    const group = add?.closest('[role="group"]') as HTMLElement | null;
    await React.act(async () => {
      add?.click();
    });
    return group;
  };

  it("브라우저 창 크기가 바뀌면(resize) 열린 고르는 창이 칸 아래로 나간 만큼을 다시 잰다", async () => {
    const group = await openPicker();
    expect(group?.style.paddingBottom).toBe("208px");

    // 창 너비가 줄어 고르는 창이 아래로 더 길게 늘어났다 — 옛 여백 그대로면 한 줄쯤 모자란다
    popoverBottom = 560;
    await React.act(async () => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(group?.style.paddingBottom).toBe("268px");

    // 다시 넓어져 덜 나가면 여백이 줄어든다
    popoverBottom = 320;
    await React.act(async () => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(group?.style.paddingBottom).toBe("28px");
  });

  it("칸 자체의 크기가 바뀌면(ResizeObserver) 다시 잰다", async () => {
    class FakeResizeObserver {
      constructor(callback: () => void) {
        resizeCallbacks.push(callback);
      }
      observe(el: Element) {
        observed.push(el);
      }
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    const group = await openPicker();
    expect(observed).toContain(group);
    expect(group?.style.paddingBottom).toBe("208px");

    popoverBottom = 540;
    await React.act(async () => {
      for (const cb of resizeCallbacks) cb();
    });
    expect(group?.style.paddingBottom).toBe("248px");
  });

  it("창이 닫히면 크기 변화를 더 듣지 않는다", async () => {
    const removed = vi.spyOn(window, "removeEventListener");
    await openPicker();
    await React.act(async () => root.unmount());
    expect(removed.mock.calls.some(([type]) => type === "resize")).toBe(true);
    root = createRoot(container);
  });
});

describe("저장한 뒤 값을 다시 고치면 「저장했습니다」가 바로 사라진다", () => {
  const pickFirstSelectValue = async () => {
    const select = container.querySelector("select");
    if (!(select instanceof HTMLSelectElement)) throw new Error("고르기 칸이 없습니다");
    const next = Array.from(select.options).find((o) => o.value !== select.value);
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    await React.act(async () => {
      setter?.call(select, next?.value ?? "");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };

  it("관리자 설정: 저장 뒤 규칙 값을 고치면 단추가 「설정 저장」으로 돌아온다", async () => {
    await show({ ...entriesProps({ canEdit: true }), Select: PickSelect });
    await press("설정 저장");
    expect(labelOf("저장했습니다")).toBe("저장했습니다");

    await pickFirstSelectValue();
    expect(labelOf("저장했습니다")).toBeUndefined();
    expect(labelOf("설정 저장")).toBe("설정 저장");
  });

  it("관리자 설정: 저장 뒤 대상 조건을 고쳐도 「설정 저장」으로 돌아온다", async () => {
    await show({ ...entriesProps({ canEdit: true }), Select: PickSelect });
    await press("설정 저장");
    expect(labelOf("저장했습니다")).toBe("저장했습니다");

    await React.act(async () => {
      button("필터")?.click();
    });
    expect(labelOf("저장했습니다")).toBeUndefined();
    expect(labelOf("설정 저장")).toBe("설정 저장");
  });

  it("고치지 않으면 예전처럼 잠깐 뒤에 저절로 돌아온다", async () => {
    // show()·press() 가 실제 setTimeout(0) 을 기다리므로 가짜 시계 없이 SAVED_TEXT_MS(1200ms)를 실제로 기다린다
    await show(entriesProps({ canEdit: true }));
    await press("설정 저장");
    expect(labelOf("저장했습니다")).toBe("저장했습니다");
    await React.act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 1400));
    });
    expect(labelOf("설정 저장")).toBe("설정 저장");
  });
});

// ── 0.9.10 리뷰 지적(개선 42b7) — 값을 덜 채운 조건이 있는 채 저장하면 말없이 빠지지 않고 저장을 막고 알린다 ──

describe("덜 채운 조건이 있는 채 필터 저장 — 말없이 빠지지 않고 저장을 막고 알린다", () => {
  const alertText = () => container.querySelector('[role="alert"]')?.textContent ?? "";

  const typeValue = async (value: string) => {
    const input = container.querySelector<HTMLInputElement>('input[placeholder="값 입력"]');
    if (input === null) throw new Error("값 입력칸이 없습니다");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await React.act(async () => {
      setter?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  const pickOperator = async (op: string) => {
    const label = [...container.querySelectorAll("label")].find((l) => l.textContent?.trim() === "조건");
    const select = label?.nextElementSibling;
    if (!(select instanceof HTMLSelectElement)) throw new Error("조건 고르기 칸이 없습니다");
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    await React.act(async () => {
      setter?.call(select, op);
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };

  it.each(STAFF_WINDOWS)("%s: 덜 채운 조건이 있는 채 「내 필터 저장」을 누르면 저장하지 않고 창도 닫지 않으며 경고 글을 보인다", async (_name, propsOf) => {
    await show(propsOf());
    await press("필터");
    expect(removeButtons()).toHaveLength(2);

    await press("내 필터 저장");
    expect(onSaveMyFilter).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(alertText()).toContain("값을 채우지 않은 조건");
    // 덜 채운 조건이 말없이 사라지지 않고 그대로 남아 있다
    expect(removeButtons()).toHaveLength(2);
  });

  it.each(STAFF_WINDOWS)("%s: 공백만 적은 조건도 덜 채운 조건으로 막는다", async (_name, propsOf) => {
    await show(propsOf());
    await press("필터");
    await typeValue("   ");

    await press("내 필터 저장");
    expect(onSaveMyFilter).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(alertText()).toContain("값을 채우지 않은 조건");
  });

  it.each(STAFF_WINDOWS)("%s: 덜 채운 조건에 값을 채우면 경고가 사라지고 정상 저장·창 닫힘된다", async (_name, propsOf) => {
    await show(propsOf());
    await press("필터");
    await press("내 필터 저장");
    expect(alertText()).toContain("값을 채우지 않은 조건");

    await typeValue("병원");
    expect(alertText()).toBe("");
    await press("내 필터 저장");
    expect(onSaveMyFilter).toHaveBeenCalledTimes(1);
    expect(onSaveMyFilter.mock.calls[0][0]).toEqual([NAME_FILTER, { field: "02상호명", operator: "contains", value: "병원" }]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(STAFF_WINDOWS)("%s: 덜 채운 조건을 지우면 경고가 사라지고 남은 조건으로 저장·창 닫힘된다", async (_name, propsOf) => {
    await show(propsOf());
    await press("필터");
    await press("내 필터 저장");
    expect(alertText()).toContain("값을 채우지 않은 조건");

    const deletes = removeButtons();
    await React.act(async () => {
      (deletes[1] as HTMLButtonElement).click();
    });
    expect(alertText()).toBe("");
    await press("내 필터 저장");
    expect(onSaveMyFilter).toHaveBeenCalledTimes(1);
    expect(onSaveMyFilter.mock.calls[0][0]).toEqual([NAME_FILTER]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(STAFF_WINDOWS)("%s: 값이 필요 없는 조건(비어있음)은 값 없이도 저장된다", async (_name, propsOf) => {
    await show(propsOf());
    await press("필터");
    await pickOperator("is_empty");
    await press("내 필터 저장");
    expect(onSaveMyFilter).toHaveBeenCalledTimes(1);
    expect(onSaveMyFilter.mock.calls[0][0]).toEqual([NAME_FILTER, { field: "02상호명", operator: "is_empty" }]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(STAFF_WINDOWS)("%s: 덜 채운 조건 경고가 뜬 채 「비우기」를 누르면 칸과 경고가 함께 비워진다", async (_name, propsOf) => {
    await show(propsOf());
    await press("필터");
    await press("내 필터 저장");
    expect(alertText()).toContain("값을 채우지 않은 조건");

    await press("비우기");
    expect(removeButtons()).toHaveLength(0);
    expect(alertText()).toBe("");
    expect(onSaveMyFilter).not.toHaveBeenCalled();
  });

  it("관리자 직원별 필터: 덜 채운 조건이 있는 채 「필터 저장」을 누르면 저장을 막고 경고 글을 보인다", async () => {
    await show(entriesProps({ canEdit: true }));
    const row = staffRows().find((tr) => tr.textContent?.includes("테스트 직원"));
    await React.act(async () => {
      (row as HTMLElement).click();
    });
    // 관리자 창에는 대상 조건의 「필터」 단추도 있어 마지막(직원 필터) 단추를 누른다
    const addButtons = [...container.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "필터");
    await React.act(async () => {
      addButtons[addButtons.length - 1]?.click();
    });
    await press("필터 저장");
    expect(onSaveStaffFilter).not.toHaveBeenCalled();
    expect(alertText()).toContain("값을 채우지 않은 조건");
  });

  // 관리자 설정 창 두 가지 — 줄 모드·목록 모드 모두 기존 대상 조건 하나가 있는 채 연다
  const ADMIN_WINDOWS: Array<[string, () => AutocallSettingsDialogProps]> = [
    ["줄 모드", () => ({ ...entriesProps({ canEdit: true }), settings: { ...SETTINGS, targetFilters: [NAME_FILTER] } })],
    ["목록 모드", () => ({ ...listProps({ canEdit: true }), settings: { ...SETTINGS, targetFilters: [NAME_FILTER] } })],
  ];

  it.each(ADMIN_WINDOWS)("%s 관리자 대상 조건: 덜 채운 조건이 있는 채 「설정 저장」을 누르면 저장하지 않고 경고 글을 보이며 조건이 남아 있다", async (_name, propsOf) => {
    await show(propsOf());
    await press("필터");
    expect(removeButtons()).toHaveLength(2);

    await press("설정 저장");
    expect(onSave).not.toHaveBeenCalled();
    expect(alertText()).toContain("값을 채우지 않은 조건");
    expect(labelOf("저장했습니다")).toBeUndefined();
    expect(removeButtons()).toHaveLength(2);
  });

  it.each(ADMIN_WINDOWS)("%s 관리자 대상 조건: 공백만 적은 조건도 덜 채운 조건으로 막는다", async (_name, propsOf) => {
    await show(propsOf());
    await press("필터");
    await typeValue("   ");

    await press("설정 저장");
    expect(onSave).not.toHaveBeenCalled();
    expect(alertText()).toContain("값을 채우지 않은 조건");
  });

  it.each(ADMIN_WINDOWS)("%s 관리자 대상 조건: 덜 채운 조건에 값을 채우면 경고가 사라지고 정상 저장된다", async (_name, propsOf) => {
    await show(propsOf());
    await press("필터");
    await press("설정 저장");
    expect(alertText()).toContain("값을 채우지 않은 조건");

    await typeValue("병원");
    expect(alertText()).toBe("");
    await press("설정 저장");
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].targetFilters).toEqual([NAME_FILTER, { field: "02상호명", operator: "contains", value: "병원" }]);
    expect(labelOf("저장했습니다")).toBe("저장했습니다");
  });

  it.each(ADMIN_WINDOWS)("%s 관리자 대상 조건: 덜 채운 조건을 지우면 경고가 사라지고 남은 조건으로 저장된다", async (_name, propsOf) => {
    await show(propsOf());
    await press("필터");
    await press("설정 저장");
    expect(alertText()).toContain("값을 채우지 않은 조건");

    const deletes = removeButtons();
    await React.act(async () => {
      (deletes[1] as HTMLButtonElement).click();
    });
    expect(alertText()).toBe("");
    await press("설정 저장");
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].targetFilters).toEqual([NAME_FILTER]);
    expect(labelOf("저장했습니다")).toBe("저장했습니다");
  });

  it.each(ADMIN_WINDOWS)("%s 관리자 대상 조건: 값이 필요 없는 조건(비어있음)은 값 없이도 저장된다", async (_name, propsOf) => {
    await show(propsOf());
    await press("필터");
    await pickOperator("is_empty");
    await press("설정 저장");
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].targetFilters).toEqual([NAME_FILTER, { field: "02상호명", operator: "is_empty" }]);
    expect(labelOf("저장했습니다")).toBe("저장했습니다");
  });

  it("관리자 대상 조건: 경고가 뜬 뒤 다른 설정 칸을 고쳐도 덜 채운 조건이 남아 있으면 다시 저장이 막힌다", async () => {
    await show({ ...entriesProps({ canEdit: true }), Select: PickSelect });
    await press("필터");
    await press("설정 저장");
    expect(alertText()).toContain("값을 채우지 않은 조건");

    const select = container.querySelector("select");
    if (!(select instanceof HTMLSelectElement)) throw new Error("고르기 칸이 없습니다");
    const next = Array.from(select.options).find((o) => o.value !== select.value);
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    await React.act(async () => {
      setter?.call(select, next?.value ?? "");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(alertText()).toBe("");

    await press("설정 저장");
    expect(onSave).not.toHaveBeenCalled();
    expect(alertText()).toContain("값을 채우지 않은 조건");
  });
});

// ── 화면 검토 개선(4207) — 저장 중 키보드 · 열린 창에 새로 온 내 필터 ──
const pickerGroups = () => [...container.querySelectorAll<HTMLElement>('[role="dialog"] [role="group"][aria-disabled]')];
const OTHER_FILTER: FilterCondition = { field: "02상호명", operator: "contains", value: "둘째" };

describe("저장하는 동안에는 키보드로도 조건 고르기 칸을 건드리지 못한다", () => {
  it("관리자 대상 조건 칸 — 저장 중에는 inert, 끝나면 풀린다", async () => {
    await show({ ...entriesProps({ canEdit: true }), saving: true });
    expect(pickerGroups()).toHaveLength(1);
    expect(pickerGroups()[0].hasAttribute("inert")).toBe(true);

    await show({ ...entriesProps({ canEdit: true }), saving: false });
    expect(pickerGroups()[0].hasAttribute("inert")).toBe(false);
  });

  it.each(STAFF_WINDOWS)("%s: 직원 내 필터 칸 — 저장 중에는 inert, 끝나면 풀린다", async (_name, propsOf) => {
    await show({ ...propsOf(), savingFilter: true });
    expect(pickerGroups()[0].hasAttribute("inert")).toBe(true);

    await show({ ...propsOf(), savingFilter: false });
    expect(pickerGroups()[0].hasAttribute("inert")).toBe(false);
  });
});

describe("직원 창이 열린 채 내 필터가 새로 오면", () => {
  const mine = (filters: FilterCondition[] | null): AutocallSettingsDialogProps => ({
    ...entriesProps({ canEdit: false }),
    myFilter: { filters, updatedAt: "2026-12-04T01:00:00.000Z", updatedByName: "테스트 관리자" },
  });

  it("손대지 않았으면 새 조건 칩이 바로 보이고, 그 값을 기준으로 저장한다", async () => {
    await show(mine([NAME_FILTER]));
    expect(removeButtons()).toHaveLength(1);
    await show(mine([NAME_FILTER, OTHER_FILTER]));
    expect(removeButtons()).toHaveLength(2);
    await press("내 필터 저장");
    expect(onSaveMyFilter.mock.calls[0]).toEqual([[NAME_FILTER, OTHER_FILTER], [NAME_FILTER, OTHER_FILTER]]);
  });

  it("고치던 중이면 그 값을 덮지 않고, expected 는 열 때 본 값이다", async () => {
    await show(mine([NAME_FILTER]));
    await press("비우기");
    await show(mine([NAME_FILTER, OTHER_FILTER]));
    expect(removeButtons()).toHaveLength(0);
    await press("내 필터 저장");
    expect(onSaveMyFilter.mock.calls[0]).toEqual([[], [NAME_FILTER]]);
  });

  it("처음에 못 읽었던 값이 읽히면 칩이 채워진다", async () => {
    await show(mine(null));
    expect(removeButtons()).toHaveLength(0);
    await show(mine([NAME_FILTER]));
    expect(removeButtons()).toHaveLength(1);
  });

  it("읽던 값이 못 읽음으로 바뀌어도 보이던 칩은 지우지 않는다", async () => {
    await show(mine([NAME_FILTER]));
    await show(mine(null));
    expect(removeButtons()).toHaveLength(1);
  });

  it("같은 조건이 칸 순서만 다르게 와도 고치던 것으로 보지 않는다", async () => {
    await show(mine([NAME_FILTER]));
    await show(mine([{ value: "테스트", operator: "contains", field: "02상호명" }]));
    await show(mine([OTHER_FILTER]));
    await press("내 필터 저장");
    expect(onSaveMyFilter.mock.calls[0][0]).toEqual([OTHER_FILTER]);
  });
});
