// 컨설턴트 앱 「1차 DB 오토콜」 화면 순수 판단 도우미 — 문구·필터 칩·쪽 범위·변경 칸 고르기.
import { AUTOCALL_STAFF_RESULTS, type AutocallStaffResult } from "../rules";
import { formatReasonSplit } from "../rules/end-reason";
import { deadNumberViewOf, type DeadNumberView } from "../screen/dead-number";
import type { OnlineSource } from "./online-source";
import type {
  EngineState,
  ExternalPrimaryFilterSummary,
  ExternalPrimaryPageInfo,
  ExternalPrimaryRow,
  ExternalPrimaryRowsData,
  PrimaryCallSource,
  VisitFieldName,
} from "./types";

/** 공용 결과 목록(AUTOCALL_STAFF_RESULTS) 그대로 쓰되, 방문접수만 맨 앞에 둔다. */
export const PRIMARY_STAFF_RESULT_CHOICES: readonly AutocallStaffResult[] = [
  "방문접수",
  ...AUTOCALL_STAFF_RESULTS.filter((r) => r !== "방문접수"),
];

/** 구글 시트 첫 등록일을 모를 때 보이는 글 — ERP 등록일로 대신 채우지 않는다 */
export const SHEET_FIRST_AT_UNKNOWN = "확인 안 됨";

