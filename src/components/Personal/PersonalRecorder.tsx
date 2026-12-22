// わが子だけの記録画面。
//
// 開始フォーム → 記録 → 試合終了、の3段。入力は PersonalEntry の並びとして
// 1件ずつ保存し（途中で閉じても続きから）、スタッツは毎回 entries から数え直す。
// 「アクション → 子ども」の順は本体と同じ（ActionButtons をそのまま使う）。
//
// 端末の戻る操作は呼び出し側（Personal）が持つ。ここでは足さない。

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActionButtons } from '../ActionButtons/ActionButtons';
import { ConfirmModal } from '../Modal/ConfirmModal';
import { actionLabel } from '../../utils/actionLabels';
import { todayInputDate } from '../../utils/localDate';
import {
    loadPersonalData,
    activeChildren,
    savePersonalData,
    loadPersonalSession,
    savePersonalSession,
    clearPersonalSession,
    generatePersonalId,
    type PersonalActionType,
    type PersonalGameKind,
    type PersonalSession,
} from '../../utils/personalStorage';
import { statsFromEntries, buildPersonalRecords } from '../../utils/personalStats';
import { PERSONAL_NOTICE } from './personalNotice';

interface PersonalRecorderProps {
    onDone: () => void;
    /** 記録中か（セッションがあるか）が変わるたびに知らせる。見出しの出し分け用 */
    onRecordingChange?: (recording: boolean) => void;
}

/** 記録待ちのアクション。ActionButtons の activeAction と同じ形 */
interface Pending {
    type: 'SCORE' | 'MISS' | 'STAT' | 'FOUL';
    value?: string;
}

const MAX_SCORE = 999;
const MAX_QUARTERS = 8;

/** 0〜max の整数か（空・小数・負・文字は不可） */
function parseIntIn(text: string, max: number): number | null {
    if (!/^\d+$/.test(text.trim())) return null;
    const n = Number(text);
    return n >= 0 && n <= max ? n : null;
}

/** 記録した動きの表示名（本体の actionLabel に合わせる） */
function entryLabel(action: PersonalActionType): string {
    if (action === '2P' || action === '3P' || action === 'FT') return actionLabel('SCORE', action);
    if (action === 'FOUL') return actionLabel('FOUL', '');
    return actionLabel('STAT', action);
}

