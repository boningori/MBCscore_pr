# MBCscoreパーソナル 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 保護者が、わが子（1〜5人）のスタッツを試合ごとに記録または取り込み、成長を追えるようにする。本体とは独立した「パーソナル」区画として作る。

**Architecture:** 新しい画面 `'personal'` を1つ足す。その中のサブビュー（ホーム／子どもの管理／記録／取り込み）は `components/Personal/` で切り替える。データは新しいキー `minibasket-personal`（確定した記録）と `minibasket-personal-session`（記録中）に保存する。記録は既存の `PlayerGameRecord` を拡張した形で持つので、成長グラフ・直近の調子・勝敗別の成績の3部品と入力ボタン `ActionButtons` は、中身を変えずに使える。

**Tech Stack:** React 19 + TypeScript + Vite、Vitest + Testing Library、Playwright

**Spec:** `docs/superpowers/specs/2026-12-22-personal-mode-design.md`

## Global Constraints

- 既存ファイルで変更してよいのは次だけ:
  - `src/types/screens.ts`（`AppScreen` に `'personal'` を足す）
  - `src/App.tsx`（画面の描画分岐を1つ足す）
  - `src/components/Home/Home.tsx` / `Home.css`（入口ボタン）
  - `src/utils/dataBackup.ts`（書き出し・取り込み）
  - `src/utils/mirrorBackup.ts`（`RESTORABLE_KEYS` に `minibasket-personal` だけを足す。`minibasket-personal-session` は足さない）
  - `public/manual.html`（章を足す）
- 既存の部品は、中身を変えずに呼べる場合だけ使う。改造が要るなら新しく作る。
- 新しい保存領域は、読み込みの1か所で形を矯正してから返す（`utils/coerceStored` の `isPlainObject` / `coerceEntries` を使う）。直した場合は、直した形を書き戻す。
- 注意書きの文言は固定: 「パーソナルで記録した試合は、チーム全体の解析には反映されません」
- 角丸の面（箱）はボタンにだけ使う。情報の表示は素の文字で置く。
- サブビューで端末の戻る操作を受けるには `useBackHandler(active, onBack)` を使う。
- 外部への送信はしない。
- 各タスクの終わりに `npm test` を通す。最後のタスクで4本すべて（`npm test`、`npx tsc -b`、`npm run typecheck:test`、`npm run test:e2e`）を通す。
- リリース用のコミット（`package.json` / lock / manual.html の版上げ）は、この計画の範囲外。マージ後に別のコミットで行う。

## Review Focus

1. **壊れた保存データ**: `minibasket-personal` に配列ではないもの、壊れた記録が1件だけ混じったもの、stats の数値が欠けたものが入っていても、画面が落ちず、壊れた1件だけが捨てられること。→ Task 1 のテスト
2. **記録中の再読み込み**: 記録の途中でアプリを閉じたり再読み込みしたりしても、記録が途中から再開でき、取り消しの履歴も残っていること。→ Task 1・Task 6 のテスト
3. **二重の取り込み**: 同じ試合の同じ子どもは、二度押しても1件にしかならないこと。バックアップを取り込み直しても重複しないこと。→ Task 3・Task 4 のテスト
4. **同点の試合**: 最終スコアが同点なら `result: 'draw'` になり、勝敗別の画面で引き分けとして扱われること。→ Task 2 のテスト
5. **マイチームが消えた／選手名が変わった**: つながり先のチームが削除されたり、名前が直されたりしても、落ちずに「つながりが切れました」と出ること。→ Task 3・Task 5 のテスト

---

## ファイル構成

| ファイル | 役割 |
|---|---|
| `src/utils/personalStorage.ts` | 型・保存・読み込み時の矯正（確定記録と記録中の2キー） |
| `src/utils/personalStats.ts` | 入力の履歴からスタッツを組み立てる。試合終了時に記録を作る |
| `src/utils/personalImport.ts` | 子どもと本体の選手カードを結ぶ。取り込み候補の一覧と取り込み |
| `src/components/Personal/Personal.tsx` | 区画の入口。サブビューの切り替え |
| `src/components/Personal/PersonalHome.tsx` | 子どもの切り替え・成長の表示・記録一覧 |
| `src/components/Personal/ChildManager.tsx` | 子どもの追加・外す |
| `src/components/Personal/PersonalRecorder.tsx` | 記録の開始・記録画面・試合終了 |
| `src/components/Personal/PersonalImport.tsx` | チームの試合からの取り込み |
| `src/components/Personal/Personal.css` | 区画のスタイル |
| `e2e/personal.spec.ts` | 記録→表示→再読み込みの通し確認 |

