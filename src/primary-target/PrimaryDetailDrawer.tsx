"use client";

// 1차 DB 오토콜 우측 상세 패널 — 한 건 조회·필수 4칸 수정·진행상태 바꾸기·통합 DB 등록 확인·통화 히스토리 작성.
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useDialogFocus } from "../screen/use-dialog-focus";
import { cn } from "../ui/cn";
import { OnlineSourceBadge } from "./OnlineSource";
import {
  buildDetailInfoItems,
  formatHistoryAt,
  formatVisitDate,
  isProgressStatusLocked,
  pickChangedPrimaryFields,
  progressStatusChoices,
  shouldSubmitOnEnter,
} from "./primary-autocall-view";
import {
  SOURCE_LABEL_HISTORY,
  buildScheduleCheckBody,
  checkBeforeSave,
  type ScheduleValidator,
} from "./schedule-validation";
import type { ExternalPrimaryRow, ExternalPrimaryRowDetail } from "./types";

interface PrimaryDetailDrawerProps {
  entryId: string;
  initialRow: ExternalPrimaryRow | null;
  /** 최고 관리자에게만 채워 넘긴다(앱 껍데기) — 비었으면 「통합 DB 관리에서 보기」 단추가 없다. */
  erpBaseUrl: string;
  /** 한 건 상세 주소(`endpoints.row`) — id 인코딩은 이 함수가 한다 */
  rowUrl: (id: string) => string;
  reloadToken: number;
  onClose: () => void;
  /** 화면 아래 알림 — 「바뀐 내용이 없어 저장하지 않았습니다.」처럼 창 밖으로 알릴 글. */
  onNotify: (message: string) => void;
  onOpenDirectVisit: (row: ExternalPrimaryRow) => void;
  onAddComment: (entryId: string, text: string) => Promise<{ ok: boolean; message?: string }>;
  /**
   * NO.874 히스토리 메모를 남기기 전 날짜·시간 조건 검사 — 안 주면 검사 없이 저장한다.
   * "edit" 이면 저장하지 않고 메모 입력칸으로 돌아간다. 업체 이름은 부르는 쪽이 이미 묶어 두었다.
   */
  validateMemo?: ScheduleValidator;
  onPatchFields: (
    entryId: string,
    fields: Record<string, string>,
  ) => Promise<{ ok: boolean; message?: string }>;
}

const INPUT_CLASS =
  "h-9 w-full rounded-lg border border-wedly-bd bg-white px-3 text-wedly-sub text-wedly-t1 placeholder:text-wedly-muted focus:border-wedly-accent focus:outline-none focus:ring-2 focus:ring-wedly-accent";
// 진행상태 고르기 칸 — cn(twMerge)로 합치면 text-wedly-sub(글자 크기)가 지워지므로 따로 적는다.
const STATUS_SELECT_CLASS =
  "h-8 w-full max-w-[220px] rounded-lg border border-wedly-bd bg-white px-2.5 text-wedly-sub text-wedly-t1 focus:border-wedly-accent focus:outline-none focus:ring-2 focus:ring-wedly-accent disabled:opacity-50";