/** 구글 시트 첫 등록일 표시 — YYYY-MM-DD 꼴만 그대로 보이고, 비었거나 다른 꼴이면 「확인 안 됨」 */
export function sheetFirstAtLabel(value: string | undefined): string {
  const v = (value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : SHEET_FIRST_AT_UNKNOWN;
}

/** 날짜 칸의 이름과 값 — 지정 DB(업로드) 줄은 올린 날, 1차 DB 줄은 구글 시트 첫 등록일. 목록·수신거부 탭·상세·통화 창이 함께 쓴다. */
export function primaryDateColumn(uploaded: boolean) {
  return {
    label: uploaded ? ("DB 올린 날" as const) : ("구글 시트 첫 등록일" as const),
    value: (row: Partial<Pick<ExternalPrimaryRow, "sheetFirstAt" | "uploadedAt">>) =>
      sheetFirstAtLabel(uploaded ? row.uploadedAt : row.sheetFirstAt),
  };
}

export function stopReasonText(reason: string): string {
  const map: Record<string, string> = {
    connected: "통화가 연결돼 일시 정지했습니다.",
    "staff-stop": "사용자가 오토콜을 멈췄습니다.",
    "round-done": "필터 안 번호를 한 바퀴 다 걸었습니다.",
    empty: "지금 걸 수 있는 번호가 모두 끝났습니다.",
    hours: "오토콜 발신 가능 시간이 종료돼 멈췄습니다.",
    "device-lost": "업무폰 연결이 끊겨 멈췄습니다.",
    incoming: "걸려 온 전화가 있어 멈췄습니다.",
    "dialer-role": "업무폰 통화 읽기 권한이 꺼져 멈췄습니다.",
    "dial-failed": "업무폰 발신에 실패해 멈췄습니다.",
    "auth-revoked": "이 탭을 쓸 권한이 없어져 멈췄습니다.",
    unpaired: "업무폰 연결이 끊겨 멈췄습니다.",
    "device-changed": "다른 업무폰이 연결돼 멈췄습니다.",
    "list-changed": "쓰는 DB가 바뀌어 멈췄습니다. 「오토콜 시작」을 누르면 새 DB로 겁니다.",
  };
  return map[reason] || "오토콜이 멈췄습니다.";
}

/** 건수 글 — 아직 못 읽은 수(undefined)는 「0건」이 아니라 「-」다. 0건은 읽어서 0일 때만 적는다. */
export function countText(count: number | undefined): string {
  return count === undefined ? "-" : `${count.toLocaleString("ko-KR")}건`;
}

export function formatPageRange(page: Pick<ExternalPrimaryPageInfo, "number" | "size" | "total">): string {
  if (page.total <= 0) return "전체 0건";
  const size = Math.max(1, page.size);
  const num = Math.max(1, page.number);
  const start = Math.min(page.total, (num - 1) * size + 1);
  const end = Math.min(page.total, start + size - 1);
  return `전체 ${page.total.toLocaleString("ko-KR")}건 중 ${start.toLocaleString("ko-KR")}–${end.toLocaleString("ko-KR")}`;
}

export function pickChangedPrimaryFields(
  row: Pick<ExternalPrimaryRow, "companyName" | "phone" | "businessAddress" | "businessType">,
  draft: { companyName: string; phone: string; businessAddress: string; businessType: string },
): Record<string, string> {
  const changed: Record<string, string> = {};
  const nextCompany = draft.companyName.trim();
  const nextPhone = draft.phone.trim();
  const nextAddress = draft.businessAddress.trim();
  const nextBizType = draft.businessType.trim();

  if (nextCompany !== row.companyName.trim()) changed["02상호명"] = nextCompany;
  if (nextPhone !== row.phone.trim()) changed["04연락처"] = nextPhone;
  if (nextAddress !== row.businessAddress.trim()) changed.businessAddress = nextAddress;
  if (nextBizType !== row.businessType.trim()) changed.businessType = nextBizType;
  return changed;
}

/**
 * 결과를 저장한 뒤 다음 번호로 넘어갈 때 할 일.
 * - wait: 받은 통화가 아직 이어진다 — 끊길 때까지 기다린다(지금 걸면 ERP 가 「이미 진행 중」으로 거절해 이어지지 않는다).
 * - cancel: 이미 오토콜이 돌고 있다 — 또 시작하지 않는다.
 * - dial: 바로 건다.
 */
export function nextCallStep(engine: Pick<EngineState, "run" | "current"> | null): "wait" | "cancel" | "dial" {
  if (engine?.run && engine.run.status !== "stopped") return "cancel";
  if (engine?.current) return "wait";
  return "dial";
}

/** 시안 bar-button-states: 걸지 않을 때 말고는 「오토콜 멈춤」만 — 통화 중·결과 대기(이어 걸기 켜짐)·다음 번호 대기도 멈춤이다.
 *  (시안은 phase 가 idle 이 아니면 멈춤: dialing·talking·await·next·missed.)
 *  받은 통화(기계음 포함) 중에 누르면 ERP 가 그 실행을 「받음」으로 닫고 폰에 끊기(hangup)를 보낸다(ERP flow.ts nextDeviceAction)
 *  — 이어 걸기도 꺼진다. ERP 는 도는 실행이 없어도 멈춤을 성공으로 답한다.
 *  멈춤 요청이 끝날 때까지도 멈춤(「멈추는 중…」)으로 두어, 두 번 누른 둘째 누름이 「오토콜 시작」에 닿지 않게 한다. */
export function controlBarAction(state: {
  isRunning: boolean;
  stopping: boolean;
  nextPending: boolean;
  autoContinuing: boolean;
  awaitingResult: boolean;
  /** 전화가 연결돼 통화 중(결과 대기 전) */
  inCall: boolean;
  roundDone: boolean;
}): "stop" | "restart" | "start" {
  const callOpen = state.awaitingResult || state.inCall;
  if (state.isRunning || state.stopping || state.nextPending || (state.autoContinuing && callOpen)) {
    return "stop";
  }
  return state.roundDone ? "restart" : "start";
}

/** 사람이 「오토콜 멈춤」을 누른 통화를 브라우저에 남기는 열쇠 — 새로 고침·같은 브라우저의 다른 탭도 이 기록을 본다. */
export const USER_STOP_STORAGE_KEY = "wedly:primary-autocall:user-stop";

/** 섭외 지역·시간 안내 확인 사본을 브라우저에 남기는 열쇠 — ERP·일루아 화면이 같은 키를 쓴다. */
export const NOTICE_SEEN_STORAGE_KEY = "wedly:primary-autocall:slack-notice-seen";

/** 멈춘 통화(시도) 번호를 남길 글. 걸린 통화가 없으면 남길 것이 없다(null). */
export function userStopMarker(attemptId: string | null | undefined): string | null {
  return attemptId ? JSON.stringify({ attemptId }) : null;
}

function stoppedAttemptId(marker: string | null): string | null {
  if (!marker) return null;
  try {
    const parsed: unknown = JSON.parse(marker);
    if (parsed && typeof parsed === "object" && typeof (parsed as { attemptId?: unknown }).attemptId === "string") {
      return (parsed as { attemptId: string }).attemptId;
    }
  } catch {
    // 깨진 기록은 없는 것으로 본다.
  }
  return null;
}

/** 브라우저 기록이 이 통화(시도)를 사람이 멈췄다고 하는가 — 저장한 통화를 다른 탭에서 멈췄으면 다음 번호를 걸지 않는다. */
export function stoppedForAttempt(marker: string | null, attemptId: string | null | undefined): boolean {
  return Boolean(attemptId) && stoppedAttemptId(marker) === attemptId;
}

/**
 * 상태를 새로 읽었을 때 이어 걸기를 어떻게 할지.
 * ERP 는 통화 중 멈춤과 통화가 끝나 저절로 닫힌 실행을 똑같이 stopReason "connected" 로 남긴다.
 * 그래서 사람이 그 통화에서 멈춘 기록(브라우저)이 있으면 되살리지 않고 끈다 — 결과를 저장해도 다음 번호가 걸리지 않게.
 * - keep: 이 화면에서 이미 멈췄거나 판단할 것이 없다.
 * - stop: 같은 통화를 사람이 멈췄거나(새로 고침·다른 탭) 쓰는 DB 가 바뀌어 멈췄다(NO.1062) — 이어 걸기를 끈다.
 * - revive: 오토콜이 돌고 있거나 돌던 통화가 결과를 기다린다 — 이어 걸기를 켠다.
 */
export function autoContinueFromState(
  next: {
    run: unknown;
    pendingResult: { id: string } | null;
    lastStop?: { stopReason?: string | null } | null;
  },
  userStopped: boolean,
  marker: string | null,
): "keep" | "stop" | "revive" {
  if (userStopped) return "keep";
  // 새 DB 로는 사람이 「오토콜 시작」을 눌러야 건다 — 안내(「최근 종료 안내」) 없이 이어 걸지 않는다.
  if (!next.run && next.lastStop?.stopReason === "list-changed") return "stop";
  if (next.pendingResult && stoppedAttemptId(marker) === next.pendingResult.id) return "stop";
  if (next.run || (next.pendingResult && next.lastStop?.stopReason === "connected")) return "revive";
  return "keep";
}

/** 한 칸짜리 진행 표시는 자기 동작 표시일 때만 지운다 — 시작이 끝나면서 「멈추는 중…」을 지우지 않게. */
export function clearBusyIfMine(mine: string): <T extends string>(current: T) => T | "" {
  return (current) => (current === mine ? "" : current);
}

export function formatMissingVisitFieldsError(missing: readonly string[]): string {
  return `통합 DB 관리 등록을 위해 빠진 필수 칸(${missing.join("·")})을 채워 주세요.`;
}

export function buildDirectVisitToast(
  companyName: string,
  handoff?: { status?: string } | null,
): string {
  const name = companyName.trim() || "업체";
  switch (handoff?.status) {
    case "created":
      return `${name} 방문접수가 통합 DB 관리에 자동 등록됐습니다. #협업-하이브 알림도 함께 나갑니다.`;
    case "linked":
      return `${name} 방문접수가 이미 등록된 업체와 연결됐습니다. #협업-하이브 알림도 함께 나갑니다.`;
    case "synced":
      return `${name} 방문접수가 통합 DB 관리에 자동 등록됐습니다.`;
    default:
      return `${name} 방문접수를 저장했습니다. 통합 DB 관리 등록은 서버에서 이어서 처리됩니다.`;
  }
}

export function buildAttemptResultToast(
  companyName: string,
  result: string,
  willAutoContinue: boolean,
): string {
  const name = companyName.trim() || "업체";
  const base =
    result === "방문접수"
      ? `${name} 방문접수를 저장했습니다. 통합 DB 관리 등록과 #협업-하이브 알림이 이어서 처리됩니다.`
      : `${name} 통화 결과(${result})를 저장했습니다.`;
  return willAutoContinue ? base : `${base} 다음 업체는 「오토콜 시작」을 눌러 걸어 주세요.`;
}

export interface SummarySubtitles {
  filtered: string;
  callable: string;
  attempts: string;
  /** 오늘 총 발신 시간·미연결 내역(NO.989) — 서버가 칸을 실을 때만 */
  attemptsDetail?: string;
  visits: string;
}

/**
 * 「오늘 방문접수 전환」 카드 숫자 — 서버가 처리 기록으로 셈한 값(today.totals.visits)을 쓴다(NO.927).
 * 단추로 넘긴 방문접수·ERP 대신 입력은 오늘 통화 줄에 「방문접수」 결과가 없으므로, 서버 값이 없을 때(옛 서버)만 통화 줄로 센다.
 */
export function todayVisitCount(today: EngineState["today"] | null | undefined): number {
  if (!today) return 0;
  const visits = today.totals.visits;
  if (typeof visits === "number" && Number.isFinite(visits)) return visits;
  return today.rows.filter((r) => r.result === "방문접수").length;
}

export function buildSummarySubtitles(
  rowsData: ExternalPrimaryRowsData | null,
  engine: EngineState | null,
): SummarySubtitles {
  const total = rowsData?.counts.total ?? 0;
  const filtered = rowsData?.counts.filtered ?? 0;
  const callable = rowsData?.counts.callable ?? 0;
  const otherRegion = Math.max(0, rowsData?.counts.otherRegion ?? 0);
  const blocked = Math.max(0, total - filtered);
  // 노출 수(filtered)에는 다른 지역 줄이 들어 있다 — 통화 완료·제외 수에서 빼고 따로 보인다.
  const excluded = Math.max(0, filtered - callable - otherRegion);

  const filteredText =
    rowsData && !rowsData.filterSummary.enabled
      ? "ERP에서 연동이 꺼져 있습니다"
      : `전체 ${total.toLocaleString("ko-KR")}건 중 필터 외 ${blocked.toLocaleString("ko-KR")}건 차단`;

  const callableText = rowsData?.round?.done
    ? "한 바퀴 완료 · 다시 걸기 가능"
    : `통화 완료·제외 ${excluded.toLocaleString("ko-KR")}건${
        otherRegion >= 1 ? ` · 다른 지역 ${otherRegion.toLocaleString("ko-KR")}건` : ""
      }`;

  const connected = engine?.today.totals.connected ?? 0;
  const noAnswer = engine?.today.totals.noAnswer ?? 0;
  // 0.9.14 기계 응답(NO.975)은 값이 있고 0 보다 클 때만 붙인다 — 옛 서버(칸 없음)·기계 응답이 없는 날은 지금 문구 그대로.
  const machine = engine?.today.totals.machine;
  const machineText = typeof machine === "number" && machine > 0 ? ` · 기계 응답 ${machine.toLocaleString("ko-KR")}건` : "";

  // 0.9.17 오늘 총 발신 시간·미연결 내역(NO.989) — 서버가 칸을 실을 때만 두 번째 줄을 만든다.
  const detailParts: string[] = [];
  const dialSec = engine?.today.totals.dialSec;
  if (typeof dialSec === "number" && Number.isFinite(dialSec)) {
    // 콜 통계 탭과 같은 꼴(「N시간 M분」) — 같은 화면 두 탭이 같은 숫자를 다르게 읽히지 않게.
    detailParts.push(`총 발신 시간 ${formatCallSpan(dialSec)}`);
  }
  const reasonSplit = formatReasonSplit(engine?.today.totals.notConnectedByReason);
  if (reasonSplit) {
    detailParts.push(`미연결 ${reasonSplit}`);
  }
  const attemptsDetail = detailParts.join(" · ");

  return {
    filtered: filteredText,
    callable: callableText,
    attempts: `연결 ${connected.toLocaleString("ko-KR")} · 부재 자동 처리 ${noAnswer.toLocaleString("ko-KR")}건${machineText}`,
    ...(attemptsDetail ? { attemptsDetail } : {}),
    visits: "통합 DB 관리 자동 등록",
  };
}

export type FilterChipTone = "accent" | "green" | "gold" | "muted" | "blue";

export interface FilterChip {
  key: string;
  tone: FilterChipTone;
  text: string;
}

/** 필터 띠 칩의 겉모양 — 「내 필터」(blue)만 ERP 적용 필터 요약과 같은 파란 알약이고 점이 없다. 나머지는 흰 알약 + 색 점. */
export function filterChipClass(tone: FilterChipTone): string {
  return tone === "blue"
    ? "inline-flex items-center gap-1.5 rounded-full border border-wedly-bd-blue bg-wedly-bg-blue px-2.5 py-0.5 text-xs font-semibold text-wedly-accent-ink"
    : "inline-flex items-center gap-1.5 rounded-full border border-wedly-bd bg-white px-2.5 py-0.5 text-xs font-semibold text-wedly-t1";
}

export function filterChipDotClass(tone: FilterChipTone): string | null {
  switch (tone) {
    case "blue":
      return null;
    case "green":
      return "bg-wedly-green";
    case "gold":
      return "bg-wedly-gold-ink";
    case "muted":
      return "bg-wedly-muted";
    default:
      return "bg-wedly-accent";
  }
}

export function buildFilterChips(filterSummary: ExternalPrimaryFilterSummary): FilterChip[] {
  const chips: FilterChip[] = [
    { key: "tab", tone: "accent", text: `기준 탭: ${filterSummary.tabLabel}` },
  ];

  filterSummary.targetFilterLabels.forEach((lbl, idx) => {
    chips.push({ key: `tf-${idx}`, tone: "accent", text: lbl });
  });

  // 직원이 오토콜 설정에서 고른 내 오토콜 필터 — ERP 적용 필터 요약의 「내 필터 · …」 칩과 같다(칸을 아직 안 주는 옛 ERP 는 빈 목록)
  (filterSummary.staffFilterLabels ?? []).forEach((lbl, idx) => {
    chips.push({ key: `sf-${idx}`, tone: "blue", text: `내 필터 · ${lbl}` });
  });

  // 지역 조건이 관리자 대상 조건에 있든 내 필터에 있든, 이미 지역을 좁혔으면 「지역: 전국」을 붙이지 않는다
  const hasRegionFilter = [...filterSummary.targetFilterLabels, ...(filterSummary.staffFilterLabels ?? [])].some(
    (lbl) => lbl.startsWith("지역") || lbl.startsWith("사업장 주소"),
  );
  if (!hasRegionFilter && !filterSummary.slackAutoEnabled) {
    chips.push({ key: "region-all", tone: "accent", text: "지역: 전국" });
  }

  if (filterSummary.slackAutoEnabled) {
    const regionText =
      filterSummary.slackRegions.length > 0 ? filterSummary.slackRegions.join("·") : "지금 요청 없음";
    chips.push({
      key: "slack",
      tone: "green",
      text: `슬랙 지역 자동 연동 ON (${regionText})`,
    });
  }

  if (filterSummary.excludeStatuses.length > 0) {
    chips.push({
      key: "exclude",
      tone: "muted",
      text: `제외 상태: ${filterSummary.excludeStatuses.join("·")}`,
    });
  }

  chips.push({
    key: "hours",
    tone: "gold",
    text: `발신 시간: 평일 ${filterSummary.hours.start}~${filterSummary.hours.end}`,
  });

  return chips;
}

/**
 * 결과 저장 뒤 다음 번호를 기다리거나 거는 상태.
 * - call: 결과를 저장했는데 통화가 아직 이어져 끊기기를 기다린다
 * - notice: 섭외 지역·시간 변경 안내 확인을 기다린다
 * - dial: 다음 번호를 거는 요청을 보내는 중
 */
export type NextWait = null | "call" | "notice" | "dial";

export interface LiveBannerCopy {
  kind: "connected" | "next" | "dialing" | "no-answer" | "preparing" | "holding";
  dotTone: "green" | "accent";
  title: string;
  description: string;
  pillText?: string;
}

function findLatestTodayRow(engine: EngineState | null) {
  const list = engine?.today.rows ?? [];
  if (list.length === 0) return null;
  let latest = list[0];
  let latestTs = Date.parse(latest.at);
  for (let i = 1; i < list.length; i += 1) {
    const row = list[i];
    const ts = Date.parse(row.at);
    if (Number.isNaN(latestTs) || (!Number.isNaN(ts) && ts > latestTs)) {
      latest = row;
      latestTs = ts;
    }
  }
  return latest;
}

/**
 * 통화 띠에 보일 온라인 DB 표시 — buildLiveBannerCopy 가 이름을 적는 업체와 같은 업체의 것만 돌려준다.
 * 그 업체 id 로 찾은 값이 없으면 null(다른 업체의 온라인 표시를 보이지 않는다).
 */
export function liveBannerOnline(
  engine: EngineState | null,
  nextWait: NextWait,
  nextTarget: ExternalPrimaryRowsData["next"],
  onlineOfEntry: (entryId: string) => OnlineSource | null | undefined,
): OnlineSource | null {
  if (engine?.pendingResult) return onlineOfEntry(engine.pendingResult.entryId) ?? null;
  if (nextWait === "call" && engine?.current) return onlineOfEntry(engine.current.entryId) ?? null;
  if (nextWait !== null) return nextTarget?.online ?? null;
  if (engine?.current) return onlineOfEntry(engine.current.entryId) ?? null;
  return null;
}

export function buildLiveBannerCopy(
  engine: EngineState | null,
  nextWait: NextWait,
  nextTarget: { id: string; companyName: string } | null,
): LiveBannerCopy | null {
  if (engine?.pendingResult) {
    return {
      kind: "connected",
      dotTone: "green",
      title: `통화 연결됨 · ${engine.pendingResult.companyName} (${engine.pendingResult.phoneMasked})`,
      description: "통화를 마친 뒤 결과를 선택하고 저장해 주세요.",
    };
  }

  if (nextWait === "call" && engine?.current) {
    return {
      kind: "next",
      dotTone: "green",
      title: `통화 중 · ${engine.current.companyName} (${engine.current.phoneMasked})`,
      description: "결과를 저장했습니다. 통화가 끝나면 바로 다음 번호로 전화를 겁니다.",
      pillText: "통화가 끝나면 바로 발신",
    };
  }

  if (nextWait === "notice") {
    return {
      kind: "next",
      dotTone: "accent",
      title: `다음 업체 · ${nextTarget?.companyName || "다음 업체"}`,
      description: "섭외 지역·시간 변경 안내를 확인하면 바로 다음 번호로 전화를 겁니다.",
      pillText: "안내 확인 후 발신",
    };
  }

  if (nextWait === "dial" || nextWait === "call") {
    return {
      kind: "next",
      dotTone: "accent",
      title: `다음 업체 · ${nextTarget?.companyName || "다음 업체"}`,
      description: "결과를 저장했습니다. 바로 다음 번호로 전화를 겁니다.",
      pillText: "바로 발신",
    };
  }

  if (engine?.current) {
    if (engine.current.status === "active") {
      return {
        kind: "connected",
        dotTone: "green",
        title: `통화 연결됨 · ${engine.current.companyName} (${engine.current.phoneMasked})`,
        description: "통화를 마친 뒤 결과를 선택하고 저장해 주세요.",
      };
    }
    return {
      kind: "dialing",
      dotTone: "accent",
      title: `자동 발신 중 · ${engine.current.companyName} (${engine.current.phoneMasked})`,
      description: "업무폰에서 전화를 걸고 있습니다. 받지 않으면 부재로 자동 기록 후 다음 번호로 넘어갑니다.",
    };
  }

  const isRunning = Boolean(engine?.run && engine.run.status !== "stopped");
  if (!isRunning) return null;

  if (engine?.primary?.slackNoticeAck?.holding === true) {
    return {
      kind: "holding",
      dotTone: "accent",
      title: "섭외 지역·시간 변경 확인 필요",
      description: "섭외 지역·시간이 바뀌어 다음 번호를 잠시 멈췄습니다. 안내를 확인하면 이어서 겁니다.",
      pillText: "안내 확인 후 발신",
    };
  }

  const latest = findLatestTodayRow(engine);
  if (latest?.result === "부재") {
    return {
      kind: "no-answer",
      dotTone: "accent",
      title: `부재 자동 기록 완료 · ${latest.companyName} → 다음 업체 자동 발신`,
      description: "기다림 없이 다음 번호로 자동으로 넘어갑니다.",
    };
  }

  return {
    kind: "preparing",
    dotTone: "accent",
    title: "다음 번호 자동 준비 중",
    description: "업무폰이 ERP 서버에서 다음 오토콜 대상 번호를 받아오는 중입니다.",
  };
}

export function progressStatusDotClass(status: string, visited: boolean): string {
  if (visited || status === "방문접수") return "bg-wedly-accent";
  if (status === "가망") return "bg-wedly-green";
  if (status === "부재" || status === "재통화") return "bg-wedly-gold-ink";
  if (status === "수신거부" || status === "결번" || status === "거절") return "bg-wedly-red";
  return "bg-wedly-purple";
}

export function sidebarNoticeInfo(
  isExclusive: boolean,
  partner: string | undefined,
  isSuper: boolean,
  pathname: string,
): { title: string; body: string } | null {
  if (isExclusive) {
    const clean = (partner ?? "").trim();
    return {
      title: clean ? `${clean} 전용 권한 적용됨` : "전용 권한 적용됨",
      body: "다른 메뉴와 전체 1차 DB는 보이지 않습니다.",
    };
  }
  if (isSuper && (pathname === "/primary-autocall" || pathname.startsWith("/primary-autocall/"))) {
    return {
      title: "최고 관리자 보기",
      body: "이 탭의 「접근 권한 설정」에서 허용 계정과 소속을 정합니다.",
    };
  }
  return null;
}

/** 시안 start(): 연동이 꺼진 채 「오토콜 시작」을 누르면 시작하지 않고 이 글을 띄운다. */
export const PRIMARY_DISABLED_START_MESSAGE = "ERP에서 연동이 꺼져 있어 오토콜을 시작할 수 없습니다.";
/** 시안 next(): 오토콜이 도는 중에 연동이 꺼지면 멈추고 이 글을 띄운다. */
export const PRIMARY_DISABLED_STOP_MESSAGE = "ERP에서 연동을 꺼 오토콜을 멈췄습니다.";

/** 통화 결과 창은 목록 화면일 때만 저절로 연다 — 다른 화면에서 새로 생긴 결과 대기는 닫아 두고 띠 단추로 연다. */
export function shouldHoldResultAutoOpen(
  prevPendingId: string | null,
  nextPendingId: string | null,
  activeTab: string,
): boolean {
  return nextPendingId !== null && nextPendingId !== prevPendingId && activeTab !== "list";
}

/** 오토콜이 도는 중에 ERP 연동이 켜짐→꺼짐으로 바뀐 순간에만 멈춤 알림을 띄운다. */
export function shouldNotifyPrimaryDisabled(
  prevEnabled: boolean | null,
  nextEnabled: boolean | null,
  wasActive: boolean,
): boolean {
  return prevEnabled === true && nextEnabled === false && wasActive;
}

export function isPrimaryDisabled(engine: EngineState | null, filterEnabled: boolean | undefined): boolean {
  return engine?.primary?.enabled === false || filterEnabled === false;
}

export function startFailureMessage(code: string | undefined, message: string | undefined, auto: boolean): string {
  if (code === "EXTERNAL_PRIMARY_DISABLED") {
    return auto ? PRIMARY_DISABLED_STOP_MESSAGE : PRIMARY_DISABLED_START_MESSAGE;
  }
  return message || "오토콜을 시작하지 못했습니다.";
}

/**
 * 통화가 끝나 결과를 기다리는 건만 돌려준다 — ERP 는 통화 중(active)인 건도 결과 대기로 넘기지만,
 * 시안은 통화 중에는 띠의 제목·아래 글만 두고 통화가 끝나야 결과 창과 「통화 결과 입력」을 연다.
 */
export function awaitingResult(engine: EngineState | null): EngineState["pendingResult"] {
  const pending = engine?.pendingResult ?? null;
  if (!pending) return null;
  if (pending.status === "active") return null;
  if (engine?.current && engine.current.id === pending.id) return null;
  return pending;
}

/** 콜 통계 날짜 칸 — 빈 값은 무시하고, 오늘 뒤는 오늘로, 시작일이 종료일보다 늦으면 바꾼 쪽에 맞춘다. */
export function applyStatsDateChange(
  cur: { from: string; to: string },
  which: "from" | "to",
  value: string,
  today: string,
): { from: string; to: string } | null {
  if (!value) return null;
  const v = value > today ? today : value;
  let from = which === "from" ? v : cur.from;
  let to = which === "to" ? v : cur.to;
  if (from > to) {
    if (which === "from") to = from;
    else from = to;
  }
  return { from, to };
}

/** 시간 표기 — 「N시간 M분」「M분 S초」「S초」, 값이 없으면 「-」. */
export function formatCallSpan(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || Number.isNaN(sec)) return "-";
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}시간 ${m}분`;
  if (m > 0) return `${m}분 ${r}초`;
  return `${r}초`;
}

/** 오늘 통화 내역 한 줄 — 「번호 · 시각 · 울림 ○ · 통화 ○」, 통화 0초는 「-」. */
export function formatTodayCallLine(item: {
  phoneMasked: string;
  time: string;
  ringSec: number;
  talkSec: number;
}): string {
  return [
    item.phoneMasked,
    item.time,
    `울림 ${formatCallSpan(item.ringSec)}`,
    `통화 ${item.talkSec ? formatCallSpan(item.talkSec) : "-"}`,
  ]
    .filter((part) => part !== "")
    .join(" · ");
}

export interface DetailInfoItem {
  label: string;
  value: string;
  numeric?: boolean;
}

/** 상세 패널 「업체 기본 정보」 — 시안 순서 열 칸, 빈 값은 「—」. */
export interface ProgressStatusChoice {
  value: string;
  label: string;
  disabled: boolean;
}

/**
 * 상세 창에서 진행상태를 못 바꾸는 업체인가 — 방문접수로 통합 DB 에 넘어갔거나(진행상태 글자 또는 방문 연결), ERP 가 까닭을 보낸 때(수신거부·결번 번호).
 * 상세를 아직 못 읽었으면 못 바꾸는 쪽으로 본다. 서버도 같은 줄을 409 로 막는다.
 */
export function isProgressStatusLocked(
  detail: { progressStatus?: string | null; visited?: boolean; progressStatusLock?: string | null } | null | undefined,
): boolean {
  if (!detail) return true;
  return (detail.progressStatus ?? "").trim() === "방문접수" || detail.visited === true || !!detail.progressStatusLock;
}

/**
 * 상세 창 「업체 기본 정보」 진행상태 고르기 목록(리플로 요청 2026-12-09 — 부재 확인 뒤 다시 들어온 업체 상태 바꾸기).
 * ERP 가 상세와 함께 준 목록을 그대로 쓰고, 방문접수는 필수 칸 확인·통합 DB 넘김이 있어 「방문접수」 단추로만 처리하므로 여기서 다시 한 번 뺀다.
 * 목록이 없으면(칸을 아직 안 주는 옛 ERP) null — 진행상태를 글자로만 보인다.
 * 지금 값이 목록에 없으면(방문접수·빈 값 등) 맨 앞에 지금 값으로 보이되 고를 수 없게 둔다.
 */
export function progressStatusChoices(
  current: string | null | undefined,
  options: readonly string[] | null | undefined,
): ProgressStatusChoice[] | null {
  const list = [...new Set((options ?? []).map((s) => (typeof s === "string" ? s.trim() : "")))].filter(
    (s) => s && s !== "방문접수",
  );
  if (list.length === 0) return null;
  const now = (current ?? "").trim();
  const choices = list.map((s) => ({ value: s, label: s, disabled: false }));
  if (!list.includes(now)) {
    choices.unshift({ value: now, label: now ? `${now} (지금 상태)` : "선택 안 됨", disabled: true });
  }
  return choices;
}

export function buildDetailInfoItems(
  row: Pick<
    ExternalPrimaryRow,
    | "companyName"
    | "ceoName"
    | "phone"
    | "businessAddress"
    | "businessType"
    | "progressStatus"
    | "bizno"
    | "sheetFirstAt"
    | "uploadedAt"
    | "mainBusiness"
    | "lastYearRevenue"
    | "employeeCount"
    | "customerMessage"
  >,
): DetailInfoItem[] {
  const dash = (v: string | null | undefined) => (v && v.trim() ? v : "—");
  const size = [
    row.lastYearRevenue?.trim() ? `매출 ${row.lastYearRevenue.trim()}` : "",
    row.employeeCount?.trim() ? `직원 ${row.employeeCount.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const date = primaryDateColumn(Boolean(row.uploadedAt));
  return [
    { label: "상호명", value: dash(row.companyName) },
    { label: "대표자명", value: dash(row.ceoName) },
    { label: "연락처", value: dash(row.phone), numeric: true },
    { label: "사업장 주소", value: dash(row.businessAddress) },
    { label: "사업자유형", value: dash(row.businessType) },
    { label: "진행상태", value: dash(row.progressStatus) },
    { label: "사업자번호", value: dash(row.bizno), numeric: true },
    // 리플로 요청: 시트에 처음 들어온 날. 모르면 「확인 안 됨」 — ERP 등록일로 대신 채우지 않는다.
    { label: date.label, value: date.value(row), numeric: true },
    { label: "주업종", value: dash(row.mainBusiness) },
    { label: "규모", value: dash(size) },
    { label: "고객 메시지", value: dash(row.customerMessage) },
  ];
}

