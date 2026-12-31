"use client";

// 통화 창 하나(attempt) & 직접 방문접수(direct-visit) 모달 — 공용 결과 목록(AUTOCALL_STAFF_RESULTS)과 필수 4칸 보완을 처리한다.
// attempt 는 전화를 거는 순간부터 결과 저장까지 한 창이다(리플로 요청 12/8): 맨 위는 기업명·대표자명·연락처·주소 네 칸,
// 통화 중(calling)에는 결과·메모·방문일시를 미리 적을 수 있고 「결과 저장」만 통화가 끝나야(result) 눌린다.
import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { DeadNumberAction } from "../screen/DeadNumberAction";
import type { DeadNumberView } from "../screen/dead-number";
import {
  CALL_VISIT_TIMES_TEXT,
  callRegionField,
  callVisitTimesNotice,
  callVisitTimesStaleNote,
  type CallVisitTimesView,
} from "./call-visit-times";
import NoticeTimeChips from "./NoticeTimeChips";
import { OnlineSourceCard } from "./OnlineSource";
import {
  PRIMARY_STAFF_RESULT_CHOICES,
  VISIT_AT_PARTIAL_ERROR,
  buildCallingCompanyFields,
  callWindowStatus,
  formatMissingVisitFieldsError,
  visibleVisitFields,
  visitAtSubmitValue,
  type CallingDetail,
  type CallingField,
  type CallWindowPhase,
  type CallWindowTone,
} from "./primary-autocall-view";
import {
  SOURCE_LABEL_DIRECT_VISIT,
  attemptSourceLabel,
  buildScheduleCheckBody,
  checkBeforeSave,
  type ScheduleValidator,
} from "./schedule-validation";
import {
  VISIT_FIELD_ORDER,
  type ExternalPrimaryRow,
  type SlackScheduleNoticeItem,
  type VisitFieldName,
} from "./types";
import VisitTimeConfirmModal from "./VisitTimeConfirmModal";
import VisitTimeSlotGrid, { VisitTimeLegend } from "./VisitTimeSlotGrid";
import {
  VISIT_TIME_SLOT_TEXT,
  buildVisitSlotBoard,
  formatVisitAt,
  isVisitTimeWarning,
  visitConfirmKey,
  visitConfirmNeeded,
  visitTimeHint,
  visitTimeStatus,
  type VisitSlot,
  type VisitSlotBoard,
  type VisitTimeWarningStatus,
} from "./visit-time-slots";

const VISIT_RESULT = "방문접수";
const BUSINESS_TYPES = ["개인", "법인"] as const;

export interface ResultSubmitReply {
  ok: boolean;
  code?: string;
  missing?: string[];
  message?: string;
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
}

