// パーソナル記録は端末のlocalStorageにしかない。バックアップに含めないと、
// 機種変更や復元のたびに子どもの記録が消える。

import { describe, it, expect, beforeEach } from 'vitest';
import { exportAllData, parseImportJSON, executeImport } from './dataBackup';
import { loadPersonalData, savePersonalData, type PersonalData, type PersonalRecord } from './personalStorage';
import { createInitialStats } from '../types/game';

beforeEach(() => localStorage.clear());

function rec(gameId: string, childId: string, teamScore = 10): PersonalRecord {
    return {
        gameId, date: '2026-12-01', opponent: '相手', stats: createInitialStats(),
        result: 'win', teamScore, opponentScore: 5, quartersPlayed: 4, fouls: 0, fouledOut: false,
        childId, kind: 'practice', source: 'personal',
    };
}

const child = (id: string, name: string) => ({ id, name, number: 7, links: [] });

function roundTrip(backup: unknown) {
    return executeImport(parseImportJSON(JSON.stringify(backup)));
}

describe('パーソナルのバックアップ', () => {
    it('exportAllData に personal が入る', () => {
        const data: PersonalData = { children: [child('c1', 'たろう')], records: [rec('g1', 'c1')] };
        savePersonalData(data);
        expect(exportAllData().data.personal).toEqual(data);
    });

    it('取り込みで既存の記録とマージされ、gameId+childId が同じものは1件になる', () => {
        savePersonalData({
            children: [child('c1', 'バックアップ側'), child('c2', 'B')],
            records: [rec('g1', 'c1', 30), rec('g2', 'c1')],
        });
        const backup = exportAllData();
        localStorage.clear();
        savePersonalData({
            children: [child('c1', '端末側'), child('c3', 'C')],
            records: [rec('g1', 'c1', 1), rec('g3', 'c3')],
        });

        const result = roundTrip(backup);

        expect(result.success).toBe(true);
        const merged = loadPersonalData();
        expect(merged.children.map(c => c.id).sort()).toEqual(['c1', 'c2', 'c3']);
        expect(merged.children.find(c => c.id === 'c1')?.name).toBe('バックアップ側');
        expect(merged.records).toHaveLength(3);
        const g1 = merged.records.filter(r => r.gameId === 'g1' && r.childId === 'c1');
        expect(g1).toHaveLength(1);
        expect(g1[0].teamScore).toBe(30);
    });

    it('personal が壊れていても他の領域の復元は成功し、errors に1行出る', () => {
        const backup = exportAllData();
        (backup.data as Record<string, unknown>).personal = {
            children: [child('c1', 'A'), 'こわれた'],
            records: [rec('g1', 'c1'), { gameId: 'g2' }, 42],
        };
        localStorage.clear();

        const result = roundTrip(backup);

        expect(result.success).toBe(true);
        expect(result.errors).toEqual(['不正なパーソナル記録を3件スキップしました']);
        const loaded = loadPersonalData();
        expect(loaded.children).toHaveLength(1);
        expect(loaded.records).toHaveLength(1);
    });

    it('personal を持たない旧バックアップを取り込んでも、既存のパーソナル記録は消えない', () => {
        const data: PersonalData = { children: [child('c1', 'たろう')], records: [rec('g1', 'c1')] };
        savePersonalData(data);
        const backup = exportAllData();
        delete backup.data.personal;

        const result = roundTrip(backup);

        expect(result.success).toBe(true);
        expect(loadPersonalData()).toEqual(data);
    });
});
