"use client";

// NO.1014 오토콜 응대 코칭 — 관리자 「응대 코칭 설정」 탭(시안 #view-admin).
// 왼쪽: 우수 응대자 기준(밀대·고르기·저장) + 이번 달 분석 비용.
// 오른쪽: 화면의 현재 설정 값으로 즉시 다시 계산한 직원 순위표(rankStaff).
import { useId, useMemo, useState } from "react";
import PerfCard from "../performance/PerfCard";
import DefaultSelect from "../primary-target/DefaultSelect";
import type { AutocallSelect } from "../settings/types";
import { cn } from "../ui/cn";
import { formatRate, formatScore, rankStaff, scoreBarPct } from "./coaching-view";
import {
  COACH_APP_LABEL,
  COACH_PERIOD_DAYS,
  type CoachConfig,
  type CoachPeriodDays,
  type CoachingSettingsData,
} from "./types";
import { useCoachingSettings } from "./use-coaching-data";

export interface CoachingSettingsTabProps {
  endpoint: string;
  /** 앱의 고르기 칸(ERP·일루아 CustomSelect). 안 넘기면 기본 `<select>` */
  Select?: AutocallSelect;
}

const PERIOD_OPTIONS = [
  { value: "30", label: "최근 30일" },
  { value: "14", label: "최근 14일" },
  { value: "90", label: "최근 90일" },
];

const SCOPE_OPTIONS = [
  { value: "together", label: "ERP + 컨설턴트 앱 함께" },
  { value: "per-app", label: "앱별로 따로" },
];

const SELECT_CONTROL_CLASS = "h-[34px] rounded-[10px] border border-wedly-bd bg-white px-2 text-sm text-wedly-t1";

type SaveStatus = { kind: "idle" } | { kind: "saved" } | { kind: "error"; message: string };

function isSameConfig(a: CoachConfig, b: CoachConfig): boolean {
  return a.visitWeight === b.visitWeight && a.periodDays === b.periodDays && a.minCalls === b.minCalls && a.scope === b.scope;
}