---

### Task 1: 保存領域

**Files:**
- Create: `src/utils/personalStorage.ts`
- Test: `src/utils/personalStorage.test.ts`

**Interfaces:**
- Produces:
```ts
export const PERSONAL_KEY = 'minibasket-personal';
export const PERSONAL_SESSION_KEY = 'minibasket-personal-session';
export interface PersonalChildLink { teamId: string; cardKey: string | null; rosterName: string; rosterNumber: number }
export interface PersonalChild { id: string; name: string; number: number; links: PersonalChildLink[] }
export type PersonalGameKind = 'practice' | 'official';
export interface PersonalRecord extends PlayerGameRecord {
  childId: string; kind: PersonalGameKind; source: 'personal' | 'imported'; sourceGameId?: string;
}
export interface PersonalData { children: PersonalChild[]; records: PersonalRecord[] }
export type PersonalActionType =
  '2P'|'3P'|'FT'|'2PA'|'3PA'|'FTA'|'OREB'|'DREB'|'AST'|'STL'|'BLK'|'TO'|'TO:DD'|'TO:TR'|'TO:PM'|'TO:CM'|'FOUL';
export interface PersonalEntry { id: string; childId: string; action: PersonalActionType }
export interface PersonalSession {
  gameId: string; date: string; opponent: string; kind: PersonalGameKind; childIds: string[]; entries: PersonalEntry[];
}
export function loadPersonalData(): PersonalData;
export function savePersonalData(data: PersonalData): boolean;
export function loadPersonalSession(): PersonalSession | null;
export function savePersonalSession(session: PersonalSession): boolean;
export function clearPersonalSession(): void;
export function coercePersonalData(value: unknown): { data: PersonalData; repaired: boolean };
export function generatePersonalId(prefix: 'child' | 'pgame' | 'entry'): string; // `${prefix}-${Date.now()}-${rand6}`
```
- `cardKey` が `null` なのは、マイチームの名簿から選んだものの、まだ本体に記録が1件もない子ども（Task 3 で解決する）。
- `coercePersonalData` は Task 4 の取り込みでも使う。

- [ ] **Step 1: テストを書く**（`describe('personalStorage')`）
  - `空なら { children: [], records: [] } を返す`
  - `保存した内容をそのまま読み戻せる`
  - `配列ではない値が入っていたら既定値に戻す`: `localStorage.setItem(PERSONAL_KEY, '"こわれた"')` → `{children:[],records:[]}`
  - `壊れた記録1件だけを捨て、残りは残す`: records が `[正常, {gameId:1}, 正常]` → 長さ2、書き戻された localStorage も長さ2
  - `stats の数値が欠けた記録は0で埋める`: `stats: { points: 4 }` → `stats.assists === 0`、`stats.points === 4`
  - `kind が不正なら 'practice' に寄せる`、`source が不正な記録は捨てる`
  - `記録中のセッションを保存・読み戻し・消去できる`。entries が配列でないセッションは `null`
- [ ] **Step 2: `npx vitest run src/utils/personalStorage.test.ts` を実行し、モジュールが無いことで失敗するのを確かめる**
- [ ] **Step 3: 実装する**
  - 保存は `createJsonStorage` を使う。矯正は `loadPersonalData` の中で `coercePersonalData` を通し、`repaired` なら書き戻す。
  - stats の矯正は `createInitialStats()` に、数値のフィールドだけを重ねる。
  - 記録として残す必須項目: `gameId`・`date`・`childId` が文字列であること、`teamScore`・`opponentScore` が数値であること。`result` が不正なら、スコアから決め直す。
- [ ] **Step 4: テストが通ることを確かめる**
- [ ] **Step 5: コミット** `feat(personal): パーソナルの保存領域を足す`

### Task 2: 入力からスタッツと記録を組み立てる

**Files:**
- Create: `src/utils/personalStats.ts`
- Test: `src/utils/personalStats.test.ts`