export interface CallingTarget {
  callId: string;
  entryId: string;
  companyName: string;
  phoneMasked: string;
  connected: boolean;
}

/**
 * 통화 중 업체 정보 창(리플로 요청 12/8) — 지금 거는 통화가 있을 때만 연다.
 * 이 통화에서 닫았으면 다시 안 띄우고(다음 통화는 새로 뜬다), 콜 통계 탭이거나 다른 창이 떠 있으면 겹쳐 띄우지 않는다.
 * 통화가 끝나면 current 가 비어 저절로 닫히고, 그 뒤는 기존 통화 결과 창 차례다.
 */
export function callingCompanyTarget(
  engine: EngineState | null,
  opts: { dismissedCallId: string | null; activeTab: string; otherModalOpen: boolean },
): CallingTarget | null {
  const cur = engine?.current ?? null;
  if (!cur) return null;
  if (cur.id === opts.dismissedCallId) return null;
  if (opts.activeTab !== "list" || opts.otherModalOpen) return null;
  return {
    callId: cur.id,
    entryId: cur.entryId,
    companyName: cur.companyName,
    phoneMasked: cur.phoneMasked,
    connected: cur.status === "active",
  };
}

export type CallWindowPhase = "calling" | "result";
export type CallWindowTone = "blue" | "green" | "gray";

