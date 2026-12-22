import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';
import { Personal } from './Personal';
import { closeTopModal } from '../Modal/modalStack';
import { PERSONAL_KEY, PERSONAL_SESSION_KEY } from '../../utils/personalStorage';

const team = {
    id: 't1', name: 'レッドミニバス', coachName: '', assistantCoachName: '',
    players: [
        { number: 4, name: '山田太郎', isCaptain: false },
        { number: 5, name: '鈴木花子', isCaptain: false },
    ],
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
};

beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('minibasket-my-teams', JSON.stringify([team]));
});
afterEach(cleanup);

describe('Personal: 入口', () => {
    it('見出しと固定の注意書きと3つの入口が出る', () => {
        render(<Personal onBack={vi.fn()} />);
        expect(screen.getByRole('heading', { name: /パーソナル/ })).toBeTruthy();
        expect(screen.getByText('パーソナルで記録した試合は、チーム全体の解析には反映されません')).toBeTruthy();
        expect(screen.getByRole('button', { name: /記録を始める/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: /過去の試合結果から取り込む/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: /選手の登録/ })).toBeTruthy();
    });

    it('開いただけでは保存領域を作らない', () => {
        render(<Personal onBack={vi.fn()} />);
        expect(localStorage.getItem(PERSONAL_KEY)).toBeNull();
    });

    it('起動時に cardKey を確定できたら保存する', () => {
        // 本体に記録がある選手は、名前で一意に解決できた時点で cardKey が入る
        localStorage.setItem('minibasket-game-history', JSON.stringify([{
            id: 'g1', date: new Date(2026, 5, 5).toISOString(), gameName: 'g1',
            teamA: {
                ...team, color: 'white', teamFouls: [0, 0, 0, 0], timeouts: [],
                players: [{
                    id: 'p4', number: 4, name: '山田太郎', isCaptain: false,
                    stats: { points: 2 }, fouls: [], isOnCourt: false,
                    quartersPlayed: ['starter', '', '', ''],
                }],
            },
            teamB: { id: 'tb', name: 'B', color: 'blue', coachName: '', players: [], teamFouls: [0, 0, 0, 0], timeouts: [] },
            finalScore: { teamA: 30, teamB: 20 }, scoreHistory: [], statHistory: [], foulHistory: [],
        }]));
        localStorage.setItem(PERSONAL_KEY, JSON.stringify({
            children: [{ id: 'c1', name: '太郎', number: 4, links: [{ teamId: 't1', cardKey: null, rosterName: '山田太郎', rosterNumber: 4 }] }],
            records: [],
        }));
        render(<Personal onBack={vi.fn()} />);
        const saved = JSON.parse(localStorage.getItem(PERSONAL_KEY)!);
        expect(saved.children[0].links[0].cardKey).not.toBeNull();
    });

    it('サブビューで端末の戻る操作をすると、パーソナルのホームへ戻る', () => {
        const onBack = vi.fn();
        render(<Personal onBack={onBack} />);
        fireEvent.click(screen.getByRole('button', { name: /選手の登録/ }));
        expect(screen.getByRole('heading', { name: /選手の登録/ })).toBeTruthy();

        act(() => { closeTopModal(); });

        expect(screen.getByRole('button', { name: /記録を始める/ })).toBeTruthy();
        expect(onBack).not.toHaveBeenCalled();
    });

    it('記録・取り込みのサブビューにも戻るボタンがある', () => {
        render(<Personal onBack={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /記録を始める/ }));
        fireEvent.click(screen.getByRole('button', { name: /戻る/ }));
        fireEvent.click(screen.getByRole('button', { name: /過去の試合結果から取り込む/ }));
        fireEvent.click(screen.getByRole('button', { name: /戻る/ }));
        expect(screen.getByRole('button', { name: /記録を始める/ })).toBeTruthy();
    });

    it('ホームの戻るボタンで onBack が呼ばれる', () => {
        const onBack = vi.fn();
        render(<Personal onBack={onBack} />);
        fireEvent.click(screen.getByRole('button', { name: /ホーム/ }));
        expect(onBack).toHaveBeenCalled();
    });

describe('Personal: 記録画面の見出し', () => {
    const child = { id: 'c1', name: '太郎', number: 4, links: [] };
    beforeEach(() => {
        localStorage.setItem(PERSONAL_KEY, JSON.stringify({ children: [child], records: [] }));
    });

    it('開始前は「記録を始める」、始めると「記録中」になる', () => {
        render(<Personal onBack={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /記録を始める/ }));
        expect(screen.getByRole('heading', { name: '記録を始める' })).toBeTruthy();
        fireEvent.click(screen.getByRole('checkbox', { name: /太郎/ }));
        fireEvent.click(screen.getByRole('button', { name: '記録を始める' }));
        expect(screen.getByRole('heading', { name: '記録中' })).toBeTruthy();
    });

    it('記録を再開したときは「記録中」と出る', () => {
        localStorage.setItem(PERSONAL_SESSION_KEY, JSON.stringify({
            gameId: 'pgame_1', date: '2026-12-22', opponent: '相手', kind: 'practice',
            childIds: ['c1'], entries: [],
        }));
        render(<Personal onBack={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /記録を再開/ }));
        expect(screen.getByRole('heading', { name: '記録中' })).toBeTruthy();
    });
});

