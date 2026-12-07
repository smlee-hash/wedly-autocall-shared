// 원본 위치: policy-match-ui(@wedly/policy-match-shared) Modal.tsx — 글자 그대로 복사(ERP 의 Modal 은 이 파일을 다시 내보내는 껍데기)
// 0.8.0 만 다르다: description 을 글자(string)뿐 아니라 ReactNode 로 넓혔다 — 한 바퀴 알림 창이 설명 속 개수를 굵게 보인다(받는 쪽이 넓어지는 변경이라 기존 호출은 그대로).
// 0.8.3 화면 폭 640px 이하에서 머리·바닥 좌우 여백을 본문과 같은 16px 로 줄인다(승인 시안).
// 0.8.4 Esc 는 안쪽이 이미 처리한 키(defaultPrevented)면 창을 닫지 않는다 — 설정 창 안 조건 고르는 창에서 Esc 를 눌렀다고 고치던 값째 창이 닫히지 않게.
//       Tab 은 창 밖(뒤쪽 화면의 「오토콜 시작」 등)으로 나가지 못한다 — 맨 끝에서 처음으로, 처음에서 Shift+Tab 으로 끝으로 돌고 밖에 있던 초점은 창 안으로 들어온다.
//       창 위에 창이 뜨면 맨 위 창만 Esc·Tab 을 받는다.
// 0.8.5 이 창보다 위에 뜬 앱의 창(상세창·확인 창 role="alertdialog"·서랍) 안의 초점은 Tab 으로 끌어오지 않는다(placement).
//       이 창 자체가 그런 창에 가려졌으면 Tab 이 이 창을 통째로 건너뛰게 한다(modalCovered·skipCoveredPanel) — 브라우저 기본 Tab 이 안 보이는 이 창 단추에 닿지 않게.
//       배경 막 아래로 확인된 초점은 다른 창 안이어도 끌어온다.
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
// 0.8.5 다른 창(role=dialog·alertdialog)은 화면 배치를 모를 때만 여기 든다 — 이 창 배경 막 아래로 확인되면 그 안의 초점도 끌어온다.
export const MODAL_FREE_FOCUS_ATTR = "data-modal-free-focus";
const OUTSIDE_POPUP = `[role="listbox"], [role="menu"], [role="dialog"], [role="alertdialog"], [${MODAL_FREE_FOCUS_ATTR}]`;
// 위 가운데 칸 끝에서 나가려는 Tab 을 이 창으로 돌려야 하는 곳 — 통화 칸·목록·메뉴. 이 밖에 이 창보다 위에 그려진 것은 아예 손대지 않는다.
const EDGE_RETURN = `[role="listbox"], [role="menu"], [${MODAL_FREE_FOCUS_ATTR}]`;
// 0.8.5 공용 창 패널 표시 — 가려진 창을 Tab 이 건너뛸 때 같이 가려진 다른 공용 창도 찾으려고 단다
const MODAL_PANEL_ATTR = "data-autocall-modal-panel";

// 0.8.5 화면에서 보이는 곳의 가운데 점. 요소가 화면 밖으로 밀렸으면 화면과 겹치는 가장 가까운 바깥 상자의 보이는 부분 가운데를 쓴다.
// 요소 자신의 크기가 0 이거나 화면과 겹치는 상자가 없으면 null — 배치를 모른다.
function visiblePoint(el: Element): { x: number; y: number } | null {
  const own = el.getBoundingClientRect();
  if (own.width <= 0 || own.height <= 0) return null;
  for (let box: Element | null = el; box !== null && box !== document.body && box !== document.documentElement; box = box.parentElement) {
    const r = box === el ? own : box.getBoundingClientRect();
    const left = Math.max(r.left, 0);
    const right = Math.min(r.right, window.innerWidth);
    const top = Math.max(r.top, 0);
    const bottom = Math.min(r.bottom, window.innerHeight);
    if (right > left && bottom > top) return { x: (left + right) / 2, y: (top + bottom) / 2 };
  }
  return null;
}

