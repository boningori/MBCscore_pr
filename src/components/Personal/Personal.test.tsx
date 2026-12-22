import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { Personal } from './Personal';
import { closeTopModal } from '../Modal/modalStack';
import { PERSONAL_KEY } from '../../utils/personalStorage';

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
        expect(screen.getByRole('button', { name: /チームの試合から取り込む/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: /子どもの管理/ })).toBeTruthy();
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
        fireEvent.click(screen.getByRole('button', { name: /子どもの管理/ }));
        expect(screen.getByRole('heading', { name: /子どもの管理/ })).toBeTruthy();

        act(() => { closeTopModal(); });

        expect(screen.getByRole('button', { name: /記録を始める/ })).toBeTruthy();
        expect(onBack).not.toHaveBeenCalled();
    });

    it('記録・取り込みのサブビューにも戻るボタンがある', () => {
        render(<Personal onBack={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /記録を始める/ }));
        fireEvent.click(screen.getByRole('button', { name: /戻る/ }));
        fireEvent.click(screen.getByRole('button', { name: /チームの試合から取り込む/ }));
        fireEvent.click(screen.getByRole('button', { name: /戻る/ }));
        expect(screen.getByRole('button', { name: /記録を始める/ })).toBeTruthy();
    });

    it('ホームの戻るボタンで onBack が呼ばれる', () => {
        const onBack = vi.fn();
        render(<Personal onBack={onBack} />);
        fireEvent.click(screen.getByRole('button', { name: /ホーム/ }));
        expect(onBack).toHaveBeenCalled();
    });
});
