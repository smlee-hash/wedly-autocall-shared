"use client";

// 창이 열리면 으뜸 단추로 초점을 옮기고, 닫히면 창을 열기 전에 있던 자리로 돌려준다(2026-12-03 승인 시안).
// - 글을 치는 칸(isTextEntry)에 초점이 있는 채 창이 열리면(저절로 열리는 알림 창 등) 치던 글을 끊지 않도록 아무것도 하지 않는다 — 닫을 때도 돌려주지 않는다.
// - 닫을 때는 초점이 없거나(body) 으뜸 단추에 그대로 있을 때만 돌려준다. 사용자가 다른 곳으로 옮겼으면 건드리지 않는다.
// - useEffect 라서 창 하나가 닫히며 다른 창이 열리는 같은 그리기 안에서는 앞 창이 먼저 돌려주고 뒤 창이 그 자리를 기억한다
//   (알림 창 → 설정 창 → 설정 창을 닫으면 처음의 「오토콜 시작」으로 돌아간다).
// - 초점을 받은 으뜸 단추는 누르고 있는 Enter·Space 와 초점을 받은 직후(SETTLE_MS)의 Enter·Space 를 듣지 않는다.
//   앞 단추를 누르던 손이 창 글을 읽기 전에 으뜸 단추(「처음부터 다시 걸기」= 고객에게 전화)까지 누르는 일을 막는다. 마우스 누름은 그대로 듣는다.
// - 0.9.10 창을 닫으며 초점을 돌려준 단추(예: 「내 필터 저장」에서 Enter 를 누른 채 창이 닫혀 초점이 돌아온 「오토콜 시작」)에도 같은 보호(되풀이·SETTLE_MS)를 붙이고,
//   초점이 다른 곳으로 옮겨 가면(blur) 보호를 스스로 뗀다.
// - 0.8.5 창이 위에 뜬 앱의 창(상세창·확인 창)에 가려진 채 열렸으면(저절로 열리는 한 바퀴 끝 알림 창 등) 초점을 옮기지 않는다 — 닫을 때도 돌려주지 않는다.
//   보이지 않는 으뜸 단추(「처음부터 다시 걸기」)에 초점이 가 앱 창 단추를 누르려던 Enter 에 눌리지 않게.
// - React 개발 모드(StrictMode)는 열기·닫기·열기를 한 번 더 돌린다. 닫기에서 열기 전 자리로 돌려주므로 다시 열 때 그 자리를 그대로 기억한다.
import { useEffect, type RefObject } from "react";
import { isTextEntry } from "./autocall-follow";
import { modalCovered } from "../ui/Modal";

/** 창이 열리거나 닫혀 초점이 옮겨 온 뒤 글쇠 누름을 듣지 않는 시간 — 앞 단추를 두 번 누르는 간격보다 길고, 화면을 읽고 누르는 시간보다 짧다 */
export const SETTLE_MS = 500;

// 초점을 옮긴 요소에 붙어 있는 보호 떼기 함수 — 같은 요소에 보호가 두 번 겹치지 않게 한다
const activeGuards = new WeakMap<HTMLElement, () => void>();

// 방금 초점을 받은 요소가 앞 단추를 누르던 Enter·Space(되풀이 또는 SETTLE_MS 안)를 받지 않게 막는다.
// 초점이 다른 곳으로 옮겨 가면(blur) 스스로 뗀다. 돌려주는 함수로 직접 뗄 수도 있다.
function guardCarriedPress(element: HTMLElement): () => void {
  activeGuards.get(element)?.();
  const focusedAt = performance.now();
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (event.repeat || performance.now() - focusedAt < SETTLE_MS) event.preventDefault();
  };
  const detach = () => {
    element.removeEventListener("keydown", onKeyDown);
    element.removeEventListener("blur", detach);
    if (activeGuards.get(element) === detach) activeGuards.delete(element);
  };
  activeGuards.set(element, detach);
  element.addEventListener("keydown", onKeyDown);
  element.addEventListener("blur", detach);
  return detach;
}

export function useDialogFocus(primary: RefObject<HTMLElement | null>, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    // 창을 열기 전에 초점이 있던 자리
    const before = document.activeElement;
    if (before !== null && isTextEntry(before)) return;
    const target = primary.current;
    const box = target?.closest<HTMLElement>('[role="dialog"]');
    if (box != null && modalCovered(box)) return;
    target?.focus({ preventScroll: true });
    const detachTarget = target !== null ? guardCarriedPress(target) : null;
    return () => {
      detachTarget?.();
      const now = document.activeElement;
      if (now !== null && now !== document.body && now !== target) return;
      if (before instanceof HTMLElement && before !== document.body && before.isConnected) {
        before.focus({ preventScroll: true });
        if (document.activeElement === before) guardCarriedPress(before);
      }
    };
  }, [primary, enabled]);
}
