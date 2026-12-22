// パーソナルのホーム（設計書 5.4）。
//
// 子どもの切り替え・入口ボタン・注意書き・絞り込み・成長の3部品・記録の一覧。
// 3部品はチームの解析画面のものをそのまま使う（中身は変えない）。
// 開いただけでは保存しない。保存するのは記録を削除したときだけ。

import { useMemo, useState } from 'react';
import {
    loadPersonalData,
    loadPersonalSession,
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

export type KindFilter = 'all' | 'official' | 'practice';

const FILTERS: { value: KindFilter; label: string }[] = [
    { value: 'all', label: 'すべて' },
    { value: 'official', label: '公式戦' },
    { value: 'practice', label: '練習試合' },
];

/** 1人の子どもの記録を、解析部品に渡す形（新しい順）にする */
export function toGameHistory(
    records: PersonalRecord[],
    childId: string,
    filter: KindFilter,
): PlayerGameRecord[] {
    return records
        .filter(r => r.childId === childId && (filter === 'all' || r.kind === filter))
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

interface PersonalHomeProps {
    onNavigate: (view: PersonalView) => void;
}

export function PersonalHome({ onNavigate }: PersonalHomeProps) {
    const [data, setData] = useState<PersonalData>(loadPersonalData);
    const [resuming] = useState(() => loadPersonalSession() !== null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [filter, setFilter] = useState<KindFilter>('all');
    const [deleting, setDeleting] = useState<PersonalRecord | null>(null);
    const [error, setError] = useState('');

    const kids = useMemo(() => activeChildren(data.children), [data.children]);
    const child = kids.find(c => c.id === selectedId) ?? kids[0] ?? null;
    const history = useMemo(
        () => (child ? toGameHistory(data.records, child.id, filter) : []),
        [data.records, child, filter],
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
            {kids.length > 1 && (
                <fieldset className="personal-field">
                    <legend>子ども</legend>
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

            <div className="personal-menu">
                <button className="btn btn-primary btn-large" onClick={() => onNavigate('record')}>
                    {resuming ? '記録を再開' : '記録を始める'}
                </button>
                <button className="btn btn-secondary btn-large" onClick={() => onNavigate('import')}>
                    チームの試合から取り込む
                </button>
                <button className="btn btn-secondary btn-large" onClick={() => onNavigate('children')}>
                    子どもの管理
                </button>
            </div>
            <p className="personal-text text-muted">{PERSONAL_NOTICE}</p>
            {error && <p className="personal-warn">{error}</p>}

            {!child && (
                <p className="personal-text">
                    まず「子どもの管理」で子どもを登録してください
                </p>
            )}

            {child && (
                <>
                    <fieldset className="personal-field">
                        <legend>絞り込み</legend>
                        <div className="personal-choices">
                        {FILTERS.map(f => (
                            <label className="personal-choice" key={f.value}>
                                <input
                                    type="radio" name="personal-home-filter"
                                    checked={filter === f.value}
                                    onChange={() => setFilter(f.value)}
                                />
                                {f.label}
                            </label>
                        ))}
                        </div>
                    </fieldset>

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
        </>
    );
}
