"use client";

// 원본 위치: ERP src/app/(erp)/primary-db/autocall/SettingsCard.tsx — 화면·문구·동작은 그대로. 바뀐 것: 가져오기 자리, 고르기 칸(CustomSelect)을 앱이 `Select` 속성으로 넘김, 범위(scope) "entries"(하이브·일루아).
// scope "list"(기본)는 ERP 와 같다. "entries" 는 표에 보이는 줄을 거는 앱용 — 진행상태 제외 묶음이 없고, 직원별 표의 「표에서 맞는 줄」은 앱이 센다(countRow).
// NO.775 오토콜 설정 창 몸통 — 제목·틀은 공용 Modal(AutocallSettingsDialog)이 그리고 여기는 편집 칸만 그린다.
// 편집본은 처음 읽은 값으로 시작해 저장이 성공했을 때만 서버 값으로 채운다.
// 다시 읽기가 오가도 고치던 값을 덮지 않으려고 props 의 settings 는 시작값으로만 쓴다.
// 저장할 때는 창을 열 때 본 값(base)을 expected 로 같이 보낸다 — 그사이 다른 곳에서 먼저 바뀌었으면 서버가 409 를 주고, 그 글을 그대로 보인다(성공하면 base 를 저장된 값으로 바꾼다).
// NO.797 「오토콜 대상 조건」은 1차 DB 화면 필터와 같은 공용 FilterBar·같은 칸 목록으로 고르고, 덜 채운 조건이 있으면 「설정 저장」을 막고 경고한다(0.9.11).
// NO.803 직원은 「내 오토콜 필터」(MyFilterCard)만, 관리자는 전체 설정(SettingsCard) 아래 「직원별 오토콜 필터」(StaffFiltersCard)까지 고친다 — 셋 다 같은 FilterBar 칸을 쓴다.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { FilterBar, genItemId, isConditionComplete, itemsToConditions, type FilterCondition, type FilterItem } from "@wedly/ui-shared";
import { HOUR_PRESETS, REDIAL_CHOICES, RETRY_GAP_CHOICES, RETRY_MAX_CHOICES, RING_TIMEOUT_CHOICES, type AutocallSettings, type StaffFilter, type StaffFilterRow } from "../rules";
import { editedText, filterSummary, gapOptionLabel, hoursKey, hoursLabel, redialOptionLabel, retryOptionLabel, ringOptionLabel, toggleStatus } from "../screen/autocall-view";
import { ERROR_FALLBACK, type Reply, type SavedStaffFilter, type StaffFilterList } from "../screen/use-autocall";
import { useDialogFocus } from "../screen/use-dialog-focus";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { TableFrame, TD_CELL, TH_CELL } from "../ui/Table";
import type { AutocallScope, AutocallSelect, AutocallSettingsInput } from "./types";

const RING_OPTIONS = RING_TIMEOUT_CHOICES.map((n) => ({ value: String(n), label: ringOptionLabel(n) }));
const RETRY_OPTIONS = RETRY_MAX_CHOICES.map((n) => ({ value: String(n), label: retryOptionLabel(n) }));
const GAP_OPTIONS = RETRY_GAP_CHOICES.map((n) => ({ value: String(n), label: gapOptionLabel(n) }));
const HOURS_OPTIONS = HOUR_PRESETS.map((p) => ({ value: hoursKey(p), label: hoursLabel(p) }));
const REDIAL_OPTIONS = REDIAL_CHOICES.map((n) => ({ value: String(n), label: redialOptionLabel(n) }));
const AUTO_REDIAL_OPTIONS = [{ value: "on", label: "켜기" }, { value: "off", label: "끄기" }];

const SAVED_TEXT_MS = 1200;

/** NO.803 표 위 필터·검색창은 오토콜 대상에 쓰지 않는다는 안내 한 줄 */
export const SEARCH_HINT = "검색창·표 위 필터는 목록 보기에만 쓰이고 오토콜 대상에는 쓰이지 않습니다";

/** 줄 모드(entries) 안내 한 줄 — 표에 보이는 줄 가운데 이 조건에도 맞는 번호만 건다 */
export const ENTRIES_HINT = "지금 표에 보이는 줄 가운데 이 조건에도 맞는 번호만 겁니다";

/** 0.9.10 값을 덜 채운 조건이 있는 채 대상 조건·필터를 저장하려 할 때 막고 보이는 경고 글 */
export const INCOMPLETE_FILTER_ERROR = "값을 채우지 않은 조건이 있습니다. 값을 입력하거나 조건을 지운 뒤 저장해 주세요.";

const hintOf = (scope: AutocallScope): string => (scope === "entries" ? ENTRIES_HINT : SEARCH_HINT);

