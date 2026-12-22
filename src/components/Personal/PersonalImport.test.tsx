import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { PersonalImport } from './PersonalImport';
import * as storage from '../../utils/personalStorage';
import { PERSONAL_KEY, type PersonalData } from '../../utils/personalStorage';
import { saveGameResult } from '../../utils/gameHistoryStorage';
import { createTeam, createPlayer } from '../../types/game';

const stamp = '2026-01-01T00:00:00.000Z';
const mkTeam = (id: string, name: string, players: { n: number; name: string }[]) => ({
    id, name, coachName: '', assistantCoachName: '',
    players: players.map(p => ({ number: p.n, name: p.name, isCaptain: false })),
    createdAt: stamp, updatedAt: stamp,
});

function seedTeams(...teams: ReturnType<typeof mkTeam>[]) {
    localStorage.setItem('minibasket-my-teams', JSON.stringify(teams));
}
function seedPersonal(data: PersonalData) {
    localStorage.setItem(PERSONAL_KEY, JSON.stringify(data));
}
const saved = (): PersonalData => JSON.parse(localStorage.getItem(PERSONAL_KEY)!);

function recordGame(opponent: string, points: number, date: Date) {
    const teamA = createTeam('teamA', 'Xチーム', 'コーチ');
    teamA.isMyTeam = true;
    const player = createPlayer('teamA-player-0', 4, '太郎', true);
    player.stats.points = points;
    teamA.players = [player];
    const teamB = createTeam('teamB', opponent, '相手コーチ');
    teamB.players = [createPlayer('teamB-player-0', 6, '相手選手', true)];
    saveGameResult('テスト大会', teamA, teamB, [], [], [], date);
}

const child = (cardKey: string | null, teamId = 't1', rosterName = '太郎') => ({
    id: 'c1', name: '太郎', number: 4,
    links: [{ teamId, cardKey, rosterName, rosterNumber: 4 }],
});

