// 슬랙 섭외 요청의 날짜·시간 안내 — 「언제 안내 창을 띄우고 언제 미룰까」 규칙. ERP SlackScheduleContext 와 같은 규칙을
// 화면 틀(React)과 떼어 낸 순수 저장소로 옮겼다. 화면은 getView()/subscribe() 로 읽고, 통신·타이머는 밖에서 넣는다.
import type { SlackScheduleNotice, SlackScheduleNoticeItem } from "./types";

/** 시간 조건이 든 요청이 하나라도 있으면 안내할 것이 있다. */
export function hasTimeNotice(schedule: SlackScheduleNotice | null | undefined): boolean {
  return Boolean(schedule) && (schedule?.items ?? []).some((item) => item.constraint !== null);
}

/** 안내 창에 나올 요청 — 시간 조건이 든 것만. */
export function timeNoticeItems(schedule: SlackScheduleNotice | null | undefined): SlackScheduleNoticeItem[] {
  return (schedule?.items ?? []).filter((item) => item.constraint !== null);
}

/** 「시간 안내」 단추의 숫자 — 시간 조건이 든 요청 수. */
export function timeNoticeCount(schedule: SlackScheduleNotice | null | undefined): number {
  return timeNoticeItems(schedule).length;
}

/** 화면이 읽는 값 — 바뀔 때만 새 객체가 된다(useSyncExternalStore 가 같은 값을 다시 그리지 않게). */
export interface TimeNoticeView {
  schedule: SlackScheduleNotice | null;
  /** 안내 창이 열려 있다 */
  modalOpen: boolean;
  /** 통화 중에 새 요청이 와서 「통화 종료 후 안내」 표식이 켜져 있다 */
  deferred: boolean;
}

export interface TimeNoticeStore {
  /** 새 상태를 받는다 — 연동이 꺼졌거나 옛 ERP 면 null·undefined */
  receive(schedule: SlackScheduleNotice | null | undefined): void;
  /** 「확인」 — 이 버전을 확인한 것으로 기록하고 창을 닫은 뒤, 걸어 둔 할 일을 한 박자 뒤에 돌린다 */
  confirm(): void;
  /** 「시간 안내」 단추 — 안내가 있을 때만 창을 다시 연다 */
  reopen(): void;
  /** 시작 전 안내 — 안내가 있으면 창을 열고 true(확인 뒤 onConfirmed 를 돌린다), 없으면 false */
  promptIfNeeded(onConfirmed?: () => void): boolean;
  /** 지금 통화 중인지와 그 통화 식별자 — 미뤄 둔 안내를 통화가 끝나거나 다른 통화로 넘어갈 때 연다 */
  reportCallState(active: boolean, signature: string): void;
  getView(): TimeNoticeView;
  subscribe(listener: () => void): () => void;
}

export interface TimeNoticeStoreOptions {
  /** 확인 뒤 할 일을 돌리는 방법 — 기본은 setTimeout 0(시험은 직접 돌린다) */
  defer?: (fn: () => void) => void;
}

const sameSchedule = (a: SlackScheduleNotice | null, b: SlackScheduleNotice | null): boolean =>
  a === b || (a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b));

export function createTimeNoticeStore(options: TimeNoticeStoreOptions = {}): TimeNoticeStore {
  const defer = options.defer ?? ((fn: () => void) => void setTimeout(fn, 0));

  let schedule: SlackScheduleNotice | null = null;
  let modalOpen = false;
  let deferred = false;
  // 마지막으로 「확인」한 버전 — 새로 들어오거나 버전이 오르면 다시 창을 띄운다
  let ackedVersion: number | null = null;
  let afterConfirm: (() => void) | null = null;
  let callActive = false;
  let callSignature = "";
  // 통화 중에 도착한 안내를 통화가 끝날 때까지 미루는 중 + 그때 보고 있던 통화 식별자
  let pending = false;
  let deferredSig = "";

  let view: TimeNoticeView = { schedule, modalOpen, deferred };
  const listeners = new Set<() => void>();

  const publish = () => {
    if (view.schedule === schedule && view.modalOpen === modalOpen && view.deferred === deferred) return;
    view = { schedule, modalOpen, deferred };
    listeners.forEach((listener) => listener());
  };

  const clearPending = () => {
    pending = false;
    deferredSig = "";
    deferred = false;
  };

  return {
    receive(next) {
      const incoming = next ?? null;
      if (incoming === null) {
        // 연동이 꺼졌다 — 값·창·미룸을 모두 정리한다(확인한 버전은 기억한다).
        // 창이 저절로 닫히면 걸어 둔 「확인 뒤 할 일」(시작·다시 걸기)도 버린다 — 나중의 다른 안내 확인에서 저절로 걸리면 안 된다.
        schedule = null;
        clearPending();
        modalOpen = false;
        afterConfirm = null;
        publish();
        return;
      }
      // 이미 더 높은 버전을 들고 있으면 늦게 온 옛 응답은 버린다
      if (schedule !== null && incoming.version < schedule.version) return;
      if (!sameSchedule(schedule, incoming)) schedule = incoming;
      if (hasTimeNotice(incoming)) {
        if (ackedVersion !== incoming.version) {
          if (callActive) {
            // 통화·결과 입력을 끊지 않고 미뤘다가 통화가 끝나면 연다
            pending = true;
            if (deferredSig === "") deferredSig = callSignature;
            deferred = true;
          } else {
            clearPending();
            modalOpen = true;
          }
        }
      } else {
        // 시간 조건이 모두 사라졌다 — 열려 있던 창·미룸과 걸어 둔 할 일도 정리한다
        clearPending();
        modalOpen = false;
        afterConfirm = null;
      }
      publish();
    },

    confirm() {
      if (schedule !== null) ackedVersion = schedule.version;
      clearPending();
      modalOpen = false;
      const next = afterConfirm;
      afterConfirm = null;
      publish();
      if (next) defer(next);
    },

    reopen() {
      if (!hasTimeNotice(schedule)) return;
      afterConfirm = null;
      clearPending();
      modalOpen = true;
      publish();
    },

    promptIfNeeded(onConfirmed) {
      if (!hasTimeNotice(schedule)) return false;
      afterConfirm = onConfirmed ?? null;
      clearPending();
      modalOpen = true;
      publish();
      return true;
    },

    reportCallState(active, signature) {
      callActive = active;
      callSignature = signature;
      if (!pending) return;
      const switchedToNextCall = deferredSig !== "" && signature !== "" && signature !== deferredSig;
      if (!active || switchedToNextCall) {
        clearPending();
        if (hasTimeNotice(schedule) && schedule !== null && ackedVersion !== schedule.version) {
          modalOpen = true;
        }
        publish();
      }
    },

    getView() {
      return view;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
