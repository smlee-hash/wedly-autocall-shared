"use client";

// NO.775 재작업 — 목록 화면 안의 오토콜. 탭 줄 아래 막대 + 왼쪽 아래 통화 칸 + 막대에서 여는 창을 한데 묶고,
// 업무폰이 거는 업체의 상세창을 저절로 연다. 걸 목록은 source(지금 탭 또는 화면에 보이는 줄) + 관리자 대상 조건(NO.797) + 내 오토콜 필터(NO.803, 서버 저장)이고, 상세창 자체는 앱이 그린다.
// 설정 창은 셋 중 하나다 — 앱이 renderSettings 로 그리거나(ERP), 줄 모드 앱이 entryFilter 를 주면 공용 설정 창(AutocallSettingsDialog)이 뜨고,
// 둘 다 안 주면 회사 규칙을 보기만 하는 창(AutocallRulesDialog)이 뜬다. 표 위 필터·검색창은 목록 보기 전용이라 여기로 받지 않는다.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { FilterCondition } from "@wedly/ui-shared";
import type { AutocallScreenState } from "../rules";
import { AutocallSettingsDialog } from "../settings/AutocallSettingsDialog";
import type { TargetFilterField } from "../settings/SettingsCard";
import type { AutocallSelect } from "../settings/types";
import { AutocallBar, startOptionsOf, type AutocallBarView, type AutocallDialogName } from "./AutocallBar";
import { AutocallCallPanel, type AutocallResultSlot } from "./AutocallCallPanel";
import { DETAIL_EDIT_ATTR, DETAIL_SPACE_CSS } from "./AutocallDetailFrame";
import { DeviceDialog, PairingDialog, TodayDialog } from "./AutocallDialogs";
import { AutocallRulesDialog } from "./AutocallRulesDialog";
import { callTarget, followCall, followMemoStore, isTextEntry } from "./autocall-follow";
import type { AutocallSource } from "./autocall-source";
import { startBlock } from "./autocall-view";
import { useAutocall, useKeyedStable, type Reply, type UseAutocall } from "./use-autocall";

// 0.7.0 — 앱이 막대 값을 직접 주는 길(barView)과 결과 칸을 직접 그리는 길(renderResult)의 모양을 여기서도 내보낸다
export type { AutocallBarView, AutocallResultSlot };

/** 줄 모드 앱이 넘기는 설정·필터 도구 — 표에 보이는 줄을 앱의 화면 필터와 같은 함수로 좁힌다 */
export interface AutocallEntryFilter {
  /** 조건으로 고를 수 있는 칸 — 표 위 필터와 같은 칸 목록 */
  fields: TargetFilterField[];
  /** 칸마다 고를 수 있는 값 목록 */
  getOptions: (fieldKey: string) => string[];
  getOptionColorClass?: (opt: string) => string;
  /**
   * 조건에 맞는 줄 id — 지금 표에 보이는 줄 가운데서 고른다. 앱의 화면 필터와 같은 함수로 센다.
   * 렌더마다 새 함수를 만들지 말고 useCallback 으로 둔다(바뀔 때마다 다시 고른다).
   */
  narrow: (conditions: FilterCondition[]) => string[];
  /** 앱의 고르기 칸 */
  Select: AutocallSelect;
}

const NO_CONDITIONS: FilterCondition[] = [];
/** 줄 모드는 진행상태 묶음이 없다 */
const NO_STATUS_OPTIONS: string[] = [];

export interface AutocallWorkspaceProps {
  /** 걸 목록의 출처 — 목록 모드(서버 목록 id) 또는 줄 모드(화면에 보이는 줄 id) */
  source: AutocallSource;
  /** 막대에 보일 목록 이름(ERP 는 탭 이름) */
  label: string;
  /** 목록 이름 뒤에 붙는 낱말 — 기본 「탭」 */
  listNoun?: string;
  /** 지금 열려 있는 상세창의 줄 id */
  selectedEntryId: string | null;
  /** 화면 목록에 그 줄이 있는지 — 따라 열기·「상세 열기」가 쓴다. 줄 목록이 바뀌면 함수도 새로 만들어 넘긴다(그래야 늦게 들어온 줄을 연다) */
  hasEntry: (entryId: string) => boolean;
  /** 그 줄의 상세창을 연다 */
  onOpenEntry: (entryId: string) => void;
  /** 결과를 저장했을 때 — 목록 화면 줄을 다시 읽게 한다 */
  onResultSaved: () => void;
  /** 통화 칸이 옆 메뉴를 덮지 않게 비켜 앉는 클래스(lg:left-… lg:max-w-…) — 앱이 글자 그대로 넘긴다 */
  panelOffsetClassName: string;
  /** 설정 창 — 앱이 그린다. 없으면 회사 규칙을 보기만 하는 창(AutocallRulesDialog)이 뜬다 */
  renderSettings?: (slot: { state: AutocallScreenState; api: UseAutocall; close: () => void }) => ReactNode;
  /**
   * 줄 모드 전용 — 주면 「설정」 단추가 공용 설정 창을 열고(관리자는 규칙·직원별 필터, 직원은 내 필터), 설정·필터를 서버에 저장하며,
   * 조건에 맞는 줄만 건다. 안 주면 보기 전용 창이다. renderSettings 를 함께 주면 renderSettings 가 먼저다.
   */
  entryFilter?: AutocallEntryFilter;
  /**
   * 0.7.0 — 앱이 막대 값(걸 수 있는 번호 수·빠지는 번호 줄·목록 이름 글·막대 안에 더 그릴 것)을 직접 센다. 주면 미리 세기 주소를 부르지 않고,
   * 막대·시작 막기가 이 값을 쓴다. 안 주면 지금처럼 서버가 센다.
   */
  barView?: AutocallBarView;
  /**
   * 0.7.0 — 주면 통화 칸의 결과 고르기 대신 앱이 그린 것을 둔다. slot.save 로 결과를 저장하고 slot.done 으로 저장 뒤 일을 끝낸다.
   * 시도가 바뀌면 새 슬롯으로 다시 그려진다.
   */
  renderResult?: (slot: AutocallResultSlot) => ReactNode;
}

