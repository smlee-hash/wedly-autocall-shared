"use client";

// NO.775 왼쪽 아래 작은 통화 칸 — 거는 중·통화 중·결과 입력·방금 저장함을 한 칸으로 보인다. 옛 닫히지 않는 결과 창을 대신한다.
// 상세창(z-50)보다 위에 떠서 직원이 업체 상세창을 보면서 결과를 저장한다. 새 버전 안내(z-60)·저장 실패 막대(z-70)·토스트(z-[90])보다는
// 아래다 — 그 셋은 잠깐 뜨고 닫을 수 있어서, 겹칠 때는 그쪽을 먼저 읽게 한다.
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { AUTOCALL_STAFF_RESULTS, MEMO_MAX_LENGTH } from "../rules";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { MODAL_FREE_FOCUS_ATTR } from "../ui/Modal";
import { LIVE_PILL_LABEL, callPanel, pillClass, type AutocallScreenState, type CallPanelView } from "./autocall-view";
import { DEAD_NUMBER_ERROR_MS, DEAD_NUMBER_NOTICE_MS, DEAD_NUMBER_RESULT, deadNumberErrorText, deadNumberSavedText } from "./dead-number";
import { DeadNumberAction } from "./DeadNumberAction";
import type { Reply } from "./use-autocall";

/** NO.799 통화 칸이 떠 있는 동안 <html> 에 붙는 표시와, 상세창이 아래를 비울 높이(autocall-detail-space.module.css 가 읽는다) */
export const PANEL_OPEN_ATTR = "data-autocall-panel";
export const PANEL_SPACE_VAR = "--autocall-panel-space";
// 통화 칸 높이에 더하는 몫 — 화면 아래와 띄운 bottom-4(16px) + 맨 아래 칸이 통화 칸에 붙지 않게 16px
const PANEL_GAP_PX = 32;

// 방문접수를 저장할 때 서버가 통합협업 등록에 필요한 칸이 비었다고 돌려주면(code), 빠진 칸(missing)만 입력칸으로 보인다.
// 순서는 상호명·연락처·주소지·사업자유형이고, 서버가 모르는 이름을 주면 그 이름은 그리지 않는다.
const VISIT_RESULT = "방문접수";
const VISIT_REQUIRED_CODE = "VISIT_REQUIRED_FIELDS";
const VISIT_FIELD_ORDER = ["상호명", "연락처", "주소지", "사업자유형"] as const;
type VisitFieldName = (typeof VISIT_FIELD_ORDER)[number];
const BUSINESS_TYPES = ["개인", "법인"] as const;
const TEXT_FIELDS = {
  상호명: { placeholder: "상호명", maxLength: 100 },
  연락처: { placeholder: "010-0000-0000", maxLength: 30 },
  주소지: { placeholder: "사업장 주소", maxLength: 200 },
} as const;

const knownVisitFields = (names: readonly string[]): VisitFieldName[] => VISIT_FIELD_ORDER.filter((name) => names.includes(name));

// 메모 칸과 입력칸이 같은 모양이 되도록 한 곳에 둔다
const FIELD_CLASS =
  "w-full rounded-xl border border-wedly-bd px-3 py-2 text-wedly-sub text-wedly-t1 placeholder:text-wedly-muted focus:border-wedly-accent focus:outline-none focus:ring-2 focus:ring-wedly-accent/30";

// 결과 단추와 사업자유형 단추가 같은 모양이 되도록 한 곳에 둔다
const choiceClass = (on: boolean) =>
  cn(
    "h-9 rounded-xl border text-wedly-sub transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent disabled:opacity-50",
    on
      ? "border-wedly-accent bg-wedly-bg-blue font-bold text-wedly-accent-ink"
      : "border-wedly-bd bg-white font-medium text-wedly-t1 hover:bg-wedly-bg-gray",
  );

interface ResultFormProps {
  attemptId: string;
  saving: boolean;
  /** visitFields — 서버가 비었다고 한 칸을 채운 값(칸 이름 → 값). 입력칸이 보일 때만 넘긴다 */
  onSave: (attemptId: string, result: string, memo: string, visitFields?: Record<string, string>) => Promise<Reply<unknown>>;
  /** 저장이 성공했을 때 한 번 — 1차 DB 줄을 다시 읽게 알린다 */
  onSaved: () => void;
}

