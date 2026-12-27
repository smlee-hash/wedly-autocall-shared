"use client";

// NO.943 「통화 녹음」 카드 — 그날 끝난 통화를 표로 보고 녹음을 그 자리에서 듣거나 내려받는다.
// ERP 1차 DB 관리 › 오토콜과 일루아 「1차 DB 오토콜」 화면이 같이 쓴다(0.9.9 — 원본: ERP primary-db/autocall/CallRecordingsCard.tsx).
//
// 쓰는 법(앱 껍데기):
//   import { CallRecordingsCard, APP_CALL_RECORDING_ENDPOINTS } from "@wedly/autocall-shared/primary-target";
//   <CallRecordingsCard endpoints={APP_CALL_RECORDING_ENDPOINTS} Select={CustomSelect} />
//   · endpoints — 목록·녹음 파일 주소(모듈 맨 위 상수). 누가 어떤 통화를 보는지는 서버(그 주소)가 정한다.
//   · Select   — 앱의 고르기 칸(안 주면 기본 <select>). 담당·결과 칸에 aria-label·id·controlClassName 을 넘긴다.
//
// 동작:
// · 기본은 접힘(펼침 여부는 이 브라우저에 기억). 펼쳤을 때만 목록을 읽는다.
// · 오늘 목록을 펼쳐 두고 화면이 보이는 동안 15초마다 다시 읽어, 새 녹음이 새로 고침 없이 맨 위에 붙는다.
//   다시 읽는 동안 기존 표는 그대로 둔다(열린 재생기가 끊기지 않게 줄을 통화 번호로 구분해 그린다).
// · 늦게 도착한 옛 응답이 새 거르기 결과를 덮지 않게 요청 순번과 AbortController 로 막는다.
// · 업체·번호 찾기(NO.943 보완) — 두 글자 이상 넣고 잠깐 멈추면 날짜 대신 최근 90일에서 그 업체 통화를 모은다.
//   한 사업장을 여러 영업자가 번갈아 걸어도 한 표에 담당과 함께 나오고, 관리자는 담당을 골라 그 영업자 통화만 듣는다.
//   찾는 동안은 날짜 칸을 잠그고 15초 다시 읽기를 하지 않는다(지난 통화 모음이라).
// · 결과 고치기(NO.975, 0.9.14) — 서버가 `editable` 로 표시한 줄에만, `endpoints.result` 가 있을 때만 결과 칸 배지 옆에 「수정」 단추가 붙는다.
//   누르면 그 칸이 결과 고르기 칸(AUTOCALL_EDITABLE_RESULTS) + 「저장」·「취소」로 바뀌고, 한 번에 한 줄만 고친다.
//   저장은 PATCH `{ result }` — 같은 값이면 요청 없이 닫고, 보내는 동안 단추를 막으며, 실패하면 서버가 준 쉬운 한국어 message 를 그 칸 아래에 보인다.
//   성공하면 지금 거르기 조건 그대로 목록을 다시 읽는다(카드가 펼쳐 있을 때만). 고치는 줄은 통화 번호(attemptId)로 들고 있어 15초 다시 읽기가 돌아도 사라지지 않는다.
//   성공하면 창에 「결과 고침」 알림(../screen/result-edited)도 보내 같은 화면의 콜 통계판·오늘 합계가 앱 연결 없이 다시 읽는다.
// · 끝난 이유(NO.989, 0.9.17) — 안 받은 통화의 「통화 시간」 칸은 「거절 · 14초 울림」, 받은 통화는 통화 시간 그대로(울린 시간은 title).
//   「결과」 칸 선택지 뒤에 끝난 이유(값 `end:<이유>`)가 붙는다. 서버가 칸을 안 보내면(옛 서버) 지금 화면 그대로다.
// · 오토콜 밖 업무폰 통화(NO.1069, 0.9.40) — 서버가 `direction` 을 실은 줄은 업체 이름 옆에 「받은 전화」·「직접 건 전화」가 붙는다.
// · 종료 주체(NO.976, 0.9.44) — 「종료 주체」 칸(영업자 선끊기는 딱지)과 「영업자 선끊기만 보기」(`endedBy=staff`).
//   서버가 `endedBy` 를 실은 줄의 통화 시간이 10초 이하면 「짧은 통화」가 붙는다. 칸이 없는 줄은 「—」.
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { CallRecordingCell } from "./CallRecordingCell";
import DefaultSelect from "./DefaultSelect";
import type { CallRecordingEndpoints } from "./endpoints";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { TD_CELL, TH_CELL } from "../ui/Table";
import { cn } from "../ui/cn";
import { AUTOCALL_EDITABLE_RESULTS, isEditableResult, resultBadgeVariant } from "../rules/rules";
import {
  END_REASON_ORDER,
  endReasonFilterLabel,
  endReasonFilterValue,
  formatAnsweredRing,
  formatEndReasonCell,
  parseEndReasonFilter,
} from "../rules/end-reason";
import {
  ENDED_BY_COLUMN_LABEL,
  ENDED_BY_NONE,
  ENDED_BY_QUERY_KEY,
  SHORT_CALL_LABEL,
  STAFF_HANGUP_FILTER_LABEL,
  formatEndedBy,
  isShortCall,
} from "../rules/ended-by";
import { notifyAutocallResultEdited } from "../screen/result-edited";
import {
  RECORDING_SEARCH_MAX,
  RECORDING_SEARCH_MIN,
  cleanRecordingSearch,
  formatCallDirection,
  formatRecordingAt,
  formatRecordingTalk,
  recordingKstDay,
  type CallRecordingList,
  type CallRecordingRow,
} from "../rules/recordings";
import type { AutocallSelect } from "../settings/types";