describe('Personal: 保存の食い違い', () => {
    const child = { id: 'c1', name: '太郎', number: 4, links: [] };
    const mk = (gameId: string, opponent: string, date = new Date(2026, 5, 1).toISOString()) => ({
        gameId, date, opponent,
        stats: { points: 2 }, result: 'win', teamScore: 30, opponentScore: 20,
        quartersPlayed: 4, fouls: 0, fouledOut: false,
        childId: 'c1', kind: 'practice', source: 'personal',
    });
    const stored = () => JSON.parse(localStorage.getItem(PERSONAL_KEY)!);

    const addChild = () => {
        fireEvent.click(screen.getByRole('button', { name: /選手の登録/ }));
        fireEvent.click(screen.getByRole('button', { name: 'マイチームの選手から登録' }));
        fireEvent.click(screen.getByRole('button', { name: /鈴木花子/ }));
    };

    it('ホームで削除した記録が、選手の登録の保存で戻らない', () => {
        localStorage.setItem(PERSONAL_KEY, JSON.stringify({ children: [child], records: [mk('g1', '消す相手'), mk('g2', '残す相手')] }));
        render(<Personal onBack={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /消す相手.*削除/ }));
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '削除する' }));
        addChild();
        expect(stored().children).toHaveLength(2);
        expect(stored().records.map((r: { gameId: string }) => r.gameId)).toEqual(['g2']);
    });

    it('マウント後に別画面が保存した記録が、選手の登録の保存で消えない', () => {
        localStorage.setItem(PERSONAL_KEY, JSON.stringify({ children: [child], records: [] }));
        render(<Personal onBack={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /記録を始める/ }));
        // 記録画面での保存を模す
        localStorage.setItem(PERSONAL_KEY, JSON.stringify({ children: [child], records: [mk('g9', '新しい相手')] }));
        fireEvent.click(screen.getByRole('button', { name: /戻る/ }));
        addChild();
        expect(stored().children).toHaveLength(2);
        expect(stored().records.map((r: { gameId: string }) => r.gameId)).toEqual(['g9']);
    });

    it('同じ日付・相手の記録は、押した1件だけ消える', () => {
        localStorage.setItem(PERSONAL_KEY, JSON.stringify({ children: [child], records: [mk('g1', '同じ相手'), mk('g2', '同じ相手')] }));
        render(<Personal onBack={vi.fn()} />);
        fireEvent.click(screen.getAllByRole('button', { name: /同じ相手.*削除/ })[0]);
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '削除する' }));
        expect(stored().records).toHaveLength(1);
        expect(screen.getAllByRole('button', { name: /同じ相手.*削除/ })).toHaveLength(1);
    });
});

describe('Personal: 外した子の記録', () => {
    const child = { id: 'c1', name: '太郎', number: 4, links: [{ teamId: 't1', cardKey: null, rosterName: '山田太郎', rosterNumber: 4 }] };
    const rec = {
        gameId: 'g1', date: new Date(2026, 5, 1).toISOString(), opponent: '残る相手',
        stats: { points: 2 }, result: 'win', teamScore: 30, opponentScore: 20,
        quartersPlayed: 4, fouls: 0, fouledOut: false,
        childId: 'c1', kind: 'practice', source: 'personal',
    };

    it('記録は残すで外すとホームから消え、戻すと同じ子の記録が再び出る', () => {
        localStorage.setItem(PERSONAL_KEY, JSON.stringify({ children: [child], records: [rec] }));
        render(<Personal onBack={vi.fn()} />);
        expect(screen.getByText(/残る相手/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /選手の登録/ }));
        fireEvent.click(screen.getByRole('button', { name: '外す' }));
        fireEvent.click(screen.getByRole('button', { name: '記録は残す' }));
        fireEvent.click(screen.getByRole('button', { name: /戻る/ }));
        expect(screen.queryByText(/残る相手/)).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /選手の登録/ }));
        fireEvent.click(screen.getByRole('button', { name: /戻す/ }));
        fireEvent.click(screen.getByRole('button', { name: /戻る/ }));
        expect(screen.getByText(/残る相手/)).toBeTruthy();
    });
});

describe('Personal: 選手の登録の保存失敗', () => {
    it('保存できなかったときは画面を変えず、alert で知らせる', () => {
        const realSet = Storage.prototype.setItem;
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
            if (k === PERSONAL_KEY) throw new Error('quota');
            return realSet.call(this, k, v);
        });
        render(<Personal onBack={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /選手の登録/ }));
        fireEvent.click(screen.getByRole('button', { name: 'マイチームの選手から登録' }));
        fireEvent.click(screen.getByRole('button', { name: /鈴木花子/ }));
        expect(screen.getByRole('alert').textContent).toContain('保存できませんでした');
        expect(screen.queryByRole('button', { name: /^外す$/ })).toBeNull();
        vi.restoreAllMocks();
    });
});
});
