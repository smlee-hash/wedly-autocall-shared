# @wedly/autocall-shared

WEDLY 업무폰 **오토콜** 화면과 순수 규칙의 공용 부품. ERP·하이브·일루아 세 앱이 **같은 커밋을 물어** 같은 화면·같은 판정을 쓴다.

## 엔진은 ERP 서버에만 있다

전화를 거는 엔진(번호 고르기·업무폰과 주고받기·기록)은 **ERP 서버에만** 있다. 이 패키지는 화면 쪽만 갖는다.

- ERP 는 자기 서버 주소를 그대로 부른다.
- 하이브·일루아는 자기 `/api/autocall/*` 주소를 만들어 두고, 그 요청을 ERP 외부 통로(`/api/external/autocall/*`)로 넘긴다.
  - 넘기기 전에 로그인·메뉴 권한을 다시 본다.
  - `preview`·`runs` 는 화면이 보낸 `entryIds` 를 **그 직원이 볼 수 있는 줄**과 맞춰 `{ entryId, phone, companyName }` 줄로 바꿔 `{ entries }`(시작은 `{ entries, label }`)로 보낸다 — 화면 본문을 그대로 넘기면 ERP 가 400 으로 거절한다.
  - 머리글: `Authorization: Bearer <ERP_API_SECRET>`, `x-partner-token`, `x-actor-id`(그 앱 사용자 id — 세션에서만 읽는다).

## 무엇이 들어 있나

| 경로 | 내용 |
|---|---|
| `src/screen/AutocallWorkspace.tsx` | 막대 + 통화 칸 + 창(업무폰 연결·업무폰·오늘 기록) + 상세창 따라 열기를 한데 묶은 부품 |
| `src/screen/AutocallBar.tsx` · `AutocallCallPanel.tsx` · `AutocallDialogs.tsx` | 막대·왼쪽 아래 통화 칸·창 셋 |
| `src/screen/AutocallRulesDialog.tsx` | 앱이 `renderSettings` 도 `entryFilter` 도 안 줄 때 「설정」 단추가 여는 보기 전용 창 — 회사 규칙과 지금 거는 시간인지만 보이고 고치는 칸은 없다 |
| `src/settings/*` | 설정 창(`AutocallSettingsDialog`)과 그 부품(`SettingsCard`·`MyFilterCard`·`StaffFiltersCard`) — ERP 설정 창을 옮긴 것이다 |
| `src/screen/use-autocall.ts` | 서버를 부르는 훅(`useAutocall({ source, narrow? })`) |
| `src/screen/autocall-source.ts` | 걸 목록의 출처(목록 모드·줄 모드)와 요청·열쇠 규칙 |
| `src/screen/autocall-view.ts` · `autocall-follow.ts` | 화면 글·모드·표·따라 열기 규칙(순수 함수) |
| `src/rules/*` | 서버에서도 쓰는 규칙·응답 타입(결과 이름·설정 고르기 칸·빼기 까닭 이름표 등) |
| `src/ui/*` | 화면이 쓰는 기본 부품 사본(원본 위치는 각 파일 첫 줄에 적혀 있다) |

「설정」 단추는 셋 중 하나를 연다.

1. 앱이 `renderSettings` 를 주면 그 창(ERP 가 이 길을 쓸 수도 있다).
2. 줄 모드 앱이 `entryFilter` 를 주면 공용 설정 창(`AutocallSettingsDialog`, 아래 「설정 창」).
3. 둘 다 안 주면 회사 규칙을 보기만 하는 창(`AutocallRulesDialog`). 규칙을 바꾸는 곳은 관리자 설정뿐이다.

## 두 가지 모드

`source` 로 걸 목록을 정한다.

```tsx
// 목록 모드(ERP) — 서버가 아는 목록 id 로 건다
<AutocallWorkspace source={{ kind: "list", listId: activeTabId }} label={tabLabel} … />

// 줄 모드(하이브·일루아) — 화면에 보이는 줄 id 를 직접 보낸다. 줄이 없으면 「걸 수 있는 번호가 없습니다」
<AutocallWorkspace source={{ kind: "entries", entryIds, label: "경정청구" }} label="경정청구" listNoun="목록" … />
```

- 줄 모드의 `entryIds` 배열은 줄이 바뀔 때만 새로 만들어 넘긴다(`useMemo`). 수천 줄이어도 그릴 때마다 열쇠를 다시 만들지 않으려는 것이다.
- 줄 모드에 `entryFilter` 를 주지 않으면 설정·필터를 이 화면에서 바꾸지 않는다 — 저장 함수는 서버를 부르지 않고 「이 화면에서는 오토콜 설정을 바꿀 수 없습니다.」를 돌려준다.

## 설정 창

`AutocallSettingsDialog` 는 ERP 설정 창을 옮긴 것이다. 보이는 모양·글·동작은 ERP 와 같고, 고르기 칸만 앱이 넘긴다 — 이 패키지는 고르기 칸(`CustomSelect`)을 갖지 않는다.

```tsx
import { AutocallWorkspace, type AutocallEntryFilter } from "@wedly/autocall-shared";

// 앱의 고르기 칸을 그대로 넘긴다. 모양이 맞으면 어떤 칸이든 된다(AutocallSelectProps).
// id 를 받아 칸에 붙여야 「라벨을 눌러 칸 고르기」가 동작한다.
const entryFilter: AutocallEntryFilter = {
  fields,                    // 조건으로 고를 수 있는 칸 목록(표 위 필터와 같은 칸)
  getOptions,                // 칸마다 고를 수 있는 값 목록
  getOptionColorClass,       // 선택. 값 딱지 색
  narrow,                    // (conditions) => string[] — 지금 표에 보이는 줄 가운데 조건에 맞는 줄 id. 반드시 useCallback 으로 둔다
  Select: CustomSelect,      // 앱의 고르기 칸
};
<AutocallWorkspace source={{ kind: "entries", entryIds, label }} entryFilter={entryFilter} … />
```

