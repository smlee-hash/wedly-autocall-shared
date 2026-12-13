"use client";

// NO.775 목록 화면 탭 줄 바로 아래 한 줄 막대 — 업무폰·걸 목록(지금 탭 + 내 오토콜 필터 + 관리자 대상 조건)·오늘 기록·설정·오토콜 시작/멈춤.
// NO.803 「설정」은 오토콜을 쓰는 모든 직원에게 보인다 — 직원은 내 오토콜 필터만, 관리자는 전체 설정·직원별 필터까지 고친다.
// canOpenSettings 를 거짓으로 주면 「설정」 단추를 그리지 않는다 — AutocallWorkspace 는 보기 전용 창이 있어 늘 참으로 둔다.
// 좁으면 줄바꿈한다. 상태를 못 읽었으면 막대 자리에 오류 글 하나만 보이고 목록 화면은 그대로 쓴다.
import { useState, type ReactNode } from "react";
import type { AutocallRound } from "../rules";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import {
  listCaption,
  NO_ROUND,
  roundStartOf,
  skipRows,
  startBlock,
  type AutocallPreview,
  type AutocallScreenState,
  type RoundStartState,
  type StartBlockOptions,
} from "./autocall-view";
import type { Reply } from "./use-autocall";

/** 막대에서 여는 창 넷 — 한 번에 하나만 뜬다 */
export type AutocallDialogName = "pairing" | "device" | "today" | "settings";

/**
 * 0.7.0 — 앱이 막대 값을 직접 센다(AutocallWorkspace 의 barView). 주면 미리 세기 주소를 부르지 않고 막대가 이 값을 그린다.
 * 도는 동안의 막대는 옛 그대로라 caption·extra·skipRows·callable 은 도는 동안 쓰지 않는다(실행에 실린 목록 이름과 멈춤 단추).
 */
export interface AutocallBarView {
  /** 지금 걸 수 있는 번호 수 — 시작 막기도 이 값으로 한다 */
  callable: number;
  /** 「빠지는 번호」 접기 안의 줄 — 앱이 준 차례 그대로. 비었거나 합이 0 이면 「빠지는 번호가 없습니다」 */
  skipRows: Array<{ key: string; label: string; count: number }>;
  /** 목록 이름 자리에 보일 글. 안 주면 지금 쓰는 글(목록 이름 + 필터 수) */
  caption?: string;
  /** 「빠지는 번호」 단추 뒤 「오늘 N통」 앞에 그릴 것(예: 거는 순서 칩) */
  extra?: ReactNode;
  /** 걸 수 있는 번호가 0개일 때 막는 까닭 자리에 보일 글. 안 주면 지금 쓰는 안내 글(onEmptyStart 가 있으면 안내 글 없음) */
  noCallableText?: string;
  /** 주면 걸 수 있는 번호가 0개여도 시작 단추를 막지 않고, 누르면 시작 요청 대신 이 함수를 부른다 */
  onEmptyStart?: () => void;
}

/**
 * barView 와 한 바퀴 상태(0.8.0)가 startBlock 에 주는 옵션 — 둘 다 없으면 undefined 라 옛 동작 그대로.
 * round 는 미리 세기의 round 를 roundStartOf 로 옮긴 값(앱이 직접 세는 barView 길에는 미리 세기가 없어 늘 NO_ROUND).
 */
export function startOptionsOf(view: AutocallBarView | undefined, round: RoundStartState = NO_ROUND): StartBlockOptions | undefined {
  const hasRound = round.done || round.restartedToday;
  if (view === undefined) return hasRound ? { round } : undefined;
  const base: StartBlockOptions = { noCallableText: view.noCallableText, allowEmptyStart: view.onEmptyStart !== undefined };
  return hasRound ? { ...base, round } : base;
}

const NO_SKIP_TEXT = "빠지는 번호가 없습니다";