**Interfaces:**
- Consumes: Task 1 の型
- Produces:
```ts
export function statsFromEntries(entries: PersonalEntry[], childId: string): { stats: PlayerStats; fouls: number };
export interface PersonalFinishInput { teamScore: number; opponentScore: number; quartersPlayed: Record<string, number> }
export function buildPersonalRecords(session: PersonalSession, finish: PersonalFinishInput,
  children: PersonalChild[]): PersonalRecord[];
```
- 数え方は本体の reducer と同じにする。`2P` は points+2・made+1・attempt+1。`2PA` は attempt+1 のみ。`TO:DD` は turnovers+1・turnoverDD+1。`FOUL` は fouls+1。
- 取り消しは「entries の末尾を1件外す」だけで済む（スタッツは毎回 entries から作り直すため）。

- [ ] **Step 1: テストを書く**
  - `2Pと2PAで points=2, twoPointMade=1, twoPointAttempt=2`
  - `3P・FT・各リバウンド・AST・STL・BLK・TO内訳が本体と同じに数えられる`（TO:PM → turnovers=1, turnoverPM=1）
  - `別の子どもの入力は数えない`
  - `buildPersonalRecords は session.childIds の人数ぶん記録を作り、同じ gameId を共有する`
  - `teamScore>opponentScore で win、同点で draw、下回れば loss`
  - `fouls>=5 で fouledOut=true`
  - `opponent・date・kind をセッションから写し、source='personal'、quartersPlayed は finish から取る（無ければ0）`
- [ ] **Step 2: 失敗を確かめる**（`npx vitest run src/utils/personalStats.test.ts`）
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通ることを確かめる**
- [ ] **Step 5: コミット** `feat(personal): 入力からスタッツと試合記録を組み立てる`

### Task 3: 本体の選手とのつながりと取り込み

**Files:**
- Create: `src/utils/personalImport.ts`
- Test: `src/utils/personalImport.test.ts`

**Interfaces:**
- Consumes: `aggregatePlayerStats(team, undefined, undefined, { includeHidden: true })`、`loadMyTeams()`、Task 1 の型
- Produces:
```ts
export type LinkStatus = { kind: 'linked'; card: AggregatedPlayerStats } | { kind: 'noGamesYet' } | { kind: 'broken' };
export function resolveLink(link: PersonalChildLink, teams: SavedTeam[]): LinkStatus;
export interface ImportCandidate { teamId: string; record: PlayerGameRecord; alreadyImported: boolean }
export function listImportCandidates(child: PersonalChild, teams: SavedTeam[], records: PersonalRecord[]): ImportCandidate[];
export function importCandidates(data: PersonalData, child: PersonalChild, picked: ImportCandidate[],
  kind: PersonalGameKind): PersonalData;
export function refreshCardKeys(data: PersonalData, teams: SavedTeam[]): { data: PersonalData; changed: boolean };
```
- **`resolveLink` の規則**（計画者の判断）:
  1. チームが無い → `broken`
  2. `cardKey` があり、`playerKey === cardKey` のカードがある → `linked`
  3. `cardKey` があるのにカードが無い → `broken`（自動では追い直さない。設計書 5.1）
  4. `cardKey` が `null` → 名前が `rosterName` と一致するカードが1枚なら `linked`。複数あるときは背番号 `rosterNumber` も一致する1枚なら `linked`。0枚で、名簿に `rosterName` がまだいる → `noGamesYet`。名簿からもいない → `broken`
- `refreshCardKeys` は、規則4で解決できたつながりの `cardKey` を確定させる（以後は規則2・3で見る）。
- 候補は日付の新しい順。`alreadyImported` は、`records` に `sourceGameId === record.gameId && childId === child.id` があるかで決める。
- `importCandidates` は、`alreadyImported` の候補を無視する。`source:'imported'`、`sourceGameId: record.gameId` を付け、`kind` は引数から取る。

- [ ] **Step 1: テストを書く**（マイチーム1つと試合履歴2件を localStorage に置く。既存の `playerStatsAnalysis.test.ts` のフィクスチャの作り方に倣う）
  - `cardKey 一致で linked`
  - `cardKey のカードが消えたら broken`
  - `cardKey が null で同名1人なら linked、試合が無ければ noGamesYet`
  - `チームが削除されていたら broken`（例外を投げない）
  - `候補は新しい順で、取り込み済みには alreadyImported=true`
  - `同じ候補を2回 importCandidates しても記録は1件`
  - `複数チームにつながる子どもは、両方のチームの試合が候補に並ぶ`
