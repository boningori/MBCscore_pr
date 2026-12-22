import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { PersonalRecorder } from './PersonalRecorder';

// スマホ幅（375px）では本体は 'simple' を返す。パーソナルは幅に関係なく全ボタンを出す
vi.mock('../../hooks/useGameMode', () => ({
    useGameMode: () => ({ gameMode: 'simple', setGameMode: () => {} }),
}));
import {
    PERSONAL_KEY, PERSONAL_SESSION_KEY, loadPersonalSession, loadPersonalData,
} from '../../utils/personalStorage';

const child = (id: string, name: string, number: number) => ({ id, name, number, links: [] });

function seedChildren(...list: ReturnType<typeof child>[]) {
    localStorage.setItem(PERSONAL_KEY, JSON.stringify({ children: list, records: [] }));
}

beforeEach(() => {
    localStorage.clear();
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

function startWith(names: string[]) {
    for (const n of names) fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(n) }));
    fireEvent.click(screen.getByRole('button', { name: '記録を始める' }));
}

function pressScore(label: '2P成功') {
    fireEvent.click(screen.getByRole('button', { name: '2Pシュート' }));
    fireEvent.click(screen.getByRole('button', { name: label }));
}

describe('PersonalRecorder: 開始フォーム', () => {
    beforeEach(() => seedChildren(child('c1', '太郎', 4), child('c2', '花子', 5)));

    it('開始フォームに注意書きが出る', () => {
        render(<PersonalRecorder onDone={vi.fn()} />);
        expect(screen.getByText('パーソナルで記録した試合は、チーム全体の解析には反映されません')).toBeTruthy();
    });

    it('外した子は出る子どもの選択に出ない', () => {
        localStorage.setItem(PERSONAL_KEY, JSON.stringify({
            children: [{ ...child('c1', '太郎', 4), archived: true }, child('c2', '花子', 5)],
            records: [],
        }));
        render(<PersonalRecorder onDone={vi.fn()} />);
        expect(screen.queryByRole('checkbox', { name: /太郎/ })).toBeNull();
        expect(screen.getByRole('checkbox', { name: /花子/ })).toBeTruthy();
    });

    it('日付が空だと開始できない', () => {
        render(<PersonalRecorder onDone={vi.fn()} />);
        fireEvent.click(screen.getByRole('checkbox', { name: /太郎/ }));
        const start = screen.getByRole('button', { name: '記録を始める' }) as HTMLButtonElement;
        expect(start.disabled).toBe(false);
        fireEvent.change(screen.getByLabelText('日付'), { target: { value: '' } });
        expect(start.disabled).toBe(true);
    });

    it('子どもを選ばないと開始できない', () => {
        render(<PersonalRecorder onDone={vi.fn()} />);
        const start = screen.getByRole('button', { name: '記録を始める' }) as HTMLButtonElement;
        expect(start.disabled).toBe(true);
        fireEvent.click(screen.getByRole('checkbox', { name: /太郎/ }));
        expect(start.disabled).toBe(false);
    });

    it('空の対戦相手は「相手」と保存される', () => {
        render(<PersonalRecorder onDone={vi.fn()} />);
        startWith(['太郎']);
        const s = loadPersonalSession();
        expect(s?.opponent).toBe('相手');
        expect(s?.kind).toBe('practice');
        expect(s?.childIds).toEqual(['c1']);
    });
});

describe('PersonalRecorder: 記録', () => {
    it('2P成功 → 子ども を押すと、その子の得点が2になる', () => {
        seedChildren(child('c1', '太郎', 4), child('c2', '花子', 5));
        render(<PersonalRecorder onDone={vi.fn()} />);
        startWith(['太郎', '花子']);
        pressScore('2P成功');
        fireEvent.click(screen.getByRole('button', { name: /太郎/ }));
        expect(screen.getByText(/太郎.*得点2/)).toBeTruthy();
        expect(screen.getByText(/花子.*得点0/)).toBeTruthy();
        expect(loadPersonalSession()?.entries).toHaveLength(1);
    });

    it('子どもが1人でアシストを押すと、集計行のアシストが1になり、直前の表示が出る。1つ戻すで消える', () => {
        seedChildren(child('c1', '太郎', 4));
        render(<PersonalRecorder onDone={vi.fn()} />);
        startWith(['太郎']);
        expect(screen.queryByText(/直前/)).toBeNull();
        expect(screen.getByText(/アシスト0/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /AST/ }));
        expect(screen.getByText(/アシスト1/)).toBeTruthy();
        expect(screen.getByText(/直前：アシスト（太郎）/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: '1つ戻す' }));
        expect(screen.getByText(/アシスト0/)).toBeTruthy();
        expect(screen.queryByText(/直前/)).toBeNull();
    });

    it('子どもが1人なら、アクションだけで記録される', () => {
        seedChildren(child('c1', '太郎', 4));
        render(<PersonalRecorder onDone={vi.fn()} />);
        startWith(['太郎']);
        pressScore('2P成功');
        expect(screen.getByText(/太郎.*得点2/)).toBeTruthy();
        expect(loadPersonalSession()?.entries[0].action).toBe('2P');
    });

    it('子ども選択と試合終了は、高さ固定の .app-container の外に置く', () => {
        seedChildren(child('c1', '太郎', 4), child('c2', '花子', 5));
        const { container } = render(<PersonalRecorder onDone={vi.fn()} />);
        startWith(['太郎', '花子']);
        pressScore('2P成功');
        const box = container.querySelector('.app-container')!;
        expect(box.querySelector('.action-buttons-container')).not.toBeNull();
        expect(box.contains(screen.getByRole('button', { name: /太郎/ }))).toBe(false);
        expect(box.contains(screen.getByRole('button', { name: '試合終了' }))).toBe(false);
    });

    it('ファウルはFOULを1件足し、合計に出る', () => {
        seedChildren(child('c1', '太郎', 4));
        render(<PersonalRecorder onDone={vi.fn()} />);
        startWith(['太郎']);
        fireEvent.click(screen.getByRole('button', { name: /ファウル/ }));
        expect(loadPersonalSession()?.entries.map(e => e.action)).toEqual(['FOUL']);
        expect(screen.getByText(/太郎.*ファウル1/)).toBeTruthy();
    });

    it('1つ戻すで直前の入力が消える', () => {
        seedChildren(child('c1', '太郎', 4));
        render(<PersonalRecorder onDone={vi.fn()} />);
        startWith(['太郎']);
        pressScore('2P成功');
        fireEvent.click(screen.getByRole('button', { name: '1つ戻す' }));
        expect(screen.getByText(/太郎.*得点0/)).toBeTruthy();
        expect(loadPersonalSession()?.entries).toHaveLength(0);
    });

    it('記録の途中で再マウントしても、入力が残っている', () => {
        seedChildren(child('c1', '太郎', 4));
        const first = render(<PersonalRecorder onDone={vi.fn()} />);
        startWith(['太郎']);
        pressScore('2P成功');
        first.unmount();
        render(<PersonalRecorder onDone={vi.fn()} />);
        expect(screen.getByText(/太郎.*得点2/)).toBeTruthy();
        expect(screen.queryByRole('button', { name: '記録を始める' })).toBeNull();
    });
});

