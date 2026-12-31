"use client";

// NO.775 재작업 — 목록 화면 안의 오토콜. 탭 줄 아래 막대 + 왼쪽 아래 통화 칸 + 막대에서 여는 창을 한데 묶고,
// 업무폰이 거는 업체의 상세창을 저절로 연다. 걸 목록은 source(지금 탭 또는 화면에 보이는 줄) + 관리자 대상 조건(NO.797) + 내 오토콜 필터(NO.803, 서버 저장)이고, 상세창 자체는 앱이 그린다.
// 설정 창은 셋 중 하나다 — 앱이 renderSettings 로 그리거나(ERP), 줄 모드 앱이 entryFilter 를 주면 공용 설정 창(AutocallSettingsDialog)이 뜨고,
// 둘 다 안 주면 회사 규칙을 보기만 하는 창(AutocallRulesDialog)이 뜬다. 표 위 필터·검색창은 목록 보기 전용이라 여기로 받지 않는다.
// 0.8.0 같은 필터 안 번호를 한 번씩 다 걸었으면(미리 세기 round.done) 「오토콜 시작」이 알림 창(AutocallRoundDialog)을 열고,
// 오토콜이 그 까닭(round-done)으로 멈추면 같은 멈춤에 한 번 저절로 연다. [새 필터 설정]은 위의 설정 창을 연다.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { FilterCondition } from "@wedly/ui-shared";
import { ROUND_DONE_STOP_REASON, type AutocallRound, type AutocallScreenState } from "../rules";
import { AutocallSettingsDialog } from "../settings/AutocallSettingsDialog";
import type { TargetFilterField } from "../settings/SettingsCard";
import type { AutocallSelect } from "../settings/types";
import { AutocallBar, startOptionsOf, type AutocallBarView, type AutocallDialogName } from "./AutocallBar";
import { AutocallCallPanel, type AutocallResultSlot } from "./AutocallCallPanel";
import { DETAIL_EDIT_ATTR, DETAIL_SPACE_CSS } from "./AutocallDetailFrame";
import { DeviceDialog, PairingDialog, TodayDialog } from "./AutocallDialogs";
import { AutocallRoundDialog } from "./AutocallRoundDialog";
import { AutocallRulesDialog } from "./AutocallRulesDialog";
import { callTarget, followCall, followMemoStore, isTextEntry } from "./autocall-follow";
import type { AutocallSource } from "./autocall-source";
import { filterChips, listCaption, roundStartOf, startBlock } from "./autocall-view";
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
const NO_FIELDS: readonly TargetFilterField[] = [];
/** 막대에서 여는 창 넷 + 0.8.0 한 바퀴 끝 알림 창 — 한 번에 하나만 뜬다 */
type WorkspaceDialog = AutocallDialogName | "round";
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
   * 막대·시작 막기가 이 값을 쓴다. 안 주면 지금처럼 서버가 센다. (미리 세기가 없으므로 0.8.0 한 바퀴 끝 알림 창도 이 길에서는 열리지 않는다)
   */
  barView?: AutocallBarView;
  /**
   * 0.7.0 — 주면 통화 칸의 결과 고르기 대신 앱이 그린 것을 둔다. slot.save 로 결과를 저장하고 slot.done 으로 저장 뒤 일을 끝낸다.
   * 시도가 바뀌면 새 슬롯으로 다시 그려진다.
   */
  renderResult?: (slot: AutocallResultSlot) => ReactNode;
  /**
   * 0.8.0 한 바퀴 끝 알림 창의 필터 칩에 쓰는 칸 이름 — 내 오토콜 필터 조건의 칸 이름·연산 이름을 칩 글로 옮긴다.
   * 줄 모드 앱은 entryFilter.fields 를 대신 쓰므로 안 줘도 된다. 목록 모드(ERP)는 renderSettings 로 설정 창을 그리므로 여기로 칸 목록을 넘긴다. 없으면 칸 이름 자리에 칸 열쇠가 보인다.
   */
  filterFields?: readonly TargetFilterField[];
  /**
   * 0.9.47 — 상태를 읽을 때 어느 화면인지 서버에 알리는 이름. 한 직원이 화면마다 다른 규칙(끊는 시간·거는 시간대)으로 거는 앱만 준다.
   * 설정 창·시작 막기·통화 막대가 그 화면의 규칙을 보인다. 안 주면 지금 그대로다.
   * 화면이 떠 있는 동안에는 바꾸지 않는다 — 화면을 바꿀 때는 key 를 달리해 새로 띄운다.
   */
  stateScreen?: string;
  /** 0.9.48 — 통화 칸에서 지금 업체의 이름·번호 아래에 앱이 더 그릴 것. 안 주면 지금 그대로다 */
  renderEntryNote?: (entryId: string) => ReactNode;
}

