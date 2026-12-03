// 오토콜이 걸 목록의 출처 — 순수 규칙(React·fetch 없음, 시험: autocall-source.test.ts).
// list: ERP 처럼 서버가 아는 목록 id 로 건다. entries: 하이브·일루아처럼 화면에 보이는 줄 id 를 직접 보낸다.
// 목록 모드의 주소·열쇠·본문은 ERP 원본 use-autocall.ts 가 만들던 값과 글자까지 같아야 한다.
// 0.7.0 줄 모드 list: 줄 id 에 더해 서버가 아는 목록 이름(예: 하이브 오토콜 DB)을 같이 보낸다. 안 주면 본문·열쇠가 지금과 글자까지 같다.
// 0.8.0 줄 모드 미리 세기 본문에도 목록 이름(label)을 싣는다 — 서버가 「이번 바퀴」 열쇠(목록 + 필터)를 셀 수 있게. 목록 모드는 목록 id 가 열쇠라 그대로.

export type AutocallSource =
  | { kind: "list"; listId: string }
  | { kind: "entries"; entryIds: readonly string[]; label: string; list?: string };

export interface PreviewRequest {
  url: string;
  init: RequestInit;
}

/** 미리 세기 요청 — 줄 모드에서 줄이 비었으면 null(요청하지 않는다). */
export function previewRequestOf(source: AutocallSource): PreviewRequest | null {
  if (source.kind === "list") {
    const params = new URLSearchParams({ listId: source.listId });
    return { url: `/api/autocall/preview?${params.toString()}`, init: {} };
  }
  if (source.entryIds.length === 0) return null;
  return {
    url: "/api/autocall/preview",
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // 0.8.0 list 가 없는 줄 모드만 목록 이름(label)을 싣는다 — 서버가 바퀴 열쇠를 만드는 데 쓴다.
      // list 가 있는 줄(0.7.0 — 하이브 오토콜 DB 등)은 받은 차례대로 걸고 바퀴 규칙이 없어 0.7.0 그대로 { entryIds, list } 다.
      body: JSON.stringify(
        source.list === undefined
          ? { entryIds: source.entryIds, label: source.label }
          : { entryIds: source.entryIds, list: source.list },
      ),
    },
  };
}

/** 시작 요청 본문 — 목록 모드는 목록 id 만, 줄 모드는 줄 id 와 목록 이름(label). 줄 모드에 list 가 있으면 그것도 싣는다. */
export function startBodyOf(source: AutocallSource): { listId: string } | { entryIds: readonly string[]; label: string; list?: string } {
  if (source.kind === "list") return { listId: source.listId };
  if (source.list === undefined) return { entryIds: source.entryIds, label: source.label };
  return { entryIds: source.entryIds, label: source.label, list: source.list };
}

/**
 * 0.8.0 처음부터 다시 걸기(이번 바퀴 시작을 지금으로) 요청 본문 — 목록 모드는 목록 id 만, 줄 모드는 목록 이름만(줄 id·list 는 싣지 않는다: 바퀴는 목록 이름 + 직원 필터로 센다).
 */
export function roundBodyOf(source: AutocallSource): { listId: string } | { label: string } {
  if (source.kind === "list") return { listId: source.listId };
  return { label: source.label };
}

/**
 * 어느 목록·어느 조건으로 센 것인지 가르는 열쇠 — 늦게 온 옛 답을 버리는 데 쓴다.
 * list 가 없는 줄 모드는 목록 이름(label)도 든다(0.8.0) — 이름이 바뀌면 바퀴 열쇠가 달라지므로 다시 센다.
 * list 가 있는 줄 모드는 0.7.0 그대로 label 이 들지 않고 list 가 맨 뒤에 붙는다 — 미리 세기 본문에 label 을 싣지 않는 것과 같다.
 * 목록 모드 열쇠는 ERP 원본과 글자까지 같다.
 */
export function previewKeyOf(source: AutocallSource, filtersKey: string, targetKey: string): string {
  if (source.kind === "list") return `${source.listId}\n${filtersKey}\n${targetKey}`;
  const ids = source.entryIds.join("\n");
  if (source.list !== undefined) return `entries\n${ids}\n${filtersKey}\n${targetKey}\nlist:${JSON.stringify(source.list)}`;
  return `entries\n${ids}\n${source.label}\n${filtersKey}\n${targetKey}`;
}

/**
 * 0.8.1 「한 바퀴」를 어느 목록·필터에서 보았는지 가르는 열쇠 — 한 바퀴 끝 알림 창을 저절로 열지 정할 때 쓴다.
 * 서버(ERP)의 바퀴 열쇠는 목록(목록 모드는 목록 id, 줄 모드는 목록 이름) + 내 오토콜 필터 + 대상 조건이고 줄 id 는 들지 않는다.
 * 그래서 list 가 없는 줄 모드는 줄 id 를 빼고 만든다 — 도는 중 새 줄이 들어오거나 진행상태를 바꿔 줄이 빠져도 같은 바퀴다.
 * 목록 모드와 list 가 있는 줄 모드(받은 차례 그대로 — 바퀴 없음)는 미리 세기 열쇠와 같다.
 */
export function roundViewKeyOf(source: AutocallSource, filtersKey: string, targetKey: string): string {
  if (source.kind === "list" || source.list !== undefined) return previewKeyOf(source, filtersKey, targetKey);
  return `entries-round\n${source.label}\n${filtersKey}\n${targetKey}`;
}

/** 목록 모드는 서버 목록에 그 id 가 있어야 참(지워진 탭이면 거짓). 줄 모드는 늘 참. */
export function sourceListOk(source: AutocallSource, lists: readonly { id: string }[]): boolean {
  if (source.kind === "entries") return true;
  return lists.some((list) => list.id === source.listId);
}