/** 바뀔 일이 없는 값을 구독하는 자리 — 첫 화면만 서버 값으로 그리고 뒤에는 브라우저 값을 쓴다. */
const subscribeNothing = (): (() => void) => () => {};

/** 펼침 여부를 기억하는 브라우저 저장소 키. */
export const RECORDINGS_OPEN_KEY = "wedly.autocall.recordings.open";
/** 오늘 목록을 다시 읽는 간격. */
export const RECORDINGS_POLL_MS = 15_000;
/** 찾는 말을 치다 멈춘 뒤 읽기까지 기다리는 시간 — 글자마다 읽지 않게. 지울 때는 기다리지 않는다. */
export const SEARCH_DEBOUNCE_MS = 300;

const FAIL_MESSAGE = "녹음 목록을 불러오지 못했습니다. 잠시 뒤에 다시 해 주세요.";
const EDIT_FAIL_MESSAGE = "결과를 고치지 못했습니다. 잠시 뒤에 다시 해 주세요.";
const HEAD = ["시각", "업체", "번호", "담당", "결과"] as const;

type ApiBody =
  | { success: true; data: CallRecordingList }
  | { success: false; error?: { code?: string; message?: string } };

/** 결과 고치기(PATCH) 응답 — 성공이면 success 만 보고, 실패면 서버가 준 message 를 그대로 보인다. */
type EditBody = { success: true } | { success: false; error?: { code?: string; message?: string } };

/** 지금 고치고 있는 줄 — 한 번에 한 줄. 줄을 통화 번호로 구분해 들고 있어 목록을 다시 읽어도 사라지지 않는다. */
interface Editing {
  attemptId: string;
  /** 고르기 칸에서 지금 고른 결과 */
  value: string;
}
interface EditFailed {
  attemptId: string;
  message: string;
}

const EDIT_OPTIONS = AUTOCALL_EDITABLE_RESULTS.map((r) => ({ value: r, label: r }));

interface Loaded {
  /** 이 목록을 읽은 주소+거르기 값 — 지금 주소·거르기와 다르면 아직 옛 목록이다. */
  key: string;
  list: CallRecordingList;
}
interface Failed {
  key: string;
  message: string;
}

/**
 * 안 받은 통화인가 — 통화 시간 0초만으로 정하지 않는다(받자마자 끊긴 받은 통화도 0초다).
 * 서버가 정한 녹음 칸 상태가 「연결 안 됨」이거나, 서버가 끝난 이유를 실었을 때(안 받은 통화에만 싣는다)만 안 받은 통화다.
 */
function isUnansweredRow(r: CallRecordingRow): boolean {
  return r.talkSec <= 0 && (r.state === "notConnected" || !!r.endReason);
}

