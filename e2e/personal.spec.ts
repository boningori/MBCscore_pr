// パーソナル（個人スタッツのみ記録）の通しの確認。
//
// マイチーム → マイチームの選手から登録 → 記録 → 読み込み直しても途中から再開できる →
// 試合終了で一覧に1件（勝ち）。自動保存と再開は実ブラウザでしか確かめられない。

import { expect, test } from '@playwright/test';

const MY_TEAMS_KEY = 'minibasket-my-teams';
const CHILD_NAME = '田中 陽翔';

test('子どもを登録して記録し、読み込み直しても再開でき、終了すると勝ちとして残る', async ({ page }) => {
    // 1回目の読み込みだけマイチームを入れる（読み込み直しで上書きしない）
    await page.addInitScript(
        (payload: { key: string; value: string }) => {
            if (!window.localStorage.getItem(payload.key)) {
                window.localStorage.setItem(payload.key, payload.value);
            }
        },
        {
            key: MY_TEAMS_KEY,
            value: JSON.stringify([{
                id: 'my-team-personal-e2e',
                name: 'あおぞらミニバス',
                coachName: '佐藤 太郎',
                assistantCoachName: '',
                players: [{ number: 4, name: CHILD_NAME }, { number: 5, name: '佐藤 蓮' }],
                createdAt: '2026-08-15T10:00:00.000Z',
                updatedAt: '2026-08-15T10:00:00.000Z',
            }]),
        },
    );
    await page.goto('./');

    // ホーム → パーソナル → 選手の登録 → 追加
    await page.getByRole('button', { name: /パーソナル/ }).click();
    await expect(page.getByRole('heading', { name: /パーソナル/ })).toBeVisible();
    await page.getByRole('button', { name: '選手の登録' }).click();
    await page.getByRole('button', { name: 'マイチームの選手から登録' }).click();
    await page.getByRole('button', { name: new RegExp(CHILD_NAME) }).click();
    await expect(page.getByText(CHILD_NAME).first()).toBeVisible();
    await page.getByRole('button', { name: '← 戻る' }).click();

    // 記録を始める（子どもが1人なので、アクションを選ぶとすぐ記録される）
    await page.getByRole('button', { name: '記録を始める' }).click();
    await page.getByLabel('対戦相手').fill('みどりヶ丘');
    await page.getByRole('checkbox', { name: new RegExp(CHILD_NAME) }).check();
    await page.getByRole('button', { name: '記録を始める' }).click();
    await expect(page.getByRole('heading', { name: '記録中' })).toBeVisible();

    const record2PMade = async () => {
        await page.getByRole('button', { name: '2Pシュート' }).click();
        await page.getByRole('button', { name: '2P成功' }).click();
    };
    await record2PMade();
    const tally = page.getByRole('table', { name: 'この試合の集計' }).getByRole('row', { name: new RegExp(CHILD_NAME) });
    await expect(tally.getByRole('cell').first()).toHaveText('2');
    await record2PMade();
    await expect(tally.getByRole('cell').first()).toHaveText('4');

    // 読み込み直しても、ホームの「記録を再開」から4点のまま続けられる
    await page.reload();
    await page.getByRole('button', { name: /パーソナル/ }).click();
    await page.getByRole('button', { name: '記録を再開' }).click();
    await expect(page.getByRole('heading', { name: '記録中' })).toBeVisible();
    await expect(tally.getByRole('cell').first()).toHaveText('4');

    // 試合終了: 20対18、出場2クォーター
    await page.getByRole('button', { name: '試合終了' }).click();
    await page.getByLabel('自チームの点数').fill('20');
    await page.getByLabel('相手の点数').fill('18');
    await page.getByLabel(`${CHILD_NAME}の出場クォーター数`).fill('2');
    await page.getByRole('button', { name: '保存する' }).click();

    // 一覧に1件、勝ちとして数えられる
    await expect(page.getByRole('heading', { name: /パーソナル/ })).toBeVisible();
    await expect(page.locator('.personal-record-row')).toHaveCount(1);
    await expect(page.locator('.personal-record-row')).toContainText('みどりヶ丘');
    await expect(page.locator('.personal-record-row')).toContainText('20-18');
    await expect(page.getByText('勝ち (n=1)')).toBeVisible();
});