- **범위(`scope`)**: `"list"`(기본, ERP — 진행상태 묶음 있음, 서버가 목록 id 로 센다)와 `"entries"`(하이브·일루아 — 진행상태 묶음 없음, 표에 보이는 줄을 센다). `AutocallWorkspace` 는 줄 모드에서 알아서 `"entries"` 를 쓴다. 설정 창을 직접 그릴 때만 `scope` 를 준다.
- **줄 모드 관리자**: 규칙(안 받으면 끊는 시간·다시 걸기·간격·거는 시간)과 대상 조건, 직원별 필터 표를 고친다. 표의 「표에서 맞는 줄」은 `countRow`(Workspace 는 `narrow` 로 채운다)로 센다. 설명 글: 「지금 표에 보이는 줄 가운데 이 조건에도 맞는 번호만 겁니다」(`ENTRIES_HINT`).
- **줄 모드 직원**: 위에 회사 규칙을 읽기 전용으로 보이고, 아래에서 내 필터만 고친다.
- **거는 줄**: 대상 조건과 내 필터가 있으면 `narrow` 가 고른 줄만 미리 세고 건다. 조건이 없으면 표에 보이는 줄 전부. 내 필터를 읽지 못했으면 시작을 막고, 맞는 줄이 0개여도 시작을 막는다.
- **서버**: 줄 모드도 `GET`·`PUT`·`PATCH /api/autocall/settings` 를 부른다 — 목록 id(`listId`) 없이. `PUT` 본문에는 `excludeStatuses` 가 없다.
- **저장 충돌(`expected`·409)**: 두 사람이 동시에 고쳐도 앞사람 저장이 사라지지 않게, 창은 저장할 때 **창을 열 때 본 값**을 `expected` 로 같이 보낸다 — `PUT` 은 설정과 같은 꼴(`ringTimeoutSec`·`retryMax`·`retryGapDays`·`hours`·`excludeStatuses`(있을 때만)·`targetFilters`), `PATCH` 는 그 줄의 필터 배열(저장값을 못 읽은 채 열었으면 `null` 그대로). 저장이 성공하면 연 값이 응답 값으로 바뀌어 다음 저장은 그 값을 보낸다. **서버가 지금 저장값과 `expected` 를 비교해 다르면 409 `SETTINGS_CONFLICT`(「그 사이 다른 곳에서 먼저 바뀌었습니다. 창을 닫고 다시 열어 최신 값을 확인해 주세요.」)를 돌려줘야 한다** — 화면은 그 글을 그대로 보이고 「저장했습니다」는 띄우지 않는다. 창을 닫았다 열면 최신 값으로 새로 시작한다. `expected` 칸이 없는 옛 요청은 서버가 지금처럼 비교 없이 저장하면 된다.
- **옛 판 업무폰 앱은 시작을 막는다(0.6.2)**: 업무폰 앱 판이 `MIN_APP_VERSION_LABEL`(1.3.0)보다 앞이면 `isOutdatedApp` 가 참이다 — 화면은 시작 단추를 막고 `OUTDATED_APP_MESSAGE`(「업무폰 오토콜 앱을 새 판(1.3.0)으로 설치해야 오토콜을 시작할 수 있습니다」)를 보이며 「업무폰」 창에 내려받기 단추를 둔다. 서버도 같은 글로 409 `APP_OUTDATED` 를 돌려줘야 한다. 1.3.0 부터 앱이 새 판을 스스로 설치하므로 그 앞 판만 손으로 한 번 깔면 된다. 「1.2.3」 꼴이 아닌 판(빈 값 등)은 막지 않는다.
- **설정이 바뀌면 숫자를 다시 센다(0.6.1)**: 설정 저장이 성공하거나, 다른 관리자가 바꾼 규칙(다시 걸기 횟수·간격·제외 진행상태 — `rulesKeyOf`)이 상태 다시 읽기로 들어오면 막대의 「걸 수 있는 번호」·「빠지는 번호」를 바로 다시 센다. 같은 값이면(설정 객체가 새로 와도, 제외 진행상태 순서만 달라도) 다시 세지 않는다. 설정 창의 직원별 필터 표도 규칙이나 대상 조건이 바뀌면 직원 목록을 다시 읽어 직원별 「걸 수 있는 번호」를 새로 센다. 앱은 따로 할 일이 없다.
- **거는 순서(0.8.0)**: 0.6.0 에서 더한 「통화한 번호를 쉬게 하는 설정」(설정 칸·요약 줄·빼는 까닭)은 없앴다 — 설정에서 그 칸이 빠지고 `AutocallSettings` 에 그 값이 없다. 같은 필터 안 번호를 어떤 차례로 거는지는 **서버가 정한다**(이 꾸러미는 차례를 계산하지 않는다): 1) 다시 걸 차례인 부재 번호, 2) 오토콜로 한 번도 안 건 번호(목록 순서 — 새로 들어온 번호가 먼저), 3) 나머지는 건 지 오래된 순. 그래서 필터 안 번호를 다 걸었으면 같은 필터로 다시 시작할 때 처음 건 번호부터 돌고, 그 사이 새 번호가 들어오면 그 번호부터 건다. `retryMax` 는 부재 번호를 다시 걸 차례로 앞당기는 횟수이며, 넘은 번호도 빼지 않고 3번 차례로 돌아간다. 옛 서버(0.7.0 까지)가 설정에 그 값을 더 실어 보내도 화면은 읽지 않고, 저장 본문·`expected` 에도 싣지 않는다(서버는 받아도 무시해야 한다).
- **한 바퀴 끝 알림(0.8.0)**: 같은 필터 안 번호를 한 번씩 다 걸었으면 화면이 「같은 필터로 처음부터 다시 걸까요?」 알림 창(`AutocallRoundDialog`)을 띄운다. 서버는 1) 미리 세기 응답에 `round: { done, called, allToday }` 를 싣고(`done` = 빼고 남은 번호 0개이면서 이번 바퀴에 건 번호가 1개 이상, `allToday` = `done` 이면서 이번 바퀴에 건 번호가 모두 오늘 건 번호 — 부재 기다림이 섞이면 거짓, 「관심 없음」으로 빠진 번호는 빼고 본다(0.9.37)), 2) 빼는 번호에 `round-called`(「이번 바퀴에 이미 건 번호」)를 더하고, 3) 도는 중에 한 바퀴를 다 걸면 멈춤 이유를 `round-done`(`ROUND_DONE_STOP_REASON`)으로 남기며(업무폰에는 옛 앱도 아는 `empty` 를 보낸다), 4) **`POST /api/autocall/round` 를 열어야 한다** — 하이브·일루아는 이 주소를 자기 서버에 만들어 ERP `/api/external/autocall/round` 로 넘긴다. 하이브·일루아 다리는 미리 세기에도 `label` 을 ERP 로 넘긴다(`entries` 와 함께, 실행 시작과 같은 `normalizeLabel`) — 줄 모드 미리 세기 본문은 `{ entryIds, label }` 이다. 0.7.0 `source.list` 를 준 줄(하이브 오토콜 DB — 받은 차례대로 걸고 바퀴 규칙이 없다)은 0.7.0 그대로 `{ entryIds, list }` 로 `label` 을 싣지 않는다. 열리는 때: ① 미리 세기가 `round.done` 이면 「오토콜 시작」을 막지 않고, 누르면 시작하지 않고 알림 창을 연다(막대 글 「필터 안 번호를 한 번씩 다 걸었습니다」). ② 도는 중이던 오토콜이 `round-done` 으로 멈추면 같은 멈춤(`endedAt`)에 한 번 저절로 연다 — 화면을 처음 읽을 때 이미 있던 멈춤은 열지 않고, 닫은 뒤 다시 읽어도 다시 열지 않는다. 도는 것을 본 목록·필터와 지금 목록·필터가 다르면 열지 않는데, 0.8.1 부터 줄 모드의 「같은 목록」은 목록 이름(`label`) + 내 오토콜 필터 + 대상 조건으로 가른다(`roundViewKeyOf` — 서버 바퀴 열쇠와 같은 재료, 줄 id 는 들지 않는다). 그래서 도는 동안 새 줄이 들어오거나 진행상태를 바꿔 줄이 빠져도 저절로 열린다. 저절로 열지는 멈춘 뒤 새로 센 미리 세기 답(`roundSeq`)으로만 정한다 — 새로 멈추면 다시 세고, 그 답이 한 바퀴 끝이 아니면 그 멈춤은 다 본 것으로 해 나중에 줄이 빠져도 열지 않는다. 단추 둘: [새 필터 설정] 은 알림 창을 닫고 설정 창을 연다. [처음부터 다시 걸기] 는 `POST /api/autocall/round`(본문: 목록 모드 `{ listId }`, 줄 모드 `{ label }` — 줄 id 는 보내지 않는다) → 응답 `{ success: true, data: { roundStart } }` → 미리 세기를 다시 센 뒤 걸 수 있는 번호가 있으면 곧바로 시작하고, 0개(모두 오늘 건 번호)면 시작하지 않고 막대에 「처음부터 다시 걸도록 했습니다 · 오늘 건 번호라 내일부터 겁니다」를 보인다. 하는 동안 두 단추를 막고, 실패하면 서버 글을 창 안에 보인다. 알림 창의 필터 칩은 내 오토콜 필터를 한 줄씩 보이므로 **목록 모드 앱(ERP)은 `AutocallWorkspace` 에 `filterFields`(설정 창에 넘기는 칸 목록)를 넘긴다** — 줄 모드는 `entryFilter.fields` 를 대신 쓴다. 옛 서버(`round` 를 안 보냄)는 지금처럼 걸 번호 0개로 시작이 막힌다. 앱이 직접 세는 길(`barView`)은 미리 세기를 하지 않으므로 알림 창이 열리지 않는다 — 그 길로 거는 목록이 서버의 한 바퀴 규칙을 받으면 앱이 따로 알려야 한다.
- **알림 창·설정 창 다듬기(0.8.2)**: 2026-12-03 승인 시안(알림 창 팝업)에 맞췄다. ① 「빠지는 번호」 접기는 **걸린 번호가 있는 줄만** 보인다 — `skipRows` 는 0개 줄을 모두 빼고(`EXCLUSION_DISPLAY_ORDER` 차례) 주며, 합이 0 이면 `barView` 를 주든 안 주든 「빠지는 번호가 없습니다」 한 줄이다. 「이번 바퀴에 이미 건 번호」(`round-called`) 줄은 진한 남색이고 나머지는 보통 회색이다. 「빼는 진행상태」 글은 「진행상태로 빠짐」으로 바꿨다(`EXCLUSION_LABELS.status`). 옛 NO.775 시안은 0개 줄도 보였지만 나중에 승인된 이 시안이 숨기므로 나중 승인을 따른다. ② 「처음부터 다시 걸기」가 성공하면 열려 있던 접기를 닫는다(`AutocallBar` 의 `restartSeq` — 오늘 건 번호뿐이라 시작하지 않는 경우도 닫는다). ③ 알림 창이 열리면 「처음부터 다시 걸기」에, 설정 창이 열리면 저장 단추(관리자 「설정 저장」·직원 「내 필터 저장」)에 초점이 가고, 닫으면 열기 전 자리(보통 「오토콜 시작」)로 돌아온다(`useDialogFocus`). 글을 치는 칸에 초점이 있으면 빼앗지도 돌려주지도 않는다. 도는 동안 「■ 멈춤」은 「오토콜 시작」과 다른 단추 요소라 닫히며 돌려주는 초점이 멈춤으로 가지 않는다. ④ **직원 설정 창**(`MyFilterCard`): 「내 필터 저장」이 성공하면 창이 닫히고(「저장했습니다」는 보이지 않는다 — 실패하면 창 안에 글을 보이고 닫지 않는다), 「비우기」는 고른 칸만 비우고 저장은 「내 필터 저장」을 눌러야 한다. 창 폭은 640px, 두 단추는 작은 크기다. 관리자 창과 직원별 필터 표(`StaffFiltersCard`)는 그대로다(「비우기」가 바로 저장). ⑤ 막대의 오른쪽 묶음은 화면 폭이 641px 보다 좁으면 왼쪽부터 놓인다. ⑥ 다시 걸기 뒤 걸 번호가 0개인데 까닭이 부재 다시 걸기 기다림뿐이면(오늘 건 번호가 0개) 「오늘 건 번호라 내일부터 겁니다」 대신 「이 목록에는 지금 걸 수 있는 번호가 없습니다」를 보인다. 앱은 따로 할 일이 없다(`AutocallWorkspace` 가 `restartSeq` 를 넘긴다).
- **시안 마저 맞춤(0.8.3)**: ① 막대와 알림 창의 목록 이름은 내 필터를 비웠을 때 「내 필터 0개」를 보인다(`listCaption` — 상태를 아직 못 읽었거나 저장된 필터를 읽지 못했으면 `null` 이라 그 부분을 뺀다). 필터를 고르는 창이 없는 화면(`renderSettings` 도 줄 모드 `entryFilter` 도 안 줌 — 보기 전용 창)은 0개를 빼고, 1개 이상이면 보인다. 0.8.2 까지는 어디서나 0개면 뺐다. ② 창의 머리·바닥 좌우 여백은 화면 폭 640px 이하에서 16px 이고, 알림 창과 직원 설정 창의 본문은 넓은 화면 24px·640px 이하 16px 이다. 앱은 따로 할 일이 없다.
- **키보드·저장 다듬기(0.8.4)**: 2026-12-02 화면 검토 지적을 고쳤다. 앱은 따로 할 일이 없다. ① 설정 창의 「+ 필터」 고르는 창이 열린 채 Esc 를 누르면 고르는 창만 닫히고 설정 창은 그대로다(한 번 더 누르면 설정 창이 닫힌다 — `Modal` 은 안쪽이 이미 처리한 Esc 는 닫지 않는다). ② 공용 창(`Modal`)의 Tab 은 창 밖(뒤쪽 화면의 「오토콜 시작」 등)으로 나가지 않고 창 안에서 돈다. 창 위에 창이 뜨면 맨 위 창만 Esc·Tab 을 받는다. ③ 고르는 창이 열린 채 창 너비가 바뀌어도(`resize`·`ResizeObserver`) 칸 아래 여백을 다시 잰다. ④ 「설정 저장」 뒤 값을 다시 고치면 「저장했습니다」가 바로 사라진다(내 필터·직원 필터 포함). ⑤ 직원 필터를 저장한 직후 읽기가 실패해 시작이 막힌 때, 거절된 「시작」 클릭이 그 자리에서 상태를 다시 읽는다(다음 클릭부터 시작된다). ⑥ 방문접수 결과의 입력칸이 비어 있어도 「저장」은 눌린다 — 상세창에서 이미 채웠을 수 있어 서버가 다시 확인하고, 아직 비었으면 같은 안내가 다시 온다. 쳐 둔 칸만 서버로 보낸다. ⑦ 통화 창은 화면 높이를 넘지 않고, 입력칸이 길어지면 결과 자리만 스크롤된다.
- **위에 뜬 창의 초점(0.8.5)**: 공용 창(`Modal`)이 열린 채 그보다 위에 그려진 앱의 창(상세창·확인 창 `role="alertdialog"`·서랍) 안에서 Tab 을 쳐도 초점을 공용 창으로 끌어오지 않는다 — 가려서 안 보이는 「처음부터 다시 걸기」·「연결 끊기」가 Enter 한 번에 눌리지 않게. 초점 요소 가운데 점에 겹쳐 그려진 것을 위에서부터 보아 초점 요소(또는 그것을 담은 창)가 공용 창보다 먼저 나오면 위에 뜬 것으로 본다 — 토스트·안내 막대처럼 상관없이 떠 있는 것은 건너뛴다(통화 칸·목록·메뉴는 0.8.4 처럼 칸 끝에서만 창으로 돌린다). 공용 창 자체가 위에 뜬 앱의 창에 가려졌으면(패널 안 다섯 점이 모두 덮임) Tab 이 그 창(같이 가려진 다른 공용 창 포함)을 통째로 건너뛰어 안 보이는 단추에 닿지 않고, 그 창이 저절로 열려도 으뜸 단추로 초점을 옮기지 않는다. 공용 창 배경 막 아래로 확인된 초점은 다른 창(겹친 아래 공용 창 등) 안이어도 끌어온다. `Modal` 을 패키지 입구에서 내보낸다 — `renderSettings` 로 설정 창을 그리는 앱(ERP)도 같은 창(Esc·Tab 가둠)을 쓴다.
- **조건 고르는 창(0.5.2)**: 「+ 필터」 고르는 창은 떠 있는 상자라 창 몸통 높이를 키우지 못한다. 그래서 고르는 창이 열린 동안 칸 아래 여백을 고르는 창이 나간 만큼 늘려 설정 창이 같이 커지게 한다(화면 85%까지). 닫으면 여백을 없앤다. 앱은 따로 할 일이 없다.
- **저장 직후 다시 읽기**: 설정·내 필터 저장이 성공하면 응답 값을 화면 상태에 바로 넣는다(바로 뒤 상태 읽기가 실패해도 옛 값으로 남지 않는다). 저장 전에 출발해 저장 뒤에 도착한 상태 읽기 답은 버린다. 줄 모드에서 직원 필터를 저장한 직후에는(누구 줄인지 훅이 모르므로) 상태를 한 번 다시 읽을 때까지 시작을 막는다 — 「바뀐 필터를 다시 읽는 중입니다. 잠시 뒤 다시 눌러 주세요」.

## 앱이 막대·결과 칸을 직접 정하는 길(0.7.0)

모두 **더하기만** 한 것이다. 아래 새 값을 하나도 안 주는 앱(ERP·하이브 옛 화면·일루아)은 0.6.x 와 똑같이 움직인다.

### 줄 모드의 목록 이름 — `source.list`

```tsx
<AutocallWorkspace source={{ kind: "entries", entryIds, label: "오토콜 DB", list: "autocall-db" }} … />
```

- `list` 를 주면 미리 세기(`POST /api/autocall/preview`)와 시작(`POST /api/autocall/runs`) 본문에 `list` 가 실린다 — `{ entryIds, list }`, `{ entryIds, label, list }`. 안 주면 본문에 `list` 칸이 아예 없다(0.8.0 부터 그 미리 세기 본문에는 바퀴 열쇠용 `label` 이 실린다).
- 미리 세기 열쇠(`previewKeyOf`)에도 들어가서 `list` 가 바뀌면 옛 답을 버리고 다시 센다. `list` 를 준 열쇠에는 `label` 이 들지 않는다. 안 주면 열쇠에 `list` 가 없고 0.8.0 부터 `label` 이 든다.

### 막대 값을 앱이 센다 — `barView`

```tsx
<AutocallWorkspace
  barView={{
    callable: 7,                                                   // 걸 수 있는 번호 수
    skipRows: [{ key: "region", label: "지역이 달라 빠짐", count: 4 }], // 「빠지는 번호」 접기 안의 줄(준 차례 그대로)
    caption: "오토콜 DB · 내 필터 0개",                              // 선택 — 목록 이름 자리 글
    extra: <거는_순서_칩 />,                                        // 선택 — 「빠지는 번호」 뒤·「오늘 N통」 앞에 그릴 것
    noCallableText: "올린 번호가 아직 없습니다",                    // 선택 — 걸 번호가 0개일 때 막는 까닭 자리 글
    onEmptyStart: () => toast("올린 번호가 없습니다"),             // 선택 — 걸 번호가 0개여도 단추를 열고, 누르면 시작 대신 이것을 부름
  }}
  …
/>
```

- `barView` 를 주면 **미리 세기 주소를 부르지 않는다.** 막대의 「N개 걸 수 있음」·「빠지는 번호 N개」·시작 막기가 모두 앱이 준 값이다. 다시 그릴 때마다 앱 값을 따라간다.
- `skipRows` 가 비었거나 합이 0 이면 접기 안에 「빠지는 번호가 없습니다」를 보인다(「빠지는 번호 0개」 단추는 그대로 있다). 0.8.2 부터 `barView` 를 안 주는 미리 세기 길도 합이 0 이면 같은 글이다.
- `callable` 이 0 이면 지금처럼 시작이 막히고 「이 목록에는 지금 걸 수 있는 번호가 없습니다」가 보인다. `noCallableText` 는 그 글만 바꾼다. `onEmptyStart` 를 주면 단추를 막지 않고(서 있는 안내 글도 없다), 누르면 시작 요청 대신 `onEmptyStart` 를 부른다. 막대의 「오토콜 시작」과 통화 칸의 「이어서 걸기」가 같은 길이다. 업무폰이 없는 것 같은 다른 까닭이 있으면 그 까닭이 먼저 막는다.
- 오토콜이 도는 동안의 막대는 지금 그대로다 — 실행에 실린 목록 이름과 「■ 멈춤」만 보이고 `caption`·`extra`·개수·접기는 그리지 않는다.
- `list`(위)는 `barView` 와 따로 쓸 수 있다. 함께 주면 시작 본문에만 `list` 가 실린다.

### 결과 칸을 앱이 그린다 — `renderResult`

```tsx
<AutocallWorkspace
  renderResult={(slot) => (
    <내_결과_칸
      company={slot.company} phone={slot.phone} saving={slot.saving}
      onSave={async (result, memo) => {
        const reply = await slot.save(result, memo, { visit: {…} });  // 본문 { result, memo, ...extra }
        if (reply.ok) slot.done();                                      // 기본 결과 칸이 저장 뒤 하는 일
        return reply;
      }}
    />
  )}
  …
/>
```