export default function PrimaryDetailDrawer({
  entryId,
  initialRow,
  erpBaseUrl,
  rowUrl,
  reloadToken,
  onClose,
  onNotify,
  onOpenDirectVisit,
  onAddComment,
  validateMemo,
  onPatchFields,
}: PrimaryDetailDrawerProps) {
  const [detail, setDetail] = useState<ExternalPrimaryRowDetail | null>(null);
  // 히스토리 「방금·오늘 HH:MM」 기준 시각 — 그리는 중 Date.now() 를 부르지 않도록 불러온 때 함께 담는다.
  const [loadedAtMs, setLoadedAtMs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [editing, setEditing] = useState(false);
  const [companyDraft, setCompanyDraft] = useState(initialRow?.companyName ?? "");
  const [phoneDraft, setPhoneDraft] = useState(initialRow?.phone ?? "");
  const [addressDraft, setAddressDraft] = useState(initialRow?.businessAddress ?? "");
  const [bizTypeDraft, setBizTypeDraft] = useState(initialRow?.businessType ?? "");
  const [savingFields, setSavingFields] = useState(false);
  const [fieldError, setFieldError] = useState("");

  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState("");

  const [memoDraft, setMemoDraft] = useState("");
  const [savingMemo, setSavingMemo] = useState(false);
  const [memoError, setMemoError] = useState("");

  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  // Enter 와 단추가 같은 틈에 두 번 눌려도 메모는 한 번만 저장한다(상태 값은 다음 그리기 전까지 옛 값이다).
  const savingMemoRef = useRef(false);
  const memoInputRef = useRef<HTMLInputElement>(null);
  // 열리면 초점이 상세창 안으로, 닫히면 누르던 자리로 돌아간다(NO.1062 승인 시안)
  const panelRef = useRef<HTMLElement>(null);
  useDialogFocus(panelRef);

  const loadDetail = useCallback(async () => {
    const seq = ++seqRef.current;
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(rowUrl(entryId), {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!mountedRef.current || seq !== seqRef.current) return;
      if (!res.ok || !json?.success || !json.data) {
        setLoadError(json?.error?.message || "업체 상세 정보를 불러오지 못했습니다.");
        return;
      }
      setDetail(json.data as ExternalPrimaryRowDetail);
      setLoadedAtMs(Date.now());
    } catch {
      if (mountedRef.current && seq === seqRef.current) {
        setLoadError("연결이 끊겨 업체 상세 정보를 불러오지 못했습니다. 다시 시도해 주세요.");
      }
    } finally {
      if (mountedRef.current && seq === seqRef.current) {
        setLoading(false);
      }
    }
  }, [entryId, rowUrl]);

  useEffect(() => {
    mountedRef.current = true;
    const timer = window.setTimeout(() => {
      void loadDetail();
    }, 0);
    return () => {
      mountedRef.current = false;
      window.clearTimeout(timer);
    };
  }, [loadDetail, reloadToken]);

  const row: ExternalPrimaryRow | null = detail ?? initialRow;
  const comments = detail?.comments ?? [];
  const visit = detail?.visit ?? null;
  // 진행상태 고르기 — 상세를 읽어 ERP 가 목록을 준 때만 고르기 칸, 아니면 글자로만 보인다.
  // 이미 방문접수로 통합 DB 에 넘어간 업체·수신거부·결번 번호는 앱에서 못 바꾼다(서버도 409 로 막는다) — 글자로만 보인다.
  const statusLocked = isProgressStatusLocked(detail);
  const statusChoices =
    detail && !statusLocked ? progressStatusChoices(detail.progressStatus, detail.progressStatusOptions) : null;

  const handleStatusChange = async (next: string) => {
    if (!row || savingStatus) return;
    const now = (row.progressStatus ?? "").trim();
    if (!next || next === now) return;
    setStatusError("");
    setSavingStatus(true);
    try {
      const res = await onPatchFields(row.id, { progressStatus: next });
      if (!res.ok) {
        setStatusError(res.message || "진행상태를 바꾸지 못했습니다.");
        return;
      }
      await loadDetail();
    } catch {
      setStatusError("연결이 끊겨 진행상태를 바꾸지 못했습니다. 인터넷을 확인한 뒤 다시 골라 주세요.");
    } finally {
      setSavingStatus(false);
    }
  };

  const handleSaveFields = async () => {
    if (!row || savingFields) return;
    setFieldError("");
    const changed = pickChangedPrimaryFields(row, {
      companyName: companyDraft,
      phone: phoneDraft,
      businessAddress: addressDraft,
      businessType: bizTypeDraft,
    });
    if (Object.keys(changed).length === 0) {
      // 시안: 바뀐 것이 없으면 수정 칸을 닫고 아래 알림으로만 알린다.
      setEditing(false);
      onNotify("바뀐 내용이 없어 저장하지 않았습니다.");
      return;
    }
    setSavingFields(true);
    try {
      const res = await onPatchFields(row.id, changed);
      if (!res.ok) {
        setFieldError(res.message || "수정에 실패했습니다.");
        return;
      }
      setEditing(false);
      await loadDetail();
    } catch {
      setFieldError("연결이 끊겨 저장하지 못했습니다. 인터넷을 확인한 뒤 다시 눌러 주세요.");
    } finally {
      setSavingFields(false);
    }
  };

  const handleAddMemo = async () => {
    const text = memoDraft.trim();
    if (!text || savingMemoRef.current) return;
    savingMemoRef.current = true;
    setSavingMemo(true);
    setMemoError("");
    try {
      // NO.874 저장 전 날짜·시간 조건 검사 — 어긋나면 경고 창이 뜨고, 「입력 수정하기」면 저장하지 않고 메모 칸으로 돌아간다.
      if (validateMemo) {
        const body = buildScheduleCheckBody({ memo: text, rowAddress: row?.businessAddress });
        const gate = await checkBeforeSave(validateMemo, body && { ...body, sourceLabel: SOURCE_LABEL_HISTORY });
        if (body && gate === "edit") {
          window.setTimeout(() => memoInputRef.current?.focus(), 0);
          return;
        }
      }
      const res = await onAddComment(entryId, text);
      if (!res.ok) {
        setMemoError(res.message || "메모 저장에 실패했습니다.");
        return;
      }
      setMemoDraft("");
      await loadDetail();
    } catch {
      setMemoError("연결이 끊겨 메모를 저장하지 못했습니다. 인터넷을 확인한 뒤 다시 눌러 주세요.");
    } finally {
      savingMemoRef.current = false;
      setSavingMemo(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-wedly-navy/30"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="primary-drawer-title"
        className="flex h-full w-full max-w-[520px] flex-col border-l border-wedly-bd bg-white shadow-xl outline-none"
      >
        <div className="flex items-center justify-between gap-3 border-b border-wedly-bd px-5 py-4">
          <div className="min-w-0">
            <h2 id="primary-drawer-title" className="truncate text-wedly-section font-semibold text-wedly-navy">
              {row?.companyName || (loading ? "불러오는 중…" : "(상호명 없음)")}
            </h2>
            {row?.online && (
              <div className="mt-1">
                <OnlineSourceBadge online={row.online} />
              </div>
            )}
            <p className="mt-0.5 text-wedly-hint text-wedly-muted">
              {row ? `${row.ceoName || "—"} · ${row.phone || "—"}` : "상세 정보 조회 중"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="상세 패널 닫기"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-wedly-muted transition-colors duration-150 hover:bg-wedly-bg-gray hover:text-wedly-navy"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          {loadError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-wedly-bd-red bg-white px-3.5 py-2.5"
            >
              <p className="text-wedly-hint font-semibold text-wedly-red-ink">{loadError}</p>
              <button
                type="button"
                onClick={() => void loadDetail()}
                className="h-8 rounded-lg border border-wedly-bd bg-white px-3 text-wedly-hint font-semibold text-wedly-navy hover:bg-wedly-bg-gray"
              >
                다시 읽기
              </button>
            </div>
          )}

          {!row && loading ? (
            <div className="rounded-xl border border-wedly-bd bg-wedly-bg-gray px-4 py-12 text-center text-wedly-sub text-wedly-t2">
              업체 정보를 불러오는 중입니다…
            </div>
          ) : row ? (
            <>
              {/* 방문접수 행동 / 통합 DB 등록 현황 상자 */}
              <div className="flex flex-col gap-2.5 rounded-xl border border-wedly-bd-blue bg-wedly-bg-blue px-4 py-3">
                {!row.visited ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-wedly-sub font-semibold text-wedly-navy">방문접수</p>
                      <p className="mt-0.5 break-keep text-wedly-hint text-wedly-t2">
                        클릭하면 ERP 1차 DB와 동일하게 통합 DB 관리로 바로 넘어갑니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenDirectVisit(row)}
                      className="h-9 shrink-0 rounded-xl bg-wedly-accent px-4 text-wedly-sub font-semibold text-white transition-colors duration-150 hover:bg-wedly-navy"
                    >
                      방문접수
                    </button>
                  </div>
                ) : visit ? (
                  <>
                    <p className="text-wedly-sub font-semibold text-wedly-navy">이미 통합 DB 관리에 등록된 업체입니다.</p>
                    <dl className="grid grid-cols-[108px_1fr] gap-x-2 gap-y-1.5 rounded-lg max-[560px]:grid-cols-[92px_1fr] border border-wedly-bd-blue bg-white p-3 text-wedly-hint">
                      <dt className="font-semibold text-wedly-t2">진행상태</dt>
                      <dd className="font-semibold text-wedly-navy">{visit.progressStatus || "—"}</dd>
                      <dt className="font-semibold text-wedly-t2">영업담당</dt>
                      <dd className="text-wedly-t1">{visit.salesRep || "—"}</dd>
                      <dt className="font-semibold text-wedly-t2">방문접수자</dt>
                      <dd className="text-wedly-t1">{visit.visitBy || "—"}</dd>
                      <dt className="font-semibold text-wedly-t2">등록일</dt>
                      <dd className="tabular-nums text-wedly-t1">
                        {formatVisitDate(visit.visitedAt)}
                      </dd>
                    </dl>
                    {erpBaseUrl && visit.taxEntryId && (
                      <div>
                        <a
                          href={`${erpBaseUrl}/unified-collab?openDetail=${encodeURIComponent(visit.taxEntryId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={onClose}
                          className="inline-flex h-8 items-center rounded-lg border border-wedly-bd bg-white px-3 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray"
                        >
                          통합 DB 관리에서 보기
                        </a>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="break-keep text-wedly-sub font-semibold text-wedly-navy">
                    {loading && !detail
                      ? "통합 DB 관리 등록 내역을 불러오는 중입니다…"
                      : "통합 DB 관리 등록을 이어서 처리하고 있습니다."}
                  </p>
                )}
              </div>

              {/* 기본 정보 라벨-값 그리드 */}
              <section className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-wedly-sub font-semibold text-wedly-navy">업체 기본 정보</h3>
                  {!editing ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCompanyDraft(row.companyName);
                        setPhoneDraft(row.phone);
                        setAddressDraft(row.businessAddress);
                        setBizTypeDraft(row.businessType);
                        setFieldError("");
                        setEditing(true);
                      }}
                      className="h-8 rounded-lg border border-wedly-bd bg-white px-3 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray disabled:opacity-50"
                    >
                      필수 정보 수정
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={savingFields}
                        onClick={() => {
                          setEditing(false);
                          setFieldError("");
                        }}
                        className="h-8 rounded-lg border border-wedly-bd bg-white px-3 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray disabled:opacity-50"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        disabled={savingFields}
                        onClick={() => void handleSaveFields()}
                        className="h-8 rounded-lg bg-wedly-accent px-3 text-wedly-hint font-semibold text-white transition-colors duration-150 hover:bg-wedly-navy disabled:opacity-50"
                      >
                        {savingFields ? "저장 중…" : "저장"}
                      </button>
                    </div>
                  )}
                </div>

                {editing ? (
                  <div className="flex flex-col gap-2.5 rounded-xl border border-wedly-bd bg-wedly-bg-gray p-3.5">
                    <label className="flex flex-col gap-1">
                      <span className="text-wedly-hint font-semibold text-wedly-t2">상호명</span>
                      <input value={companyDraft} onChange={(e) => setCompanyDraft(e.target.value)} className={INPUT_CLASS} />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-wedly-hint font-semibold text-wedly-t2">연락처</span>
                      <input type="tel" value={phoneDraft} onChange={(e) => setPhoneDraft(e.target.value)} className={INPUT_CLASS} />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-wedly-hint font-semibold text-wedly-t2">사업장 주소</span>
                      <input value={addressDraft} onChange={(e) => setAddressDraft(e.target.value)} className={INPUT_CLASS} />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-wedly-hint font-semibold text-wedly-t2">사업자유형</span>
                      <select
                        value={bizTypeDraft}
                        onChange={(e) => setBizTypeDraft(e.target.value)}
                        aria-label="사업자유형"
                        className={INPUT_CLASS}
                      >
                        {(["", "개인", "법인"] as const).map((bt) => (
                          <option key={bt || "none"} value={bt}>
                            {bt || "선택"}
                          </option>
                        ))}
                      </select>
                    </label>
                    {fieldError && (
                      <p role="alert" className="text-wedly-hint font-semibold text-wedly-red-ink">
                        {fieldError}
                      </p>
                    )}
                  </div>
                ) : (
                  <dl className="grid grid-cols-[108px_1fr] gap-x-3 gap-y-2 rounded-xl max-[560px]:grid-cols-[92px_1fr] border border-wedly-bd bg-wedly-bg-gray p-3.5">
                    {buildDetailInfoItems(row).map((item) => (
                      <Fragment key={item.label}>
                        <dt className="text-wedly-hint font-semibold text-wedly-t2">{item.label}</dt>
                        {item.label === "진행상태" && statusChoices ? (
                          <dd className="m-0 flex min-w-0 flex-col gap-1">
                            <select
                              value={(row.progressStatus ?? "").trim()}
                              disabled={savingStatus}
                              onChange={(e) => void handleStatusChange(e.target.value)}
                              aria-label="진행상태 바꾸기"
                              className={STATUS_SELECT_CLASS}
                            >
                              {statusChoices.map((choice) => (
                                <option key={choice.value || "none"} value={choice.value} disabled={choice.disabled}>
                                  {choice.label}
                                </option>
                              ))}
                            </select>
                            <span className="break-keep text-wedly-hint text-wedly-muted">
                              {savingStatus ? "저장 중…" : "고르면 바로 저장됩니다. 방문접수는 위 「방문접수」 단추로 처리합니다."}
                            </span>
                            {statusError && (
                              <span role="alert" className="text-wedly-hint font-semibold text-wedly-red-ink">
                                {statusError}
                              </span>
                            )}
                          </dd>
                        ) : (
                          <dd
                            className={`text-wedly-sub ${cn(
                              "min-w-0 break-keep text-wedly-t1",
                              item.numeric && "tabular-nums",
                            )}`}
                          >
                            {item.value}
                          </dd>
                        )}
                      </Fragment>
                    ))}
                  </dl>
                )}
              </section>

              {/* NO.1062 올린 파일의 참고 칸 — 받은 차례대로, 글자로만 보인다(이름이 겹칠 수 있어 열쇠에 차례를 넣는다). */}
              {detail?.uploadExtra && detail.uploadExtra.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-wedly-sub font-semibold text-wedly-navy">참고 정보</h3>
                  <dl className="grid grid-cols-[108px_1fr] gap-x-3 gap-y-2 rounded-xl max-[560px]:grid-cols-[92px_1fr] border border-wedly-bd bg-wedly-bg-gray p-3.5">
                    {detail.uploadExtra.map((item, index) => (
                      <Fragment key={`${index}-${item.label}`}>
                        <dt className="min-w-0 text-wedly-hint font-semibold text-wedly-t2 [overflow-wrap:anywhere]">{item.label}</dt>
                        <dd className="min-w-0 break-keep text-wedly-sub text-wedly-t1 [overflow-wrap:anywhere]">{item.value}</dd>
                      </Fragment>
                    ))}
                  </dl>
                </section>
              )}

              {/* 히스토리 */}
              <section className="flex flex-col gap-2">
                <h3 className="text-wedly-sub font-semibold text-wedly-navy">
                  통화 · 상담 히스토리 ({detail ? comments.length : row.commentCount}건)
                </h3>
                <div className="flex gap-2">
                  <input
                    ref={memoInputRef}
                    type="text"
                    value={memoDraft}
                    onChange={(e) => setMemoDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        shouldSubmitOnEnter({
                          key: e.key,
                          shiftKey: e.shiftKey,
                          isComposing: e.nativeEvent.isComposing,
                          keyCode: e.nativeEvent.keyCode,
                        })
                      ) {
                        e.preventDefault();
                        void handleAddMemo();
                      }
                    }}
                    placeholder="새 통화 메모 남기기"
                    maxLength={500}
                    className={INPUT_CLASS}
                  />
                  <button
                    type="button"
                    disabled={!memoDraft.trim() || savingMemo}
                    onClick={() => void handleAddMemo()}
                    className="h-9 shrink-0 rounded-lg border border-wedly-bd bg-white px-3.5 text-wedly-sub font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray disabled:opacity-50"
                  >
                    {savingMemo ? "저장…" : "기록 추가"}
                  </button>
                </div>
                {memoError && (
                  <p role="alert" className="text-wedly-hint font-semibold text-wedly-red-ink">
                    {memoError}
                  </p>
                )}

                {loading && !detail ? (
                  <div className="rounded-xl border border-wedly-bd bg-white px-4 py-6 text-center text-wedly-sub text-wedly-muted">
                    통화·상담 히스토리를 불러오는 중입니다…
                  </div>
                ) : comments.length === 0 ? (
                  <div className="rounded-xl border border-wedly-bd bg-white px-4 py-6 text-center text-wedly-sub text-wedly-muted">
                    아직 남긴 기록이 없습니다.
                  </div>
                ) : (
                  <ul className="divide-y divide-wedly-bd/60 overflow-hidden rounded-xl border border-wedly-bd bg-white">
                    {comments.map((c) => (
                      <li key={c.id} className="px-3.5 py-2.5">
                        <div className="flex items-center justify-between gap-2 text-wedly-hint text-wedly-muted">
                          <span className="font-semibold text-wedly-navy">{c.name}</span>
                          <span className="tabular-nums">{formatHistoryAt(c.createdAt, loadedAtMs)}</span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap break-keep text-wedly-sub text-wedly-t1">{c.text}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