- [ ] **Step 2: 失敗を確かめる**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通ることを確かめる**
- [ ] **Step 5: コミット** `feat(personal): 本体の選手とのつながりと試合の取り込み`

### Task 4: バックアップと復元判定

**Files:**
- Modify: `src/utils/dataBackup.ts`（`BackupData.data`、`exportAllData`、`importFullBackup`）
- Modify: `src/utils/mirrorBackup.ts`（`RESTORABLE_KEYS`）
- Test: `src/utils/dataBackup.personal.test.ts`、`src/utils/mirrorBackup.personal.test.ts`

**Interfaces:**
- Consumes: Task 1 の `loadPersonalData`、`coercePersonalData`、`PERSONAL_KEY`
- Produces: `BackupData.data.personal?: PersonalData`
- 取り込み時のマージ（設計書 6）: 子どもは `id` で重ね、バックアップ側を採る。記録は `gameId + childId` で重ね、バックアップ側を採る。壊れた項目は `coercePersonalData` で捨て、`errors` に「不正なパーソナル記録をN件スキップしました」を足す。書き込みは既存の `writes` に積み、`commitAll` に乗せる。
- `BACKUP_VERSION` は上げない（項目を足すだけで、旧アプリは知らない項目を無視するため）。
- 記録中セッションはバックアップに含めない（本体の記録中セッションと違い、短い練習試合1つ分で、復元時の衝突処理を増やす価値が無いため。計画者の判断）。

- [ ] **Step 1: テストを書く**
  - `exportAllData に personal が入る`
  - `取り込みで既存の記録とマージされ、gameId+childId が同じものは1件になる`
  - `personal が壊れていても他の領域の復元は成功し、errors に1行出る`
  - `personal を持たない旧バックアップを取り込んでも、既存のパーソナル記録は消えない`
  - `minibasket-personal だけが残っていれば、データありと判定する`（`hasRestorableUserData()` が true。つまり「データあり」と判定される）
  - `minibasket-personal-session だけが残っていても、hasRestorableUserData() は false`
- [ ] **Step 2: 失敗を確かめる**
- [ ] **Step 3: 実装する。`RESTORABLE_KEYS` のコメントの規則に従い、足す理由を1行添える**
- [ ] **Step 4: 既存のバックアップ関係のテストも含めて `npx vitest run src/utils/dataBackup src/utils/mirrorBackup` が通ることを確かめる**
- [ ] **Step 5: コミット** `feat(personal): パーソナル記録をバックアップと復元判定の対象にする`

### Task 5: 区画の入口と子どもの管理

**Files:**
- Modify: `src/types/screens.ts`、`src/App.tsx`、`src/components/Home/Home.tsx`、`src/components/Home/Home.css`
- Create: `src/components/Personal/Personal.tsx`、`ChildManager.tsx`、`Personal.css`、`index.ts`
- Test: `src/components/Personal/Personal.test.tsx`、`ChildManager.test.tsx`、`src/components/Home/Home.personal.test.tsx`

**Interfaces:**
- Consumes: Task 1・Task 3
- Produces:
```ts
export function Personal({ onBack }: { onBack: () => void }): JSX.Element;
type PersonalView = 'home' | 'children' | 'record' | 'import';
// Personal が view を持ち、各サブビューに onBack={() => setView('home')} を渡す
```
- `Home` に `onOpenPersonal: () => void` を足す。ボタンの文言は「パーソナル」、補足は「わが子だけを記録」。位置は「選手スタッツ」の隣（計画者の判断）。
- `App.tsx` に `if (screen === 'personal') return <Personal onBack={handleBackToHome} />;` を足す。`GAME_SCREENS` には入れない（本体の自動保存の対象外のため）。
- `ChildManager`: マイチームを選ぶ → 名簿の選手を選んで追加（`links: [{teamId, cardKey: null, rosterName, rosterNumber}]`）。登録済みの子どもを別のチームから選び直したら、`links` に足す（同じ子として扱うのは、利用者が「〇〇に追加」を選んだときだけ）。上限は5人で、6人目のボタンは押せず理由を出す。「外す」は確認を出し、「記録も消す」と「記録は残す」を選ばせる（設計書 5.5）。
- 起動時に `refreshCardKeys` を1回かけ、変わっていれば保存する。

