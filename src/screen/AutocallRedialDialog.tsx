"use client";

// NO.1090 「오늘 건 번호도 처음부터 다시 걸기」 확인 창 — 다시 걸 번호 수를 보여 주고, 확인해야 시작한다.
// 시작은 서버 요청이라 하는 동안 두 단추를 막고 닫지 않으며, 실패하면 서버 글을 창 안에 보인다. 성공하면 부모가 창을 닫는다.
import { useRef, useState } from "react";
import type { RedialOffer } from "../primary-target/redial-view";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import type { Reply, RoundRestart } from "./use-autocall";
import { useDialogFocus } from "./use-dialog-focus";

export const REDIAL_BUTTON_LABEL = "오늘 건 번호도 처음부터 다시 걸기";
export const REDIAL_DIALOG_TITLE = "오늘 건 번호도 처음부터 다시 걸까요?";
export const REDIAL_DIALOG_NOTE = "이번에는 오늘 이미 건 번호와 부재 다시 걸기를 기다리는 번호도 다시 겁니다. 이 바퀴 안에서 같은 번호를 두 번 걸지는 않습니다.";
export const REDIAL_DIALOG_KEEP_NOTE = "수신거부·없는 번호·관심 없음·계약한 곳·다른 담당 번호는 계속 뺍니다.";

export interface AutocallRedialDialogProps {
  /** 막대와 같은 목록 이름 줄 */
  caption: string;
  /** 창을 열 때의 값 — 다시 걸기 중 미리 세기가 바뀌어도 숫자가 흔들리지 않게 부모가 붙들어 둔다 */
  redial: RedialOffer;
  /** 다시 걸기·시작 요청이 도는 동안 */
  busy: boolean;
  /** 다시 걸기 시작 — 성공하면 부모가 창을 닫는다. 실패 글(message)은 이 창이 보인다 */
  onStart: () => Promise<Reply<RoundRestart>>;
  onClose: () => void;
}

export function AutocallRedialDialog({ caption, redial, busy, onStart, onClose }: AutocallRedialDialogProps) {
  const [error, setError] = useState("");
  const startButton = useRef<HTMLButtonElement>(null);
  useDialogFocus(startButton);

  const start = async () => {
    setError("");
    const reply = await onStart();
    // 글이 빈 실패는 같은 동작이 이미 돌고 있어 무시했다는 뜻이라 보이지 않는다
    if (!reply.ok && reply.message !== "") setError(reply.message);
  };

  // 요청이 도는 동안은 ×·Esc·바깥 누름으로 닫지 않는다 — 닫히면 실패 글을 보일 곳이 없고, 성공하면 창 없이 전화가 걸린다
  const close = () => {
    if (!busy) onClose();
  };

  return (
    <Modal
      open
      onClose={close}
      title={REDIAL_DIALOG_TITLE}
      description={
        <>
          다시 걸 번호 <b className="font-bold tabular-nums">{redial.available.toLocaleString("ko-KR")}</b>개
        </>
      }
      widthClass="max-w-md"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" size="md" disabled={busy} onClick={close}>취소</Button>
          <Button ref={startButton} type="button" variant="primary" size="md" disabled={busy} loading={busy} onClick={() => void start()}>다시 걸기 시작</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-2.5 min-[641px]:px-2">
        <div className="rounded-wedly-btn border border-wedly-bd bg-wedly-bg-page px-3 py-2.5 text-wedly-hint text-wedly-t2">{caption}</div>
        <p className="text-wedly-sub text-wedly-t1">{REDIAL_DIALOG_NOTE}</p>
        <p className="text-wedly-sub text-wedly-t2">{REDIAL_DIALOG_KEEP_NOTE}</p>
        <p className="text-wedly-sub text-wedly-t2">같은 목록·필터를 쓰는 담당자와 한 바퀴를 함께 쓰며, 다시 걸기는 하루 {redial.limit.toLocaleString("ko-KR")}번입니다.</p>
        {error !== "" && (
          <p role="alert" className="text-wedly-sub text-wedly-red-ink">{error}</p>
        )}
      </div>
    </Modal>
  );
}