interface PrimaryResultModalProps {
  mode: "attempt" | "direct-visit";
  companyName: string;
  phoneText: string;
  addressText: string;
  detailRow?: ExternalPrimaryRow | null;
  initialPick?: string | null;
  /** attempt 에서만 — 통화 중(calling)이면 저장이 막히고, 안 주면 결과(result) 단계다. */
  phase?: CallWindowPhase;
  /** attempt 에서만 — 상대가 전화를 받았는지(통화 중 단계의 상태 딱지). */
  connected?: boolean;
  /** attempt 에서만 — 오토콜 상태에 실린 가린 번호. 한 건 상세를 읽기 전에 먼저 보인다. */
  phoneMasked?: string;
  /** attempt 에서만 — 한 건 상세 또는 목록의 같은 업체 줄. 아직 없으면 null(없으면 detailRow 를 쓴다). */
  callingDetail?: CallingDetail | null;
  /** attempt 에서만 — 업체 상세를 끝내 못 읽었다. */
  detailLoadFailed?: boolean;
  /** attempt 에서만(NO.1062) — 지정 DB 직원. 상세를 읽기 전 날짜 칸 이름을 「DB 올린 날」로 둔다. */
  uploadList?: boolean;
  /** NO.998 통화 창 「고객 지역」·「방문 가능 시간」 — attempt 에서만 그린다, 없으면 아무것도 안 그린다. */
  visitTimes?: CallVisitTimesView;
  /**
   * attempt 에서만(0.9.2) — 울리는 중 「결번 — 저장하고 다음 번호」 단추 자리(callWindowTarget 이 채운다). 없으면 단추를 그리지 않는다.
   * 통화 단계에서 안 받은 통화일 때만 온다. 보낼 일은 onMarkDeadNumber 가 한다.
   */
  deadNumber?: DeadNumberView;
  /** attempt 에서만(0.9.2) — 결번 저장 요청. 저장됐으면 true. 안내(성공·오류)는 부른 쪽이 보인다. */
  onMarkDeadNumber?: (attemptId: string) => Promise<boolean>;
  /**
   * attempt 의 통화 단계에서만(0.9.8 NO.940) — 창 맨 위 「■ 오토콜 멈춤」이 부를 멈춤 요청. 없으면 단추를 그리지 않는다.
   * 이 창이 화면 전체를 덮어 아래 막대의 「오토콜 멈춤」을 누를 수 없으므로 같은 멈춤을 창 안에 둔다.
   * 받은 통화(기계음·자동 응답이 받은 통화 포함)면 ERP 가 폰에 그 통화를 끊게 하고, 받기 전이면 폰이 발신을 거둔다.
   */
  onStopAutocall?: () => void;
  /** attempt 에서만(0.9.8) — 멈춤 요청이 가는 중이면 단추를 「■ 멈추는 중…」으로 바꾸고 막는다. */
  stopping?: boolean;
  /** attempt 에서만 — 닫기 전에 적던 내용을 돌려주는 함수. 첫 그리기에서 한 번만 불러 처음 값으로 쓰고(pick 은 initialPick 보다 앞), 직접 방문접수에서는 부르지 않는다. */
  getDraft?: () => ResultDraft | null;
  /** attempt 에서만 — 결과·메모·방문일시·필수 칸(적은 값과 물어 둔 칸)이 바뀔 때마다 지금 적은 내용을 알린다. */
  onDraftChange?: (draft: ResultDraft) => void;
  /**
   * NO.874 저장 전 날짜·시간 조건 검사 — 안 주면 검사 없이 저장한다. "edit" 이면 저장하지 않고 입력칸으로 돌아가고,
   * "ok"·"force" 면 그대로 저장한다. 업체 이름은 부르는 쪽(클라이언트)이 이미 묶어 두었다.
   */
  validateBeforeSave?: ScheduleValidator;
  onClose: () => void;
  onSubmit: (payload: {
    result: string;
    memo: string;
    visitFields?: Record<string, string>;
    /** 「방문일시 (선택)」 datetime-local 값("YYYY-MM-DDTHH:MM"). 오토콜 결과 저장(attempt)에서만 싣는다. */
    visitAt?: string;
  }) => Promise<ResultSubmitReply>;
}

const EMPTY_BOARD: VisitSlotBoard = { days: [], fallbackItems: [] };

/** 떠 있는 방문 시간 확인 팝업 — 칸을 눌러 떴는지, 저장하다 떴는지에 따라 닫은 뒤 할 일이 다르다. */
interface VisitConfirmAsk {
  from: "slot" | "save";
  visitAt: string;
  status: VisitTimeWarningStatus;
}

const INPUT_CLASS =
  "h-9 w-full rounded-lg border border-wedly-bd bg-white px-3 text-wedly-sub text-wedly-t1 placeholder:text-wedly-muted focus:border-wedly-accent focus:outline-none focus:ring-2 focus:ring-wedly-accent";

/** 통화 창 상태 딱지의 색 — 발신 중 파랑, 통화 연결됨 초록, 통화 끝남 회색. */
const STATUS_TONE_CLASS: Record<CallWindowTone, string> = {
  blue: "bg-wedly-bg-blue text-wedly-accent-ink",
  green: "bg-wedly-bg-green text-wedly-green-ink",
  gray: "bg-wedly-bg-gray text-wedly-t2",
};

