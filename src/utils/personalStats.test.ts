import { describe, it, expect } from 'vitest';
import { statsFromEntries, buildPersonalRecords } from './personalStats';
import type { PersonalActionType, PersonalChild, PersonalEntry, PersonalSession } from './personalStorage';

let seq = 0;
const e = (childId: string, action: PersonalActionType): PersonalEntry => ({ id: `e${seq++}`, childId, action });

const child = (id: string): PersonalChild => ({ id, name: id, number: 4, links: [] });

const session = (over: Partial<PersonalSession> = {}): PersonalSession => ({
    gameId: 'pgame-1',
    date: '2026-12-20',
    opponent: '相手クラブ',
    kind: 'official',
    childIds: ['c1', 'c2'],
    entries: [],
    ...over,
});

describe('statsFromEntries', () => {
    it('2Pと2PAで points=2, twoPointMade=1, twoPointAttempt=2', () => {
        const { stats } = statsFromEntries([e('c1', '2P'), e('c1', '2PA')], 'c1');
        expect(stats.points).toBe(2);
        expect(stats.twoPointMade).toBe(1);
        expect(stats.twoPointAttempt).toBe(2);
    });

    it('3P・FT・各リバウンド・AST・STL・BLK・TO内訳が本体と同じに数えられる', () => {
        const actions: PersonalActionType[] = [
            '3P', '3PA', 'FT', 'FTA', 'OREB', 'DREB', 'AST', 'STL', 'BLK',
            'TO', 'TO:DD', 'TO:TR', 'TO:PM', 'TO:CM',
        ];
        const { stats, fouls } = statsFromEntries(actions.map(a => e('c1', a)), 'c1');
        expect(stats.points).toBe(4);
        expect(stats.threePointMade).toBe(1);
        expect(stats.threePointAttempt).toBe(2);
        expect(stats.freeThrowMade).toBe(1);
        expect(stats.freeThrowAttempt).toBe(2);
        expect(stats.offensiveRebounds).toBe(1);
        expect(stats.defensiveRebounds).toBe(1);
        expect(stats.assists).toBe(1);
        expect(stats.steals).toBe(1);
        expect(stats.blocks).toBe(1);
        expect(stats.turnovers).toBe(5);
        expect(stats.turnoverDD).toBe(1);
        expect(stats.turnoverTR).toBe(1);
        expect(stats.turnoverPM).toBe(1);
        expect(stats.turnoverCM).toBe(1);
        expect(fouls).toBe(0);
    });

    it('TO:PM は turnovers=1, turnoverPM=1', () => {
        const { stats } = statsFromEntries([e('c1', 'TO:PM')], 'c1');
        expect(stats.turnovers).toBe(1);
        expect(stats.turnoverPM).toBe(1);
        expect(stats.turnoverDD).toBe(0);
    });

    it('FOUL は fouls に数える', () => {
        const { fouls } = statsFromEntries([e('c1', 'FOUL'), e('c1', 'FOUL')], 'c1');
        expect(fouls).toBe(2);
    });

    it('別の子どもの入力は数えない', () => {
        const { stats, fouls } = statsFromEntries([e('c2', '3P'), e('c2', 'FOUL'), e('c1', 'AST')], 'c1');
        expect(stats.points).toBe(0);
        expect(stats.assists).toBe(1);
        expect(fouls).toBe(0);
    });

    it('知らない action は無視する', () => {
        const bad = { id: 'x', childId: 'c1', action: 'DUNK' } as unknown as PersonalEntry;
        const { stats, fouls } = statsFromEntries([bad, e('c1', '2P')], 'c1');
        expect(stats.points).toBe(2);
        expect(fouls).toBe(0);
    });

    it('末尾を1件外すと、その分だけ戻る（取り消し）', () => {
        const entries = [e('c1', '2P'), e('c1', 'FOUL')];
        expect(statsFromEntries(entries.slice(0, -1), 'c1').fouls).toBe(0);
    });
});

describe('buildPersonalRecords', () => {
    const finish = { teamScore: 20, opponentScore: 10, quartersPlayed: { c1: 3 } };

    it('session.childIds の人数ぶん記録を作り、同じ gameId を共有する', () => {
        const recs = buildPersonalRecords(session(), finish, [child('c1'), child('c2')]);
        expect(recs).toHaveLength(2);
        expect(recs.map(r => r.childId)).toEqual(['c1', 'c2']);
        expect(new Set(recs.map(r => r.gameId))).toEqual(new Set(['pgame-1']));
    });

    it('teamScore>opponentScore で win、同点で draw、下回れば loss', () => {
        const res = (t: number, o: number) =>
            buildPersonalRecords(session(), { teamScore: t, opponentScore: o, quartersPlayed: {} }, [child('c1'), child('c2')])[0].result;
        expect(res(5, 3)).toBe('win');
        expect(res(3, 3)).toBe('draw');
        expect(res(2, 3)).toBe('loss');
    });

    it('fouls>=5 で fouledOut=true', () => {
        const entries = [
            ...Array.from({ length: 5 }, () => e('c1', 'FOUL')),
            ...Array.from({ length: 4 }, () => e('c2', 'FOUL')),
        ];
        const recs = buildPersonalRecords(session({ entries }), finish, [child('c1'), child('c2')]);
        expect(recs[0].fouls).toBe(5);
        expect(recs[0].fouledOut).toBe(true);
        expect(recs[1].fouls).toBe(4);
        expect(recs[1].fouledOut).toBe(false);
    });

    it('opponent・date・kind をセッションから写し、source=personal、quartersPlayed は finish から取る（無ければ0）', () => {
        const recs = buildPersonalRecords(session(), finish, [child('c1'), child('c2')]);
        expect(recs[0]).toMatchObject({
            opponent: '相手クラブ', date: '2026-12-20', kind: 'official',
            source: 'personal', teamScore: 20, opponentScore: 10, quartersPlayed: 3,
        });
        expect(recs[1].quartersPlayed).toBe(0);
    });

    it('スタッツは自分の入力から作る', () => {
        const entries = [e('c1', '3P'), e('c2', 'AST')];
        const recs = buildPersonalRecords(session({ entries }), finish, [child('c1'), child('c2')]);
        expect(recs[0].stats.points).toBe(3);
        expect(recs[1].stats.assists).toBe(1);
        expect(recs[1].stats.points).toBe(0);
    });

    it('children に居なくなった childId の記録は作らない', () => {
        const recs = buildPersonalRecords(session(), finish, [child('c2')]);
        expect(recs.map(r => r.childId)).toEqual(['c2']);
    });
});