beforeEach(() => localStorage.clear());
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe('PersonalImport', () => {
    it('候補が新しい順に並ぶ', () => {
        seedTeams(mkTeam('t1', 'Xチーム', [{ n: 4, name: '太郎' }]));
        recordGame('古い相手', 6, new Date('2026-05-01'));
        recordGame('新しい相手', 8, new Date('2026-06-15'));
        seedPersonal({ children: [child('太郎')], records: [] });
        render(<PersonalImport onDone={vi.fn()} />);
        const texts = screen.getAllByRole('checkbox').map(b => b.closest('label')!.textContent ?? '');
        expect(texts).toHaveLength(2);
        expect(texts[0]).toContain('新しい相手');
        expect(texts[1]).toContain('古い相手');
    });

    it('取り込み済みの行は「取り込み済み」と出て、選べない', () => {
        seedTeams(mkTeam('t1', 'Xチーム', [{ n: 4, name: '太郎' }]));
        recordGame('相手A', 6, new Date('2026-05-01'));
        seedPersonal({ children: [child('太郎')], records: [] });
        const first = render(<PersonalImport onDone={vi.fn()} />);
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('button', { name: '取り込む' }));
        first.unmount();
        render(<PersonalImport onDone={vi.fn()} />);
        const box = screen.getByRole('checkbox') as HTMLInputElement;
        expect(box.disabled).toBe(true);
        expect(screen.getByText(/取り込み済み/)).toBeTruthy();
    });

    it('2試合を選んで取り込むと、記録が2件増え、kind が選んだ種別になる', () => {
        seedTeams(mkTeam('t1', 'Xチーム', [{ n: 4, name: '太郎' }]));
        recordGame('相手A', 6, new Date('2026-05-01'));
        recordGame('相手B', 8, new Date('2026-06-15'));
        seedPersonal({ children: [child('太郎')], records: [] });
        render(<PersonalImport onDone={vi.fn()} />);
        // 初期値は公式戦
        expect((screen.getByRole('radio', { name: '公式戦' }) as HTMLInputElement).checked).toBe(true);
        fireEvent.click(screen.getByRole('radio', { name: '練習試合' }));
        screen.getAllByRole('checkbox').forEach(b => fireEvent.click(b));
        fireEvent.click(screen.getByRole('button', { name: '取り込む' }));
        expect(screen.getByText('2試合を取り込みました')).toBeTruthy();
        const recs = saved().records;
        expect(recs).toHaveLength(2);
        expect(recs.every(r => r.kind === 'practice' && r.source === 'imported')).toBe(true);
    });

    it('初期値の公式戦で取り込める', () => {
        seedTeams(mkTeam('t1', 'Xチーム', [{ n: 4, name: '太郎' }]));
        recordGame('相手A', 6, new Date('2026-05-01'));
        seedPersonal({ children: [child('太郎')], records: [] });
        render(<PersonalImport onDone={vi.fn()} />);
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('button', { name: '取り込む' }));
        expect(saved().records[0].kind).toBe('official');
    });

    it('選ばないと取り込めない。一覧の下に、取り直しの案内が出る', () => {
        seedTeams(mkTeam('t1', 'Xチーム', [{ n: 4, name: '太郎' }]));
        recordGame('相手A', 6, new Date('2026-05-01'));
        seedPersonal({ children: [child('太郎')], records: [] });
        render(<PersonalImport onDone={vi.fn()} />);
        expect((screen.getByRole('button', { name: '取り込む' }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText(/記録を消してから取り込み直/)).toBeTruthy();
    });

    it('保存に失敗したら、成功とは言わずエラーを出す', () => {
        seedTeams(mkTeam('t1', 'Xチーム', [{ n: 4, name: '太郎' }]));
        recordGame('相手A', 6, new Date('2026-05-01'));
        seedPersonal({ children: [child('太郎')], records: [] });
        render(<PersonalImport onDone={vi.fn()} />);
        vi.spyOn(storage, 'savePersonalData').mockReturnValue(false);
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('button', { name: '取り込む' }));
        expect(screen.getByRole('alert')).toBeTruthy();
        expect(screen.queryByText(/取り込みました/)).toBeNull();
    });

    it('noGamesYet では、まだ記録がない案内が出る', () => {
        seedTeams(mkTeam('t1', 'Xチーム', [{ n: 4, name: '太郎' }]));
        seedPersonal({ children: [child(null)], records: [] });
        render(<PersonalImport onDone={vi.fn()} />);
        expect(screen.getByText('チームの試合にまだ記録がありません')).toBeTruthy();
        expect(screen.queryByRole('checkbox')).toBeNull();
    });

    it('broken では、子どもの管理へ案内する', () => {
        seedTeams(mkTeam('t1', 'Xチーム', [{ n: 4, name: '太郎' }]));
        seedPersonal({ children: [child('消えた', 't1')], records: [] });
        const onDone = vi.fn();
        render(<PersonalImport onDone={onDone} />);
        expect(screen.getByText(/子どもの管理/)).toBeTruthy();
        expect(screen.queryByRole('checkbox')).toBeNull();
    });

    it('子どもがいなければ、登録の案内が出る', () => {
        render(<PersonalImport onDone={vi.fn()} />);
        expect(screen.getByText(/子どもが登録されていません/)).toBeTruthy();
    });

    it('外した子は子どもの選択に出ず、全員外していれば登録を案内する', () => {
        seedTeams(mkTeam('t1', 'Xチーム', [{ n: 4, name: '太郎' }, { n: 5, name: '次郎' }]));
        seedPersonal({
            children: [
                { ...child('太郎'), archived: true },
                { id: 'c2', name: '次郎', number: 5, links: [] },
                { id: 'c3', name: '三郎', number: 6, links: [] },
            ],
            records: [],
        });
        render(<PersonalImport onDone={vi.fn()} />);
        expect(screen.queryByRole('radio', { name: /太郎/ })).toBeNull();
        expect(screen.getByRole('radio', { name: /次郎/ })).toBeTruthy();
        cleanup();
        seedPersonal({ children: [{ ...child('太郎'), archived: true }], records: [] });
        render(<PersonalImport onDone={vi.fn()} />);
        expect(screen.getByText(/子どもが登録されていません/)).toBeTruthy();
    });
});
