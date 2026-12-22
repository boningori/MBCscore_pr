// パーソナルの子どもと、本体（マイチーム）の選手カードとのつながり、
// および本体の試合記録の取り込み。
//
// 本体の保存領域には一切書かない（読むだけ）。取り込みは記録を「写す」だけで、
// 以後は本体と別物として扱う。どの関数も保存はせず、新しい値を返す。

import {
    aggregatePlayerStats,
    type AggregatedPlayerStats,
    type PlayerGameRecord,
} from './playerStatsAnalysis';
import type { SavedTeam } from './teamStorage';
import type {
    PersonalChild,
    PersonalChildLink,
    PersonalData,
    PersonalGameKind,
    PersonalRecord,
} from './personalStorage';

export type LinkStatus =
    | { kind: 'linked'; card: AggregatedPlayerStats }
    | { kind: 'noGamesYet' }
    | { kind: 'broken' };

/** 非表示の選手も含めてカードを集める（保護者の子どもが非表示でも取り込めるように） */
function loadCards(team: SavedTeam): AggregatedPlayerStats[] {
    return aggregatePlayerStats(team, undefined, undefined, { includeHidden: true });
}

/**
 * つながり1件を本体の選手カードに解決する。
 * cardKey があるのにカードが無いときは、名前で追い直さず broken にする
 * （別人に黙ってつなぎ替わるのを避ける。設計書 5.1）。
 */
export function resolveLink(link: PersonalChildLink, teams: SavedTeam[]): LinkStatus {
    const team = teams.find(t => t.id === link.teamId);
    if (!team) return { kind: 'broken' };

    const cards = loadCards(team);

    if (link.cardKey !== null) {
        const card = cards.find(c => c.playerKey === link.cardKey);
        return card ? { kind: 'linked', card } : { kind: 'broken' };
    }

    const sameName = cards.filter(c => c.name === link.rosterName);
    if (sameName.length === 1) return { kind: 'linked', card: sameName[0] };
    if (sameName.length > 1) {
        const sameNumber = sameName.filter(c => c.number === link.rosterNumber);
        // 同名が複数いて背番号でも絞れないなら、誰か決められないので切れた扱い
        return sameNumber.length === 1
            ? { kind: 'linked', card: sameNumber[0] }
            : { kind: 'broken' };
    }

    const onRoster = team.players.some(p => p.name === link.rosterName);
    return onRoster ? { kind: 'noGamesYet' } : { kind: 'broken' };
}

export interface ImportCandidate {
    teamId: string;
    record: PlayerGameRecord;
    alreadyImported: boolean;
}

/** 子どものつながり先すべてから、取り込める試合を新しい順に並べる */
export function listImportCandidates(
    child: PersonalChild,
    teams: SavedTeam[],
    records: PersonalRecord[],
): ImportCandidate[] {
    const imported = new Set(
        records.filter(r => r.childId === child.id && r.sourceGameId !== undefined).map(r => r.sourceGameId),
    );
    const out: ImportCandidate[] = [];
    for (const link of child.links) {
        const status = resolveLink(link, teams);
        if (status.kind !== 'linked') continue;
        for (const record of status.card.gameHistory) {
            out.push({
                teamId: link.teamId,
                record,
                alreadyImported: imported.has(record.gameId),
            });
        }
    }
    // 日付は ISO 文字列。Date に直して比べる（同時刻は元の並びを保つ）
    return out.sort((a, b) => new Date(b.record.date).getTime() - new Date(a.record.date).getTime());
}

/** 選んだ候補を子どもの記録として写す。取り込み済みの候補は無視する。元の data は変えない */
export function importCandidates(
    data: PersonalData,
    child: PersonalChild,
    picked: ImportCandidate[],
    kind: PersonalGameKind,
): PersonalData {
    const seen = new Set(
        data.records.filter(r => r.childId === child.id && r.sourceGameId !== undefined).map(r => r.sourceGameId),
    );
    const added: PersonalRecord[] = [];
    for (const cand of picked) {
        if (cand.alreadyImported || seen.has(cand.record.gameId)) continue;
        seen.add(cand.record.gameId);
        added.push({
            ...cand.record,
            childId: child.id,
            kind,
            source: 'imported',
            sourceGameId: cand.record.gameId,
        });
    }
    return { ...data, records: [...data.records, ...added] };
}

/**
 * cardKey が null のつながりのうち、名前などで一意に解決できたものの cardKey を確定する。
 * 確定後は resolveLink の規則2・3で見るので、名簿の改名などで別人につながり直さない。
 */
export function refreshCardKeys(
    data: PersonalData,
    teams: SavedTeam[],
): { data: PersonalData; changed: boolean } {
    let changed = false;
    const children = data.children.map(child => {
        let childChanged = false;
        const links = child.links.map(link => {
            if (link.cardKey !== null) return link;
            const status = resolveLink(link, teams);
            if (status.kind !== 'linked') return link;
            childChanged = true;
            return { ...link, cardKey: status.card.playerKey };
        });
        if (!childChanged) return child;
        changed = true;
        return { ...child, links };
    });
    return changed ? { data: { ...data, children }, changed } : { data, changed };
}
