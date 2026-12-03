"use client";

// 막대에서 여는 오토콜 설정 창 — ERP SettingsDialog 를 일반화한 것이다(원본 위치: ERP src/app/(erp)/primary-db/autocall/SettingsDialog.tsx).
// scope "list"(기본) = ERP 와 같다. 관리자는 전체 설정·직원별 필터, 직원은 내 오토콜 필터만(NO.803).
// scope "entries" = 하이브·일루아처럼 표에 보이는 줄을 거는 앱 — 진행상태 묶음이 없고, 직원 창은 위에 앱 규칙을 읽기 전용으로 보인다.
import type { FilterCondition } from "@wedly/ui-shared";
import { rulesKeyOf, type AutocallSettings, type StaffFilter } from "../rules";
import { AutocallRulesList } from "../screen/AutocallRulesList";
import type { Reply, SavedStaffFilter, StaffFilterList } from "../screen/use-autocall";
import { Modal } from "../ui/Modal";
import { MyFilterCard, SettingsCard, StaffFiltersCard, type TargetFilterField } from "./SettingsCard";
import type { AutocallSelect, AutocallSettingsInput } from "./types";

interface DialogBaseProps {
  /** 관리자인지 — 서버가 정한 값(state.canEditSettings). 서버도 저장마다 다시 막는다 */
  canEdit: boolean;
  /** 처음 읽은 서버 값 — 편집본의 시작값으로만 쓴다 */
  settings: AutocallSettings;
  /** 걸지 않을 진행상태 고르기 목록 — 줄 모드는 안 쓴다(빈 목록) */
  statusOptions: string[];
  myFilter: StaffFilter;
  filterFields: TargetFilterField[];
  getFilterOptions: (fieldKey: string) => string[];
  getOptionColorClass?: (opt: string) => string;
  /** 앱의 고르기 칸 — 공용 패키지는 고르기 칸을 갖지 않는다 */
  Select: AutocallSelect;
  /** 지금 거는 시간인지 — 주면 줄 모드 직원 창의 규칙 줄에 「지금 거는 시간」 딱지를 붙인다 */
  withinHours?: boolean;
  saving: boolean;
  /** 필터 저장 중 — 내 필터·직원 필터가 함께 쓴다 */
  savingFilter: boolean;
  /** expected = 창을 열 때 본 저장값 — 설정·필터 저장 때 서버가 그사이 바뀌었는지(409) 확인하는 데 쓴다. 다른 곳에서 바뀌었으면 창을 닫고 다시 열어야 최신 값이 보인다 */
  onSave: (settings: AutocallSettingsInput, expected?: AutocallSettingsInput) => Promise<Reply<AutocallSettings>>;
  onSaveMyFilter: (filters: FilterCondition[], expected?: FilterCondition[] | null) => Promise<Reply<SavedStaffFilter>>;
  /** 직원별 필터 목록 읽기 — 목록 모드는 listId 를 받고, 줄 모드는 인자 없이 부른다 */
  loadStaffFilters: (listId?: string) => Promise<Reply<StaffFilterList>>;
  onSaveStaffFilter: (userId: string, filters: FilterCondition[], expected?: FilterCondition[] | null) => Promise<Reply<SavedStaffFilter>>;
  onClose: () => void;
}

export type AutocallSettingsDialogProps = DialogBaseProps &
  (
    | {
        scope?: "list";
        /** 직원별 필터 표의 걸 수 있는 번호를 셀 탭 */
        listId: string;
        tabLabel: string;
        countRow?: undefined;
      }
    | {
        scope: "entries";
        listId?: undefined;
        tabLabel?: undefined;
        /** 그 직원 필터로 지금 표에서 맞는 줄 수 — 앱이 자기 화면 필터와 같은 함수로 센다 */
        countRow?: (filters: FilterCondition[]) => number;
      }
  );

export function AutocallSettingsDialog(props: AutocallSettingsDialogProps) {
  const {
    canEdit,
    settings,
    statusOptions,
    myFilter,
    filterFields,
    getFilterOptions,
    getOptionColorClass,
    Select,
    withinHours,
    saving,
    savingFilter,
    onSave,
    onSaveMyFilter,
    loadStaffFilters,
    onSaveStaffFilter,
    onClose,
  } = props;
  const fields = { filterFields, getFilterOptions, getOptionColorClass, Select };
  // 직원별 필터 표의 「걸 수 있는 번호」는 서버가 규칙 세 칸(rulesKeyOf)과 대상 조건으로 센다 — 이 둘이 바뀌면(이 창에서 저장했거나 다른 관리자가 바꿨을 때) 표를 다시 읽는 신호.
  // 대상 조건 글자는 막대 미리 세기 열쇠(use-autocall 의 targetKey)와 같은 방식(JSON 글자)이라 순서·모양이 같으면 같은 글자다
  const reloadKey = `${rulesKeyOf(settings)}\n${JSON.stringify(settings.targetFilters)}`;

  if (props.scope === "entries") {
    if (!canEdit) {
      return (
        // 0.8.2 직원 창 — 폭 640px, 「내 필터 저장」이 성공하면 창이 닫히고 열릴 때 그 단추에 초점이 간다
        <Modal open onClose={onClose} title="오토콜 설정" description="내 오토콜에 걸 번호를 고릅니다 · 바꾼 값은 다음에 시작할 때부터 따릅니다" widthClass="max-w-[640px]">
          <div className="flex flex-col gap-4 min-[641px]:px-2">
            <AutocallRulesList settings={settings} withinHours={withinHours} />
            <MyFilterCard scope="entries" myFilter={myFilter} saving={savingFilter} onSave={onSaveMyFilter} onSaved={onClose} focusOnOpen {...fields} />
          </div>
        </Modal>
      );
    }
    return (
      <Modal open onClose={onClose} title="오토콜 설정" description="관리자만 바꿀 수 있습니다" widthClass="max-w-2xl">
        <SettingsCard scope="entries" settings={settings} statusOptions={statusOptions} saving={saving} onSave={onSave} focusOnOpen {...fields} />
        <StaffFiltersCard scope="entries" countRow={props.countRow} saving={savingFilter} loadRows={loadStaffFilters} reloadKey={reloadKey} onSave={onSaveStaffFilter} {...fields} />
      </Modal>
    );
  }

  if (!canEdit) {
    return (
      <Modal open onClose={onClose} title="오토콜 설정" description="내 오토콜에 걸 번호를 고릅니다 · 도는 중에 바꾸면 다음 번호부터 따릅니다" widthClass="max-w-[640px]">
        {/* 0.8.3 직원 창 본문 좌우 여백 — 넓은 화면 24px, 640px 이하 16px */}
        <div className="min-[641px]:px-2">
          <MyFilterCard myFilter={myFilter} saving={savingFilter} onSave={onSaveMyFilter} onSaved={onClose} focusOnOpen {...fields} />
        </div>
      </Modal>
    );
  }
  return (
    <Modal open onClose={onClose} title="오토콜 설정" description="관리자만 바꿀 수 있습니다" widthClass="max-w-2xl">
      <SettingsCard settings={settings} statusOptions={statusOptions} saving={saving} onSave={onSave} focusOnOpen {...fields} />
      <StaffFiltersCard listId={props.listId} tabLabel={props.tabLabel} saving={savingFilter} loadRows={loadStaffFilters} reloadKey={reloadKey} onSave={onSaveStaffFilter} {...fields} />
    </Modal>
  );
}
