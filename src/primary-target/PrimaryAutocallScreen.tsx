"use client";

// 컨설턴트 앱(리플로) 「1차 DB 오토콜」 전용 화면 — ERP `/primary-db` 오토콜 필터에 맞는 1차 DB 만 쪽 단위로 표시하고,
// 자동 발신·방문접수(통합 DB 관리 등록 + #협업-하이브 알림)·콜 통계 대시보드를 제공한다.
// 공용 꾸러미 판: 부를 주소(endpoints)·앱만 아는 조각(slots)·켜고 끄는 기능(features)·앱마다 다른 글자(texts)는 앱 껍데기가 넘긴다(endpoints.ts).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Download,
  ExternalLink,
  History,
  MapPin,
  PhoneCall,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
} from "lucide-react";
import { AutocallRedialDialog, REDIAL_BUTTON_LABEL } from "../screen/AutocallRedialDialog";
import { AutocallRoundDialog } from "../screen/AutocallRoundDialog";
import { listCaption } from "../screen/autocall-view";
import { DEAD_NUMBER_RESULT, deadNumberErrorText, deadNumberSavedText, deadNumberViewOf } from "../screen/dead-number";
import { DeadNumberAction } from "../screen/DeadNumberAction";
import { onAutocallResultEdited } from "../screen/result-edited";
import type { Reply, RoundRestart } from "../screen/use-autocall";
import { cn } from "../ui/cn";
import { keepNumbers } from "../ui/keep-numbers";
import {
  resolvePrimaryTargetTexts,
  type PrimaryTargetEndpoints,
  type PrimaryTargetFeatures,
  type PrimaryTargetSlots,
  type PrimaryTargetTexts,
} from "./endpoints";
import HistoryMismatchModal from "./HistoryMismatchModal";
import { OnlineSourceBadge } from "./OnlineSource";
import PrimaryCallStatsPanel from "./PrimaryCallStatsPanel";
import BlockedNumbersPanel from "./BlockedNumbersPanel";
import { BLOCKED_TAB_LABEL, blockedCountBadge } from "./blocked-view";
import { buildCallVisitTimesView } from "./call-visit-times";
import {
  buildDialResultToast,
  dialEndCallMode,
  dialPrimaryButton,
  dialStage,
  type DialView,
  type DialWorkspaceContext,
} from "./dial-context";
import PrimaryDetailDrawer from "./PrimaryDetailDrawer";
import PrimaryFilterSummaryCard from "./PrimaryFilterSummaryCard";
import PrimaryResultModal, { type ResultDraft, type ResultSubmitReply } from "./PrimaryResultModal";
import SlackTimeNoticeModal from "./SlackTimeNoticeModal";
import TimeNoticeControls from "./TimeNoticeControls";
import {
  NOTICE_SEEN_STORAGE_KEY,
  PRIMARY_DISABLED_START_MESSAGE,
  PRIMARY_DISABLED_STOP_MESSAGE,
  USER_STOP_STORAGE_KEY,
  assignedDbSignature,
  autoContinueFromState,
  awaitingResult,
  buildAttemptResultToast,
  buildRegionBadge,
  callWindowTarget,
  clearBusyIfMine,
  stoppedForAttempt,
  buildDirectVisitToast,
  buildLiveBannerCopy,
  liveBannerOnline,
  buildSummarySubtitles,
  controlBarAction,
  countText,
  formatPageRange,
  forgetSavedCallDraft,
  formatTodayCallLine,
  isBlankCallDraft,
  isPrimaryDisabled,
  isSlackRegionOn,
  listFooterNote,
  nextCallStep,
  orderSkipLabel,
  pickEscapeLayer,
  progressStatusDotClass,
  recordCallDraft,
  regionSignature,
  regionSignatureChanged,
  primaryDateColumn,
  SHEET_FIRST_AT_UNKNOWN,
  shouldDialNext,
  shouldHoldResultAutoOpen,
  shouldNotifyPrimaryDisabled,
  startFailureMessage,
  stopReasonText,
  userStopMarker,
  todayVisitCount,
  type NextWait,
} from "./primary-autocall-view";
import { canOfferRedial, startBlockedReason, type RedialOffer } from "./redial-view";
import { createRoundDoneWatch, holdRound, judgeRoundDoneStop, type RoundSummary } from "./round-done";
import type { ScheduleValidator } from "./schedule-validation";
import { NO_SKIP_TEXT, SKIP_LIST_CLASS, buildSkipFold, skipButtonLabel, skipRowClass } from "./skip-fold";
import type {
  EngineState,
  ExternalPrimaryRow,
  ExternalPrimaryRowDetail,
  ExternalPrimaryRowsData,
} from "./types";
import { useDialSlot } from "./use-dial-slot";
import type { ResultSubmitPayload } from "./use-result-form";
import { useScheduleValidator } from "./use-schedule-validator";
import { useCallVisitTimes, useMatchedNoticeItemIds, useTimeNotice } from "./use-time-notice";

const PAGE_SIZE = 50;
const SEARCH_MAX_LENGTH = 50;

export interface PrimaryAutocallScreenProps {
  userName: string;
  partner: string;
  isSuper: boolean;
  isExclusive: boolean;
  /** 최고 관리자에게 보이는 ERP 링크의 앞부분(`https://…`). 비면 그 링크들을 그리지 않는다. */
  erpBaseUrl: string;
  /** 부를 통로 주소 묶음 — 모듈 상수로 넘긴다(첫 그리기 때 한 번 붙잡는다). */
  endpoints: PrimaryTargetEndpoints;
  /** 앱만 아는 조각을 끼워 넣는 자리(고르기 칸·접근 권한 창). */
  slots?: PrimaryTargetSlots;
  /** 앱마다 켜고 끄는 기능 — 안 주면 모두 켠다. */
  features?: PrimaryTargetFeatures;
  /** 앱마다 다른 글자(담당자 기본 이름·연동 꺼짐 안내) — 안 주면 일루아 글자 그대로. */
  texts?: PrimaryTargetTexts;
}

interface ToastState {
  message: string;
  action?: { label: string; onClick: () => void };
}

function formatCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** 아직 못 읽은 숫자 카드의 아래 글 — 「0건」이나 「없음」으로 보이지 않게 한다. */
function notReadText(error: string): string {
  return error ? "불러오지 못했습니다" : "불러오는 중입니다";
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
}