function formatUsdCap(amount: number): string {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

interface SettingsPanelProps {
  data: CoachingSettingsData;
  saving: boolean;
  onSave: (config: CoachConfig) => Promise<{ ok: true } | { ok: false; message: string }>;
  Select: AutocallSelect;
}

function CoachingSettingsPanel({ data, saving, onSave, Select }: SettingsPanelProps) {
  const uid = useId();
  const weightId = `${uid}-weight`;
  const periodId = `${uid}-period`;
  const minCallsId = `${uid}-min`;
  const scopeId = `${uid}-scope`;

  const [prevConfig, setPrevConfig] = useState<CoachConfig>(data.config);
  const [draft, setDraft] = useState<CoachConfig>(data.config);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ kind: "idle" });

  // 저장 성공 또는 재조회로 서버 설정이 바뀌면 초안과 변경 여부를 맞춘다.
  if (data.config !== prevConfig) {
    setPrevConfig(data.config);
    setDraft(data.config);
    if (saveStatus.kind === "error") setSaveStatus({ kind: "idle" });
  }

  const dirty = !isSameConfig(draft, data.config);

  const periodKey: `${CoachPeriodDays}` = `${draft.periodDays}`;
  const staff = data.stats[periodKey];
  const rows = useMemo(() => rankStaff(staff ?? [], draft), [staff, draft]);
  const topScore = useMemo(
    () => rows.reduce((max, row) => (row.score !== null && row.score > max ? row.score : max), 0),
    [rows],
  );

  const perApp = draft.scope === "per-app";
  const spentLabel = data.budget.spentUsd.toFixed(2);
  const capLabel = formatUsdCap(data.budget.capUsd);
  const budgetPct =
    data.budget.capUsd > 0 ? Math.min(100, Math.max(0, (data.budget.spentUsd / data.budget.capUsd) * 100)) : 0;

  function updateDraft(patch: Partial<CoachConfig>) {
    setDraft((prev) => ({ ...prev, ...patch }));
    setSaveStatus({ kind: "idle" });
  }

  function handlePeriodChange(value: string) {
    const parsed = Number(value);
    const matched = COACH_PERIOD_DAYS.find((days) => days === parsed);
    if (matched !== undefined) updateDraft({ periodDays: matched });
  }

  function handleScopeChange(value: string) {
    if (value === "together" || value === "per-app") updateDraft({ scope: value });
  }

  async function handleSave() {
    if (!dirty || saving) return;
    const result = await onSave(draft);
    if (result.ok) {
      setSaveStatus({ kind: "saved" });
    } else {
      setSaveStatus({ kind: "error", message: result.message });
    }
  }

  let statusText = "바꾸면 오른쪽 순위가 바로 다시 계산됩니다. 저장해야 적용됩니다.";
  let statusError = false;
  if (saveStatus.kind === "error") {
    statusText = saveStatus.message;
    statusError = true;
  } else if (dirty) {
    statusText = "저장하지 않은 변경이 있습니다.";
  } else if (saveStatus.kind === "saved") {
    statusText = "저장했습니다. 내일 새로 고를 때부터 반영됩니다.";
  }

  return (
    <div className="grid grid-cols-[300px_minmax(0,1fr)] items-start gap-3 max-[980px]:grid-cols-1">
      <div className="rounded-2xl border border-wedly-bd bg-white px-4 py-3.5">
        <h3 className="mb-2.5 mt-0 text-wedly-sub font-bold text-wedly-t1">우수 응대자 기준</h3>

        <div className="mb-3.5">
          <label htmlFor={weightId} className="mb-1.5 flex justify-between text-[13px] font-semibold text-wedly-t1">
            <span>두 비율 비중</span>
            <span className="tabular-nums">
              방문접수 {draft.visitWeight} : 조회 {100 - draft.visitWeight}
            </span>
          </label>
          <input
            id={weightId}
            type="range"
            min={0}
            max={100}
            step={10}
            value={draft.visitWeight}
            disabled={saving}
            onChange={(e) => updateDraft({ visitWeight: Number(e.target.value) })}
            className="w-full cursor-pointer accent-wedly-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent"
          />
          <div className="text-xs leading-[18px] text-wedly-t2">왼쪽 = 조회율 중심, 오른쪽 = 방문접수율 중심</div>
        </div>

        <div className="mb-3.5">
          <label htmlFor={periodId} className="mb-1.5 flex justify-between text-[13px] font-semibold text-wedly-t1">
            <span>기간</span>
          </label>
          <Select
            id={periodId}
            aria-label="기간"
            value={String(draft.periodDays)}
            disabled={saving}
            onChange={handlePeriodChange}
            options={PERIOD_OPTIONS}
            className="w-full"
            controlClassName={SELECT_CONTROL_CLASS}
          />
        </div>

        <div className="mb-3.5">
          <label htmlFor={minCallsId} className="mb-1.5 flex justify-between text-[13px] font-semibold text-wedly-t1">
            <span>최소 연결 통화</span>
            <span className="tabular-nums">{draft.minCalls}통</span>
          </label>
          <input
            id={minCallsId}
            type="range"
            min={10}
            max={100}
            step={10}
            value={draft.minCalls}
            disabled={saving}
            onChange={(e) => updateDraft({ minCalls: Number(e.target.value) })}
            className="w-full cursor-pointer accent-wedly-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent"
          />
          <div className="text-xs leading-[18px] text-wedly-t2">이보다 적게 통화한 직원은 비율이 튀어 순위에서 뺍니다</div>
        </div>

        <div className="mb-3.5">
          <label htmlFor={scopeId} className="mb-1.5 flex justify-between text-[13px] font-semibold text-wedly-t1">
            <span>함께 볼 직원</span>
          </label>
          <Select
            id={scopeId}
            aria-label="함께 볼 직원"
            value={draft.scope}
            disabled={saving}
            onChange={handleScopeChange}
            options={SCOPE_OPTIONS}
            className="w-full"
            controlClassName={SELECT_CONTROL_CLASS}
          />
        </div>

        <div className="text-xs leading-[18px] text-wedly-t2">
          종합 점수는 두 비율을 <b className="font-bold text-wedly-t1">전체 평균 대비</b>로 바꿔 비중대로 더한 값입니다(100 = 평균). 방문접수율(20% 안팎)과 조회율(70% 안팎)은 크기가 달라 그대로 더하면 조회율만 반영되기 때문입니다.
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={handleSave}
            className={cn(
              "inline-flex h-8 items-center justify-center whitespace-nowrap rounded-[14px] px-3 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
              !dirty || saving
                ? "cursor-default bg-wedly-bg-gray text-wedly-muted"
                : "cursor-pointer bg-wedly-accent text-white hover:bg-wedly-accent-hover",
            )}
          >
            저장
          </button>
          <span
            role={statusError ? "alert" : "status"}
            className={cn("text-xs leading-[18px]", statusError ? "text-wedly-red-ink" : "text-wedly-t2")}
          >
            {statusText}
          </span>
        </div>

        <div className="mt-3.5 border-t border-wedly-bd pt-3">
          <div className="mb-1.5 flex justify-between text-[13px] font-semibold text-wedly-t1">
            <span>이번 달 분석 비용</span>
            <span className="tabular-nums">
              {spentLabel}달러 / {capLabel}달러
            </span>
          </div>
          <span className="block h-1.5 w-full overflow-hidden rounded-[3px] bg-wedly-bg-gray">
            <span className="block h-1.5 bg-wedly-accent" style={{ width: `${Math.round(budgetPct)}%` }} />
          </span>
          <div className="mt-1.5 text-xs leading-[18px] text-wedly-t2">
            {capLabel}달러에 닿으면 그 달 새 분석을 멈추고, 다음 달 1일에 다시 시작합니다. 추가 결제는 없습니다.
          </div>
          {data.budget.paused && (
            <div role="status" className="mt-2 rounded-[10px] bg-wedly-bg-red px-2.5 py-2 text-xs leading-[18px] text-wedly-red-ink">
              이번 달 분석 한도에 닿아 새 분석을 멈췄습니다. 다음 달 1일에 다시 시작합니다.
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-wedly-bd bg-white px-4 py-3.5">
        <h3 className="mb-2.5 mt-0 text-wedly-sub font-bold text-wedly-t1">직원 순위</h3>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead className="text-wedly-tablehead">
              <tr className="border-b border-wedly-bd text-wedly-t2">
                <th className="p-2 text-left font-semibold">순위</th>
                <th className="p-2 text-left font-semibold">직원</th>
                <th className="p-2 text-right font-semibold">연결 통화</th>
                <th className="p-2 text-right font-semibold">방문접수율</th>
                <th className="p-2 text-right font-semibold">조회율</th>
                <th className="p-2 text-right font-semibold">종합 점수</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const excluded = row.rank === null;
                return (
                  <tr
                    key={`${row.app}:${row.userId}`}
                    className={cn("border-b border-wedly-bg-gray", excluded ? "text-wedly-muted" : "text-wedly-t1")}
                  >
                    <td className="px-2 py-[9px] text-left tabular-nums">{excluded ? "–" : row.rank}</td>
                    <td className="px-2 py-[9px] text-left">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <span>{row.name}</span>
                        {perApp && (
                          <span className="inline-flex h-5 items-center rounded-full bg-wedly-bg-gray px-[7px] text-[11px] font-bold text-wedly-t2">
                            {COACH_APP_LABEL[row.app]}
                          </span>
                        )}
                        {excluded ? (
                          <span className="inline-flex h-5 items-center rounded-full bg-wedly-bg-gray px-[7px] text-[11px] font-bold text-wedly-t2">
                            통화 부족
                          </span>
                        ) : (
                          row.coaching && (
                            <span className="rounded-full bg-wedly-bg-green/50 px-[7px] py-px text-[11px] font-bold text-wedly-green-ink">
                              코칭 문구
                            </span>
                          )
                        )}
                      </span>
                    </td>
                    <td className="px-2 py-[9px] text-right tabular-nums">{row.connected}</td>
                    <td className="px-2 py-[9px] text-right tabular-nums">{formatRate(row.visitRate)}</td>
                    <td className="px-2 py-[9px] text-right tabular-nums">{formatRate(row.lookupRate)}</td>
                    <td className="px-2 py-[9px] text-right tabular-nums">
                      {excluded ? (
                        "순위 제외"
                      ) : (
                        <span className="inline-flex items-center justify-end gap-2">
                          <b className="w-8 text-right font-semibold tabular-nums">{formatScore(row.score)}</b>
                          <span className="block h-1.5 w-20 overflow-hidden rounded-[3px] bg-wedly-bg-gray">
                            <span
                              className="block h-1.5 bg-wedly-accent"
                              style={{ width: `${Math.round(scoreBarPct(row.score, topScore))}%` }}
                            />
                          </span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mb-0 mt-2.5 text-xs leading-[18px] text-wedly-t2">
          <span className="rounded-full bg-wedly-bg-green/50 px-[7px] py-px text-[11px] font-bold text-wedly-green-ink">
            코칭 문구
          </span>{" "}
          = 상위 3명의 응대가 모음·내 통화 코칭에 쓰입니다. 바꾸면 다음 날 새로 고릅니다.
        </p>
      </div>
    </div>
  );
}

export default function CoachingSettingsTab({ endpoint, Select = DefaultSelect }: CoachingSettingsTabProps) {
  const { load, retry, save, saving } = useCoachingSettings(endpoint);

  if (load.kind === "loading") {
    return (
      <PerfCard role="status" aria-busy="true">
        <p className="py-6 text-center text-wedly-sub text-wedly-t2">응대 코칭 설정을 불러오는 중입니다…</p>
      </PerfCard>
    );
  }

  if (load.kind === "error") {
    return (
      <PerfCard role="alert">
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <p className="text-wedly-section font-bold text-wedly-navy">응대 코칭 설정을 불러오지 못했습니다</p>
          <p className="text-wedly-sub text-wedly-t2">잠시 뒤에 다시 시도해 주세요.</p>
          <button
            type="button"
            onClick={retry}
            className="mt-1 h-[30px] cursor-pointer rounded-lg border border-wedly-accent bg-wedly-bg-blue px-3 text-xs font-semibold text-wedly-accent-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent"
          >
            다시 시도
          </button>
        </div>
      </PerfCard>
    );
  }

  return <CoachingSettingsPanel data={load.data} saving={saving} onSave={save} Select={Select} />;
}
