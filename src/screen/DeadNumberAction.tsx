"use client";

// 0.9.2 울리는 중 「결번 — 저장하고 다음 번호」 단추 — 통화 칸(AutocallCallPanel)과 1차 DB 오토콜 화면의 통화 창(PrimaryResultModal)·상태 띠가 같이 쓴다.
// 이미 결번으로 저장했으면(view.marked) 단추 대신 「결번 저장함 · 끊는 중」 알약을 보인다.
// 누르면 확인 없이 바로 onMark 를 부른다. 보내는 동안은 단추를 막고, 저장에 성공하면(onMark 가 true) 이 시도가 끝날 때까지 계속 막아 두 번 보내지 않는다.
// 안내(성공·오류)는 이 칸이 아니라 부른 쪽이 보인다 — 통화가 먼저 끝나면 이 칸이 사라지는 틈에도 안내가 남아야 하기 때문이다.
import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/Button";
import { pillClass } from "./autocall-view";
import { DEAD_NUMBER_LABEL, DEAD_NUMBER_MARKED_LABEL, type DeadNumberView } from "./dead-number";

interface DeadNumberActionProps {
  view: DeadNumberView;
  /** 결번 저장을 요청한다. 저장됐으면 true, 막혔거나 실패했으면 false — 안내는 이 함수 안에서 보인다 */
  onMark: (attemptId: string) => Promise<boolean>;
  /** 단추 자리·크기를 부른 쪽이 정한다(예: 칸 폭 가득) */
  className?: string;
}

export function DeadNumberAction({ view, onMark, className }: DeadNumberActionProps) {
  const [sending, setSending] = useState(false);
  // 같은 틱에 두 번 눌러도 한 번만 — 상태는 다시 그린 뒤에야 바뀌므로 ref 로도 막는다
  const lockRef = useRef(false);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  if (view.marked) {
    return (
      <span role="status" className={pillClass("ok")}>
        {DEAD_NUMBER_MARKED_LABEL}
      </span>
    );
  }

  const press = async () => {
    if (lockRef.current) return;
    lockRef.current = true;
    setSending(true);
    let saved = false;
    try {
      saved = await onMark(view.attemptId);
    } finally {
      // 저장됐으면 잠금을 풀지 않는다 — 폰이 끊을 때까지 같은 시도에 다시 보내지 않게
      if (!saved) lockRef.current = false;
      if (aliveRef.current && !saved) setSending(false);
    }
  };

  return (
    <Button type="button" variant="secondary" size="sm" className={className} loading={sending} onClick={() => void press()}>
      {DEAD_NUMBER_LABEL}
    </Button>
  );
}
