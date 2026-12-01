// @vitest-environment jsdom
// NO.813 「낱말 여러 개 넣기」 — 펼치고 쉼표로 적어 「넣기」를 누르면 낱말마다 「상호명 · 포함하지 않음」 줄이 붙는지,
// 한글 조합 중 Enter 로는 넣지 않는지, 저장 중에는 막히는지 실제로 띄워 본다.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FilterItem } from "@wedly/ui-shared";
import { BulkWordsAdder } from "./BulkWordsAdder";
import type { AutocallSelectProps } from "./types";

const FIELDS = [
  { key: "progressStatus", label: "진행상태", type: "select" },
  { key: "02상호명", label: "상호명", type: "title" },
  { key: "businessAddress", label: "사업장 주소", type: "text" },
];
// 앱이 넘기는 고르기 칸의 시험용 대역 — 고른 값의 이름을 단추 글자로 보이고, 누르면 다음 값으로 넘어간다
function FakeSelect({ id, value, options, onChange, disabled }: AutocallSelectProps) {
  const index = options.findIndex((o) => o.value === value);
  const next = options[(index + 1) % options.length];
  return (
    <button type="button" id={id} aria-haspopup="listbox" disabled={disabled} onClick={() => onChange(next.value)}>
      {options[index]?.label ?? ""}
    </button>
  );
}

const suwon: FilterItem = { id: "a1", field: "businessAddress", operator: "contains", value: "수원시" };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  React.act(() => root.unmount());
  container.remove();
});

// 설정 창처럼 받은 목록을 그대로 다시 넘겨주는 부모 — 저장 뒤 서버 값으로 다시 채우는 것은 replaceItems 로 흉내 낸다
let replaceItems: (items: FilterItem[]) => void = () => {};
function Host({ initial, fields, disabled, onChange }: { initial: FilterItem[]; fields: typeof FIELDS; disabled: boolean; onChange: (items: FilterItem[]) => void }) {
  const [items, setItems] = React.useState(initial);
  React.useEffect(() => {
    replaceItems = setItems;
  }, []);
  return (
    <BulkWordsAdder
      fields={fields}
      items={items}
      disabled={disabled}
      Select={FakeSelect}
      onChange={(next) => {
        setItems(next);
        onChange(next);
      }}
    />
  );
}

function render(props: { items?: FilterItem[]; disabled?: boolean; onChange?: (items: FilterItem[]) => void; fields?: typeof FIELDS }) {
  React.act(() => {
    root.render(<Host initial={props.items ?? [suwon]} fields={props.fields ?? FIELDS} disabled={props.disabled ?? false} onChange={props.onChange ?? (() => {})} />);
  });
}

const toggle = () => [...container.querySelectorAll("button")].find((b) => b.textContent === "낱말 여러 개 넣기") as HTMLButtonElement;
const addButton = () => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === "넣기") as HTMLButtonElement | undefined;
const wordsInput = () => container.querySelector<HTMLInputElement>('input[placeholder="예: 어린이집, 유치원, 교회"]');

async function click(el: Element) {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

async function typeValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await React.act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function pressEnter(input: HTMLInputElement, isComposing: boolean) {
  await React.act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing }));
  });
}