// 「저장했습니다」는 잠깐만 보이고 단추 글로 돌아온다
function useSavedFlash(): [boolean, (saved: boolean) => void] {
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), SAVED_TEXT_MS);
    return () => window.clearTimeout(timer);
  }, [saved]);
  return [saved, setSaved];
}

// 칸을 하나씩 옮긴다 — 옛 서버(0.6.x)가 더 실어 보낸 칸이 창 값에 묻어 저장으로 되돌아가지 않게
function copySettings(s: AutocallSettings): AutocallSettings {
  return {
    ringTimeoutSec: s.ringTimeoutSec,
    retryMax: s.retryMax,
    retryGapDays: s.retryGapDays,
    hours: { ...s.hours },
    excludeStatuses: [...s.excludeStatuses],
    targetFilters: s.targetFilters.map((c) => ({ ...c })),
    ...(s.redialPerDay === undefined ? {} : { redialPerDay: s.redialPerDay }),
    ...(s.autoRedial === undefined ? {} : { autoRedial: s.autoRedial }),
  };
}

// 저장에 보낼 값 — 줄 모드는 진행상태 제외가 없어 excludeStatuses 칸 자체를 보내지 않는다
function saveInputOf(draft: AutocallSettings, targetFilters: FilterCondition[], scope: AutocallScope): AutocallSettingsInput {
  if (scope === "list") return { ...draft, targetFilters };
  return { ringTimeoutSec: draft.ringTimeoutSec, retryMax: draft.retryMax, retryGapDays: draft.retryGapDays, hours: draft.hours, targetFilters };
}

function toFilterItems(conditions: readonly FilterCondition[]): FilterItem[] {
  return conditions.map((c) => ({ id: genItemId(), ...c }));
}

// 조건 목록이 같은지 비교하는 열쇠 — 칸 순서가 달라도 같은 조건이면 같은 글자다
function conditionKey(conditions: readonly FilterCondition[]): string {
  return JSON.stringify(conditions.map((c) => [c.field, c.operator, c.value ?? null]));
}

// 덜 채운 조건이 하나라도 있으면 null, 모두 채웠으면 저장할 조건 목록 — 대상 조건과 직원 필터가 같은 기준으로 막는다
function completeConditionsOrNull(items: FilterItem[]): FilterCondition[] | null {
  const conditions = itemsToConditions(items);
  const complete = conditions.filter(isConditionComplete);
  return complete.length < conditions.length ? null : complete;
}

export interface TargetFilterField {
  key: string;
  label: string;
  type: string;
}

// 선택칸의 글자 값을 고를 수 있는 숫자로 되돌린다 — 목록에 없으면 null
const pickNumber = (choices: readonly number[], raw: string): number | null => choices.find((c) => String(c) === raw) ?? null;

function SelectField({
  label,
  hint,
  value,
  options,
  disabled,
  onChange,
  Select,
}: {
  label: string;
  hint?: string;
  value: string;
  options: { value: string; label: string }[];
  disabled: boolean;
  onChange: (value: string) => void;
  Select: AutocallSelect;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-wedly-t2">{label}</label>
      <Select id={id} value={value} onChange={onChange} options={options} disabled={disabled} className="w-full" />
      {hint !== undefined && <span className="text-wedly-hint text-wedly-muted">{hint}</span>}
    </div>
  );
}

interface FilterFieldsProps {
  /** 1차 DB 화면 필터와 같은 칸 목록 */
  filterFields: TargetFilterField[];
  getFilterOptions: (fieldKey: string) => string[];
  getOptionColorClass?: (opt: string) => string;
  /** 앱의 고르기 칸 — 공용 패키지는 고르기 칸을 갖지 않는다 */
  Select: AutocallSelect;
}

/** 펼침이 열린 동안 칸 아래에 둘 여백(px) — 펼침 아래 끝이 칸 내용 아래 끝보다 나간 만큼 + 8. 안 나가면 0. */
export function popoverRoom(group: HTMLElement, popover: HTMLElement): number {
  const padding = Number.parseFloat(group.style.paddingBottom) || 0;
  const contentBottom = group.getBoundingClientRect().bottom - padding;
  const over = popover.getBoundingClientRect().bottom - contentBottom;
  return over > 0 ? Math.ceil(over) + 8 : 0;
}

