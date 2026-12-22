// パーソナル記録は利用者が時間をかけて貯めたもので、端末にしか無い。
// 失ったら困るので復元判定の対象にする。記録中セッションは自動で書き戻される側なので数えない。

import { describe, it, expect, beforeEach } from 'vitest';
import { hasRestorableUserData } from './mirrorBackup';

beforeEach(() => localStorage.clear());

describe('パーソナルと復元判定', () => {
    it('minibasket-personal だけが残っていれば、データありと判定する', () => {
        localStorage.setItem('minibasket-personal', '{"children":[{"id":"c1"}],"records":[]}');
        expect(hasRestorableUserData()).toBe(true);
    });

    it('minibasket-personal-session だけが残っていても、hasRestorableUserData() は false', () => {
        localStorage.setItem('minibasket-personal-session', '{"gameId":"g1","date":"2026-12-22","entries":[],"childIds":[]}');
        expect(hasRestorableUserData()).toBe(false);
    });
});