- 주면 통화 칸에서 결과 고르기·메모 칸 자리에 앱이 그린 것이 들어간다(안 주면 지금 결과 고르기). 결과 칸이 보이는 동안 시도(`attemptId`)가 바뀌면 새로 만든다.
- `slot` = `{ attemptId, entryId, company, phone, saving, save, done }`. `save(result, memo, extra?)` 는 기본 결과 칸과 같은 주소·같은 오류 처리로 저장하고 서버 답을 `{ ok: true, data }` 또는 `{ ok: false, message, … }` 로 돌려준다. `extra` 의 칸은 본문에 더해지지만 `result`·`memo` 는 덮지 못한다.
- `done()` 은 기본 결과 칸이 저장에 성공했을 때 하는 일(앱의 `onResultSaved` 를 부름)이다. 저장(`save`)이 성공하면 막대는 이미 「방금 저장함」으로 바뀐다.

### 결과 이름 — 「방문예정」

`@wedly/autocall-shared/rules` 에 `AUTOCALL_VISIT_PLANNED_RESULT`(`"방문예정"`)·`AUTOCALL_ACCEPTED_RESULTS`(직원이 고르는 결과 + 방문예정)·`isAcceptedResult` 가 더해졌다. 서버가 하이브 출처의 결과 저장에서 받는 값이다. `AUTOCALL_STAFF_RESULTS`·`isStaffResult` 는 그대로(방문예정 없음)다. 결과 표식 색(`resultBadgeVariant`)은 「방문예정」이 파랑(`blue`)이다.

## 1차 DB 오토콜 화면 — `@wedly/autocall-shared/primary-target`(0.9.0)

일루아 「1차 DB 오토콜」 화면(목록·상세 서랍·통화 결과 창·통화 현황·수신거부 탭·시간 안내)을 옮겨 온 것이다. **옮기기만 했다** — 글·배치·동작·클래스는 일루아 판 그대로이고, 앱마다 다른 것만 값으로 받는다. 위의 `AutocallWorkspace` 와는 별개 화면이며 `src/index.ts` 는 건드리지 않았다.

```tsx
"use client"; // ← 이 파일은 클라이언트 모듈이어야 한다(아래 「반드시」 참고)
import {
  APP_PRIMARY_TARGET_ENDPOINTS,
  PrimaryAutocallScreen,
  type PrimaryTargetEndpoints,
  type PrimaryTargetFeatures,
  type PrimaryTargetSlots,
  type PrimaryTargetTexts,
} from "@wedly/autocall-shared/primary-target";

// 반드시 "use client" 가 있는 파일의 모듈 맨 위 상수 — 렌더 안에서 새로 만들지 않는다(화면이 첫 그리기 때 한 번만 붙잡는다).
const ENDPOINTS: PrimaryTargetEndpoints = APP_PRIMARY_TARGET_ENDPOINTS;
const SLOTS: PrimaryTargetSlots = { Select: CustomSelect, accessManage: (p) => <AccessManageModal {...p} /> };
const FEATURES: PrimaryTargetFeatures = { devicePairing: true };
const TEXTS: PrimaryTargetTexts = { fallbackStaffName: "담당자" }; // 안 넘기면 일루아 글자 그대로

<PrimaryAutocallScreen
  userName={userName} partner={partner} isSuper={isSuper} isExclusive={isExclusive}
  erpBaseUrl={erpBaseUrl}
  endpoints={ENDPOINTS} slots={SLOTS} features={FEATURES} texts={TEXTS}
/>
```

**반드시**: `ENDPOINTS`·`SLOTS` 는 함수·컴포넌트를 담는다(`row(id)` 같은 주소 함수, `Select`·`accessManage`). 서버 컴포넌트(`page.tsx` 처럼 세션을 읽는 쪽)에서 클라이언트 컴포넌트(`PrimaryAutocallScreen`)로 함수를 넘기면 Next 가 그리는 순간 거절한다. 그러니 이 상수들은 **`"use client"` 가 맨 위에 있는 파일**(앱 껍데기)의 모듈 상수로 두고, 서버 컴포넌트는 `userName`·`isSuper`·`erpBaseUrl` 같은 글자·참거짓 값만 그 껍데기에 넘긴다.

- **`endpoints`(`PrimaryTargetEndpoints`)**: `rows`·`stats`·`scheduleCheck`·`engineState`·`engineRuns`·`engineStop`·`engineRound`·`enginePairing`·`engineApp` 는 글자 주소, `row(id)`·`rowVisit(id)`·`rowComments(id)`·`engineAttemptResult(attemptId)` 는 주소를 돌려주는 함수다(`encodeURIComponent` 는 함수가 한다). 일루아 값은 `APP_PRIMARY_TARGET_ENDPOINTS`.
- **`slots`(`PrimaryTargetSlots`)**: `Select` 는 앱의 고르기 칸(`AutocallSelect` 꼴 — 없으면 기본 `<select>`), `accessManage` 는 「접근 권한 설정」 창을 그리는 함수 `({ onClose, onSaved }) => 요소`(훅을 쓰지 않는다). `accessManage` 가 없으면 관리자에게도 그 단추를 그리지 않는다.
- **`features`(`PrimaryTargetFeatures`)**: `devicePairing`(업무폰 연결 칩·창)·`appDownload`(앱 받기 단추)·`erpFilterLink`(ERP 필터 설정 열기). 안 주거나 `undefined` 면 모두 켠다.
- **`texts`(`PrimaryTargetTexts`, 0.9.1)**: 앱마다 다른 글자. 하나만 줘도 된다. 안 준 칸은 기본값(`DEFAULT_PRIMARY_TARGET_TEXTS`)을 쓰므로 일루아 화면은 그대로다.
  - `fallbackStaffName`(0.9.1): 맨 위 「담당자 ○○」에서 `userName` 이 빌 때 보이는 이름. 기본 「리플로」.
  - `integrationOff`(0.9.1): ERP 연동이 꺼졌을 때 목록 칸과 수신거부 탭의 굵은 안내 글. 기본 「현재 컨설턴트 앱 1차 DB 오토콜 연동이 꺼져 있습니다」.
  - `pageTitle`(0.9.5): 맨 위 큰 제목. 보기 전환 탭 묶음의 화면 읽기 이름 「○○ 보기 전환」에도 쓴다. 메뉴 이름과 맞춘다(ERP 「오토콜 대상」). 기본 「1차 DB 오토콜」.
  - `pageSubtitle`(0.9.5): 제목 아래 설명 줄 앞부분. 뒤에 「 · 담당자 ○○」가 붙는다. 기본 「ERP 1차 DB 오토콜 필터에 맞는 업체만 자동으로 표시됩니다」.
  - `integrationOffHint`(0.9.5): 연동이 꺼졌을 때 굵은 안내 글 아래 작은 글. 기본 「관리자에게 ERP 1차 DB 오토콜 설정에서 연동을 켜 달라고 요청해 주세요.」.
  - `filterAdjustHint`(0.9.5): 조건에 맞는 업체가 없을 때 작은 안내 글. 기본 「ERP 1차 DB 오토콜 설정에서 대상 지역이나 기준 탭을 조정해 주세요.」.
  - `filterBasis`(0.9.5): 표 아래 줄 앞부분. 뒤에 「 · 30초마다 자동 동기화」가 붙는다. 기본 「ERP 1차 DB 오토콜 필터 기준」.
  - `statsEmpty`(0.9.5): 콜 통계 탭에서 고른 기간에 통화 기록이 없을 때 표 안 글. 기본 「선택한 기간에 1차 DB 오토콜 통화 기록이 없습니다.」.
  - `newFilterHint`(0.9.5): 한 바퀴 끝 창의 「새 필터 설정」이 ERP 필터 설정을 새 탭으로 열지 않을 때 띄우는 알림. 기본 「오토콜 필터는 ERP 관리자만 바꿀 수 있습니다. 관리자에게 바꿔 달라고 요청해 주세요.」.
  - `fallbackStaffName`·`integrationOff` 는 `undefined` 일 때만 기본값을 쓴다. 0.9.5 칸은 빈 글자나 공백뿐인 글자도 기본값으로 채운다(화면이 텅 비지 않게).
- **`erpBaseUrl`**: 값이 있어야만 ERP 로 가는 링크(「ERP 필터 설정 열기」·상세 서랍의 「통합 DB 관리에서 보기」)를 그린다. 빈 글이면 링크를 그리지 않는다(일루아 판 동작 그대로).
- 그 밖에 `userName`·`partner`·`isSuper`·`isExclusive` 는 일루아 판과 같은 뜻이다.

## 앱이 갖춰야 할 서버 주소

화면은 **상대 주소만** 부른다 — 앱이 같은 출처에 아래 주소를 열어 둔다.

| 주소 | 쓰임 | 어느 앱 |
|---|---|---|
| `GET /api/autocall/state` | 화면 상태 읽기 | 모두 |
| `GET /api/autocall/preview?listId=…` | 걸 수 있는 번호 미리 세기(목록 모드) | ERP |
| `POST /api/autocall/preview` `{entryIds,label}` | 같은 일(줄 모드 — 앱 서버가 `{entries,label}` 로 바꿔 넘긴다. 0.8.0 부터 `label` 도 싣는다) | 다른 앱 |
| `POST /api/autocall/runs` `{listId}` 또는 `{entryIds,label}` | 오토콜 시작 | 모두 |
| `POST /api/autocall/runs/current/stop` | 멈춤 | 모두 |
| `POST /api/autocall/round` `{listId}` 또는 `{label}` | 같은 필터로 처음부터 다시 걸기 — 이번 바퀴 시작을 지금으로 바꾼다. 응답 `{ success: true, data: { roundStart } }`(0.8.0) | 모두(하이브·일루아는 ERP `/api/external/autocall/round` 로 넘긴다) |
| `POST /api/autocall/attempts/<id>/result` `{result,memo}` | 통화 결과 저장 | 모두 |
| `POST`·`DELETE /api/autocall/pairing` | 업무폰 연결 번호 받기·연결 끊기 | 모두 |
| `GET /api/autocall/app` | 업무폰 앱 내려받기 | 모두 |
| `GET`·`PUT`·`PATCH /api/autocall/settings` | 설정·내 필터·직원별 필터(줄 모드는 `listId` 없이, `entryFilter` 를 줄 때만) | ERP, 그리고 `entryFilter` 를 주는 앱 |

## 설치

앱의 `package.json` 에 **40자 커밋**을 못 박는다.

```json
"@wedly/autocall-shared": "github:smlee-hash/wedly-autocall-shared#<40자 커밋>"
```

핀을 올릴 때는 이 저장소에서 커밋한 뒤 그 40자 해시로 세 앱의 줄을 같이 바꾼다(세 앱이 같은 커밋을 물어야 화면이 같다).

`next.config.ts` 에 소스 배포 패키지를 컴파일 대상으로 넣는다.

```ts
transpilePackages: ["@wedly/ui-shared", "@wedly/autocall-shared"],
```

Tailwind 가 이 패키지 안 클래스를 읽도록 앱 CSS(`src/app/globals.css`)에 한 줄 더한다. 안 하면 클래스가 만들어지지 않아 화면이 깨진다.

```css
@source "../../node_modules/@wedly/autocall-shared/src/**/*.{ts,tsx}";
```

peer 의존성(`@wedly/ui-shared`·`clsx`·`tailwind-merge`·`lucide-react`·`next`·`react`·`react-dom`)은 앱이 이미 갖고 있어야 한다.

## 쓰는 법

```tsx
import { AutocallWorkspace } from "@wedly/autocall-shared";

<AutocallWorkspace
  source={{ kind: "list", listId: activeTabId }}
  label={tabLabel}
  selectedEntryId={selected === null ? null : String(selected._id)}
  hasEntry={hasEntry}              // 줄 목록이 바뀌면 새 함수로(useCallback 의 의존성에 rows) — 늦게 들어온 줄을 열려면 필요하다
  onOpenEntry={openEntry}
  onResultSaved={reload}
  panelOffsetClassName="lg:left-[calc(260px+1rem)] lg:max-w-[calc(100vw-260px-2rem)]"  // 앱의 옆 메뉴 폭에 맞춰 글자 그대로
  renderSettings={({ state, api, close }) => <내_설정_창 … />}  // 없으면 보기 전용 설정 창
/>
```