// 0.8.5 이 창 밖의 초점 요소가 이 창(배경 막 포함)보다 위(above)에 그려졌는지 아래(below)인지. 배치를 모르면 unknown — 0.8.4 그대로 다룬다.
// 그 점에 겹쳐 그려진 것을 위에서부터 보아 이 창 안의 것이 먼저면 아래, 초점 요소 자신(그 안·그것을 담은 상자)이 먼저면 위다.
// 초점과 상관없이 떠 있는 것(통화 칸·토스트·새 버전 안내·저장 실패 막대)은 건너뛴다. html·body 는 모두를 담으니 세지 않는다.
// 위에 뜬 앱의 창(상세창·확인 창·서랍) 안의 초점을 이 창이 끌어오면, 가려서 안 보이는 이 창의 단추(「처음부터 다시 걸기」·「연결 끊기」)에 초점이 가 Enter 한 번에 눌린다.
function placement(active: Element, layer: HTMLElement): "above" | "below" | "unknown" {
  if (typeof document.elementsFromPoint !== "function") return "unknown";
  const at = visiblePoint(active);
  if (at === null) return "unknown";
  for (const hit of document.elementsFromPoint(at.x, at.y)) {
    if (layer.contains(hit)) return "below";
    if (hit === document.body || hit === document.documentElement) continue;
    if (hit.contains(active) || active.contains(hit)) return "above";
  }
  return "unknown";
}

// 0.8.5 이 창 자체가 위에 뜬 앱의 창(상세창·확인 창)에 가려졌는지 — 패널 안 다섯 점이 모두 이 창 밖의 것(통화 칸·목록·메뉴는 건너뜀)에 먼저 덮였으면 가려진 것.
// 토스트·안내 막대처럼 작은 것이 한두 점을 덮어도 가려졌다고 하지 않는다. 배치를 모르면 false(0.8.4 그대로).
// 가려진 창은 Tab 이 통째로 건너뛴다(skipCoveredPanel) — 위 창의 칸·통화 칸 끝·빈 곳(body)에서 친 Tab 이 안 보이는 이 창 단추로 가거나 그 안에 갇히지 않게.
export function modalCovered(panel: HTMLElement): boolean {
  if (typeof document.elementsFromPoint !== "function") return false;
  const layer = panel.parentElement ?? panel;
  const r = panel.getBoundingClientRect();
  const left = Math.max(r.left, 0);
  const right = Math.min(r.right, window.innerWidth);
  const top = Math.max(r.top, 0);
  const bottom = Math.min(r.bottom, window.innerHeight);
  if (right <= left || bottom <= top) return false;
  return COVER_POINTS.every(([fx, fy]) => {
    for (const hit of document.elementsFromPoint(left + (right - left) * fx, top + (bottom - top) * fy)) {
      if (layer.contains(hit)) return false;
      if (hit.closest(EDGE_RETURN) === null) return true;
    }
    return false;
  });
}
// 가운데와 네 귀퉁이 쪽(패널 크기의 1/4·3/4) — 토스트 하나가 다 덮을 수 없는 간격
const COVER_POINTS: ReadonlyArray<readonly [number, number]> = [
  [0.5, 0.5],
  [0.25, 0.25],
  [0.75, 0.25],
  [0.25, 0.75],
  [0.75, 0.75],
];

// 초점이 따로 그려진 칸 안에 있고 이번 Tab 이 그 칸 안에서만 움직이면 true(이 창은 손대지 않음)
function movesInsideOwnBox(event: KeyboardEvent, active: Element): boolean {
  const box = active.closest(OUTSIDE_POPUP);
  if (!(box instanceof HTMLElement)) return false;
  const own = tabbables(box);
  // 목록·메뉴처럼 Tab 으로 닿는 칸이 없으면 그 팝업이 스스로 다룬다(예전 그대로)
  if (own.length === 0) return true;
  return active !== (event.shiftKey ? own[0] : own[own.length - 1]);
}