export interface CallWindowTarget {
  /** 시도 번호 — 통화 중에서 결과 단계로 바뀌어도 같다(그래서 같은 창이 이어진다). */
  id: string;
  entryId: string;
  companyName: string;
  phoneMasked: string;
  phase: CallWindowPhase;
  connected: boolean;
  /**
   * 0.9.2 울리는 중 「결번 — 저장하고 다음 번호」 단추 자리 — 받기 전(connected false) 통화 단계이고 서버가 canMarkDeadNumber·deadNumberMarked 를 참으로 보낸 때만 있다.
   * 없으면(옛 서버·받은 통화·결과 단계) 단추를 그리지 않는다. 값이 없을 땐 칸 자체를 두지 않아 기존 비교(toEqual)가 그대로 맞는다.
   */
  deadNumber?: DeadNumberView;
}

/**
 * 통화 창 하나(리플로 요청 12/8) — 전화를 거는 순간부터 결과 저장까지 같은 창이다.
 * 결과를 기다리는 건이 있고 그 창을 닫지 않았으면 결과 단계, 아니면 지금 거는 통화가 있고 닫지 않았으면 통화 단계다
 * (결과 대기와 다른 통화가 같이 있으면 지금 동작 그대로 결과 창이 먼저다).
 * 통화 단계는 목록 탭이고 다른 작은 창이 없을 때만 뜬다. 결과 단계는 탭·작은 창과 상관없이 뜬다(예전 결과 창과 같다).
 * 통화 중에 창을 닫아도 통화가 끝나 결과 대기가 되면 결과 창이 새로 뜬다.
 */
