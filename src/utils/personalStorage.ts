// パーソナル（保護者が自分の子どもだけを記録する領域）の保存。
//
// チームの試合履歴・マイチームとは完全に別のキーに置く。ここの記録は
// チーム全体の解析には混ぜない（取り込みで本体の記録を写すことはあるが、
// 書き戻しはしない）。
//
// 読み込みの1か所（loadPersonalData）で形を矯正してから返す。直したときは
// 書き戻すので、壊れた値が次回以降も居残ることはない。

import { createJsonStorage } from './createStorage';
import { isPlainObject, coerceEntries } from './coerceStored';
import type { PlayerGameRecord } from './playerStatsAnalysis';
import { createInitialStats, type PlayerStats } from '../types/game';

export const PERSONAL_KEY = 'minibasket-personal';
export const PERSONAL_SESSION_KEY = 'minibasket-personal-session';

export interface PersonalChildLink {
    teamId: string;
    /** 本体の選手カードのキー。名簿から選んだだけで本体に記録が無い間は null */
    cardKey: string | null;
    rosterName: string;
    rosterNumber: number;
}

export interface PersonalChild {
    id: string;
    name: string;
    number: number;
    links: PersonalChildLink[];
    /** 「記録は残す」で外した子。記録のつながりを保つため消さずに印を付ける（未定義＝外していない） */
    archived?: boolean;
}

/** 外していない子 */
export const activeChildren = (children: PersonalChild[]): PersonalChild[] =>
    children.filter(c => !c.archived);

export type PersonalGameKind = 'practice' | 'official';

export interface PersonalRecord extends PlayerGameRecord {
    childId: string;
    kind: PersonalGameKind;
    source: 'personal' | 'imported';
    sourceGameId?: string;
}

export interface PersonalData {
    children: PersonalChild[];
    records: PersonalRecord[];
}

export type PersonalActionType =
    | '2P' | '3P' | 'FT' | '2PA' | '3PA' | 'FTA'
    | 'OREB' | 'DREB' | 'AST' | 'STL' | 'BLK'
    | 'TO' | 'TO:DD' | 'TO:TR' | 'TO:PM' | 'TO:CM' | 'FOUL';

export interface PersonalEntry {
    id: string;
    childId: string;
    action: PersonalActionType;
}

export interface PersonalSession {
    gameId: string;
    date: string;
    opponent: string;
    kind: PersonalGameKind;
    childIds: string[];
    entries: PersonalEntry[];
}

const EMPTY_DATA: PersonalData = { children: [], records: [] };

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 数値でなければ 0 に直す。直したら changed を立てる */
function num0(v: unknown, flag: { changed: boolean }): number {
    if (isNum(v)) return v;
    flag.changed = true;
    return 0;
}

function coerceStats(value: unknown, flag: { changed: boolean }): PlayerStats {
    const base = createInitialStats();
    const src = isPlainObject(value) ? value : {};
    if (!isPlainObject(value)) flag.changed = true;
    const out = { ...base } as Record<string, number>;
    for (const key of Object.keys(base)) {
        out[key] = num0(src[key], flag);
    }
    return out as unknown as PlayerStats;
}

function coerceLink(value: unknown): PersonalChildLink | null {
    if (!isPlainObject(value) || typeof value.teamId !== 'string') return null;
    return {
        teamId: value.teamId,
        cardKey: typeof value.cardKey === 'string' ? value.cardKey : null,
        rosterName: typeof value.rosterName === 'string' ? value.rosterName : '',
        rosterNumber: isNum(value.rosterNumber) ? value.rosterNumber : 0,
    };
}

function coerceChild(value: unknown, flag: { changed: boolean }): PersonalChild | null {
    if (!isPlainObject(value) || typeof value.id !== 'string') return null;
    const rawLinks = Array.isArray(value.links) ? value.links : [];
    const links = rawLinks.map(coerceLink).filter((l): l is PersonalChildLink => l !== null);
    if (links.length !== rawLinks.length || !Array.isArray(value.links)) flag.changed = true;
    if (typeof value.name !== 'string' || !isNum(value.number)) flag.changed = true;
    if (value.archived !== undefined && typeof value.archived !== 'boolean') flag.changed = true;
    const child: PersonalChild = {
        id: value.id,
        name: typeof value.name === 'string' ? value.name : '',
        number: isNum(value.number) ? value.number : 0,
        links,
    };
    if (typeof value.archived === 'boolean') child.archived = value.archived;
    return child;
}

