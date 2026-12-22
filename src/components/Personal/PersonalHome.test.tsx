import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { PersonalHome, toGameHistory } from './PersonalHome';
import { createInitialStats } from '../../types/game';
import {
    PERSONAL_KEY,
    PERSONAL_SESSION_KEY,
    type PersonalRecord,
} from '../../utils/personalStorage';

function rec(over: Partial<PersonalRecord> & { gameId: string }): PersonalRecord {
    return {
        date: new Date(2026, 5, 1).toISOString(),
        opponent: '相手A',
        stats: { ...createInitialStats(), points: 10 },
        result: 'win', teamScore: 30, opponentScore: 20,
        quartersPlayed: 4, fouls: 0, fouledOut: false,
        childId: 'c1', kind: 'practice', source: 'personal',
        ...over,
    };
}

const children = [
    { id: 'c1', name: '太郎', number: 4, links: [] },
    { id: 'c2', name: '花子', number: 5, links: [] },
];

function seed(records: PersonalRecord[], kids = children) {
    localStorage.setItem(PERSONAL_KEY, JSON.stringify({ children: kids, records }));
}

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('toGameHistory', () => {
    const records = [
        rec({ gameId: 'g1', date: new Date(2026, 5, 1).toISOString(), kind: 'practice' }),
        rec({ gameId: 'g2', date: new Date(2026, 5, 3).toISOString(), kind: 'official' }),
        rec({ gameId: 'g3', date: new Date(2026, 5, 2).toISOString(), kind: 'official' }),
        rec({ gameId: 'g4', date: new Date(2026, 5, 4).toISOString(), childId: 'c2' }),
    ];
    it('新しい順で、filter=official なら公式戦だけ', () => {
        expect(toGameHistory(records, 'c1', 'all').map(r => r.gameId)).toEqual(['g2', 'g3', 'g1']);
        expect(toGameHistory(records, 'c1', 'official').map(r => r.gameId)).toEqual(['g2', 'g3']);
        expect(toGameHistory(records, 'c1', 'practice').map(r => r.gameId)).toEqual(['g1']);
    });
});

describe('PersonalHome', () => {
    it('注意書きと入口ボタンが出る', () => {
        seed([rec({ gameId: 'g1' })]);
        const onNavigate = vi.fn();
        render(<PersonalHome onNavigate={onNavigate} />);
        expect(screen.getByText('パーソナルで記録した試合は、チーム全体の解析には反映されません')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /記録を始める/ }));
        expect(onNavigate).toHaveBeenCalledWith('record');
        fireEvent.click(screen.getByRole('button', { name: /チームの試合から取り込む/ }));
        expect(onNavigate).toHaveBeenCalledWith('import');
        fireEvent.click(screen.getByRole('button', { name: /子どもの管理/ }));
        expect(onNavigate).toHaveBeenCalledWith('children');
    });

    it('子どもを切り替えると表示が切り替わる', () => {
        seed([
            rec({ gameId: 'g1', opponent: '太郎の相手' }),
            rec({ gameId: 'g2', opponent: '花子の相手', childId: 'c2' }),
        ]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.getByText(/太郎の相手/)).toBeTruthy();
        expect(screen.queryByText(/花子の相手/)).toBeNull();
        fireEvent.click(screen.getByRole('radio', { name: /花子/ }));
        expect(screen.getByText(/花子の相手/)).toBeTruthy();
        expect(screen.queryByText(/太郎の相手/)).toBeNull();
    });

    it('記録0件なら「まだ記録がありません」', () => {
        seed([]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.getByText('まだ記録がありません')).toBeTruthy();
    });

    it('子どもが未登録なら子どもの管理への案内を出す', () => {
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.getByText(/子どもを登録/)).toBeTruthy();
        expect(screen.queryByText('まだ記録がありません')).toBeNull();
    });

    it('絞り込みで一覧が変わる', () => {
        seed([
            rec({ gameId: 'g1', opponent: '練習の相手', kind: 'practice' }),
            rec({ gameId: 'g2', opponent: '公式の相手', kind: 'official' }),
        ]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        fireEvent.click(screen.getByRole('radio', { name: '公式戦' }));
        expect(screen.queryByText(/練習の相手/)).toBeNull();
        expect(screen.getByText(/公式の相手/)).toBeTruthy();
    });

    it('取り込みの記録には印が付く', () => {
        seed([rec({ gameId: 'g1', source: 'imported', sourceGameId: 'x' })]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.getByText('取り込み')).toBeTruthy();
    });

    it('削除を確認すると1件減り、保存される', () => {
        seed([
            rec({ gameId: 'g1', opponent: '消す相手' }),
            rec({ gameId: 'g2', opponent: '残す相手' }),
        ]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        const before = localStorage.getItem(PERSONAL_KEY);
        fireEvent.click(screen.getByRole('button', { name: /消す相手.*削除/ }));
        expect(screen.getByText(/消す相手/, { selector: 'p' })).toBeTruthy();
        expect(localStorage.getItem(PERSONAL_KEY)).toBe(before);
        const dialog = screen.getByRole('dialog');
        fireEvent.click(within(dialog).getByRole('button', { name: '削除する' }));
        expect(screen.queryByText(/消す相手/)).toBeNull();
        expect(screen.getByText(/残す相手/)).toBeTruthy();
        expect(JSON.parse(localStorage.getItem(PERSONAL_KEY)!).records).toHaveLength(1);
    });

    it('開いただけでは保存しない', () => {
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(localStorage.getItem(PERSONAL_KEY)).toBeNull();
    });

    it('記録中のセッションがあると「記録を再開」が出る', () => {
        seed([rec({ gameId: 'g1' })]);
        localStorage.setItem(PERSONAL_SESSION_KEY, JSON.stringify({
            gameId: 's1', date: new Date(2026, 5, 5).toISOString(), opponent: 'X',
            kind: 'practice', childIds: ['c1'], entries: [],
        }));
        const onNavigate = vi.fn();
        render(<PersonalHome onNavigate={onNavigate} />);
        expect(screen.queryByRole('button', { name: /記録を始める/ })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /記録を再開/ }));
        expect(onNavigate).toHaveBeenCalledWith('record');
    });

    it('外した子は切り替えに出ず、全員外していれば登録を案内する', () => {
        seed([rec({ gameId: 'g1' })], [
            { ...children[0], archived: true } as never,
            children[1],
        ]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.queryByRole('radio', { name: /太郎/ })).toBeNull();
        expect(screen.queryByRole('group', { name: '子ども' })).toBeNull();
        cleanup();
        seed([], [{ ...children[0], archived: true } as never]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.getByText(/まず「子どもの管理」で子どもを登録/)).toBeTruthy();
    });
});
