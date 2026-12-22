// 子どもの管理。マイチームの名簿から選んで追加し、外すこともできる（設計書 5.5）。
//
// 同じ子として扱うのは、利用者が「別のチームの選手を追加」を選んだときだけ。
// 名前が同じというだけでは別人として足す（黙って束ねない）。

import { useState } from 'react';
import type { SavedTeam } from '../../utils/teamStorage';
import {
    generatePersonalId,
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

    const isLinked = (tId: string, name: string) =>
        data.children.some(c => c.links.some(l => l.teamId === tId && l.rosterName === name));

    const pick = (team: SavedTeam, name: string, number: number) => {
        if (!picker) return;
        const link: PersonalChildLink = { teamId: team.id, cardKey: null, rosterName: name, rosterNumber: number };
        if (picker.childId === null) {
            if (data.children.length >= MAX_CHILDREN) return;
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
        onChange({
            children: data.children.filter(c => c.id !== child.id),
            records: deleteRecords ? data.records.filter(r => r.childId !== child.id) : data.records,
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
                    ← {team && teams.length > 1 ? 'チームを選び直す' : '子どもの一覧'}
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

    const full = data.children.length >= MAX_CHILDREN;
    const noTeams = teams.length === 0;

    return (
        <div>
            {data.children.length === 0 && (
                <p className="personal-text">
                    まだ子どもが登録されていません。マイチームの選手から追加してください
                </p>
            )}

            {data.children.map(child => (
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
                    子どもを追加
                </button>
                {full && <p className="personal-text">子どもは{MAX_CHILDREN}人まで登録できます</p>}
                {noTeams && <p className="personal-text">先にホームからマイチームを登録してください</p>}
            </div>

            {removing && (
                <Modal onClose={() => setRemoving(null)} closeOnOverlayClick={false} labelledBy="personal-remove-title">
                    <h3 id="personal-remove-title">{removing.name}を外しますか？</h3>
                    <p>
                        この子の記録（{data.records.filter(r => r.childId === removing.id).length}件）を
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