describe("낱말 여러 개 넣기", () => {
  it("처음엔 단추만 — 누르면 칸(상호명)·포함하지 않음·낱말 입력이 펼쳐진다", async () => {
    render({});
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(wordsInput()).toBeNull();
    await click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain("상호명");
    expect(container.textContent).toContain("포함하지 않음");
    expect(addButton()?.disabled).toBe(true);
  });

  it("쉼표로 적고 「넣기」 — 기존 조건 뒤에 낱말마다 상호명 · 포함하지 않음 줄, 입력은 비우고 저장 안내", async () => {
    const onChange = vi.fn();
    render({ onChange });
    await click(toggle());
    const input = wordsInput() as HTMLInputElement;
    await typeValue(input, "어린이집, 유치원, 교회");
    await click(addButton() as HTMLButtonElement);
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as FilterItem[];
    expect(next[0]).toBe(suwon);
    expect(next.slice(1).map(({ field, operator, value }) => ({ field, operator, value }))).toEqual(
      ["어린이집", "유치원", "교회"].map((value) => ({ field: "02상호명", operator: "not_contains", value })),
    );
    expect(wordsInput()?.value).toBe("");
    expect(container.querySelector('[role="status"]')?.textContent).toBe("낱말 3개를 넣었습니다. 저장을 눌러야 적용됩니다.");
  });

  it("한글 조합 중 Enter 는 넣지 않고, 조합이 끝난 Enter 는 넣는다", async () => {
    const onChange = vi.fn();
    render({ onChange });
    await click(toggle());
    const input = wordsInput() as HTMLInputElement;
    await typeValue(input, "요양, 복지");
    await pressEnter(input, true);
    expect(onChange).not.toHaveBeenCalled();
    await pressEnter(input, false);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("이미 있는 낱말만 적으면 줄을 바꾸지 않고 건너뛴 수만 알린다", async () => {
    const onChange = vi.fn();
    render({ onChange, items: [suwon, { id: "b1", field: "02상호명", operator: "not_contains", value: "교회" }] });
    await click(toggle());
    await typeValue(wordsInput() as HTMLInputElement, "교회");
    await click(addButton() as HTMLButtonElement);
    expect(onChange).not.toHaveBeenCalled();
    expect(container.querySelector('[role="status"]')?.textContent).toBe("넣은 낱말이 없습니다. 이미 있는 1개는 건너뛰었습니다.");
  });

  it("저장해서 목록이 서버 값으로 다시 채워지면 「저장을 눌러야 적용됩니다」 안내를 지운다", async () => {
    render({});
    await click(toggle());
    await typeValue(wordsInput() as HTMLInputElement, "어린이집, 교회");
    await click(addButton() as HTMLButtonElement);
    expect(container.querySelector('[role="status"]')?.textContent).toBe("낱말 2개를 넣었습니다. 저장을 눌러야 적용됩니다.");
    await React.act(async () => {
      replaceItems([suwon, { id: "s1", field: "02상호명", operator: "not_contains", value: "어린이집" }, { id: "s2", field: "02상호명", operator: "not_contains", value: "교회" }]);
    });
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it("창이 열린 채 고른 칸(상호명)이 칸 목록에서 빠지면 처음 칸으로 돌아가 그 칸으로 넣는다", async () => {
    const onChange = vi.fn();
    render({ onChange });
    await click(toggle());
    const trigger = () => container.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]');
    expect(trigger()?.textContent).toBe("상호명");
    render({ onChange, fields: FIELDS.filter((f) => f.key !== "02상호명") });
    expect(trigger()?.textContent).toBe("사업장 주소");
    await typeValue(wordsInput() as HTMLInputElement, "교회");
    await click(addButton() as HTMLButtonElement);
    const next = onChange.mock.calls[0][0] as FilterItem[];
    expect(next.slice(1).map(({ field, operator, value }) => ({ field, operator, value }))).toEqual([
      { field: "businessAddress", operator: "not_contains", value: "교회" },
    ]);
  });

  it("20줄 상한에 걸려 못 넣은 낱말은 입력칸에 남긴다", async () => {
    const many = Array.from({ length: 15 }, (_, i): FilterItem => ({ id: `m${i}`, field: "businessAddress", operator: "not_contains", value: `x${i}` }));
    render({ items: many });
    await click(toggle());
    await typeValue(wordsInput() as HTMLInputElement, "어린이집, 유치원, 교회, 주간보호, 요양, 복지, 부동산, 공인중개");
    await click(addButton() as HTMLButtonElement);
    expect(wordsInput()?.value).toBe("복지, 부동산, 공인중개");
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "낱말 5개를 넣었습니다. 조건은 20줄까지라 3개는 넣지 못했습니다. 저장을 눌러야 적용됩니다.",
    );
  });

  it("저장 중에는 펼치기 단추가 막힌다", () => {
    render({ disabled: true });
    expect(toggle().disabled).toBe(true);
  });

  it("글자 칸이 없으면 아무것도 그리지 않는다", () => {
    render({ fields: [FIELDS[0]] });
    expect(container.innerHTML).toBe("");
  });
});
