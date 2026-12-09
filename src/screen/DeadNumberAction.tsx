"use client";

// 0.9.2 울리는 중 「결번 — 저장하고 다음 번호」 단추 — 통화 칸(AutocallCallPanel)과 1차 DB 오토콜 화면의 통화 창(PrimaryResultModal)·상태 띠가 같이 쓴다.
// 이미 결번으로 저장했으면(view.marked) 단추 대신 「결번 저장함 · 끊는 중」 알약을 보인다.
// 누르면 확인 없이 바로 onMark 를 부른다. 보내는 동안은 단추를 막고, 저장에 성공하면(onMark 가 true) 이 시도가 끝날 때까지 계속 막아 두 번 보내지 않는다.
// 안내(성공·오류)는 이 칸이 아니라 부른 쪽이 보인다 — 통화가 먼저 끝나 이 칸이 사라지는 틈에도 안내가 남아야 하기 때문이다.
// 0.9.3 처음 그려지거나 시도(view.attemptId)가 바뀌면 DEAD_NUMBER_ARM_MS 동안 단추를 막고 누름을 무시한다 — 2초 폴링으로 번호가 바뀐 직후,
// 앞 업체를 결번으로 저장하려던 손이 다음 업체의 새 단추를 눌러 정상 번호가 결번이 되는 일을 막는다. 막힘·잠금·보내는 중은 모두 「그 시도」 기준이라
// 같은 인스턴스가 다른 시도로 재사용돼도(key 없이 attemptId 만 바뀌어도) 앞 시도의 상태가 새 시도에 새지 않는다.
// 0.9.4 막혀 있는 동안(그 1.5초)만 단추에 title 과 aria-describedby 로 「번호가 막 바뀌어 잠시 뒤 누를 수 있습니다」를 단다 — 화면에는 안 보이는(sr-only) 글 하나가 그 설명이다.
// 보내는 중·저장 성공 뒤 잠김은 이 이유가 아니므로 붙이지 않는다. 통화 칸·1차 DB 화면의 통화 창·상태 띠 모두 이 부품을 쓰므로 한 곳에서 같다.
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../ui/Button";
import { pillClass } from "./autocall-view";
import { DEAD_NUMBER_ARM_MS, DEAD_NUMBER_LABEL, DEAD_NUMBER_MARKED_LABEL, DEAD_NUMBER_WAIT_REASON, type DeadNumberView } from "./dead-number";

interface DeadNumberActionProps {
  view: DeadNumberView;
  /** 결번 저장을 요청한다. 저장됐으면 true, 막혔거나 실패했으면 false — 안내는 이 함수 안에서 보인다 */
  onMark: (attemptId: string) => Promise<boolean>;
  /** 단추 자리·크기를 부른 쪽이 정한다(예: 칸 폭 가득) */
  className?: string;
}

export function DeadNumberAction({ view, onMark, className }: DeadNumberActionProps) {
  const attemptId = view.attemptId;
  // 눌러도 되는 시도 / 보내는 중인 시도 — 시도 번호로 적어 두므로 시도가 바뀌면 그린 그 순간부터 새 시도 기준으로 다시 읽힌다
  const [armedId, setArmedId] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  // 같은 틱에 두 번 눌러도 한 번만 — 상태는 다시 그린 뒤에야 바뀌므로 ref 로도 막는다(저장에 성공한 시도 번호도 여기 남는다)
  const lockedIdRef = useRef<string | null>(null);
  const aliveRef = useRef(true);
  // 이유 글 자리 이름 — 한 화면에 이 단추가 둘(통화 창·상태 띠 등) 있어도 겹치지 않게 부품마다 따로 받는다
  const reasonId = useId();
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // 시도가 처음 그려지거나 바뀌면 시간을 다시 센다 — 정리 함수가 앞 시도의 타이머를 지우고 풀림 표시도 거둔다(앞 시도로 되돌아와도 다시 막힌다)
  useEffect(() => {
    const timer = window.setTimeout(() => setArmedId(attemptId), DEAD_NUMBER_ARM_MS);
    return () => {
      window.clearTimeout(timer);
      setArmedId(null);
    };
  }, [attemptId]);

  if (view.marked) {
    return (
      <span role="status" className={pillClass("ok")}>
        {DEAD_NUMBER_MARKED_LABEL}
      </span>
    );
  }

  const armed = armedId === attemptId;
  const sending = sendingId === attemptId;

  const press = async () => {
    if (!armed || lockedIdRef.current === attemptId) return;
    lockedIdRef.current = attemptId;
    setSendingId(attemptId);
    let saved = false;
    try {
      saved = await onMark(attemptId);
    } finally {
      // 저장됐으면 잠금을 풀지 않는다 — 폰이 끊을 때까지 같은 시도에 다시 보내지 않게. 그 사이 시도가 바뀌어 새 시도가 잡은 잠금은 건드리지 않는다
      if (!saved && lockedIdRef.current === attemptId) lockedIdRef.current = null;
      if (aliveRef.current && !saved) setSendingId((now) => (now === attemptId ? null : now));
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className={className}
        disabled={!armed}
        loading={sending}
        title={armed ? undefined : DEAD_NUMBER_WAIT_REASON}
        aria-describedby={armed ? undefined : reasonId}
        onClick={() => void press()}
      >
        {DEAD_NUMBER_LABEL}
      </Button>
      {!armed && (
        <span id={reasonId} className="sr-only">
          {DEAD_NUMBER_WAIT_REASON}
        </span>
      )}
    </>
  );
}