export function callWindowTarget(
  engine: EngineState | null,
  opts: {
    dismissedCallId: string | null;
    dismissedPendingId: string | null;
    activeTab: string;
    /** 방문접수·연결 번호·업무폰·오늘 통화·권한 창 — 결과 창은 넣지 않는다(같은 창이므로). */
    otherModalOpen: boolean;
  },
): CallWindowTarget | null {
  const pending = awaitingResult(engine);
  if (pending && pending.id !== opts.dismissedPendingId) {
    return {
      id: pending.id,
      entryId: pending.entryId,
      companyName: pending.companyName,
      phoneMasked: pending.phoneMasked,
      phase: "result",
      connected: true,
    };
  }
  const calling = callingCompanyTarget(engine, {
    dismissedCallId: opts.dismissedCallId,
    activeTab: opts.activeTab,
    otherModalOpen: opts.otherModalOpen,
  });
  if (!calling) {
    // ERP 는 통화 중 시도와 결과 대기 시도를 따로 동시에 읽어, 통화가 끝나는 순간 한 번은 「통화 중 없음 + 결과 대기 active」로 온다.
    // 그 한 번에 창을 내리면 다음 읽기에 새 창이 떠 미리 적은 결과·메모·방문일시가 지워지므로, 같은 시도 번호의 통화 단계로 이어 둔다.
    const live = engine?.pendingResult ?? null;
    if (engine?.current || !live || live.status !== "active") return null;
    if (live.id === opts.dismissedCallId) return null;
    if (opts.activeTab !== "list" || opts.otherModalOpen) return null;
    return {
      id: live.id,
      entryId: live.entryId,
      companyName: live.companyName,
      phoneMasked: live.phoneMasked,
      phase: "calling",
      connected: true,
    };
  }
  const deadNumber = calling.connected ? null : deadNumberViewOf(engine?.current);
  return {
    id: calling.callId,
    entryId: calling.entryId,
    companyName: calling.companyName,
    phoneMasked: calling.phoneMasked,
    phase: "calling",
    connected: calling.connected,
    ...(deadNumber === null ? {} : { deadNumber }),
  };
}

