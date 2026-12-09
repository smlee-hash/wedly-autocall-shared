"use client";

// 고르기 칸을 안 넘긴 앱을 위한 기본 `<select>` — 앱이 자기 고르기 칸(CustomSelect)을 `slots.Select` 로 넘기면 쓰이지 않는다.
// 모양은 이 화면의 입력 칸(날짜 칸)과 같은 높이·테두리·글자 크기다.
import type { AutocallSelectProps } from "../settings/types";

export default function DefaultSelect({ value, onChange, options, placeholder, className, disabled, title, id }: AutocallSelectProps) {
  // 값이 목록에 없을 때(아직 고르지 않음)는 안내 글(placeholder)을 보여 주는 빈 값 줄을 하나 둔다.
  const hasValue = options.some((o) => o.value === value);
  return (
    <select
      id={id}
      title={title}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={
        className ??
        "h-9 w-full rounded-lg border border-wedly-bd bg-white px-2.5 text-wedly-sub text-wedly-t1 disabled:opacity-50"
      }
    >
      {!hasValue && <option value={value}>{placeholder ?? ""}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