- [ ] **Step 1: テストを書く**
  - `Home にパーソナルのボタンがあり、押すと onOpenPersonal が呼ばれる`
  - `子どもがいないときは、子どもの追加へ案内する`
  - `マイチームの名簿から追加できる、6人目は追加できない`
  - `外すときに「記録は残す」を選ぶと、記録が残る`
  - `つながりが broken の子どもに「チームの選手とのつながりが切れました」と出て、選び直せる`
  - `サブビューで端末の戻る操作をすると、パーソナルのホームへ戻る`
- [ ] **Step 2: 失敗を確かめる**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通ることを確かめる。既存の `src/components/Home` と `src/App.*` のテストも通ること**
- [ ] **Step 5: コミット** `feat(personal): ホームの入口と子どもの管理`

### Task 6: 記録画面

**Files:**
- Create: `src/components/Personal/PersonalRecorder.tsx`
- Test: `src/components/Personal/PersonalRecorder.test.tsx`

**Interfaces:**
- Consumes: Task 1（session の保存）、Task 2（`statsFromEntries`、`buildPersonalRecords`）、`ActionButtons`、`useGameMode`
- Produces: `PersonalRecorder({ onDone }: { onDone: () => void })`

流れ:
1. 記録中のセッションがあれば、その続きから始める。無ければ開始フォームを出す: 日付（初期値は `utils/localDate` の今日）、対戦相手（文字。空でもよく、空なら「相手」と保存）、種別（練習試合／公式戦。初期値は練習試合）、出る子ども（1人以上）。フォームの上に注意書きを出す。
2. 記録画面: 「アクション → 子ども」の順で入れる。`ActionButtons` に `activeAction` と `onCancelAction` を渡し、子どもの名前ボタンを押すと entry を1件足す。子どもが1人の試合は、アクションを押した時点で記録する。`onFoul` は `FOUL` を1件足すだけにする。`onHoldPending` は渡さない。
3. 入力のたびに `savePersonalSession` する。「1つ戻す」で entries の末尾を外す。子どもごとに、得点・リバウンド・ファウルの今の合計を素の文字で出す。
4. 「試合終了」: 自チームと相手の点数（0〜999の整数）、子どもごとの出場クォーター数（0〜8の整数。延長も1つとして数える。計画者の判断）を入れる → `buildPersonalRecords` を `savePersonalData` で足す → 保存できたときだけ `clearPersonalSession` する（保存に失敗したのに元データを消さない。`createStorage.ts` のコメントの事故）。
5. 「記録をやめる」は確認のうえセッションを消す。

- スマホ表示は、`ActionButtons` を本体と同じ入れ物（`game-main-area simple-mode` → `center-column` → `center-actions-area`）で包み、`App.css` のスタイルが当たるようにする。全体を `.app-container` で包む。

- [ ] **Step 1: テストを書く**
  - `開始フォームに注意書きが出る`
  - `子どもを選ばないと開始できない`
  - `2P成功 → 子ども を押すと、その子の得点が2になる`
  - `子どもが1人なら、アクションだけで記録される`
  - `1つ戻すで直前の入力が消える`
  - `記録の途中で再マウントしても、入力が残っている`（localStorage を消さずにアンマウント → 再描画）
  - `試合終了で記録が保存され、セッションが消える`
  - `保存に失敗したらセッションは消えず、失敗を知らせる`（`localStorage.setItem` を `PERSONAL_KEY` のときだけ throw させる）
- [ ] **Step 2: 失敗を確かめる**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通ることを確かめる**
- [ ] **Step 5: コミット** `feat(personal): わが子だけの記録画面`

### Task 7: 取り込み画面

**Files:**
- Create: `src/components/Personal/PersonalImport.tsx`
- Test: `src/components/Personal/PersonalImport.test.tsx`

**Interfaces:**
- Consumes: Task 3（`listImportCandidates`、`importCandidates`、`resolveLink`）
- Produces: `PersonalImport({ onDone }: { onDone: () => void })`

- 子どもを選ぶ → 候補の一覧（日付・相手・スコア）を出し、複数選べる。取り込み済みの行は「取り込み済み」と出して選べないようにする。種別（練習試合／公式戦。初期値は公式戦。チーム全員を記録するのは公式戦が多いため、計画者の判断）→「取り込む」で保存し、「N試合を取り込みました」と出す。
- 本体で直した記録を反映したいときは、パーソナル側の記録を消してから取り込み直す、という案内を一覧の下に出す。
- 子どものつながりが `noGamesYet` なら「チームの試合にまだ記録がありません」、`broken` なら子どもの管理へ案内する。