/** 통화 창 제목 옆 상태 딱지 — 받기 전 「발신 중」, 받으면 「통화 연결됨」, 끝나면 「통화 끝남」. */
export function callWindowStatus(phase: CallWindowPhase, connected: boolean): { text: string; tone: CallWindowTone } {
  if (phase === "result") return { text: "통화 끝남", tone: "gray" };
  return connected ? { text: "통화 연결됨", tone: "green" } : { text: "발신 중", tone: "blue" };
}

export interface CallingField {
  label: "기업명" | "연락처" | "대표자명" | "주소" | ReturnType<typeof primaryDateColumn>["label"];
  value: string;
  tone: "value" | "empty" | "loading";
}

/**
 * 통화 창 맨 위의 다섯 칸 — 기업명·대표자명·연락처·주소·구글 시트 첫 등록일, 이 순서로.
 * 한 건 상세(detail)를 읽기 전에는 가린 번호를 먼저 보이고 대표자명·주소·첫 등록일은 「불러오는 중…」,
 * 끝내 못 읽으면 「불러오지 못했습니다」, 빈 칸은 「미입력」이다. 번호는 목록과 같은 전체 번호를 보인다.
 * 구글 시트 첫 등록일은 목록 칸과 같은 규칙(sheetFirstAtLabel) — 시트에서 못 찾은 줄은 「확인 안 됨」(리플로 요청 2026-12-09).
 * 지정 DB(NO.1062) 줄은 같은 자리가 「DB 올린 날」이다. uploadList 는 상세를 읽기 전 칸 이름을 정할 때 쓴다.
 */
export type CallingDetail = Pick<ExternalPrimaryRow, "companyName" | "phone" | "ceoName" | "businessAddress"> &
  Partial<Pick<ExternalPrimaryRow, "sheetFirstAt" | "uploadedAt" | "online">>;

export function buildCallingCompanyFields(
  target: Pick<CallingTarget, "companyName" | "phoneMasked">,
  detail: CallingDetail | null,
  loadFailed: boolean,
  uploadList = false,
): CallingField[] {
  const shown = (label: CallingField["label"], raw: string | null | undefined): CallingField => {
    const v = (raw ?? "").trim();
    return v ? { label, value: v, tone: "value" } : { label, value: "미입력", tone: "empty" };
  };
  const pending = (label: CallingField["label"]): CallingField =>
    loadFailed
      ? { label, value: "불러오지 못했습니다", tone: "empty" }
      : { label, value: "불러오는 중…", tone: "loading" };
  const registered = (d: CallingDetail): CallingField => {
    const date = primaryDateColumn(Boolean(d.uploadedAt));
    const text = date.value(d);
    return { label: date.label, value: text, tone: text === SHEET_FIRST_AT_UNKNOWN ? "empty" : "value" };
  };
  return [
    shown("기업명", detail?.companyName?.trim() ? detail.companyName : target.companyName),
    detail ? shown("대표자명", detail.ceoName) : pending("대표자명"),
    shown("연락처", detail ? detail.phone : target.phoneMasked),
    detail ? shown("주소", detail.businessAddress) : pending("주소"),
    detail ? registered(detail) : pending(primaryDateColumn(uploadList).label),
  ];
}

export type EscapeLayer =
  | "redial"
  | "roundDone"
  | "access"
  | "today"
  | "device"
  | "pairing"
  | "directVisit"
  | "result"
  | "calling"
  | "drawer";

/**
 * Esc 는 맨 위에 뜬 창 하나만 닫는다 — 화면에 보이는 맨 위 창부터 아래로 → 상세 패널 차례.
 * 같은 z-50 창은 PrimaryAutocallScreen 에서 나중에 그려진 것이 위에 보이므로(0.9.3 — 0.9.2 까지는 통화 결과 창이 작은 창보다 앞에 있어
 * 첫 Esc 가 보이는 작은 창이 아니라 그 아래 통화 결과 창을 닫았다) 그리는 순서를 거꾸로 적는다:
 * 접근 권한(맨 나중에 그림) → 오늘 통화 → 업무폰 → 페어링 → 한 바퀴 끝 창 → 방문접수(직접 방문 창) → 통화 창(결과·통화 단계, 맨 먼저 그림) → 상세 패널(z-40 이라 항상 아래).
 * 그리는 순서를 바꾸거나 창을 더하면 이 표도 맞춘다 — escape-layer-order.test.ts 가 화면 코드의 그리기 순서와 어긋나면 실패한다.
 * 「다시 걸기 확인 창」(`redial`, NO.1090)은 한 바퀴 끝 창 바로 뒤에 그려 그 위에 보인다 — 공용 창(Modal)이라 같은 방식으로 처리한다.
 * 「한 바퀴 끝 창」(`roundDone`)은 공용 창(Modal)이라 스스로 Esc 를 받아 닫는다 — 이 층이 뽑히면 화면 처리기는 아무것도 닫지 않고
 * preventDefault 도 하지 않는다(그래야 공용 창이 그 키를 받는다). 0.9.3 까지는 이 창을 맨 위에 두었지만 화면 코드에서는 페어링·업무폰·오늘 통화·접근 권한 창보다
 * 먼저 그려져 그 창들이 위에 덮이므로(0.9.4) 그 네 창 아래, 방문접수·통화 창·상세 패널 위에 둔다.
 */