interface AutocallBarProps {
  /** 아직 못 읽었으면 null */
  state: AutocallScreenState | null;
  /** 첫 읽기가 실패했을 때만 — 서버 글 */
  loadError: string;
  /** 목록 화면의 지금 목록 이름 */
  tabLabel: string;
  /** 목록 이름 뒤에 붙는 낱말 — 기본 「탭」(ERP). 다른 앱은 「목록」 */
  listNoun?: string;
  /** 내 오토콜 필터 수(NO.803) — 도는 중에도 다음 번호부터 지금 저장값이 걸리므로 늘 지금 값. 0.8.3 null = 아직 모르거나 읽지 못함(글에서 뺀다) */
  filterCount: number | null;
  /** 관리자 대상 조건 수(NO.797) — 도는 중에도 다음 번호부터 지금 조건이 걸리므로 늘 지금 값 */
  targetCount: number;
  /** 대상 조건에 맞는 DB 가 0개 — 시작을 막는다 */
  targetEmpty: boolean;
  /** 줄 모드 — 표에는 줄이 있는데 설정 조건에 맞는 줄이 하나도 없다. 시작을 막는다 */
  filterEmpty?: boolean;
  tabOk: boolean;
  /** 세는 중이거나 실패면 null */
  callable: number | null;
  skipped: AutocallPreview["skipped"] | null;
  /** 0.8.0 같은 필터의 한 바퀴 요약 — 한 바퀴를 다 걸었으면 시작을 막지 않고(누르면 알림 창) 막대 글로 알린다. 없거나 옛 서버면 null */
  round?: AutocallRound | null;
  /** 0.8.0 처음부터 다시 걸도록 했는데 오늘 걸 번호가 없는 때 — 막대 글로 「내일부터 겁니다」를 알린다 */
  restartedToday?: boolean;
  busy: { start: boolean; stop: boolean };
  onStart: () => Promise<Reply<unknown>>;
  onStop: () => Promise<Reply<unknown>>;
  onOpenDialog: (name: AutocallDialogName) => void;
  /** 거짓이면 「설정」 단추를 그리지 않는다. 기본 참 */
  canOpenSettings?: boolean;
  /** 0.7.0 — 앱이 센 값(위 AutocallBarView). 주면 callable·skipped 대신 이 값을 쓴다 */
  barView?: AutocallBarView;
  /** 0.8.2 — 「처음부터 다시 걸기」가 성공할 때마다 1 씩 늘어나는 번호. 번호가 바뀌면 열려 있던 「빠지는 번호」 접기를 닫는다. 기본 0(안 주면 닫지 않는다) */
  restartSeq?: number;
}