export function PersonalRecorder({ onDone, onRecordingChange }: PersonalRecorderProps) {
    const [data] = useState(loadPersonalData);
    const [session, setSession] = useState<PersonalSession | null>(loadPersonalSession);
    const recording = session !== null;
    useEffect(() => { onRecordingChange?.(recording); }, [recording, onRecordingChange]);

    // 開始フォーム
    const [date, setDate] = useState(todayInputDate);
    const [opponent, setOpponent] = useState('');
    const [kind, setKind] = useState<PersonalGameKind>('practice');
    const [picked, setPicked] = useState<string[]>([]);

    // 記録
    const [pending, setPending] = useState<Pending | null>(null);
    const [confirmQuit, setConfirmQuit] = useState(false);
    const [finishing, setFinishing] = useState(false);
    const [teamScore, setTeamScore] = useState('');
    const [opponentScore, setOpponentScore] = useState('');
    const [quarters, setQuarters] = useState<Record<string, string>>({});
    const [error, setError] = useState('');

    const children = useMemo(
        () => (session ? data.children.filter(c => session.childIds.includes(c.id)) : []),
        [data.children, session],
    );

    const commit = useCallback((next: PersonalSession) => {
        setSession(next);
        savePersonalSession(next);
    }, []);

    const start = () => {
        commit({
            gameId: generatePersonalId('pgame'),
            date,
            opponent: opponent.trim() || '相手',
            kind,
            childIds: picked,
            entries: [],
        });
    };

    const addEntry = useCallback((childId: string, action: PersonalActionType) => {
        if (!session) return;
        commit({
            ...session,
            entries: [...session.entries, { id: generatePersonalId('entry'), childId, action }],
        });
        setPending(null);
    }, [session, commit]);

    /** アクションを受ける。子どもが1人ならその場で記録し、複数なら子どもの選択待ちにする */
    const receive = (next: Pending, action: PersonalActionType) => {
        if (children.length === 1) {
            addEntry(children[0].id, action);
            return;
        }
        setPending(next);
    };

    const pendingAction: PersonalActionType | null = !pending
        ? null
        : pending.type === 'FOUL' ? 'FOUL' : (pending.value as PersonalActionType);

    const undo = () => {
        if (!session || session.entries.length === 0) return;
        commit({ ...session, entries: session.entries.slice(0, -1) });
        setPending(null);
    };

    const quit = () => {
        clearPersonalSession();
        onDone();
    };

    const lastEntry = session?.entries[session.entries.length - 1] ?? null;

    // ---- 開始フォーム ----
    if (!session) {
        return (
            <div className="personal-form">
                <p className="personal-text text-muted">{PERSONAL_NOTICE}</p>
                {activeChildren(data.children).length === 0 ? (
                    <p className="personal-text">先に「子どもの管理」で子どもを登録してください</p>
                ) : (
                    <>
                        <label className="personal-field">
                            日付
                            <input type="date" value={date} onChange={e => setDate(e.target.value)} />
                        </label>
                        <label className="personal-field">
                            対戦相手
                            <input
                                type="text"
                                value={opponent}
                                placeholder="相手"
                                onChange={e => setOpponent(e.target.value)}
                            />
                        </label>
                        <fieldset className="personal-field">
                            <legend>種別</legend>
                            <div className="personal-choices">
                            <label className="personal-choice">
                                <input
                                    type="radio" name="personal-kind"
                                    checked={kind === 'practice'}
                                    onChange={() => setKind('practice')}
                                />
                                練習試合
                            </label>
                            <label className="personal-choice">
                                <input
                                    type="radio" name="personal-kind"
                                    checked={kind === 'official'}
                                    onChange={() => setKind('official')}
                                />
                                公式戦
                            </label>
                            </div>
                        </fieldset>
                        <fieldset className="personal-field">
                            <legend>出る子ども</legend>
                            <div className="personal-choices">
                            {activeChildren(data.children).map(c => (
                                <label className="personal-choice" key={c.id}>
                                    <input
                                        type="checkbox"
                                        checked={picked.includes(c.id)}
                                        onChange={e => setPicked(prev =>
                                            e.target.checked ? [...prev, c.id] : prev.filter(id => id !== c.id))}
                                    />
                                    {c.name}（#{c.number}）
                                </label>
                            ))}
                            </div>
                        </fieldset>
                        <button
                            className="btn btn-primary btn-large"
                            disabled={picked.length === 0 || !date}
                            onClick={start}
                        >
                            記録を始める
                        </button>
                    </>
                )}
            </div>
        );
    }

    // ---- 試合終了 ----
    if (finishing) {
        const team = parseIntIn(teamScore, MAX_SCORE);
        const opp = parseIntIn(opponentScore, MAX_SCORE);
        const qs = children.map(c => parseIntIn(quarters[c.id] ?? '', MAX_QUARTERS));
        const valid = team !== null && opp !== null && qs.every(q => q !== null);

        const save = () => {
            if (!valid || team === null || opp === null) return;
            const quartersPlayed: Record<string, number> = {};
            children.forEach((c, i) => { quartersPlayed[c.id] = qs[i] as number; });
            const records = buildPersonalRecords(
                session,
                { teamScore: team, opponentScore: opp, quartersPlayed },
                data.children,
            );
            // 保存できたときだけセッションを消す（失敗したのに元データを消さない）
            const ok = savePersonalData({ ...data, records: [...data.records, ...records] });
            if (!ok) {
                setError('保存できませんでした。端末の空き容量を確認して、もう一度お試しください。記録は残っています');
                return;
            }
            clearPersonalSession();
            onDone();
        };

        return (
            <div className="personal-form">
                <h2 className="personal-child-name">試合終了</h2>
                <label className="personal-field">
                    自チームの点数
                    <input
                        type="number" inputMode="numeric" min={0} max={MAX_SCORE}
                        aria-label="自チームの点数"
                        value={teamScore} onChange={e => setTeamScore(e.target.value)}
                    />
                </label>
                <label className="personal-field">
                    相手の点数
                    <input
                        type="number" inputMode="numeric" min={0} max={MAX_SCORE}
                        aria-label="相手の点数"
                        value={opponentScore} onChange={e => setOpponentScore(e.target.value)}
                    />
                </label>
                <p className="personal-text text-muted">出場クォーター数（延長も1つと数えます。0〜{MAX_QUARTERS}）</p>
                {children.map(c => (
                    <label key={c.id} className="personal-field">
                        {c.name}
                        <input
                            type="number" inputMode="numeric" min={0} max={MAX_QUARTERS}
                            aria-label={`${c.name}の出場クォーター数`}
                            value={quarters[c.id] ?? ''}
                            onChange={e => setQuarters(prev => ({ ...prev, [c.id]: e.target.value }))}
                        />
                    </label>
                ))}
                {error && <p className="personal-warn" role="alert">{error}</p>}
                <div className="personal-actions">
                    <button className="btn btn-secondary" onClick={() => { setFinishing(false); setError(''); }}>
                        記録に戻る
                    </button>
                    <button className="btn btn-primary" disabled={!valid} onClick={save}>
                        保存する
                    </button>
                </div>
            </div>
        );
    }

    // ---- 記録 ----
    return (
        <div className="personal-record">
            <p className="personal-text text-muted">
                {session.date} 対 {session.opponent}（{session.kind === 'official' ? '公式戦' : '練習試合'}）
            </p>
            {/* 選手パネルが無く、成長を追うにはリバウンド・アシスト等が要るので、画面幅に関係なく
                全ボタンを出す（本体のシンプル表示は選手パネルの場所を空けるための絞り込み）。
                useGameMode は使わず、フル表示のクラスだけを固定で当てる */}
            {/* app-container は高さ固定・はみ出し非表示なので、ActionButtons の入れ物だけに使う。
                子どもの選択や試合終了が見切れて押せなくならないよう、他は外に置く */}
            <div className="app-container">
            <div className={`game-main-area full-mode ${pending ? 'action-pending' : ''}`}>
                <div className="center-column">
                    <div className={`center-actions-area ${pending ? 'active' : ''}`}>
                        <ActionButtons
                            onScore={t => receive({ type: 'SCORE', value: t }, t)}
                            onMiss={t => receive({ type: 'MISS', value: t }, t)}
                            onStat={t => receive({ type: 'STAT', value: t }, t)}
                            onFoul={() => receive({ type: 'FOUL' }, 'FOUL')}
                            activeAction={pending}
                            activeActionLabel={pending ? actionLabel(pending.type, pending.value ?? '') : null}
                            onCancelAction={() => setPending(null)}
                            gameMode="full"
                            showThreePoint
                        />
                    </div>
                </div>
            </div>
            </div>

            {pendingAction && children.length > 1 && (
                <div className="personal-actions">
                    {children.map(c => (
                        <button
                            key={c.id}
                            className="btn btn-primary btn-large"
                            onClick={() => addEntry(c.id, pendingAction)}
                        >
                            {c.name}
                        </button>
                    ))}
                </div>
            )}

            <div className="personal-section">
                {children.map(c => {
                    const { stats, fouls } = statsFromEntries(session.entries, c.id);
                    const reb = stats.offensiveRebounds + stats.defensiveRebounds;
                    return (
                        <p key={c.id} className="personal-text">
                            {c.name} 得点{stats.points} リバウンド{reb} アシスト{stats.assists} スティール{stats.steals} ブロック{stats.blocks} TO{stats.turnovers} ファウル{fouls}
                        </p>
                    );
                })}
            </div>

            {lastEntry && (
                <p className="personal-text text-muted">
                    直前：{entryLabel(lastEntry.action)}（{children.find(c => c.id === lastEntry.childId)?.name ?? ''}）
                </p>
            )}

            <div className="personal-actions">
                <button
                    className="btn btn-secondary"
                    disabled={session.entries.length === 0}
                    onClick={undo}
                >
                    1つ戻す
                </button>
                <button className="btn btn-primary" onClick={() => setFinishing(true)}>
                    試合終了
                </button>
                <button className="btn btn-secondary" onClick={() => setConfirmQuit(true)}>
                    記録をやめる
                </button>
            </div>

            {confirmQuit && (
                <ConfirmModal
                    title="記録をやめますか？"
                    message="ここまでの入力は消えます。元に戻せません。"
                    confirmLabel="やめる"
                    cancelLabel="続ける"
                    onConfirm={quit}
                    onCancel={() => setConfirmQuit(false)}
                />
            )}
        </div>
    );
}