- 상세창을 앱이 `data-autocall-detail` 속성으로 감싸야 「입력 중에는 다음 업체로 안 바꾸고 기다리기」가 동작한다.
- 통화 칸이 떠 있는 동안 `<html>` 에 `data-autocall-panel` 속성과 `--autocall-panel-space` 값이 붙는다(`PANEL_OPEN_ATTR`·`PANEL_SPACE_VAR`). 앱 CSS 가 이 글자로 상세창 아래를 비운다.
- **울리는 중 결번 단추(0.9.2)**: 서버가 상태 `current` 에 `canMarkDeadNumber: true`(지금 누를 수 있음)·`deadNumberMarked: true`(이미 저장함)를 실어 주면, 받기 전 통화 칸(1차 DB 오토콜 화면은 통화 창·상태 띠)에 「결번 — 저장하고 다음 번호」 단추가 뜬다. 누르면 확인 없이 기존 결과 저장 길로 `current.id` 에 「결번」을 한 번만 보내고(409 `CALL_ENDED_FIRST` 등 실패는 서버 메시지 그대로), 저장한 뒤에는 단추 대신 「결번 저장함 · 끊는 중」이 보인다. 옛 서버는 두 칸을 안 보내 단추가 없다. 앱은 따로 할 일이 없다.
- **결번 단추 다듬기(0.9.3)**: 0.9.2 독립 리뷰 지적 셋을 고쳤다. 앱은 따로 할 일이 없다. ① 단추는 처음 그려지거나 시도(`current.id`)가 바뀐 뒤 `DEAD_NUMBER_ARM_MS`(1.5초) 동안 막혀 눌러도 보내지 않는다 — 2초 폴링으로 번호가 바뀐 직후 앞 업체를 저장하려던 손이 다음 업체의 새 단추를 눌러 정상 번호가 결번이 되던 틈을 닫는다(막힘·잠금·보내는 중 모두 시도별이라 같은 단추가 다른 시도로 재사용돼도 새지 않는다). ② 저장 성공 안내에 업체 이름이 붙는다(「○○」 결번으로 저장했습니다 · 다음 번호로 넘어갑니다 — 이름이 없으면 지금 글 그대로, `deadNumberSavedText`). 통화 칸(`AutocallCallPanel`)의 저장 실패는 다른 행동의 오류 줄과 따로 「○○」 서버 메시지로 보였다가 `DEAD_NUMBER_ERROR_MS`(10초) 뒤 저절로 사라져 다음 업체 밑에 앞 업체의 실패가 남지 않는다(`deadNumberErrorText`, 1차 DB 화면은 토스트에 같은 이름을 붙인다). `DeadNumberCurrent`·`DeadNumberView` 에 선택 칸 `companyName` 이 늘었다. ③ 1차 DB 오토콜 화면의 Esc 는 같은 z-50 창 가운데 화면에 나중에 그려져 위에 보이는 창부터 닫는다(접근 권한 → 오늘 통화 → 업무폰 → 페어링 → 방문접수 → 통화 창 → 상세 패널; 한 바퀴 끝 창은 공용 창이 스스로 처리). 0.9.2 까지는 통화 결과 창이 먼저 닫혔다.
- **결번 단추 다듬기 2(0.9.4)**: 0.9.3 독립 리뷰의 낮은 지적 셋을 고쳤다. 앱은 따로 할 일이 없다. ① 1차 DB 오토콜 화면 Esc 순서의 「한 바퀴 끝 창」 자리를 바로잡았다 — 이 창은 화면 코드에서 페어링·업무폰·오늘 통화·접근 권한 창보다 먼저 그려져 그 창들에 덮이므로 순서는 접근 권한 → 오늘 통화 → 업무폰 → 페어링 → 한 바퀴 끝 → 방문접수 → 통화 창 → 상세 패널이다(0.9.3 은 한 바퀴 끝 창을 맨 위에 뒀다. 이 창이 맨 위로 뽑힐 때 공용 창이 스스로 Esc 를 받는 점은 그대로). 시험이 그리는 순서(`{roundSnap && (` 포함)와 이 순서를 대조한다. ② 결번 단추가 막힌 `DEAD_NUMBER_ARM_MS`(1.5초) 동안에만 `title` 과 `aria-describedby`(화면에 안 보이는 안내 글, `DEAD_NUMBER_WAIT_REASON` = 「번호가 막 바뀌어 잠시 뒤 누를 수 있습니다」)가 붙고 풀리면 사라진다 — 통화 칸·통화 창·상태 띠가 같은 부품(`DeadNumberAction`)이라 세 곳이 같다. ③ 시험 보강: 같은 시도에서 `view` 객체만 새로 와도 다시 막히지 않음·2초 폴링이 몇 번 지난 뒤에도 단추와 안내가 맞음·실패가 연달아도 두 번째 실패 줄이 첫 실패의 지우기 타이머에 지워지지 않음.
- **오늘 방문접수 전환 카드(0.9.6, NO.927)**: 1차 DB 오토콜 화면의 「오늘 방문접수 전환」 카드는 서버가 상태 `today.totals.visits` 에 실어 준 수(통화 결과·「방문접수」 단추·ERP 대신 입력을 업체마다 한 번)를 그대로 보인다(`todayVisitCount`). 옛 서버는 이 칸을 안 보내므로 예전처럼 `today.rows` 의 「방문접수」 줄 수로 센다(숫자가 아니거나 NaN·Infinity 여도 같다). 「방문접수」 단추로 저장한 직후에는 목록과 함께 상태도 바로 새로 읽어 카드가 곧바로 바뀐다. 앱은 따로 할 일이 없다 — 상태를 그대로 넘기는 앱 길(프록시)이 `today.totals` 칸을 거르지 않으면 된다.
- **콜 통계 출처 딱지(0.9.7, NO.924)**: 콜 통계 응답에 `includesWedly: true` 가 오면(컨설턴트 앱 최고 관리자 — ERP 1차 DB 오토콜을 쓰는 WEDLY 직원 통화가 함께 실림) 담당자별 표 이름 뒤에 「리플로」/「WEDLY」 딱지(`source`)를, 담당자 고르기에 「이름 · WEDLY」를 보이고 고르기 순서를 리플로 → WEDLY → 이름순으로 둔다. `includesWedly` 가 없거나 false 면(리플로 일반 계정·ERP 「오토콜 대상」 탭·옛 서버) 지금 화면과 똑같다. 앱은 따로 할 일이 없다 — 통계를 그대로 넘기는 앱 길(프록시)이 `includesWedly`·`source` 칸을 거르지 않으면 된다.
- **통화 창의 「■ 오토콜 멈춤」(0.9.8, NO.940)**: 1차 DB 오토콜 화면의 통화 창(`PrimaryResultModal`)은 화면 전체를 덮어 아래 막대의 「오토콜 멈춤」을 누를 수 없었다. 그래서 전화가 기계음(자동 응답·음성 사서함)으로 넘어가 「통화 연결됨」이 되면 창에 끊을 단추가 하나도 없었다. 이제 통화 단계(거는 중·울림·받음)의 통화 창 맨 위에 옛 통화 칸(NO.799)과 같은 「■ 오토콜 멈춤」이 칸 폭 그대로 뜨고, 누르면 막대와 같은 멈춤 요청(`endpoints.engineStop`)이 간다(보내는 중에는 「■ 멈추는 중…」으로 막힌다). 단추는 막대가 「멈춤」일 때만 뜨고, 이 화면에서 멈춘 뒤 폰이 아직 끊지 않은 사이에는 숨어 멈춤이 두 번 가지 않는다. 머리 줄 바로 아래 스크롤 칸 밖에 있어 본문을 내려도 그 자리에 남는다. 받은 통화면 서버가 폰에 그 통화를 끊게 하고, 받기 전이면 폰이 발신을 거둔다. 결과 단계·직접 방문접수 창에는 없고, 결번 단추와는 업체 정보 표를 사이에 두고 떨어져 있다. `PrimaryResultModal` 에 선택 칸 `onStopAutocall`·`stopping` 이 늘었다(안 주면 예전 그대로). 앱은 따로 할 일이 없다.
- **「통화 녹음」 카드(0.9.9, NO.943)**: ERP 1차 DB 관리 › 오토콜에만 있던 「통화 녹음」 카드(그날 끝난 통화 표·재생·내려받기·업체/번호 찾기·담당/결과 거르기)를 `@wedly/autocall-shared/primary-target` 의 `CallRecordingsCard` 로 옮겼다. 일루아 「1차 DB 오토콜」 화면도 같은 카드로 리플로 직원 통화 녹음을 듣는다. 앱은 `<CallRecordingsCard endpoints={…} Select={CustomSelect} />` 를 그린다 — 주소 묶음은 `ERP_CALL_RECORDING_ENDPOINTS`(ERP 안쪽 `/api/autocall/recordings`)·`APP_CALL_RECORDING_ENDPOINTS`(일루아 연결 통로 `/api/primary-autocall/recordings`)이고 모듈 맨 위 상수로 넘긴다. 누가 어떤 통화를 보는지(직원=본인, 관리자=전체)는 그 주소의 서버가 정한다. 녹음 칸 `CallRecordingCell` 은 `audioUrl` 함수를 받는다. 녹음 상태 글자·찾기 글자 수·목록 형은 서버도 쓰도록 `@wedly/autocall-shared/rules` 에서 내보낸다(`CALL_RECORDING_STATE_LABEL`·`cleanRecordingSearch`·`CallRecordingList` 등). 고르기 칸 계약 `AutocallSelectProps` 에 선택 칸 `aria-label`·`controlClassName` 이 늘었다(모르는 앱 칸은 버려도 된다 — 카드는 `id` 와 숨긴 이름표도 붙인다). 기존 화면은 따로 할 일이 없다.
- **리뷰 지적 정비(0.9.10)**: ① 직원 내 필터·직원별 필터 저장 시 값을 덜 채운 조건이 있으면 말없이 빼고 창을 닫지 않고 저장을 막으며 경고 글(`INCOMPLETE_FILTER_ERROR`)을 보인다(`SettingsCard.tsx`). ② 창이 닫히며 초점을 돌려준 단추(예: 「내 필터 저장」에서 Enter 를 누른 채 창이 닫혀 초점이 돌아온 「오토콜 시작」)에도 같은 보호(되풀이·`SETTLE_MS` 0.5초, `blur` 시 해제)를 붙여 의도하지 않은 시작을 막는다(`use-dialog-focus.ts`). ③ 막대 안내 글의 `aria-live="polite"` 칸을 빈 상태에서도 `sr-only` 로 유지해 안내 글이 생길 때 화면 낭독기가 변화를 놓치지 않게 했다(`AutocallBar.tsx`). ④ README 의 `allToday` 설명을 `src/rules/types.ts` 에 맞춰 바로잡고, `renderSettings` 화면(ERP)에서 「내 필터 0개」를 보이는 회귀 시험을 더했다. 앱은 따로 할 일이 없다.
- **리뷰 지적 정비(0.9.11)**: ① 관리자 설정 창(`SettingsCard`)의 「오토콜 대상 조건」 저장도 직원 필터(`FilterEditor`)와 같게 값을 덜 채운 조건이 있으면 말없이 빼지 않고 저장을 막으며 경고 글(`INCOMPLETE_FILTER_ERROR`)을 보인다. ② 한 바퀴 끝 알림 창 초점 복귀 시험(`AutocallWorkspace.round-done.test.tsx`)에서 jsdom 이 Enter keydown 을 click 으로 바꾸지 않아 헛돌 수 있던 시작 요청 0건 단언을 `defaultPrevented` 단언과 구분해 정리했다. 앱은 따로 할 일이 없다.
- **통화 공백에서 점심·쉬는 시간 빼기·업무폰 칸 계약(0.9.12, NO.967)**: 콜 통계의 「다음 통화 대기」「가장 긴 공백」에서 뺄 매일 쉬는 구간을 `@wedly/autocall-shared/rules` 의 `CALL_GAP_BREAKS_KST`(점심 12:00~13:00·쉬는 시간 15:00~15:20, 서울 시각) 한 곳에 두고, 두 통화 사이 공백에서 이 구간과 휴가 등 추가 구간(`extra`)이 겹친 만큼 빼는 `effectiveGapSec(앞 통화 끝, 다음 통화 시작, extra)` 를 내보낸다(겹친 시간은 한 번만 뺀다). ERP 「업무폰 통화」 표와 1차 DB 콜 통계(ERP·일루아)를 계산하는 ERP 서버가 이 함수를 쓴다. 콜 통계 형 `PrimaryCallStatRow` 에 선택 칸 `leave`(그날 휴가 표시)·`workPhone`(`PrimaryWorkPhoneCounts` — 받은 전화·부재중·거절·직접 건 전화 수와 시간), `summary.workPhone` 이 늘었다. 옛 서버 응답에는 없다. 화면 `PrimaryCallStatsPanel` 표는 18칸이 된다 — 첫 통화 뒤 「마지막 통화」, 방문접수 뒤 「받은 전화」(아래 줄 통화 시간)·「부재중」·「거절」·「직접 건 전화」(아래 줄 통화 시간)·「휴가」. 칸이 없는 옛 응답·업무폰 기록이 없는 사람은 「-」. 요약에 `summary.workPhone` 이 있을 때만 「업무폰 받은 전화」 카드가 붙는다. 앱은 따로 할 일이 없다(값은 ERP 서버가 내려 준다).
- **「기계 응답」 결과·콜 통계 기계 응답 칸·녹음 결과 고치기(0.9.14, NO.975)**: ① 통화 결과에 「기계 응답」(음성 사서함·자동 응답)이 늘었다 — `@wedly/autocall-shared/rules` 의 `AUTOCALL_MACHINE_RESULT`(「기계 응답」)이고 `AUTOCALL_STAFF_RESULTS` 맨 뒤(결번 다음)에 붙어 결과 고르기 단추가 일곱에서 여덟이 된다(서버가 받는 결과 `AUTOCALL_ACCEPTED_RESULTS` 도 따라간다). 결과 딱지 색 `resultBadgeVariant("기계 응답")` 은 `"purple"`. ② 녹음 목록에서 고칠 수 있는 결과 `AUTOCALL_EDITABLE_RESULTS`(가망·재통화·보류·관심 없음·기계 응답)와 판정 `isEditableResult` 를 내보낸다 — 방문접수·수신거부·결번·부재·방문예정은 다른 곳에 영향을 줘서 뺐다. ③ 콜 통계 형에 선택 칸이 늘었다 — 줄 `PrimaryCallStatRow.machineCalls`·`machineSec`, 요약 `summary.machineCalls`·`machineSec`, 영업자별 `PrimaryCallStatsData.machineByStaff`(`PrimaryMachineByStaff`: userId·name·source("replo"|"wedly")·calls·machineCalls·machineSec·machineRate). 화면 `PrimaryCallStatsPanel` 은 요약에 「기계 응답」 카드(실제 전화 받은 수 다음, 「N건」·「허비 시간 X · 발신 대비 Y%」)를 더하고, 총 전화 건 수 카드 아래 글을 「실제 연결 N · 미연결(부재·거절) N · 기계 응답 N」으로 바꾸며, 날짜별 표에 미연결 다음 「기계 응답」「기계 응답 허비 시간」 두 칸을 더해 20칸이 되고(최소 폭 1600px, ⑦ 이후 「실근무 시간」까지 21칸), 날짜 표 아래에 「영업자별 기계 응답 현황」 표(영업자·출처·총 발신·기계 응답·허비 시간·비율)를 그린다. `machineByStaff` 가 빈 배열이면 표 대신 「고른 기간에 기계 응답이 없습니다.」 한 줄, 없으면(옛 서버) 그리지 않는다. 요약에 `machineCalls` 가 없는 옛 응답은 카드를 그리지 않고 표 두 칸은 「-」다. 미연결은 화면이 다시 계산하지 않고 서버 값(`notConnected`)을 그대로 쓴다. ④ 「오늘 기록」 창(`AutocallDialogs`)의 오늘 요약 한 줄 끝에, `today.totals.machine`(선택 칸)이 0보다 클 때만 「· 기계 응답 N」이 붙는다. ⑤ 「통화 녹음」 카드 — 줄 `CallRecordingRow.editable?`(서버가 이 줄 결과를 고쳐도 된다고 한 줄)이 참이고 주소 묶음에 `result` 가 있을 때만 결과 옆에 「수정」 단추가 뜬다. 누르면 그 칸이 고르기 칸(`AUTOCALL_EDITABLE_RESULTS`)+「저장」「취소」로 바뀌고(한 번에 한 줄), 저장은 `endpoints.result(attemptId)` 로 `PATCH {result}` 를 보낸다. 주소는 ERP `/api/autocall/recordings/<번호>`, 일루아 `/api/primary-autocall/recordings/<번호>`(번호는 `encodeURIComponent`). 성공 응답은 `{success:true,data:{attemptId,result,previous,changed}}`, 실패는 `{success:false,error:{code,message}}` 이며 실패 글은 그 칸 아래에 보인다. 같은 값이면 요청 없이 닫고, 성공하면 지금 거르기 조건 그대로 목록을 다시 읽으며(카드가 펼쳐 있을 때만), 15초 다시 읽기 중에도 고치던 칸은 남는다. 저장에 성공하면 창(window)에 `wedly:autocall-result-edited` 이벤트(`{attemptId,result}`, 모듈 `src/screen/result-edited.ts`)를 보내고, 같은 화면의 콜 통계판(`PrimaryCallStatsPanel`, 숨긴 탭이어도)·1차 DB 오토콜 화면(엔진 상태·목록)·오토콜 바(`use-autocall` 상태)가 받아 바로 다시 읽는다 — 녹음 카드가 오토콜 화면 밖 형제로 그려져도 앱이 콜백을 잇지 않아도 된다. ⑥ 1차 DB 오토콜 화면 「오늘 통화 시도」 카드 아래 글(`buildSummarySubtitles`)도 `today.totals.machine` 이 0보다 클 때만 끝에 「· 기계 응답 N건」을 붙이고, 콜 통계 바닥글의 전화 건 시간 식은 기계 응답 칸이 있는 응답에서 「울린 시간 + 실제 통화 시간 + 기계 응답 연결 시간」으로 적는다. ⑦ 콜 통계 「시간당」 값(같은 0.9.14 추가 요청) — `@wedly/autocall-shared/rules` 가 `activeWorkSec(첫 통화, 마지막 통화 끝, 휴가 구간)`(실근무 시간 초 = 점심·쉬는 시간·휴가를 뺀 값)·`computeHourlyRates`(건수 ÷ 실근무 시간(시) 소수 1자리, 실근무 `HOURLY_MIN_ACTIVE_SEC`=30분 미만이면 null)·`formatPerHour` 를 내보낸다. 콜 통계 형 선택 칸은 줄 `PrimaryCallStatRow.activeSec`(통화 없는 줄 null), 요약 `summary.hourly`(`PrimaryHourlyRates` — 줄 건수 합 ÷ 줄 실근무 시간 합이라 여러 명이면 「1명 기준」), 영업자별 `PrimaryCallStatsData.hourlyByStaff`(`PrimaryHourlyByStaff` — 기간 합산·통화 1건 이상인 사람만·서버가 시간당 전화 많은 순으로 정렬). 화면은 날짜별 표 「마지막 통화」 다음에 「실근무 시간」 칸을 더해 21칸이 되고, 「다음 통화까지 평균 대기」 다음에 「시간당 통화 (1명 기준)」 카드(연결·미연결·기계 시간당 값과 실근무 시간)를, 날짜 표 아래 「영업자별 기계 응답 현황」 위에 「영업자별 시간당 통화」 표를 그린다(빈 배열이면 「기간 안에 통화한 영업자가 없습니다」, 칸이 없는 옛 응답이면 그리지 않음). 새 칸은 모두 선택 칸이라 옛 서버 응답이 와도 화면이 깨지지 않는다. 앱이 할 일: ERP·일루아가 이 꾸러미 핀을 0.9.14 으로 올린다. 일루아는 녹음 목록 통로처럼 `PATCH /api/primary-autocall/recordings/<번호>` 를 ERP 안쪽 주소로 중계하는 길(route)을 더해야 「수정」이 동작한다(단추는 서버가 `editable` 을 내려 줄 때만 보인다). 하이브(0.8.3 핀)는 영향이 없다.
- **방문접수 주소지 고치기(0.9.15, NO.972)**: 1차 DB 오토콜 결과 창(`PrimaryResultModal`, 통화 뒤 결과·직접 방문접수 모두)에서 「방문접수」를 고르면 주소지 칸을 늘 보이고 지금 주소(업체 자료의 `businessAddress`, 없으면 `addressText`)로 미리 채운다. 직원이 고쳤고 비어 있지 않을 때만 `visitFields.주소지`로 싣는다 — 고치지 않고 저장하면 싣지 않아 서버가 지금 주소를 그대로 둔다. 서버가 주소지가 비었다고 하면(`VISIT_REQUIRED_FIELDS`) 같은 칸으로 받고(그때는 미리 채운 값도 싣는다) 빠진 칸 상자에는 주소지를 다시 그리지 않는다. 다른 결과로 바꾸면 칸이 사라지고 고친 주소도 싣지 않는다. 고친 주소를 1차 DB·통합 DB 관리·회사 정본·#협업-하이브 알림에 반영하는 일은 ERP 서버가 한다. 앱은 따로 할 일이 없다(일루아는 요청 본문을 ERP 로 그대로 넘긴다).
- **섭외 지역·시간 변경 안내 다시 짜기·결과 저장 뒤 바로 발신(0.9.13·0.9.16, NO.981)**: ① 안내 기준을 「변경 서명」으로 바꿨다 — `@wedly/autocall-shared/rules` 의 `notice-signature` 가 지역 목록과 지역별 시간 조건을 한 글자열 서명으로 만들고, 시간 조건이 없는 지역의 추가·바뀜·빠짐도 서명이 바뀌어 안내가 뜬다. ② 안내 저장소(`slack-time-notice.ts`)는 확인한 서명(서버 값 > 확인 칸이 없는 옛 서버일 때만 기기 사본 > 시간 조건이 없고 기기 사본이 없거나 지금 판과 같으면 자동 확인)과 지금 서명을 비교하고, 통화 중이면 끊긴 뒤로 미뤘다가 다음 발신 직전에 창을 연다. 통화 번호가 빈 글자여도 미룬 서명이 빈 값으로 굳지 않는다. 옛 보류 응답(`staleHolding`)은 거른다. ③ 안내 창(`SlackTimeNoticeModal`)은 폭 760px·최대 높이 88vh, 제목 「섭외 지역·시간 변경 안내」, 지역마다 「신규」「변경됨」 딱지와 「시간 제한 없음」 칩을 보이고, 바뀐 것이 0건이어도 안내하며, 바깥 누르기·ESC 로 닫히지 않는다. 제목·소제목은 글자 층(`text-wedly-section`·`text-wedly-sub`)을 따른다. 「지역·시간 안내」 단추로 언제든 다시 연다. ④ 1차 DB 오토콜 화면은 결과 저장 뒤 3초 기다림을 없애고 바로 다음 번호를 건다 — 통화가 이어지는 중이면 끊긴 직후, 확인 안 한 변경이 있으면 「확인」 뒤 바로. 부재·결번 뒤 서버·업무폰이 거는 다음 번호도 확인 전까지 보류된다(서버 `holding`). ⑤ 확인 응답 `SlackNoticeAck` 에 선택 칸 `needsArm` 이 늘었다 — 서버가 「지금 도는 실행이 확인 기록에 묶이지 않았다」고 알리면 저장소가 확인 서명으로 다시 묶는다(보내는 중·막 성공한 뒤에는 건너뛰고, 실패하면 다음 응답에 다시 보낸다). 확인 전달은 한 번에 하나만 보내 서버에 닿는 순서가 뒤집히지 않게 하고, 앞 전달이 유예 시간을 넘겨도 안 끝나면 기다리지 않는다 — 그 전달은 보내는 중으로 치지 않아 다시 묶기·보류 표시를 막지 않고, 맡아 둔 전달은 상태 조회가 멈춰도(화면을 떠나도) 유예 시간이 끝나면 저절로 나간다(일찍 깨면 남은 시간으로 다시 건다 — 시험은 `wake` 옵션으로 시계를 대신 돌린다). 보류 중에는 다시 묶지 않는다 — 서버는 보류와 다시 묶기를 함께 내리지 않고, 보류 중에는 직원의 「확인」이 서명을 보낸다. 처음 받은 응답이 보류면 시간 조건이 없어도 저절로 확인하지 않는다. 서버가 확인 칸을 내려 주면(서명이 비어 있어도) 기기에 남은 확인 사본은 확인으로도, 「신규」「변경됨」 비교 기준으로도 쓰지 않는다(사본 열쇠는 사람마다 나뉘지 않는다). 연동이 꺼지거나 다른 탭이 더 새 판을 확인하면 맡아 둔 옛 확인 전달은 보내지 않고 버린다. 옛 서버 응답에는 칸이 없어 아무 일도 하지 않는다. 앱이 할 일: ERP 서버가 상태 조회 응답(`primary.slackNoticeAck`)에 `needsArm` 을 내려 주고, ERP·일루아가 핀을 0.9.16 로 올린다. 일루아는 상태 응답을 그대로 중계한다. 하이브(0.8.3 핀)는 1차 DB 오토콜·섭외 지역 안내를 쓰지 않아 영향이 없다.
- **안 받은 통화 울린 시간·끝난 이유·총 발신 시간(0.9.17, NO.989)**: ① `@wedly/autocall-shared/rules` 가 끝난 이유 규칙을 내보낸다 — `AUTOCALL_END_REASONS`(no-answer·busy·rejected·hangup·failed·staff-stop·incoming·lost)·짧은 이름 `END_REASON_SHORT_LABEL`(부재·통화 중·거절·직접 끊음·연결 실패·멈춤·다른 전화 옴·소식 끊김)·긴 이름 `END_REASON_LABEL`·차례 `END_REASON_ORDER`·`EndReasonCounts`, 칸 글 `formatEndReasonCell(이유, 울린 초)`(「거절 · 14초 울림」, 울린 초가 0·빈 값이면 이름만, 모르는 이유·빈 이유면 「14초 울림」, 둘 다 없으면 null 이라 화면은 지금 글을 그대로 쓴다)·상세 글 `formatEndReasonDetail`(「상대 거절 · 14초 울림」, 모르는 이유면 「이유 기록 없음 · 14초 울림」)·받은 통화 울림 `formatAnsweredRing`(「12초 울린 뒤 받음」)·이유별 건수 한 줄 `formatReasonSplit`(「부재 18 · 거절 7」, 건수는 「1,200」처럼 쉼표, 0건은 빼고 많은 순·기록 없음(`END_REASON_UNKNOWN`)은 맨 뒤, 빈 값이면 빈 글)·합 `sumReasonCounts`·거르기 값 `endReasonFilterValue`/`parseEndReasonFilter`(`end:<이유>`, 앞머리 `END_REASON_FILTER_PREFIX`)·거르기 이름 `endReasonFilterLabel`(「끝난 이유 · 상대 거절」)·총 발신 초 `dialSecOf(울린 초, 통화 초)`. ② 「통화 녹음」 카드 — 줄 `CallRecordingRow.ringSec?`·`endReason?` 이 있으면 안 받은 통화(통화 시간 0초이면서 녹음 칸 상태가 「연결 안 됨」이거나 서버가 끝난 이유를 실은 줄)의 「통화 시간」 칸에 `formatEndReasonCell` 글을 보이고, 받은 통화는 통화 시간 그대로(받자마자 끊긴 0초 통화도 「0초」) 두고 울린 시간을 title 로 단다. 목록 `CallRecordingList.endReasons?`(이유별 건수)가 있으면 결과 거르기에 「끝난 이유 · <이름> · N건」(건수 쉼표) 항목이 늘고 고르면 주소에 `result=end:<이유>` 가 실린다. 칸이 없는 옛 서버 응답은 지금처럼 「0초」다. ③ 콜 통계 — 「전화 건 시간」 이름이 「총 발신 시간」으로 바뀌고(카드·표·바닥글), 값은 새 선택 칸 `dialSec`(요약·줄)을 먼저 쓰고 없으면 `totalSec` 다. 요약 `summary.notConnectedByReason` 이 있으면 「총 전화 건 수」 카드 아래에 「미연결 내역: …」 한 줄, 줄 `notConnectedByReason` 이 있으면 표 미연결 칸에 title 이 붙는다. ④ 1차 DB 오토콜 화면 「오늘 통화 시도」 카드 — `today.totals.dialSec`·`notConnectedByReason`(선택 칸)이 있으면 `buildSummarySubtitles().attemptsDetail` 로 「총 발신 시간 30분 50초 · 미연결 부재 18 · 거절 7」 둘째 줄을 그린다(1시간이 넘으면 「2시간 2분」). 새 칸은 모두 선택 칸이라 옛 서버 응답이 와도 화면이 깨지지 않는다. 앱이 할 일: ERP 가 녹음 목록·콜 통계·오토콜 상태 응답에 새 칸을 싣고 핀을 0.9.17 로 올린다. 일루아는 핀만 올린다(녹음 목록 거르기는 `result` 값을 그대로 중계한다). 하이브(0.8.3 핀)는 영향이 없다.
- **영업자별 시간당 통화 표 칸 순서·「성과」 탭 공용화(0.9.18, 2026-12-16 대표님 지시)**: ① 콜 통계 「영업자별 시간당 통화」 표 칸을 대표님 지시 순서로 바꿨다 — 영업자(이름 뒤 리플로·WEDLY 딱지) > 방문 접수 수 > 첫 통화 > 마지막 통화 > 실 근무 시간 > 전화 건 수 > 실제 연결 수 > 시간당 전화 수 > 시간당 실제 연결 수 > 연결률 > 전화 건 시간 > 실제 통화 시간 > 1콜당 평균 통화 시간 > 다음 통화 대기 시간(따로 있던 「출처」 칸은 이름 딱지로 옮기고, 시간당 미연결·시간당 기계 응답 칸은 뺐다). 줄은 방문 접수 수 많은 순(같으면 서버가 보낸 순서). 칸 이름·줄 순서·칸 글자는 `@wedly/autocall-shared/primary-target` 의 `HOURLY_BY_STAFF_COLUMNS`·`sortHourlyByVisits`·`hourlyByStaffCells`·`formatHourlyClock`(`src/primary-target/hourly-by-staff-view.ts`)이 한 곳에서 정한다 — ERP 「리플로 콜 통계」 창·ERP 슬랙 보고도 같은 함수를 쓴다. 서버(슬랙 보고처럼 화면 부품이 필요 없는 곳)는 React 화면이 섞이지 않은 경로 `@wedly/autocall-shared/primary-target/hourly` 로 같은 함수를 가져온다. 형 `PrimaryHourlyByStaff` 에 선택 칸 `visitCount`·`firstCallAt`·`lastCallAt`·`totalSec`·`talkSec`·`avgTalkSec`·`avgGapSec` 가 늘었다(옛 서버 응답이면 그 칸은 「-」). 첫 통화·마지막 통화는 하루만 고르면 「09:12」, 여러 날이면 「12/15 09:12」. ② ERP 1차 DB 「성과」 탭(NO.965) 화면을 새 경로 `@wedly/autocall-shared/performance` 로 옮겼다(`src/performance/*` — `PrimaryPerformanceTab`·`PerformanceBoard` 와 집계 함수). 서버가 쓰는 줄 모양만 필요하면 화면 부품이 없는 `@wedly/autocall-shared/performance/types` 를 가져온다. 앱마다 다른 것은 값으로 받는다: `endpoint`(자료 주소 — 응답 `{ success:true, data: VisitPerformanceData }`, ERP `/api/primary-db/performance`, 일루아 `/api/primary-autocall/performance`), `Select`(영업자 고르기 칸, 없으면 기본 `<select>`), `renderDrawer`(업체 줄을 누르면 열 진행 기록 창 — ERP 만 준다. 안 주면 업체 줄은 눌리지 않는 읽기 전용), `refreshKey`(바뀌면 화면은 두고 숫자만 다시 읽기). 앱이 할 일: ERP·일루아가 핀을 0.9.18 로 올린다. ERP 는 성과 탭 화면 파일을 지우고 이 경로를 감싼다. 일루아는 최고 관리자에게만 「성과」 탭을 보이고 `/api/primary-autocall/performance` 를 ERP `/api/external/primary-autocall/performance`(최고 관리자만 통과)로 중계한다. 하이브(0.8.3 핀)는 영향이 없다.
- **통화 창 「고객 지역」·「방문 가능 시간」(0.9.19, NO.998)**: 1차 DB 오토콜 통화 창(`PrimaryResultModal` 의 attempt, ERP 「오토콜 대상」 탭·컨설턴트 앱 「1차 DB 오토콜」 공용)이 통화하는 업체의 사업장 주소로 판정한 「고객 지역」과 그 지역 활성 섭외 요청의 「방문 가능 시간」(날짜·허용·제외 시간)을 안내 창을 열지 않고 바로 보인다. 지역 줄은 업체 표의 「주소」 바로 다음, 방문 가능 시간은 표 아래 구역(`data-call-visit-times`)이고 통화 중·결과 단계 모두 보이며 직접 방문접수 창에는 넣지 않는다. 화면(`PrimaryAutocallScreen`)이 통화 창 업체 주소로 같은 검사 통로(`endpoints.scheduleCheck`)를 묻고(`useCallVisitTimes` — 안내 목록 판이 바뀌면 다시 묻고, 실패하면 3초 뒤 한 번만 다시 묻는다), 맞는 요청 id 를 지금 안내 목록(`timeNoticeView.schedule`)에서 찾아 가장 이른 날짜순으로 놓는다(`buildCallVisitTimesView`, 날짜 없는 요청은 뒤). 주소가 비었거나 지역을 못 읽으면 「주소 확인 필요」(지역 줄은 빨간 글자), 요청이 없으면 「이 지역은 정해진 방문 시간 요청이 없습니다」, 지역 연동이 꺼져 안내 목록이 없어도 지역 줄과 이 문구는 보인다. 날짜·허용·제외 칩은 안내 창과 같은 부품 `NoticeTimeChips` 를 쓴다(안내 창 화면은 그대로). `ScheduleCheckResult.region` 과 새 형 `CustomerVisitTimesAnswer`, 함수 `fetchCustomerVisitTimes`·`fetchCustomerVisitTimesWithRetry` 가 늘었다. 앱이 할 일: ERP 검사 통로(`/schedule-check`)가 응답 `data.region`(「경기 이천시」 꼴 글자, 판정 불가면 null)을 내려 주고 ERP·일루아가 핀을 0.9.19 로 올린다. 옛 ERP 는 `region` 칸이 없어 지역 줄 없이 방문 가능 시간만 보인다. 하이브(0.8.3 핀)는 영향이 없다.
- **영업자별 시간당 통화 표 칸 끌어서 순서 바꾸기(0.9.20, 2026-12-16 대표님 요청 「컬럼 위치를 드래그앤드롭으로 수정 · 수정하면 전체에 반영」)**: ① 콜 통계 「영업자별 시간당 통화」 표의 칸 제목을 끌어 놓아 순서를 바꾼다. 바꾼 순서는 앱이 넘긴 주소 한 곳(ERP DB)에 저장돼 ERP 「오토콜 대상」 탭·일루아 「1차 DB 오토콜」·ERP 「리플로 콜 통계」 창·ERP 슬랙 보고가 모두 같은 순서를 쓴다. 「영업자」 칸은 맨 앞에 고정이고 나머지 13칸(`HOURLY_BY_STAFF_COLUMNS`)만 끈다. 옮기는 규칙: 오른쪽으로 끌면 놓은 칸 바로 뒤, 왼쪽으로 끌면 놓은 칸 바로 앞에 들어간다(같은 칸에 놓으면 그대로). 굵은 글씨는 자리가 아니라 칸 이름을 따른다(방문 접수 수 = 굵게+강조색, 시간당 전화 수 = 굵게 — `hourlyColumnEmphasis`). ② 화면 `PrimaryCallStatsPanel` 에 선택 입력값 `colOrderUrl` 이 늘었다 — 화면(`PrimaryAutocallScreen`)이 `endpoints.statsColOrder` 를 넘긴다. 주소가 없으면 지금 화면과 똑같고(기본 순서·끌 수 없음·통로를 부르지 않음), 있으면 화면을 열 때 GET 을 한 번만 부른다(기간을 바꿔 통계를 다시 읽어도 다시 부르지 않는다). 읽기에 실패하면 기본 순서·끌 수 없음으로 표는 그대로 보인다. 통로 약속: GET `{ success, data: { colOrder, version, canEdit } }`(저장된 순서가 없으면 `colOrder: null`·`version: 0`), PUT `{ colOrder, baseVersion }` → 200 `{ success, data: { colOrder, version } }` · 409 `{ success:false, error, data: { colOrder, version } }`(다른 사람이 먼저 바꿈 — 최신 순서) · 403(바꿀 권한 없음). ③ 바꿀 수 있는 사람(`canEdit`)에게만 안내 글(`HOURLY_COL_ORDER_HINT`)이 보이고 칸 제목이 끌린다. 끌어 놓으면 화면 순서를 바로 바꾸고 저장하며, 저장하는 동안에는 다시 끌 수 없다(같은 칸에 놓거나 순서가 그대로면 저장하지 않는다). 저장하면 서버가 정리한 순서·새 세대로 맞추고 「칸 순서를 저장했습니다…」, 409 면 최신 순서·세대로 맞추고 「다른 사람이 먼저 칸 순서를 바꿨습니다…」, 403 이면 바꾸기 전 순서로 되돌리고 서버 글을 알린 뒤 끌기를 잠그고 안내 글을 숨기며, 그 밖의 실패·끊김은 바꾸기 전 순서로 되돌리고 「칸 순서를 저장하지 못했습니다.」(구역 안 `role="status"` 칸에 알린다). ④ 새 이름 — 순수 함수(`@wedly/autocall-shared/primary-target/hourly` 에서도 가져온다, React 없음): `DEFAULT_HOURLY_COL_ORDER`·`HOURLY_COL_ORDER_MAX_ITEMS`(50)·`sanitizeHourlyColOrder`(모르는 값·「영업자」·중복을 버리고 빠진 칸은 기본 순서의 바로 앞 칸 뒤에 끼워 늘 13칸)·`sameHourlyColOrder`·`moveHourlyColumn`·`hourlyCellsInOrder`·`hourlyColumnEmphasis`·`parseHourlyColOrderGet`·`readHourlyColOrderPutBody`(서버가 PUT 몸통을 읽는다 — 배열이 아니거나 50개를 넘으면 「칸 순서 형식이 올바르지 않습니다.」, 세대가 0 이상 정수가 아니면 「칸 순서 세대 값이 올바르지 않습니다.」)·`interpretHourlyColOrderPut`·문구 `HOURLY_COL_ORDER_HINT`·`HOURLY_COL_ORDER_SAVED_MESSAGE`·`HOURLY_COL_ORDER_CONFLICT_MESSAGE`·`HOURLY_COL_ORDER_SAVE_FAILED_MESSAGE`·형 `HourlyColumn`. 화면 연결 장치 `useHourlyColOrder(url, { tone })`(`@wedly/autocall-shared/primary-target`, 진한 파랑 머리 줄이면 `tone: "dark"` — 놓을 자리 선이 흰색)는 지금 순서·`canEdit`·`draggable`·`status`·칸마다 머리 칸 속성 `headProps(칸 이름)` 을 돌려준다. 주소 묶음 `PrimaryTargetEndpoints` 에 선택 칸 `statsColOrder`(일루아 상수 `APP_PRIMARY_TARGET_ENDPOINTS.statsColOrder` = `/api/primary-autocall/stats/col-order`)가 늘었다. 앱이 할 일: ERP — GET·PUT 두 통로를 만들어 순서·세대를 DB 에 저장하고(PUT 은 `baseVersion` 이 다르면 409, 권한이 없으면 403, 몸통은 `readHourlyColOrderPutBody` 로 읽는다), ERP 가 넘기는 주소 묶음에 `statsColOrder` 를 더하고, 「리플로 콜 통계」 창은 `useHourlyColOrder(주소, { tone: "dark" })` 로 같은 순서를 그리며, 슬랙 보고는 저장된 순서를 `sanitizeHourlyColOrder`·`hourlyCellsInOrder` 로 적용하고, 핀을 0.9.20 으로 올린다. 일루아 — 중계 통로 `/api/primary-autocall/stats/col-order` 의 GET·PUT 을 ERP 바깥 통로 `/api/external/primary-autocall/stats/col-order`(바꾸기는 최고 관리자만)로 그대로 넘기고(상태 코드·몸통 그대로) 핀을 0.9.20 으로 올린다. 하이브(0.8.3 핀)는 영향이 없다.
- **「성과」 탭 계약은 계약일 기준(0.9.21, NO.1001)**: 기간(이번 달·지난달·최근 4주)을 고르면 방문접수·조회는 방문접수일, 계약 숫자(계약 수·자금조달·기업인증·영업자별 계약·주별 계약)는 계약일로 따로 거른다 — 계약일이 기간 안이면 방문접수일이 기간 밖인 업체도 센다. 「전체」는 지금과 같다. 줄 모양 `VisitPerformanceRow` 에 선택 칸 `contractDay`(한국 날짜 「YYYY-MM-DD」, 모르면 빈 글자)가 늘었다. 꼴만 맞고 달력에 없는 날(「2026-13-01」·「2026-02-30」)은 계약일·방문접수일 모두 날짜 없음으로 본다(표에는 「—」). 계약일을 모르는 계약은 기간을 고르면 빠지고 안내 줄(`data-perf-note="contract-basis"`)에 「계약일 없는 계약 N건은 기간 집계에서 뺐습니다(「전체」에서는 셉니다).」로 알린다. 계약율 = 이 기간 계약 수 ÷ 이 기간 방문접수 수라 100%를 넘을 수 있다(막대 폭은 100%에서 자른다). 주별 차트는 계약을 계약일이 든 주(월요일 시작)에 찍고(계약일을 모르는 계약은 「전체」에서만 오므로 방문접수일 주에 찍어 카드 계약 수와 주별 합이 같다. 계약일·방문접수일이 둘 다 없거나 달력에 없는 계약만 어느 주에도 들지 않아 그때는 카드가 주별 합보다 크다), 방문접수가 0건인 주는 조회율 점·값을 그리지 않고 조회율 선이 건너뛴다. 업체 표의 계약·자금조달·기업인증 거르기는 계약일로 거른 줄을 계약일 내림차순으로 보이고, 표 맨 끝에 「계약일」 열이 늘었다. 영업자별 막대는 넓은 것부터 뒤에 그려 계약이 방문접수보다 많아도 방문접수·조회 막대가 가려지지 않는다(막대마다 `data-bar`. 「전체」도 숫자·폭은 같고, 계약이 조회보다 많은 영업자만 예전엔 가려지던 조회 막대가 이제 보인다). 도구줄 이름표는 「기간」, 오른쪽 글은 「… · 방문접수·조회는 방문접수일, 계약은 계약일 기준」. 새 함수 `dayInPeriod`·`inContractPeriod`·`isUndatedContract`·`computePeriodStats`·`groupByRepPeriod`·`sortByContractDayDesc`, `weeklyPoints` 셋째 인수(계약 줄)가 늘었다. 앱이 할 일: ERP 성과 통로가 줄마다 `contractDay` 를 싣고 ERP·일루아가 핀을 0.9.21 로 올린다. 칸이 없는 옛 응답은 계약일 모름으로 보아 기간 집계에서 빠진다(「전체」 주별은 예전처럼 방문접수 주). 일루아는 응답을 그대로 중계한다. 하이브(0.8.3 핀)는 영향이 없다.
- **「성과」 조회·계약 흐름 일별·주별·월별 탭(0.9.22, 2026-12-16 사용자 요청 「일별,주별,월별로 구분해서 볼 수 있게 해줘 탭으로 분류하는 방식으로」)**: 「주별 조회·계약 흐름」 차트 제목을 「조회·계약 흐름」으로 바꾸고 오른쪽에 「일별·주별·월별」 탭(`role="tablist"`, 이름 「묶는 단위」)을 둔다. 처음은 주별이라 지금 화면과 같다. 일별은 날짜, 월별은 달(1일 시작)로 같은 규칙(방문접수·조회는 방문접수일, 계약은 계약일 — 모르면 방문접수일)으로 묶고, 빈 날·빈 달은 0건으로 채우지 않는다. 오늘이 든 묶음은 「오늘·이번 주·이번 달」로 부르고 점선으로 그린다. 가로 이름표는 일별 「12/14」, 주별 「12/14 주」, 월별 「12월」(점들이 두 해에 걸치면 「25년 12월」). 설명 문구·범례·설명 풍선 제목·차트 이름도 단위에 맞춘다. 탭은 화살표·Home·End 로 옮기고, 단위를 바꾸면 열린 설명 풍선을 닫는다. 일별은 날이 쌓이면 칸이 손가락보다 좁아지므로 누르는 자리를 이웃 칸과 빈틈 없이 두고, 손가락을 옆으로 밀면 설명이 그 자리의 칸을 따라간다(위아래로 밀면 화면이 움직인다). 새 이름 `flowPoints(rows, today, contractRows, grain)`·`grainStart`·`PERF_GRAINS`·`PerfGrain`·`FlowPoint`. `weeklyPoints` 는 `flowPoints(..., "week")` 로 그대로 남는다(`WeekPoint` = `FlowPoint`, 칸 이름 `weekStart` → `start`). `WeeklyChart` 는 `grain`·`onGrain` 을 받고 `onGrain` 을 줄 때만 탭을 보인다. 앱이 할 일: ERP·일루아가 핀만 0.9.22 로 올린다(통로·응답 변경 없음). 하이브는 영향이 없다.
- **「성과」 탭 시안 맞춤(0.9.23, NO.965)**: 승인 시안과 다르던 두 가지를 맞췄다. ① 알약(기간·표 거르기)·묶는 단위 탭·「영업자 전체로」·「다시 시도」 단추에 손가락 커서를 준다. ② 성과판 글의 바탕 줄 높이를 시안과 같은 1.45로 둔다(줄 높이가 정해진 글자층은 그대로). 성과판 안의 단추가 하나라도 손가락 커서가 아니면 시험(`PrimaryPerformanceTab.test.tsx`)이 막는다. 내용 폭(1208px)은 앱 감싸개가 정한다. 앱은 따로 할 일이 없다.
- **「성과」 흐름 차트 숫자 겹침 고침(0.9.24, NO.965)**: 계약 수가 조회 수보다 많은 묶음에서 두 숫자가 겹쳐 읽을 수 없던 것을 고쳤다. 계약은 계약일로 세므로(0.9.21) 계약이 조회보다 많은 날·주·달이 생긴다. 더 높은 점의 숫자는 점 위에, 낮은 점의 숫자는 점 아래에 적는다(같으면 조회 수가 위, 계약 수가 아래 — 지금까지와 같다). 시험(`WeeklyChart.test.tsx`)이 두 숫자의 자리를 확인한다. 앱은 따로 할 일이 없다.
- **「성과」 조회·계약 흐름 — 방문접수 막대·영업일만·일별 범위·평균·시작일(0.9.25, NO.1007 대표님 요청)**: ① 아래 칸(건수)에 방문접수를 연한 막대로 넣고 조회(청록 선)·계약(굵은 강조색 선)과 숫자를 함께 적는다. 조회율은 위 칸에 면을 채운 선으로 그린다. 숫자가 겹칠 만큼 칸이 좁으면 마지막 칸부터 일정 간격으로만 적는다. ② 흐름 차트는 토·일·공휴일 기록을 세지 않는다(일별·주별·월별 모두). 일별에는 쉬는 날 칸이 없다. 카드·깔때기·도넛·영업자별·업체 표는 지금처럼 모든 날을 센다. 공휴일 표와 판정은 `@wedly/autocall-shared/holidays`(`getHoliday`·`isRedDay`·`isBusinessDay`·`HOLIDAYS_MAX_YEAR`) 한 곳이다 — ERP 알림톡 달력(`src/lib/alimtalk/holidays.ts`)도 이 파일을 다시 내보낸다. 해마다 다음 해 공휴일을 여기서 갱신한다. ③ 일별에만 「최근 7일·14일·30일·전체」 알약이 있다(영업일로 센다, 처음은 30일, 차트에만 적용 — `PERF_DAY_RANGES`·`dayRangeStart`). ④ 차트 위에 「하루·주·월 평균」(방문접수·조회·계약·조회율)을 적는다. 진행 중인 오늘·이번 주·이번 달은 빼고, 0건인 영업일 묶음은 고른 범위의 첫날부터 넣는다(`averageStart`·`flowAverage` — 자료의 첫 방문접수일보다 앞서지 않는다). 기간이나 기록을 시작한 날이 가운데를 잘라 며칠치만 든 주·달은 온전한 칸이 있으면 빼고, 없으면 그 값으로 내고 그렇다고 적는다. ⑤ 자료에 `since`(한국 날짜)가 있으면 그날부터의 방문접수·조회·계약만 세고, 그 앞 기간인 「지난달」 알약은 숨긴다. ERP 는 컨설턴트 앱 통로에서 리플로 첫 콜 날짜 2026-12-08 을 보낸다. 서버는 React 화면이 섞이지 않은 `@wedly/autocall-shared/performance/view` 로 같은 규칙을 가져다 쓴다.
- **오토콜 응대 코칭 계산·읽기 훅(0.9.27, NO.1014)**: 계약 타입·직원 순위(`rankStaff`)·반론별 우수 응대 고르기(`pickExamples`, 본인 제외)·반론 응대 모음 거르기(`filterLibrary`)·설정 검사(`parseCoachConfig`·`normalizeCoachConfig`)와 읽기 훅(`useObjectionLibrary`·`useMyCoachCalls`·`useCoachingSettings`). 오토콜 화면에는 코칭 팝업·「분석 중」·칩을 띄우지 않는다(2026-12-17 대표 결정) — 분석은 서버가 뒤에서 하고 결과는 「반론 응대 모음」 탭의 유형별 응대와 「내 통화 코칭」(최근 30일 · 반론이 나온 내 통화)에서만 본다. 모든 훅은 탭을 열 때 한 번 읽고 주기적으로 다시 읽지 않는다. `@wedly/autocall-shared/coaching` 으로 가져오고, 서버는 화면 없는 `/coaching/types`·`/coaching/view` 를 쓴다.
- **오토콜 응대 코칭 화면 부품(0.9.28, NO.1014)**: 승인 시안 v2 기준 `ObjectionLibraryTab`(유형별 응대·내 통화 코칭·구간 듣기 동시 1건 재생·`<mark>` 강조)·`CoachingSettingsTab`(비중/기간/최소 통화/앱 범위 즉시 순위 미리 계산·저장·월 분석 비용/한도 안내) 추가. `@wedly/autocall-shared/coaching` 에서 내보낸다.
- **지정 DB(업로드한 DB) 영업자 화면(0.9.36, NO.1062)**: 1차 DB 영업자 화면은 지정 DB 여부와 관계없이 두 가지가 바뀐다(승인 시안): 목록의 줄 어디를 눌러도 상세창이 열리고(줄 안의 단추·링크·입력칸을 누르거나 글자를 고르는 중이면 열지 않는다, 안내 글은 「줄을 누르면 …」), 적용 필터 카드의 본문은 좁은 화면에서도 두 칸이다. 그 밖에는 ERP 가 지정 DB 직원에게 아래 선택 칸을 주면 화면 글이 바뀌고, 안 주면(null·칸 없음) 지금 화면과 같다. `filterSummary.assignedDb`(`{ id, name, description }`) — 요약 카드의 「기준 탭」 자리가 「지정 DB <이름>」(설명은 말풍선), 불러오는 중·빈 목록 글의 「1차 DB」가 「지정 DB」, 목록·수신거부 탭·통화 창의 날짜 칸 이름이 「DB 올린 날」, 한 바퀴 끝 창의 탭 이름이 「지정 DB <이름>」이 된다. `rows[].uploadedAt` 은 그 날짜 값, 상세의 `uploadExtra`(`{ label, value }[]`)는 「업체 기본 정보」 아래 「참고 정보」 구역이다. 엔진 상태의 `primary.assignedDb`(`{ id, name }`)는 첫 목록 답이 오기 전 글과, 쓰는 DB 가 바뀐 순간 목록·수신거부 탭을 바로 다시 읽는 데 쓴다. 멈춘 까닭 `list-changed` 글이 늘었고, 결과를 적는 사이 이 까닭이 오면 저장해도 다음 번호를 걸지 않는다(「오토콜 시작」을 눌러야 새 DB 로 건다). 상세창은 열리면 초점이 창 안으로, 닫히면 누르던 자리로 간다 — 앱이 만든 창도 같게 하도록 `useDialogFocus` 를 내보낸다. 앱이 할 일: ERP·일루아가 핀만 0.9.36 으로 올린다. 하이브는 영향이 없다.
- **「관심 없음」 번호 빼기(0.9.37, NO.1068)**: 직원이 마지막으로 고른 통화 결과가 「관심 없음」인 번호를 걸 번호에서 뺀다 — 까닭 `not-interested`(「관심 없음」)가 늘었고 「빠지는 번호」에서 「수신거부」 바로 아래 줄로 보인다. 판정은 ERP 서버가 한다(누가·어느 앱에서 걸었든 회사 전체 기준, 기간 없음, 그 뒤에 부재만 있으면 그대로, 결과가 다른 값으로 바뀌면 다음 고르기부터 다시 대상). 세는 차례는 오늘 건 번호·부재 기다림·이번 바퀴보다 먼저다 — 다시 걸지 않는 번호를 「내일부터 겁니다」로 알리지 않게. 녹음 목록에서 저장된 결과를 고치면(`notifyAutocallResultEdited`) 막대가 「걸 수 있는 번호」·「빠지는 번호」도 바로 다시 센다. 앱이 할 일: 핀만 올린다. 옛 핀 앱도 걸 번호는 똑같이 빠지지만, 접기 안에 「관심 없음」 줄이 안 보이고 「빠지는 번호」 합계에서도 그 수만큼 모자란다.
- **통화 창 「방문 가능 시간」 선택형 시간표(0.9.38, NO.1059)**: 통화 결과 창에서 날짜마다 09:00~16:00 정시 칸을 4열로 그린다(허용 시간이 그 밖이면 칸을 늘린다). 초록 칸은 누르면 방문일시에 바로 들어가고, 회색(예약 어려움) 칸은 확인 창에서 「계속 진행」을 눌러야 들어간다. 방문일시는 직접 고칠 수 있고 시간표의 선택 표시가 따라 바뀐다. 시간표에 없는 일시나 확인하지 않은 회색 시간으로 저장하면 저장 전에 한 번 묻는다. 이미 확인한 일시는 저장 전 조건 검사(NO.874)에서 같은 까닭으로 다시 묻지 않고, 메모의 다른 날짜·시각은 지금처럼 묻는다. 날짜가 없거나 자유 문구로 온 요청·지역을 찾지 못한 때·불러오는 중·실패는 지금 칩과 안내를 그대로 쓴다. 판정은 순수 함수 `buildVisitSlotBoard`·`visitTimeStatus`·`visitConfirmNeeded`(`visit-time-slots.ts`, 허용 구간은 `available-times.ts` 와 같은 계산)이고, 화면은 `VisitTimeSlotGrid`·`VisitTimeLegend`·`VisitTimeConfirmModal` 이다. 앱이 할 일: ERP·일루아가 핀만 0.9.38 로 올린다. 하이브는 이 화면을 쓰지 않으므로 올리지 않는다.
- **방문 시간 확인 창을 레퍼런스에 맞춤(0.9.39, NO.1059)**: 「방문 가능 시간」 확인 창에서 ESC 를 누르면 「다시 선택」과 같다. 창만 닫히고 뒤쪽 통화 창은 그대로 남으며, 누르고 있는 ESC 도 뒤로 넘어가지 않는다. 창 뒤 배경 색·여백과 안내 줄·하단 요약·창 본문의 글자 크기를 레퍼런스 값으로 맞추고(제목은 WEDLY 글자 층 그대로), 방문일시 아래 안내 줄이 바뀌면 화면 낭독기가 읽는다. 안내 줄은 제목 줄에 붙고 첫 날짜와 17px 떨어지며, 시간·확인 창·저장·닫기 단추에 손 모양 커서가 나온다. 저장할 때 뜬 확인 창에서 「다시 선택」을 누르면 저장 단추로 돌아간다. 회색 시간을 확인한 뒤 가능한 시간을 고르면 확인이 풀려, 같은 회색 시간을 다시 누를 때 다시 묻는다. 「13:00 이후」·「15:00 이전」처럼 끝이 열린 조건이 기본 09~16시와 겹치면 열린 쪽으로는 칸을 늘리지 않는다(적힌 시각이 기본 시간 밖이면 그쪽은 늘린다 — 「08:00 이후」는 08:00 칸, 「18:00 이전」은 17:00 칸이 생긴다). 표에 없는 시간은 직접 적고 확인 창을 거쳐 접수한다. ESC 동작은 `useBlockingDialog` 의 네 번째 인자(`onEscape`)이고, 주지 않는 두 창(`HistoryMismatchModal`·`SlackTimeNoticeModal`)은 전과 같다. 앱이 할 일: ERP·일루아가 핀만 0.9.39 로 올린다. 하이브는 올리지 않는다.
- **「통화 녹음」 카드의 업무폰 통화 구분(0.9.40, NO.1069)**: 목록 줄에 선택 칸 `direction`(`"in"`·`"out"`)이 늘었다. 오토콜 밖에서 업무폰으로 받거나 직접 건 통화만 서버가 이 칸을 싣고, 카드는 업체 이름 옆에 「받은 전화」·「직접 건 전화」를 붙인다(`formatCallDirection`). 칸이 없는 줄(오토콜 통화·옛 서버)은 지금 그대로다. 앱이 할 일: ERP 만 핀을 올린다 — 컨설턴트 앱 바깥 통로는 이 통화를 내지 않으므로 일루아는 올리지 않아도 된다.
- **가능 시간이 남았는지 묻는 함수(0.9.41, NO.1067)**: `@wedly/autocall-shared/primary-target/available-times` 가 `hasAvailableTime(조건, 「M/D」 또는 null)` 을 내보낸다. 통화 창·안내 창의 「가능한 시간 없음」과 같은 계산(허용 − 제외, 분 단위)이라, ERP 가 이 값으로 그 지역 발신을 멈추면 그 표시와 실제 발신이 어긋나지 않는다. 선택형 시간표(0.9.38)는 정시 칸만 그리므로, 정시가 없는 짧은 구간(예: 16:01~17:00)만 남으면 칸은 모두 회색이어도 이 함수는 「남았다」로 답한다. React 를 끌어오지 않는 순수 모듈이라 서버에서 바로 불러도 된다. 화면 모양은 그대로다. 앱이 할 일: ERP 만 핀을 올린다 — 하이브·일루아는 올리지 않아도 된다.
- **오늘 건 번호도 처음부터 다시 걸기(0.9.42, NO.1090)**: 「1차 DB 오토콜」 화면(`PrimaryAutocallScreen`)에서 걸 번호가 0건이고 오늘 건 번호가 남아 있으면 「오토콜 시작」 자리에 「오늘 건 번호도 처음부터 다시 걸기」가 나온다. 확인 창(`AutocallRedialDialog`)이 다시 걸 번호 수를 보이고, 확인을 눌러야 `engineRound` 에 `{ includeToday: true }` 를 보낸 뒤 오토콜을 시작한다. 단추를 낼지는 서버가 목록 응답에 싣는 선택 칸 `redial`(`available`·`used`·`limit`)로만 정하므로(`canOfferRedial`), 칸이 없는 옛 서버에서는 지금 그대로다. 시작 단추가 막히면 까닭 한 줄을 단추 옆에 보인다(`startBlockedReason`). 관리자 설정에 선택 칸 `redialPerDay`(0 = 안 함)가 늘었고, 값이 있는 설정에서만 고르는 칸이 보인다. 앱이 할 일: ERP 가 먼저 핀을 올린다. 일루아는 핀을 올리고 서버 통로가 round 요청의 `includeToday` 를 ERP 로 넘긴다. 하이브는 이 화면을 쓰지 않으므로 올리지 않는다.
- **설정 창의 저장 중 키보드·열린 창의 새 값(0.9.43)**: 설정·필터를 저장하는 동안에는 조건 고르기 칸이 키보드로도 잠긴다(`inert`) — 마우스만 막으면 Tab·Enter 로 바꾼 값이 저장 결과에 덮였다. 필터 칸은 창이 열린 채 다른 곳에서 값이 바뀌어 오면, 손대지 않았을 때만 새 조건 칩으로 바꾼다. 고치던 중이면 그대로 두고 저장 때 서버가 409 로 알린다. 앱이 할 일: ERP·일루아는 핀을 올린다. 하이브는 옛 판(0.8.3)이라 올리지 않는다.
- **통화 종료 주체(0.9.44, NO.976)**: 녹음 목록 줄에 선택 칸 `endedBy`(`staff`·`customer`·`erp-stop`·`unknown`·빈 글 — 연결된 오토콜 통화만), 콜 통계 줄·요약에 선택 칸 `staffHangups` 가 늘었다. 값의 이름표와 판정(`formatEndedBy`·`isShortCall`·`isStaffHangup`)은 `rules` 에 있다. 「통화 녹음」 카드는 「종료 주체」 칸과 「영업자 선끊기만 보기」(`endedBy=staff`)를 갖고, 칸이 있는 10초 이하 통화에 「짧은 통화」를 붙인다. 콜 통계 표는 「실제 연결」 다음에 「영업자 선끊기」 칸이 늘었고, 요약 값이 있을 때만 연결 카드 한 줄과 바닥글 설명이 붙는다. 칸이 없는 옛 서버 응답은 새 칸이 「—」·「-」다. 앱이 할 일: ERP·일루아는 핀을 올린다. 일루아는 녹음 목록 통로가 `endedBy` 도 ERP 로 넘겨야 「영업자 선끊기만 보기」가 동작한다. 하이브는 올리지 않는다.
- **다 걸면 자동으로 다시 걸기(0.9.45, NO.1115)**: 관리자 설정에 선택 칸 `autoRedial`(켜기·끄기)이 늘었다. 값이 있는 설정에서만 「다 걸면 자동으로 다시 걸기」 고르는 칸이 보이고, 켜져 있으면 「하루 다시 걸기」 설명이 「오늘 건 번호만 남으면 이 횟수만큼 저절로 다시 겁니다」로 바뀐다. 새 바퀴를 여는 일은 서버(ERP)가 한다 — 공용 부품은 설정 칸만 갖는다. 1차 DB 오토콜 화면은 다 돌았는데 남은 번호가 전부 오늘 건 번호라 「처음부터 다시 걸기」로도 걸 번호가 없으면 그 까닭 한 줄(`startBlockedReason`)을 단추 옆에 보인다. 칸이 없는 옛 서버에서는 지금 그대로다. 앱이 할 일: ERP·일루아는 핀을 올린다. 일루아는 설정 PUT 통로가 `autoRedial` 을 ERP 로 넘기는지 확인한다. 하이브는 올리지 않는다.
- **기존 이력 업체 자동 제외 까닭(0.9.46, NO.1043)**: 후보에서 빠진 까닭에 `visit-refused`(방문거절·계약불가 업체)·`no-refund`(환급금 없음 업체)·`looked-up`(이미 조회한 업체)이 늘었다. 「다른 담당·하이브 업체」 바로 뒤에 이 차례로 세고 보인다. 판정은 서버(ERP)가 한다 — 공용 부품은 까닭 이름과 차례만 갖고, 목록 아래 「빠진 까닭」과 지역 창 까닭 줄은 저절로 따라온다. 새 까닭을 모르는 옛 서버에서는 지금 그대로다. 앱이 할 일: ERP 가 먼저 핀을 올리고 일루아가 따라 올린다. 하이브는 올리지 않는다.
- **걸지 않는 조건은 막대에 적지 않음(0.9.47)**: 줄 모드에서 `entryFilter` 도 `renderSettings` 도 안 준 화면은 화면의 줄을 그대로 건다. 그런데 막대에는 그 직원이 다른 화면(1차 DB)에서 쓰는 「대상 조건 N개」·「내 필터 N개」가 붙어 조건이 걸린 것처럼 보였다. 이제 이런 화면은 막대와 한 바퀴 끝 알림 창에 목록 이름만 적고 필터 칩도 그리지 않는다. 걸 줄이 0개일 때도 「대상 조건에 맞는 DB가 없습니다」라고 하지 않는다. 걸 줄을 고르는 규칙은 바뀌지 않았다. 목록 모드와 `entryFilter`·`renderSettings` 를 주는 화면은 지금 그대로다. 같은 판에 선택 전달값 `stateScreen` 이 늘었다 — 주면 상태를 읽는 주소에 화면 이름이 붙어(`/api/autocall/state?screen=…`) 서버가 그 화면의 규칙(끊는 시간·거는 시간대)을 싣는다. 안 주면 주소가 지금과 같다. 화면이 떠 있는 동안 이 값을 바꾸면 새 답이 올 때까지 앞 화면의 규칙이 남으므로, 화면을 바꿀 때는 `key` 를 달리해 새로 띄운다. 앱이 할 일: ERP 가 핀을 올리고 통합 DB 의 「정책자금 리포트 문의 DB」 탭에 `stateScreen` 을 준다. 하이브·일루아는 올리지 않아도 된다.
- **온라인 DB 매체 표시(0.9.48)**: 1차 DB 오토콜 줄과 응답의 `next` 에 선택 칸 `online`(`{ channel: "web" | "meta", media }`, 온라인이 아니면 `null`, 옛 서버에는 없다)이 늘었다. 있으면 통화 창에 「온라인 DB · 매체」 카드가, 통화 띠·목록 상호명 아래·상세 창 머리에 「온라인 · 매체」 칩이 보인다. `AutocallWorkspace` 에는 선택 전달값 `renderEntryNote` 가 늘었다 — 통화 칸의 업체 이름·번호 아래에 앱이 준 내용을 그리고, 안 주면 지금과 같다. 부품(`OnlineSourceCard`·`OnlineSourceBadge`)과 문구 함수는 루트와 `primary-target` 에서 내보낸다. 앱이 할 일: ERP 가 응답에 `online` 을 싣고 핀을 올린다. 하이브·일루아는 올리지 않아도 된다.
- **온라인 DB 문구 하나로(0.9.51)**: 네이버·인스타그램·메타 어디로 들어와도 고객이 먼저 문의한 업체라, 카드 제목과 칩은 「온라인 DB」, 카드 설명은 「고객이 먼저 상담 문의를 남긴 곳입니다. 온라인 DB용 스크립트로 통화하세요.」 하나만 쓴다. 매체 이름과 신청 통로는 화면에 적지 않는다(`online` 값의 모양은 그대로다). 문구 함수 넷(`onlineMediaName`·`onlineBadgeText`·`onlineCardTitle`·`onlineCardDescription`)을 없애고 상수 `ONLINE_DB_LABEL`·`ONLINE_DB_GUIDE` 를 내보낸다. 앱이 할 일: 이 표시가 보이는 ERP·일루아는 핀을 올린다. 하이브는 올리지 않아도 된다.
- **못 읽은 수를 「0건」으로 적지 않음(0.9.52)**: 1차 DB 오토콜 화면에서 목록이나 업무폰 상태를 못 읽으면 숫자 카드가 「0건」, 표가 「조건에 맞는 DB가 없습니다」로 보여 정말 걸 곳이 없는 것과 구별되지 않았다. 이제 못 읽은 수는 「-」와 「불러오지 못했습니다」로 적고, 표 자리에는 「다시 불러오기」 단추를 둔다. 읽어서 0일 때만 「0건」이다. 전달값과 응답 모양은 그대로다. 앱이 할 일: 핀만 올린다.