// 창이 가리키던 것이 사라졌으면 닫는다 — 연결이 끝나 업무폰이 생겼거나, 업무폰 연결이 끊겼을 때.
// 설정 창은 모두가 연다(NO.803) — 관리자 권한이 빠지면 창 안이 「내 오토콜 필터」로 바뀐다(창 안은 앱이 그린다).
function isDialogValid(dialog: WorkspaceDialog | null, state: AutocallScreenState | null): boolean {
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
  filterFields,
  stateScreen,
  renderEntryNote,
}: AutocallWorkspaceProps) {
  const narrow = entryFilter === undefined ? undefined : entryFilter.narrow;
  // barView 가 있으면 앱이 세므로 미리 세기를 하지 않는다
  const api = useAutocall({ source, narrow, skipPreview: barView !== undefined, stateScreen });
  const callableValue = barView !== undefined ? barView.callable : api.callable;
  const { state, setPairingOpen } = api;
  const [dialog, setDialog] = useState<WorkspaceDialog | null>(null);
  // 알림 창을 열 때의 한 바퀴 요약 — 다시 걸기가 미리 세기를 다시 읽어도 창의 숫자가 흔들리지 않게 붙들어 둔다
  const [roundSnap, setRoundSnap] = useState<AutocallRound | null>(null);
  // 「처음부터 다시 걸기」가 성공할 때마다 1 씩 늘린다 — 막대가 번호가 바뀐 것을 보고 「빠지는 번호」 접기를 닫는다
  const [restartSeq, setRestartSeq] = useState(0);
  // 저절로 여는 규칙용 — 처음 읽은 상태의 멈춤은 이미 아는 것으로 보고(나중에 화면을 다시 열었을 때 갑자기 뜨지 않게), 그 뒤에 새로 생긴 round-done 멈춤만 연다
  // pending·view: 새 멈춤을 처음 본 때의 목록·필터(미리 세기 열쇠) — 그 뒤 다른 목록·필터로 옮기면 이 멈춤으로는 열지 않는다
  // runId·runView: 실행을 처음 본 때의 목록·필터 — 실행 중 다른 탭으로 옮겨도 그 실행이 멈춘 알림은 실행을 시작한 목록에서만 연다
  // arrived·staleSeq: 0.8.1 새 멈춤이 처음 보인 때 이미 있던 미리 세기 답 번호 — 그 답은 멈추기 전에 센 것이라 열지 말지를 정하지 않는다
  const stopSeenRef = useRef<{
    ready: boolean;
    key: string | null;
    pending: string | null;
    view: string;
    runId: string | null;
    runView: string | null;
    arrived: string | null;
    staleSeq: number | null;
  }>({
    ready: false,
    key: null,
    pending: null,
    view: "",
    runId: null,
    runView: null,
    arrived: null,
    staleSeq: null,
  });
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
  const openRound = useCallback((round: AutocallRound) => {
    setRoundSnap(round);
    setDialog("round");
  }, []);

  // 필터를 고르는 창이 있는 화면인가(보기 전용 창은 앱 창도 줄 모드 필터 도구도 없다)
  const filterEditable = renderSettings !== undefined || (source.kind === "entries" && entryFilter !== undefined);
  // 0.9.47 줄 모드에 필터 도구가 없으면 화면의 줄을 그대로 건다(use-autocall 의 narrowOn) — 걸지 않는 조건의 수는 막대에 적지 않는다.
  // 설정 창을 앱이 직접 그리는 화면(renderSettings)은 줄도 앱이 좁힐 수 있어 지금처럼 적는다
  const conditionsApply = source.kind !== "entries" || filterEditable;
  // 걸 줄이 0개인 까닭도 같다 — 걸지 않는 조건 탓(「대상 조건에 맞는 DB가 없습니다」)으로 적지 않는다
  const targetEmpty = conditionsApply && api.targetEmpty;

  // 「오토콜 시작」이 막혀 있는지 — 시작 단추·통화 칸·저절로 여는 알림 창이 같은 값을 본다.
  // 한 바퀴 끝(round.done)이면 막지 않고 ROUND_DONE_TEXT, 처음부터 다시 걸도록 했는데 오늘 0개면 「내일부터」 글(startBlock 이 정한다).
  const round = api.round;
  const restartedToday = api.restartedToday;
  const startOptions = startOptionsOf(barView, roundStartOf(round, restartedToday));
  const startDisabled = state !== null && startBlock(state, callableValue, api.tabOk, targetEmpty, api.filterEmpty, startOptions).disabled;

  // 한 바퀴를 다 걸어 멈춘 직후 — 같은 멈춤(endedAt)에 한 번만 알림 창을 연다. 닫은 뒤나 같은 상태를 다시 읽을 때는 다시 열지 않는다.
  // 이 멈춤이 가리키는 필터가 아직 한 바퀴 끝인지(round.done)는 미리 세기가 말해 주므로, 세기를 마칠 때까지(또는 다른 창이 닫힐 때까지) 기다렸다 연다.
  // 멈춤을 처음 본 때와 다른 목록·필터로 옮겼으면 이 멈춤으로는 열지 않는다(그 목록이 한 바퀴 끝이면 시작 단추가 연다).
  // 거는 시간이 끝났거나 업무폰 신호가 끊겨 시작이 막혀 있으면 열지 않는다 — 다시 걸기를 승인해도 시작할 수 없다.
  // 0.8.1 멈춘 뒤 새로 센 답만 본다 — 그 답이 한 바퀴 끝이 아니면(그 사이 새 줄이 들어왔다 등) 이 멈춤은 다 본 것으로 하고,
  // 나중에 줄이 빠져 한 바퀴 끝이 되어도 이 멈춤으로는 열지 않는다(그때는 시작 단추가 연다).
  const viewKey = api.viewKey;
  const roundSeq = api.roundSeq;
  useEffect(() => {
    if (state === null) return;
    const seen = stopSeenRef.current;
    if (state.run !== null && seen.runId !== state.run.id) {
      seen.runId = state.run.id;
      seen.runView = viewKey;
    }
    const stop = state.lastStop;
    const key = stop !== null && stop.stopReason === ROUND_DONE_STOP_REASON ? (stop.endedAt ?? "") : null;
    if (!seen.ready) {
      seen.ready = true;
      seen.key = key;
      return;
    }
    if (key === null || key === seen.key) {
      // 본 실행이 한 바퀴 끝이 아닌 까닭으로 멈췄다 — 다음 멈춤에 그 목록을 쓰지 않게 잊는다
      if (state.run === null) seen.runView = null;
      return;
    }
    if (seen.arrived !== key) {
      seen.arrived = key;
      seen.staleSeq = roundSeq;
    }
    if (state.run !== null || state.pendingResult !== null || dialog !== null) return;
    if (seen.pending !== key) {
      seen.pending = key;
      // 이 화면에서 도는 것을 본 실행이 멈췄으면 그 실행을 시작한 목록, 아니면(화면을 연 뒤 처음 본 멈춤) 지금 목록
      seen.view = seen.runView ?? viewKey;
      seen.runView = null;
    }
    if (viewKey !== seen.view) {
      seen.key = key;
      return;
    }
    if (round === null || roundSeq === seen.staleSeq) return;
    seen.key = key;
    if (!round.done || startDisabled) return;
    openRound(round);
  }, [state, round, roundSeq, dialog, openRound, viewKey, startDisabled]);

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

  // 「오토콜 시작」 — 한 바퀴를 다 걸었으면(막는 까닭이 없을 때) 시작하지 않고 알림 창을 연다. 막대와 통화 칸의 시작 단추가 같은 길을 쓴다.
  // 그 밖에는 위 start(앱의 onEmptyStart 또는 시작 요청) 그대로.
  const handleStart = (): Promise<Reply<unknown>> => {
    if (state !== null && round !== null && round.done && !startDisabled) {
      openRound(round);
      return Promise.resolve({ ok: true, data: null });
    }
    return start();
  };

  // [처음부터 다시 걸기] — 성공하면(걸 번호가 있어 시작했거나, 오늘은 걸 번호가 없어 막대가 알리거나) 창을 닫고 「빠지는 번호」 접기도 닫는다.
  // 시작하지 않는 경우(오늘 건 번호뿐)도 번호를 올린다. 실패 글은 창이 보인다.
  const { restartRound } = api;
  const restart = useCallback(async () => {
    const reply = await restartRound();
    if (reply.ok) {
      setRestartSeq((seq) => seq + 1);
      setDialog((current) => (current === "round" ? null : current));
    }
    return reply;
  }, [restartRound]);
  // [새 필터 설정] — 알림 창을 닫고 설정 창을 연다
  const openSettings = useCallback(() => setDialog("settings"), []);

  // 0.8.3 상태를 아직 못 읽었거나 저장된 필터를 읽지 못했으면 「내 필터 0개」라고 하지 않는다.
  // 필터를 고르는 창이 없는 화면(보기 전용 창 — 앱 창도 줄 모드 필터 도구도 없음)도 0개는 말하지 않는다
  const captionFilters =
    !conditionsApply || state === null || state.myFilter.filters === null || (!filterEditable && api.filterCount === 0) ? null : api.filterCount;
  const captionTargets = conditionsApply ? api.targetCount : 0;
  const roundShown = shown === "round" && roundSnap !== null;
  const chipFields = filterFields ?? entryFilter?.fields ?? NO_FIELDS;

  return (
    <>
      <AutocallBar
        state={state}
        loadError={api.loadError}
        tabLabel={label}
        listNoun={listNoun}
        filterCount={captionFilters}
        targetCount={captionTargets}
        targetEmpty={targetEmpty}
        filterEmpty={api.filterEmpty}
        tabOk={api.tabOk}
        callable={callableValue}
        skipped={api.skipped}
        round={round}
        restartedToday={restartedToday}
        busy={api.busy}
        onStart={handleStart}
        onStop={api.stop}
        onOpenDialog={setDialog}
        barView={barView}
        restartSeq={restartSeq}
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
            startDisabled={startDisabled}
            busy={api.busy}
            onStop={api.stop}
            onStart={handleStart}
            onSaveResult={api.saveResult}
            onResultSaved={onResultSaved}
            renderResult={renderResult}
            renderEntryNote={renderEntryNote}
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
        {state !== null && roundShown && roundSnap !== null && (
          <AutocallRoundDialog
            caption={listCaption(label, captionFilters, captionTargets, listNoun)}
            chips={filterChips(conditionsApply ? state.myFilter.filters : null, chipFields)}
            round={roundSnap}
            busy={api.busy.round || api.busy.start}
            onRestart={restart}
            onNewFilter={openSettings}
            onClose={close}
          />
        )}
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
