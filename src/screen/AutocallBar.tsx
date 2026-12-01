"use client";

// NO.775 목록 화면 탭 줄 바로 아래 한 줄 막대 — 업무폰·걸 목록(지금 탭 + 내 오토콜 필터 + 관리자 대상 조건)·오늘 기록·설정·오토콜 시작/멈춤.
// NO.803 「설정」은 오토콜을 쓰는 모든 직원에게 보인다 — 직원은 내 오토콜 필터만, 관리자는 전체 설정·직원별 필터까지 고친다.
// canOpenSettings 를 거짓으로 주면 「설정」 단추를 그리지 않는다 — AutocallWorkspace 는 보기 전용 창이 있어 늘 참으로 둔다.
// 좁으면 줄바꿈한다. 상태를 못 읽었으면 막대 자리에 오류 글 하나만 보이고 목록 화면은 그대로 쓴다.
import { useState } from "react";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { listCaption, skipRows, skipTotal, startBlock, type AutocallPreview, type AutocallScreenState } from "./autocall-view";
import type { Reply } from "./use-autocall";

/** 막대에서 여는 창 넷 — 한 번에 하나만 뜬다 */
export type AutocallDialogName = "pairing" | "device" | "today" | "settings";

interface AutocallBarProps {
  /** 아직 못 읽었으면 null */
  state: AutocallScreenState | null;
  /** 첫 읽기가 실패했을 때만 — 서버 글 */
  loadError: string;
  /** 목록 화면의 지금 목록 이름 */
  tabLabel: string;
  /** 목록 이름 뒤에 붙는 낱말 — 기본 「탭」(ERP). 다른 앱은 「목록」 */
  listNoun?: string;
  /** 내 오토콜 필터 수(NO.803) — 도는 중에도 다음 번호부터 지금 저장값이 걸리므로 늘 지금 값 */
  filterCount: number;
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
  busy: { start: boolean; stop: boolean };
  onStart: () => Promise<Reply<unknown>>;
  onStop: () => Promise<Reply<unknown>>;
  onOpenDialog: (name: AutocallDialogName) => void;
  /** 거짓이면 「설정」 단추를 그리지 않는다. 기본 참 */
  canOpenSettings?: boolean;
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
  busy,
  onStart,
  onStop,
  onOpenDialog,
  canOpenSettings = true,
}: AutocallBarProps) {
  const [actionError, setActionError] = useState("");
  const [skipOpen, setSkipOpen] = useState(false);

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
  const block = startBlock(state, callable, tabOk, targetEmpty, filterEmpty);
  // 실행 중에는 실행에 실린 목록 이름을 보인다 — 그 사이 탭을 바꿔도 걸고 있는 목록이 바뀌지 않는다.
  const caption = listCaption(run !== null ? run.listLabel : tabLabel, filterCount, targetCount, listNoun);
  const rows = run === null && skipped !== null ? skipRows(skipped) : null;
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
        {run === null && callable !== null && (
          <span className="text-wedly-sub text-wedly-t2 tabular-nums">{`${callable.toLocaleString("ko-KR")}개 걸 수 있음`}</span>
        )}
        {rows !== null && (
          <Button type="button" variant="ghost" size="sm" aria-expanded={skipOpen} onClick={() => setSkipOpen((open) => !open)}>
            {`빠지는 번호 ${skipTotal(rows).toLocaleString("ko-KR")}개`}
          </Button>
        )}

        <div className="flex items-center gap-1.5">
          <span className="text-wedly-sub text-wedly-t2 tabular-nums">{`오늘 ${state.today.totals.calls}통`}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => onOpenDialog("today")}>오늘 기록</Button>
          {canOpenSettings && <Button type="button" variant="ghost" size="sm" onClick={() => onOpenDialog("settings")}>설정</Button>}
        </div>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2.5">
          {note !== "" && (
            <span aria-live="polite" className={actionError !== "" ? "text-wedly-sub text-wedly-red-ink" : "text-wedly-sub text-wedly-t2"}>{note}</span>
          )}
          {/* NO.799 도는 동안은 「오토콜 시작」 자리에 빨간 멈춤 — 멈추면 다시 시작 단추로 돌아온다 */}
          {block.running ? (
            <Button type="button" variant="danger" size="sm" loading={busy.stop} onClick={() => void act(onStop)}>
              <span aria-hidden="true">■</span> 멈춤
            </Button>
          ) : (
            <Button type="button" variant="primary" size="sm" disabled={block.disabled} loading={busy.start} onClick={() => void act(onStart)}>오토콜 시작</Button>
          )}
        </div>
      </div>

      {rows !== null && skipOpen && (
        <ul className="mt-2.5 grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-4 gap-y-1.5 rounded-wedly-btn border border-wedly-bd bg-wedly-bg-page px-3 py-2.5">
          {rows.map((row) => (
            <li key={row.reason} className="flex justify-between gap-2 text-wedly-sub text-wedly-t2">
              <span>{row.label}</span>
              <span className="font-bold tabular-nums">{row.count.toLocaleString("ko-KR")}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
