// 설정 창 부품이 함께 쓰는 형 — 화면 그리기 코드 없이 형만 있다.
import type { ComponentType } from "react";
import type { AutocallSettings } from "../rules";

/**
 * 설정 창이 쓰는 고르기 칸의 속성. 공용 패키지는 고르기 칸을 직접 갖지 않는다 —
 * 앱마다 자기 고르기 칸(ERP·일루아는 CustomSelect)을 `Select` 속성으로 넘긴다.
 */
export interface AutocallSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; group?: string }[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  title?: string;
  /** 칸 이름표(label htmlFor)가 가리킬 자리 — 앱의 고르기 칸이 여는 단추에 붙인다 */
  id?: string;
}
export type AutocallSelect = ComponentType<AutocallSelectProps>;

/**
 * 설정 창이 걸 줄을 어떻게 가르는지.
 * - list: 서버가 아는 목록(ERP 1차 DB 탭)에 거는 앱 — 진행상태 제외 묶음이 있고 걸 수 있는 번호는 서버가 센다.
 * - entries: 표에 보이는 줄을 거는 앱(하이브·일루아) — 진행상태 묶음이 없고 표에서 맞는 줄은 앱이 센다.
 */
export type AutocallScope = "list" | "entries";

/**
 * 설정 저장에 보내는 값. 줄 모드(entries)는 진행상태 제외가 없어 excludeStatuses 를 아예 보내지 않는다.
 * 목록 모드는 늘 전체 AutocallSettings 를 보낸다.
 */
export type AutocallSettingsInput = Omit<AutocallSettings, "excludeStatuses"> & { excludeStatuses?: string[] };
