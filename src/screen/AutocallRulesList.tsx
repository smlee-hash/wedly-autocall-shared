"use client";

// 회사 규칙을 읽기만 하는 줄 모음 — 보기 전용 설정 창(AutocallRulesDialog)과 줄 모드 직원 설정 창(AutocallSettingsDialog)이 같이 쓴다.
// 안 받으면 끊는 시간·다시 걸기·간격·통화한 번호 쉬는 기간·거는 시간 다섯 줄(다시 걸기를 안 하면 간격은 뺀다)과, 알면 「지금 거는 시간」 딱지.
import { Badge } from "../ui/Badge";
import { ruleRows } from "./autocall-view";
import type { AutocallSettings } from "../rules";

interface AutocallRulesListProps {
  settings: Pick<AutocallSettings, "ringTimeoutSec" | "retryMax" | "retryGapDays" | "cooldownDays" | "hours">;
  /** 지금 거는 시간인지 — 주면 마지막 줄에 딱지를 붙이고, 안 주면(모르면) 딱지를 그리지 않는다 */
  withinHours?: boolean;
}

export function AutocallRulesList({ settings, withinHours }: AutocallRulesListProps) {
  const rows = ruleRows(settings);
  return (
    <dl className="flex flex-col gap-2.5 rounded-wedly-btn border border-wedly-bd bg-wedly-bg-page px-3 py-2.5">
      {rows.map((row, index) => (
        <div key={row.label} className="flex items-center justify-between gap-3">
          <dt className="text-wedly-sub text-wedly-t2">{row.label}</dt>
          <dd className="flex flex-wrap items-center justify-end gap-2 text-wedly-sub font-medium text-wedly-t1 tabular-nums">
            {row.value}
            {/* 거는 시간 줄은 늘 마지막이다 */}
            {withinHours !== undefined && index === rows.length - 1 && (
              <Badge variant={withinHours ? "green" : "default"}>{withinHours ? "지금 거는 시간" : "지금은 거는 시간 아님"}</Badge>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
