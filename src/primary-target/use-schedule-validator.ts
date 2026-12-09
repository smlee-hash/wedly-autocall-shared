"use client";

// 저장 전 날짜·시간 검사(validateSchedule)와 그 경고 창의 열림 상태를 한 곳에 묶는다 — 규칙은 schedule-validation.ts.
// 경고 창 상태는 틀 밖의 작은 저장소(createScheduleWarningGate)에 두고 여기서는 구독만 한다.
import { useState, useSyncExternalStore } from "react";
import {
  createScheduleValidator,
  createScheduleWarningGate,
  requestScheduleCheck,
  type PendingScheduleWarning,
} from "./schedule-validation";

export type { PendingScheduleWarning };

/** `scheduleCheckUrl` 은 앱이 넘긴 검사 주소(`endpoints.scheduleCheck`) — 첫 그리기 때 한 번 붙잡는다(모듈 상수로 넘길 것). */
export function useScheduleValidator(scheduleCheckUrl: string) {
  const [gate] = useState(createScheduleWarningGate);
  const warning = useSyncExternalStore(gate.subscribe, gate.getWarning, gate.getWarning);
  const [validateSchedule] = useState(() =>
    createScheduleValidator({
      check: (body) => requestScheduleCheck(body, { url: scheduleCheckUrl }),
      confirmMismatch: gate.confirmMismatch,
    }),
  );
  return { validateSchedule, warning, onEdit: gate.onEdit, onForceSave: gate.onForceSave };
}