export function pickEscapeLayer(open: Record<EscapeLayer, boolean>): EscapeLayer | null {
  const order: EscapeLayer[] = ["access", "today", "device", "pairing", "redial", "roundDone", "directVisit", "result", "calling", "drawer"];
  return order.find((layer) => open[layer]) ?? null;
}

const KST_OFFSET_MS = 9 * 3600 * 1000;
const pad2 = (n: number) => String(n).padStart(2, "0");

/** 한국 시간 달력 값 — 기기 시간대와 상관없이 같은 값을 낸다. */
function kstParts(ms: number): { y: number; mo: string; d: string; hm: string; day: string } {
  const k = new Date(ms + KST_OFFSET_MS);
  const y = k.getUTCFullYear();
  const mo = pad2(k.getUTCMonth() + 1);
  const d = pad2(k.getUTCDate());
  return { y, mo, d, hm: `${pad2(k.getUTCHours())}:${pad2(k.getUTCMinutes())}`, day: `${y}-${mo}-${d}` };
}

/** 상세 패널 히스토리 시각 — 1분 안은 「방금」, 한국 시간 오늘은 「오늘 시:분」, 그 밖은 「월. 일. 시:분」. */
export function formatHistoryAt(iso: string, nowMs: number): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  if (Math.abs(nowMs - t) < 60_000) return "방금";
  const at = kstParts(t);
  if (at.day === kstParts(nowMs).day) return `오늘 ${at.hm}`;
  return `${at.mo}. ${at.d}. ${at.hm}`;
}

/** 방문접수 상자 등록일 — 한국 날짜만 「2026. 12. 07」, 값이 없으면 「—」. */
export function formatVisitDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "—";
  const at = kstParts(t);
  return `${at.y}. ${at.mo}. ${at.d}`;
}

/** 다음 번호를 걸기 직전 — ERP 에서 자동 이어 걸기를 껐으면 알림 없이 걸지 않는다(연동 꺼짐은 시작 함수가 알린다). */
export function shouldDialNext(engine: Pick<EngineState, "primary"> | null): boolean {
  return engine?.primary?.autoContinue !== false;
}

/** 메모 칸 Enter 저장 — 한글 조합 중(isComposing, 사파리는 keyCode 229)과 Shift+Enter 는 저장하지 않는다. */
export function shouldSubmitOnEnter(e: { key: string; shiftKey: boolean; isComposing: boolean; keyCode: number }): boolean {
  return e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229;
}

/** 통화 결과 창 「방문일시 (선택)」에서 날짜만 고르고 시간을 비웠을 때 — ERP 오토콜 결과 창과 같은 안내. */
export const VISIT_AT_PARTIAL_ERROR = "방문일시의 날짜와 시간을 모두 골라 주세요. 필요 없으면 지우기를 눌러 주세요.";

/**
 * 통화 결과 창 「방문일시 (선택)」 값 → 저장 요청에 실을 값. 비었으면 싣지 않는다(선택 칸).
 * 형식 검사·한국 시각 변환은 ERP(parseVisitAtInput)가 하고, 틀리면 400 「방문일시 형식이 올바르지 않습니다.」로 돌려준다.
 */
export function visitAtSubmitValue(raw: string): string | undefined {
  const value = raw.trim();
  return value === "" ? undefined : value;
}

/** 통화 결과 창 필수 칸 상자 — 「방문접수」를 고른 동안만 물었던 칸을 보인다(다른 결과로 바꿔도 물었던 칸은 기억한다). */
export function visibleVisitFields(pick: string | null, asked: readonly VisitFieldName[]): VisitFieldName[] {
  return pick === "방문접수" ? [...asked] : [];
}

export interface StaffOption {
  userId: string;
  name: string;
  /** 리플로 통화 담당인지 WEDLY 직원인지(NO.924). 칸을 안 주는 서버 응답에는 없다(없으면 리플로로 본다) */
  source?: PrimaryCallSource;
}

/**
 * 콜 통계 담당자 고르기 — 받은 목록을 합쳐 두어 한 사람을 고른 뒤에도 다른 담당자를 다시 고를 수 있게 한다(이름은 새 값).
 * 순서는 이름순이고, WEDLY 직원이 섞인 응답(groupBySource = 응답의 includesWedly)일 때만 리플로(출처 없음 포함) 먼저 → WEDLY 로 묶는다(NO.924).
 * 묶음은 마지막 응답 기준이다 — includesWedly 가 아닌 응답(ERP 「오토콜 대상」 탭은 ERP 직원에 source 를 실어도 false)은 지금처럼 이름순이다.
 */
export function mergeStaffOptions(
  prev: readonly StaffOption[],
  next: readonly StaffOption[],
  groupBySource = false,
): StaffOption[] {
  const byId = new Map<string, StaffOption>();
  for (const s of prev) byId.set(s.userId, s);
  for (const s of next) byId.set(s.userId, s);
  const groupOf = (s: StaffOption) => (groupBySource && s.source === "wedly" ? 1 : 0);
  return [...byId.values()].sort((a, b) => groupOf(a) - groupOf(b) || a.name.localeCompare(b.name, "ko"));
}

/** 담당자 고르기 이름표 — WEDLY 직원이 섞인 응답(includesWedly)에서 WEDLY 직원이면 「이름 · WEDLY」, 그 밖은 이름 그대로(NO.924). */
export function staffOptionLabel(option: Pick<StaffOption, "name" | "source">, includesWedly: boolean | undefined): string {
  return includesWedly && option.source === "wedly" ? `${option.name} · WEDLY` : option.name;
}

/**
 * 목록 「차례」 칸 — 이번 순서에서 빠진 줄(「—」)의 까닭 글.
 * 시안: 방문접수한 업체는 「방문접수 완료」, 슬랙 활성 지역 밖 줄은 「다른 지역」, 오늘 건 번호는 「오늘 통화 완료」. 그 밖은 ERP 까닭 그대로.
 */
export function orderSkipLabel(
  row: Pick<ExternalPrimaryRow, "visited" | "otherRegion" | "skipReason" | "skipReasonLabel">,
): string {
  if (row.visited) return "방문접수 완료";
  if (row.otherRegion) return "다른 지역";
  if (row.skipReason === "called-today") return "오늘 통화 완료";
  return row.skipReasonLabel || "제외";
}

/** 슬랙 지역 연동의 켜짐·지역 — 상태 응답(primary)을 먼저 보고, 칸이 없는 옛 ERP 응답이면 목록 요약을 본다. 둘 다 없으면 null. */
function regionSource(
  engine: EngineState | null,
  filterSummary: ExternalPrimaryFilterSummary | null | undefined,
): { enabled: boolean; regions: string[] } | null {
  const primary = engine?.primary;
  if (primary && typeof primary.slackAutoEnabled === "boolean") {
    return { enabled: primary.slackAutoEnabled, regions: [...(primary.slackRegions ?? [])] };
  }
  if (filterSummary) {
    return { enabled: filterSummary.slackAutoEnabled === true, regions: [...(filterSummary.slackRegions ?? [])] };
  }
  return null;
}

/**
 * 목록 아래 띠를 「보기·찾기는 전체」 새 문구로 보여도 되는가 — 슬랙 지역 연동이 켜져 있고, 지역 밖 줄을 주는 새 ERP 일 때만 참.
 * 새 ERP 는 상태 응답(primary)에 slackAutoEnabled 를 싣는다. 그 칸이 없는 옛 ERP 는 활성 지역 줄만 주므로(지역 밖 업체는 찾아도 없음)
 * 목록 요약에 슬랙 켜짐이 있어도 거짓이다. ERP 에서 1차 DB 오토콜 연동이 꺼져 있으면(buildRegionBadge 와 같은 판단) 거짓이다.
 */
