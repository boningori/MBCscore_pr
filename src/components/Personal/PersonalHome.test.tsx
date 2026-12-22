import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { PersonalHome } from './PersonalHome';
import { toGameHistory } from '../../utils/personalStats';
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
    it('その子の記録を、種別に関係なく新しい順で返す', () => {
        expect(toGameHistory(records, 'c1').map(r => r.gameId)).toEqual(['g2', 'g3', 'g1']);
    });
});

describe('PersonalHome', () => {
    it('「記録を始める」の上にパーソナルモードの説明が出る', () => {
        render(<PersonalHome onNavigate={vi.fn()} />);
        const text = screen.getByText(/選んだ選手（1〜5人）のスタッツだけを記録/);
        const start = screen.getByRole('button', { name: '記録を始める' });
        expect(text.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('表示する選手の切り替えは、入口ボタンと注意書きの下、成績のすぐ上に出る', () => {
        seed([rec({ gameId: 'g1' })]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        const group = screen.getByRole('group', { name: '表示する選手' });
        const notice = screen.getByText(/チーム全体の解析には反映されません/);
        const start = screen.getByRole('button', { name: '記録を始める' });
        const form = screen.getByText(/直近フォーム/);
        expect(start.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(notice.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(group.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('入口ボタンは同じ大きさの格子に並ぶ。途中の記録がないときは「記録を始める」だけが横いっぱい', () => {
        const { container, unmount } = render(<PersonalHome onNavigate={vi.fn()} />);
        let btns = [...container.querySelectorAll('.personal-menu > button')];
        expect(btns.map(b => b.textContent)).toEqual(['記録を始める', '過去の試合結果から取り込む', '選手の登録']);
        expect(btns.every(b => b.classList.contains('personal-menu-btn'))).toBe(true);
        expect(btns[0].classList.contains('personal-menu-wide')).toBe(true);
        expect(btns.slice(1).some(b => b.classList.contains('personal-menu-wide'))).toBe(false);
        unmount();
        localStorage.setItem(PERSONAL_SESSION_KEY, JSON.stringify({
            gameId: 's1', date: '2026-06-05', opponent: 'X',
            kind: 'practice', childIds: ['c1'], entries: [],
        }));
        const second = render(<PersonalHome onNavigate={vi.fn()} />);
        btns = [...second.container.querySelectorAll('.personal-menu > button')];
        expect(btns.map(b => b.textContent)).toEqual(['記録を再開', '記録をやめる', '過去の試合結果から取り込む', '選手の登録']);
        expect(btns.some(b => b.classList.contains('personal-menu-wide'))).toBe(false);
    });

    it('注意書きと入口ボタンが出る', () => {
        seed([rec({ gameId: 'g1' })]);
        const onNavigate = vi.fn();
        render(<PersonalHome onNavigate={onNavigate} />);
        expect(screen.getByText('パーソナルで記録した試合は、チーム全体の解析には反映されません')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /記録を始める/ }));
        expect(onNavigate).toHaveBeenCalledWith('record');
        fireEvent.click(screen.getByRole('button', { name: /過去の試合結果から取り込む/ }));
        expect(onNavigate).toHaveBeenCalledWith('import');
        fireEvent.click(screen.getByRole('button', { name: /選手の登録/ }));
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

    it('子どもが未登録なら選手の登録への案内を出す', () => {
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.getByText(/選手を登録/)).toBeTruthy();
        expect(screen.queryByText('まだ記録がありません')).toBeNull();
    });

    it('公式戦・練習試合の絞り込みは出さず、どちらの記録も一覧に出る', () => {
        seed([
            rec({ gameId: 'g1', opponent: '練習の相手', kind: 'practice' }),
            rec({ gameId: 'g2', opponent: '公式の相手', kind: 'official' }),
        ]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.queryByRole('radio', { name: '公式戦' })).toBeNull();
        expect(screen.queryByText('絞り込み')).toBeNull();
        expect(screen.getByText(/練習の相手/)).toBeTruthy();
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

    it('途中の記録があると、日付・相手・入力件数を案内する', () => {
        seed([rec({ gameId: 'g1' })]);
        localStorage.setItem(PERSONAL_SESSION_KEY, JSON.stringify({
            gameId: 's1', date: '2026-06-05', opponent: 'Xクラブ',
            kind: 'practice', childIds: ['c1'],
            entries: [{ id: 'e1', childId: 'c1', action: 'AST' }, { id: 'e2', childId: 'c1', action: '2P' }],
        }));
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.getByText('途中の記録があります（2026/06/05 対 Xクラブ・入力2件）')).toBeTruthy();
    });

    it('ホームの「記録をやめる」で途中の記録を消すと、「記録を始める」に戻る', () => {
        seed([rec({ gameId: 'g1' })]);
        localStorage.setItem(PERSONAL_SESSION_KEY, JSON.stringify({
            gameId: 's1', date: '2026-06-05', opponent: 'X',
            kind: 'practice', childIds: ['c1'], entries: [],
        }));
        render(<PersonalHome onNavigate={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: '記録をやめる' }));
        const dialog = screen.getByRole('dialog');
        // 続けるを選べば何も消えない
        fireEvent.click(within(dialog).getByRole('button', { name: '続ける' }));
        expect(localStorage.getItem(PERSONAL_SESSION_KEY)).not.toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '記録をやめる' }));
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'やめる' }));
        expect(localStorage.getItem(PERSONAL_SESSION_KEY)).toBeNull();
        expect(screen.queryByText(/途中の記録があります/)).toBeNull();
        expect(screen.getByRole('button', { name: '記録を始める' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: '記録をやめる' })).toBeNull();
    });

    it('記録の一覧には件数つきの見出しが付く', () => {
        seed([rec({ gameId: 'g1' }), rec({ gameId: 'g2' })]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.getByRole('heading', { name: '試合の記録（2試合）' })).toBeTruthy();
    });

    it('途中の記録がなければ案内も「記録をやめる」も出ない', () => {
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.queryByText(/途中の記録があります/)).toBeNull();
        expect(screen.queryByRole('button', { name: '記録をやめる' })).toBeNull();
    });

    it('外した子は切り替えに出ず、全員外していれば登録を案内する', () => {
        seed([rec({ gameId: 'g1' })], [
            { ...children[0], archived: true } as never,
            children[1],
        ]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.queryByRole('radio', { name: /太郎/ })).toBeNull();
        expect(screen.queryByRole('group', { name: '表示する選手' })).toBeNull();
        cleanup();
        seed([], [{ ...children[0], archived: true } as never]);
        render(<PersonalHome onNavigate={vi.fn()} />);
        expect(screen.getByText(/まず「選手の登録」で選手を登録/)).toBeTruthy();
    });
});
