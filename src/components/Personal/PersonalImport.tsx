// チームの試合からの取り込み（設計書 5.3）。
//
// 子どものつながり先（本体の選手カード）にある試合を一覧にし、選んだ分を
// パーソナルの記録として写す。取り込み済みの試合は選べない。
// 本体の保存領域には書かない（読むだけ）。

import { useMemo, useState } from 'react';
import { loadMyTeams } from '../../utils/teamStorage';
import {
    loadPersonalData,
    activeChildren,
    savePersonalData,
    type PersonalData,
    type PersonalGameKind,
} from '../../utils/personalStorage';
import {
    resolveLink,
    listImportCandidates,
    importCandidates,
} from '../../utils/personalImport';
import { formatRecordDate } from '../../utils/localDate';
import { formatPlayerNumber } from '../../utils/playerNumber';

interface PersonalImportProps {
    onDone: () => void;
}

export function PersonalImport({ onDone }: PersonalImportProps) {
    const [data, setData] = useState<PersonalData>(loadPersonalData);
    const [teams] = useState(loadMyTeams);
    const kids = useMemo(() => activeChildren(data.children), [data.children]);
    const [childId, setChildId] = useState<string | null>(() => activeChildren(data.children)[0]?.id ?? null);
    const [kind, setKind] = useState<PersonalGameKind>('official');
    const [picked, setPicked] = useState<string[]>([]);
    const [error, setError] = useState('');
    const [doneCount, setDoneCount] = useState<number | null>(null);

    const child = kids.find(c => c.id === childId) ?? null;

    // 子どもの状態。つながり全体で見て、1つでも linked があれば候補を出す
    const statuses = useMemo(
        () => (child ? child.links.map(l => resolveLink(l, teams).kind) : []),
        [child, teams],
    );
    const hasLinked = statuses.includes('linked');
    const hasNoGames = statuses.includes('noGamesYet');

    const candidates = useMemo(
        () => (child && hasLinked ? listImportCandidates(child, teams, data.records) : []),
        [child, hasLinked, teams, data.records],
    );

    if (kids.length === 0) {
        return (
            <div className="personal-section">
                <p className="personal-text">
                    子どもが登録されていません。先にパーソナルの「子どもの管理」で追加してください
                </p>
            </div>
        );
    }

    const rowKey = (teamId: string, gameId: string) => `${teamId}\u0000${gameId}`;

    const selectChild = (id: string) => {
        setChildId(id);
        setPicked([]);
        setError('');
        setDoneCount(null);
    };

    const toggle = (key: string) => {
        setDoneCount(null);
        setPicked(p => (p.includes(key) ? p.filter(k => k !== key) : [...p, key]));
    };

    const run = () => {
        if (!child) return;
        const chosen = candidates.filter(c => picked.includes(rowKey(c.teamId, c.record.gameId)));
        const next = importCandidates(data, child, chosen, kind);
        const added = next.records.length - data.records.length;
        if (!savePersonalData(next)) {
            setError('保存できませんでした。端末の空き容量などを確認して、もう一度お試しください');
            setDoneCount(null);
            return;
        }
        setError('');
        setData(next);
        setPicked([]);
        setDoneCount(added);
    };

    return (
        <div className="personal-picker-list">
            {kids.length > 1 && (
                <fieldset className="personal-field">
                    <legend>子ども</legend>
                    <div className="personal-choices">
                    {kids.map(c => (
                        <label className="personal-choice" key={c.id}>
                            <input
                                type="radio" name="personal-import-child"
                                checked={c.id === childId}
                                onChange={() => selectChild(c.id)}
                            />
                            {formatPlayerNumber(c.number)} {c.name}
                        </label>
                    ))}
                    </div>
                </fieldset>
            )}

            {child && !hasLinked && hasNoGames && (
                <p className="personal-text">チームの試合にまだ記録がありません</p>
            )}
            {child && !hasLinked && !hasNoGames && (
                <>
                    <p className="personal-warn">
                        チームの選手とのつながりが切れています。戻って「子どもの管理」で選び直してください
                    </p>
                    <div className="personal-actions">
                            </div>
                </>
            )}

            {hasLinked && (
                <>
                    {candidates.length === 0 && (
                        <p className="personal-text">取り込める試合がありません</p>
                    )}
                    {candidates.map(c => {
                        const key = rowKey(c.teamId, c.record.gameId);
                        return (
                            <label key={key} className="personal-choice personal-choice-wide">
                                <input
                                    type="checkbox"
                                    disabled={c.alreadyImported}
                                    checked={c.alreadyImported || picked.includes(key)}
                                    onChange={() => toggle(key)}
                                />
                                {formatRecordDate(c.record.date)} 対 {c.record.opponent}
                                {' '}{c.record.teamScore}-{c.record.opponentScore}
                                {c.alreadyImported ? '（取り込み済み）' : ''}
                            </label>
                        );
                    })}

                    <fieldset className="personal-field">
                        <legend>種別</legend>
                        <div className="personal-choices">
                        <label className="personal-choice">
                            <input
                                type="radio" name="personal-import-kind"
                                checked={kind === 'practice'}
                                onChange={() => setKind('practice')}
                            />
                            練習試合
                        </label>
                        <label className="personal-choice">
                            <input
                                type="radio" name="personal-import-kind"
                                checked={kind === 'official'}
                                onChange={() => setKind('official')}
                            />
                            公式戦
                        </label>
                        </div>
                    </fieldset>

                    {error && <p className="personal-warn" role="alert">{error}</p>}
                    {doneCount !== null && (
                        <p className="personal-text" role="status">{doneCount}試合を取り込みました</p>
                    )}
                    <div className="personal-actions">
                        <button className="btn btn-primary" disabled={picked.length === 0} onClick={run}>
                            取り込む
                        </button>
                        {doneCount !== null && (
                            <button className="btn btn-secondary" onClick={onDone}>完了</button>
                        )}
                    </div>
                    <p className="personal-text text-muted">
                        本体で直した記録を反映したいときは、パーソナル側の記録を消してから取り込み直してください
                    </p>
                </>
            )}
        </div>
    );
}