// 창이 가리키던 것이 사라졌으면 닫는다 — 연결이 끝나 업무폰이 생겼거나, 업무폰 연결이 끊겼을 때.
// 설정 창은 모두가 연다(NO.803) — 관리자 권한이 빠지면 창 안이 「내 오토콜 필터」로 바뀐다(창 안은 앱이 그린다).
function isDialogValid(dialog: AutocallDialogName | null, state: AutocallScreenState | null): boolean {
  if (dialog === null) return true;
  if (state === null) return false;
  if (dialog === "pairing") return state.device === null;
  if (dialog === "device") return state.device !== null;
  return true;
}

// 앱이 상세창을 data-autocall-detail 로 감싼다 — 그 안의 입력칸에 있으면 직원이 입력하는 중이다.
function isEditingDetail(): boolean {
  const el = document.activeElement;
  return el !== null && el.closest(`[${DETAIL_EDIT_ATTR}]`) !== null && isTextEntry(el);
}

export function AutocallWorkspace({
  source,
  label,
  listNoun,
  selectedEntryId,
  hasEntry,
  onOpenEntry,
  onResultSaved,
  panelOffsetClassName,
  renderSettings,
  entryFilter,
  barView,
  renderResult,
}: AutocallWorkspaceProps) {
  const narrow = entryFilter === undefined ? undefined : entryFilter.narrow;
  // barView 가 있으면 앱이 세므로 미리 세기를 하지 않는다
  const api = useAutocall({ source, narrow, skipPreview: barView !== undefined });
  const callableValue = barView !== undefined ? barView.callable : api.callable;
  const { state, setPairingOpen } = api;
  const [dialog, setDialog] = useState<AutocallDialogName | null>(null);
  // 입력이 끝나기를 기다리는 중인지와, 입력칸을 떠날 때 한 걸음 더 가게 하는 신호
  const waitingRef = useRef(false);
  const [focusTick, setFocusTick] = useState(0);

  // 따라 열기: 상태·열린 상세창·화면 목록이 바뀔 때마다 한 걸음. 열 업체가 정해지면 그 줄로 한 번만 연다.
  // 직원이 상세창에 입력하는 중이면 바꾸지 않고(바꾸면 치던 글이 사라진다) 입력칸을 떠날 때 다시 본다.
  useEffect(() => {
    const target = callTarget(state);
    const editing = isEditingDetail();
    const step = followCall(followMemoStore.current, target, selectedEntryId, hasEntry, editing);
    followMemoStore.current = step.memo;
    waitingRef.current = editing && target !== null && target.attemptId !== step.memo.attemptId;
    const openId = step.open;
    if (openId === null) return;
    onOpenEntry(openId);
  }, [state, selectedEntryId, hasEntry, onOpenEntry, focusTick]);

  useEffect(() => {
    const onFocusOut = () => {
      if (!waitingRef.current) return;
      // 포커스가 옮겨 간 뒤에 본다 — 같은 상세창의 다른 입력칸으로 옮겼으면 계속 기다린다
      window.setTimeout(() => setFocusTick((n) => n + 1), 0);
    };
    document.addEventListener("focusout", onFocusOut);
    return () => document.removeEventListener("focusout", onFocusOut);
  }, []);

  // 지금 열린 창이 더는 맞지 않으면 닫는다(화면 그리는 중에 바로 바꿔 한 번 더 그린다).
  if (!isDialogValid(dialog, state)) setDialog(null);
  const shown = isDialogValid(dialog, state) ? dialog : null;

  // 연결 창이 열린 동안은 한가해도 짧은 간격으로 상태를 읽는다(연결이 끝나면 창이 닫힌다)
  useEffect(() => {
    setPairingOpen(shown === "pairing");
  }, [shown, setPairingOpen]);

  const close = useCallback(() => setDialog(null), []);

  // 직원별 필터 표의 「표에서 맞는 줄」 — 관리자 대상 조건과 그 직원 필터를 함께 걸어 센다. 같은 조건이면 같은 함수(표를 다시 세지 않게)
  const targetConditions = state === null ? NO_CONDITIONS : state.settings.targetFilters;
  const heldTarget = useKeyedStable(targetConditions, JSON.stringify(targetConditions));
  const countRow = useCallback(
    (filters: FilterCondition[]): number => (narrow === undefined ? 0 : narrow([...heldTarget, ...filters]).length),
    [narrow, heldTarget],
  );

  // 걸 수 있는 번호가 0개인데 앱이 onEmptyStart 를 줬으면 시작 요청 대신 그 함수를 부른다 — 막대의 시작 단추와 통화 칸의 「이어서 걸기」가 같은 길
  const start = (): Promise<Reply<unknown>> => {
    if (barView !== undefined && barView.onEmptyStart !== undefined && barView.callable === 0) {
      barView.onEmptyStart();
      return Promise.resolve({ ok: true, data: undefined });
    }
    return api.start();
  };

  // 「상세 열기」 — 화면 목록에 그 업체 줄이 있을 때만 연다. 줄이 없으면 아무것도 하지 않는다.
  const openEntry = useCallback(
    (entryId: string) => {
      if (hasEntry(entryId)) onOpenEntry(entryId);
    },
    [hasEntry, onOpenEntry],
  );

  return (
    <>
      <AutocallBar
        state={state}
        loadError={api.loadError}
        tabLabel={label}
        listNoun={listNoun}
        filterCount={api.filterCount}
        targetCount={api.targetCount}
        targetEmpty={api.targetEmpty}
        filterEmpty={api.filterEmpty}
        tabOk={api.tabOk}
        callable={callableValue}
        skipped={api.skipped}
        busy={api.busy}
        onStart={start}
        onStop={api.stop}
        onOpenDialog={setDialog}
        barView={barView}
      />
      {/* 통화 칸·창은 화면 위에 띄우는 것이라 본문 간격(space-y)에 끼지 않게 상자 없이 묶는다 */}
      <div className="contents">
        {/* 상세창 여백 규칙 — 규칙은 통화 칸이 <html> 에 속성을 붙일 때만 걸리므로 늘 넣는다. 이 상자 안에 둬 본문 간격(space-y)에 새 칸으로 끼지 않게 한다 */}
        <style>{DETAIL_SPACE_CSS}</style>
        {state !== null && (
          <AutocallCallPanel
            state={state}
            serverNowMs={api.serverNowMs}
            justSaved={api.justSaved}
            startDisabled={startBlock(state, callableValue, api.tabOk, api.targetEmpty, api.filterEmpty, startOptionsOf(barView)).disabled}
            busy={api.busy}
            onStop={api.stop}
            onStart={start}
            onSaveResult={api.saveResult}
            onResultSaved={onResultSaved}
            renderResult={renderResult}
            onDismissSaved={api.dismissSaved}
            onOpenEntry={openEntry}
            offsetClassName={panelOffsetClassName}
          />
        )}
        {state !== null && shown === "pairing" && (
          <PairingDialog
            requestPairing={api.requestPairing}
            onClose={close}
            onDone={() => {
              close();
              void api.refresh();
            }}
          />
        )}
        {state !== null && state.device !== null && shown === "device" && (
          <DeviceDialog device={state.device} serverNowMs={api.serverNowMs} unlinking={api.busy.unlink} onUnlink={api.unlink} onClose={close} />
        )}
        {state !== null && shown === "today" && <TodayDialog state={state} onClose={close} />}
        {state !== null && shown === "settings" && renderSettings !== undefined && renderSettings({ state, api, close })}
        {state !== null && shown === "settings" && renderSettings === undefined && source.kind === "entries" && entryFilter !== undefined && (
          <AutocallSettingsDialog
            scope="entries"
            canEdit={state.canEditSettings}
            settings={state.settings}
            statusOptions={NO_STATUS_OPTIONS}
            myFilter={state.myFilter}
            filterFields={entryFilter.fields}
            getFilterOptions={entryFilter.getOptions}
            getOptionColorClass={entryFilter.getOptionColorClass}
            Select={entryFilter.Select}
            withinHours={state.withinHours}
            countRow={countRow}
            saving={api.busy.settings}
            savingFilter={api.busy.filter}
            onSave={api.saveSettings}
            onSaveMyFilter={api.saveMyFilter}
            loadStaffFilters={api.loadStaffFilters}
            onSaveStaffFilter={api.saveStaffFilter}
            onClose={close}
          />
        )}
        {state !== null && shown === "settings" && renderSettings === undefined && (source.kind !== "entries" || entryFilter === undefined) && (
          <AutocallRulesDialog state={state} sourceKind={source.kind} listNoun={listNoun ?? "탭"} onClose={close} />
        )}
      </div>
    </>
  );
}