function coerceRecord(value: Record<string, unknown>, flag: { changed: boolean }): PersonalRecord | null {
    // 記録として成り立たないものは捨てる
    if (typeof value.gameId !== 'string' || typeof value.date !== 'string' || typeof value.childId !== 'string') return null;
    if (!isNum(value.teamScore) || !isNum(value.opponentScore)) return null;
    if (value.source !== 'personal' && value.source !== 'imported') return null;

    const local = { changed: false };
    const teamScore = value.teamScore;
    const opponentScore = value.opponentScore;
    const result: PersonalRecord['result'] =
        value.result === 'win' || value.result === 'loss' || value.result === 'draw'
            ? value.result
            : teamScore > opponentScore ? 'win' : teamScore < opponentScore ? 'loss' : 'draw';
    if (result !== value.result) local.changed = true;
    const kind: PersonalGameKind = value.kind === 'official' ? 'official' : 'practice';
    if (kind !== value.kind) local.changed = true;
    if (typeof value.opponent !== 'string') local.changed = true;
    if (typeof value.fouledOut !== 'boolean') local.changed = true;

    const record: PersonalRecord = {
        gameId: value.gameId,
        date: value.date,
        opponent: typeof value.opponent === 'string' ? value.opponent : '',
        stats: coerceStats(value.stats, local),
        result,
        teamScore,
        opponentScore,
        quartersPlayed: num0(value.quartersPlayed, local),
        fouls: num0(value.fouls, local),
        fouledOut: value.fouledOut === true,
        childId: value.childId,
        kind,
        source: value.source,
    };
    if (typeof value.sourceGameId === 'string') record.sourceGameId = value.sourceGameId;
    if (local.changed) flag.changed = true;
    return record;
}

/**
 * 読み込んだ値を PersonalData の形に整える。取り込み（Task 4）でも使う。
 * repaired は「何か捨てた／直した」。呼び出し側が書き戻すかを決める。
 */
export function coercePersonalData(value: unknown): { data: PersonalData; repaired: boolean } {
    if (!isPlainObject(value)) {
        return { data: structuredClone(EMPTY_DATA), repaired: true };
    }
    const flag = { changed: false };
    const rawChildren = coerceEntries<unknown>(value.children);
    if (!Array.isArray(value.children) || rawChildren.length !== value.children.length) flag.changed = true;
    const children = rawChildren
        .map(c => coerceChild(c, flag))
        .filter((c): c is PersonalChild => c !== null);
    if (children.length !== rawChildren.length) flag.changed = true;

    const rawRecords = coerceEntries<Record<string, unknown>>(value.records);
    if (!Array.isArray(value.records) || rawRecords.length !== value.records.length) flag.changed = true;
    const records = rawRecords
        .map(r => coerceRecord(r, flag))
        .filter((r): r is PersonalRecord => r !== null);
    if (records.length !== rawRecords.length) flag.changed = true;

    return { data: { children, records }, repaired: flag.changed };
}

// 形の検査は coercePersonalData に任せるので、ここでは素通しで読む
const dataStorage = createJsonStorage<unknown>(PERSONAL_KEY, EMPTY_DATA, 'personal data');

export function loadPersonalData(): PersonalData {
    const { data, repaired } = coercePersonalData(dataStorage.load());
    // 空（未保存）のときは書かない。壊れていたものだけ直した形で書き戻す
    if (repaired && localStorage.getItem(PERSONAL_KEY) !== null) dataStorage.save(data);
    return data;
}

export function savePersonalData(data: PersonalData): boolean {
    return dataStorage.save(data);
}

const isSession = (v: unknown): v is PersonalSession | null =>
    isPlainObject(v)
    && typeof v.gameId === 'string'
    && typeof v.date === 'string'
    && Array.isArray(v.entries)
    && Array.isArray(v.childIds);

const sessionStorage_ = createJsonStorage<PersonalSession | null>(
    PERSONAL_SESSION_KEY, null, 'personal session', isSession,
);

export function loadPersonalSession(): PersonalSession | null {
    const s = sessionStorage_.load();
    if (!s) return null;
    // 中身の要素も最低限そろえる
    return {
        ...s,
        opponent: typeof s.opponent === 'string' ? s.opponent : '',
        kind: s.kind === 'official' ? 'official' : 'practice',
        childIds: s.childIds.filter((c): c is string => typeof c === 'string'),
        entries: coerceEntries<PersonalEntry>(s.entries).filter(
            e => typeof e.id === 'string' && typeof e.childId === 'string' && typeof e.action === 'string',
        ),
    };
}

export function savePersonalSession(session: PersonalSession): boolean {
    return sessionStorage_.save(session);
}

export function clearPersonalSession(): void {
    sessionStorage_.clear();
}

export function generatePersonalId(prefix: 'child' | 'pgame' | 'entry'): string {
    const rand = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
    return `${prefix}-${Date.now()}-${rand}`;
}
