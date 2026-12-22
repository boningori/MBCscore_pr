// 選手の登録。マイチームの名簿から選んで追加し、外すこともできる（設計書 5.5）。
//
// 同じ子として扱うのは、利用者が「別のチームの選手を追加」を選んだときだけ。
// 名前が同じというだけでは別人として足す（黙って束ねない）。

import { useState } from 'react';
import type { SavedTeam } from '../../utils/teamStorage';
import {
    generatePersonalId,
    activeChildren,
    type PersonalChild,
    type PersonalChildLink,
    type PersonalData,
} from '../../utils/personalStorage';
import { resolveLink } from '../../utils/personalImport';
import { Modal } from '../Modal';
import { formatPlayerNumber } from '../../utils/playerNumber';

/** 子どもの上限 */
export const MAX_CHILDREN = 5;

interface ChildManagerProps {
    data: PersonalData;
    teams: SavedTeam[];
    onChange: (next: PersonalData) => void;
}

/** 名簿から選ぶ画面の状態。child が無ければ新規追加、あれば既存の子へ足す */
interface Picker {
    childId: string | null;
    /** 切れたつながりを置き換えるか（「選び直す」） */
    replaceBroken: boolean;
}

export function ChildManager({ data, teams, onChange }: ChildManagerProps) {
    const [picker, setPicker] = useState<Picker | null>(null);
    const [teamId, setTeamId] = useState<string | null>(null);
    const [removing, setRemoving] = useState<PersonalChild | null>(null);

    const closePicker = () => { setPicker(null); setTeamId(null); };

    // 外した子は数えず、一覧にも出さない（「外した子」の欄だけに出す）
    const active = activeChildren(data.children);
    const archived = data.children.filter(c => c.archived);

    const isLinked = (tId: string, name: string) =>
        active.some(c => c.links.some(l => l.teamId === tId && l.rosterName === name));

    /** 外した子を戻す。外した子を除く現役が上限未満のときだけ */
    const restore = (child: PersonalChild) => {
        if (active.length >= MAX_CHILDREN) return;
        onChange({
            ...data,
            children: data.children.map(c => (c.id === child.id ? { ...c, archived: false } : c)),
        });
    };

    const pick = (team: SavedTeam, name: string, number: number) => {
        if (!picker) return;
        const link: PersonalChildLink = { teamId: team.id, cardKey: null, rosterName: name, rosterNumber: number };
        if (picker.childId === null) {
            if (active.length >= MAX_CHILDREN) return;
            // 同じ選手を外した子がいれば、新しく作らずその子を戻す（記録がそのままつながる）
            const old = data.children.find(c =>
                c.archived && c.links.some(l => l.teamId === team.id && l.rosterName === name));
            if (old) {
                onChange({
                    ...data,
                    children: data.children.map(c => (c.id === old.id ? { ...c, archived: false } : c)),
                });
                closePicker();
                return;
            }
            const child: PersonalChild = { id: generatePersonalId('child'), name, number, links: [link] };
            onChange({ ...data, children: [...data.children, child] });
        } else {
            const children = data.children.map(c => {
                if (c.id !== picker.childId) return c;
                const kept = picker.replaceBroken
                    ? c.links.filter(l => resolveLink(l, teams).kind !== 'broken')
                    : c.links;
                return { ...c, links: [...kept, link] };
            });
            onChange({ ...data, children });
        }
        closePicker();
    };

    const remove = (child: PersonalChild, deleteRecords: boolean) => {
        // 記録を残すときは子を消さず外した扱いにする。消すと記録が誰のものか分からなくなり、
        // 選び直しても別の id になってつながらない
        onChange(deleteRecords
            ? {
                children: data.children.filter(c => c.id !== child.id),
                records: data.records.filter(r => r.childId !== child.id),
            }
            : {
                children: data.children.map(c => (c.id === child.id ? { ...c, archived: true } : c)),
                records: data.records,
            });
        setRemoving(null);
    };

    // --- 名簿から選ぶ ---
    if (picker) {
        // チームが1つだけなら選ぶ手間を省く
        const team = teams.length === 1 ? teams[0] : (teams.find(t => t.id === teamId) ?? null);
        return (
            <div className="personal-picker-list">
                <button className="btn btn-secondary" onClick={() => (team && teams.length > 1 ? setTeamId(null) : closePicker())}>
                    ← {team && teams.length > 1 ? 'チームを選び直す' : '選手の一覧'}
                </button>
                {!team ? (
                    <>
                        <p className="personal-text">マイチームを選んでください</p>
                        {teams.map(t => (
                            <button key={t.id} className="btn btn-secondary" onClick={() => setTeamId(t.id)}>
                                {t.name}
                            </button>
                        ))}
                    </>
                ) : (
                    <>
                        <p className="personal-text">{team.name}の選手を選んでください</p>
                        {team.players.length === 0 && (
                            <p className="personal-text">このチームには選手が登録されていません</p>
                        )}
                        {team.players.map(p => {
                            const done = picker.childId === null && isLinked(team.id, p.name);
                            return (
                                <button
                                    key={`${p.name}-${p.number}`}
                                    className="btn btn-secondary"
                                    disabled={done}
                                    onClick={() => pick(team, p.name, p.number)}
                                >
                                    {formatPlayerNumber(p.number)} {p.name}{done ? '（登録済み）' : ''}
                                </button>
                            );
                        })}
                    </>
                )}
            </div>
        );
    }

    const full = active.length >= MAX_CHILDREN;
    const noTeams = teams.length === 0;

    return (
        <div>
            {active.length === 0 && (
                <p className="personal-text">
                    まだ選手が登録されていません。マイチームの選手から登録してください
                </p>
            )}

            {active.map(child => (
                <div key={child.id} className="personal-section">
                    <p className="personal-child-name">
                        {formatPlayerNumber(child.number)} {child.name}
                    </p>
                    {child.links.map((link, i) => {
                        const status = resolveLink(link, teams);
                        const teamName = teams.find(t => t.id === link.teamId)?.name ?? '（チームが見つかりません）';
                        return (
                            <p key={i} className="personal-text">
                                {teamName}：{link.rosterName}
                                {status.kind === 'noGamesYet' && '（まだ試合の記録がありません）'}
                            </p>
                        );
                    })}
                    {child.links.some(l => resolveLink(l, teams).kind === 'broken') && (
                        <p className="personal-warn">チームの選手とのつながりが切れました</p>
                    )}
                    <div className="personal-actions">
                        {child.links.some(l => resolveLink(l, teams).kind === 'broken') && (
                            <button
                                className="btn btn-primary"
                                onClick={() => setPicker({ childId: child.id, replaceBroken: true })}
                            >
                                選び直す
                            </button>
                        )}
                        <button
                            className="btn btn-secondary"
                            disabled={noTeams}
                            onClick={() => setPicker({ childId: child.id, replaceBroken: false })}
                        >
                            別のチームの選手を追加
                        </button>
                        <button className="btn btn-danger" onClick={() => setRemoving(child)}>
                            外す
                        </button>
                    </div>
                </div>
            ))}

            <div className="personal-section">
                <button
                    className="btn btn-primary"
                    disabled={full || noTeams}
                    onClick={() => setPicker({ childId: null, replaceBroken: false })}
                >
                    マイチームの選手から登録
                </button>
                {full && <p className="personal-text">選手は{MAX_CHILDREN}人まで登録できます</p>}
                {noTeams && <p className="personal-text">先にホームからマイチームを登録してください</p>}
            </div>

            {archived.length > 0 && (
                <div className="personal-section">
                    <h2 className="personal-child-name">外した選手</h2>
                    <p className="personal-text text-muted">記録は残っています。戻すと、記録もそのままつながります</p>
                    {archived.map(child => (
                        <div key={child.id} className="personal-record-row">
                            <span>
                                {formatPlayerNumber(child.number)} {child.name}
                                （記録{data.records.filter(r => r.childId === child.id).length}件）
                            </span>
                            <button
                                className="btn btn-secondary"
                                aria-label={`${child.name}を戻す`}
                                disabled={full}
                                onClick={() => restore(child)}
                            >
                                戻す
                            </button>
                        </div>
                    ))}
                    {full && <p className="personal-text">選手は{MAX_CHILDREN}人までなので、戻せません</p>}
                </div>
            )}

            {removing && (
                <Modal onClose={() => setRemoving(null)} closeOnOverlayClick={false} labelledBy="personal-remove-title">
                    <h3 id="personal-remove-title">{removing.name}を外しますか？</h3>
                    <p>
                        この選手の記録（{data.records.filter(r => r.childId === removing.id).length}件）を
                        一緒に消すか、残すかを選んでください。消した記録は元に戻せません。
                    </p>
                    <div className="modal-actions">
                        <button className="btn btn-secondary" data-autofocus onClick={() => setRemoving(null)}>
                            キャンセル
                        </button>
                        <button className="btn btn-secondary" onClick={() => remove(removing, false)}>
                            記録は残す
                        </button>
                        <button className="btn btn-danger" onClick={() => remove(removing, true)}>
                            記録も消す
                        </button>
                    </div>
                </Modal>
            )}
        </div>
    );
}
