// 원본 위치: policy-match-ui(@wedly/policy-match-shared) Modal.tsx — 글자 그대로 복사(ERP 의 Modal 은 이 파일을 다시 내보내는 껍데기)
// 0.8.0 만 다르다: description 을 글자(string)뿐 아니라 ReactNode 로 넓혔다 — 한 바퀴 알림 창이 설명 속 개수를 굵게 보인다(받는 쪽이 넓어지는 변경이라 기존 호출은 그대로).
// 0.8.3 화면 폭 640px 이하에서 머리·바닥 좌우 여백을 본문과 같은 16px 로 줄인다(승인 시안).
// 0.8.4 Esc 는 안쪽이 이미 처리한 키(defaultPrevented)면 창을 닫지 않는다 — 설정 창 안 조건 고르는 창에서 Esc 를 눌렀다고 고치던 값째 창이 닫히지 않게.
//       Tab 은 창 밖(뒤쪽 화면의 「오토콜 시작」 등)으로 나가지 못한다 — 맨 끝에서 처음으로, 처음에서 Shift+Tab 으로 끝으로 돌고 밖에 있던 초점은 창 안으로 들어온다.
//       창 위에 창이 뜨면 맨 위 창만 Esc·Tab 을 받는다.
// 0.8.5 이 창보다 위에 뜬 앱의 창(상세창·확인 창 role="alertdialog"·서랍) 안의 초점은 Tab 으로 끌어오지 않는다(drawnAbove).
"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@wedly/ui-shared/ui/cn";

// 열려 있는 창의 순서 — 맨 위(마지막) 창만 키를 받는다. 창 위에 창이 뜰 때 아래 창이 같이 닫히거나 초점을 도로 뺏지 않게.
const openModals: symbol[] = [];

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// 창 안에서 Tab 으로 닿는 보이는 요소들(화면에 자리가 없는 숨김 요소는 뺀다)
function tabbables(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.getClientRects().length > 0 && el.closest('[hidden], [aria-hidden="true"], [inert]') === null,
  );
}

// 창 밖에 따로 그려진 것 가운데 그 안에서 움직이는 초점은 건드리지 않는 곳 — 뒤쪽 화면에서 열린 목록·메뉴, 다른 창(상세창·확인 창 등),
// 창보다 위에 떠서 스스로 Tab 순서를 가진 칸(오토콜 통화 칸 — `data-modal-free-focus` 를 단다). 그 안에서 Tab 을 치면 이 창으로 끌려오지 않는다.
// 다만 그 칸의 맨 끝(Shift+Tab 이면 맨 처음)에서 칸 밖으로 나가려는 Tab 은 이 창 안으로 돌린다 — 뒤쪽 화면(「오토콜 시작」 등)에 닿지 않게.
export const MODAL_FREE_FOCUS_ATTR = "data-modal-free-focus";
const OUTSIDE_POPUP = `[role="listbox"], [role="menu"], [role="dialog"], [role="alertdialog"], [${MODAL_FREE_FOCUS_ATTR}]`;
// 위 가운데 칸 끝에서 나가려는 Tab 을 이 창으로 돌려야 하는 곳 — 통화 칸·목록·메뉴. 이 밖에 이 창보다 위에 그려진 것은 아예 손대지 않는다.
const EDGE_RETURN = `[role="listbox"], [role="menu"], [${MODAL_FREE_FOCUS_ATTR}]`;

// 0.8.5 초점 요소의 가운데 점에 겹쳐 그려진 것을 위에서부터 보아, 이 창(배경 막 포함)보다 다른 것이 먼저 나오면 true — 이 창보다 위에 뜬 것(앱의 상세창·확인 창·서랍)이다.
// 그 창이 스스로 초점을 다루므로 이 창이 끌어오면, 가려서 안 보이는 이 창의 단추(「처음부터 다시 걸기」·「연결 끊기」)에 초점이 가 Enter 한 번에 눌린다.
// 통화 칸·목록·메뉴(EDGE_RETURN)는 어느 창보다도 위에 뜨므로 건너뛰고 그 아래를 본다 — 통화 칸이 뒤쪽 화면 단추를 덮어도 그 단추는 이 창 아래다.
// 화면 배치를 모르는 곳(elementsFromPoint 없음·크기 0)은 false — 0.8.4 그대로 다룬다.
function drawnAbove(active: Element, layer: HTMLElement): boolean {
  if (typeof document.elementsFromPoint !== "function") return false;
  const rect = active.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const x = Math.min(Math.max(rect.left + rect.width / 2, 0), window.innerWidth - 1);
  const y = Math.min(Math.max(rect.top + rect.height / 2, 0), window.innerHeight - 1);
  for (const hit of document.elementsFromPoint(x, y)) {
    if (layer.contains(hit)) return false;
    if (hit.closest(EDGE_RETURN) === null) return true;
  }
  return false;
}