// 사람이 멈춘 통화 기록(브라우저 저장). 사생활 보호 창 등에서 막혀도 화면은 그대로 돈다 — 그때는 이 탭 안에서만 멈춤을 지킨다.
function readUserStop(): string | null {
  try {
    return window.localStorage.getItem(USER_STOP_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeUserStop(attemptId: string | null | undefined): void {
  const marker = userStopMarker(attemptId);
  if (!marker) return;
  try {
    window.localStorage.setItem(USER_STOP_STORAGE_KEY, marker);
  } catch {
    // 저장이 막혀도 이 탭의 멈춤(userStoppedRef)은 그대로 지킨다.
  }
}

function clearUserStop(): void {
  try {
    window.localStorage.removeItem(USER_STOP_STORAGE_KEY);
  } catch {
    // 지우지 못해도 다른 통화 번호와는 맞지 않아 이어 걸기를 막지 않는다.
  }
}

/** 목록은 줄 어디를 눌러도 상세가 열린다(승인 시안). 줄 안의 단추를 눌렀거나 글자를 끌어 고르는 중(번호 복사)이면 열지 않는다. */
function isRowOpenClick(target: EventTarget): boolean {
  if (target instanceof Element && target.closest("button, a, input, select, textarea")) return false;
  return !window.getSelection()?.toString();
}

export default function PrimaryAutocallScreen({
  userName,
  partner,
  isSuper,
  isExclusive,
  erpBaseUrl,
  endpoints: endpointsProp,
  slots,
  features,
  texts: textsProp,
}: PrimaryAutocallScreenProps) {
  // 주소 묶음은 첫 그리기 때 한 번만 붙잡는다 — 요청 함수(useCallback)가 매 그리기마다 새로 만들어져 목록을 다시 읽는 일이 없게.
  const [endpoints] = useState(endpointsProp);
  // 기능 끄고 켜기 — 안 준 것(undefined)은 켠 것으로 본다.
  const devicePairingOn = features?.devicePairing !== false;
  const appDownloadOn = features?.appDownload !== false;
  const erpFilterLinkOn = features?.erpFilterLink !== false;
  // 접근 권한 창은 앱이 창을 넘겼을 때만 연다.
  const accessManage = slots?.accessManage;
  // 앱마다 다른 글자 — 안 준 것은 일루아 글자 그대로.
  const texts = resolvePrimaryTargetTexts(textsProp);
  // ERP 새 「전화하기」 화면 — 넘긴 앱만 본문과 통화 창 자리에 이 부품을 그린다(없으면 지금 화면 그대로).
  const DialWorkspace = slots?.DialWorkspace;
  const dialSlot = useDialSlot(endpoints, PAGE_SIZE);
  const [rowsData, setRowsData] = useState<ExternalPrimaryRowsData | null>(null);
  const [rowsLoading, setRowsLoading] = useState(true);
  const [rowsError, setRowsError] = useState("");

  const [engine, setEngine] = useState<EngineState | null>(null);
  const [engineError, setEngineError] = useState("");
  const [busyAction, setBusyAction] = useState<"" | "start" | "stop" | "round" | "pair" | "unlink">("");

  const [activeTab, setActiveTab] = useState<"list" | "stats" | "blocked">("list");
  const [statsOpened, setStatsOpened] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [nextWait, setNextWait] = useState<NextWait>(null);
  // 결과를 저장한 뒤 다음 번호 걸기로 넘어가기 전까지 — 그 틈에도 단추는 「오토콜 멈춤」.
  const [preparingNext, setPreparingNext] = useState(false);
  // 이어 걸기 의도(wasRunningRef)를 제어 막대 단추가 볼 수 있게 함께 둔다.
  const [autoContinuing, setAutoContinuing] = useState(false);
  const [highlightedRowId, setHighlightedRowId] = useState<string | null>(null);

  const [drawerRowId, setDrawerRowId] = useState<string | null>(null);
  const [drawerReloadToken, setDrawerReloadToken] = useState(0);
  const [directVisitRow, setDirectVisitRow] = useState<ExternalPrimaryRow | null>(null);
  const [dismissedPendingId, setDismissedPendingId] = useState<string | null>(null);
  // 통화 창 하나 — 통화 중에 닫은 통화 번호, 창이 가리키는 업체의 한 건 상세, 상세를 끝내 못 읽은 시도 번호.
  const [dismissedCallId, setDismissedCallId] = useState<string | null>(null);
  const [windowDetail, setWindowDetail] = useState<ExternalPrimaryRowDetail | null>(null);
  const [windowLoadFailedId, setWindowLoadFailedId] = useState<string | null>(null);
  // 통화 창을 닫아 두었을 때 통화 띠의 온라인 표시에만 쓰는 한 건 — 업체 번호가 같을 때만 쓴다.
  const [bannerRow, setBannerRow] = useState<ExternalPrimaryRowDetail | null>(null);
  const [pairingInfo, setPairingInfo] = useState<{ code: string; expiresAt: string } | null>(null);
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [todayModalOpen, setTodayModalOpen] = useState(false);
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  // 통화 창에서 적던 결과·메모·방문일시·필수 칸 — 시도 번호별로 최대 5개까지 기억한다(결과 대기 a1 위에 새 통화 a2 창이 떠도 a1 내용이 남는다).
  const callDraftRef = useRef<Map<string, ResultDraft>>(new Map());
  // 결과 저장에 성공한 시도 번호(최대 20개) — 저장 중에 더 쳐서 알림이 늦게 와도 지운 기억이 되살아나지 않게 무시한다.
  const savedAttemptIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);
  // 0.9.2 울리는 중 결번 저장을 보내는 중인 시도 번호 — 같은 시도에 두 번 보내지 않는다(통화 창·상태 띠 단추가 같이 쓴다)
  const deadNumberSendingRef = useRef<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const nextWaitRef = useRef<NextWait>(null);
  const nextWaitTimerRef = useRef<number | null>(null);
  const dialNowRef = useRef<(savedAttemptId: string | null) => Promise<void>>(async () => {});
  const askNoticeThenDialRef = useRef<(savedAttemptId: string | null) => void>(() => {});
  const dialNextRef = useRef<(enabledNow: boolean, savedAttemptId: string | null) => void>(() => {});
  const wasRunningRef = useRef(false);
  const mountedRef = useRef(true);
  const rowsSeqRef = useRef(0);
  const loudSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const userStoppedRef = useRef(false);
  // 결과 저장 뒤 다음 번호를 거는 요청이 가는 중 — 그 사이 누른 멈춤은 실행이 막 생길 수 있어 실패를 그대로 알린다.
  const autoStartInFlightRef = useRef(false);
  const engineRef = useRef<EngineState | null>(null);
  // 엔진 상태 읽기 순번 — 보낸 순번(engineSeqRef)과 마지막으로 반영한 순번(engineAppliedSeqRef). 늦게 온 옛 응답을 버린다.
  const engineSeqRef = useRef(0);
  const engineAppliedSeqRef = useRef(0);
  // 마지막으로 그린 「통화 중」(시간 안내 미루기 기준) — 상태를 읽은 직후에도 결과 창·멈추는 중을 놓치지 않게 함께 본다
  const noticeCallActiveRef = useRef(false);
  const pageRef = useRef(1);
  const queryRef = useRef("");
  const prevEngineSigRef = useRef("");
  // 슬랙 활성 지역 묶음의 앞 값(null = 아직 모름) — 바뀐 순간에만 목록을 다시 읽는다.
  const prevRegionSigRef = useRef<string | null>(null);
  // NO.1062 지정 DB 의 앞 값(null = 아직 모름) — 바뀐 순간에만 목록을 1쪽부터 다시 읽는다.
  const prevDbSigRef = useRef<string | null>(null);
  const pairingActiveRef = useRef(false);
  // 시안: 통화 결과 창은 목록 화면일 때만 저절로 연다 — 새 결과 대기가 처음 보인 순간의 화면으로 정한다.
  const activeTabRef = useRef<"list" | "stats" | "blocked">("list");
  const seenPendingIdRef = useRef<string | null>(null);
  // 연동이 켜짐→꺼짐으로 바뀐 순간을 알기 위한 앞 값(null = 아직 모름)
  const prevPrimaryEnabledRef = useRef<boolean | null>(null);
  const filterEnabledRef = useRef<boolean | undefined>(undefined);

  // NO.981 슬랙 섭외 요청의 지역·시간 안내 — 언제 띄우고 미룰지는 slack-time-notice.ts, 저장 전 검사는 schedule-validation.ts.
  const { store: timeNotice, view: timeNoticeView } = useTimeNotice({
    storageKey: NOTICE_SEEN_STORAGE_KEY,
    sendAck: endpoints.engineNoticeAck
      ? (sig) => {
          if (!endpoints.engineNoticeAck) return Promise.resolve(false);
          return fetch(endpoints.engineNoticeAck, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sig }),
          }).catch(() => false);
        }
      : undefined,
  });
  const { validateSchedule, warning: scheduleWarning, onEdit: onScheduleEdit, onForceSave: onScheduleForceSave } =
    useScheduleValidator(endpoints.scheduleCheck);
  // 한 바퀴 끝 알림 창 — 창을 연 때의 요약을 붙들고(roundSnap), 다시 걸기가 성공할 때마다 번호를 올려 「빠지는 번호」 접기를 닫는다.
  const [roundSnap, setRoundSnap] = useState<RoundSummary | null>(null);
  // NO.1090 「오늘 건 번호도 처음부터 다시 걸기」 확인 창 — 창을 연 때의 건수를 붙든다
  const [redialSnap, setRedialSnap] = useState<RedialOffer | null>(null);
  const [restartSeq, setRestartSeq] = useState(0);
  const [skipOpen, setSkipOpen] = useState(false);
  // 번호가 바뀌면 그리는 중에 바로 닫는다(효과로 하면 한 번 열린 채 그려진다) — 공용 막대와 같은 방식.
  const [seenRestartSeq, setSeenRestartSeq] = useState(0);
  if (seenRestartSeq !== restartSeq) {
    setSeenRestartSeq(restartSeq);
    setSkipOpen(false);
  }
  const roundWatchRef = useRef(createRoundDoneWatch());

  const showToast = useCallback((message: string, action?: { label: string; onClick: () => void }) => {
    setToast({ message, action });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), action ? 8000 : 5000);
  }, []);

  const flashRow = useCallback((entryId: string) => {
    setHighlightedRowId(entryId);
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedRowId(null), 3000);
  }, []);

  const updateNextWait = useCallback((value: NextWait) => {
    nextWaitRef.current = value;
    setNextWait(value);
  }, []);

  const cancelNextWait = useCallback(() => {
    if (nextWaitTimerRef.current !== null) {
      window.clearInterval(nextWaitTimerRef.current);
      nextWaitTimerRef.current = null;
    }
    updateNextWait(null);
  }, [updateNextWait]);

  // 이어 걸기 의도는 ref 와 상태를 늘 함께 바꾼다.
  const setAutoContinue = useCallback((on: boolean) => {
    wasRunningRef.current = on;
    setAutoContinuing(on);
  }, []);

  useEffect(() => {
    pairingActiveRef.current = pairingInfo !== null;
  }, [pairingInfo]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  // 목록 조회 — 지금 보는 쪽·검색어에 맞고, 이미 보인 것보다 나중에 보낸 요청의 응답만 쓴다.
  // 뒤에서 도는 조용한 새로고침이 사람이 누른 쪽 넘김을 밀어내거나 「불러오는 중」을 붙잡지 않게 한다.
  const fetchRows = useCallback(
    async (opts?: { silent?: boolean; page?: number; q?: string }): Promise<boolean> => {
      const silent = opts?.silent ?? false;
      const targetPage = opts?.page ?? pageRef.current;
      const targetQ = opts?.q ?? queryRef.current;
      const seq = ++rowsSeqRef.current;
      if (!silent) {
        loudSeqRef.current = seq;
        setRowsLoading(true);
      }
      const isCurrent = () =>
        mountedRef.current &&
        seq > appliedSeqRef.current &&
        targetPage === pageRef.current &&
        targetQ === queryRef.current;
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          size: String(PAGE_SIZE),
        });
        if (targetQ) params.set("q", targetQ);
        const res = await fetch(`${endpoints.rows}?${params.toString()}`, { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (!isCurrent()) return false;
        if (!res.ok || !json?.success || !json.data) {
          setRowsError(json?.error?.message || "1차 DB 목록을 불러오지 못했습니다.");
          return false;
        }
        const next = json.data as ExternalPrimaryRowsData;
        appliedSeqRef.current = seq;
        filterEnabledRef.current = next.filterSummary?.enabled;
        setRowsData(next);
        pageRef.current = next.page.number;
        setPageNumber(next.page.number);
        setRowsError("");
        return true;
      } catch {
        if (isCurrent()) {
          setRowsError("연결이 끊겨 1차 DB 목록을 불러오지 못했습니다. 인터넷을 확인한 뒤 다시 눌러 주세요.");
        }
        return false;
      } finally {
        if (mountedRef.current && seq === loudSeqRef.current) setRowsLoading(false);
      }
    },
    [endpoints],
  );

  // 오토콜 엔진 상태 조회
  const fetchEngineState = useCallback(async (): Promise<EngineState | null> => {
    const seq = ++engineSeqRef.current;
    try {
      const res = await fetch(endpoints.engineState, { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!mountedRef.current) return null;
      // 더 나중에 보낸 읽기가 이미 반영됐으면 늦게 온 옛 응답은 버리고 반영된 최신 상태를 돌려준다 —
      // 결과 고침 알림(NO.975)으로 바로 읽은 새 합계를 그 전에 떠난 정기 읽기가 덮지 않게.
      if (seq < engineAppliedSeqRef.current) return engineRef.current;
      if (!res.ok || !json?.success || !json.data) {
        setEngineError(json?.error?.message || "오토콜 상태를 확인하지 못했습니다.");
        return null;
      }
      const next = json.data as EngineState;
      engineAppliedSeqRef.current = seq;

      // 콜 통계 화면을 보는 중에 생긴 결과 대기는 창을 띄우지 않고 띠의 「통화 결과 입력」으로 연다.
      const nextPendingId = awaitingResult(next)?.id ?? null;
      if (shouldHoldResultAutoOpen(seenPendingIdRef.current, nextPendingId, activeTabRef.current)) {
        setDismissedPendingId(nextPendingId);
      }
      seenPendingIdRef.current = nextPendingId;

      // 오토콜이 돌던 중에 ERP 에서 연동을 끄면 이어 걸기를 멈추고 한 번 알린다.
      const nextPrimaryEnabled = next.primary ? next.primary.enabled : null;
      const prevRun = engineRef.current?.run;
      const wasActive =
        wasRunningRef.current ||
        nextWaitRef.current !== null ||
        Boolean(prevRun && prevRun.status !== "stopped");
      if (shouldNotifyPrimaryDisabled(prevPrimaryEnabledRef.current, nextPrimaryEnabled, wasActive)) {
        setAutoContinue(false);
        showToast(PRIMARY_DISABLED_STOP_MESSAGE);
      }
      prevPrimaryEnabledRef.current = nextPrimaryEnabled;

      setEngine(next);
      engineRef.current = next;
      setEngineError("");
      // 슬랙 섭외 요청의 지역·시간 안내 — 읽을 때마다 넘긴다(연동이 꺼졌거나 옛 ERP 면 값이 없다).
      // 처음 읽기·새로 고침 직후엔 화면이 아직 「통화 중」을 알리기 전이라, 방금 읽은 상태로 먼저 알려 통화 위에 창이 뜨지 않게 한다.
      timeNotice.reportCallState(
        noticeCallActiveRef.current || Boolean(next.current) || Boolean(next.pendingResult),
        next.current?.id ?? next.pendingResult?.id ?? "",
      );
      timeNotice.receive(next.primary?.slackSchedule, next.primary?.slackNoticeAck);

      // 서버 설정이 꺼지면 대기 중인 다음 발신을 즉시 중단한다.
      if (next.primary && (!next.primary.enabled || !next.primary.autoContinue)) {
        cancelNextWait();
      }

      // 사람이 「오토콜 멈춤」을 누른 뒤에는 늦게 온 상태가 이어 걸기를 되살리지 않는다.
      // 새로 고침·같은 브라우저의 다른 탭에서 그 통화를 멈췄으면(브라우저 기록) 이 화면도 이어 걸기를 끈다.
      const autoStep = autoContinueFromState(next, userStoppedRef.current, readUserStop());
      if (autoStep === "revive") {
        setAutoContinue(true);
      } else if (autoStep === "stop") {
        // 이 탭의 「사람이 멈춤」(userStoppedRef)은 켜지 않는다 — 켜 두면 다른 탭에서 다시 시작해도 이 탭이 끝까지 되살리지 않는다.
        // 이어 걸기만 끄면 결과를 저장해도 다음 번호가 걸리지 않고, 누군가 다시 시작하면 다음 상태 읽기에서 되살아난다.
        if (nextWaitRef.current !== null) cancelNextWait();
        if (wasRunningRef.current) setAutoContinue(false);
      }
      if (next.device && pairingActiveRef.current) {
        pairingActiveRef.current = false;
        setPairingInfo(null);
        showToast("업무폰 연결이 완료됐습니다.");
      }

      // 통화 업체나 실행 상태가 실제로 바뀐 순간에만 목록을 조용히 다시 읽는다.
      const sig = `${next.run?.status ?? ""}|${next.current?.id ?? ""}|${next.pendingResult?.id ?? ""}`;
      if (prevEngineSigRef.current && prevEngineSigRef.current !== sig) {
        void fetchRows({ silent: true });
      }
      prevEngineSigRef.current = sig;

      // 슬랙에서 활성 지역이 바뀌면 새로 고침 없이 이 읽기에서 목록(「다른 지역」 줄)을 조용히 다시 읽는다. 첫 읽기·옛 응답은 읽지 않는다.
      const regionSig = regionSignature(next);
      if (regionSignatureChanged(prevRegionSigRef.current, regionSig)) {
        void fetchRows({ silent: true });
      }
      if (regionSig !== null) prevRegionSigRef.current = regionSig;

      // NO.1062 쓰는 DB 가 바뀌면 30초 새로고침을 기다리지 않고 새 DB 목록을 1쪽부터 읽는다 — 옛 DB 줄을 눌러 막히지 않게.
      const dbSig = assignedDbSignature(next);
      if (regionSignatureChanged(prevDbSigRef.current, dbSig)) {
        pageRef.current = 1;
        setPageNumber(1);
        void fetchRows({ silent: true, page: 1 });
      }
      if (dbSig !== null) prevDbSigRef.current = dbSig;
      return next;
    } catch {
      // 더 나중 읽기가 이미 반영됐으면 옛 읽기의 끊김은 알리지 않는다.
      if (mountedRef.current && seq >= engineAppliedSeqRef.current) {
        setEngineError("연결이 끊겨 오토콜 상태를 확인하지 못했습니다.");
      }
      return null;
    }
  }, [cancelNextWait, endpoints, fetchRows, setAutoContinue, showToast, timeNotice]);

  // 검색어 400ms 디바운스 → 1쪽부터 서버 재조회
  useEffect(() => {
    const trimmed = searchInput.trim().slice(0, SEARCH_MAX_LENGTH);
    if (trimmed === queryRef.current) return;
    const timer = window.setTimeout(() => {
      queryRef.current = trimmed;
      pageRef.current = 1;
      setQuery(trimmed);
      setPageNumber(1);
      void fetchRows({ silent: false, page: 1, q: trimmed });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [searchInput, fetchRows]);

  // 초기 로드 + 화면 표시 상태 기준 30초 자동 동기화
  useEffect(() => {
    mountedRef.current = true;
    const initial = window.setTimeout(() => {
      void fetchRows({ silent: false, page: 1, q: "" });
    }, 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchRows({ silent: true });
      }
    }, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchRows({ silent: true });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mountedRef.current = false;
      window.clearTimeout(initial);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      cancelNextWait();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    };
  }, [fetchRows, cancelNextWait]);

  // 오토콜 상태 폴링 (겹치지 않는 setTimeout 사슬)
  useEffect(() => {
    let active = true;
    let timer: number | null = null;
    const loop = async () => {
      const st = await fetchEngineState();
      if (!active) return;
      const fast = Boolean(st?.run || st?.current || st?.pendingResult || pairingActiveRef.current);
      timer = window.setTimeout(() => void loop(), fast ? 2000 : 5000);
    };
    void loop();
    return () => {
      active = false;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [fetchEngineState]);

  // 녹음 목록에서 결과를 고쳐 저장하면(NO.975) 오늘 합계(엔진 상태)와 목록을 다음 읽기를 기다리지 않고 바로 다시 읽는다.
  useEffect(
    () =>
      onAutocallResultEdited(() => {
        void fetchEngineState();
        void fetchRows({ silent: true });
      }),
    [fetchEngineState, fetchRows],
  );

  // 시안: 통화 중에는 띠의 제목·아래 글만 보이고, 통화가 끝난 뒤에야 「통화 결과 입력」이 나온다.
  const awaitingPending = awaitingResult(engine);

  // 시안: Esc 는 맨 위에 떠 있는 창 하나만 닫는다(보이는 맨 위 창부터 — 이 파일에서 나중에 그린 창이 위 → 상세 패널 차례. 한 바퀴 끝 창도 그린 자리대로 페어링 창 아래·방문접수 창 위. pickEscapeLayer 순서를 그리는 순서와 맞춰 둔다).
  const roundDialogOpen = roundSnap !== null;
  const redialDialogOpen = redialSnap !== null;
  const directVisitOpen = directVisitRow !== null;
  const pairingOpen = pairingInfo !== null;
  const deviceOpen = deviceModalOpen && Boolean(engine?.device);
  const accessOpen = accessModalOpen && isSuper && accessManage !== undefined;
  const drawerOpen = drawerRowId !== null;
  // 통화 창 하나 — 전화를 거는 순간(통화 단계)부터 결과 저장(결과 단계)까지 같은 시도 번호의 한 창이다.
  // 통화 단계는 작은 창이 떠 있거나 콜 통계 탭이면 겹쳐 띄우지 않고, 결과 단계는 탭·작은 창과 상관없이 뜬다.
  // 새 「전화하기」 화면의 가운데 칸은 닫기가 없고 다른 창에 가려지지 않는다 — 저장을 끝낸 시도만 뺀다.
  const windowTarget = callWindowTarget(engine, DialWorkspace ? { dismissedCallId: null, dismissedPendingId: dialSlot.savedResultId, activeTab: "list", otherModalOpen: false } : {
    dismissedCallId,
    dismissedPendingId,
    activeTab,
    otherModalOpen: directVisitOpen || pairingOpen || deviceOpen || todayModalOpen || accessOpen,
  });
  const windowId = windowTarget?.id ?? null;
  const windowEntryId = windowTarget?.entryId ?? null;
  const windowPhase = windowTarget?.phase ?? null;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      const layer = pickEscapeLayer({
        redial: redialDialogOpen,
        roundDone: roundDialogOpen,
        result: windowPhase === "result" && !DialWorkspace,
        calling: windowPhase === "calling" && !DialWorkspace,
        directVisit: directVisitOpen,
        pairing: pairingOpen,
        device: deviceOpen,
        today: todayModalOpen,
        access: accessOpen,
        drawer: drawerOpen,
      });
      if (!layer) return;
      // 한 바퀴 끝 창이 맨 위로 뽑히면 공용 창(Modal)이 스스로 닫는다 — 여기서 아래 창을 닫거나 키를 가로채지 않는다(위에 페어링·업무폰·오늘 통화·접근 권한 창이 있으면 그 창이 먼저 뽑힌다).
      if (layer === "roundDone") return;
      // 다시 걸기 확인 창도 공용 창(Modal)이라 같은 까닭으로 둔다
      if (layer === "redial") return;
      e.preventDefault();
      if (layer === "result") setDismissedPendingId(windowId);
      else if (layer === "calling") setDismissedCallId(windowId);
      else if (layer === "directVisit") setDirectVisitRow(null);
      else if (layer === "pairing") setPairingInfo(null);
      else if (layer === "device") setDeviceModalOpen(false);
      else if (layer === "today") setTodayModalOpen(false);
      else if (layer === "access") setAccessModalOpen(false);
      else setDrawerRowId(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [DialWorkspace, windowId, windowPhase, directVisitOpen, pairingOpen, deviceOpen, todayModalOpen, accessOpen, redialDialogOpen, drawerOpen, roundDialogOpen]);

  // 창이 가리키는 업체의 한 건 상세를 읽어 번호·대표자명·주소·사업자유형을 채운다 — 창이 뜰 때와 통화에서 결과로 넘어갈 때 다시 읽고,
  // 잠깐 끊겨도 두 번 더 묻고, 끝내 못 읽으면 그렇다고 보인다.
  useEffect(() => {
    if (!windowEntryId || !windowId) return;
    const attemptId = windowId;
    let alive = true;
    let timer: number | null = null;
    const load = (triesLeft: number) => {
      fetch(endpoints.row(windowEntryId), { cache: "no-store" })
        .then((r) => r.json().catch(() => null))
        .then((json) => {
          if (!alive) return;
          if (json?.success && json.data) {
            setWindowDetail(json.data as ExternalPrimaryRowDetail);
            return;
          }
          throw new Error("detail");
        })
        .catch(() => {
          if (!alive) return;
          if (triesLeft > 0) timer = window.setTimeout(() => load(triesLeft - 1), 1500);
          else setWindowLoadFailedId(attemptId);
        });
    };
    load(2);
    return () => {
      alive = false;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [endpoints, windowId, windowEntryId, windowPhase]);

  // 띠에 이름이 적힌 업체 한 건 — 읽어 둔 상세 → 지금 쪽 목록 → 다음 업체 → 띠용으로 따로 읽은 것. 업체 번호가 같은 것만 쓴다.
  const onlineRowOf = (entryId: string) =>
    [windowDetail, ...(rowsData?.rows ?? []), rowsData?.next, bannerRow].find((r) => r?.id === entryId);
  const liveEntryId = engine?.pendingResult?.entryId ?? engine?.current?.entryId ?? null;
  // 통화 창을 닫아 두었고 그 업체가 지금 쪽 목록에도 없으면(검색·다른 쪽) 한 번만 따로 읽는다. 창이 떠 있으면 위에서 읽고, 띠가 없는 탭에서는 읽지 않는다.
  const bannerRowNeededId =
    activeTab === "list" && liveEntryId && rowsData && liveEntryId !== windowEntryId && !onlineRowOf(liveEntryId)
      ? liveEntryId
      : null;
  useEffect(() => {
    if (!bannerRowNeededId) return;
    let alive = true;
    fetch(endpoints.row(bannerRowNeededId), { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (alive && json?.success && json.data) setBannerRow(json.data as ExternalPrimaryRowDetail);
      })
      .catch(() => undefined); // 표시만 빠질 뿐이라 조용히 둔다 — 통화와 결과 저장은 그대로다
    return () => {
      alive = false;
    };
  }, [endpoints, bannerRowNeededId]);

  const goToPage = (nextPage: number) => {
    const totalPages = rowsData?.page.pages ?? 1;
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    // 화면에 보이는 쪽도 함께 본다 — 앞선 쪽 넘김이 실패하면 pageRef 만 앞서 있어, 같은 단추가 다시 먹어야 한다.
    if (clamped === pageRef.current && clamped === rowsData?.page.number) return;
    pageRef.current = clamped;
    setPageNumber(clamped);
    void fetchRows({ silent: false, page: clamped });
  };

  // 오토콜 시작 — auto 는 결과 저장 뒤 다음 업체를 저절로 거는 경우
  const handleStartAutocall = useCallback(async (auto = false, savedAttemptId: string | null = null) => {
    cancelNextWait();
    // 사람이 멈춘 뒤 저절로 거는 요청이 실행을 만들었을 수 있으면 바로 멈추고, 멈추지 못했으면 다시 누르라고 알린다.
    const stopRightAfterStart = async () => {
      const stopRes = await fetch(endpoints.engineStop, { method: "POST" }).catch(() => null);
      const stopJson = stopRes ? await stopRes.json().catch(() => null) : null;
      if (!stopRes?.ok || !stopJson?.success) {
        showToast("막 시작된 오토콜을 멈추지 못했을 수 있습니다. 「오토콜 멈춤」을 한 번 더 눌러 주세요.");
      }
      await fetchEngineState();
    };
    // 시안: ERP 에서 연동이 꺼져 있으면 걸지 않고 알린다(자동으로 넘어가던 중이면 멈췄다고 알린다).
    if (isPrimaryDisabled(engineRef.current, filterEnabledRef.current)) {
      if (auto) setAutoContinue(false);
      showToast(auto ? PRIMARY_DISABLED_STOP_MESSAGE : PRIMARY_DISABLED_START_MESSAGE);
      return false;
    }
    setBusyAction("start");
    try {
      let res: Response;
      let json: { success?: boolean; error?: { code?: string; message?: string } } | null;
      try {
        res = await fetch(endpoints.engineRuns, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        json = await res.json().catch(() => null);
      } catch {
        if (auto && userStoppedRef.current) {
          await stopRightAfterStart();
          return false;
        }
        showToast("연결이 끊겨 오토콜을 시작하지 못했습니다. 인터넷을 확인한 뒤 다시 눌러 주세요.");
        return false;
      }
      if (!res.ok || !json?.success) {
        // 저절로 거는 요청이 실패로 돌아와도(중계 시간 초과 등) ERP 는 실행을 만들었을 수 있다 — 그사이 멈췄으면 한 번 더 멈춘다.
        if (auto && userStoppedRef.current) {
          await stopRightAfterStart();
          return false;
        }
        const code: string | undefined = json?.error?.code;
        if (auto && code === "EXTERNAL_PRIMARY_DISABLED") setAutoContinue(false);
        showToast(startFailureMessage(code, json?.error?.message, auto));
        return false;
      }
      // 결과 저장 뒤 저절로 거는 요청이 가는 사이 사람이 「오토콜 멈춤」을 눌렀으면, 그 멈춤이 실행보다 먼저 ERP 에 닿아
      // 멈출 것이 없었을 수 있다 — 막 시작된 실행을 바로 멈춰 사람이 멈춘 뒤 번호가 걸리지 않게 한다.
      // 같은 브라우저의 다른 탭에서 방금 저장한 통화를 멈춘 기록이 그사이 생겼어도 같다.
      if (auto && (userStoppedRef.current || stoppedForAttempt(readUserStop(), savedAttemptId))) {
        setAutoContinue(false);
        await stopRightAfterStart();
        return false;
      }
      clearUserStop();
      timeNotice.arm();
      userStoppedRef.current = false;
      setAutoContinue(true);
      setDismissedPendingId(null);
      showToast("자동 오토콜을 시작했습니다. 업무폰에서 순서대로 발신합니다.");
      await Promise.all([fetchEngineState(), fetchRows({ silent: true })]);
      return true;
    } finally {
      setBusyAction(clearBusyIfMine("start"));
    }
  }, [cancelNextWait, endpoints, fetchEngineState, fetchRows, setAutoContinue, showToast, timeNotice]);

  // 오토콜 멈춤
  const handleStopAutocall = useCallback(async () => {
    cancelNextWait();
    userStoppedRef.current = true;
    setAutoContinue(false);
    // 통화 중·결과 대기에서 멈추면 그 통화를 브라우저에 남긴다 — 새로 고침·다른 탭이 이어 걸기를 되살리지 않게.
    writeUserStop(engineRef.current?.pendingResult?.id ?? engineRef.current?.current?.id);
    // ERP 에 도는 실행이 없으면(결과 대기·다음 번호 대기) 이 화면의 이어 걸기만 끄면 멈춘 것이다.
    // 다음 번호를 거는 요청이 가는 중이면 실행이 막 생겼을 수 있어 열린 것으로 본다.
    const runOpen =
      autoStartInFlightRef.current || Boolean(engineRef.current?.run && engineRef.current.run.status !== "stopped");
    setBusyAction("stop");
    try {
      const res = await fetch(endpoints.engineStop, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        showToast(runOpen ? json?.error?.message || "오토콜을 멈추지 못했습니다." : "오토콜을 멈췄습니다.");
        return;
      }
      showToast("오토콜을 멈췄습니다.");
      await fetchEngineState();
    } catch {
      showToast(
        runOpen ? "연결이 끊겨 오토콜을 멈추지 못했습니다. 인터넷을 확인한 뒤 다시 눌러 주세요." : "오토콜을 멈췄습니다.",
      );
    } finally {
      setBusyAction(clearBusyIfMine("stop"));
    }
  }, [cancelNextWait, endpoints, fetchEngineState, setAutoContinue, showToast]);

  // 사람이 누른 「오토콜 시작」 — 지역·시간 안내가 있으면 안내를 확인한 뒤에 건다(확인 전에는 요청을 보내지 않는다).
  // 결과 저장 뒤 저절로 이어 거는 길(dialNext)은 바뀐 지역·시간이 있을 때만 askNoticeThenDial 에서 묻는다.
  const startAutocallByHand = () => {
    if (timeNotice.promptIfNeeded(() => void handleStartAutocall())) return;
    void handleStartAutocall();
  };

  // 한 바퀴 처음부터 다시 걸기 — 한 바퀴 끝 알림 창의 「처음부터 다시 걸기」가 부른다. 실패 글은 알림 창이 보인다.
  // NO.1090 includeToday 면 오늘 이미 건 번호도 이번 바퀴에서 다시 건다(다시 걸기 확인 창이 부른다).
  const runRestartRound = async (includeToday = false): Promise<Reply<RoundRestart>> => {
    cancelNextWait();
    setBusyAction("round");
    try {
      const res = await fetch(endpoints.engineRound, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: includeToday ? JSON.stringify({ includeToday: true }) : "{}",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        return { ok: false, message: json?.error?.message || "다시 걸기를 준비하지 못했습니다." };
      }
      showToast(includeToday ? "오늘 건 번호도 다시 겁니다. 걸 번호를 다시 확인합니다." : "한 바퀴 기록을 초기화했습니다. 새로 걸 수 있는 번호를 다시 확인합니다.");
      await fetchRows({ silent: true });
      const started = await handleStartAutocall();
      // 성공하면 알림 창을 닫고 「빠지는 번호」 접기도 닫는다
      setRestartSeq((seq) => seq + 1);
      setRoundSnap(null);
      setRedialSnap(null);
      return { ok: true, data: { started } };
    } catch {
      return {
        ok: false,
        message: "연결이 끊겨 다시 걸기를 준비하지 못했습니다. 인터넷을 확인한 뒤 다시 눌러 주세요.",
      };
    } finally {
      setBusyAction(clearBusyIfMine("round"));
    }
  };

  // 알림 창의 「처음부터 다시 걸기」 — 시간 안내가 있으면 안내 창이 이 창 위에 먼저 뜬다. 이 창은 그대로 두고(빈 글 실패),
  // 안내를 확인하면 그때 다시 건다(그 실패 글은 알림 줄로 보인다).
  const restartAfterNotice = (includeToday: boolean): Promise<Reply<RoundRestart>> => {
    const afterNotice = () =>
      void runRestartRound(includeToday).then((reply) => {
        if (!reply.ok && reply.message !== "") showToast(reply.message);
      });
    if (timeNotice.promptIfNeeded(afterNotice)) return Promise.resolve({ ok: false, message: "" });
    return runRestartRound(includeToday);
  };
  const restartRoundFromDialog = () => restartAfterNotice(false);
  const startRedialFromDialog = () => restartAfterNotice(true);

  // 알림 창의 「새 필터 설정」 — 필터는 ERP 에서 바꾼다. 관리자는 ERP 설정 화면을 새 탭으로 열고, 그 밖의 사람은 안내만 한다.
  const openNewFilterFromDialog = () => {
    setRoundSnap(null);
    if (erpFilterLinkOn && isSuper && erpBaseUrl) {
      window.open(`${erpBaseUrl}/primary-db`, "_blank", "noopener,noreferrer");
      return;
    }
    showToast(texts.newFilterHint);
  };

  // 다음 번호 실제 발신 — 걸기 직전 ERP 설정·변경을 한 번 더 확인하고, 그사이 바뀐 지역·시간이 있으면 안내로 돌아간다.
  const dialNow = useCallback(
    async (savedAttemptId: string | null) => {
      if (!mountedRef.current) return;
      updateNextWait("dial");
      setPreparingNext(true);
      try {
        if (userStoppedRef.current || !wasRunningRef.current) return;
        const latest = await fetchEngineState();
        // 다시 읽는 사이 멈춤을 눌렀거나 연동 꺼짐을 이미 알렸거나 화면을 떠났으면 걸지 않는다.
        if (!mountedRef.current || userStoppedRef.current || !wasRunningRef.current) return;
        // 저장한 통화를 같은 브라우저의 다른 탭에서 멈췄으면(그 탭이 저장보다 먼저 멈춤) 걸지 않고 이어 걸기를 끈다.
        if (stoppedForAttempt(readUserStop(), savedAttemptId)) {
          setAutoContinue(false);
          return;
        }
        if (!shouldDialNext(latest ?? engineRef.current)) return;
        // 안내 창을 열어 둔 사이 다른 탭·ERP 가 이미 실행을 시작했거나 통화가 다시 열렸으면 다시 판정한다.
        const step = nextCallStep(latest ?? engineRef.current);
        if (step === "cancel") return;
        if (step === "wait") {
          dialNextRef.current(true, savedAttemptId);
          return;
        }
        // 다시 읽은 사이 미확인 변경이 새로 생겼으면 걸지 않고 안내 확인으로 돌아간다.
        if (timeNotice.hasUnconfirmedChange()) {
          askNoticeThenDialRef.current(savedAttemptId);
          return;
        }
        // 저장 함수의 finally 가 먼저 preparingNext 를 내렸을 수 있어, 발신 요청 동안 막대를 「멈춤」으로 유지한다.
        setPreparingNext(true);
        autoStartInFlightRef.current = true;
        try {
          await handleStartAutocall(true, savedAttemptId);
        } finally {
          autoStartInFlightRef.current = false;
        }
      } finally {
        if (mountedRef.current) {
          setPreparingNext(false);
          if (nextWaitRef.current === "dial") updateNextWait(null);
        }
      }
    },
    [fetchEngineState, handleStartAutocall, setAutoContinue, timeNotice, updateNextWait],
  );

  // 결과 저장 뒤 다음 번호 걸기 전 안내 확인을 거치는 유일한 자리.
  const askNoticeThenDial = useCallback(
    (savedAttemptId: string | null) => {
      if (timeNotice.hasUnconfirmedChange()) {
        updateNextWait("notice");
        timeNotice.promptIfNeeded(() => void dialNowRef.current(savedAttemptId), { changesOnly: true });
        return;
      }
      void dialNowRef.current(savedAttemptId);
    },
    [timeNotice, updateNextWait],
  );

  // 결과 저장 뒤 다음 업체 바로 발신 — 통화가 이어지면 1초마다 다시 보고 끊긴 직후 건다.
  const dialNext = useCallback(
    (enabledNow: boolean, savedAttemptId: string | null) => {
      // 저장 응답을 기다리는 사이 화면을 떠났으면 다음 번호 걸기를 세우지 않는다 — 떠난 뒤 번호가 걸리지 않게.
      if (!enabledNow || !wasRunningRef.current || !mountedRef.current) return;
      cancelNextWait();
      const checkOnce = (): boolean => {
        if (!mountedRef.current || userStoppedRef.current || !wasRunningRef.current) {
          cancelNextWait();
          return true;
        }
        const step = nextCallStep(engineRef.current);
        if (step === "cancel") {
          cancelNextWait();
          return true;
        }
        // 결과를 먼저 저장했는데 통화가 아직 이어지면 끊길 때까지 기다린다 — 통화가 끝난 직후 이어서 건다.
        if (step === "wait") {
          updateNextWait("call");
          return false;
        }
        if (nextWaitTimerRef.current !== null) {
          window.clearInterval(nextWaitTimerRef.current);
          nextWaitTimerRef.current = null;
        }
        askNoticeThenDialRef.current(savedAttemptId);
        return true;
      };
      if (checkOnce()) return;
      nextWaitTimerRef.current = window.setInterval(() => {
        if (checkOnce() && nextWaitTimerRef.current !== null) {
          window.clearInterval(nextWaitTimerRef.current);
          nextWaitTimerRef.current = null;
        }
      }, 1000);
    },
    [cancelNextWait, updateNextWait],
  );

  useEffect(() => {
    dialNowRef.current = dialNow;
    askNoticeThenDialRef.current = askNoticeThenDial;
    dialNextRef.current = dialNext;
  }, [dialNow, askNoticeThenDial, dialNext]);

  // 오토콜 통화 결과 저장
  const handleAttemptResultSubmit = async (payload: {
    result: string;
    memo: string;
    visitFields?: Record<string, string>;
    /** 「방문일시 (선택)」 — 받은 그대로 ERP 로 넘긴다(ERP 가 검사·한국 시각 변환 후 1차 DB 56방문일시 칸에도 적는다). */
    visitAt?: string;
    /** 「다시 전화」에서 고른 날(YYYY-MM-DD) — 새 「전화하기」 화면만 보낸다. 없으면 본문에 칸 자체가 없다. */
    callbackDate?: string;
  }): Promise<ResultSubmitReply> => {
    const pending = engine?.pendingResult;
    if (!pending) return { ok: false, message: "저장할 통화 정보가 없습니다." };
    // 이어 걸기 중이면 저장 요청을 보낸 순간부터 다음 번호를 걸 때까지 「오토콜 멈춤」을 둔다 —
    // 뒤에서 도는 상태 읽기가 저장 응답보다 먼저 「결과 대기 없음」을 가져와도 「오토콜 시작」이 비치지 않게.
    if (wasRunningRef.current) setPreparingNext(true);
    try {
      const res = await fetch(endpoints.engineAttemptResult(pending.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        return {
          ok: false,
          code: json?.error?.code,
          missing: json?.error?.missing,
          message: json?.error?.message || "결과 저장에 실패했습니다.",
        };
      }
      setDismissedPendingId(null);
      forgetSavedCallDraft(callDraftRef.current, savedAttemptIdsRef.current, pending.id);
      setWindowDetail(null);
      flashRow(pending.entryId);
      setDrawerReloadToken((n) => n + 1);

      const [freshState] = await Promise.all([fetchEngineState(), fetchRows({ silent: true })]);
      const canAutoNext = Boolean(freshState?.primary?.enabled && freshState?.primary?.autoContinue);
      const willAutoNext = canAutoNext && wasRunningRef.current;

      const msg = DialWorkspace
        ? buildDialResultToast(pending.companyName, payload.result)
        : buildAttemptResultToast(pending.companyName, payload.result, willAutoNext);
      if (payload.result === "방문접수") {
        const entryId = pending.entryId;
        showToast(msg, { label: "통합 DB 관리에서 보기", onClick: () => setDrawerRowId(entryId) });
      } else {
        showToast(msg);
      }
      dialNext(canAutoNext, pending.id);
      return { ok: true };
    } catch {
      void Promise.all([fetchEngineState(), fetchRows({ silent: true })]);
      return {
        ok: false,
        message: "연결이 끊겨 저장됐는지 확인하지 못했습니다. 잠시 후 목록과 상태를 확인해 주세요.",
      };
    } finally {
      if (mountedRef.current) setPreparingNext(false);
    }
  };

  // 0.9.2 울리는 중 「결번 — 저장하고 다음 번호」 — 연결된 통화의 결과 저장과 같은 주소(engineAttemptResult)에 그 시도(current.id)의 결과 「결번」을 보낸다.
  // 서버가 결번으로 저장하고 차단 장부·진행상태까지 처리하며, 업무폰은 다음 확인 때 통화를 끊고 넘어가므로 여기서는 다음 번호 걸기를 따로 세우지 않는다.
  // 통화가 곧 끝나 이 창이 사라질 수 있어 안내(성공·오류)는 창 안이 아니라 토스트로 보인다. 서버가 돌려주는 409 CALL_ENDED_FIRST 도 서버 메시지 그대로 보인다.
  // 0.9.3 안내 앞에 「업체 이름」을 붙인다 — 이름은 눌린 그림(이 함수가 만들어진 그림)의 current 에서 미리 읽어, 답을 기다리는 사이 번호가 넘어가도 앞 업체를 가리킨다.
  const handleDeadNumberMark = async (attemptId: string): Promise<boolean> => {
    if (deadNumberSendingRef.current === attemptId) return false;
    deadNumberSendingRef.current = attemptId;
    const companyName = engine?.current?.id === attemptId ? engine.current.companyName : undefined;
    try {
      const res = await fetch(endpoints.engineAttemptResult(attemptId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ result: DEAD_NUMBER_RESULT, memo: "" }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        showToast(deadNumberErrorText(json?.error?.message || "결번 저장에 실패했습니다.", companyName));
        // 통화가 먼저 끝났거나 이미 저장된 경우 — 서버 상태가 바뀌었으니 화면도 같이 맞춘다
        void Promise.all([fetchEngineState(), fetchRows({ silent: true })]);
        return false;
      }
      const entryId = engineRef.current?.current?.id === attemptId ? engineRef.current.current.entryId : null;
      if (entryId) flashRow(entryId);
      setDrawerReloadToken((n) => n + 1);
      showToast(deadNumberSavedText(companyName));
      await Promise.all([fetchEngineState(), fetchRows({ silent: true })]);
      return true;
    } catch {
      void Promise.all([fetchEngineState(), fetchRows({ silent: true })]);
      showToast(deadNumberErrorText("연결이 끊겨 저장됐는지 확인하지 못했습니다. 잠시 후 목록과 상태를 확인해 주세요.", companyName));
      return false;
    } finally {
      deadNumberSendingRef.current = null;
    }
  };

  // 목록·상세창에서 직접 방문접수 저장
  const handleDirectVisitSubmit = async (payload: {
    result: string;
    memo: string;
    visitFields?: Record<string, string>;
  }): Promise<ResultSubmitReply> => {
    const target = directVisitRow;
    if (!target) return { ok: false, message: "대상 업체를 찾지 못했습니다." };
    try {
      const res = await fetch(endpoints.rowVisit(target.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memo: payload.memo,
          ...(payload.visitFields ? { visitFields: payload.visitFields } : {}),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        return {
          ok: false,
          code: json?.error?.code,
          missing: json?.error?.missing,
          message: json?.error?.message || "방문접수 처리에 실패했습니다.",
        };
      }
      const handoff = (json.data?.handoff ?? null) as { status?: string } | null;
      const msg = buildDirectVisitToast(target.companyName, handoff);
      const hasUnifiedAction =
        handoff?.status === "created" || handoff?.status === "linked" || handoff?.status === "synced";
      if (hasUnifiedAction) {
        const targetId = target.id;
        showToast(msg, { label: "통합 DB 관리에서 보기", onClick: () => setDrawerRowId(targetId) });
      } else {
        showToast(msg);
      }
      flashRow(target.id);
      setDrawerReloadToken((n) => n + 1);
      // 「오늘 방문접수 전환」 카드(engine.today)도 바로 새로 읽는다 — 서버가 단추 방문접수도 센다(NO.927)
      await Promise.all([fetchEngineState(), fetchRows({ silent: true })]);
      return { ok: true };
    } catch {
      void Promise.all([fetchEngineState(), fetchRows({ silent: true })]);
      return {
        ok: false,
        message: "연결이 끊겨 저장됐는지 확인하지 못했습니다. 잠시 후 목록을 확인해 주세요.",
      };
    }
  };

  // 상세창 메모 추가
  const handleAddComment = async (entryId: string, text: string) => {
    try {
      const res = await fetch(endpoints.rowComments(entryId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        return { ok: false, message: json?.error?.message || "메모 저장에 실패했습니다." };
      }
      showToast("1차 DB 히스토리에 메모를 저장했습니다.");
      await fetchRows({ silent: true });
      return { ok: true };
    } catch {
      return { ok: false, message: "연결이 끊겨 메모를 저장하지 못했습니다. 인터넷을 확인한 뒤 다시 눌러 주세요." };
    }
  };

  // 상세창 필수 4칸 수정
  const handlePatchFields = async (entryId: string, fields: Record<string, string>) => {
    try {
      const res = await fetch(endpoints.row(entryId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        return { ok: false, message: json?.error?.message || "수정에 실패했습니다." };
      }
      showToast("1차 DB에 수정한 정보를 저장했습니다.");
      await fetchRows({ silent: true });
      return { ok: true };
    } catch {
      return { ok: false, message: "연결이 끊겨 저장하지 못했습니다. 인터넷을 확인한 뒤 다시 눌러 주세요." };
    }
  };

  // 업무폰 연결 번호 발급
  const handleCreatePairing = async () => {
    setBusyAction("pair");
    try {
      const res = await fetch(endpoints.enginePairing, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json.data) {
        showToast(json?.error?.message || "연결 번호를 만들지 못했습니다.");
        return;
      }
      setPairingInfo(json.data as { code: string; expiresAt: string });
    } catch {
      showToast("연결이 끊겨 연결 번호를 만들지 못했습니다. 인터넷을 확인한 뒤 다시 눌러 주세요.");
    } finally {
      setBusyAction("");
    }
  };

  // 업무폰 연결 해제
  const handleUnlinkDevice = async () => {
    setBusyAction("unlink");
    try {
      const res = await fetch(endpoints.enginePairing, { method: "DELETE" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        showToast(json?.error?.message || "업무폰 연결을 끊지 못했습니다.");
        return;
      }
      setDeviceModalOpen(false);
      showToast("업무폰 연결을 끊었습니다.");
      await fetchEngineState();
    } catch {
      showToast("연결이 끊겨 업무폰 연결을 해제하지 못했습니다. 인터넷을 확인한 뒤 다시 눌러 주세요.");
    } finally {
      setBusyAction("");
    }
  };

  const rows = useMemo(() => rowsData?.rows ?? [], [rowsData]);
  const drawerInitialRow = useMemo(
    () => (drawerRowId ? rows.find((r) => r.id === drawerRowId) ?? null : null),
    [rows, drawerRowId],
  );
  // 상세를 읽기 전에는 지금 쪽 목록의 같은 업체 줄로 먼저 채운다(목록과 같은 자료) — 상세가 오면 그것으로 바꾼다.
  const windowRow = windowTarget
    ? windowDetail?.id === windowTarget.entryId
      ? windowDetail
      : (rows.find((r) => r.id === windowTarget.entryId) ?? null)
    : null;

  const todayVisits = useMemo(() => todayVisitCount(engine?.today), [engine]);

  const isRunning = Boolean(engine?.run && engine.run.status !== "stopped");
  const deviceOnline = Boolean(engine?.device?.online);
  const filterSummary = rowsData?.filterSummary;
  // NO.1062 지정 DB 직원인지 — 첫 목록 답이 오기 전(불러오는 중 글)에는 엔진 상태로 안다.
  const uploadList = Boolean(filterSummary ? filterSummary.assignedDb : engine?.primary?.assignedDb);
  const dateColumn = primaryDateColumn(uploadList);
  const dbNoun = uploadList ? "지정 DB" : "1차 DB";
  const regionBadge = useMemo(() => buildRegionBadge(engine, filterSummary), [engine, filterSummary]);
  const slackRegionOn = isSlackRegionOn(engine, filterSummary);
  const roundDone = Boolean(rowsData?.round?.done);
  const barAction = controlBarAction({
    isRunning,
    stopping: busyAction === "stop",
    nextPending: nextWait !== null || preparingNext,
    autoContinuing,
    awaitingResult: Boolean(awaitingPending),
    inCall: Boolean(engine?.pendingResult) && !awaitingPending,
    roundDone,
  });
  // NO.1090 오늘 걸 번호가 없을 때의 「다시 걸기」 단추와, 「오토콜 시작」이 막힌 까닭 한 줄
  const callableCount = rowsData?.counts.callable ?? 0;
  const redialOffered =
    barAction !== "stop" && canOfferRedial({ callable: callableCount, redial: rowsData?.redial, round: rowsData?.round });
  // NO.1115 다 돌았는데 전부 오늘 건 번호면 「처음부터 다시 걸기」로도 걸 번호가 없다 — 자동 다시 걸기가 멈춘 까닭을 보인다
  const startReason =
    barAction === "stop" || (barAction === "restart" && !redialOffered && deviceOnline && !rowsData?.round?.allToday)
      ? ""
      : startBlockedReason({
          loaded: Boolean(rowsData && engine),
          disabledByAdmin: isPrimaryDisabled(engine, filterSummary?.enabled),
          deviceLinked: Boolean(engine?.device),
          deviceOnline,
          hasCurrentCall: Boolean(engine?.current),
          callable: callableCount,
          calledToday: rowsData?.counts.skipped["called-today"] ?? 0,
          redial: rowsData?.redial,
        });
  const pageInfo = rowsData?.page ?? { number: pageNumber, size: PAGE_SIZE, total: 0, pages: 1, query };
  const subtitles = useMemo(() => buildSummarySubtitles(rowsData, engine), [rowsData, engine]);
  const liveBanner = useMemo(
    () => buildLiveBannerCopy(engine, nextWait, rowsData?.next ?? null),
    [engine, nextWait, rowsData?.next],
  );
  // 띠에 이름이 적힌 업체와 id 가 같은 줄에서만 온라인 표시를 가져온다
  const bannerOnline = liveBannerOnline(engine, nextWait, rowsData?.next ?? null, (entryId) => onlineRowOf(entryId)?.online);

  // 0.9.2 상태 띠의 결번 단추 — 통화 창이 떠 있으면 그 창에 있으므로(같은 단추를 두 곳에 그리지 않는다) 창을 닫았거나 목록 탭이 아니어서 창이 없을 때만 띠에 둔다.
  const bannerDeadNumber =
    liveBanner?.kind === "dialing" && windowTarget === null ? deadNumberViewOf(engine?.current) : null;

  // 지역·시간 안내 — 통화 중(거는 통화·결과 대기·결과 창)이면 새 안내를 미뤘다가 통화가 끝나거나 다른 통화로 넘어갈 때 연다.
  // 실행이 열려 있다는 것만으로는 통화 중이 아니다(통화와 통화 사이·결과 저장 뒤에는 다음 콜 전에 창이 떠야 한다).
  const noticeCallActive = Boolean(engine?.current) || Boolean(engine?.pendingResult) || windowPhase === "result";
  const noticeCallSig = engine?.current?.id ?? engine?.pendingResult?.id ?? "";
  useEffect(() => {
    noticeCallActiveRef.current = noticeCallActive;
    timeNotice.reportCallState(noticeCallActive, noticeCallSig);
  }, [timeNotice, noticeCallActive, noticeCallSig]);
  useEffect(() => {
    if (nextWait === "notice" && !timeNoticeView.modalOpen) {
      updateNextWait(null);
    }
  }, [nextWait, timeNoticeView.modalOpen, updateNextWait]);
  const confirmTimeNotice = () => {
    if (nextWaitRef.current === "notice") {
      updateNextWait("dial");
      setPreparingNext(true);
    }
    timeNotice.confirm();
  };
  // 안내 창의 「지금 통화 업체」 — 통화 창의 업체, 없으면 열려 있는 상세의 업체 주소가 들어가는 요청을 ERP 에 묻는다(실패하면 표시만 빠진다).
  const noticeAddress = windowRow?.businessAddress || drawerInitialRow?.businessAddress || "";
  const matchedNoticeIds = useMatchedNoticeItemIds(
    timeNoticeView.modalOpen,
    noticeAddress,
    timeNoticeView.schedule?.version ?? null,
    endpoints.scheduleCheck,
  );
  // NO.998 통화 창 「고객 지역」·「방문 가능 시간」 — 통화 창 업체 주소로 같은 검사 통로를 묻는다
  const visitTimesAnswer = useCallVisitTimes(
    Boolean(windowTarget && windowRow),
    windowRow?.businessAddress ?? "",
    timeNoticeView.schedule?.version ?? null,
    endpoints.scheduleCheck,
  );
  // 저장 전 날짜·시간 검사 — 저장 창이 업체 이름만 붙여 부른다(어떤 실패도 저장을 막지 않는다)
  const validatorFor = (companyName: string): ScheduleValidator => (input) =>
    validateSchedule({ ...input, companyName });

  // 한 바퀴 끝 알림 창 — 멈춤 한 번에 한 번만 저절로 연다(규칙은 round-done.ts). 시작이 막혀 있거나 다른 창·통화 중이면 열지 않는다.
  const roundStartBlocked =
    !deviceOnline || !filterSummary?.enabled || isPrimaryDisabled(engine, filterSummary?.enabled) || engine?.withinHours === false;
  const roundDoneBusy =
    isRunning ||
    Boolean(engine?.current) ||
    Boolean(engine?.pendingResult) ||
    nextWait !== null ||
    preparingNext ||
    directVisitOpen ||
    pairingOpen ||
    deviceOpen ||
    todayModalOpen ||
    accessOpen ||
    roundSnap !== null ||
    redialSnap !== null ||
    timeNoticeView.modalOpen ||
    scheduleWarning !== null;
  useEffect(() => {
    if (engine === null) return;
    const verdict = judgeRoundDoneStop(roundWatchRef.current, {
      lastStop: engine.lastStop,
      roundDone,
      rowsStamp: rowsData,
      busy: roundDoneBusy,
      startBlocked: roundStartBlocked,
    });
    if (verdict === "refresh") void fetchRows({ silent: true });
    else if (verdict === "open") setRoundSnap(holdRound(rowsData?.round));
  }, [engine, rowsData, roundDone, roundDoneBusy, roundStartBlocked, fetchRows]);
  const openRoundDialog = () => setRoundSnap(holdRound(rowsData?.round));
  const openRedialDialog = () => setRedialSnap(rowsData?.redial ?? null);
  const openRedialFromRound = () => {
    setRoundSnap(null);
    openRedialDialog();
  };
  const staffFilterLabels = filterSummary?.staffFilterLabels;
  const roundCaption = filterSummary
    ? listCaption(
        filterSummary.assignedDb ? "지정 DB" : filterSummary.tabLabel,
        staffFilterLabels === undefined ? null : staffFilterLabels.length,
        filterSummary.targetFilterLabels.length,
        filterSummary.assignedDb?.name,
      )
    : "";
  // 「빠지는 번호 N개」 접기 — 도는 동안은 없다(공용 막대와 같음)
  const skipFold = buildSkipFold(rowsData?.counts.skipped, isRunning);

  const headerBadge = isSuper
    ? "최고 관리자"
    : isExclusive
      ? partner.trim()
        ? `${partner.trim()} · 전용 탭`
        : "전용 탭"
      : "";

  // ── 새 「전화하기」 화면에 넘기는 값과 손잡이(dial-context.ts) ──
  const openDialView = (view: DialView) => {
    dialSlot.setView(view);
    if (view === "stats") setStatsOpened(true);
    setActiveTab(view === "stats" || view === "blocked" ? view : "list");
    if (view !== "dial") return;
    setSearchInput("");
    if (pageRef.current === 1 && queryRef.current === "") return;
    pageRef.current = 1;
    queryRef.current = "";
    setPageNumber(1);
    setQuery("");
    void fetchRows({ silent: false, page: 1, q: "" });
  };
  const endCallMode = dialEndCallMode(windowTarget, engine?.run?.status, barAction);
  const endCall = async () => {
    if (endCallMode === "stop") return void handleStopAutocall();
    if (endCallMode !== "hangup") return;
    // 통화만 끊는다 — 사람이 멈춘 것으로 남기지 않아, 결과를 저장하면 지금처럼 다음 번호를 이어 건다.
    dialSlot.setEndingCall(true);
    try {
      const res = await fetch(endpoints.engineStop, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        showToast(json?.error?.message || "통화를 끊지 못했습니다. 업무폰에서 통화를 끊어 주세요.");
        return;
      }
      showToast("업무폰에서 통화를 끊습니다.");
      await fetchEngineState();
    } catch {
      showToast("연결이 끊겨 통화를 끊지 못했습니다. 업무폰에서 통화를 끊어 주세요.");
    } finally {
      dialSlot.setEndingCall(false);
    }
  };
  const submitDialResult = async (payload: ResultSubmitPayload) => {
    const pendingId = engine?.pendingResult?.id ?? null;
    const reply = await handleAttemptResultSubmit(payload);
    if (reply.ok && pendingId) dialSlot.setSavedResultId(pendingId);
    return reply;
  };
  const callDetailFailed = Boolean(windowTarget) && windowLoadFailedId === windowTarget?.id && !windowRow;
  const dialContext: DialWorkspaceContext | null = DialWorkspace
    ? {
        view: dialSlot.view,
        openView: openDialView,
        engine,
        engineError,
        disabledByAdmin: isPrimaryDisabled(engine, filterSummary?.enabled),
        uploadList,
        rowsData,
        rowsLoading,
        rowsError,
        refresh: () => {
          void fetchEngineState();
          void fetchRows({ silent: false }).then((ok) => {
            if (ok) showToast("ERP 오토콜 필터 기준으로 목록을 새로 고쳤습니다.");
          });
        },
        loadRowsPage: dialSlot.loadRowsPage,
        loadRow: dialSlot.loadRow,
        stage: dialStage(windowTarget, isRunning || nextWait !== null || preparingNext),
        call: windowTarget,
        callRow: windowRow,
        callDetailFailed,
        primaryButton: dialPrimaryButton({
          barAction,
          redialOffered,
          busyAction,
          deviceOnline,
          hasCurrentCall: Boolean(engine?.current),
          callable: callableCount,
          filterEnabled: Boolean(filterSummary?.enabled),
          disabledByAdmin: isPrimaryDisabled(engine, filterSummary?.enabled),
        }),
        startReason,
        nextWait,
        start: startAutocallByHand,
        stop: () => void handleStopAutocall(),
        endCallMode,
        endCall: () => void endCall(),
        endingCall: dialSlot.endingCall,
        openRedial: openRedialDialog,
        openRound: openRoundDialog,
        submitResult: submitDialResult,
        validatorFor,
        getDraft: () => (windowTarget ? callDraftRef.current.get(windowTarget.id) ?? null : null),
        onDraftChange: (d) => {
          if (windowTarget) recordCallDraft(callDraftRef.current, savedAttemptIdsRef.current, windowTarget.id, d, isBlankCallDraft(d));
        },
        visitTimes: buildCallVisitTimesView({
          answer: visitTimesAnswer,
          schedule: timeNoticeView.schedule,
          detailFailed: callDetailFailed,
        }),
        markDeadNumber: handleDeadNumberMark,
        openDevice: !devicePairingOn ? null : engine?.device ? () => setDeviceModalOpen(true) : () => void handleCreatePairing(),
        pairing: busyAction === "pair",
        openTodayCalls: () => setTodayModalOpen(true),
        appDownloadHref: appDownloadOn ? endpoints.engineApp : "",
        openAccess: isSuper && accessManage ? () => setAccessModalOpen(true) : null,
        openDetail: setDrawerRowId,
        openDirectVisit: setDirectVisitRow,
        regionBadge,
        timeNotice: timeNoticeView.schedule
          ? { count: timeNoticeView.schedule.items.length, deferred: timeNoticeView.deferred, open: () => timeNotice.reopen() }
          : null,
        skipFold,
        lastStopText:
          !isRunning && !engine?.pendingResult && engine?.lastStop ? stopReasonText(engine.lastStop.stopReason) : "",
        todayVisits,
      }
    : null;

  return (
    <div className="flex flex-col gap-4 px-4 py-5 lg:px-6">
      {/* 페이지 헤더 */}
      {!DialWorkspace && (
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-wedly-page font-bold text-wedly-navy">{texts.pageTitle}</h1>
          <p className="mt-0.5 text-wedly-sub text-wedly-t2">
            {texts.pageSubtitle} · 담당자 {userName || texts.fallbackStaffName}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label={`${texts.pageTitle} 보기 전환`}
            className="inline-flex rounded-xl border border-wedly-bd bg-wedly-bg-gray p-1 max-[560px]:w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "list"}
              onClick={() => setActiveTab("list")}
              className={`text-wedly-sub ${cn(
                "rounded-lg px-3.5 py-1.5 font-semibold transition-colors duration-150 max-[560px]:flex-1 max-[560px]:px-1.5",
                activeTab === "list"
                  ? "bg-wedly-navy text-white shadow-sm"
                  : "text-wedly-t2 hover:text-wedly-navy",
              )}`}
            >
              오토콜 목록
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "stats"}
              onClick={() => {
                setStatsOpened(true);
                setActiveTab("stats");
              }}
              className={`text-wedly-sub ${cn(
                "rounded-lg px-3.5 py-1.5 font-semibold transition-colors duration-150 max-[560px]:flex-1 max-[560px]:px-1.5",
                activeTab === "stats"
                  ? "bg-wedly-navy text-white shadow-sm"
                  : "text-wedly-t2 hover:text-wedly-navy",
              )}`}
            >
              콜 통계 대시보드
            </button>
            {/* 오토콜이 걸지 않는 수신거부·결번 번호만 모아 보는 탭 — 보기 전용(전화·방문접수 단추 없음) */}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "blocked"}
              onClick={() => setActiveTab("blocked")}
              className={`text-wedly-sub ${cn(
                "break-keep rounded-lg px-3.5 py-1.5 font-semibold transition-colors duration-150 max-[560px]:flex-1 max-[560px]:px-1.5",
                activeTab === "blocked"
                  ? "bg-wedly-navy text-white shadow-sm"
                  : "text-wedly-t2 hover:text-wedly-navy",
              )}`}
            >
              {BLOCKED_TAB_LABEL}
              {blockedCountBadge(rowsData?.counts.blocked) && (
                <span className="ml-1.5 tabular-nums">{blockedCountBadge(rowsData?.counts.blocked)}</span>
              )}
            </button>
          </div>
          {headerBadge && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-wedly-bd bg-white px-3 py-1 text-xs font-semibold text-wedly-t1 shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-wedly-green" />
              {headerBadge}
            </span>
          )}
          {isSuper && accessManage && (
            <button
              type="button"
              onClick={() => setAccessModalOpen(true)}
              className="h-9 rounded-xl border border-wedly-bd bg-white px-3.5 text-wedly-sub font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray"
            >
              접근 권한 설정
            </button>
          )}
        </div>
      </div>
      )}

      {/* ERP 새 「전화하기」 화면 — 늘 그려 둔다(목록·콜 통계를 다녀와도 왼쪽 목록과 고른 것이 남는다) */}
      {DialWorkspace && dialContext && <DialWorkspace ctx={dialContext} />}

      {/* 콜 통계는 한 번 연 뒤 숨겨 두기만 한다 — 목록에 다녀와도 고른 기간·날짜·담당자가 그대로 남는다. */}
      {(statsOpened || activeTab === "stats") && (
        <div hidden={activeTab !== "stats"}>
          <PrimaryCallStatsPanel
            statsUrl={endpoints.stats}
            colOrderUrl={endpoints.statsColOrder}
            Select={slots?.Select}
            onNotify={(msg) => showToast(msg)}
            emptyText={texts.statsEmpty}
          />
        </div>
      )}
      {/* 쓰는 DB 가 바뀌면 새로 그려 그 DB 의 번호를 다시 읽는다(NO.1062) */}
      {activeTab === "blocked" && <BlockedNumbersPanel key={engine?.primary?.assignedDb?.id ?? "base"} rowsUrl={endpoints.rows} texts={textsProp} uploadList={uploadList} />}
      {activeTab === "list" && (!DialWorkspace || dialSlot.view === "table") && (
        <>
          {!DialWorkspace && (
          <>
          {/* 핵심 지표 4열 */}
          <section aria-label="오토콜 현황 요약" className="grid grid-cols-1 gap-3 min-[561px]:grid-cols-2 min-[1181px]:grid-cols-4">
            <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-accent text-xs font-bold text-white">
                DB
              </div>
              <div className="min-w-0">
                <p className="text-wedly-hint font-semibold text-wedly-muted">필터 일치 DB</p>
                <p className="text-wedly-value font-bold tabular-nums text-wedly-navy">
                  {keepNumbers(countText(rowsData?.counts.filtered))}
                </p>
                <p className="text-wedly-hint text-wedly-t2">{rowsData ? keepNumbers(subtitles.filtered) : notReadText(rowsLoading ? "" : rowsError)}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-green text-xs font-bold text-white">
                콜
              </div>
              <div className="min-w-0">
                <p className="text-wedly-hint font-semibold text-wedly-muted">지금 걸 수 있는 번호</p>
                <p className="text-wedly-value font-bold tabular-nums text-wedly-navy">
                  {keepNumbers(countText(rowsData?.counts.callable))}
                </p>
                <p className="text-wedly-hint text-wedly-t2">{rowsData ? keepNumbers(subtitles.callable) : notReadText(rowsLoading ? "" : rowsError)}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-navy text-xs font-bold text-white">
                통
              </div>
              <div className="min-w-0">
                <p className="text-wedly-hint font-semibold text-wedly-muted">오늘 통화 시도</p>
                <p className="text-wedly-value font-bold tabular-nums text-wedly-navy">
                  {keepNumbers(countText(engine?.today.totals.calls))}
                </p>
                <p className="text-wedly-hint text-wedly-t2">{engine ? keepNumbers(subtitles.attempts) : notReadText(engineError)}</p>
                {subtitles.attemptsDetail ? (
                  <p className="text-wedly-hint text-wedly-t2">{keepNumbers(subtitles.attemptsDetail)}</p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-gold text-xs font-bold text-wedly-navy">
                방
              </div>
              <div className="min-w-0">
                <p className="text-wedly-hint font-semibold text-wedly-muted">오늘 방문접수 전환</p>
                <p className="text-wedly-value font-bold tabular-nums text-wedly-navy">
                  {keepNumbers(countText(engine ? todayVisits : undefined))}
                </p>
                <p className="text-wedly-hint text-wedly-t2">{engine ? keepNumbers(subtitles.visits) : notReadText(engineError)}</p>
              </div>
            </div>
          </section>

          {/* 오토콜 제어 카드 — 상단 조작부 + 하단 발신 대상·확인 띠 2단 구조 */}
          <section
            aria-label="자동 오토콜 제어"
            className="overflow-hidden rounded-2xl border border-wedly-bd bg-white shadow-wedly-resting"
          >
            {/* 1단: 주 실행 제어(좌) + 보조 도구(우) */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-wedly-bg-blue text-wedly-accent-ink"
                  >
                    <PhoneCall className="h-4 w-4" />
                  </span>
                  <span className="text-wedly-section font-semibold text-wedly-navy">자동 오토콜</span>
                </div>

                {!devicePairingOn ? null : engine?.device ? (
                  <button
                    type="button"
                    onClick={() => setDeviceModalOpen(true)}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full border bg-white px-3 text-xs font-semibold shadow-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-1",
                      deviceOnline
                        ? "border-wedly-bd text-wedly-t1 hover:bg-wedly-bg-gray"
                        : "border-wedly-bd-red text-wedly-red-ink hover:bg-wedly-bg-red",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn("h-1.5 w-1.5 rounded-full", deviceOnline ? "bg-wedly-green" : "bg-wedly-red")}
                    />
                    {deviceOnline ? `업무폰 연결됨 (${engine.device.model || "기기"})` : "업무폰 오프라인"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction === "pair"}
                    onClick={() => void handleCreatePairing()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-wedly-bd-red bg-white px-3 text-xs font-semibold text-wedly-red-ink shadow-sm transition-colors duration-150 hover:bg-wedly-bg-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-1 disabled:opacity-50"
                  >
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-wedly-red" />
                    {busyAction === "pair" ? "번호 만드는 중…" : "업무폰 연결하기"}
                  </button>
                )}

                <span aria-hidden="true" className="hidden h-5 w-px bg-wedly-bd sm:inline-block" />

                {barAction === "stop" ? (
                  <button
                    type="button"
                    disabled={busyAction === "stop"}
                    onClick={() => void handleStopAutocall()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-wedly-btn bg-wedly-red px-4 text-wedly-sub font-semibold text-white transition-colors duration-150 hover:bg-wedly-red-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-2 disabled:opacity-50"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    {busyAction === "stop" ? "멈추는 중…" : "오토콜 멈춤"}
                  </button>
                ) : redialOffered ? (
                  <button
                    type="button"
                    disabled={
                      busyAction === "start" ||
                      busyAction === "round" ||
                      !deviceOnline ||
                      Boolean(engine?.current) ||
                      !filterSummary?.enabled ||
                      isPrimaryDisabled(engine, filterSummary?.enabled)
                    }
                    onClick={openRedialDialog}
                    className="inline-flex h-9 items-center gap-1.5 rounded-wedly-btn bg-wedly-accent px-4 text-wedly-sub font-semibold text-white transition-colors duration-150 hover:bg-wedly-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-2 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {busyAction === "round" || busyAction === "start" ? "준비 중…" : REDIAL_BUTTON_LABEL}
                  </button>
                ) : barAction === "restart" ? (
                  <button
                    type="button"
                    disabled={busyAction === "round" || !deviceOnline}
                    onClick={openRoundDialog}
                    className="inline-flex h-9 items-center gap-1.5 rounded-wedly-btn bg-wedly-accent px-4 text-wedly-sub font-semibold text-white transition-colors duration-150 hover:bg-wedly-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-2 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {busyAction === "round" ? "준비 중…" : "처음부터 다시 걸기"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={
                      busyAction === "start" ||
                      !deviceOnline ||
                      Boolean(engine?.current) ||
                      (rowsData?.counts.callable ?? 0) === 0 ||
                      !filterSummary?.enabled ||
                      isPrimaryDisabled(engine, filterSummary?.enabled)
                    }
                    onClick={startAutocallByHand}
                    className="inline-flex h-9 items-center gap-1.5 rounded-wedly-btn bg-wedly-accent px-4 text-wedly-sub font-semibold text-white transition-colors duration-150 hover:bg-wedly-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-2 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    {busyAction === "start" ? "시작 중…" : "오토콜 시작"}
                  </button>
                )}
                {startReason !== "" && (
                  <p data-testid="autocall-start-reason" className="text-wedly-hint text-wedly-t2">
                    {startReason}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTodayModalOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-wedly-bd bg-white px-2.5 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-1"
                >
                  <History className="h-3.5 w-3.5 text-wedly-t2" aria-hidden="true" />
                  오늘 통화 내역
                </button>
                {appDownloadOn && (
                  <button
                    type="button"
                    onClick={() => {
                      window.location.href = endpoints.engineApp;
                    }}
                    className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-wedly-bd bg-white px-2.5 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-1"
                  >
                    <Download className="h-3.5 w-3.5 text-wedly-t2" aria-hidden="true" />
                    업무폰 앱 받기
                  </button>
                )}
                {erpFilterLinkOn && isSuper && erpBaseUrl && (
                  <a
                    href={`${erpBaseUrl}/primary-db`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-wedly-bd bg-white px-2.5 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-wedly-t2" aria-hidden="true" />
                    ERP 필터 설정 열기
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void fetchEngineState();
                    void fetchRows({ silent: false }).then((ok) => {
                      if (ok) showToast("ERP 오토콜 필터 기준으로 목록을 새로 고쳤습니다.");
                    });
                  }}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-wedly-bd bg-white px-2.5 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-1"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-wedly-t2" aria-hidden="true" />
                  목록 새로고침
                </button>
              </div>
            </div>

            {/* 2단: 지금 거는 지역(좌) + 지역·시간 안내 · 빠지는 번호(우) */}
            {(regionBadge || timeNoticeView.schedule !== null || skipFold) && (
              <div className="flex flex-col gap-2.5 border-t border-wedly-bd/60 bg-wedly-bg-gray/55 px-4 py-2.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
                {regionBadge && (
                  <div aria-live="polite" className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1.5">
                    {regionBadge.tone === "blocked" ? (
                      <span className="inline-flex items-center gap-1.5 break-keep rounded-lg border border-wedly-bd-red bg-white px-2.5 py-0.5 text-wedly-sub font-semibold text-wedly-red-ink">
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-wedly-red" />
                        <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-wedly-red-ink" />
                        {regionBadge.label}
                      </span>
                    ) : (
                      <>
                        <span className="inline-flex shrink-0 items-center gap-1.5 pr-0.5">
                          <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-wedly-green-ink" />
                          <span className="text-wedly-hint font-semibold text-wedly-t2">{regionBadge.label}</span>
                          {regionBadge.regions.length > 0 && (
                            <span className="text-wedly-hint font-semibold tabular-nums text-wedly-green-ink">
                              {regionBadge.regions.length}곳
                            </span>
                          )}
                        </span>
                        {regionBadge.regions.length > 0 && (
                          <span aria-hidden="true" className="hidden h-3.5 w-px bg-wedly-bd sm:inline-block" />
                        )}
                        {regionBadge.regions.map((region, idx) => (
                          <span
                            key={`${region}-${idx}`}
                            className="inline-flex items-center break-keep rounded-lg border border-wedly-bd bg-white px-2.5 py-0.5 text-wedly-sub font-semibold text-wedly-navy"
                          >
                            {region}
                          </span>
                        ))}
                      </>
                    )}
                  </div>
                )}

                {(timeNoticeView.schedule !== null || skipFold) && (
                  <div className="flex shrink-0 flex-wrap items-center gap-2 lg:ml-auto">
                    {/* NO.981 슬랙 섭외 요청의 지역·시간 안내 — 연동이 꺼졌거나 옛 ERP 면(값 없음) 그리지 않는다 */}
                    {timeNoticeView.schedule !== null && (
                      <TimeNoticeControls
                        count={timeNoticeView.schedule.items.length}
                        deferred={timeNoticeView.deferred}
                        onOpen={() => timeNotice.reopen()}
                      />
                    )}

                    {/* 「빠지는 번호 N개」 — 오토콜이 서 있을 때만. 누르면 까닭별 개수가 펼쳐진다 */}
                    {skipFold && (
                      <button
                        type="button"
                        aria-expanded={skipOpen}
                        onClick={() => setSkipOpen((open) => !open)}
                        className={`text-wedly-hint ${cn(
                          "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 font-semibold tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-1",
                          skipOpen
                            ? "border-wedly-bd-blue bg-wedly-bg-blue/60 text-wedly-accent-ink"
                            : "border-wedly-bd bg-white text-wedly-t1 hover:bg-wedly-bg-gray",
                        )}`}
                      >
                        <span>{skipButtonLabel(skipFold.total)}</span>
                        <ChevronDown
                          aria-hidden="true"
                          className={cn(
                            "h-3.5 w-3.5 text-wedly-t2 transition-transform duration-150",
                            skipOpen && "rotate-180",
                          )}
                        />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 3단(조건부): 펼친 빠지는 번호 상세 */}
            {skipFold && skipOpen && (
              <div className="border-t border-wedly-bd/60 bg-white px-4 py-3 sm:px-5">
                <ul aria-label="빠지는 번호" className={`${SKIP_LIST_CLASS} w-full`}>
                  {skipFold.total === 0 ? (
                    <li className="text-wedly-sub text-wedly-t2">{NO_SKIP_TEXT}</li>
                  ) : (
                    skipFold.rows.map((item) => (
                      // 이번 바퀴에 이미 건 번호 줄만 진한 남색 — 이번 바퀴 줄이 눈에 띄게
                      <li key={item.key} className={skipRowClass(item.key)}>
                        <span>{item.label}</span>
                        <span className="font-bold tabular-nums">{item.count.toLocaleString("ko-KR")}</span>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}
          </section>

          </>
          )}

          {/* 라이브 상태 띠 — 시안 순서대로 제어 막대 아래·필터 띠 위에 두고, 콜 통계 화면에서는 보이지 않는다 */}
          {!DialWorkspace && liveBanner && (
            <section
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-wedly-accent bg-white px-4 py-3 shadow-md"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={cn(
                    // 시안 .pulse — 움직임 없이 색 점과 4px 연한 테두리만(발신·부재·대기 파랑, 통화 연결 초록).
                    "h-2.5 w-2.5 shrink-0 rounded-full ring-4",
                    liveBanner.dotTone === "green"
                      ? "bg-wedly-green ring-wedly-bg-green"
                      : "bg-wedly-accent ring-wedly-bg-blue",
                  )}
                />
                <div className="min-w-0">
                  <p className="break-keep text-wedly-section font-semibold text-wedly-navy">{liveBanner.title}</p>
                  {bannerOnline && (
                    <div className="mt-1">
                      <OnlineSourceBadge online={bannerOnline} />
                    </div>
                  )}
                  <p className="break-keep text-wedly-hint text-wedly-t2">{liveBanner.description}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {liveBanner.pillText && (
                  <span className="inline-flex items-center rounded-full bg-wedly-bg-blue px-3 py-1 text-xs font-bold tabular-nums text-wedly-accent-ink">
                    {liveBanner.pillText}
                  </span>
                )}
                {bannerDeadNumber !== null && (
                  <DeadNumberAction key={bannerDeadNumber.attemptId} view={bannerDeadNumber} onMark={handleDeadNumberMark} />
                )}
                {awaitingPending && (
                  <button
                    type="button"
                    onClick={() => setDismissedPendingId(null)}
                    className="h-9 rounded-xl bg-wedly-accent px-4 text-wedly-sub font-semibold text-white hover:bg-wedly-navy"
                  >
                    통화 결과 입력
                  </button>
                )}
                {(nextWait === "call" || nextWait === "notice") && (
                  <button
                    type="button"
                    onClick={() => {
                      cancelNextWait();
                      userStoppedRef.current = true;
                      setAutoContinue(false);
                      showToast("멈췄습니다. 준비되면 「오토콜 시작」을 눌러 주세요.");
                    }}
                    className="h-9 rounded-xl border border-wedly-bd bg-white px-3.5 text-wedly-sub font-semibold text-wedly-t1 hover:bg-wedly-bg-gray"
                  >
                    잠깐 멈추기
                  </button>
                )}
              </div>
            </section>
          )}

          {/* 마지막 멈춤·시간 외 안내 */}
          {!DialWorkspace && !isRunning && !engine?.pendingResult && engine?.lastStop && (
            <div className="rounded-xl border border-wedly-bd bg-white px-4 py-2.5 text-wedly-sub text-wedly-t2">
              최근 종료 안내: <strong className="text-wedly-navy">{stopReasonText(engine.lastStop.stopReason)}</strong>
            </div>
          )}

          {/* ERP 적용 필터 요약 카드 (읽기 전용 · 라벨-값 그리드) */}
          {filterSummary && <PrimaryFilterSummaryCard filterSummary={filterSummary} />}

          {/* 오류 알림 */}
          {(rowsError || engineError) && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-wedly-bd-red bg-white px-4 py-3 shadow-sm"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-wedly-red text-xs font-bold text-white">
                !
              </div>
              <div>
                <p className="text-wedly-sub font-semibold text-wedly-t1">서버 연결을 확인해 주세요</p>
                <p className="text-wedly-hint text-wedly-t2">{rowsError || engineError}</p>
              </div>
            </div>
          )}

          {/* 필터 통과 1차 DB 표 */}
          <section className="overflow-hidden rounded-2xl border border-wedly-bd bg-white shadow-sm">
            <div className="flex flex-wrap items-center gap-2 border-b border-wedly-bd px-4 py-3">
              <input
                type="search"
                aria-label="업체 검색"
                value={searchInput}
                maxLength={SEARCH_MAX_LENGTH}
                onChange={(e) => setSearchInput(e.target.value.slice(0, SEARCH_MAX_LENGTH))}
                placeholder="상호명·대표자·연락처·주소 검색"
                className="h-9 w-64 max-w-full rounded-lg border border-wedly-bd bg-white px-3 text-wedly-sub text-wedly-t1 placeholder:text-wedly-muted focus:border-wedly-accent focus:outline-none focus:ring-2 focus:ring-wedly-accent"
              />
              <span className="inline-flex items-center rounded-full border border-wedly-bd bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-wedly-t1">
                {query
                  ? `검색 결과 ${countText(rowsData?.page.total)}`
                  : `필터 일치 ${countText(rowsData?.counts.filtered)}`}
              </span>
              <span className="ml-auto text-wedly-hint text-wedly-muted max-[560px]:hidden">
                줄을 누르면 상세 정보·히스토리 확인과 방문접수 처리가 열립니다
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] border-collapse">
                <thead className="bg-wedly-accent text-wedly-tablehead text-white">
                  <tr>
                    {/* 머리칸은 꺾지 않는다. 상호명은 날짜 칸이 앞에 들어와도 한 글자씩 세로로 꺾이지 않게 최소 폭을 둔다. */}
                    <th className="w-16 px-3 py-2.5 text-left font-semibold whitespace-nowrap">차례</th>
                    <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">{dateColumn.label}</th>
                    <th className="w-40 px-3 py-2.5 text-left font-semibold whitespace-nowrap">상호명</th>
                    <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">대표자명</th>
                    <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">연락처</th>
                    <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">사업장 주소</th>
                    <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">사업자유형</th>
                    <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">진행상태</th>
                    <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">최근 통화·메모</th>
                    <th className="w-32 px-3 py-2.5 text-left font-semibold whitespace-nowrap">방문접수</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-wedly-bd/70 text-wedly-sub text-wedly-t1">
                  {!rowsData && rowsError && !rowsLoading ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-12 text-center">
                        <p className="text-wedly-section font-semibold text-wedly-navy">목록을 불러오지 못했습니다</p>
                        <p className="mt-1 text-wedly-sub text-wedly-t2">잠시 뒤 자동으로 다시 읽습니다. 지금 읽으려면 아래 단추를 눌러 주세요.</p>
                        <button
                          type="button"
                          onClick={() => void fetchRows()}
                          className="mt-3 h-9 rounded-lg border border-wedly-bd bg-white px-3 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray"
                        >
                          다시 불러오기
                        </button>
                      </td>
                    </tr>
                  ) : !rowsData ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-12 text-center text-wedly-muted">
                        {`ERP 오토콜 필터 기준 ${dbNoun}를 불러오는 중입니다…`}
                      </td>
                    </tr>
                  ) : filterSummary && !filterSummary.enabled ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-12 text-center">
                        <p className="text-wedly-section font-semibold text-wedly-navy">
                          {texts.integrationOff}
                        </p>
                        <p className="mt-1 text-wedly-sub text-wedly-t2">
                          {texts.integrationOffHint}
                        </p>
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    query ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-12 text-center">
                          <p className="text-wedly-section font-semibold text-wedly-navy">검색 결과가 없습니다</p>
                          <p className="mt-1 text-wedly-sub text-wedly-t2">
                            상호명·대표자·연락처·주소를 다시 확인해 주세요.
                          </p>
                        </td>
                      </tr>
                    ) : (
                      <tr>
                        <td colSpan={10} className="px-4 py-12 text-center">
                          <p className="text-wedly-section font-semibold text-wedly-navy">{`조건에 맞는 ${dbNoun}가 없습니다`}</p>
                          <p className="mt-1 text-wedly-sub text-wedly-t2">
                            {texts.filterAdjustHint}
                          </p>
                        </td>
                      </tr>
                    )
                  ) : (
                    rows.map((row) => {
                      const isCurrentRow =
                        engine?.current?.entryId === row.id || engine?.pendingResult?.entryId === row.id;
                      const isHighlighted = highlightedRowId === row.id;
                      return (
                        <tr
                          key={row.id}
                          className={cn(
                            "cursor-pointer transition-colors duration-150 hover:bg-wedly-bg-page",
                            isHighlighted ? "bg-wedly-bg-green" : isCurrentRow && "bg-wedly-bg-blue",
                          )}
                          onClick={(e) => {
                            if (isRowOpenClick(e.target)) setDrawerRowId(row.id);
                          }}
                        >
                          <td className="px-3 py-2.5">
                            {isCurrentRow && row.rank !== null ? (
                              // 시안: 지금 거는 업체는 차례 번호를 파란 바탕·흰 글자로 강조한다.
                              <span
                                className="inline-flex min-w-[28px] items-center justify-center rounded-md bg-wedly-accent px-1.5 py-0.5 text-xs font-bold tabular-nums text-white"
                                aria-current="true"
                              >
                                {row.rank}
                              </span>
                            ) : isCurrentRow ? (
                              <span className="inline-flex min-w-[36px] items-center justify-center rounded-md bg-wedly-accent px-1.5 py-0.5 text-xs font-bold text-white">
                                통화
                              </span>
                            ) : row.rank !== null ? (
                              <span className="inline-flex min-w-[28px] items-center justify-center rounded-md bg-wedly-bg-gray px-1.5 py-0.5 text-xs font-bold tabular-nums text-wedly-navy">
                                {row.rank}
                              </span>
                            ) : row.otherRegion ? (
                              // 지금 걸지 않는 활성 지역 밖 줄 — 보기·찾기만 되고, 차례 칸에 까닭 글을 그대로 보인다.
                              <span
                                className="inline-flex items-center whitespace-nowrap text-wedly-hint font-semibold text-wedly-muted"
                                title={orderSkipLabel(row)}
                              >
                                {orderSkipLabel(row)}
                              </span>
                            ) : (
                              <span
                                className="inline-flex min-w-[28px] items-center justify-center text-wedly-hint text-wedly-muted"
                                title={orderSkipLabel(row)}
                              >
                                —
                                <span className="sr-only">{orderSkipLabel(row)}</span>
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                            {dateColumn.value(row) === SHEET_FIRST_AT_UNKNOWN ? (
                              <span className="text-wedly-muted">{SHEET_FIRST_AT_UNKNOWN}</span>
                            ) : (
                              dateColumn.value(row)
                            )}
                          </td>
                          <td className="min-w-[160px] px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => setDrawerRowId(row.id)}
                              className="text-left font-bold text-wedly-accent-ink underline underline-offset-[3px] hover:text-wedly-navy"
                            >
                              {row.companyName || "(상호명 없음)"}
                            </button>
                            {row.online && (
                              <div className="mt-1">
                                <OnlineSourceBadge online={row.online} />
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">{row.ceoName || "—"}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{row.phone || "—"}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className="inline-block max-w-[240px] truncate align-bottom"
                              title={row.businessAddress || undefined}
                            >
                              {row.businessAddress || "—"}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">{row.businessType || "—"}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {/* 시안: 진행상태는 모두 흰 칩이고 점 색으로만 나눈다(방문접수는 파란 점). */}
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-wedly-bd bg-white px-2.5 py-0.5 text-xs font-semibold text-wedly-t1">
                              <span className={cn("h-1.5 w-1.5 rounded-full", progressStatusDotClass(row.progressStatus, row.visited))} />
                              {row.visited ? "방문접수" : row.progressStatus || "대기"}
                            </span>
                          </td>
                          <td className="max-w-[240px] truncate px-3 py-2.5 text-wedly-t2" title={row.latestMemo}>
                            {row.latestMemo || "—"}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {row.visited ? (
                              <button
                                type="button"
                                onClick={() => setDrawerRowId(row.id)}
                                className="h-8 rounded-lg border border-wedly-bd bg-white px-2.5 text-xs font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray"
                              >
                                통합 DB 보기
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDirectVisitRow(row)}
                                className="h-8 rounded-lg border border-wedly-bd-blue bg-wedly-bg-blue px-3 text-xs font-semibold text-wedly-accent-ink transition-colors duration-150 hover:border-wedly-accent"
                              >
                                방문접수
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* 쪽 나누기 막대 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-wedly-bd bg-wedly-bg-gray/40 px-4 py-2.5">
              <span className="text-wedly-hint font-semibold tabular-nums text-wedly-t2">
                {rowsData ? formatPageRange(pageInfo) : "-"}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={rowsLoading || pageInfo.number <= 1}
                  onClick={() => goToPage(pageInfo.number - 1)}
                  className="h-8 rounded-lg border border-wedly-bd bg-white px-3 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray disabled:opacity-40"
                >
                  이전
                </button>
                <span className="min-w-[56px] text-center text-wedly-hint font-semibold tabular-nums text-wedly-navy">
                  {pageInfo.number} / {pageInfo.pages}
                </span>
                <button
                  type="button"
                  disabled={rowsLoading || pageInfo.number >= pageInfo.pages}
                  onClick={() => goToPage(pageInfo.number + 1)}
                  className="h-8 rounded-lg border border-wedly-bd bg-white px-3 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray disabled:opacity-40"
                >
                  다음
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-wedly-bd px-4 py-2.5 text-wedly-hint text-wedly-t2">
              <span>{texts.filterBasis} · 30초마다 자동 동기화</span>
              <span>{listFooterNote(slackRegionOn)}</span>
            </div>
          </section>
        </>
      )}

      {/* 통화 창 하나 — 전화를 거는 순간부터 결과 저장까지. 같은 시도 번호면 창을 닫았다 다시 떠도 적던 결과·메모·방문일시가 남는다(저장하면 비운다) */}
      {windowTarget && (DialWorkspace ? null : (
        <PrimaryResultModal
          key={windowTarget.id}
          mode="attempt"
          phase={windowTarget.phase}
          connected={windowTarget.connected}
          companyName={windowTarget.companyName}
          phoneText={windowRow?.phone || windowTarget.phoneMasked}
          phoneMasked={windowTarget.phoneMasked}
          addressText={windowRow?.businessAddress || ""}
          detailRow={windowRow}
          callingDetail={windowRow}
          uploadList={uploadList}
          detailLoadFailed={windowLoadFailedId === windowTarget.id && !windowRow}
          visitTimes={buildCallVisitTimesView({
            answer: visitTimesAnswer,
            schedule: timeNoticeView.schedule,
            detailFailed: windowLoadFailedId === windowTarget.id && !windowRow,
          })}
          deadNumber={windowTarget.deadNumber}
          onMarkDeadNumber={handleDeadNumberMark}
          // 0.9.8 NO.940 창이 덮은 막대가 「멈춤」일 때만 창에도 멈춤을 둔다 — 멈춘 뒤 폰이 아직 끊지 않은 몇 초 동안 다시 눌려 멈춤이 또 가지 않게.
          onStopAutocall={barAction === "stop" ? () => void handleStopAutocall() : undefined}
          stopping={busyAction === "stop"}
          getDraft={() => callDraftRef.current.get(windowTarget.id) ?? null}
          onDraftChange={(d) => {
            recordCallDraft(callDraftRef.current, savedAttemptIdsRef.current, windowTarget.id, d, isBlankCallDraft(d));
          }}
          onClose={() =>
            windowTarget.phase === "result"
              ? setDismissedPendingId(windowTarget.id)
              : setDismissedCallId(windowTarget.id)
          }
          onSubmit={handleAttemptResultSubmit}
          validateBeforeSave={validatorFor(windowTarget.companyName)}
        />
      ))}

      {/* 목록·상세창 직접 방문접수 모달 */}
      {directVisitRow && (
        <PrimaryResultModal
          key={`direct-${directVisitRow.id}`}
          mode="direct-visit"
          companyName={directVisitRow.companyName}
          phoneText={directVisitRow.phone}
          addressText={directVisitRow.businessAddress}
          detailRow={directVisitRow}
          initialPick="방문접수"
          onClose={() => setDirectVisitRow(null)}
          onSubmit={handleDirectVisitSubmit}
          validateBeforeSave={validatorFor(directVisitRow.companyName)}
        />
      )}

      {/* 업체 상세 우측 패널 */}
      {drawerRowId && (
        <PrimaryDetailDrawer
          key={drawerRowId}
          entryId={drawerRowId}
          initialRow={drawerInitialRow}
          erpBaseUrl={erpBaseUrl}
          rowUrl={endpoints.row}
          reloadToken={drawerReloadToken}
          onClose={() => setDrawerRowId(null)}
          onOpenDirectVisit={(r) => {
            setDrawerRowId(null);
            setDirectVisitRow(r);
          }}
          onAddComment={handleAddComment}
          onPatchFields={handlePatchFields}
          onNotify={(message) => showToast(message)}
          validateMemo={validatorFor(drawerInitialRow?.companyName ?? "")}
        />
      )}

      {/* NO.981 슬랙 섭외 요청 지역·시간 변경 안내 — 확인을 눌러야 닫힌다(Esc·바깥 누름 막힘). 저장 전 경고 창이 떠 있는 동안은 그 아래에 둔다 */}
      <SlackTimeNoticeModal
        open={timeNoticeView.modalOpen && scheduleWarning === null}
        items={timeNoticeView.schedule?.items ?? []}
        changes={timeNoticeView.changes}
        matchedItemIds={matchedNoticeIds}
        updatedAt={timeNoticeView.schedule?.updatedAt ?? null}
        dialAfterConfirm={nextWait === "notice" || timeNoticeView.holding}
        onConfirm={confirmTimeNotice}
      />

      {/* 저장 전 「기록한 날짜·시간이 요청과 다릅니다」 경고 — 입력 수정하기 / 그대로 저장 */}
      <HistoryMismatchModal
        open={scheduleWarning !== null}
        mismatch={scheduleWarning?.mismatch ?? null}
        companyName={scheduleWarning?.companyName ?? ""}
        sourceLabel={scheduleWarning?.sourceLabel ?? ""}
        onEdit={onScheduleEdit}
        onForceSave={onScheduleForceSave}
      />

      {/* 한 바퀴 끝 알림 — 공용 창. 다시 걸기·새 필터 설정·닫기 */}
      {roundSnap && (
        <AutocallRoundDialog
          caption={roundCaption}
          chips={staffFilterLabels ?? []}
          round={roundSnap}
          busy={busyAction === "round" || busyAction === "start"}
          onRestart={restartRoundFromDialog}
          onNewFilter={openNewFilterFromDialog}
          onClose={() => setRoundSnap(null)}
          onRedial={roundSnap.allToday && redialOffered ? openRedialFromRound : undefined}
        />
      )}

      {/* NO.1090 오늘 건 번호 다시 걸기 확인 — 공용 창. 한 바퀴 끝 창 뒤에 그려 그 위에 보인다 */}
      {redialSnap && (
        <AutocallRedialDialog
          caption={roundCaption}
          redial={redialSnap}
          busy={busyAction === "round" || busyAction === "start"}
          onStart={startRedialFromDialog}
          onClose={() => setRedialSnap(null)}
        />
      )}

      {/* 업무폰 페어링 번호 모달 */}
      {pairingInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-wedly-navy/40 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            // 시안: 작은 창은 바깥을 눌러도 닫힌다
            if (e.target === e.currentTarget) setPairingInfo(null);
          }}
        >
          <div className="animate-modal-in w-full max-w-[420px] rounded-2xl border border-wedly-bd bg-white p-5 shadow-xl">
            <h2 className="text-wedly-section font-semibold text-wedly-navy">업무폰 연결 번호</h2>
            <p className="mt-1 text-wedly-sub text-wedly-t2">
              안드로이드 업무폰 오토콜 앱을 열고 아래 8자리 번호를 입력해 주세요.
            </p>
            <div className="my-4 rounded-xl border border-wedly-bd-blue bg-wedly-bg-blue py-4 text-center text-wedly-value font-bold tracking-widest tabular-nums text-wedly-navy">
              {formatCode(pairingInfo.code)}
            </div>
            <p className="text-wedly-hint text-wedly-muted">
              만료 시각: {formatTime(pairingInfo.expiresAt)} · 연결이 끝나면 이 창이 자동으로 닫힙니다.
            </p>
            <div className="mt-4 flex items-center justify-between gap-2">
              {appDownloadOn ? (
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = endpoints.engineApp;
                  }}
                  className="text-wedly-hint font-semibold text-wedly-accent-ink underline underline-offset-2"
                >
                  안드로이드 앱 다운로드
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setPairingInfo(null)}
                className="h-9 rounded-xl border border-wedly-bd bg-white px-4 text-wedly-sub font-semibold text-wedly-t1 hover:bg-wedly-bg-gray"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 연결된 업무폰 정보/해제 모달 */}
      {deviceModalOpen && engine?.device && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-wedly-navy/40 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeviceModalOpen(false);
          }}
        >
          <div className="animate-modal-in flex max-h-[90vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-wedly-bd bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-wedly-bd px-5 py-4">
              <h2 className="text-wedly-section font-semibold text-wedly-navy">연결된 업무폰</h2>
              <button
                type="button"
                onClick={() => setDeviceModalOpen(false)}
                aria-label="닫기"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-wedly-muted hover:bg-wedly-bg-gray hover:text-wedly-navy"
              >
                ✕
              </button>
            </div>
            <div className="overflow-y-auto px-5 py-4">
              <dl className="grid grid-cols-[108px_1fr] gap-2 rounded-xl border border-wedly-bd bg-wedly-bg-gray p-3.5 text-wedly-sub max-[560px]:grid-cols-[92px_1fr]">
                <dt className="text-wedly-t2">기기</dt>
                <dd className="font-semibold text-wedly-t1">{engine.device.model || "안드로이드"}</dd>
                <dt className="text-wedly-t2">앱 버전</dt>
                <dd className="tabular-nums font-semibold text-wedly-t1">{engine.device.appVersion || "—"}</dd>
                <dt className="text-wedly-t2">상태</dt>
                <dd className="font-semibold text-wedly-t1">{engine.device.online ? "연결됨" : "오프라인"}</dd>
                <dt className="text-wedly-t2">통화 읽기</dt>
                <dd className="font-semibold text-wedly-t1">{engine.device.dialerRole ? "허용됨" : "미허용"}</dd>
              </dl>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-wedly-bd px-5 py-3">
              <button
                type="button"
                disabled={busyAction === "unlink"}
                onClick={() => void handleUnlinkDevice()}
                className="h-9 rounded-xl border border-wedly-bd-red bg-white px-3.5 text-wedly-sub font-semibold text-wedly-red-ink hover:bg-wedly-bg-red disabled:opacity-50"
              >
                {busyAction === "unlink" ? "해제 중…" : "연결 해제"}
              </button>
              <button
                type="button"
                onClick={() => setDeviceModalOpen(false)}
                className="h-9 rounded-xl border border-wedly-bd bg-white px-4 text-wedly-sub font-semibold text-wedly-t1 hover:bg-wedly-bg-gray"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 오늘 통화 내역 모달 */}
      {todayModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-wedly-navy/40 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTodayModalOpen(false);
          }}
        >
          <div className="animate-modal-in flex max-h-[85vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-wedly-bd bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-wedly-bd px-5 py-4">
              <h2 className="text-wedly-section font-semibold text-wedly-navy">오늘 통화 내역</h2>
              <button
                type="button"
                onClick={() => setTodayModalOpen(false)}
                aria-label="닫기"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-wedly-muted hover:bg-wedly-bg-gray"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {(engine?.today.rows ?? []).length === 0 ? (
                <p className="py-10 text-center text-wedly-sub text-wedly-muted">
                  {engine ? "오늘 통화한 기록이 없습니다." : `${notReadText(engineError)}.`}
                </p>
              ) : (
                <ul className="divide-y divide-wedly-bd/60 overflow-hidden rounded-xl border border-wedly-bd">
                  {(engine?.today.rows ?? []).map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                      <div>
                        <p className="text-wedly-sub font-semibold text-wedly-navy">{item.companyName}</p>
                        <p className="text-wedly-hint tabular-nums text-wedly-muted">
                          {formatTodayCallLine({
                            phoneMasked: item.phoneMasked,
                            time: formatTime(item.at),
                            ringSec: item.ringSec,
                            talkSec: item.talkSec,
                          })}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                          item.result === "방문접수"
                            ? "bg-wedly-bg-blue text-wedly-accent-ink"
                            : "border border-wedly-bd bg-white text-wedly-t1",
                        )}
                      >
                        {item.result || (item.connected ? "결과 대기" : "진행 중")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex justify-end border-t border-wedly-bd px-5 py-3">
              <button
                type="button"
                onClick={() => setTodayModalOpen(false)}
                className="h-9 rounded-xl border border-wedly-bd bg-white px-4 text-wedly-sub font-semibold text-wedly-t1 hover:bg-wedly-bg-gray"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 최고 관리자 접근 권한 설정 모달 */}
      {accessOpen &&
        accessManage?.({
          onClose: () => setAccessModalOpen(false),
          onSaved: () => {
            setAccessModalOpen(false);
            showToast("접근 권한을 저장했습니다.");
          },
        })}

      {/* 하단 알림 토스트 */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 z-[60] flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center gap-3 rounded-xl bg-wedly-navy px-4 py-2.5 text-wedly-sub font-semibold text-white shadow-xl"
        >
          <span className="break-keep">{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.action?.onClick;
                setToast(null);
                fn?.();
              }}
              className="shrink-0 rounded-lg bg-wedly-accent px-2.5 py-1 text-xs font-bold text-white hover:bg-white hover:text-wedly-navy"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