// 0.8.5 이 창이 위에 뜬 앱의 창에 가려졌을 때 Tab 이 이 창 안으로 들어가지 않게 건너뛴다.
// 왜: 브라우저 기본 Tab 은 z-index 와 상관없이 DOM 순서로 다음 칸을 고르므로, 가만히 두면 안 보이는 이 창의 「닫기」·「연결 끊기」·「처음부터 다시 걸기」에
//     초점이 들어가 Enter 한 번에 눌린다. 그래서 브라우저가 고를 다음 칸(문서 전체 Tab 대상의 DOM 순서, 초점이 목록에 없으면 DOM 위치 기준, 끝을 넘으면 돎)을 먼저 구해
//     - 그 칸이 이 창 밖이면 손대지 않는다(false — 브라우저·위 창 몫)
//     - 이 창 안이면 같은 방향으로 가며 이 창 밖 첫 칸에 초점을 옮긴다(true). 이 창 밖에 Tab 대상이 하나도 없으면 막기만 하고 초점은 그 자리에 둔다(true).
//     겹쳐 열린 다른 공용 창(설정 창 위에 뜬 업무폰 창의 아래 창 등)도 같이 가려졌으면 함께 건너뛴다 — 아래 창의 「연결 끊기」에 닿지 않게.
//     다른 공용 창이 위 창보다 위에 보이면(가려지지 않았으면) 그 안의 칸은 그대로 닿는다.
function skipCoveredPanel(event: KeyboardEvent, panel: HTMLElement): boolean {
  const coveredPanels = new Map<Element, boolean>([[panel, true]]);
  const hidden = (el: Element) => {
    if (panel.contains(el)) return true;
    const box = el.closest(`[${MODAL_PANEL_ATTR}]`);
    if (!(box instanceof HTMLElement)) return false;
    let covered = coveredPanels.get(box);
    if (covered === undefined) {
      covered = modalCovered(box);
      coveredPanels.set(box, covered);
    }
    return covered;
  };
  const all = tabbables(document.body);
  const count = all.length;
  if (count === 0) return false;
  const step = event.shiftKey ? -1 : 1;
  const active = document.activeElement;
  const from = active instanceof Element && active !== document.body && active !== document.documentElement ? active : null;
  // 브라우저가 고를 다음(Shift 면 앞) 칸의 자리. 범위를 벗어나면 아래 pick 이 돌려 준다
  let at: number;
  if (from === null) {
    at = step > 0 ? 0 : count - 1;
  } else {
    const index = all.findIndex((el) => el === from);
    if (index >= 0) {
      at = index + step;
    } else if (step > 0) {
      const next = all.findIndex((el) => (from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
      at = next >= 0 ? next : count;
    } else {
      at = -1;
      all.forEach((el, i) => {
        if ((from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING) !== 0) at = i;
      });
    }
  }
  const pick = (k: number) => all[((k % count) + count) % count];
  if (!hidden(pick(at))) return false;
  event.preventDefault();
  for (let i = 1; i < count; i += 1) {
    const el = pick(at + i * step);
    if (!hidden(el)) {
      el.focus();
      break;
    }
  }
  return true;
}

// Tab 이 창 밖으로 나가야 하면 막고 창 안으로 돌린다. 돌렸으면 true
function trapTab(event: KeyboardEvent, panel: HTMLElement): boolean {
  // 0.8.5 이 창이 위에 뜬 앱의 창에 가려졌으면 Tab 이 이 창을 건너뛰게 한다(그 밖의 Tab 은 브라우저·위 창 몫)
  if (modalCovered(panel)) return skipCoveredPanel(event, panel);
  const active = document.activeElement;
  const inside = active instanceof Node && panel.contains(active);
  const outsideAt = !inside && active instanceof Element && active !== document.body ? active : null;
  // 이 창보다 위에 뜬 다른 창 안의 초점은 그 창 몫이다(통화 칸·목록·메뉴는 아래에서 칸 끝만 돌린다).
  // 이 창 배경 막 아래(below)로 확인되면 그 초점이 다른 창(role=dialog·alertdialog — 겹친 아래 공용 창 포함) 안이어도 끌어온다
  const where = outsideAt !== null && outsideAt.closest(EDGE_RETURN) === null ? placement(outsideAt, panel.parentElement ?? panel) : "unknown";
  if (where === "above") return false;
  const items = tabbables(panel);
  const first = items[0];
  const last = items[items.length - 1];
  if (first === undefined || last === undefined) {
    event.preventDefault();
    panel.focus();
    return true;
  }
  if (!inside) {
    if (outsideAt !== null && where !== "below" && movesInsideOwnBox(event, outsideAt)) return false;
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
        {...{ [MODAL_PANEL_ATTR]: "" }}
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
