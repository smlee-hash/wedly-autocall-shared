"use client";

// 통화 결과 입력의 상태·검사·저장 — 통화 창(PrimaryResultModal)과, 창 대신 자기 화면에 결과 칸을 그리는 앱(ERP 새 세 칸 화면)이 같이 쓴다.
// 필수 칸 되묻기, 방문일시 부분 입력 오류, 적던 글 이어받기, NO.874 저장 전 날짜·시간 검사, NO.1059 시간표 확인이 모두 여기에 있다.
// 모양은 부르는 쪽이 그린다 — 이 파일은 창·화면을 모른다.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  callRegionField,
  callVisitTimesNotice,
  callVisitTimesStaleNote,
  type CallVisitTimesView,
} from "./call-visit-times";
import {
  VISIT_AT_PARTIAL_ERROR,
  formatMissingVisitFieldsError,
  visibleVisitFields,
  visitAtSubmitValue,
  type CallingDetail,
  type CallWindowPhase,
} from "./primary-autocall-view";
import {
  SOURCE_LABEL_DIRECT_VISIT,
  attemptSourceLabel,
  buildScheduleCheckBody,
  checkBeforeSave,
  type ScheduleValidator,
} from "./schedule-validation";
import { VISIT_FIELD_ORDER, type ExternalPrimaryRow, type VisitFieldName } from "./types";
import {
  buildVisitSlotBoard,
  isVisitTimeWarning,
  visitConfirmKey,
  visitConfirmNeeded,
  visitTimeStatus,
  type VisitSlot,
  type VisitSlotBoard,
  type VisitTimeWarningStatus,
} from "./visit-time-slots";

export const VISIT_RESULT = "방문접수";
/** 「다시 걸 날」(callbackDate)을 함께 보내는 결과 */
export const CALL_AGAIN_RESULT = "재통화";
export const BUSINESS_TYPES = ["개인", "법인"] as const;

export interface ResultSubmitReply {
  ok: boolean;
  code?: string;
  missing?: string[];
  message?: string;
}

/** 결과 저장 요청의 내용 — 값이 없는 칸은 싣지 않는다 */
export interface ResultSubmitPayload {
  result: string;
  memo: string;
  visitFields?: Record<string, string>;
  /** 「방문일시 (선택)」 datetime-local 값("YYYY-MM-DDTHH:MM"). 오토콜 결과 저장(attempt)에서만 싣는다. */
  visitAt?: string;
  /** 다시 전화할 날(YYYY-MM-DD) — 결과가 「재통화」이고 날을 고른 때만 싣는다 */
  callbackDate?: string;
}

/** 통화 창(attempt)에서 적던 내용 — 창을 닫았다 다시 떠도 이어 적도록 클라이언트가 시도 하나 몫만 기억한다. */
export interface ResultDraft {
  pick: string | null;
  memo: string;
  visitAt: string;
  /** 시간표 확인 팝업에서 「계속 진행」으로 확인한 일시의 열쇠(NO.1059) — 확인한 적이 없으면 빈 글자나 없음 */
  visitConfirmed?: string;
  fields: Record<string, string>;
  touched: Record<string, boolean>;
  /** 저장이 막혀 물어 둔 필수 칸 — 되살리면 필수 칸 안내 상자도 다시 뜬다. */
  missing: VisitFieldName[];
  /** 고른 「다시 전화할 날」 — 고른 적이 없으면 없다 */
  callbackDate?: string;
}

export interface UseResultFormOptions {
  mode: "attempt" | "direct-visit";
  companyName: string;
  phoneText: string;
  addressText: string;
  detailRow?: ExternalPrimaryRow | null;
  initialPick?: string | null;
  /** attempt 에서만 — 통화 중(calling)이면 저장이 막힌다 */
  phase?: CallWindowPhase;
  /** attempt 에서만 — 한 건 상세 또는 목록의 같은 업체 줄 */
  callingDetail?: CallingDetail | null;
  /** NO.998 「고객 지역」·「방문 가능 시간」 — attempt 에서만 쓴다 */
  visitTimes?: CallVisitTimesView;
  /** attempt 에서만 — 첫 그리기에서 한 번만 읽는다 */
  getDraft?: () => ResultDraft | null;
  onDraftChange?: (draft: ResultDraft) => void;
  validateBeforeSave?: ScheduleValidator;
  /** 저장에 성공하면 한 번 부른다(창은 닫는다) */
  onSaved?: () => void;
  onSubmit: (payload: ResultSubmitPayload) => Promise<ResultSubmitReply>;
}