describe('PersonalRecorder: 終了とやめる', () => {
    function recordOne() {
        seedChildren(child('c1', '太郎', 4));
        const onDone = vi.fn();
        render(<PersonalRecorder onDone={onDone} />);
        startWith(['太郎']);
        pressScore('2P成功');
        fireEvent.click(screen.getByRole('button', { name: '試合終了' }));
        fireEvent.change(screen.getByLabelText('自チームの点数'), { target: { value: '30' } });
        fireEvent.change(screen.getByLabelText('相手の点数'), { target: { value: '20' } });
        fireEvent.change(screen.getByLabelText(/太郎.*出場クォーター/), { target: { value: '3' } });
        return onDone;
    }

    it('試合終了で記録が保存され、セッションが消える', () => {
        const onDone = recordOne();
        fireEvent.click(screen.getByRole('button', { name: '保存する' }));
        const data = loadPersonalData();
        expect(data.records).toHaveLength(1);
        expect(data.records[0]).toMatchObject({
            childId: 'c1', teamScore: 30, opponentScore: 20, quartersPlayed: 3, result: 'win',
        });
        expect(data.records[0].stats.points).toBe(2);
        expect(localStorage.getItem(PERSONAL_SESSION_KEY)).toBeNull();
        expect(onDone).toHaveBeenCalled();
    });

    it('保存に失敗したらセッションは消えず、失敗を知らせる', () => {
        const onDone = recordOne();
        const orig = Storage.prototype.setItem;
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
            if (k === PERSONAL_KEY) throw new Error('quota');
            return orig.call(this, k, v);
        });
        fireEvent.click(screen.getByRole('button', { name: '保存する' }));
        expect(localStorage.getItem(PERSONAL_SESSION_KEY)).not.toBeNull();
        expect(onDone).not.toHaveBeenCalled();
        expect(screen.getByRole('alert').textContent).toMatch(/保存できませんでした/);
    });

    it('点数が範囲外なら保存できない', () => {
        recordOne();
        fireEvent.change(screen.getByLabelText('自チームの点数'), { target: { value: '1000' } });
        expect((screen.getByRole('button', { name: '保存する' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('記録をやめるは確認のうえセッションを消す', () => {
        seedChildren(child('c1', '太郎', 4));
        const onDone = vi.fn();
        render(<PersonalRecorder onDone={onDone} />);
        startWith(['太郎']);
        fireEvent.click(screen.getByRole('button', { name: '記録をやめる' }));
        expect(localStorage.getItem(PERSONAL_SESSION_KEY)).not.toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
        expect(localStorage.getItem(PERSONAL_SESSION_KEY)).toBeNull();
        expect(onDone).toHaveBeenCalled();
    });
});

describe('PersonalRecorder: スマホ幅でも全スタッツのボタンが出る', () => {
    it('リバウンド（OR/DR）・アシストのボタンがある', () => {
        seedChildren(child('c1', '太郎', 4));
        render(<PersonalRecorder onDone={vi.fn()} />);
        startWith(['太郎']);
        expect(screen.getByRole('button', { name: /OR/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: /DR/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: /AST/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: /STL/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: /BLK/ })).toBeTruthy();
    });

    it('アシストを押すと、その子のアシストが1件記録される', () => {
        seedChildren(child('c1', '太郎', 4));
        render(<PersonalRecorder onDone={vi.fn()} />);
        startWith(['太郎']);
        fireEvent.click(screen.getByRole('button', { name: /AST/ }));
        const entries = loadPersonalSession()?.entries ?? [];
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ childId: 'c1', action: 'AST' });
    });
});
