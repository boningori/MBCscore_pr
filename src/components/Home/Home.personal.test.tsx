import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { Home } from './Home';

afterEach(() => { cleanup(); localStorage.clear(); });

describe('Home: パーソナルの入口', () => {
    it('パーソナルのボタンがあり、押すと onOpenPersonal が呼ばれる', () => {
        localStorage.setItem('minibasket-my-teams', JSON.stringify([
            { id: 't1', name: 'チーム', players: [] },
        ]));
        const onOpenPersonal = vi.fn();
        render(
            <Home
                onStartGame={vi.fn()} onManageTeams={vi.fn()} onViewHistory={vi.fn()}
                onManageOpponents={vi.fn()} onViewPlayerStats={vi.fn()}
                onOpenPersonal={onOpenPersonal} onOpenSettings={vi.fn()}
                isFullScreen={false} onToggleFullScreen={vi.fn()} isFullScreenSupported
            />,
        );
        expect(screen.getByText('個人スタッツのみ記録')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /パーソナル/ }));
        expect(onOpenPersonal).toHaveBeenCalledTimes(1);
    });

    it('パーソナルは「新規試合開始」のすぐ下、「マイチーム管理」より上に並ぶ', () => {
        localStorage.setItem('minibasket-my-teams', JSON.stringify([
            { id: 't1', name: 'チーム', players: [] },
        ]));
        const { container } = render(
            <Home
                onStartGame={vi.fn()} onManageTeams={vi.fn()} onViewHistory={vi.fn()}
                onManageOpponents={vi.fn()} onViewPlayerStats={vi.fn()}
                onOpenPersonal={vi.fn()} onOpenSettings={vi.fn()}
                isFullScreen={false} onToggleFullScreen={vi.fn()} isFullScreenSupported
            />,
        );
        const labels = [...container.querySelectorAll('.home-menu .menu-label')].map(e => e.textContent);
        expect(labels.slice(0, 3)).toEqual(['新規試合開始', 'パーソナル', 'マイチーム管理']);
        const personal = [...container.querySelectorAll('.home-menu-item')].find(b => b.textContent?.includes('パーソナル'))!;
        expect(personal.querySelector('.menu-icon')?.textContent).toBe('⛹️');
    });
});
