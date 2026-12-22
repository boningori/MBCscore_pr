// パーソナルの入力（PersonalEntry の並び）からスタッツと試合記録を組み立てる。
//
// スタッツは持ち回らず、毎回 entries から数え直す。取り消しは entries の末尾を
// 1件外すだけで済む。数え方は本体の reducer（scoreHandlers / statHandlers）と同じ。

import { createInitialStats, type PlayerStats } from '../types/game';
import type { PersonalChild, PersonalEntry, PersonalRecord, PersonalSession } from './personalStorage';
import type { PlayerGameRecord } from './playerStatsAnalysis';

/** 5ファウルで退場（本体の fouledOut の基準に合わせる） */
const FOUL_OUT_COUNT = 5;

export function statsFromEntries(
    entries: PersonalEntry[],
    childId: string,
): { stats: PlayerStats; fouls: number } {
    const stats = createInitialStats();
    let fouls = 0;
    for (const entry of entries) {
        if (entry.childId !== childId) continue;
        switch (entry.action) {
            case '2P': stats.points += 2; stats.twoPointMade++; stats.twoPointAttempt++; break;
            case '3P': stats.points += 3; stats.threePointMade++; stats.threePointAttempt++; break;
            case 'FT': stats.points += 1; stats.freeThrowMade++; stats.freeThrowAttempt++; break;
            case '2PA': stats.twoPointAttempt++; break;
            case '3PA': stats.threePointAttempt++; break;
            case 'FTA': stats.freeThrowAttempt++; break;
            case 'OREB': stats.offensiveRebounds++; break;
            case 'DREB': stats.defensiveRebounds++; break;
            case 'AST': stats.assists++; break;
            case 'STL': stats.steals++; break;
            case 'BLK': stats.blocks++; break;
            case 'TO': stats.turnovers++; break;
            case 'TO:DD': stats.turnovers++; stats.turnoverDD++; break;
            case 'TO:TR': stats.turnovers++; stats.turnoverTR++; break;
            case 'TO:PM': stats.turnovers++; stats.turnoverPM++; break;
            case 'TO:CM': stats.turnovers++; stats.turnoverCM++; break;
            case 'FOUL': fouls++; break;
            // 知らない action（保存データの値は文字列としか検査していない）は数えない
        }
    }
    return { stats, fouls };
}

export interface PersonalFinishInput {
    teamScore: number;
    opponentScore: number;
    /** 子どもID → 出場クォーター数 */
    quartersPlayed: Record<string, number>;
}

export function buildPersonalRecords(
    session: PersonalSession,
    finish: PersonalFinishInput,
    children: PersonalChild[],
): PersonalRecord[] {
    const { teamScore, opponentScore } = finish;
    const result: PersonalRecord['result'] =
        teamScore > opponentScore ? 'win' : teamScore < opponentScore ? 'loss' : 'draw';
    const alive = new Set(children.map(c => c.id));

    return session.childIds
        .filter(childId => alive.has(childId))
        .map(childId => {
            const { stats, fouls } = statsFromEntries(session.entries, childId);
            return {
                gameId: session.gameId,
                date: session.date,
                opponent: session.opponent,
                stats,
                result,
                teamScore,
                opponentScore,
                quartersPlayed: finish.quartersPlayed[childId] ?? 0,
                fouls,
                fouledOut: fouls >= FOUL_OUT_COUNT,
                childId,
                kind: session.kind,
                source: 'personal' as const,
            };
        });
}

/** 1人の選手の記録を、解析部品に渡す形（新しい順）にする */
export function toGameHistory(
    records: PersonalRecord[],
    childId: string,
): PlayerGameRecord[] {
    return records
        .filter(r => r.childId === childId)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}