상세창은 `AutocallDetailFrame` 으로 감싼다. 감싸면 입력 중 판정과 통화 칸 아래 여백이 함께 붙는다. 새 업체 창처럼 여백만 필요하면 `editing={false}` 를 준다. 여백 규칙은 `AutocallWorkspace` 가 `<style>` 로 넣으므로 앱 쪽 CSS 는 필요 없다.

순수 규칙만 필요하면(서버 라우트 등) `@wedly/autocall-shared/rules` 를 쓴다 — React·fetch·브라우저 전역이 없다.

## 새 화면 부품은 고정 입구에서 가져온다

디자인 시스템 부품은 `@wedly/ui-shared/design/<역할>` 로만 가져온다(예: `@wedly/ui-shared/design/data-table`). 디자인 키트가 바뀌어도 이 이름은 그대로다.

- 감싸개·스타일·표식은 앱이 이미 갖고 있다. 이 꾸러미에서 다시 감싸거나 스타일을 불러오지 않는다.
- 키트 내부 폴더(`@wedly/ui-shared/boardui/*`·`@wedly/ui-shared/sources/*`)는 직접 가져오지 않는다. 린트 규칙 `no-shared-deep-import`(`@wedly/eslint-plugin`)가 막는다. `src/rules` 는 서버에서도 쓰므로 고정 입구에서도 타입만 가져온다(`src/rules/rules.test.ts`).
- 유료(Pro) 부품은 이 꾸러미에 넣지 않는다.
- 이미 있는 화면은 그대로 둔다. 새로 만드는 화면부터 따른다.

## 개발

```bash
npm install
npm run typecheck   # tsc --noEmit
npm test            # vitest run
```