/** 목록 하나를 가리키는 열쇠 — 주소가 바뀌어도 옛 주소의 목록·오류를 새 것으로 보지 않게 주소까지 넣는다. */
function listKey(listUrl: string, q: string): string {
  return `${listUrl}?${q}`;
}

/** 「종료 주체」 칸 — 영업자 선끊기는 눈에 띄는 딱지, 「—」는 흐린 글자(NO.976). */
function EndedByValue({ endedBy }: { endedBy: string | undefined }) {
  const label = formatEndedBy(endedBy);
  if (endedBy === "staff") return <Badge variant="yellow">{label}</Badge>;
  if (label === ENDED_BY_NONE) return <span className="text-wedly-muted">{label}</span>;
  return <>{label}</>;
}

/** 빈 목록 글 — 찾는 중이면 찾는 말을, 「영업자 선끊기만 보기」를 켰으면 그 조건을 함께 알린다. */
function emptyListText(search: string | null | undefined, onlyStaffHangup: boolean): string {
  if (search) {
    return onlyStaffHangup
      ? `최근 90일에 「${search}」 통화 중 영업자가 먼저 끊은 통화가 없습니다.`
      : `최근 90일에 「${search}」 통화가 없습니다.`;
  }
  return onlyStaffHangup ? "이 날 영업자가 먼저 끊은 통화가 없습니다." : "이 날 끝난 통화가 없습니다.";
}

// 글자 크기 class(text-wedly-hint)가 있어 cn 에 넘기지 않고 문자열로 잇는다 — 일루아 cn 은 WEDLY 크기 층을 지운다.
const INPUT_CLASS = "h-8 rounded-wedly-input border border-wedly-bd bg-white px-2 text-wedly-hint tabular-nums text-wedly-t1";
const SELECT_CLASS = "h-8 py-0 px-2 text-wedly-hint rounded-wedly-input pr-8";

function readOpen(): boolean {
  try {
    const v = window.localStorage.getItem(RECORDINGS_OPEN_KEY);
    return v === "1" || v === "true";
  } catch {
    return false;
  }
}

function writeOpen(open: boolean): void {
  try {
    window.localStorage.setItem(RECORDINGS_OPEN_KEY, open ? "1" : "0");
  } catch {
    /* 저장소를 못 쓰면 이번 화면에서만 펼침 상태를 따른다 */
  }
}

const readOpenOnServer = (): boolean => false;

type FetchOutcome = { ok: true; list: CallRecordingList } | { ok: false; message: string };

/** 목록 한 번 읽기 — 화면 상태는 건드리지 않고 결과만 돌려준다(끊긴 요청도 실패로). */
async function fetchRecordings(listUrl: string, q: string, signal: AbortSignal): Promise<FetchOutcome> {
  try {
    const res = await fetch(`${listUrl}${q ? `?${q}` : ""}`, { signal, cache: "no-store" });
    const body = (await res.json().catch(() => null)) as ApiBody | null;
    if (body && body.success === true && body.data) return { ok: true, list: body.data };
    const message = body && body.success === false ? body.error?.message : undefined;
    return { ok: false, message: message || FAIL_MESSAGE };
  } catch {
    return { ok: false, message: FAIL_MESSAGE };
  }
}

export interface CallRecordingsCardProps {
  /** 목록·녹음 파일 주소 — 모듈 맨 위 상수(`ERP_CALL_RECORDING_ENDPOINTS`·`APP_CALL_RECORDING_ENDPOINTS`)로 넘긴다. */
  endpoints: CallRecordingEndpoints;
  /** 앱의 고르기 칸(CustomSelect). 안 주면 기본 `<select>`. */
  Select?: AutocallSelect;
}