- [ ] **Step 1: テストを書く**
  - `候補が新しい順に並び、取り込み済みは選べない`
  - `2試合を選んで取り込むと、記録が2件増え、kind が選んだ種別になる`
  - `noGamesYet と broken で、それぞれの案内が出る`
- [ ] **Step 2: 失敗を確かめる**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通ることを確かめる**
- [ ] **Step 5: コミット** `feat(personal): チームの試合からの取り込み`

### Task 8: 成長の表示と記録一覧

**Files:**
- Create: `src/components/Personal/PersonalHome.tsx`
- Test: `src/components/Personal/PersonalHome.test.tsx`

**Interfaces:**
- Consumes: Task 1、`GrowthComparison`・`RecentForm`・`WinLossSplit`（`{ gameHistory: PlayerGameRecord[] }`）
- Produces: `PersonalHome({ onNavigate }: { onNavigate: (view: PersonalView) => void })`
- Produces（同じファイルから export する。テストしやすくするため）:
```ts
export type KindFilter = 'all' | 'official' | 'practice';
export function toGameHistory(records: PersonalRecord[], childId: string, filter: KindFilter): PlayerGameRecord[]; // 新しい順
```

- 上から順に: 子どもの切り替え／「記録を始める」「チームの試合から取り込む」「子どもの管理」のボタン／注意書き／絞り込み（すべて・公式戦・練習試合）／3部品／記録の一覧（日付・相手・スコア・「取り込み」の印）。一覧の各行に削除ボタンを置き、確認モーダル（`ConfirmModal`）を出す。
- 記録中のセッションがあれば、「記録を始める」の代わりに「記録を再開」を出す。
- 3部品は `<div className="player-stats-container personal-stats">` で包む。`.player-stats-container` が持つ全体の配置（高さ・余白など）で崩れる箇所は、`Personal.css` の `.personal-stats` で打ち消す。ブラウザで確かめて決める。
- 記録が0件のときは、3部品を出さずに「まだ記録がありません」と出す。

- [ ] **Step 1: テストを書く**
  - `toGameHistory は新しい順で、filter='official' なら公式戦だけ`
  - `注意書きが出る`
  - `子どもを切り替えると表示が切り替わる`
  - `記録0件なら「まだ記録がありません」`
  - `削除を確認すると1件減る`
  - `記録中のセッションがあると「記録を再開」が出る`
- [ ] **Step 2: 失敗を確かめる**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通ることを確かめる**
- [ ] **Step 5: ブラウザで確かめる**: `preview_start` で開発サーバーを開き、スマホ幅（375px）とタブレット幅で、記録 → 表示まで操作する。グラフが崩れていないことをスクリーンショットで確かめる（リサイズ後は再読み込みする）
- [ ] **Step 6: コミット** `feat(personal): 成長の表示と記録の一覧`

### Task 9: 通しの確認と使用説明書

**Files:**
- Create: `e2e/personal.spec.ts`
- Modify: `public/manual.html`（目次と、「13. 試合履歴」の後ろに新しい章「パーソナル（わが子だけを記録）」）

- e2e: マイチームを localStorage に置く → ホームから「パーソナル」 → 子どもを追加 → 記録を始める → 2P成功を2回 → 再読み込み → 「記録を再開」で得点が4のまま → 試合終了（20対18）→ 一覧に1件、勝ち。既存の `e2e/fixtures` の作法に倣う。
- 説明書の章で書くこと: 何のための機能か／2つの記録方法／注意書きと同じ内容／取り込み直しの方法／バックアップに含まれること。章番号を足すと後ろの章番号がずれるので、目次と本文のアンカーを一緒に直す。

- [ ] **Step 1: e2e を書き、`npx playwright test e2e/personal.spec.ts` で通ることを確かめる**
- [ ] **Step 2: 説明書を直し、`manualVersion.test.ts` などの既存テストが通ることを確かめる**
- [ ] **Step 3: 4本すべてを実行する**: `npm test`・`npx tsc -b`・`npm run typecheck:test`・`npm run test:e2e`。すべて成功すること
- [ ] **Step 4: コミット** `docs(personal): 使用説明書にパーソナルの章を足す`
