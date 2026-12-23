"use client";

// 차단형 알림 창 공용 동작 — ERP 「섭외 날짜·시간 안내」·「조건 이탈 재안내」 창과 같다.
// 열려 있는 동안 ESC 가 뒤쪽 창에 닿지 않게 막고, Tab 초점을 창 안에 가두고, 배경 스크롤을 잠그며, 처음 초점을 정해 준 단추로 보낸다.
// ESC 는 onEscape 를 준 창에서만 그 동작을 한다. 주지 않은 창에서는 아무 일도 하지 않는다.
import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 누르고 있는 ESC 가 되풀이돼, 이 창이 닫힌 뒤 뒤쪽 통화 창까지 닫는 것을 막는다. 손을 떼거나 새로 누르면 스스로 멈춘다. */
function swallowHeldEscape(): void {
  const stop = () => {
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("keyup", onKeyUp, true);
  };
  // 함께 누르고 있던 다른 키(엔터 등)를 떼는 것으로는 풀지 않는다 — ESC 는 아직 눌린 채다.
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === "Escape") stop();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    stop();
  };
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);
}

export function useBlockingDialog(
  open: boolean,
  dialogRef: RefObject<HTMLElement | null>,
  initialFocusRef: RefObject<HTMLElement | null>,
  onEscape?: () => void,
): void {
  // ref 로 넘긴다 — 다시 그릴 때마다 아래 효과가 새로 돌면 초점이 처음 단추로 되돌아간다.
  const onEscapeRef = useRef(onEscape);
  useEffect(() => {
    onEscapeRef.current = onEscape;
  });
  useEffect(() => {
    if (!open) return;
    initialFocusRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat && onEscapeRef.current) {
          swallowHeldEscape();
          onEscapeRef.current();
        }
        return;
      }
      const dialog = dialogRef.current;
      if (e.key === "Tab" && dialog) {
        const focusables = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (!active || !dialog.contains(active)) {
          e.preventDefault();
          first.focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, dialogRef, initialFocusRef]);
}
