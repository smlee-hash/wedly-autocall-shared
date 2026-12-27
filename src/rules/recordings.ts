// 오토콜 통화 녹음(NO.943) — 「통화 녹음」 카드·녹음 칸(화면)과 ERP 녹음 목록 주소(서버)가 같이 쓰는 값.
// 서버에서도 불러 쓴다("@wedly/autocall-shared/rules"). React·fetch·브라우저 전역 없음.
// 원본 위치: ERP src/lib/services/autocall/call-recordings-rules.ts·call-recordings.ts — ERP 는 이제 이 파일을 다시 내보낸다.
import type { AutocallEndReason } from "./end-reason";

/** 녹음 칸 상태 — 장부(stored·missing)가 먼저, 없으면 연결 여부와 업무폰이 찾는 기간(3일)으로 정한다(판정은 ERP 서버). */
export type CallRecordingState = "ready" | "uploading" | "missing" | "notConnected" | "none";

export const CALL_RECORDING_STATE_LABEL: Record<CallRecordingState, string> = {
  ready: "재생 가능",
  uploading: "올리는 중",
  missing: "업무폰에서 못 찾음",
  notConnected: "연결 안 됨",
  none: "녹음 없음",
};

/** 업체·번호 찾기가 훑는 기간(오늘 포함, 서울 날짜). */
export const RECORDING_SEARCH_DAYS = 90;
/** 찾는 말 글자 수 — 화면 입력칸 maxLength 와 같다. */
export const RECORDING_SEARCH_MIN = 2;
export const RECORDING_SEARCH_MAX = 40;

/**
 * 찾는 말 다듬기 — 화면(두 글자 안내·찾기 시작)과 서버(q 읽기)가 같이 쓴다.
 * LIKE 특수 글자(% _ \)는 뺀다 — Prisma contains 가 이 글자를 글자 그대로 찾는지 판마다 달라 결과가 흔들리지 않게.
 * 업체 이름·번호에는 거의 없는 글자다.
 */
export function cleanRecordingSearch(v: string | null | undefined): string {
  return (v ?? "").replace(/[%_\\]/g, "").trim();
}

/** 녹음 목록의 줄 하나 — ERP `GET …/recordings` 응답 `data.rows[]`. */
export interface CallRecordingRow {
  attemptId: string;
  /** 받은 시각(없으면 건 시각) ISO. */
  at: string;
  companyName: string;
  /** 번호 뒤 4자리(숫자만) — 화면에는 이것만 보낸다. */
  phoneLast4: string;
  userId: string;
  userName: string;
  result: string | null;
  talkSec: number;
  /** 0.9.17 울린 시간(초) — 옛 서버는 칸 없음. */
  ringSec?: number;
  /** 0.9.17 안 받은 통화만 끝난 이유 — 받은 통화는 칸 없음. */
  endReason?: string | null;
  state: CallRecordingState;
  fileName: string | null;
  size: number | null;
  /**
   * 0.9.14 이 줄의 결과를 지금 사용자가 고칠 수 있는가 — 서버가 권한·결과 종류(AUTOCALL_EDITABLE_RESULTS)·연결 여부로 정한다.
   * 참일 때만 화면이 「수정」 단추를 그린다. 옛 서버는 이 칸을 안 보내므로 선택 칸이다 — 없으면 고칠 수 없는 줄로 본다.
   */
  editable?: boolean;
  /** 0.9.40 오토콜 밖 업무폰 통화만 — "in" 받은 전화 · "out" 직접 건 전화. 오토콜로 건 통화와 옛 서버는 칸 없음. */
  direction?: "in" | "out";
  /**
   * 0.9.44 연결된 오토콜 통화만 — 종료 주체(AUTOCALL_ENDED_BY, 빈 글 = 기록 없음).
   * 미연결·업무폰 통화·기계 응답 결과·옛 서버는 칸 없음.
   */
  endedBy?: string;
}

/** 녹음 목록 — ERP `GET …/recordings` 응답 `data`. */
export interface CallRecordingList {
  date: string;
  rows: CallRecordingRow[];
  /** 담당 거르기 목록 — 관리자만 채운다(그날·찾은 범위에서 통화한 사람과 그 사람의 통화 수, 결과 거르기와 상관없이 범위 전체). */
  users: Array<{ userId: string; userName: string; count: number }>;
  /** 결과 거르기 목록 — 그날·찾은 범위(관리자가 담당을 골랐으면 그 담당)에서 나온 결과 전부(빈 결과 제외). */
  results: string[];
  /** 0.9.17 같은 범위 안 받은 통화의 끝난 이유별 건수 — 옛 서버는 칸 없음. */
  endReasons?: Array<{ reason: AutocallEndReason; count: number }>;
  truncated: boolean;
  /** 업체·번호 찾기 중이면 찾는 말, 아니면 null. */
  search: string | null;
  /** 찾기 중이면 훑은 첫날(서울 YYYY-MM-DD, 오늘까지 90일), 아니면 null. */
  from: string | null;
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const pad2 = (n: number): string => String(n).padStart(2, "0");

/** 서울 날짜 "YYYY-MM-DD" — ERP rules.ts kstDay 와 같다. */
export function recordingKstDay(d: Date): string {
  const kst = new Date(d.getTime() + KST_OFFSET_MS);
  return `${kst.getUTCFullYear()}-${pad2(kst.getUTCMonth() + 1)}-${pad2(kst.getUTCDate())}`;
}

/** 통화 시간 — 60초 미만은 초, 이상은 분(+초). ERP rules.ts formatTalk 와 같다. */
export function formatRecordingTalk(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (minutes === 0) return `${rest}초`;
  return rest === 0 ? `${minutes}분` : `${minutes}분 ${rest}초`;
}

/** 통화 시각 「12/10 10:42」(서울) — ERP 세일즈 진단 call-view.ts fmtDateTime 과 같다. 못 읽으면 빈 글. */
export function formatRecordingAt(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const kst = new Date(d.getTime() + KST_OFFSET_MS);
  return `${kst.getUTCMonth() + 1}/${kst.getUTCDate()} ${pad2(kst.getUTCHours())}:${pad2(kst.getUTCMinutes())}`;
}

/** 오토콜 밖 업무폰 통화의 구분 글 — 오토콜로 건 통화(칸 없음)는 null. */
export function formatCallDirection(direction: CallRecordingRow["direction"]): string | null {
  if (direction === "in") return "받은 전화";
  if (direction === "out") return "직접 건 전화";
  return null;
}
