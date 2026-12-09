"use client";

// 차단형 알림 창 공용 동작 — ERP 「섭외 날짜·시간 안내」·「조건 이탈 재안내」 창과 같다.
// 열려 있는 동안 ESC 를 막고, Tab 초점을 창 안에 가두고, 배경 스크롤을 잠그며, 처음 초점을 정해 준 단추로 보낸다.
import { useEffect, type RefObject } from "react";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useBlockingDialog(
  open: boolean,
  dialogRef: RefObject<HTMLElement | null>,
  initialFocusRef: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!open) return;
    initialFocusRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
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