function valueClass(field: CallingField): string {
  if (field.tone !== "value") return "text-wedly-muted";
  if (field.label === "기업명") return "text-wedly-section font-bold text-wedly-navy";
  if (field.label === "연락처") return "font-semibold tabular-nums text-wedly-t1";
  return "text-wedly-t1";
}

/** 「고객 지역」 칸 글자색 — 주소 확인 필요는 빨강, 값은 본문색, 불러오는 중·실패는 회색(valueClass 의 값·빈 칸 색과 같다). */
function regionToneClass(tone: "value" | "warn" | "loading" | "empty"): string {
  if (tone === "warn") return "font-semibold text-wedly-red-ink";
  return tone === "value" ? "text-wedly-t1" : "text-wedly-muted";
}

/** 요청 카드 제목 — 지역들을 " · " 로 잇고, 지역이 없으면 label(안내 창과 같은 규칙). */
function requestRegionHeading(item: SlackScheduleNoticeItem): string {
  const regionList = item.regions.map((region) => region.trim()).filter(Boolean);
  return regionList.length > 0 ? regionList.join(" · ") : item.label;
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

export default function PrimaryResultModal({
  mode,
  companyName,
  phoneText,
  addressText,
  detailRow = null,
  initialPick = null,
  phase = "result",
  connected = false,
  phoneMasked,
  callingDetail = null,
  detailLoadFailed = false,
  uploadList = false,
  visitTimes,
  deadNumber,
  onMarkDeadNumber,
  onStopAutocall,
  stopping = false,
  getDraft,
  onDraftChange,
  validateBeforeSave,
  onClose,
  onSubmit,
}: PrimaryResultModalProps) {
  // 적던 내용은 통화 창(attempt)만 이어받는다 — 직접 방문접수는 예전처럼 빈 창으로 시작한다. 첫 그리기에서 한 번만 읽는다.
  const [startDraft] = useState<ResultDraft | null>(() => (mode === "attempt" ? (getDraft?.() ?? null) : null));
  const [pick, setPick] = useState<string | null>(
    mode === "direct-visit" ? VISIT_RESULT : (startDraft?.pick ?? initialPick),
  );
  const [memo, setMemo] = useState(startDraft?.memo ?? "");
  const [missing, setMissing] = useState<VisitFieldName[]>(startDraft?.missing ?? []);
  const [fields, setFields] = useState<Record<string, string>>(startDraft?.fields ?? {});
  const [touched, setTouched] = useState<Record<string, boolean>>(startDraft?.touched ?? {});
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
      });
      if (reply.ok) {
        onClose();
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

  // 통화 창(attempt)의 맨 위 네 칸과 상태 딱지.
  const callFields =
    mode === "attempt"
      ? buildCallingCompanyFields(
          { companyName, phoneMasked: phoneMasked ?? phoneText },
          callingDetail ?? detailRow,
          detailLoadFailed,
          uploadList,
        )
      : [];
  const status = callWindowStatus(phase, connected);
  const regionField = visitTimesShown ? callRegionField(visitTimesShown) : null;
  const visitNotice = visitTimesShown ? callVisitTimesNotice(visitTimesShown) : null;
  // 시간표로 옮긴 요청은 칩 카드로 되풀이하지 않는다.
  const visitItems = hasTable ? board.fallbackItems : visitTimesShown?.status === "ready" ? visitTimesShown.items : [];
  const visitStaleNote = visitTimesShown ? callVisitTimesStaleNote(visitTimesShown) : null;
  const visitStatus = hasTable ? visitTimeStatus(board.days, visitAt) : "none";
  // 제목 크기는 WEDLY 글자 층(h3=sub)을 따른다. 시간표가 있을 때만 첨부 원본처럼 굵게 쓴다.
  const visitTitle = (
    <h3 className={`text-wedly-sub text-wedly-navy ${hasTable ? "font-bold" : "font-semibold"}`}>
      {CALL_VISIT_TIMES_TEXT.title}
    </h3>
  );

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

  return (
    <>
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-wedly-navy/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="primary-result-modal-title"
    >
      <div className="animate-modal-in flex max-h-[90vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-wedly-bd bg-white shadow-xl">
        <div
          className={
            mode === "attempt"
              ? "flex items-center justify-between gap-3 border-b border-wedly-bd px-5 py-4"
              : "flex items-center justify-between border-b border-wedly-bd px-5 py-4"
          }
        >
          {mode === "attempt" ? (
            <div className="flex min-w-0 items-center gap-2.5">
              <h2 id="primary-result-modal-title" className="text-wedly-section font-semibold text-wedly-navy">
                {phase === "calling" ? "지금 전화 거는 업체" : "통화 결과 저장"}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE_CLASS[status.tone]}`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                {status.text}
              </span>
            </div>
          ) : (
            <h2 id="primary-result-modal-title" className="text-wedly-section font-semibold text-wedly-navy">
              방문접수 처리
            </h2>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-wedly-muted transition-colors duration-150 hover:bg-wedly-bg-gray hover:text-wedly-navy"
          >
            ✕
          </button>
        </div>

        {mode === "attempt" && phase === "calling" && onStopAutocall !== undefined && (
          // 0.9.8 NO.940 옛 통화 칸(NO.799)처럼 맨 위에 칸 폭 그대로 크게 — 거는 중·울림·받음(기계음 포함) 어느 때나 바로 눌러 끊는다.
          // 스크롤 칸 밖(머리 줄 바로 아래)에 둔다 — 낮은 화면에서 메모를 적으려고 본문을 내려도 단추는 그 자리에 남는다.
          // 결번 단추와는 업체 정보 표를 사이에 두고, 자기 칸으로 감싸 따로 둔다(멈추려다 결번을 누르지 않게).
          <div className="shrink-0 px-5 pt-4">
            <Button type="button" variant="danger" size="lg" className="h-[46px] w-full" disabled={stopping} onClick={onStopAutocall}>
              <span aria-hidden="true">■</span> {stopping ? "멈추는 중…" : "오토콜 멈춤"}
            </Button>
          </div>
        )}

        <div className="flex flex-col gap-4 overflow-y-auto px-5 py-4">
          {mode === "attempt" && <OnlineSourceCard online={(callingDetail ?? detailRow)?.online} />}
          {mode === "attempt" ? (
            <dl className="m-0 grid grid-cols-[max-content_1fr] items-start gap-x-3 gap-y-2.5 rounded-xl border border-wedly-bd bg-wedly-bg-gray px-4 py-3.5 text-wedly-sub max-[560px]:p-3">
              {callFields.map((field) => (
                <Fragment key={field.label}>
                  {/* 「구글 시트 첫 등록일」처럼 긴 이름도 한 줄로 — 이름 칸은 가장 긴 이름 너비에 맞춘다. */}
                  <dt className="whitespace-nowrap font-semibold text-wedly-t2">{field.label}</dt>
                  {/* cn(twMerge)으로 합치면 text-wedly-section(글자 크기)을 글자 색으로 보고 text-wedly-navy 에 밀려 지운다 — 그대로 잇는다. */}
                  <dd className={`m-0 break-keep [overflow-wrap:anywhere] ${valueClass(field)}`}>{field.value}</dd>
                  {field.label === "주소" && regionField !== null && (
                    <>
                      <dt className="whitespace-nowrap font-semibold text-wedly-t2">{CALL_VISIT_TIMES_TEXT.regionLabel}</dt>
                      <dd className={`m-0 break-keep [overflow-wrap:anywhere] ${regionToneClass(regionField.tone)}`}>
                        {regionField.value}
                      </dd>
                    </>
                  )}
                </Fragment>
              ))}
            </dl>
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-wedly-bd bg-wedly-bg-gray px-3.5 py-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-wedly-bg-green px-2.5 py-0.5 text-xs font-semibold text-wedly-green-ink">
                통합 DB 관리 자동 등록
              </span>
              <span className="text-wedly-sub font-semibold text-wedly-navy">{resolvedCompany || "(상호명 없음)"}</span>
              <span className="text-wedly-sub tabular-nums text-wedly-t2">{resolvedPhone}</span>
              <span className="text-wedly-hint text-wedly-t2">{resolvedAddress || "주소 미입력"}</span>
            </div>
          )}

          {visitTimesShown !== undefined && (
            // NO.998 방문 가능 시간 — 이 업체 지역의 활성 섭외 요청(날짜·허용·제외 시간). 원문·슬랙 위치는 보이지 않는다.
            <section data-call-visit-times="" ref={visitSectionRef} className="flex flex-col gap-2">
              {hasTable ? (
                // 첨부 원본의 간격 — 안내 글은 머리 줄에 붙이고, 첫 날짜와는 날짜 사이와 같은 17px 를 둔다.
                <div className="flex flex-col gap-[17px]">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      {visitTitle}
                      <VisitTimeLegend />
                    </div>
                    {/* 요청에 적힌 정확한 색 */}
                    <p className="m-0 break-keep text-[12px] text-[#65758b]">{VISIT_TIME_SLOT_TEXT.guide}</p>
                  </div>
                  <VisitTimeSlotGrid days={board.days} value={visitAt} onPick={pickSlot} disabled={saving} />
                </div>
              ) : (
                visitTitle
              )}
              {visitNotice !== null ? (
                <p
                  className={`m-0 break-keep text-wedly-hint ${
                    visitNotice === CALL_VISIT_TIMES_TEXT.addressCheck ? "font-semibold text-wedly-red-ink" : "text-wedly-t2"
                  }`}
                >
                  {visitNotice}
                </p>
              ) : (
                visitItems.map((item) => (
                  <div key={item.id} className="flex flex-col gap-2 rounded-xl border border-wedly-bd bg-white px-3.5 py-3">
                    <span className="break-keep text-wedly-sub font-bold text-wedly-navy">{requestRegionHeading(item)}</span>
                    <NoticeTimeChips constraint={item.constraint} />
                  </div>
                ))
              )}
              {visitStaleNote !== null && <p className="m-0 break-keep text-wedly-hint text-wedly-t2">{visitStaleNote}</p>}
            </section>
          )}

          {mode === "attempt" && phase === "calling" && !connected && deadNumber !== undefined && onMarkDeadNumber !== undefined && (
            // 결과 고르기·저장·닫기 단추와 한 줄 이상 떨어뜨리고 윗선으로 갈라, 결과를 고르다 결번을 누르지 않게 한다
            <div className="flex flex-col items-start gap-1.5 border-b border-wedly-bd pb-4">
              <DeadNumberAction key={deadNumber.attemptId} view={deadNumber} onMark={onMarkDeadNumber} />
            </div>
          )}

          {mode === "attempt" && (
            <div className="flex flex-col gap-2">
              <span className="text-wedly-sub font-semibold text-wedly-navy">통화 결과 선택</span>
              <div role="group" aria-label="통화 결과" className="grid grid-cols-2 gap-1.5 min-[961px]:grid-cols-4">
                {PRIMARY_STAFF_RESULT_CHOICES.map((choice) => {
                  const on = pick === choice;
                  const isVisit = choice === VISIT_RESULT;
                  return (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={on}
                      disabled={saving}
                      onClick={() => {
                        setPick(choice);
                        setError("");
                      }}
                      className={`text-wedly-sub ${cn(
                        "h-9 rounded-xl border font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent disabled:opacity-50",
                        on
                          ? isVisit
                            ? "border-wedly-accent bg-wedly-accent text-white"
                            : "border-wedly-navy bg-wedly-navy text-white"
                          : isVisit
                            ? "border-wedly-bd-blue bg-white text-wedly-accent-ink hover:bg-wedly-bg-page"
                            : "border-wedly-bd bg-white text-wedly-t1 hover:border-wedly-bd-blue hover:bg-wedly-bg-page",
                      )}`}
                    >
                      {choice}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {pick === VISIT_RESULT && (
            <div className="rounded-xl border border-wedly-bd-blue bg-wedly-bg-blue px-3.5 py-2.5 text-wedly-hint text-wedly-navy">
              저장하면 1차 DB 진행상태가 <strong>방문접수</strong>로 바뀌고, ERP 통합 DB 관리에 자동 등록됩니다.{" "}
              <strong>#협업-하이브</strong> 알림도 함께 나갑니다.
            </div>
          )}

          {isVisit && (
            <label className="flex flex-col gap-1.5">
              <span className="text-wedly-sub font-semibold text-wedly-navy">
                주소지 <span className="font-normal text-wedly-muted">(고치면 통합 DB 관리·하이브 알림 주소도 함께 바뀝니다)</span>
              </span>
              <input
                type="text"
                value={getFieldValue("주소지")}
                onChange={(e) => setFieldValue("주소지", e.target.value)}
                maxLength={200}
                placeholder="사업장 주소 입력"
                className={INPUT_CLASS}
              />
            </label>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="text-wedly-sub font-semibold text-wedly-navy">통화 메모 (업체 히스토리에 함께 저장)</span>
            <textarea
              ref={memoRef}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              maxLength={500}
              placeholder="예: 화요일 오후 2시 사업장 방문 희망, 대표님 직접 통화 완료"
              className="min-h-[84px] w-full resize-y rounded-xl border border-wedly-bd bg-white px-3 py-2 text-wedly-sub text-wedly-t1 placeholder:text-wedly-muted focus:border-wedly-accent focus:outline-none focus:ring-2 focus:ring-wedly-accent"
            />
          </label>

          {showVisitAt && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={visitAtInputId} className="text-wedly-sub font-semibold text-wedly-navy">
                  방문일시 <span className={hasTable ? "text-[12px] text-[#65758b]" : "font-normal text-wedly-muted"}>{hasTable ? VISIT_TIME_SLOT_TEXT.editable : "(선택)"}</span>
                </label>
                {(visitAt !== "" || visitAtPartial) && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={clearVisitAt}
                    className="rounded text-wedly-hint text-wedly-muted hover:text-wedly-t1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent disabled:opacity-50"
                  >
                    지우기
                  </button>
                )}
              </div>
              <input
                id={visitAtInputId}
                ref={visitAtRef}
                type="datetime-local"
                value={visitAt}
                disabled={saving}
                onChange={(e) => {
                  setVisitAt(e.target.value);
                  setVisitConfirmed("");
                }}
                aria-describedby={hasTable ? visitAtHintId : undefined}
                className={`${INPUT_CLASS} tabular-nums`}
              />
              {hasTable && (
                <p
                  id={visitAtHintId}
                  data-visit-time-hint=""
                  aria-live="polite"
                  className={`m-0 break-keep text-[12px] ${
                    isVisitTimeWarning(visitStatus) ? "text-[#995209]" : "text-[#65758b]"
                  }`}
                >
                  {visitTimeHint(visitStatus)}
                </p>
              )}
            </div>
          )}

          {showFields && (
            <div className="flex flex-col gap-3 rounded-xl border border-wedly-bd-blue bg-wedly-bg-gray p-3.5">
              <div>
                <p className="text-wedly-sub font-semibold text-wedly-navy">
                  통합 DB 관리 등록에 필요한 필수 칸이 비어 있습니다
                </p>
                <p className="mt-0.5 text-wedly-hint text-wedly-t2">
                  여기서 채우면 1차 DB에도 함께 저장되고 통합 DB 관리로 바로 넘어갑니다.
                </p>
              </div>
              {shownFields.map((name) =>
                name === "사업자유형" ? (
                  <div key={name} className="flex flex-col gap-1.5">
                    <span className="text-wedly-hint font-semibold text-wedly-t2">사업자유형 (필수)</span>
                    <div className="grid grid-cols-1 gap-4 min-[961px]:grid-cols-2" role="group" aria-label="사업자유형">
                      {BUSINESS_TYPES.map((bt) => {
                        const on = getFieldValue(name) === bt;
                        return (
                          <button
                            key={bt}
                            type="button"
                            aria-pressed={on}
                            disabled={saving}
                            onClick={() => {
                              setFieldValue(name, bt);
                              setError("");
                            }}
                            className={`text-wedly-sub ${cn(
                              "h-9 rounded-xl border font-semibold transition-colors duration-150",
                              on
                                ? "border-wedly-navy bg-wedly-navy text-white"
                                : "border-wedly-bd bg-white text-wedly-t1 hover:border-wedly-bd-blue hover:bg-wedly-bg-page",
                            )}`}
                          >
                            {bt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <label key={name} className="flex flex-col gap-1">
                    <span className="text-wedly-hint font-semibold text-wedly-t2">{name} (필수)</span>
                    <input
                      type={name === "연락처" ? "tel" : "text"}
                      value={getFieldValue(name)}
                      onChange={(e) => setFieldValue(name, e.target.value)}
                      placeholder={name === "연락처" ? "010-0000-0000" : `${name} 입력`}
                      className={INPUT_CLASS}
                    />
                  </label>
                ),
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-wedly-sub font-semibold text-wedly-red-ink">
              {error}
            </p>
          )}
        </div>

        <div
          className={
            mode === "attempt"
              ? "flex flex-wrap items-center justify-end gap-2 border-t border-wedly-bd px-5 py-3"
              : "flex items-center justify-end gap-2 border-t border-wedly-bd px-5 py-3"
          }
        >
          {hasTable ? (
            // 남는 폭만 써서 단추를 밀지 않는다. 좁은 화면에서는 한 줄을 통째로 차지해 글자가 끊기지 않게 한다.
            <div className="flex min-w-0 flex-1 flex-col gap-1 break-keep max-[480px]:basis-full">
              <div data-visit-time-summary="" aria-live="polite">
                {visitAt !== "" ? (
                  <>
                    <span className="block text-[12px] font-medium text-[#65758b]">{VISIT_TIME_SLOT_TEXT.summaryLabel}</span>{" "}
                    <strong className="block text-[14px] font-bold tabular-nums text-[#2155bc] max-[551px]:text-[13px]">{formatVisitAt(visitAt)}</strong>
                  </>
                ) : isVisit ? (
                  <span className="text-[14px] font-bold text-[#2155bc] max-[551px]:text-[13px]">{VISIT_TIME_SLOT_TEXT.summaryEmpty}</span>
                ) : null}
              </div>
              {saveWaiting && <span className="text-wedly-hint text-wedly-t2">통화가 끝나면 저장할 수 있습니다</span>}
            </div>
          ) : (
            saveWaiting && <span className="mr-auto text-wedly-hint text-wedly-t2">통화가 끝나면 저장할 수 있습니다</span>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="h-9 cursor-pointer rounded-xl border border-wedly-bd bg-white px-4 text-wedly-sub font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray disabled:cursor-default disabled:opacity-50"
          >
            닫기
          </button>
          <button
            ref={saveRef}
            type="button"
            disabled={!pick || saving || saveWaiting}
            onClick={() => void handleSave()}
            className="h-9 cursor-pointer rounded-xl bg-wedly-accent px-4 text-wedly-sub font-semibold text-white transition-colors duration-150 hover:bg-wedly-navy disabled:cursor-default disabled:opacity-50"
          >
            {saving ? "저장 중…" : pick === VISIT_RESULT ? "방문접수 저장" : "결과 저장"}
          </button>
        </div>
      </div>
    </div>
    {confirmAsk !== null && (
      <VisitTimeConfirmModal
        visitAt={confirmAsk.visitAt}
        status={confirmAsk.status}
        onBack={handleConfirmBack}
        onAccept={handleConfirmAccept}
      />
    )}
    </>
  );
}
