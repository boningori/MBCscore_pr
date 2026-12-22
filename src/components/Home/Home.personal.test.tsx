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
        expect(screen.getByText('わが子だけを記録')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /パーソナル/ }));
        expect(onOpenPersonal).toHaveBeenCalledTimes(1);
    });
});
