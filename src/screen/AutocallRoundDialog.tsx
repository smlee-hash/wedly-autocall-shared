"use client";

// 0.8.0 한 바퀴 끝 알림 창 — 같은 필터 안 번호를 한 번씩 다 걸었을 때 「같은 필터로 처음부터 다시 걸까요?」를 묻는다.
// 승인 시안(2026-12-03 autocall-round-done-popup): 제목·설명(건 번호 개수 굵게)·목록 이름 + 필터 칩 상자·안내 글·(모두 오늘 건 번호면) 오늘 글·두 단추.
// 처음부터 다시 걸기는 서버 요청이라 하는 동안 두 단추를 막고, 실패하면 서버 글을 창 안에 보인다. 성공하면 부모가 창을 닫는다.
import { useRef, useState } from "react";
import type { AutocallRound } from "../rules";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import type { Reply, RoundRestart } from "./use-autocall";
import { useDialogFocus } from "./use-dialog-focus";

export const ROUND_DIALOG_TITLE = "같은 필터로 처음부터 다시 걸까요?";
export const ROUND_DIALOG_NOTE = "처음부터 다시 걸면 건 지 오래된 번호부터 다시 겁니다.";
export const ROUND_DIALOG_TODAY_NOTE = "모두 오늘 건 번호입니다. 같은 번호는 하루에 한 번만 걸어서, 처음부터 다시 걸면 내일부터 겁니다.";
// NO.1090 — 오늘 다시 걸 수 있으면 「내일부터」 대신 이 글과 「오늘 건 번호도 다시 걸기」를 낸다
export const ROUND_DIALOG_REDIAL_NOTE = "모두 오늘 건 번호입니다. 오늘 다시 걸려면 「오늘 건 번호도 다시 걸기」를 누르고 건수를 확인하세요.";
export const ROUND_DIALOG_REDIAL_LABEL = "오늘 건 번호도 다시 걸기";

export interface AutocallRoundDialogProps {
  /** 막대와 같은 목록 이름 줄 — 「1차 DB 탭 · 내 필터 2개」 */
  caption: string;
  /** 내 오토콜 필터 한 줄씩 — 없으면 칩 칸을 그리지 않는다 */
  chips: readonly string[];
  /** 창을 열 때의 한 바퀴 요약 — 다시 걸기 중 미리 세기가 바뀌어도 숫자가 흔들리지 않게 부모가 붙들어 둔다 */
  round: AutocallRound;
  /** 다시 걸기·시작 요청이 도는 동안 */
  busy: boolean;
  /** 처음부터 다시 걸기 — 성공하면 부모가 창을 닫는다. 실패 글(message)은 이 창이 보인다 */
  onRestart: () => Promise<Reply<RoundRestart>>;
  /** 새 필터 설정 — 부모가 이 창을 닫고 설정 창을 연다 */
  onNewFilter: () => void;
  onClose: () => void;
  /** NO.1090 — 모두 오늘 건 번호이고 다시 걸 수 있을 때만 준다. 주면 「처음부터 다시 걸기」 자리에 다시 걸기 단추를 둔다 */
  onRedial?: () => void;
}

export function AutocallRoundDialog({ caption, chips, round, busy, onRestart, onNewFilter, onClose, onRedial }: AutocallRoundDialogProps) {
  const [error, setError] = useState("");
  // 시안: 창이 열리면 「처음부터 다시 걸기」에 초점, 닫으면 열기 전 자리로(글 치는 중이면 건드리지 않는다)
  const restartButton = useRef<HTMLButtonElement>(null);
  useDialogFocus(restartButton);

  const restart = async () => {
    setError("");
    const reply = await onRestart();
    // 글이 빈 실패는 같은 동작이 이미 돌고 있어 무시했다는 뜻이라 보이지 않는다
    if (!reply.ok && reply.message !== "") setError(reply.message);
  };

  // 다시 걸기 요청이 도는 동안은 ×·Esc·바깥 누름으로 닫지 않는다 — 닫히면 실패 글을 보일 곳이 없고, 성공하면 창 없이 전화가 걸린다
  const close = () => {
    if (!busy) onClose();
  };

  return (
    <Modal
      open
      onClose={close}
      title={ROUND_DIALOG_TITLE}
      description={
        <>
          필터 안 번호 <b className="font-bold tabular-nums">{round.called.toLocaleString("ko-KR")}</b>개를 한 번씩 다 걸었습니다
        </>
      }
      widthClass="max-w-md"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" size="md" disabled={busy} onClick={onNewFilter}>새 필터 설정</Button>
          {onRedial ? (
            <Button ref={restartButton} type="button" variant="primary" size="md" disabled={busy} onClick={onRedial}>{ROUND_DIALOG_REDIAL_LABEL}</Button>
          ) : (
            <Button ref={restartButton} type="button" variant="primary" size="md" disabled={busy} loading={busy} onClick={() => void restart()}>처음부터 다시 걸기</Button>
          )}
        </div>
      }
    >
      {/* 시안 본문 여백 — 넓은 화면 좌우 24px(공용 창 16px + 8px), 640px 이하 16px */}
      <div className="flex flex-col gap-2.5 min-[641px]:px-2">
        <div className="rounded-wedly-btn border border-wedly-bd bg-wedly-bg-page px-3 py-2.5">
          <div className="text-wedly-hint text-wedly-t2">{caption}</div>
          {chips.length > 0 && (
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {chips.map((chip, index) => (
                <li key={`${index}-${chip}`} className="inline-flex h-6 items-center rounded-full bg-wedly-bg-blue px-2.5 text-wedly-hint font-semibold text-wedly-navy">
                  {chip}
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="text-wedly-sub text-wedly-t1">{ROUND_DIALOG_NOTE}</p>
        {round.allToday && <p className="text-wedly-sub text-wedly-t2">{onRedial ? ROUND_DIALOG_REDIAL_NOTE : ROUND_DIALOG_TODAY_NOTE}</p>}
        {error !== "" && (
          <p role="alert" className="text-wedly-sub text-wedly-red-ink">{error}</p>
        )}
      </div>
    </Modal>
  );
}
