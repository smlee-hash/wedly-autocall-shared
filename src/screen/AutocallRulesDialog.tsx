"use client";

// 앱이 설정 창(renderSettings)도 entryFilter 도 주지 않을 때 「설정」 단추가 여는 보기 전용 창.
// 규칙은 관리자만 바꾸므로 입력칸·저장 단추를 두지 않고, 회사 규칙과 지금 거는 시간인지만 보여 준다.
import { Modal } from "../ui/Modal";
import type { AutocallSource } from "./autocall-source";
import { AutocallRulesList } from "./AutocallRulesList";
import { targetNote, type AutocallScreenState } from "./autocall-view";

interface AutocallRulesDialogProps {
  state: AutocallScreenState;
  sourceKind: AutocallSource["kind"];
  /** 목록 이름 뒤에 붙는 낱말 — 막대와 같은 글자 */
  listNoun: string;
  /** 뒤판·Esc·X */
  onClose: () => void;
}

export function AutocallRulesDialog({ state, sourceKind, listNoun, onClose }: AutocallRulesDialogProps) {
  return (
    <Modal open onClose={onClose} title="오토콜 설정" widthClass="max-w-md">
      <div className="flex flex-col gap-3">
        <AutocallRulesList settings={state.settings} withinHours={state.withinHours} />
        <p className="text-wedly-sub text-wedly-t2">{targetNote(sourceKind, listNoun)}</p>
        <p className="text-wedly-hint text-wedly-muted">이 규칙은 관리자만 바꿀 수 있습니다.</p>
      </div>
    </Modal>
  );
}