// 조건 고르기 칸 — 대상 조건·내 필터·직원 필터가 같이 쓴다.
// 설정 창 아래쪽 칸이라 고르는 창(FilterBar 의 `top-full` 펼침)이 창 몸통 스크롤 밖으로 가려진다.
// 펼침은 떠 있는 상자라 창 몸통 높이를 키우지 못한다 — 직원 창처럼 짧은 창에서는 몸통 안에서 내려야 다 보였다(NO.813).
// 그래서 펼침이 열려 있는 동안 펼침이 칸 아래로 나간 만큼 칸 아래 여백을 늘려 창이 같이 커지게 하고(화면 85%까지),
// 닫히면 여백을 없앤다. 펼침이 생기거나 안의 선택지 목록이 바뀔 때마다 다시 잰다.
// 잰 뒤 펼침이 보이는 곳까지 내린다 — 이미 보이면 움직이지 않는다(block: "nearest").
// 저장 중에는 다른 칸처럼 막는다 — 저장이 끝나면 서버 값으로 다시 채워 그사이 고친 조건이 사라지기 때문이다.
function ConditionPicker({
  labelId,
  items,
  disabled,
  onChange,
  filterFields,
  getFilterOptions,
  getOptionColorClass,
}: FilterFieldsProps & { labelId: string; items: FilterItem[]; disabled: boolean; onChange: (items: FilterItem[]) => void }) {
  const [visible, setVisible] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const group = ref.current;
    if (!group) return;
    const fit = () => {
      const popover = group.querySelector<HTMLElement>(".top-full");
      const room = popover ? popoverRoom(group, popover) : 0;
      const next = room > 0 ? `${room}px` : "";
      if (group.style.paddingBottom !== next) group.style.paddingBottom = next;
      popover?.scrollIntoView?.({ block: "nearest" });
    };
    const watch = new MutationObserver(fit);
    watch.observe(group, { childList: true, subtree: true });
    // 0.8.4 창 너비가 바뀌면(브라우저 창 크기·옆 패널) 펼침이 줄바꿈돼 아래로 더 길어지거나 짧아지는데 자식 요소는 그대로라 위 감시가 못 본다 — 크기 변화도 듣고 다시 잰다
    window.addEventListener("resize", fit);
    const sizeWatch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    sizeWatch?.observe(group);
    // 0.8.4 고르는 창이 열린 채 Esc 를 누르면 그 창만 닫는다 — 설정 창(Modal)이 같이 닫혀 고치던 값이 사라지지 않게.
    // 설정 창은 이미 처리한 키(defaultPrevented)면 닫지 않으므로 여기서 막는다. 열린 고르는 창이 없으면 건드리지 않아 Esc 가 설정 창을 닫는다.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const popover = group.querySelector<HTMLElement>(".top-full");
      if (popover === null) return;
      event.preventDefault();
      event.stopPropagation();
      Array.from(popover.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "닫기")?.click();
    };
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", fit);
      sizeWatch?.disconnect();
      document.removeEventListener("keydown", closeOnEscape, true);
      group.style.paddingBottom = "";
    };
  }, []);
  // 저장 중에는 키보드로도 못 건드리게 inert 를 건다 — 마우스만 막으면 Tab·Enter 로 바꾼 값이 저장 결과에 덮였다.
  // 속성 이름으로 걸어 React 18·19 가 같게 동작한다.
  useEffect(() => {
    ref.current?.toggleAttribute("inert", disabled);
  }, [disabled]);
  return (
    <div
      ref={ref}
      role="group"
      aria-labelledby={labelId}
      aria-disabled={disabled}
      className={cn(disabled && "pointer-events-none opacity-50")}
    >
      <FilterBar
        fields={filterFields}
        items={items}
        onChange={onChange}
        visible={visible}
        onToggleVisible={() => setVisible((v) => !v)}
        onReset={() => onChange([])}
        getOptions={getFilterOptions}
        getOptionColorClass={getOptionColorClass}
      />
    </div>
  );
}

interface SettingsCardProps {
  /** 처음 읽은 서버 값 — 편집본의 시작값으로만 쓴다 */
  settings: AutocallSettings;
  statusOptions: string[];
  /** 1차 DB 화면 필터와 같은 칸 목록 */
  filterFields: TargetFilterField[];
  getFilterOptions: (fieldKey: string) => string[];
  getOptionColorClass?: (opt: string) => string;
  /** 앱의 고르기 칸 — 공용 패키지는 고르기 칸을 갖지 않는다 */
  Select: AutocallSelect;
  /** list(기본) = ERP 와 같다. entries = 「걸지 않는 1차 DB 진행상태」 묶음을 그리지 않고 저장할 때 excludeStatuses 를 보내지 않는다 */
  scope?: AutocallScope;
  saving: boolean;
  /** expected = 창을 열 때 본 저장값(같은 꼴) — 서버가 지금 저장값과 달라졌으면 409 를 돌려준다 */
  onSave: (settings: AutocallSettingsInput, expected?: AutocallSettingsInput) => Promise<Reply<AutocallSettings>>;
  /** 0.8.2 참이면 창이 열릴 때 「설정 저장」에 초점을 옮기고 닫을 때 열기 전 자리로 돌려준다. 기본 거짓 */
  focusOnOpen?: boolean;
}