export function isSlackRegionOn(
  engine: EngineState | null,
  filterSummary: ExternalPrimaryFilterSummary | null | undefined,
): boolean {
  if (isPrimaryDisabled(engine, filterSummary?.enabled)) return false;
  const primary = engine?.primary;
  return !!primary && typeof primary.slackAutoEnabled === "boolean" && primary.slackAutoEnabled;
}

export interface RegionBadge {
  tone: "active" | "blocked";
  label: string;
  regions: string[];
}

/**
 * 「오토콜 시작」 옆 「지금 거는 지역」 딱지(리플로 요청 12/8).
 * 연동이 꺼져 있거나 알 수 없으면 없음, 지역이 있으면 초록 딱지, 지역이 0개면 발신이 막힌 빨강 딱지다.
 * 돌려주는 지역 목록은 복사본이다.
 */
export function buildRegionBadge(
  engine: EngineState | null,
  filterSummary: ExternalPrimaryFilterSummary | null | undefined,
): RegionBadge | null {
  // ERP 에서 1차 DB 오토콜 연동이 꺼져 있으면 아무 곳에도 걸지 않으므로 「지금 거는 지역」을 보이지 않는다(꺼짐 안내가 따로 뜬다)
  if (isPrimaryDisabled(engine, filterSummary?.enabled)) return null;
  const source = regionSource(engine, filterSummary);
  if (!source || !source.enabled) return null;
  if (source.regions.length === 0) return { tone: "blocked", label: "활성 지역 없음 · 발신 멈춤", regions: [] };
  return { tone: "active", label: "지금 거는 지역", regions: source.regions };
}

/**
 * 상태 응답의 지역 묶음 글 — 슬랙에서 지역이 바뀌었는지 알아보는 열쇠다. 순서가 달라도 같다.
 * 연동 켜짐 「on:지역|지역」, 꺼짐 「off」, 상태에 칸이 없으면(옛 ERP 응답·상태 없음) null.
 */
export function regionSignature(engine: EngineState | null): string | null {
  const primary = engine?.primary;
  if (!primary || typeof primary.slackAutoEnabled !== "boolean") return null;
  if (!primary.slackAutoEnabled) return "off";
  return `on:${[...(primary.slackRegions ?? [])].sort().join("|")}`;
}

/** 상태 응답의 지정 DB 글(NO.1062) — 쓰는 DB 가 바뀌었는지 알아보는 열쇠다. 지정 없음 「base」, 상태에 칸이 없으면(옛 ERP 응답·상태 없음) null. */
export function assignedDbSignature(engine: EngineState | null): string | null {
  const assignedDb = engine?.primary?.assignedDb;
  return assignedDb === undefined ? null : (assignedDb?.id ?? "base");
}

/** 지역 묶음·지정 DB 가 바뀐 순간에만 참 — 첫 읽기(앞 값 없음)와 칸이 사라진 응답은 거짓이다. */
export function regionSignatureChanged(prev: string | null, next: string | null): boolean {
  return prev !== null && next !== null && prev !== next;
}

/** 목록 아래 띠의 오른쪽 글 — 슬랙 지역 연동이 켜져 있으면 「걸기는 활성 지역만, 보기·찾기는 전체」, 꺼져 있으면 예전 글. */
export function listFooterNote(slackRegionOn: boolean): string {
  return slackRegionOn
    ? "전화는 활성 지역만 걸고, 보기·찾기는 지역과 상관없이 전체입니다"
    : "필터 밖 DB는 서버에서 차단돼 표시되지 않습니다";
}

/** 통화 창에서 적던 내용을 기억해 둘 시도 수 — 넘치면 가장 오래된 것부터 지운다. */
export const CALL_DRAFT_LIMIT = 5;
/** 저장에 성공해 더는 기억하지 않을 시도 번호를 들고 있을 수 — 넘치면 가장 오래된 번호부터 잊는다. */
export const SAVED_ATTEMPT_LIMIT = 20;

/**
 * 시도 번호별 적던 내용 보관함에 넣는다. 같은 번호를 다시 넣으면 지웠다 넣어 가장 최신으로 옮기고,
 * limit 개를 넘으면 Map 에 넣은 순서대로 가장 오래된 것부터 지운다(다른 시도 창이 떠도 앞 시도 내용이 남게).
 */
export function rememberCallDraft<T>(drafts: Map<string, T>, id: string, draft: T, limit: number = CALL_DRAFT_LIMIT): void {
  drafts.delete(id);
  drafts.set(id, draft);
  while (drafts.size > limit) {
    const oldest = drafts.keys().next();
    if (oldest.done) break;
    drafts.delete(oldest.value);
  }
}

/**
 * 아무것도 적지 않은 통화 창 내용인가 — 결과를 고르지 않았고 메모·방문일시·필수 칸 값이 비었고, 손댄 필수 칸도 물어 둔 필수 칸도 없다.
 * (원래 값을 일부러 지운 필수 칸은 손댄 칸이라 빈 내용이 아니다.)
 * 이런 창은 보관 칸을 차지하지 않게 한다(빈 창이 다섯 번 떠서 적어 둔 다른 시도 몫이 밀려나지 않게).
 */
export function isBlankCallDraft(draft: {
  pick: string | null;
  memo: string;
  visitAt: string;
  fields: Record<string, string>;
  touched: Record<string, boolean>;
  missing: readonly unknown[];
}): boolean {
  return (
    !draft.pick &&
    draft.memo.trim() === "" &&
    draft.visitAt === "" &&
    Object.values(draft.fields).every((v) => (v ?? "").trim() === "") &&
    !Object.values(draft.touched).some(Boolean) &&
    draft.missing.length === 0
  );
}

/**
 * 창이 알려 준 적던 내용을 기억한다. 이미 저장에 성공한 시도 번호면 무시하고 거짓을 돌려준다(저장 중에 더 쳐도 되살아나지 않게).
 * 빈 내용(blank)이면 그 번호 몫을 지우기만 하고 칸을 차지하지 않는다 — 다 지운 창은 다시 떠도 빈 창이 맞다.
 */
export function recordCallDraft<T>(
  drafts: Map<string, T>,
  savedIds: ReadonlySet<string>,
  id: string,
  draft: T,
  blank: boolean = false,
  limit: number = CALL_DRAFT_LIMIT,
): boolean {
  if (savedIds.has(id)) return false;
  if (blank) {
    drafts.delete(id);
    return false;
  }
  rememberCallDraft(drafts, id, draft, limit);
  return true;
}

/** 결과 저장에 성공한 시도 번호 — 기억해 둔 내용을 지우고, 저장 끝난 번호로 적어 둔다(오래된 번호는 limit 개까지만 들고 있는다). */
export function forgetSavedCallDraft<T>(
  drafts: Map<string, T>,
  savedIds: Set<string>,
  id: string,
  limit: number = SAVED_ATTEMPT_LIMIT,
): void {
  drafts.delete(id);
  savedIds.delete(id);
  savedIds.add(id);
  while (savedIds.size > limit) {
    const oldest = savedIds.values().next();
    if (oldest.done) break;
    savedIds.delete(oldest.value);
  }
}
