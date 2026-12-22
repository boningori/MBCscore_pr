// パーソナルのホーム（設計書 5.4）。
//
// 子どもの切り替え・入口ボタン・注意書き・絞り込み・成長の3部品・記録の一覧。
// 3部品はチームの解析画面のものをそのまま使う（中身は変えない）。
// 開いただけでは保存しない。保存するのは記録を削除したときだけ。

import { useMemo, useState } from 'react';
import {
    loadPersonalData,
    loadPersonalSession,
    clearPersonalSession,
    activeChildren,
    savePersonalData,
    type PersonalData,
    type PersonalRecord,
} from '../../utils/personalStorage';
import type { PlayerGameRecord } from '../../utils/playerStatsAnalysis';
import { formatRecordDate } from '../../utils/localDate';
import { formatPlayerNumber } from '../../utils/playerNumber';
import { GrowthComparison } from '../PlayerStatsAnalysis/GrowthComparison';
import { RecentForm } from '../PlayerStatsAnalysis/RecentForm';
import { WinLossSplit } from '../PlayerStatsAnalysis/WinLossSplit';
import { ConfirmModal } from '../Modal/ConfirmModal';
import { PERSONAL_NOTICE } from './personalNotice';
import type { PersonalView } from './Personal';

/** 1人の子どもの記録を、解析部品に渡す形（新しい順）にする */
export function toGameHistory(
    records: PersonalRecord[],
    childId: string,
): PlayerGameRecord[] {
    return records
        .filter(r => r.childId === childId)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

interface PersonalHomeProps {
    onNavigate: (view: PersonalView) => void;
}

export function PersonalHome({ onNavigate }: PersonalHomeProps) {
    const [data, setData] = useState<PersonalData>(loadPersonalData);
    const [session, setSession] = useState(loadPersonalSession);
    const [quitting, setQuitting] = useState(false);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<PersonalRecord | null>(null);
    const [error, setError] = useState('');

    const kids = useMemo(() => activeChildren(data.children), [data.children]);
    const child = kids.find(c => c.id === selectedId) ?? kids[0] ?? null;
    const history = useMemo(
        () => (child ? toGameHistory(data.records, child.id) : []),
        [data.records, child],
    );

    const confirmDelete = () => {
        if (!deleting) return;
        const next: PersonalData = {
            ...data,
            records: data.records.filter(r => r !== deleting),
        };
        if (!savePersonalData(next)) {
            setError('保存できませんでした。端末の空き容量などを確認して、もう一度お試しください');
        } else {
            setError('');
            setData(next);
        }
        setDeleting(null);
    };

    return (
        <>

            <p className="personal-text">
                選んだ選手（1〜5人）のスタッツだけを記録して、成長の変化を見られます。チーム全員を記録するときは、ホームの「新規試合開始」を使ってください。
            </p>
            {session && (
                <p className="personal-warn">
                    途中の記録があります（{formatRecordDate(session.date)} 対 {session.opponent}・入力{session.entries.length}件）
                </p>
            )}
            {/* 入口は同じ大きさの2列の格子。途中の記録がないときは「記録を始める」だけ横いっぱいにする */}
            <div className="personal-menu">
                <button
                    className={`btn btn-primary personal-menu-btn${session ? '' : ' personal-menu-wide'}`}
                    onClick={() => onNavigate('record')}
                >
                    {session ? '記録を再開' : '記録を始める'}
                </button>
                {session && (
                    <button className="btn btn-secondary personal-menu-btn" onClick={() => setQuitting(true)}>
                        記録をやめる
                    </button>
                )}
                <button className="btn btn-secondary personal-menu-btn" onClick={() => onNavigate('import')}>
                    {/* 「過去の試合結果から／取り込む」の切れ目で折り返す */}
                    <span className="personal-nobr">過去の試合結果から</span><span className="personal-nobr">取り込む</span>
                </button>
                <button className="btn btn-secondary personal-menu-btn" onClick={() => onNavigate('children')}>
                    選手の登録
                </button>
            </div>
            <p className="personal-text text-muted">{PERSONAL_NOTICE}</p>
            {error && <p className="personal-warn">{error}</p>}

            {kids.length > 1 && (
                <fieldset className="personal-field">
                    <legend>表示する選手</legend>
                    <div className="personal-choices">
                    {kids.map(c => (
                        <label className="personal-choice" key={c.id}>
                            <input
                                type="radio" name="personal-home-child"
                                checked={c.id === child?.id}
                                onChange={() => setSelectedId(c.id)}
                            />
                            {formatPlayerNumber(c.number)} {c.name}
                        </label>
                    ))}
                    </div>
                </fieldset>
            )}

            {!child && (
                <p className="personal-text">
                    まず「選手の登録」で選手を登録してください
                </p>
            )}

            {child && (
                <>

                    {history.length === 0 ? (
                        <p className="personal-text">まだ記録がありません</p>
                    ) : (
                        <div className="player-stats-container personal-stats">
                            <RecentForm gameHistory={history} />
                            <WinLossSplit gameHistory={history} />
                            <GrowthComparison gameHistory={history} />
                        </div>
                    )}

                    {history.length > 0 && (
                        <h2 className="personal-child-name">試合の記録（{history.length}試合）</h2>
                    )}
                    {history.length > 0 && (
                        <ul className="personal-record-list">
                            {history.map(r => {
                                const rec = r as PersonalRecord;
                                const label = `${formatRecordDate(r.date)} 対 ${r.opponent}`;
                                return (
                                    <li key={`${rec.source}:${r.gameId}`} className="personal-record-row">
                                        <span>
                                            {label} {r.teamScore}-{r.opponentScore}
                                        </span>
                                        {rec.source === 'imported' && <span className="text-muted">取り込み</span>}
                                        <button
                                            className="btn btn-secondary"
                                            aria-label={`${label}の記録を削除`}
                                            onClick={() => setDeleting(rec)}
                                        >
                                            削除
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </>
            )}

            {deleting && (
                <ConfirmModal
                    title="記録を削除"
                    message={`${formatRecordDate(deleting.date)} 対 ${deleting.opponent} の記録を削除しますか？`}
                    note="この操作は取り消せません"
                    onConfirm={confirmDelete}
                    onCancel={() => setDeleting(null)}
                />
            )}
            {quitting && (
                <ConfirmModal
                    title="記録をやめますか？"
                    message="ここまでの入力は消えます。元に戻せません。"
                    confirmLabel="やめる"
                    cancelLabel="続ける"
                    onConfirm={() => {
                        clearPersonalSession();
                        setSession(null);
                        setQuitting(false);
                    }}
                    onCancel={() => setQuitting(false)}
                />
            )}
        </>
    );
}
