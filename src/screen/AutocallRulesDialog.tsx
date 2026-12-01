"use client";

// 앱이 설정 창(renderSettings)을 주지 않을 때 「설정」 단추가 여는 보기 전용 창 — 하이브·일루아.
// 규칙은 ERP 관리자만 바꾸므로 입력칸·저장 단추를 두지 않고, 회사 규칙과 지금 거는 시간인지만 보여 준다.
import { Badge } from "../ui/Badge";
import { Modal } from "../ui/Modal";
import type { AutocallSource } from "./autocall-source";
import { ruleRows, targetNote, type AutocallScreenState } from "./autocall-view";

interface AutocallRulesDialogProps {
  state: AutocallScreenState;
  sourceKind: AutocallSource["kind"];
  /** 목록 이름 뒤에 붙는 낱말 — 막대와 같은 글자 */
  listNoun: string;
  /** 뒤판·Esc·X */
  onClose: () => void;
}

export function AutocallRulesDialog({ state, sourceKind, listNoun, onClose }: AutocallRulesDialogProps) {
  const rows = ruleRows(state.settings);

  return (
    <Modal open onClose={onClose} title="오토콜 설정" widthClass="max-w-md">
      <div className="flex flex-col gap-3">
        <dl className="flex flex-col gap-2.5 rounded-wedly-btn border border-wedly-bd bg-wedly-bg-page px-3 py-2.5">
          {rows.map((row, index) => (
            <div key={row.label} className="flex items-center justify-between gap-3">
              <dt className="text-wedly-sub text-wedly-t2">{row.label}</dt>
              <dd className="flex flex-wrap items-center justify-end gap-2 text-wedly-sub font-medium text-wedly-t1 tabular-nums">
                {row.value}
                {/* 거는 시간 줄은 늘 마지막이다 */}
                {index === rows.length - 1 && (
                  <Badge variant={state.withinHours ? "green" : "default"}>{state.withinHours ? "지금 거는 시간" : "지금은 거는 시간 아님"}</Badge>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-wedly-sub text-wedly-t2">{targetNote(sourceKind, listNoun)}</p>
        <p className="text-wedly-hint text-wedly-muted">이 규칙은 WEDLY ERP 관리자만 바꿀 수 있습니다.</p>
      </div>
    </Modal>
  );
}