export function CallRecordingsCard({ endpoints, Select = DefaultSelect }: CallRecordingsCardProps) {
  const panelId = useId();
  const userSelectId = useId();
  const resultSelectId = useId();
  const editSelectId = useId();
  const listUrl = endpoints.list;
  const resultUrl = endpoints.result;
  // 저장된 펼침 여부는 화면이 뜬 뒤에 읽는다 — 서버가 그린 첫 화면(접힘)과 어긋나지 않게.
  const storedOpen = useSyncExternalStore(subscribeNothing, readOpen, readOpenOnServer);
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? storedOpen;
  const [date, setDate] = useState(""); // 빈 칸 = 오늘(서버가 KST 오늘로 읽는다)
  const [userId, setUserId] = useState("");
  const [result, setResult] = useState("");
  const [onlyWith, setOnlyWith] = useState(false);
  const [onlyStaffHangup, setOnlyStaffHangup] = useState(false);
  const [searchText, setSearchText] = useState(""); // 입력칸 글자 그대로
  const [search, setSearch] = useState(""); // 실제로 찾는 말(두 글자 이상·멈춘 뒤) — 빈 값 = 찾기 안 함
  const [visible, setVisible] = useState(true);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<Failed | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [saving, setSaving] = useState(false);
  const [editFailed, setEditFailed] = useState<EditFailed | null>(null);

  const seqRef = useRef(0);
  const ctrlRef = useRef<AbortController | null>(null);
  const searchTimerRef = useRef<number | null>(null);
  // 저장이 끝난 뒤에 읽을 「지금」 거르기 조건 — 저장을 누른 때의 값이 아니라 끝난 때의 값으로 다시 읽는다.
  const queryRef = useRef("");
  const aliveRef = useRef(true);
  // 저장이 끝난 때 카드가 접혀 있으면 목록을 다시 읽지 않는다(접힌 카드는 읽지 않는 규칙 그대로).
  const openRef = useRef(open);

  const query = (() => {
    const p = new URLSearchParams();
    if (search) p.set("q", search);
    else if (date) p.set("date", date); // 찾는 동안은 날짜 대신 최근 90일 — 서버가 날짜를 보지 않는다
    if (userId) p.set("userId", userId);
    if (result) p.set("result", result);
    if (onlyWith) p.set("has", "1");
    if (onlyStaffHangup) p.set(ENDED_BY_QUERY_KEY, "staff");
    return p.toString();
  })();
  const today = recordingKstDay(new Date());
  const isToday = date === "" || date === today;
  const typed = cleanRecordingSearch(searchText); // 서버와 같은 다듬기(% _ \ 빼고 앞뒤 빈칸 걷기)
  const tooShort = typed.length > 0 && typed.length < RECORDING_SEARCH_MIN;

  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  // 화면을 떠난 뒤 끝난 저장 요청이 목록을 다시 읽거나 상태를 건드리지 않게 한다.
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    const sync = () => setVisible(document.visibilityState === "visible");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  const load = useCallback((q: string) => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const seq = ++seqRef.current;
    void fetchRecordings(listUrl, q, ctrl.signal).then((r) => {
      if (seq !== seqRef.current) return; // 늦게 온 옛 응답은 버린다
      const key = listKey(listUrl, q);
      if (r.ok) {
        setData({ key, list: r.list });
        setError(null);
      } else {
        setError({ key, message: r.message });
      }
    });
  }, [listUrl]);

  // 펼쳤을 때, 그리고 거르기를 바꿀 때마다 바로 읽는다. 접거나 화면을 떠나면 진행 중인 요청을 버린다.
  useEffect(() => {
    if (!open) return;
    load(query);
    return () => {
      seqRef.current += 1;
      ctrlRef.current?.abort();
    };
  }, [open, query, load]);

  // 오늘 목록은 펼쳐 있고 화면이 보이는 동안만 15초마다 다시 읽는다(업체·번호 찾기 중에는 읽지 않는다).
  useEffect(() => {
    if (!open || !isToday || !visible || search) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") load(query);
    }, RECORDINGS_POLL_MS);
    return () => window.clearInterval(id);
  }, [open, isToday, visible, search, query, load]);

  // 화면을 떠나면 기다리던 찾기를 버린다.
  useEffect(
    () => () => {
      if (searchTimerRef.current !== null) window.clearTimeout(searchTimerRef.current);
    },
    [],
  );

  /** 찾는 말을 정한다 — 바뀔 때만, 그때 담당 선택을 푼다(찾는 업체마다 건 사람이 달라서). */
  const commitSearch = (next: string) => {
    if (next === search) return;
    setSearch(next);
    setUserId("");
  };

  const onSearchChange = (value: string) => {
    setSearchText(value);
    if (searchTimerRef.current !== null) window.clearTimeout(searchTimerRef.current);
    searchTimerRef.current = null;
    const t = cleanRecordingSearch(value);
    if (t === "") {
      commitSearch(""); // 지우면 기다리지 않고 고른 날 목록으로
      return;
    }
    const next = t.length >= RECORDING_SEARCH_MIN ? t : ""; // 한 글자는 찾지 않는다(안내만)
    searchTimerRef.current = window.setTimeout(() => {
      searchTimerRef.current = null;
      commitSearch(next);
    }, SEARCH_DEBOUNCE_MS);
  };

  const toggle = () => {
    const next = !open;
    setToggled(next);
    writeOpen(next);
  };

  const startEdit = (row: CallRecordingRow) => {
    if (saving) return;
    setEditFailed(null);
    setEditing({ attemptId: row.attemptId, value: row.result ?? "" });
  };

  const cancelEdit = () => {
    if (saving) return;
    setEditing(null);
    setEditFailed(null);
  };

  /** 고른 결과를 서버에 저장한다 — 같은 값이면 요청 없이 닫고, 성공하면 통계·합계에 알리고 지금 거르기 조건 그대로 목록을 다시 읽는다. */
  const saveEdit = async (row: CallRecordingRow) => {
    if (!resultUrl || !editing || editing.attemptId !== row.attemptId || saving) return;
    const next = editing.value;
    if (next === row.result) {
      setEditing(null);
      setEditFailed(null);
      return;
    }
    if (!isEditableResult(next)) return;
    setSaving(true);
    setEditFailed(null);
    let failure: string | null = null;
    try {
      const res = await fetch(resultUrl(row.attemptId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ result: next }),
      });
      const body = (await res.json().catch(() => null)) as EditBody | null;
      if (!body || body.success !== true) {
        const message = body && body.success === false ? body.error?.message : undefined;
        failure = message || EDIT_FAIL_MESSAGE;
      }
    } catch {
      failure = EDIT_FAIL_MESSAGE;
    }
    // 서버 값은 이미 바뀌었으니 카드가 사라졌어도 통계·오늘 합계에는 알린다.
    if (failure === null) notifyAutocallResultEdited({ attemptId: row.attemptId, result: next });
    if (!aliveRef.current) return;
    setSaving(false);
    if (failure !== null) {
      setEditFailed({ attemptId: row.attemptId, message: failure });
      return;
    }
    setEditing(null);
    if (openRef.current) load(queryRef.current);
  };

  const key = listKey(listUrl, query);
  const currentError = error && error.key === key ? error : null;
  // 거르기를 막 바꿔 새 목록을 기다리는 동안은 옛 표를 흐리게 두되, 새 읽기가 실패하면 옛 표는 걷는다.
  const shown = data && (data.key === key || !currentError) ? data : null;
  const stale = shown !== null && shown.key !== key;
  const list = shown?.list ?? null;
  // 담당을 고른 뒤 읽기가 실패해 표를 걷어도 담당 칸은 남긴다 — 「전체」나 다른 담당으로 바로 되돌릴 수 있게 마지막 목록의 담당을 쓴다.
  const users = list?.users ?? (userId !== "" ? (data?.list.users ?? []) : []);
  const results = list?.results ?? [];
  const rows: CallRecordingRow[] = list?.rows ?? [];

  // 담당마다 그 범위(그날·찾은 90일)의 통화 수를 붙인다 — 여러 영업자가 번갈아 건 업체에서 누가 몇 번 걸었는지 바로 보이게.
  const userOptions = [
    { value: "", label: "전체" },
    ...users.map((u) => ({ value: u.userId, label: `${u.userName} · ${u.count}건` })),
  ];
  // 끝난 이유 선택지 — 정해진 순서대로, 0건·모르는 이유는 뺀다(옛 서버는 칸이 없어 아무것도 안 붙는다).
  const reasonOptions = END_REASON_ORDER.flatMap((reason) => {
    const count = list?.endReasons?.find((e) => e.reason === reason)?.count ?? 0;
    if (count <= 0) return [];
    return [{ value: endReasonFilterValue(reason), label: `${endReasonFilterLabel(reason)} · ${count.toLocaleString("ko-KR")}건` }];
  });
  // 고른 값이 새 목록에 없어도 선택지에 남긴다 — 끝난 이유 값은 「end:…」 대신 이름으로 보인다.
  const pickedReason = parseEndReasonFilter(result);
  const pickedMissing = result !== "" && !results.includes(result) && !reasonOptions.some((o) => o.value === result);
  const resultOptions = [
    { value: "", label: "전체" },
    ...(pickedMissing ? [{ value: result, label: pickedReason ? endReasonFilterLabel(pickedReason) : result }] : []),
    ...results.map((r) => ({ value: r, label: r })),
    ...reasonOptions,
  ];

  return (
    <section
      aria-label="통화 녹음"
      className="mt-1.5 rounded-wedly-inner border border-wedly-bd bg-white px-3.5 py-2.5 shadow-wedly-resting"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <h3 className="text-wedly-sub font-semibold text-wedly-t1">통화 녹음</h3>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          className="ml-auto"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={toggle}
        >
          {open ? "접기" : "펼치기"}
        </Button>
      </div>

      {open && (
        <div id={panelId} className="mt-2.5 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="날짜"
              value={date || today}
              max={today}
              disabled={search !== ""}
              title={search ? "업체·번호 찾기 중에는 최근 90일을 봅니다." : undefined}
              onChange={(e) => {
                setDate(e.target.value);
                // 담당 목록은 날마다 달라 옛 날의 선택을 가져가지 않는다.
                setUserId("");
              }}
              className={`${INPUT_CLASS} disabled:bg-wedly-bg-gray disabled:text-wedly-muted`}
            />
            <input
              type="search"
              aria-label="업체·번호 찾기"
              placeholder="업체·번호 찾기"
              value={searchText}
              maxLength={RECORDING_SEARCH_MAX}
              onChange={(e) => onSearchChange(e.target.value)}
              className={`${INPUT_CLASS} w-44`}
            />
            {users.length > 0 && (
              <div className="min-w-[140px]">
                {/* 숨긴 이름표 — aria-label 을 모르는 앱 고르기 칸도 id 로 「담당」 이름을 얻는다 */}
                <label htmlFor={userSelectId} className="sr-only">
                  담당
                </label>
                <Select
                  id={userSelectId}
                  aria-label="담당"
                  value={userId}
                  onChange={setUserId}
                  options={userOptions}
                  placeholder="전체"
                  controlClassName={SELECT_CLASS}
                />
              </div>
            )}
            <div className="min-w-[140px]">
              <label htmlFor={resultSelectId} className="sr-only">
                결과
              </label>
              <Select
                id={resultSelectId}
                aria-label="결과"
                value={result}
                onChange={setResult}
                options={resultOptions}
                placeholder="전체"
                controlClassName={SELECT_CLASS}
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-wedly-hint text-wedly-t1">
              <input
                type="checkbox"
                checked={onlyWith}
                onChange={(e) => setOnlyWith(e.target.checked)}
                className="accent-wedly-accent"
              />
              녹음 있는 통화만
            </label>
            <label className="inline-flex items-center gap-1.5 text-wedly-hint text-wedly-t1">
              <input
                type="checkbox"
                checked={onlyStaffHangup}
                onChange={(e) => setOnlyStaffHangup(e.target.checked)}
                className="accent-wedly-accent"
              />
              {STAFF_HANGUP_FILTER_LABEL}
            </label>
          </div>
          {tooShort && <p className="text-wedly-hint text-wedly-muted">두 글자 이상 넣어 주세요.</p>}

          {currentError && (
            <p role="alert" className="text-wedly-hint text-wedly-red-ink">
              {currentError.message}
            </p>
          )}
          {!shown && !currentError && <p className="text-wedly-hint text-wedly-muted">불러오는 중…</p>}

          {shown && (
            <div aria-busy={stale} className={cn("flex flex-col gap-2", stale && "opacity-60")}>
              {list?.truncated && (
                <p className="text-wedly-hint text-wedly-t2">통화가 많아 앞의 2,000건만 보여 줍니다.</p>
              )}
              {list?.search && rows.length > 0 && (
                <p className="text-wedly-hint text-wedly-t2">
                  {`「${list.search}」 최근 90일(${list.from}부터) 통화 ${rows.length.toLocaleString("ko-KR")}건`}
                </p>
              )}
              {rows.length === 0 && !stale ? (
                <p className="text-wedly-hint text-wedly-muted">
                  {emptyListText(list?.search, onlyStaffHangup)}
                </p>
              ) : (
                <div className="max-h-96 overflow-auto rounded-wedly-inner border border-wedly-bd">
                  <table className="w-full min-w-[820px] border-collapse">
                    <thead className="sticky top-0 z-10 bg-white text-wedly-tablehead">
                      <tr>
                        {HEAD.map((h) => (
                          <th key={h} className={`${TH_CELL} text-left`}>
                            {h}
                          </th>
                        ))}
                        <th className={`${TH_CELL} text-right`}>통화 시간</th>
                        <th className={`${TH_CELL} text-left`}>{ENDED_BY_COLUMN_LABEL}</th>
                        <th className={`${TH_CELL} text-left`}>녹음</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.attemptId}>
                          <td className={`${TD_CELL} whitespace-nowrap tabular-nums`}>{formatRecordingAt(r.at)}</td>
                          <td className={TD_CELL}>
                            <span className="font-semibold">{r.companyName || "(업체 이름 없음)"}</span>
                            {formatCallDirection(r.direction) && (
                              <>
                                {" "}
                                <span className="whitespace-nowrap text-wedly-hint text-wedly-muted">{formatCallDirection(r.direction)}</span>
                              </>
                            )}
                          </td>
                          <td className={`${TD_CELL} whitespace-nowrap tabular-nums`}>
                            {r.phoneLast4 ? `…${r.phoneLast4}` : "—"}
                          </td>
                          <td className={TD_CELL}>{r.userName}</td>
                          <td className={TD_CELL}>
                            {editing?.attemptId === r.attemptId && resultUrl ? (
                              <div className="flex flex-col gap-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <div className="min-w-[120px]">
                                    <label htmlFor={editSelectId} className="sr-only">
                                      결과 고르기
                                    </label>
                                    <Select
                                      id={editSelectId}
                                      aria-label="결과 고르기"
                                      value={editing.value}
                                      onChange={(value) => setEditing({ attemptId: r.attemptId, value })}
                                      options={EDIT_OPTIONS}
                                      placeholder="결과 고르기"
                                      disabled={saving}
                                      controlClassName={SELECT_CLASS}
                                    />
                                  </div>
                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="xs"
                                    loading={saving}
                                    disabled={!isEditableResult(editing.value)}
                                    onClick={() => void saveEdit(r)}
                                  >
                                    저장
                                  </Button>
                                  <Button type="button" variant="secondary" size="xs" disabled={saving} onClick={cancelEdit}>
                                    취소
                                  </Button>
                                </div>
                                {editFailed?.attemptId === r.attemptId && (
                                  <p role="alert" className="text-wedly-hint text-wedly-red-ink">
                                    {editFailed.message}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {r.result ? <Badge variant={resultBadgeVariant(r.result)}>{r.result}</Badge> : "—"}
                                {r.editable === true && resultUrl && (
                                  <Button type="button" variant="ghost" size="xs" disabled={saving} onClick={() => startEdit(r)}>
                                    수정
                                  </Button>
                                )}
                              </div>
                            )}
                          </td>
                          <td
                            className={`${TD_CELL} whitespace-nowrap text-right tabular-nums`}
                            title={isUnansweredRow(r) ? undefined : (formatAnsweredRing(r.ringSec) ?? undefined)}
                          >
                            {isUnansweredRow(r)
                              ? (formatEndReasonCell(r.endReason, r.ringSec) ?? formatRecordingTalk(r.talkSec))
                              : formatRecordingTalk(r.talkSec)}
                            {isShortCall(r.endedBy, r.talkSec) && (
                              <>
                                {" "}
                                <span className="whitespace-nowrap text-wedly-hint text-wedly-muted">{SHORT_CALL_LABEL}</span>
                              </>
                            )}
                          </td>
                          <td className={`${TD_CELL} whitespace-nowrap`}>
                            <EndedByValue endedBy={r.endedBy} />
                          </td>
                          <td className={TD_CELL}>
                            <CallRecordingCell
                              key={r.attemptId}
                              attemptId={r.attemptId}
                              state={r.state}
                              audioUrl={endpoints.audio}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
