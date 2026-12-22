import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { Personal } from './Personal';
import { PERSONAL_KEY, type PersonalData } from '../../utils/personalStorage';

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

const record = (childId: string) => ({
    gameId: `g-${childId}`, date: '2026-06-01', opponent: 'X', result: 'win' as const,
    teamScore: 10, opponentScore: 5, quartersPlayed: 1, fouls: 0, fouledOut: false,
    childId, kind: 'practice' as const, source: 'personal' as const,
    stats: {} as never,
});

function openChildren() {
    render(<Personal onBack={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /選手の登録/ }));
}

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('ChildManager', () => {
    it('子どもがいないときは、子どもの追加へ案内する', () => {
        seedTeams(mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }]));
        openChildren();
        expect(screen.getByText(/まだ選手が登録されていません/)).toBeTruthy();
        expect(screen.getByRole('button', { name: /マイチームの選手から登録/ })).toBeTruthy();
    });

    it('マイチームの名簿から追加できる', () => {
        seedTeams(mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }, { n: 5, name: '鈴木花子' }]));
        openChildren();
        fireEvent.click(screen.getByRole('button', { name: /マイチームの選手から登録/ }));
        fireEvent.click(screen.getByRole('button', { name: /山田太郎/ }));
        const data = saved();
        expect(data.children).toHaveLength(1);
        expect(data.children[0]).toMatchObject({
            name: '山田太郎', number: 4,
            links: [{ teamId: 't1', cardKey: null, rosterName: '山田太郎', rosterNumber: 4 }],
        });
        // 追加後は一覧に戻って名前が見える
        expect(screen.getAllByText(/山田太郎/).length).toBeGreaterThan(0);
        expect(screen.getByRole('button', { name: /外す/ })).toBeTruthy();
    });

    it('6人目は追加できず、理由が出る', () => {
        const players = Array.from({ length: 6 }, (_, i) => ({ n: i + 1, name: `選手${i + 1}` }));
        seedTeams(mkTeam('t1', 'レッド', players));
        seedPersonal({
            children: players.slice(0, 5).map((p, i) => ({
                id: `c${i}`, name: p.name, number: p.n,
                links: [{ teamId: 't1', cardKey: null, rosterName: p.name, rosterNumber: p.n }],
            })),
            records: [],
        });
        openChildren();
        const add = screen.getByRole('button', { name: /マイチームの選手から登録/ }) as HTMLButtonElement;
        expect(add.disabled).toBe(true);
        expect(screen.getByText(/5人まで/)).toBeTruthy();
        fireEvent.click(add);
        expect(saved().children).toHaveLength(5);
    });

    it('外すときに「記録は残す」を選ぶと、記録が残る', () => {
        seedTeams(mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }]));
        seedPersonal({
            children: [{ id: 'c1', name: '山田太郎', number: 4, links: [{ teamId: 't1', cardKey: null, rosterName: '山田太郎', rosterNumber: 4 }] }],
            records: [record('c1')],
        });
        openChildren();
        fireEvent.click(screen.getByRole('button', { name: /外す/ }));
        fireEvent.click(screen.getByRole('button', { name: '記録は残す' }));
        const data = saved();
        // 子は消さず外した扱いにして、記録のつながりを保つ
        expect(data.children).toHaveLength(1);
        expect(data.children[0]).toMatchObject({ id: 'c1', archived: true });
        expect(data.records).toHaveLength(1);
    });

    it('外すときに「記録も消す」を選ぶと、その子の記録だけ消える', () => {
        seedTeams(mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }]));
        seedPersonal({
            children: [
                { id: 'c1', name: '山田太郎', number: 4, links: [{ teamId: 't1', cardKey: null, rosterName: '山田太郎', rosterNumber: 4 }] },
                { id: 'c2', name: '弟', number: 9, links: [] },
            ],
            records: [record('c1'), record('c2')],
        });
        openChildren();
        fireEvent.click(screen.getAllByRole('button', { name: /外す/ })[0]);
        fireEvent.click(screen.getByRole('button', { name: '記録も消す' }));
        const data = saved();
        expect(data.children.map(c => c.id)).toEqual(['c2']);
        expect(data.records.map(r => r.childId)).toEqual(['c2']);
    });

    it('外す確認でキャンセルすると何も変わらない', () => {
        seedTeams(mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }]));
        seedPersonal({
            children: [{ id: 'c1', name: '山田太郎', number: 4, links: [] }],
            records: [record('c1')],
        });
        openChildren();
        fireEvent.click(screen.getByRole('button', { name: /外す/ }));
        fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
        expect(saved().children).toHaveLength(1);
        expect(saved().records).toHaveLength(1);
    });

    it('つながりが broken の子どもに案内が出て、選び直せる', () => {
        seedTeams(mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }, { n: 7, name: '山田次郎' }]));
        seedPersonal({
            children: [{ id: 'c1', name: '山田太郎', number: 4, links: [{ teamId: 't1', cardKey: 'gone-key', rosterName: '山田太郎', rosterNumber: 4 }] }],
            records: [],
        });
        openChildren();
        expect(screen.getByText('チームの選手とのつながりが切れました')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /選び直す/ }));
        fireEvent.click(screen.getByRole('button', { name: /山田次郎/ }));
        const links = saved().children[0].links;
        expect(links).toHaveLength(1);
        expect(links[0]).toMatchObject({ teamId: 't1', cardKey: null, rosterName: '山田次郎', rosterNumber: 7 });
        expect(screen.queryByText('チームの選手とのつながりが切れました')).toBeNull();
    });

    it('別のチームの選手は、「〇〇に追加」を選んだときだけ同じ子として足す', () => {
        seedTeams(
            mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }]),
            mkTeam('t2', 'ブルー', [{ n: 8, name: '山田太郎' }]),
        );
        seedPersonal({
            children: [{ id: 'c1', name: '山田太郎', number: 4, links: [{ teamId: 't1', cardKey: null, rosterName: '山田太郎', rosterNumber: 4 }] }],
            records: [],
        });
        openChildren();
        fireEvent.click(screen.getByRole('button', { name: /別のチームの選手を追加/ }));
        fireEvent.click(screen.getByRole('button', { name: /ブルー/ }));
        fireEvent.click(screen.getByRole('button', { name: /山田太郎/ }));
        const data = saved();
        expect(data.children).toHaveLength(1);
        expect(data.children[0].links.map(l => l.teamId)).toEqual(['t1', 't2']);
    });

    it('新規追加では、別チームの同名の選手は別の子として足される', () => {
        seedTeams(
            mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }]),
            mkTeam('t2', 'ブルー', [{ n: 8, name: '山田太郎' }]),
        );
        seedPersonal({
            children: [{ id: 'c1', name: '山田太郎', number: 4, links: [{ teamId: 't1', cardKey: null, rosterName: '山田太郎', rosterNumber: 4 }] }],
            records: [],
        });
        openChildren();
        fireEvent.click(screen.getByRole('button', { name: /マイチームの選手から登録/ }));
        fireEvent.click(screen.getByRole('button', { name: /ブルー/ }));
        const picker = screen.getByRole('button', { name: /山田太郎/ });
        fireEvent.click(picker);
        expect(saved().children).toHaveLength(2);
    });

    it('マイチームが無いときは理由を出す', () => {
        openChildren();
        expect(screen.getByText(/マイチームを登録/)).toBeTruthy();
        const add = screen.queryByRole('button', { name: /マイチームの選手から登録/ }) as HTMLButtonElement | null;
        if (add) expect(add.disabled).toBe(true);
        expect(within(document.body).queryByRole('dialog')).toBeNull();
    });

    const yamada = { id: 'c1', name: '山田太郎', number: 4, links: [{ teamId: 't1', cardKey: null, rosterName: '山田太郎', rosterNumber: 4 }] };

    it('外した子は「外した子」の欄に出て、戻すと一覧に戻る', () => {
        seedTeams(mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }]));
        seedPersonal({ children: [{ ...yamada, archived: true }], records: [record('c1')] });
        openChildren();
        expect(screen.getByText('外した選手')).toBeTruthy();
        expect(screen.queryByRole('button', { name: /^外す$/ })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /戻す/ }));
        expect(saved().children[0].archived).toBeFalsy();
        expect(screen.queryByText('外した選手')).toBeNull();
        expect(screen.getByRole('button', { name: /^外す$/ })).toBeTruthy();
    });

    it('外した子がいないときは「外した子」の欄を出さない', () => {
        seedTeams(mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }]));
        seedPersonal({ children: [yamada], records: [] });
        openChildren();
        expect(screen.queryByText('外した選手')).toBeNull();
    });

    it('外した子は上限5人に数えず、戻すと5人を超えるなら戻せない', () => {
        const players = Array.from({ length: 6 }, (_, i) => ({ n: i + 1, name: `選手${i + 1}` }));
        seedTeams(mkTeam('t1', 'レッド', players));
        const kids = players.map((p, i) => ({
            id: `c${i}`, name: p.name, number: p.n,
            links: [{ teamId: 't1', cardKey: null, rosterName: p.name, rosterNumber: p.n }],
        }));
        // 5人 + 外した1人
        seedPersonal({ children: [...kids.slice(0, 5), { ...kids[5], archived: true }], records: [] });
        openChildren();
        const restore = screen.getByRole('button', { name: /戻す/ }) as HTMLButtonElement;
        expect(restore.disabled).toBe(true);
        expect(screen.getAllByText(/5人まで/).length).toBeGreaterThan(0);

        cleanup();
        localStorage.clear();
        seedTeams(mkTeam('t1', 'レッド', players));
        // 4人 + 外した1人 → 追加できる（外した子は数えない）。6人目でも5人まで
        seedPersonal({ children: [...kids.slice(0, 4), { ...kids[5], archived: true }], records: [] });
        openChildren();
        expect((screen.getByRole('button', { name: /マイチームの選手から登録/ }) as HTMLButtonElement).disabled).toBe(false);
        expect((screen.getByRole('button', { name: /戻す/ }) as HTMLButtonElement).disabled).toBe(false);
    });

    it('名簿から同じ選手を追加すると、外した子が戻って記録がつながる', () => {
        seedTeams(mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }]));
        seedPersonal({ children: [{ ...yamada, archived: true }], records: [record('c1')] });
        openChildren();
        fireEvent.click(screen.getByRole('button', { name: /マイチームの選手から登録/ }));
        fireEvent.click(screen.getByRole('button', { name: /山田太郎/ }));
        const data = saved();
        expect(data.children).toHaveLength(1);
        expect(data.children[0]).toMatchObject({ id: 'c1' });
        expect(data.children[0].archived).toBeFalsy();
        expect(data.records[0].childId).toBe('c1');
    });

    it('外した子と同じ選手は、追加の一覧で「登録済み」にならない', () => {
        seedTeams(mkTeam('t1', 'レッド', [{ n: 4, name: '山田太郎' }]));
        seedPersonal({ children: [{ ...yamada, archived: true }], records: [] });
        openChildren();
        fireEvent.click(screen.getByRole('button', { name: /マイチームの選手から登録/ }));
        expect((screen.getByRole('button', { name: /山田太郎/ }) as HTMLButtonElement).disabled).toBe(false);
    });
});