function ResultForm({ attemptId, saving, onSave, onSaved }: ResultFormProps) {
  const [pick, setPick] = useState<string | null>(null);
  const [memo, setMemo] = useState("");
  const [error, setError] = useState("");
  // 서버가 빠졌다고 한 칸과 직원이 쳐 둔 값 — 다른 결과로 바꿨다가 돌아와도, 같은 칸이 또 비었다고 와도 값은 남는다
  const [missing, setMissing] = useState<VisitFieldName[]>([]);
  const [fields, setFields] = useState<Record<string, string>>({});

  const showFields = pick === VISIT_RESULT && missing.length > 0;
  const valueOf = (name: VisitFieldName) => (fields[name] ?? "").trim();
  const setField = (name: VisitFieldName, value: string) => setFields((prev) => ({ ...prev, [name]: value }));

  // 입력칸이 비어 있어도 저장은 막지 않는다 — 상세창에서 먼저 채웠을 수 있어 서버가 줄을 다시 보고 판단한다(아직 비었으면 같은 안내가 다시 온다).
  // 쳐 둔 칸은 지금 빠졌다고 온 칸이 아니어도 다 싣는다 — 서버는 400 때 아무것도 쓰지 않으므로, 앞서 친 칸을 빼면
  // 「주소지만 쳐 저장 → 사업자유형이 비었다 → 사업자유형만 실어 저장 → 주소지가 비었다」가 끝없이 돈다(0.8.4 리뷰).
  // 서버는 비어 있는 칸만 채우므로 상세창 값을 덮지 않는다.
  const save = async () => {
    if (pick === null) return;
    setError("");
    const typed = showFields ? Object.fromEntries(VISIT_FIELD_ORDER.filter((name) => valueOf(name) !== "").map((name) => [name, valueOf(name)])) : {};
    const reply = Object.keys(typed).length > 0 ? await onSave(attemptId, pick, memo, typed) : await onSave(attemptId, pick, memo);
    if (reply.ok) {
      onSaved();
      return;
    }
    if (reply.code === VISIT_REQUIRED_CODE && reply.missing !== undefined) {
      const known = knownVisitFields(reply.missing);
      if (known.length > 0) setMissing(known);
    }
    if (reply.message !== "") setError(reply.message);
  };

  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="통화 결과" className="grid grid-cols-4 gap-1.5">
        {AUTOCALL_STAFF_RESULTS.map((result) => {
          const on = pick === result;
          return (
            <button
              key={result}
              type="button"
              aria-pressed={on}
              disabled={saving}
              onClick={() => setPick(result)}
              className={choiceClass(on)}
            >
              {result}
            </button>
          );
        })}
      </div>
      <textarea
        aria-label="메모"
        value={memo}
        onChange={(e) => setMemo(e.target.value)}
        placeholder="통화 내용을 적어 주세요"
        maxLength={MEMO_MAX_LENGTH}
        className={cn("min-h-[72px] resize-y", FIELD_CLASS)}
      />
      {showFields && (
        <div className="flex flex-col gap-2 rounded-xl bg-wedly-bg-gray p-2.5">
          <div>
            <p className="text-wedly-sub font-bold text-wedly-t1">통합협업 등록에 필요한 칸</p>
            <p className="text-wedly-hint text-wedly-muted">채운 값은 1차 DB에도 저장됩니다. 상세창에서 이미 채웠다면 그대로 저장하세요.</p>
          </div>
          {missing.map((name) =>
            name === "사업자유형" ? (
              <div key={name} className="flex flex-col gap-1">
                <span aria-hidden="true" className="text-wedly-hint text-wedly-t2">{name}</span>
                <div role="group" aria-label={name} className="grid grid-cols-2 gap-1.5">
                  {BUSINESS_TYPES.map((type) => {
                    const on = fields[name] === type;
                    return (
                      <button key={type} type="button" aria-pressed={on} disabled={saving} onClick={() => setField(name, type)} className={choiceClass(on)}>
                        {type}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <label key={name} className="flex flex-col gap-1">
                <span className="text-wedly-hint text-wedly-t2">{name}</span>
                <input
                  type={name === "연락처" ? "tel" : "text"}
                  inputMode={name === "연락처" ? "tel" : undefined}
                  value={fields[name] ?? ""}
                  onChange={(e) => setField(name, e.target.value)}
                  placeholder={TEXT_FIELDS[name].placeholder}
                  maxLength={TEXT_FIELDS[name].maxLength}
                  className={cn("h-9", FIELD_CLASS)}
                />
              </label>
            ),
          )}
        </div>
      )}
      <p className="text-wedly-hint text-wedly-muted">저장하면 업체 히스토리에 남습니다.</p>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {error !== "" && <p role="alert" className="text-wedly-sub text-wedly-red-ink">{error}</p>}
        <Button type="button" variant="primary" size="sm" disabled={pick === null} loading={saving} onClick={() => void save()}>저장</Button>
      </div>
    </div>
  );
}

/**
 * 0.7.0 — 결과 칸을 앱이 그릴 때(renderResult) 받는 것. 결과 칸이 보이는 동안 시도(attemptId)가 바뀌면 새 슬롯으로 다시 그려진다.
 * save 는 기본 결과 칸과 같은 길(같은 주소·같은 오류 처리)로 본문 `{ result, memo, ...extra }` 를 저장하고 서버 답을 돌려준다.
 * done 은 기본 결과 칸이 저장에 성공한 뒤 하는 일을 한다 — 앱이 저장 뒤 후속(예: 등록 안내)을 끝낸 다음 부른다.
 */
export interface AutocallResultSlot {
  attemptId: string;
  entryId: string | null;
  company: string;
  phone: string;
  /** 저장 요청이 가는 중 */
  saving: boolean;
  save: (result: string, memo: string, extra?: Record<string, unknown>) => Promise<Reply<unknown>>;
  done: () => void;
}

interface ResultSlotViewProps {
  view: CallPanelView;
  attemptId: string;
  saving: boolean;
  onSave: PanelBodyProps["onSaveResult"];
  onSaved: () => void;
  renderResult: (slot: AutocallResultSlot) => ReactNode;
}

/** 앱이 그린 결과 칸 — 슬롯을 만들어 건네기만 한다 */
function ResultSlotView({ view, attemptId, saving, onSave, onSaved, renderResult }: ResultSlotViewProps) {
  const slot: AutocallResultSlot = {
    attemptId,
    entryId: view.entryId,
    company: view.company,
    phone: view.phone,
    saving,
    save: (result, memo, extra) => onSave(attemptId, result, memo, undefined, extra),
    done: onSaved,
  };
  return <Fragment>{renderResult(slot)}</Fragment>;
}

interface PanelBodyProps {
  view: CallPanelView;
  /** 「이어서 걸기」를 막을지 — 막대의 시작 단추와 같은 까닭 */
  startDisabled: boolean;
  busy: { start: boolean; stop: boolean; result: boolean };
  onStop: () => Promise<Reply<unknown>>;
  onStart: () => Promise<Reply<unknown>>;
  onSaveResult: (attemptId: string, result: string, memo: string, visitFields?: Record<string, string>, extra?: Record<string, unknown>) => Promise<Reply<unknown>>;
  onResultSaved: () => void;
  /** 0.7.0 — 주면 기본 결과 칸 대신 앱이 그린 것을 결과 자리에 둔다 */
  renderResult?: (slot: AutocallResultSlot) => ReactNode;
  /** 0.9.48 — 지금 업체의 이름·번호 아래에 앱이 더 그릴 것(온라인 DB 표시 등). 업체 id 가 없는 상태에서는 부르지 않는다 */
  renderEntryNote?: (entryId: string) => ReactNode;
  onDismissSaved: () => void;
  onOpenEntry: (entryId: string) => void;
  /** 넓은 화면에서 옆 메뉴를 덮지 않게 비켜 앉는 클래스(lg:left-… lg:max-w-…) — 앱마다 옆 메뉴 폭이 달라 앱이 글자 그대로 넘긴다 */
  offsetClassName: string;
}

function PanelBody({ view, startDisabled, busy, onStop, onStart, onSaveResult, onResultSaved, renderResult, renderEntryNote, onDismissSaved, onOpenEntry, offsetClassName }: PanelBodyProps) {
  const [actionError, setActionError] = useState("");
  // 0.9.2 울리는 중 결번으로 저장했다는 안내 — 잠깐만 보인다(다음 번호가 울리기 시작하면 낡은 안내가 된다)
  const [deadNotice, setDeadNotice] = useState("");
  // 0.9.3 결번 저장 실패 — 다른 행동의 오류 줄(actionError)과 따로 둔다. 「업체 이름」을 앞에 붙여 보이고 DEAD_NUMBER_ERROR_MS 뒤 저절로 지운다
  // (actionError 는 다음 행동까지 남아, 다음 업체 밑에 앞 업체의 실패가 계속 보였다)
  const [deadError, setDeadError] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  // 받은 통화가 이어지는 동안은 결과를 고르는 칸에서도 통화를 끊을 수 있어야 한다
  const showStop = view.kind === "dialing" || view.kind === "connected" || (view.kind === "result" && view.pill.label === LIVE_PILL_LABEL);

  // NO.799 통화 칸이 상세창 맨 아래 칸을 가리지 않게 — 떠 있는 동안 높이를 재서 상세창이 그만큼 아래를 비우게 한다.
  // 결과 입력·메모 칸 늘이기로 높이가 바뀌면 다시 잰다. 통화 칸이 사라지면 표시와 높이를 지운다.
  useEffect(() => {
    const box = boxRef.current;
    if (box === null) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty(PANEL_SPACE_VAR, `${Math.ceil(box.getBoundingClientRect().height) + PANEL_GAP_PX}px`);
    measure();
    root.setAttribute(PANEL_OPEN_ATTR, "");
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(box);
    return () => {
      observer?.disconnect();
      root.removeAttribute(PANEL_OPEN_ATTR);
      root.style.removeProperty(PANEL_SPACE_VAR);
    };
  }, []);

  useEffect(() => {
    if (deadNotice === "") return;
    const timer = window.setTimeout(() => setDeadNotice(""), DEAD_NUMBER_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [deadNotice]);

  useEffect(() => {
    if (deadError === "") return;
    const timer = window.setTimeout(() => setDeadError(""), DEAD_NUMBER_ERROR_MS);
    return () => window.clearTimeout(timer);
  }, [deadError]);

  const act = async (job: () => Promise<Reply<unknown>>) => {
    setActionError("");
    const reply = await job();
    if (!reply.ok && reply.message !== "") setActionError(reply.message);
  };

  // 0.9.2 울리는 중 「결번 — 저장하고 다음 번호」 — 연결된 통화의 결과 저장과 같은 함수(onSaveResult)·같은 주소로 그 시도(current.id)에 「결번」을 보낸다.
  // 통화가 먼저 끝났다는 409(CALL_ENDED_FIRST)도 서버 메시지를 그대로 보인다 — 다만 0.9.3 부터 따로 둔 실패 줄(deadError)에 「업체 이름」을 붙여 보이고 몇 초 뒤 지운다.
  // 업체 이름은 눌린 그 시도의 것이다(이 함수가 만들어진 그림의 단추 자리) — 번호가 이미 다음 업체로 넘어갔어도 안내가 앞 업체를 가리킨다.
  const markDeadNumber = async (attemptId: string): Promise<boolean> => {
    const companyName = view.deadNumber?.attemptId === attemptId ? view.deadNumber.companyName : undefined;
    setActionError("");
    setDeadNotice("");
    setDeadError("");
    const reply = await onSaveResult(attemptId, DEAD_NUMBER_RESULT, "");
    if (!reply.ok) {
      setDeadError(deadNumberErrorText(reply.message, companyName));
      return false;
    }
    setDeadNotice(deadNumberSavedText(companyName));
    onResultSaved();
    return true;
  };

  return (
    // 왼쪽 아래 — 오른쪽 아래에는 저장 실패 막대(z-70)·새 버전 안내·화면 권한 단추가 뜬다.
    // 넓은 화면에서는 왼쪽 옆 메뉴 아래쪽의 「내 프로필」·「로그아웃」을 덮지 않게 그 폭만큼 비켜 앉는다 — 비켜 앉는 클래스는 앱이 offsetClassName 으로 넘긴다.
    // 설정·기록 창(Modal)이 열린 채 이 칸에서 Tab 을 쳐도 창이 초점을 끌어가지 않게 표시한다(Modal 의 Tab 가둠이 비켜 감).
    <div
      ref={boxRef}
      {...{ [MODAL_FREE_FOCUS_ATTR]: "" }}
      className={cn(
        "fixed bottom-4 left-4 z-[58] w-[340px] max-w-[calc(100vw-2rem)]",
        offsetClassName,
      )}
    >
      <section aria-label="오토콜 통화" className="flex max-h-[calc(100vh-2rem)] flex-col gap-2.5 rounded-wedly-card border border-wedly-bd bg-white p-3.5">
        {/* NO.799 멈춤은 통화 칸 맨 위에 칸 폭 그대로 크게 — 거는 중에 바로 눌러 끊을 수 있게 */}
        {showStop && (
          <Button type="button" variant="danger" size="lg" className="h-[46px] w-full" loading={busy.stop} onClick={() => void act(onStop)}>
            <span aria-hidden="true">■</span> 오토콜 멈춤
          </Button>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span aria-live="polite" className={pillClass(view.pill.tone)}>{view.pill.label}</span>
          {view.entryId !== null && (
            <Button type="button" variant="secondary" size="xs" onClick={() => { if (view.entryId !== null) onOpenEntry(view.entryId); }}>상세 열기</Button>
          )}
        </div>

        <div>
          <div className="text-wedly-section font-bold text-wedly-t1">{view.company}</div>
          <div className="text-wedly-sub text-wedly-t2 tabular-nums">{view.phone}</div>
          {view.text !== "" && <div className="text-wedly-sub text-wedly-t2 tabular-nums">{view.text}</div>}
        </div>

        {view.entryId !== null && renderEntryNote?.(view.entryId)}

        {view.kind === "result" && view.attemptId !== null && (
          // 시도가 바뀌면 고른 결과·메모·실패 글을 비운다(같은 시도면 다시 읽어도 그대로) — 앱이 그리는 칸도 같은 열쇠로 새로 만든다.
          // 입력칸이 늘어 창이 화면보다 커지면 이 자리만 스크롤한다 — 위쪽(멈춤·상세 열기·업체 이름)은 화면 안에 남는다(px-1 은 초점 테두리가 잘리지 않게).
          <div className="-mx-1 min-h-0 overflow-y-auto px-1">
            {renderResult === undefined ? (
              <ResultForm key={view.attemptId} attemptId={view.attemptId} saving={busy.result} onSave={onSaveResult} onSaved={onResultSaved} />
            ) : (
              <ResultSlotView key={view.attemptId} view={view} attemptId={view.attemptId} saving={busy.result} onSave={onSaveResult} onSaved={onResultSaved} renderResult={renderResult} />
            )}
          </div>
        )}

        {view.kind === "dialing" && view.deadNumber !== undefined && (
          // 「오토콜 멈춤」은 칸 맨 위, 이 단추는 칸 맨 아래 — 멈추려다 결번을 누르지 않게 한 칸 이상 떨어뜨리고 윗선으로 가른다
          <div className="border-t border-wedly-bd pt-2.5">
            <DeadNumberAction key={view.deadNumber.attemptId} view={view.deadNumber} onMark={markDeadNumber} className="w-full" />
          </div>
        )}

        {view.kind === "saved" && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onDismissSaved}>닫기</Button>
            <Button type="button" variant="primary" size="sm" disabled={startDisabled} loading={busy.start} onClick={() => void act(onStart)}>이어서 걸기</Button>
          </div>
        )}

        {deadNotice !== "" && <p role="status" className="text-wedly-sub text-wedly-green-ink">{deadNotice}</p>}
        {deadError !== "" && <p role="alert" className="text-wedly-sub text-wedly-red-ink">{deadError}</p>}
        {actionError !== "" && <p role="alert" className="text-wedly-sub text-wedly-red-ink">{actionError}</p>}
      </section>
    </div>
  );
}

interface AutocallCallPanelProps extends Omit<PanelBodyProps, "view"> {
  state: AutocallScreenState;
  serverNowMs: number;
  justSaved: boolean;
}

/** 보일 것이 없으면(돌지 않고 방금 저장한 것도 없음) 아무것도 그리지 않는다. */
export function AutocallCallPanel({ state, serverNowMs, justSaved, ...rest }: AutocallCallPanelProps) {
  const view = callPanel(state, serverNowMs, justSaved);
  if (view === null) return null;
  return <PanelBody view={view} {...rest} />;
}