// 초점이 따로 그려진 칸 안에 있고 이번 Tab 이 그 칸 안에서만 움직이면 true(이 창은 손대지 않음)
function movesInsideOwnBox(event: KeyboardEvent, active: Element): boolean {
  const box = active.closest(OUTSIDE_POPUP);
  if (!(box instanceof HTMLElement)) return false;
  const own = tabbables(box);
  // 목록·메뉴처럼 Tab 으로 닿는 칸이 없으면 그 팝업이 스스로 다룬다(예전 그대로)
  if (own.length === 0) return true;
  return active !== (event.shiftKey ? own[0] : own[own.length - 1]);
}

// Tab 이 창 밖으로 나가야 하면 막고 창 안으로 돌린다. 돌렸으면 true
function trapTab(event: KeyboardEvent, panel: HTMLElement): boolean {
  const active = document.activeElement;
  const inside = active instanceof Node && panel.contains(active);
  const outsideAt = !inside && active instanceof Element && active !== document.body ? active : null;
  // 이 창보다 위에 뜬 다른 창 안의 초점은 그 창 몫이다(통화 칸·목록·메뉴는 아래에서 칸 끝만 돌린다)
  if (outsideAt !== null && outsideAt.closest(EDGE_RETURN) === null && drawnAbove(outsideAt, panel.parentElement ?? panel)) return false;
  const items = tabbables(panel);
  const first = items[0];
  const last = items[items.length - 1];
  if (first === undefined || last === undefined) {
    event.preventDefault();
    panel.focus();
    return true;
  }
  if (!inside) {
    if (outsideAt !== null && movesInsideOwnBox(event, outsideAt)) return false;
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return true;
  }
  // 창의 글자·여백을 눌러 초점이 패널 자체에 있으면 Shift+Tab 도 창 밖(뒤쪽 화면)으로 나가지 않고 맨 끝으로 간다
  if (active === panel || (event.shiftKey ? active === first : active === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return true;
  }
  return false;
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  widthClass?: string;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  widthClass = "max-w-lg",
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [id] = useState(() => Symbol("modal"));

  // 열려 있는 동안만 창 순서에 든다 — 다시 그려질 때마다 맨 위로 올라오지 않게 onClose 와 따로 둔다
  useEffect(() => {
    if (!open) return;
    openModals.push(id);
    return () => {
      const at = openModals.indexOf(id);
      if (at >= 0) openModals.splice(at, 1);
    };
  }, [open, id]);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (openModals[openModals.length - 1] !== id || e.defaultPrevented) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "Tab" && panelRef.current !== null) trapTab(e, panelRef.current);
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose, id]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? "modal-title" : undefined}
        aria-describedby={description ? "modal-description" : undefined}
        className={cn(
          "relative z-10 w-full bg-white rounded-2xl shadow-2xl border border-wedly-bd outline-none",
          "max-h-[85vh] overflow-hidden flex flex-col",
          widthClass,
        )}
      >
        {/* Header */}
        {(title || description) && (
          <div className="flex items-start justify-between gap-4 px-6 max-[641px]:px-4 py-4 border-b border-wedly-bd shrink-0">
            <div className="flex flex-col gap-1 min-w-0">
              {title && (
                <h2 id="modal-title" className="text-wedly-section font-semibold text-wedly-t1 truncate">
                  {title}
                </h2>
              )}
              {description && (
                <p id="modal-description" className="text-wedly-sub text-wedly-t2">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className={cn(
                "shrink-0 inline-flex items-center justify-center h-8 w-8 rounded-lg",
                "text-wedly-muted hover:text-wedly-t1 hover:bg-wedly-bg-gray",
                "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
              )}
            >
              <X size={18} />
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="shrink-0 px-6 max-[641px]:px-4 py-4 border-t border-wedly-bd">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
