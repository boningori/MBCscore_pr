import { describe, it, expect, beforeEach } from 'vitest';
import {
    resolveLink,
    listImportCandidates,
    importCandidates,
    refreshCardKeys,
} from './personalImport';
import type { PersonalChild, PersonalChildLink, PersonalData } from './personalStorage';
import type { SavedTeam } from './teamStorage';
import { saveGameResult } from './gameHistoryStorage';
import { createTeam, createPlayer } from '../types/game';

function makeTeam(id: string, name: string, players: { number: number; name: string }[]): SavedTeam {
    return {
        id,
        name,
        coachName: 'コーチ',
        assistantCoachName: '',
        players: players.map(p => ({ number: p.number, name: p.name, isCaptain: false })),
        createdAt: '2026-07-01T00:00:00.000Z',
        updatedAt: '2026-07-01T00:00:00.000Z',
    };
}

/** 指定チームの選手が points 得点した試合を1件保存する */
function recordGame(teamName: string, playerName: string, number: number, points: number, date: Date) {
    const teamA = createTeam('teamA', teamName, 'コーチ');
    teamA.isMyTeam = true;
    const player = createPlayer('teamA-player-0', number, playerName, true);
    player.stats.points = points;
    teamA.players = [player];

    const teamB = createTeam('teamB', '相手チーム', '相手コーチ');
    teamB.players = [createPlayer('teamB-player-0', 6, '相手選手', true)];

    saveGameResult('テスト大会', teamA, teamB, [], [], [], date);
}

const teamX = makeTeam('team-x', 'Xチーム', [{ number: 4, name: '太郎' }]);
const teamY = makeTeam('team-y', 'Yチーム', [{ number: 7, name: '太郎' }]);

const link = (over: Partial<PersonalChildLink> = {}): PersonalChildLink => ({
    teamId: 'team-x',
    cardKey: '太郎',
    rosterName: '太郎',
    rosterNumber: 4,
    ...over,
});

const child = (links: PersonalChildLink[]): PersonalChild => ({
    id: 'child-1',
    name: '太郎',
    number: 4,
    links,
});

describe('personalImport', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    describe('resolveLink', () => {
        it('cardKey が一致するカードがあれば linked', () => {
            recordGame('Xチーム', '太郎', 4, 10, new Date('2026-06-01'));
            const status = resolveLink(link(), [teamX]);
            expect(status.kind).toBe('linked');
            if (status.kind === 'linked') expect(status.card.playerKey).toBe('太郎');
        });

        it('cardKey のカードが消えたら broken（名前では追い直さない）', () => {
            recordGame('Xチーム', '太郎', 4, 10, new Date('2026-06-01'));
            expect(resolveLink(link({ cardKey: '消えた選手' }), [teamX]).kind).toBe('broken');
        });

        it('cardKey が null で同名1人なら linked', () => {
            recordGame('Xチーム', '太郎', 4, 10, new Date('2026-06-01'));
            expect(resolveLink(link({ cardKey: null }), [teamX]).kind).toBe('linked');
        });

        it('cardKey が null で試合が無く、名簿にいれば noGamesYet', () => {
            expect(resolveLink(link({ cardKey: null }), [teamX]).kind).toBe('noGamesYet');
        });

        it('cardKey が null で試合が無く、名簿にもいなければ broken', () => {
            expect(resolveLink(link({ cardKey: null, rosterName: '次郎' }), [teamX]).kind).toBe('broken');
        });

        it('チームが削除されていたら broken（例外を投げない）', () => {
            expect(() => resolveLink(link(), [])).not.toThrow();
            expect(resolveLink(link(), []).kind).toBe('broken');
        });
    });

    describe('listImportCandidates / importCandidates', () => {
        it('候補は新しい順で、取り込み済みには alreadyImported=true', () => {
            recordGame('Xチーム', '太郎', 4, 10, new Date('2026-06-01'));
            recordGame('Xチーム', '太郎', 4, 20, new Date('2026-06-08'));
            const c = child([link()]);
            const first = listImportCandidates(c, [teamX], []);
            expect(first).toHaveLength(2);
            expect(first[0].record.stats.points).toBe(20);
            expect(first[1].record.stats.points).toBe(10);
            expect(first.every(x => !x.alreadyImported)).toBe(true);

            const data: PersonalData = { children: [c], records: [] };
            const next = importCandidates(data, c, [first[1]], 'practice');
            const again = listImportCandidates(c, [teamX], next.records);
            expect(again[0].alreadyImported).toBe(false);
            expect(again[1].alreadyImported).toBe(true);
        });

        it('取り込んだ記録に childId / kind / source / sourceGameId が付く', () => {
            recordGame('Xチーム', '太郎', 4, 10, new Date('2026-06-01'));
            const c = child([link()]);
            const [cand] = listImportCandidates(c, [teamX], []);
            const next = importCandidates({ children: [c], records: [] }, c, [cand], 'official');
            expect(next.records).toHaveLength(1);
            expect(next.records[0]).toMatchObject({
                childId: 'child-1',
                kind: 'official',
                source: 'imported',
                sourceGameId: cand.record.gameId,
                gameId: cand.record.gameId,
            });
        });

        it('同じ候補を2回 importCandidates しても記録は1件、元データは変えない', () => {
            recordGame('Xチーム', '太郎', 4, 10, new Date('2026-06-01'));
            const c = child([link()]);
            const [cand] = listImportCandidates(c, [teamX], []);
            const data: PersonalData = { children: [c], records: [] };
            const once = importCandidates(data, c, [cand], 'practice');
            const twice = importCandidates(once, c, [cand], 'practice');
            expect(twice.records).toHaveLength(1);
            expect(data.records).toHaveLength(0);
        });

        it('複数チームにつながる子どもは、両方のチームの試合が新しい順に並ぶ', () => {
            recordGame('Xチーム', '太郎', 4, 10, new Date('2026-06-01'));
            recordGame('Yチーム', '太郎', 7, 30, new Date('2026-06-15'));
            const c = child([link(), link({ teamId: 'team-y', rosterNumber: 7 })]);
            const list = listImportCandidates(c, [teamX, teamY], []);
            expect(list).toHaveLength(2);
            expect(list.map(x => x.teamId)).toEqual(['team-y', 'team-x']);
        });

        it('linked でないつながりは候補に出さない', () => {
            recordGame('Xチーム', '太郎', 4, 10, new Date('2026-06-01'));
            const c = child([link({ cardKey: '消えた選手' }), link({ teamId: 'team-z' })]);
            expect(listImportCandidates(c, [teamX], [])).toEqual([]);
        });
    });

    describe('refreshCardKeys', () => {
        it('解決できた cardKey=null のつながりに cardKey を確定する', () => {
            recordGame('Xチーム', '太郎', 4, 10, new Date('2026-06-01'));
            const c = child([link({ cardKey: null })]);
            const { data, changed } = refreshCardKeys({ children: [c], records: [] }, [teamX]);
            expect(changed).toBe(true);
            expect(data.children[0].links[0].cardKey).toBe('太郎');
        });

        it('変えるものが無ければ changed=false で同じ参照を返す', () => {
            const input: PersonalData = { children: [child([link({ cardKey: null })])], records: [] };
            const out = refreshCardKeys(input, [teamX]); // 試合なし → noGamesYet のまま
            expect(out.changed).toBe(false);
            expect(out.data).toBe(input);
        });
    });
});