const EMPTY_BOARD: VisitSlotBoard = { days: [], fallbackItems: [] };

/** 떠 있는 방문 시간 확인 팝업 — 칸을 눌러 떴는지, 저장하다 떴는지에 따라 닫은 뒤 할 일이 다르다. */
interface VisitConfirmAsk {
  from: "slot" | "save";
  visitAt: string;
  status: VisitTimeWarningStatus;
}

function detailValueForField(row: ExternalPrimaryRow | null | undefined, name: VisitFieldName): string {
  if (!row) return "";
  switch (name) {
    case "상호명":
      return row.companyName || "";
    case "연락처":
      return row.phone || "";
    case "주소지":
      return row.businessAddress || "";
    case "사업자유형":
      return row.businessType || "";
  }
}

export function useResultForm({
  mode,
  companyName,
  phoneText,
  addressText,
  detailRow = null,
  initialPick = null,
  phase = "result",
  callingDetail = null,
  visitTimes,
  getDraft,
  onDraftChange,
  validateBeforeSave,
  onSaved,
  onSubmit,
}: UseResultFormOptions) {
  // 적던 내용은 통화 창(attempt)만 이어받는다 — 직접 방문접수는 예전처럼 빈 창으로 시작한다. 첫 그리기에서 한 번만 읽는다.
  const [startDraft] = useState<ResultDraft | null>(() => (mode === "attempt" ? (getDraft?.() ?? null) : null));
  const [pick, setPick] = useState<string | null>(
    mode === "direct-visit" ? VISIT_RESULT : (startDraft?.pick ?? initialPick),
  );
  const [memo, setMemo] = useState(startDraft?.memo ?? "");
  const [missing, setMissing] = useState<VisitFieldName[]>(startDraft?.missing ?? []);
  const [fields, setFields] = useState<Record<string, string>>(startDraft?.fields ?? {});
  const [touched, setTouched] = useState<Record<string, boolean>>(startDraft?.touched ?? {});
  const [callbackDate, setCallbackDate] = useState(startDraft?.callbackDate ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // 「방문일시 (선택)」 — ERP 오토콜 결과 창(AutocallValidatedResultForm)과 같은 칸·같은 규칙. 오토콜 결과 저장에서만 보인다
  // (직접 방문접수 통로는 ERP 도 방문일시를 받지 않는다).
  const visitAtInputId = useId();
  const visitAtRef = useRef<HTMLInputElement>(null);
  const memoRef = useRef<HTMLTextAreaElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  // 날짜·시간 검사에서 「입력 수정하기」를 고르면 저장 중 표시가 풀린 뒤(입력칸이 다시 켜진 뒤)에 포커스를 돌려준다.
  const pendingFocusRef = useRef<"memo" | "visitAt" | null>(null);
  const [visitAt, setVisitAt] = useState(startDraft?.visitAt ?? "");
  const [visitAtPartial, setVisitAtPartial] = useState(false);
  // NO.1059 「계속 진행」으로 확인한 일시의 열쇠 — 방문일시를 직접 고치거나 지우면 푼다.
  const [visitConfirmed, setVisitConfirmed] = useState(startDraft?.visitConfirmed ?? "");
  const [confirmAsk, setConfirmAsk] = useState<VisitConfirmAsk | null>(null);
  // 화면이 다시 그려지기 전에 「계속 진행」이 두 번 눌려도 한 번만 받도록 ref 로도 든다.
  const confirmAskRef = useRef<VisitConfirmAsk | null>(null);
  const visitSectionRef = useRef<HTMLElement>(null);
  const visitAtHintId = useId();
  const showVisitAt = mode === "attempt";
  // 통화 중에는 결과·메모·방문일시를 적을 수 있지만 저장은 통화가 끝나야 한다.
  const saveWaiting = mode === "attempt" && phase === "calling";

  // 적는 내용을 바깥에 알린다 — 창이 내려가면 이 상태가 사라지므로, 클라이언트가 받아 두었다가 같은 창이 다시 뜰 때 돌려준다.
  // 덜 채운 방문일시(badInput)는 visitAt 이 이미 빈 글자라 기억되지 않는다. 최신 콜백은 ref 로 들고 있어 값이 바뀔 때만 알린다.
  const onDraftChangeRef = useRef(onDraftChange);
  useEffect(() => {
    onDraftChangeRef.current = onDraftChange;
  });
  useEffect(() => {
    if (mode !== "attempt") return;
    onDraftChangeRef.current?.({ pick, memo, visitAt, visitConfirmed, fields, touched, missing });
  }, [mode, pick, memo, visitAt, visitConfirmed, fields, touched, missing]);
  // 「다시 걸 날」은 고른 때만 위 알림 뒤에 덧붙여 다시 알린다 — 지금 통화 창은 날을 고르지 않아 알림이 그대로다.
  const draftHasDateRef = useRef(false);
  useEffect(() => {
    if (mode !== "attempt" || (!callbackDate && !draftHasDateRef.current)) return;
    draftHasDateRef.current = callbackDate !== "";
    const date = callbackDate ? { callbackDate } : {};
    onDraftChangeRef.current?.({ pick, memo, visitAt, visitConfirmed, fields, touched, missing, ...date });
  }, [mode, pick, memo, visitAt, visitConfirmed, fields, touched, missing, callbackDate]);

  useEffect(() => {
    if (saving) return;
    const target = pendingFocusRef.current;
    if (target === null) return;
    pendingFocusRef.current = null;
    (target === "visitAt" ? visitAtRef : memoRef).current?.focus();
  }, [saving]);

  const clearVisitAt = () => {
    // 덜 채운 칸은 상태값이 이미 빈 글자라 다시 그려도 안 지워진다 — 입력칸을 직접 비운다.
    if (visitAtRef.current) visitAtRef.current.value = "";
    setVisitAt("");
    setVisitConfirmed("");
    if (visitAtPartial) setError("");
    setVisitAtPartial(false);
  };

  // NO.998 「고객 지역」 줄과 「방문 가능 시간」 구역 — 통화 창(attempt)에서 visitTimes 가 있을 때만.
  const visitTimesShown = mode === "attempt" ? visitTimes : undefined;
  // NO.1059 선택형 시간표 — 시간표로 옮길 요청이 없으면(days 가 비면) 창은 전과 같다.
  const board = useMemo<VisitSlotBoard>(
    () => (visitTimesShown?.status === "ready" ? buildVisitSlotBoard(visitTimesShown.items) : EMPTY_BOARD),
    [visitTimesShown],
  );
  const hasTable = board.days.length > 0;

  // 시간표에서 고른 값을 방문일시에 넣는다 — 덜 채운 입력칸은 직접 비워야 새 값이 들어간다(clearVisitAt 과 같은 까닭).
  // 이미 같은 값인 칸까지 비우면 상태가 안 바뀌어 빈 칸으로 남으므로, 다를 때만 비운다.
  const applySlot = (slotId: string) => {
    if (visitAtRef.current && visitAtRef.current.value !== slotId) visitAtRef.current.value = "";
    setVisitAt(slotId);
    if (visitAtPartial) setError("");
    setVisitAtPartial(false);
  };

  const openConfirm = (ask: VisitConfirmAsk) => {
    confirmAskRef.current = ask;
    setConfirmAsk(ask);
  };

  const takeConfirm = (): VisitConfirmAsk | null => {
    const ask = confirmAskRef.current;
    confirmAskRef.current = null;
    setConfirmAsk(null);
    return ask;
  };

  // Safari 는 눌러도 단추에 초점을 주지 않으므로, 누르던 칸은 id 로 찾는다.
  const focusSlot = (slotId: string) => {
    visitSectionRef.current?.querySelector<HTMLButtonElement>(`button[data-slot-id="${slotId}"]`)?.focus();
  };

  const pickSlot = (slot: VisitSlot) => {
    if (saving) return;
    const warning = slot.available ? null : visitConfirmNeeded(board.days, slot.id, visitConfirmed);
    if (warning !== null) {
      openConfirm({ from: "slot", visitAt: slot.id, status: warning });
      return;
    }
    // 가능한 시간을 고르면 앞서 한 확인은 풀린다 — 같은 회색 시간을 다시 고르면 다시 묻는다(레퍼런스와 같음).
    if (slot.available) setVisitConfirmed("");
    applySlot(slot.id);
  };

  const resolvedCompany = detailRow?.companyName || companyName;
  const resolvedPhone = detailRow?.phone || phoneText;
  const resolvedAddress = detailRow?.businessAddress || addressText;
  // 0.9.15 NO.972 주소지 칸이 미리 채우는 「지금 주소」 — 통화 창은 맨 위 표와 같은 업체 자료(늦게 도착해도 따라간다), 직접 방문접수는 그 줄.
  const currentAddress = (mode === "attempt" ? (callingDetail ?? detailRow)?.businessAddress : detailRow?.businessAddress) || addressText || "";

  const getFieldValue = (name: VisitFieldName): string => {
    if (touched[name]) return fields[name] ?? "";
    const cur = fields[name];
    if (cur !== undefined && cur !== "") return cur;
    return name === "주소지" ? currentAddress : detailValueForField(detailRow, name);
  };

  const setFieldValue = (name: VisitFieldName, value: string) => {
    setTouched((prev) => ({ ...prev, [name]: true }));
    setFields((prev) => ({ ...prev, [name]: value }));
  };

  // 다른 결과로 바꿨다 돌아와도 물었던 칸은 기억한다 — 「방문접수」를 고른 동안만 보인다.
  // 주소지는 「방문접수」를 고르면 늘 보이는 주소지 칸 하나로 받으므로 필수 칸 상자에서는 뺀다.
  const isVisit = pick === VISIT_RESULT;
  const shownFields = visibleVisitFields(pick, missing).filter((name) => name !== "주소지");
  const showFields = shownFields.length > 0;

  const handleSave = async () => {
    if (!pick || saving || saveWaiting) return;
    // 날짜만 고르고 시간을 비우면 브라우저가 값을 빈 글자로 준다 — 고른 날짜가 말없이 사라지지 않게 저장을 멈추고 알린다.
    const visitAtInput = showVisitAt ? visitAtRef.current : null;
    const partial = visitAtInput?.validity.badInput === true;
    setVisitAtPartial(partial);
    if (partial) {
      setError(VISIT_AT_PARTIAL_ERROR);
      visitAtInput?.focus();
      return;
    }
    // NO.1059 예약이 어렵거나 시간표에 없는 일시는 아직 확인하지 않았으면 먼저 묻는다.
    const warning = hasTable ? visitConfirmNeeded(board.days, visitAt, visitConfirmed) : null;
    if (warning !== null) {
      openConfirm({ from: "save", visitAt, status: warning });
      return;
    }
    await runSave(visitConfirmed);
  };

  // confirmed 를 인자로 받는다 — 팝업의 「계속 진행」은 상태가 바뀌기를 기다리지 않고 방금 확인한 열쇠로 잇는다.
  const runSave = async (confirmed: string) => {
    if (!pick) return;
    const visitAtValue = showVisitAt ? visitAtSubmitValue(visitAt) : undefined;
    setSaving(true);
    setError("");
    try {
      // NO.874 저장 전 날짜·시간 조건 검사 — ERP 결과 창과 같은 차례(주소는 적은 「주소지」 먼저, 없으면 이 업체의 주소).
      // 메모·방문일시가 모두 비면 검사하지 않고, 검사가 어떤 이유로든 못 돌면 그대로 저장한다.
      if (validateBeforeSave) {
        const rowAddress =
          (mode === "attempt" ? (callingDetail ?? detailRow)?.businessAddress : detailRow?.businessAddress) ||
          addressText;
        const body = buildScheduleCheckBody({
          memo,
          visitAt: visitAtValue,
          // 「방문접수」가 아니면 주소지 칸이 숨어 있으니 고쳐 둔 주소로 검사하지 않는다(NO.972 리뷰).
          fieldAddress: isVisit ? fields["주소지"] : undefined,
          rowAddress,
        });
        // NO.1059 팝업에서 확인한 일시는 검사에 알린다. 새 주소지를 적었으면 그 확인은 옛 주소 시간표 것이라 싣지 않는다.
        const timeStatus = hasTable ? visitTimeStatus(board.days, visitAt) : "none";
        const address = getFieldValue("주소지").trim();
        const addressChanged = isVisit && address !== "" && address !== currentAddress.trim();
        const visitAtConfirmed =
          isVisitTimeWarning(timeStatus) && confirmed === visitConfirmKey(timeStatus, visitAt) && !addressChanged;
        const gate = await checkBeforeSave(
          validateBeforeSave,
          body && {
            ...body,
            sourceLabel: mode === "attempt" ? attemptSourceLabel(body.memo, body.visitAt) : SOURCE_LABEL_DIRECT_VISIT,
            ...(visitAtConfirmed ? { visitAtConfirmed: true } : {}),
          },
        );
        if (body && gate === "edit") {
          // 저장 중단 + 입력칸으로 포커스 복귀 — 방문일시만 있으면 방문일시, 아니면 통화 메모
          pendingFocusRef.current = body.visitAt !== "" && body.memo === "" ? "visitAt" : "memo";
          return;
        }
      }
      const typed: Record<string, string> = {};
      if (showFields) {
        // 묻지 않은 칸은 보내지 않는다 — 그사이 다른 사람이 고친 값을 옛 값으로 되쓸 수 있다.
        for (const name of shownFields) {
          const val = getFieldValue(name).trim();
          if (val !== "") typed[name] = val;
        }
      }
      // 주소는 고쳤을 때만 싣는다 — 고치지 않으면 서버가 지금 주소를 그대로 둔다. 서버가 주소지가 비었다고 했으면 보이는 값을 그대로 싣는다.
      const typedAddress = getFieldValue("주소지").trim();
      if (isVisit && typedAddress !== "" && (typedAddress !== currentAddress.trim() || missing.includes("주소지"))) {
        typed["주소지"] = typedAddress;
      }
      const reply = await onSubmit({
        result: pick,
        memo: memo.trim(),
        ...(Object.keys(typed).length > 0 ? { visitFields: typed } : {}),
        ...(visitAtValue ? { visitAt: visitAtValue } : {}),
        ...(pick === CALL_AGAIN_RESULT && callbackDate ? { callbackDate } : {}),
      });
      if (reply.ok) {
        onSaved?.();
        return;
      }
      if (reply.code === "VISIT_REQUIRED_FIELDS" && Array.isArray(reply.missing)) {
        const known = VISIT_FIELD_ORDER.filter((n) => reply.missing?.includes(n));
        if (known.length > 0) {
          // 앞서 물은 칸도 남긴다 — 저장은 한꺼번에 되므로 빼면 먼저 적은 값이 다음 저장에서 사라진다.
          setMissing((prev) => VISIT_FIELD_ORDER.filter((n) => prev.includes(n) || known.includes(n)));
          setError(formatMissingVisitFieldsError(known));
          return;
        }
      }
      setError(reply.message || "저장에 실패했습니다. 다시 시도해 주세요.");
    } catch {
      setError("연결이 끊겨 저장됐는지 확인하지 못했습니다. 인터넷을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setSaving(false);
    }
  };

  const regionField = visitTimesShown ? callRegionField(visitTimesShown) : null;
  const visitNotice = visitTimesShown ? callVisitTimesNotice(visitTimesShown) : null;
  // 시간표로 옮긴 요청은 칩 카드로 되풀이하지 않는다.
  const visitItems = hasTable ? board.fallbackItems : visitTimesShown?.status === "ready" ? visitTimesShown.items : [];
  const visitStaleNote = visitTimesShown ? callVisitTimesStaleNote(visitTimesShown) : null;
  const visitStatus = hasTable ? visitTimeStatus(board.days, visitAt) : "none";

  const handleConfirmBack = () => {
    const ask = takeConfirm();
    if (!ask) return;
    // 첨부 원본처럼 창을 열기 전 자리(누른 칸·저장 단추)로 돌아간다.
    if (ask.from === "slot") focusSlot(ask.visitAt);
    else saveRef.current?.focus();
  };

  const handleConfirmAccept = () => {
    const ask = takeConfirm();
    if (!ask) return;
    const key = visitConfirmKey(ask.status, ask.visitAt);
    setVisitConfirmed(key);
    if (ask.from === "save") {
      void runSave(key);
      return;
    }
    applySlot(ask.visitAt);
    focusSlot(ask.visitAt);
  };

  return {
    pick,
    setPick,
    memo,
    setMemo,
    callbackDate,
    setCallbackDate,
    saving,
    error,
    setError,
    saveWaiting,
    handleSave,
    memoRef,
    saveRef,
    // 방문일시·시간표
    showVisitAt,
    visitAt,
    setVisitAt,
    visitAtPartial,
    setVisitConfirmed,
    visitAtInputId,
    visitAtHintId,
    visitAtRef,
    clearVisitAt,
    visitTimesShown,
    visitSectionRef,
    board,
    hasTable,
    pickSlot,
    regionField,
    visitNotice,
    visitItems,
    visitStaleNote,
    visitStatus,
    confirmAsk,
    handleConfirmBack,
    handleConfirmAccept,
    // 업체 값과 방문접수 필수 칸
    resolvedCompany,
    resolvedPhone,
    resolvedAddress,
    getFieldValue,
    setFieldValue,
    isVisit,
    shownFields,
    showFields,
  };
}

export type ResultForm = ReturnType<typeof useResultForm>;
