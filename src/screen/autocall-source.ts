// 오토콜이 걸 목록의 출처 — 순수 규칙(React·fetch 없음, 시험: autocall-source.test.ts).
// list: ERP 처럼 서버가 아는 목록 id 로 건다. entries: 하이브·일루아처럼 화면에 보이는 줄 id 를 직접 보낸다.
// 목록 모드의 주소·열쇠·본문은 ERP 원본 use-autocall.ts 가 만들던 값과 글자까지 같아야 한다.
// 0.7.0 줄 모드 list: 줄 id 에 더해 서버가 아는 목록 이름(예: 하이브 오토콜 DB)을 같이 보낸다. 안 주면 본문·열쇠가 지금과 글자까지 같다.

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
      body: JSON.stringify(source.list === undefined ? { entryIds: source.entryIds } : { entryIds: source.entryIds, list: source.list }),
    },
  };
}

/** 시작 요청 본문 — 목록 모드는 목록 id 만, 줄 모드는 줄 id 와 목록 이름(label). 줄 모드에 list 가 있으면 그것도 싣는다. */
export function startBodyOf(source: AutocallSource): { listId: string } | { entryIds: readonly string[]; label: string; list?: string } {
  if (source.kind === "list") return { listId: source.listId };
  if (source.list === undefined) return { entryIds: source.entryIds, label: source.label };
  return { entryIds: source.entryIds, label: source.label, list: source.list };
}

/** 어느 목록·어느 조건으로 센 것인지 가르는 열쇠 — 늦게 온 옛 답을 버리는 데 쓴다. 줄 모드 list 는 맨 뒤에 붙는다(없으면 붙지 않는다). */
export function previewKeyOf(source: AutocallSource, filtersKey: string, targetKey: string): string {
  if (source.kind === "list") return `${source.listId}\n${filtersKey}\n${targetKey}`;
  const base = `entries\n${source.entryIds.join("\n")}\n${filtersKey}\n${targetKey}`;
  return source.list === undefined ? base : `${base}\nlist:${JSON.stringify(source.list)}`;
}

/** 목록 모드는 서버 목록에 그 id 가 있어야 참(지워진 탭이면 거짓). 줄 모드는 늘 참. */
export function sourceListOk(source: AutocallSource, lists: readonly { id: string }[]): boolean {
  if (source.kind === "entries") return true;
  return lists.some((list) => list.id === source.listId);
}
