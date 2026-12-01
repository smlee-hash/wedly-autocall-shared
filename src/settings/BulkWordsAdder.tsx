"use client";

// NO.813 「낱말 여러 개 넣기」 — 조건 고르기 칸(오토콜 대상 조건·내 오토콜 필터·직원별 오토콜 필터) 아래에서
// 칸을 고르고 쉼표로 적은 낱말을 한꺼번에 「포함하지 않음」 줄로 넣는다. 넣은 줄은 다른 줄처럼 저장을 눌러야 적용된다.
import { useId, useState } from "react";
import type { FilterItem } from "@wedly/ui-shared";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { addExcludeWords, bulkResultText, defaultWordField, wordFields, type WordField } from "./bulk-words";
import type { AutocallSelect } from "./types";

export function BulkWordsAdder({
  fields,
  items,
  disabled,
  onChange,
  Select,
}: {
  fields: readonly WordField[];
  items: FilterItem[];
  disabled: boolean;
  onChange: (items: FilterItem[]) => void;
  /** 앱의 고르기 칸 — 공용 패키지는 고르기 칸을 갖지 않는다 */
  Select: AutocallSelect;
}) {
  const choices = wordFields(fields);
  const [open, setOpen] = useState(false);
  const [field, setField] = useState(() => defaultWordField(choices));
  const [text, setText] = useState("");
  // 안내는 그 안내를 낸 목록일 때만 보인다 — 저장(서버 값으로 다시 채움)이나 다른 줄 고치기로 목록이 바뀌면 지운다
  const [result, setResult] = useState<{ text: string; items: FilterItem[] } | null>(null);
  const panelId = useId();
  const fieldId = useId();
  const wordsId = useId();
  if (choices.length === 0) return null;
  // 창이 열린 채 칸 목록이 바뀌어(숨긴 칸) 고른 칸이 빠졌으면 처음 칸으로 — 없는 칸 이름으로 줄을 만들지 않게
  const current = choices.some((f) => f.key === field) ? field : defaultWordField(choices);

  const add = () => {
    const r = addExcludeWords(items, current, text);
    if (r.added > 0) {
      onChange(r.items);
      // 넣은 낱말만 지운다 — 상한에 걸려 못 넣은 낱말은 남겨 무엇이 빠졌는지 보이게
      setText(r.left.join(", "));
    }
    setResult({ text: bulkResultText(r), items: r.added > 0 ? r.items : items });
  };

  return (
    <div className="mt-1.5 flex flex-col gap-1.5">
      <div>
        <Button
          type="button"
          variant="link"
          className="text-xs"
          aria-expanded={open}
          aria-controls={panelId}
          disabled={disabled}
          onClick={() => {
            setOpen((v) => !v);
            setResult(null);
          }}
        >
          낱말 여러 개 넣기
        </Button>
      </div>
      {open && (
        <div id={panelId} className="flex flex-wrap items-end gap-2 rounded-wedly-input border border-wedly-bd bg-wedly-bg-gray p-2.5">
          <div className="flex flex-col gap-1">
            <label htmlFor={fieldId} className="text-xs font-semibold text-wedly-t2">칸</label>
            <Select
              id={fieldId}
              value={current}
              onChange={setField}
              options={choices.map((f) => ({ value: f.key, label: f.label }))}
              disabled={disabled}
              className="w-36"
            />
          </div>
          <span className="pb-2 text-xs text-wedly-t2">포함하지 않음</span>
          <div className="flex min-w-[220px] flex-1 flex-col gap-1">
            <label htmlFor={wordsId} className="text-xs font-semibold text-wedly-t2">낱말 (쉼표로 나눠 적기)</label>
            <Input
              id={wordsId}
              value={text}
              placeholder="예: 어린이집, 유치원, 교회"
              disabled={disabled}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // 한글을 적는 중(조합 중)의 Enter 는 글자 확정이라 넣지 않는다
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (text.trim() !== "") add();
              }}
            />
          </div>
          <Button type="button" variant="secondary" size="sm" disabled={disabled || text.trim() === ""} onClick={add}>
            넣기
          </Button>
        </div>
      )}
      {result !== null && result.items === items && <p role="status" className="text-wedly-hint text-wedly-muted">{result.text}</p>}
    </div>
  );
}
