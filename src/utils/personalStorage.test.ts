import { describe, it, expect, beforeEach } from 'vitest';
import {
    PERSONAL_KEY,
    PERSONAL_SESSION_KEY,
    loadPersonalData,
    savePersonalData,
    loadPersonalSession,
    savePersonalSession,
    clearPersonalSession,
    coercePersonalData,
    generatePersonalId,
    type PersonalRecord,
    type PersonalSession,
} from './personalStorage';
import { createInitialStats } from '../types/game';

const record = (gameId: string, over: Partial<PersonalRecord> = {}): PersonalRecord => ({
    gameId,
    date: '2026-12-01',
    opponent: 'A',
    stats: { ...createInitialStats(), points: 2 },
    result: 'win',
    teamScore: 30,
    opponentScore: 20,
    quartersPlayed: 2,
    fouls: 1,
    fouledOut: false,
    childId: 'child-1',
    kind: 'practice',
    source: 'personal',
    ...over,
});

describe('personalStorage', () => {
    beforeEach(() => localStorage.clear());

    it('空なら { children: [], records: [] } を返す', () => {
        expect(loadPersonalData()).toEqual({ children: [], records: [] });
    });

    it('保存した内容をそのまま読み戻せる', () => {
        const data = {
            children: [{ id: 'child-1', name: '太郎', number: 7, links: [] }],
            records: [record('g1')],
        };
        expect(savePersonalData(data)).toBe(true);
        expect(loadPersonalData()).toEqual(data);
    });

    it('配列ではない値が入っていたら既定値に戻す', () => {
        localStorage.setItem(PERSONAL_KEY, '"こわれた"');
        expect(loadPersonalData()).toEqual({ children: [], records: [] });
    });

    it('壊れた記録1件だけを捨て、残りは残す', () => {
        localStorage.setItem(PERSONAL_KEY, JSON.stringify({
            children: [], records: [record('g1'), { gameId: 1 }, record('g2')],
        }));
        expect(loadPersonalData().records).toHaveLength(2);
        expect(JSON.parse(localStorage.getItem(PERSONAL_KEY)!).records).toHaveLength(2);
    });

    it('stats の数値が欠けた記録は0で埋める', () => {
        const broken = { ...record('g1'), stats: { points: 4 } };
        const { data, repaired } = coercePersonalData({ children: [], records: [broken] });
        expect(repaired).toBe(true);
        expect(data.records[0].stats.points).toBe(4);
        expect(data.records[0].stats.assists).toBe(0);
    });

    it('kind が不正なら practice に寄せる', () => {
        const { data } = coercePersonalData({ children: [], records: [{ ...record('g1'), kind: 'x' }] });
        expect(data.records[0].kind).toBe('practice');
    });

    it('source が不正な記録は捨てる', () => {
        const { data } = coercePersonalData({ children: [], records: [{ ...record('g1'), source: 'x' }] });
        expect(data.records).toHaveLength(0);
    });

    it('result が不正ならスコアから決め直す', () => {
        const mk = (t: number, o: number) => ({ ...record('g1'), teamScore: t, opponentScore: o, result: 'x' });
        const { data } = coercePersonalData({ children: [], records: [mk(10, 5), mk(5, 10), mk(5, 5)] });
        expect(data.records.map(r => r.result)).toEqual(['win', 'loss', 'draw']);
    });

    it('健全なデータは repaired=false', () => {
        const { repaired } = coercePersonalData({ children: [], records: [record('g1')] });
        expect(repaired).toBe(false);
    });

    it('記録中のセッションを保存・読み戻し・消去できる', () => {
        const s: PersonalSession = {
            gameId: 'pgame-1', date: '2026-12-01', opponent: 'A', kind: 'official',
            childIds: ['child-1'], entries: [{ id: 'entry-1', childId: 'child-1', action: '2P' }],
        };
        expect(loadPersonalSession()).toBeNull();
        expect(savePersonalSession(s)).toBe(true);
        expect(loadPersonalSession()).toEqual(s);
        clearPersonalSession();
        expect(loadPersonalSession()).toBeNull();
    });

    it('entries が配列でないセッションは null', () => {
        localStorage.setItem(PERSONAL_SESSION_KEY, JSON.stringify({
            gameId: 'g', date: 'd', opponent: '', kind: 'practice', childIds: [], entries: 'x',
        }));
        expect(loadPersonalSession()).toBeNull();
    });

    it('ID は接頭辞付きで重複しない', () => {
        const a = generatePersonalId('child');
        expect(a).toMatch(/^child-\d+-[a-z0-9]{6}$/);
        expect(generatePersonalId('child')).not.toBe(a);
    });

    it('archived は boolean だけ残し、それ以外は捨てて書き戻す', () => {
        const raw = {
            children: [
                { id: 'a', name: 'A', number: 1, links: [], archived: true },
                { id: 'b', name: 'B', number: 2, links: [], archived: 'yes' },
                { id: 'c', name: 'C', number: 3, links: [] },
            ],
            records: [],
        };
        const { data, repaired } = coercePersonalData(raw);
        expect(data.children[0].archived).toBe(true);
        expect(data.children[1].archived).toBeUndefined();
        expect(data.children[2].archived).toBeUndefined();
        expect(repaired).toBe(true);
        expect(coercePersonalData({ children: [{ id: 'a', name: 'A', number: 1, links: [], archived: false }], records: [] }).repaired).toBe(false);
    });
});