export function AutocallBar({
  state,
  loadError,
  tabLabel,
  listNoun = "탭",
  filterCount,
  targetCount,
  targetEmpty,
  filterEmpty = false,
  tabOk,
  callable,
  skipped,
  round = null,
  restartedToday = false,
  busy,
  onStart,
  onStop,
  onOpenDialog,
  canOpenSettings = true,
  barView,
  restartSeq = 0,
}: AutocallBarProps) {
  const [actionError, setActionError] = useState("");
  const [skipOpen, setSkipOpen] = useState(false);
  // 다시 걸기 번호가 바뀌면 접기를 닫는다 — 그리는 중에 바로 맞춘다(효과로 하면 한 번 열린 채 그려진다).
  // 아래 state === null 로 일찍 돌려보내기보다 앞이라, 막대가 잠깐 비는 사이 번호가 바뀌어도 다시 나타날 때 닫혀 있다.
  const [seenRestartSeq, setSeenRestartSeq] = useState(restartSeq);
  if (seenRestartSeq !== restartSeq) {
    setSeenRestartSeq(restartSeq);
    setSkipOpen(false);
  }

  if (state === null) {
    // 읽는 중에는 비워 두고, 첫 읽기가 막혔을 때(401·403 등)만 서버 글을 보인다.
    if (loadError === "") return null;
    return (
      <div role="alert" className="rounded-wedly-inner border border-wedly-bd bg-white px-3.5 py-2.5 text-wedly-sub text-wedly-red-ink">
        {loadError}
      </div>
    );
  }

  const { device, run } = state;
  const block = startBlock(
    state,
    barView !== undefined ? barView.callable : callable,
    tabOk,
    targetEmpty,
    filterEmpty,
    startOptionsOf(barView, roundStartOf(round, restartedToday)),
  );
  // 실행 중에는 실행에 실린 목록 이름을 보인다 — 그 사이 탭을 바꿔도 걸고 있는 목록이 바뀌지 않는다.
  // barView 의 글·개수·접기·extra 는 서 있을 때만 쓴다(도는 동안의 막대는 옛 그대로).
  const view = run === null ? barView : undefined;
  const caption = view?.caption ?? listCaption(run !== null ? run.listLabel : tabLabel, filterCount, targetCount, listNoun);
  const shownCallable = view !== undefined ? view.callable : run === null ? callable : null;
  // 접기 안의 줄 — barView 는 앱이 준 줄(없어도 단추는 보인다), 옛 길은 미리 세기 답
  const rows: Array<{ key: string; label: string; count: number }> | null =
    view !== undefined
      ? view.skipRows
      : run === null && skipped !== null
        ? skipRows(skipped).map((row) => ({ key: row.reason, label: row.label, count: row.count }))
        : null;
  const rowsTotal = rows === null ? 0 : rows.reduce((sum, row) => sum + row.count, 0);
  // 동작이 실패하면 막는 까닭 자리에 서버 글을 대신 보인다
  const note = actionError !== "" ? actionError : block.why;

  const act = async (job: () => Promise<Reply<unknown>>) => {
    setActionError("");
    const reply = await job();
    if (!reply.ok && reply.message !== "") setActionError(reply.message);
  };

  return (
    <Card variant="plain" padding="none" role="region" aria-label="오토콜" className="px-3.5 py-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-wedly-sub font-bold text-wedly-navy">오토콜</span>

        {device === null ? (
          <Button type="button" variant="secondary" size="sm" onClick={() => onOpenDialog("pairing")}>업무폰 연결</Button>
        ) : (
          <div className="flex items-center gap-1.5">
            <Badge variant={device.online ? "green" : "red"}>{device.online ? "연결됨" : "신호 끊김"}</Badge>
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenDialog("device")}>업무폰</Button>
          </div>
        )}

        <span className="text-wedly-sub font-medium text-wedly-t1">{caption}</span>
        {run === null && shownCallable !== null && (
          <span className="text-wedly-sub text-wedly-t2 tabular-nums">{`${shownCallable.toLocaleString("ko-KR")}개 걸 수 있음`}</span>
        )}
        {rows !== null && (
          <Button type="button" variant="ghost" size="sm" aria-expanded={skipOpen} onClick={() => setSkipOpen((open) => !open)}>
            {`빠지는 번호 ${rowsTotal.toLocaleString("ko-KR")}개`}
          </Button>
        )}
        {view?.extra}

        <div className="flex items-center gap-1.5">
          <span className="text-wedly-sub text-wedly-t2 tabular-nums">{`오늘 ${state.today.totals.calls}통`}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => onOpenDialog("today")}>오늘 기록</Button>
          {canOpenSettings && <Button type="button" variant="ghost" size="sm" onClick={() => onOpenDialog("settings")}>설정</Button>}
        </div>

        {/* 641px 보다 좁으면 오른쪽 끝(ml-auto)에 붙이지 않고 왼쪽부터 놓는다 */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2.5 max-[641px]:ml-0 max-[641px]:justify-start">
          {/* 0.9.10 빈 상태에서도 aria-live 칸을 유지해 안내 글이 생길 때 화면 낭독기가 변화를 읽게 한다(빈 때는 sr-only 로 공간만 뺀다) */}
          <span
            aria-live="polite"
            className={note === "" ? "sr-only" : actionError !== "" ? "text-wedly-sub text-wedly-red-ink" : "text-wedly-sub text-wedly-t2"}
          >
            {note}
          </span>
          {/* NO.799 도는 동안은 「오토콜 시작」 자리에 빨간 멈춤 — 멈추면 다시 시작 단추로 돌아온다 */}
          {/* 열쇠(key)를 서로 다르게 둔다 — 창이 닫히며 초점을 돌려줄 때 같은 단추 요소가 「멈춤」으로 바뀌어 초점을 받지 않게 */}
          {block.running ? (
            <Button key="stop" type="button" variant="danger" size="sm" loading={busy.stop} onClick={() => void act(onStop)}>
              <span aria-hidden="true">■</span> 멈춤
            </Button>
          ) : (
            <Button key="start" type="button" variant="primary" size="sm" disabled={block.disabled} loading={busy.start} onClick={() => void act(onStart)}>오토콜 시작</Button>
          )}
        </div>
      </div>

      {rows !== null && skipOpen && (
        <ul className="mt-2.5 grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-4 gap-y-1.5 rounded-wedly-btn border border-wedly-bd bg-wedly-bg-page px-3 py-2.5">
          {rowsTotal === 0 ? (
            <li className="text-wedly-sub text-wedly-t2">{NO_SKIP_TEXT}</li>
          ) : (
            rows.map((row) => (
              // 이번 바퀴에 이미 건 번호 줄만 진한 남색 — 시안에서 이번 바퀴 줄이 눈에 띄게
              <li key={row.key} className={row.key === "round-called" ? "flex justify-between gap-2 text-wedly-sub text-wedly-navy" : "flex justify-between gap-2 text-wedly-sub text-wedly-t2"}>
                <span>{row.label}</span>
                <span className="font-bold tabular-nums">{row.count.toLocaleString("ko-KR")}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </Card>
  );
}