export function SettingsCard({ settings, statusOptions, filterFields, getFilterOptions, getOptionColorClass, Select, scope = "list", saving, onSave, focusOnOpen = false }: SettingsCardProps) {
  const saveButton = useRef<HTMLButtonElement>(null);
  useDialogFocus(saveButton, focusOnOpen);
  const chipsLabelId = useId();
  const targetLabelId = useId();
  const [draft, setDraft] = useState<AutocallSettings>(() => copySettings(settings));
  // 창을 열 때 본 저장값 — 저장할 때 expected 로 보내고, 저장이 성공하면 저장된 값으로 바꾼다
  const [base, setBase] = useState<AutocallSettings>(() => copySettings(settings));
  // 대상 조건은 고르는 중인(덜 채운) 조건도 칩으로 남아야 해서 편집본과 따로 둔다 — 덜 채운 조건이 남은 채 저장하면 FilterEditor 와 같이 막고 경고한다
  const [targetItems, setTargetItems] = useState<FilterItem[]>(() => toFilterItems(settings.targetFilters));
  const [error, setError] = useState("");
  const [saved, setSaved] = useSavedFlash();

  // 0.8.4 저장한 뒤 값을 다시 고치면 「저장했습니다」를 바로 걷는다 — 1.2초 안에 고친 값이 저장된 것처럼 보이지 않게
  const edit = (change: (prev: AutocallSettings) => AutocallSettings) => {
    setDraft(change);
    setError("");
    setSaved(false);
  };

  const editTarget = (items: FilterItem[]) => {
    setTargetItems(items);
    setError("");
    setSaved(false);
  };

  const save = async () => {
    const targetFilters = completeConditionsOrNull(targetItems);
    if (targetFilters === null) {
      setSaved(false);
      setError(INCOMPLETE_FILTER_ERROR);
      return;
    }
    setError("");
    setSaved(false);
    const reply = await onSave(saveInputOf(draft, targetFilters, scope), saveInputOf(base, base.targetFilters, scope));
    if (reply.ok) {
      setBase(copySettings(reply.data));
      setDraft(copySettings(reply.data));
      setTargetItems(toFilterItems(reply.data.targetFilters));
      setSaved(true);
    } else {
      setError(reply.message);
    }
  };

  return (
    <div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
        <SelectField
          label="안 받으면 끊는 시간"
          value={String(draft.ringTimeoutSec)}
          options={RING_OPTIONS}
          disabled={saving}
          Select={Select}
          onChange={(raw) => {
            const n = pickNumber(RING_TIMEOUT_CHOICES, raw);
            if (n !== null) edit((prev) => ({ ...prev, ringTimeoutSec: n }));
          }}
        />
        <SelectField
          label="부재 번호 먼저 다시 걸기"
          value={String(draft.retryMax)}
          options={RETRY_OPTIONS}
          disabled={saving}
          Select={Select}
          onChange={(raw) => {
            const n = pickNumber(RETRY_MAX_CHOICES, raw);
            if (n !== null) edit((prev) => ({ ...prev, retryMax: n }));
          }}
        />
        <SelectField
          label="다시 걸기 간격"
          value={String(draft.retryGapDays)}
          options={GAP_OPTIONS}
          disabled={saving}
          Select={Select}
          onChange={(raw) => {
            const n = pickNumber(RETRY_GAP_CHOICES, raw);
            if (n !== null) edit((prev) => ({ ...prev, retryGapDays: n }));
          }}
        />
        <SelectField
          label="거는 시간"
          hint="주말·공휴일은 걸지 않습니다"
          value={hoursKey(draft.hours)}
          options={HOURS_OPTIONS}
          disabled={saving}
          Select={Select}
          onChange={(raw) => {
            const preset = HOUR_PRESETS.find((p) => hoursKey(p) === raw);
            if (preset) edit((prev) => ({ ...prev, hours: { ...preset } }));
          }}
        />
        {/* NO.1115 값을 아는 ERP 설정에만 있다 */}
        {draft.autoRedial !== undefined && (
          <SelectField
            label="다 걸면 자동으로 다시 걸기"
            hint="버튼을 누르지 않아도 새 바퀴를 시작합니다"
            value={draft.autoRedial ? "on" : "off"}
            options={AUTO_REDIAL_OPTIONS}
            disabled={saving}
            Select={Select}
            onChange={(raw) => edit((prev) => ({ ...prev, autoRedial: raw === "on" }))}
          />
        )}
        {/* NO.1090 값을 아는 ERP 설정에만 있다 */}
        {draft.redialPerDay !== undefined && (
          <SelectField
            label="오늘 건 번호 다시 걸기"
            hint={draft.autoRedial === true ? "오늘 건 번호만 남으면 이 횟수만큼 저절로 다시 겁니다" : "직원이 직접 눌러야 다시 겁니다"}
            value={String(draft.redialPerDay)}
            options={REDIAL_OPTIONS}
            disabled={saving}
            Select={Select}
            onChange={(raw) => {
              const n = pickNumber(REDIAL_CHOICES, raw);
              if (n !== null) edit((prev) => ({ ...prev, redialPerDay: n }));
            }}
          />
        )}
      </div>

      {scope === "list" && (
        <div className="mt-3.5 flex flex-col gap-1.5">
          <span id={chipsLabelId} className="text-xs font-semibold text-wedly-t2">걸지 않는 1차 DB 진행상태</span>
          <div role="group" aria-labelledby={chipsLabelId} className="flex flex-wrap gap-1.5">
            {statusOptions.map((status) => {
              const on = draft.excludeStatuses.includes(status);
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={on}
                  disabled={saving}
                  onClick={() => edit((prev) => ({ ...prev, excludeStatuses: toggleStatus(prev.excludeStatuses, status) }))}
                  className={cn(
                    "inline-flex h-7 items-center rounded-full border px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent disabled:opacity-50",
                    on
                      ? "border-wedly-bd-blue bg-wedly-bg-blue font-semibold text-wedly-accent-ink"
                      : "border-wedly-bd bg-white text-wedly-t2",
                  )}
                >
                  {status}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-3.5 flex flex-col gap-1.5">
        <span id={targetLabelId} className="text-xs font-semibold text-wedly-t2">오토콜 대상 조건</span>
        <span className="text-wedly-hint text-wedly-muted">모든 직원의 오토콜에 함께 걸립니다</span>
        <ConditionPicker
          labelId={targetLabelId}
          items={targetItems}
          disabled={saving}
          onChange={editTarget}
          filterFields={filterFields}
          getFilterOptions={getFilterOptions}
          getOptionColorClass={getOptionColorClass}
          Select={Select}
        />
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-end gap-3">
        {error !== "" && <p role="alert" className="text-wedly-sub text-wedly-red-ink">{error}</p>}
        <Button ref={saveButton} type="button" variant="primary" size="md" loading={saving} onClick={() => void save()}>{saved ? "저장했습니다" : "설정 저장"}</Button>
      </div>
    </div>
  );
}

// ── NO.803 직원별 오토콜 필터 ──

// 필터 고치기 칸 + 「비우기」·저장 — 내 오토콜 필터와 관리자가 고르는 직원 필터가 같이 쓴다.
// 편집본은 처음 값으로 시작해 저장이 성공했을 때만 서버 값으로 채운다.
// 값을 덜 채운 조건이 있는 채 저장을 누르면 그 조건이 말없이 빠지지 않도록 저장을 막고 경고 글을 보인다(0.9.10).
// 처음 값(initial)은 base 로도 들고 있다가 저장할 때 expected 로 보낸다 — 그사이 다른 곳에서 바뀌었으면 서버가 409 를 준다. 저장값을 못 읽은 채 열었으면 null 그대로 보낸다.
function FilterEditor({
  labelId,
  initial,
  saving,
  saveLabel,
  onSave,
  onSaved,
  compact = false,
  clearDraftOnly = false,
  saveButtonRef,
  ...fields
}: FilterFieldsProps & {
  labelId: string;
  /** 처음 읽은 저장값 — 저장값을 읽지 못했으면 null */
  initial: readonly FilterCondition[] | null;
  saving: boolean;
  saveLabel: string;
  onSave: (filters: FilterCondition[], expected: FilterCondition[] | null) => Promise<Reply<SavedStaffFilter>>;
  /** 0.8.2 저장이 성공했을 때 「저장했습니다」 대신 부르는 함수(직원 창이 닫힌다). 저장이 끝났을 때 이 칸이 이미 사라졌으면 부르지 않는다 */
  onSaved?: () => void;
  /** 0.8.2 작은 단추·좁은 간격 — 직원 창(내 필터)만 쓴다 */
  compact?: boolean;
  /** 0.8.2 「비우기」가 고른 칸만 비우고 저장은 하지 않는다 — 비운 값은 저장 단추를 눌러야 저장된다 */
  clearDraftOnly?: boolean;
  /** 저장 단추 — 창이 열릴 때 초점을 받을 단추를 부모가 가리킨다 */
  saveButtonRef?: RefObject<HTMLButtonElement | null>;
}) {
  const [items, setItems] = useState<FilterItem[]>(() => toFilterItems(initial ?? []));
  const [base, setBase] = useState<FilterCondition[] | null>(() => (initial === null ? null : [...initial]));
  const [error, setError] = useState("");
  const [saved, setSaved] = useSavedFlash();
  // 창이 열린 채 다른 곳에서 필터가 바뀌어 새 값이 오면, 손대지 않은 편집본은 새 값으로 바꾼다.
  // 고치던 중이면 그대로 둔다(저장 때 서버가 409 로 알려 준다). 새 값을 못 읽었으면(null) 보이던 칩을 지우지 않는다.
  const incomingKey = initial === null ? null : conditionKey(initial);
  const [seenKey, setSeenKey] = useState(incomingKey);
  if (incomingKey !== seenKey) {
    setSeenKey(incomingKey);
    const untouched = conditionKey(itemsToConditions(items)) === conditionKey(base ?? []);
    if (initial !== null && untouched && (base === null || incomingKey !== conditionKey(base))) {
      setBase([...initial]);
      setItems(toFilterItems(initial));
    }
  }
  // 저장 요청이 도는 사이 창이 닫혔다 다른 창이 열리면(×·Esc) 늦게 온 성공으로 그 다른 창을 닫으면 안 된다
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const submit = async (filters: FilterCondition[]) => {
    setError("");
    setSaved(false);
    const reply = await onSave(filters, base);
    if (!mounted.current) return;
    if (reply.ok) {
      setBase(reply.data.filters);
      setItems(toFilterItems(reply.data.filters));
      if (onSaved !== undefined) onSaved();
      else setSaved(true);
    } else {
      setError(reply.message);
    }
  };

  const saveCurrent = () => {
    const complete = completeConditionsOrNull(items);
    if (complete === null) {
      setSaved(false);
      setError(INCOMPLETE_FILTER_ERROR);
      return;
    }
    void submit(complete);
  };

  const buttonSize = compact ? "sm" : "md";
  return (
    <div className="flex flex-col gap-2">
      <ConditionPicker
        labelId={labelId}
        items={items}
        disabled={saving}
        onChange={(next) => {
          setItems(next);
          setError("");
          setSaved(false);
        }}
        {...fields}
      />
      {/* 직원 창(compact)은 위 간격을 gap-2 + mt-1 = 12px 로 둔다 */}
      <div className={compact ? "mt-1 flex flex-wrap items-center justify-end gap-2" : "flex flex-wrap items-center justify-end gap-3"}>
        {error !== "" && <p role="alert" className="text-wedly-sub text-wedly-red-ink">{error}</p>}
        <Button
          type="button"
          variant="secondary"
          size={buttonSize}
          disabled={saving}
          onClick={() => {
            if (clearDraftOnly) {
              setItems([]);
              setError("");
              setSaved(false);
            } else {
              void submit([]);
            }
          }}
        >
          비우기
        </Button>
        <Button ref={saveButtonRef} type="button" variant="primary" size={buttonSize} loading={saving} onClick={saveCurrent}>
          {saved ? "저장했습니다" : saveLabel}
        </Button>
      </div>
    </div>
  );
}

interface MyFilterCardProps extends FilterFieldsProps {
  /** 처음 읽은 내 필터 — 편집본의 시작값으로만 쓴다 */
  myFilter: StaffFilter;
  /** list(기본) = ERP 와 같다. entries = 안내 줄이 ENTRIES_HINT */
  scope?: AutocallScope;
  saving: boolean;
  /** expected = 창을 열 때 본 내 필터(저장값을 못 읽었으면 null) */
  onSave: (filters: FilterCondition[], expected?: FilterCondition[] | null) => Promise<Reply<SavedStaffFilter>>;
  /** 0.8.2 저장이 성공하면 「저장했습니다」 대신 이것을 부른다(설정 창을 닫는다). 저장이 끝났을 때 이 카드가 이미 사라졌으면 부르지 않는다. 안 주면 지금처럼 「저장했습니다」 */
  onSaved?: () => void;
  /** 0.8.2 참이면 창이 열릴 때 「내 필터 저장」에 초점을 옮기고 닫을 때 열기 전 자리로 돌려준다. 기본 거짓 */
  focusOnOpen?: boolean;
}

/**
 * 직원 설정 창 — 내 오토콜 필터만 고친다(끊는 시간·다시 걸기·시간대·제외 진행상태·전체 대상 조건은 관리자 몫이라 보이지 않는다).
 * 0.8.2 「비우기」는 고른 칸만 비우고 저장은 「내 필터 저장」을 눌러야 한다. 단추는 작은 크기다.
 */
export function MyFilterCard({ myFilter, scope = "list", saving, onSave, onSaved, focusOnOpen = false, ...fields }: MyFilterCardProps) {
  const labelId = useId();
  const saveButton = useRef<HTMLButtonElement>(null);
  useDialogFocus(saveButton, focusOnOpen);
  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-xs font-semibold text-wedly-t2">내 오토콜 필터</span>
      <span className="text-wedly-hint text-wedly-muted">{hintOf(scope)}</span>
      {myFilter.filters === null && (
        <p role="alert" className="text-wedly-sub text-wedly-red-ink">저장된 내 오토콜 필터를 읽지 못했습니다. 다시 골라 저장해 주세요.</p>
      )}
      <FilterEditor
        labelId={labelId}
        initial={myFilter.filters}
        saving={saving}
        saveLabel="내 필터 저장"
        onSave={onSave}
        onSaved={onSaved}
        compact
        clearDraftOnly
        saveButtonRef={saveButton}
        {...fields}
      />
      {myFilter.updatedAt !== null && (
        <span className="text-wedly-hint text-wedly-muted">{`마지막 수정 ${editedText(myFilter.updatedAt, myFilter.updatedByName)}`}</span>
      )}
    </div>
  );
}

// 셀 수 없는(null) 칸은 「—」
const numberText = (n: number | null): string => (n === null ? "—" : n.toLocaleString("ko-KR"));

// 셋째 칸 머리 — 목록 모드는 서버가 센 「걸 수 있는 번호」, 줄 모드는 지금 표에서 앱이 센 「표에서 맞는 줄」
const staffHeads = (scope: AutocallScope): { label: string; right: boolean }[] => [
  { label: "직원", right: false },
  { label: "오토콜 필터", right: false },
  { label: scope === "entries" ? "표에서 맞는 줄" : "걸 수 있는 번호", right: true },
  { label: "마지막 수정", right: false },
];

interface StaffFiltersCardBaseProps extends FilterFieldsProps {
  saving: boolean;
  /** 직원 목록을 읽는다 — 목록 모드는 listId 를 받고, 줄 모드는 인자 없이 부른다 */
  loadRows: (listId?: string) => Promise<Reply<StaffFilterList>>;
  /** 걸 수 있는 번호에 영향을 주는 설정(규칙 값·대상 조건)의 열쇠 — 바뀌면(이 창에서 설정을 저장했거나 다른 관리자가 바꿨을 때) 직원 목록을 다시 읽어 걸 수 있는 번호를 새로 센다. 안 주면 다시 읽지 않는다 */
  reloadKey?: string;
  /** expected = 그 직원 줄을 열 때 본 필터(저장값을 못 읽었으면 null) */
  onSave: (userId: string, filters: FilterCondition[], expected?: FilterCondition[] | null) => Promise<Reply<SavedStaffFilter>>;
}

type StaffFiltersCardProps = StaffFiltersCardBaseProps &
  (
    | {
        scope?: "list";
        /** 걸 수 있는 번호를 셀 탭 — 1차 DB 화면의 지금 탭 */
        listId: string;
        tabLabel: string;
        countRow?: undefined;
      }
    | {
        scope: "entries";
        listId?: undefined;
        tabLabel?: undefined;
        /** 그 직원 필터로 지금 표에서 맞는 줄 수 — 앱이 자기 화면 필터와 같은 함수로 센다. 안 주면 「—」 */
        countRow?: (filters: FilterCondition[]) => number;
      }
  );

/** 관리자 설정 창 「직원별 오토콜 필터」 — 업무폰을 연결했거나 필터를 저장한 직원 목록. 줄을 누르면 표 아래에서 그 직원 필터를 고친다. */
export function StaffFiltersCard(props: StaffFiltersCardProps) {
  const { saving, loadRows, reloadKey, onSave, filterFields, getFilterOptions, getOptionColorClass, Select } = props;
  const fields = { filterFields, getFilterOptions, getOptionColorClass, Select };
  const scope: AutocallScope = props.scope === "entries" ? "entries" : "list";
  const entries = scope === "entries";
  const listId = props.listId;
  const countRow = props.countRow;
  const headingId = useId();
  const editorLabelId = useId();
  const [rows, setRows] = useState<StaffFilterRow[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  // 다시 읽기 신호 — 저장 뒤·「다시 불러오기」에서 하나씩 늘린다
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let alive = true;
    // 줄 모드는 목록 id 없이 읽는다
    void (entries ? loadRows() : loadRows(listId)).then((reply) => {
      if (!alive) return;
      if (reply.ok) {
        setRows(reply.data.staff);
        setLoadError("");
      } else {
        setLoadError(reply.message === "" ? ERROR_FALLBACK : reply.message);
      }
    });
    return () => {
      alive = false;
    };
    // reloadKey — 규칙 값·대상 조건이 바뀌면 서버가 센 걸 수 있는 번호도 바뀌므로 다시 읽는다
  }, [entries, listId, loadRows, reloadTick, reloadKey]);

  // 줄 모드의 「표에서 맞는 줄」 — 직원 줄이나 세는 함수가 바뀔 때만 센다(필터를 읽지 못한 직원·세는 함수가 없으면 null)
  const counts = useMemo(
    () => (rows === null ? [] : rows.map((r) => (countRow === undefined || r.filters === null ? null : countRow(r.filters)))),
    [rows, countRow],
  );

  const opened = rows?.find((r) => r.userId === openId) ?? null;
  // 저장하면 그 줄을 서버 값으로 바꾸고, 걸 수 있는 번호는 목록을 다시 읽어 센다
  const save = useCallback(
    async (userId: string, filters: FilterCondition[], expected: FilterCondition[] | null) => {
      const reply = await onSave(userId, filters, expected);
      if (reply.ok) {
        const { filters: savedFilters, updatedAt, updatedByName } = reply.data;
        setRows((prev) => prev?.map((r) => (r.userId === userId ? { ...r, filters: savedFilters, updatedAt, updatedByName } : r)) ?? prev);
        setReloadTick((n) => n + 1);
      }
      return reply;
    },
    [onSave],
  );
  const td = (last: boolean, extra?: string) => cn(TD_CELL, extra, last && "border-b-0");
  const heads = staffHeads(scope);

  return (
    <div className="mt-5 flex flex-col gap-1.5 border-t border-wedly-bd pt-4">
      <span id={headingId} className="text-xs font-semibold text-wedly-t2">직원별 오토콜 필터</span>
      <span className="text-wedly-hint text-wedly-muted">
        {entries
          ? `줄을 누르면 그 직원 필터를 고칩니다 · ${ENTRIES_HINT}`
          : `줄을 누르면 그 직원 필터를 고칩니다 · 걸 수 있는 번호는 ${props.tabLabel} 탭 기준입니다 · ${SEARCH_HINT}`}
      </span>
      {loadError !== "" && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-wedly-sub text-wedly-red-ink">{loadError}</p>
          <Button type="button" variant="ghost" size="sm" onClick={() => setReloadTick((n) => n + 1)}>다시 불러오기</Button>
        </div>
      )}
      {rows === null ? (
        loadError === "" && <p className="text-wedly-sub text-wedly-muted">직원 목록을 불러오는 중입니다.</p>
      ) : (
        <div className="overflow-hidden rounded-wedly-btn border border-wedly-bd">
          <TableFrame>
            <table aria-labelledby={headingId} className="w-full border-collapse">
              <thead className="text-wedly-tablehead">
                <tr>
                  {heads.map((head) => (
                    <th key={head.label} scope="col" className={cn(TH_CELL, "whitespace-nowrap", head.right ? "text-right" : "text-left")}>{head.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={heads.length} className={cn(TD_CELL, "border-b-0 p-[18px] text-center text-wedly-muted")}>업무폰을 연결한 직원이 아직 없습니다.</td>
                  </tr>
                ) : (
                  rows.map((row, index) => {
                    const last = index === rows.length - 1;
                    const open = row.userId === openId;
                    return (
                      // 줄 어디를 눌러도 연다 — 이름 단추는 키보드로 여는 자리(누르면 줄까지 올라와 한 번만 바뀐다)
                      <tr
                        key={row.userId}
                        onClick={() => setOpenId(open ? null : row.userId)}
                        className={cn("cursor-pointer transition-colors hover:bg-wedly-bg-gray", open && "bg-wedly-bg-blue")}
                      >
                        <td className={td(last, "whitespace-nowrap")}>
                          <button type="button" aria-expanded={open} className="font-semibold text-wedly-t1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent">
                            {row.userName}
                          </button>
                          {!row.hasDevice && <span className="ml-1.5 text-wedly-hint text-wedly-muted">업무폰 없음</span>}
                        </td>
                        <td className={td(last, row.filters === null ? "text-wedly-red-ink" : row.filters.length === 0 ? "text-wedly-muted" : undefined)}>
                          {filterSummary(row.filters, fields.filterFields)}
                        </td>
                        <td className={td(last, "whitespace-nowrap text-right tabular-nums")}>{numberText(entries ? (counts[index] ?? null) : row.callable)}</td>
                        <td className={td(last, "whitespace-nowrap tabular-nums")}>{editedText(row.updatedAt, row.updatedByName)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </TableFrame>
        </div>
      )}
      {/* 고르는 창이 표 틀의 스크롤에 잘리지 않게 표 아래에 편다. 다른 직원을 고르면 그 직원 값으로 새로 시작한다(key) */}
      {opened !== null && (
        <div className="mt-2 flex flex-col gap-1.5 rounded-wedly-btn border border-wedly-bd-blue bg-white p-3">
          <span id={editorLabelId} className="text-xs font-semibold text-wedly-t2">{`${opened.userName} 님 오토콜 필터`}</span>
          {opened.filters === null && (
            <p role="alert" className="text-wedly-sub text-wedly-red-ink">저장된 필터를 읽지 못했습니다. 다시 골라 저장해 주세요.</p>
          )}
          <FilterEditor
            key={opened.userId}
            labelId={editorLabelId}
            initial={opened.filters}
            saving={saving}
            saveLabel="필터 저장"
            onSave={(filters, expected) => save(opened.userId, filters, expected)}
            {...fields}
          />
        </div>
      )}
    </div>
  );
}
