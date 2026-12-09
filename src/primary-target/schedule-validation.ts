// NO.874 저장 전 날짜·시간 조건 검사 — 화면 틀과 상관없는 순수 모듈(통신은 밖에서 주입).
// 판정 규칙은 ERP(schedule-check)에만 있다. 앱은 입력을 모아 보내고, 어긋남이 오면 경고 창에서 직원 결정을 받을 뿐이다.
// 어떤 실패(통신·통로 없음·응답 이상)도 저장을 막지 않는다 — 검사는 도우미지 관문이 아니다.
import type { ScheduleCheckResult, ScheduleMismatch } from "./types";

export type ScheduleOutcome = "ok" | "edit" | "force";

export interface ScheduleCheckBody {
  memo: string;
  visitAt: string;
  businessAddress: string;
}

/** 저장 단추가 검사기에 넘기는 값 — 업체 이름은 화면(클라이언트)이 붙인다 */
export interface ScheduleValidationInput extends ScheduleCheckBody {
  sourceLabel: string;
}

export type ScheduleValidator = (input: ScheduleValidationInput) => Promise<ScheduleOutcome>;

/** 검사 요청 한 번에 필요한 것 — 주소(`endpoints.scheduleCheck`)는 앱이 넘긴다. 나머지는 시험에서 바꿔 쓴다. */
export interface ScheduleCheckOptions {
  url: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** 검사 응답을 이 시간 넘게 못 받으면 검사 없이 저장을 이어 간다 */
export const SCHEDULE_CHECK_TIMEOUT_MS = 8000;

export const SOURCE_LABEL_ATTEMPT_VISIT = "오토콜 방문일시";
export const SOURCE_LABEL_ATTEMPT_MEMO = "오토콜 결과 메모";
export const SOURCE_LABEL_DIRECT_VISIT = "직접 방문 등록 메모";
export const SOURCE_LABEL_HISTORY = "1차 DB 행 히스토리";

/** 방문일시가 있고 메모가 비면 「방문일시」, 아니면 「결과 메모」 */
export function attemptSourceLabel(memo: string, visitAt: string): string {
  return visitAt.trim() !== "" && memo.trim() === "" ? SOURCE_LABEL_ATTEMPT_VISIT : SOURCE_LABEL_ATTEMPT_MEMO;
}

/**
 * 저장 전에 보낼 값 — 메모·방문일시가 모두 비면 null(검사하지 않는다).
 * 주소는 폼에 적은 「주소지」가 먼저, 비면 그 줄의 사업장 주소를 쓴다(ERP AutocallValidatedResultForm 과 같은 차례).
 */
export function buildScheduleCheckBody(input: {
  memo: string;
  visitAt?: string;
  fieldAddress?: string;
  rowAddress?: string;
}): ScheduleCheckBody | null {
  const memo = input.memo.trim();
  const visitAt = (input.visitAt ?? "").trim();
  if (memo === "" && visitAt === "") return null;
  const businessAddress = (input.fieldAddress ?? "").trim() || (input.rowAddress ?? "").trim();
  return { memo, visitAt, businessAddress };
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

function isMismatch(value: unknown): value is ScheduleMismatch {
  if (typeof value !== "object" || value === null) return false;
  const m = value as Record<string, unknown>;
  const item = m.matchedItem as Record<string, unknown> | null | undefined;
  return (
    typeof item === "object" &&
    item !== null &&
    typeof item.id === "string" &&
    typeof item.label === "string" &&
    typeof m.detectedLabel === "string" &&
    isStringArray(m.reasons) &&
    isStringArray(m.highlights) &&
    typeof m.rawText === "string"
  );
}

/** ERP 에 검사를 요청한다. 어떤 실패든 null — 부르는 쪽은 null 이면 검사를 건너뛴다. */
export async function requestScheduleCheck(
  body: ScheduleCheckBody,
  options: ScheduleCheckOptions,
): Promise<ScheduleCheckResult | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? SCHEDULE_CHECK_TIMEOUT_MS);
  try {
    const res = await fetchImpl(options.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as {
      success?: boolean;
      data?: { matchedItemIds?: unknown; mismatch?: unknown };
    } | null;
    if (!json || json.success !== true || !json.data) return null;
    return {
      matchedItemIds: isStringArray(json.data.matchedItemIds) ? json.data.matchedItemIds : [],
      mismatch: isMismatch(json.data.mismatch) ? json.data.mismatch : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 안내 창의 「지금 통화 업체」 표시용 — 이 주소가 들어가는 요청 id 만 ERP 에 묻는다(메모·방문일시는 비운다).
 * 주소가 비었거나 요청이 실패하면 빈 목록(주소가 없으면 맞는 요청도 없고, 표시만 빠질 뿐 안내 창은 그대로 뜬다).
 */
export async function fetchMatchedItemIds(address: string, options: ScheduleCheckOptions): Promise<string[]> {
  const businessAddress = address.trim();
  if (businessAddress === "") return [];
  const result = await requestScheduleCheck({ memo: "", visitAt: "", businessAddress }, options);
  return result?.matchedItemIds ?? [];
}

export interface ScheduleValidatorDeps {
  /** 검사 요청 — 실패하면 null */
  check: (body: ScheduleCheckBody) => Promise<ScheduleCheckResult | null>;
  /** 어긋남이 있을 때 경고 창을 띄우고 직원의 결정을 기다린다 */
  confirmMismatch: (args: {
    mismatch: ScheduleMismatch;
    companyName: string;
    sourceLabel: string;
  }) => Promise<"edit" | "force">;
}

/**
 * 저장 단추가 저장 직전에 거치는 관문 — 「edit」(입력 수정하기)만 저장을 멈춘다.
 * 검사기가 없거나 보낼 값이 없으면 검사기를 부르지 않고 ok, 검사기가 뜻밖에 예외를 던져도 ok(검사는 도우미지 관문이 아니다).
 */
export async function checkBeforeSave(
  validate: ScheduleValidator | undefined,
  input: ScheduleValidationInput | null,
): Promise<"ok" | "edit"> {
  if (!validate || !input) return "ok";
  try {
    return (await validate(input)) === "edit" ? "edit" : "ok";
  } catch {
    return "ok";
  }
}

/** validateSchedule — ok(저장해도 됨)·edit(입력을 고치러 돌아감)·force(조건 확인하고 그대로 저장) */
export function createScheduleValidator(deps: ScheduleValidatorDeps) {
  return async function validateSchedule(
    input: ScheduleValidationInput & { companyName: string },
  ): Promise<ScheduleOutcome> {
    const { sourceLabel, companyName, ...body } = input;
    const result = await deps.check(body);
    if (!result || !result.mismatch) return "ok";
    return deps.confirmMismatch({ mismatch: result.mismatch, companyName, sourceLabel });
  };
}

/** 경고 창이 보여 줄 내용 */
export interface PendingScheduleWarning {
  mismatch: ScheduleMismatch;
  companyName: string;
  sourceLabel: string;
}

/**
 * 저장 전 경고 창의 열림 상태와 직원의 결정 — React 밖의 작은 저장소(useSyncExternalStore 로 구독한다).
 * 경고가 이미 떠 있는데 새 경고가 오면 앞 검사는 「입력 수정」으로 끝낸다(저장하지 않고 돌아간다).
 */
export function createScheduleWarningGate() {
  let warning: PendingScheduleWarning | null = null;
  let resolver: ((decision: "edit" | "force") => void) | null = null;
  const listeners = new Set<() => void>();

  const publish = (next: PendingScheduleWarning | null) => {
    warning = next;
    listeners.forEach((listener) => listener());
  };

  const settle = (decision: "edit" | "force") => {
    const resolve = resolver;
    resolver = null;
    if (warning !== null) publish(null);
    resolve?.(decision);
  };

  return {
    confirmMismatch(next: PendingScheduleWarning): Promise<"edit" | "force"> {
      return new Promise((resolve) => {
        resolver?.("edit");
        resolver = resolve;
        publish(next);
      });
    },
    onEdit: () => settle("edit"),
    onForceSave: () => settle("force"),
    getWarning: (): PendingScheduleWarning | null => warning,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
