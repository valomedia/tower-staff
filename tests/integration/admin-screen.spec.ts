/*
 * Copyright (c) 2026 valo.media GmbH
 * All rights reserved.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as
 * published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

import { test, expect, pendingAssistance } from './fixtures';

test('moves keyboard focus into admin and excludes the covered workflow', async ({page}) => {
    await page.goto('/');
    const adminButton = page.getByRole('button', {name: 'Admin', exact: true});
    await adminButton.focus();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', {name: 'Admin', exact: true})).toBeFocused();
    await expect(page.locator('#calling-workflow')).toBeHidden();
    await expect(page.locator('#calling-workflow')).toHaveAttribute('inert', '');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', {name: 'Zurück', exact: true})).toBeFocused();

    // Cycling focus must never reach the mounted controls behind the admin screen.
    for (let index = 0; index < 5; index++) {
        await page.keyboard.press('Tab');
        expect(await page.evaluate(() => document.activeElement?.closest('#calling-workflow') !== null)).toBe(false);
    }

    await page.getByRole('link', {name: 'Zurück', exact: true}).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/$/);
    await expect(adminButton).toBeFocused();
    await expect(page.getByRole('heading', {name: 'Tower', exact: true})).toBeVisible();
    await expect(page.locator('#calling-workflow')).not.toHaveAttribute('hidden', '');
    await expect(page.locator('#calling-workflow')).not.toHaveAttribute('inert', '');
});

test('keeps polling and launch state while admin displays incoming requests', async ({page, backend}) => {
    await page.goto('/');
    await expect.poll(() => backend.requests).toContain('GET /api/offerAssistance');
    await page.getByRole('button', {name: 'Klingelton ist an'}).click();
    const launch = await page.locator('#launch-screen').elementHandle();
    const bootstrapRequests = backend.requests.filter(request => request === 'GET /api/assistanceToken').length;
    await page.getByRole('button', {name: 'Admin', exact: true}).click();
    await expect(page.getByRole('status')).toHaveCount(0);

    backend.assistanceRequest = pendingAssistance();
    await expect(page.getByRole('status')).toContainText('Eingehender Anruf');
    await expect(page.getByRole('button', {name: 'Anfrage annehmen'})).toHaveCount(0);
    backend.assistanceRequest = undefined;
    await expect(page.getByRole('status')).toHaveCount(0);
    backend.assistanceRequest = pendingAssistance();
    await expect(page.getByRole('status')).toContainText('Eingehender Anruf');
    await page.getByRole('link', {name: 'Zum Anruf', exact: true}).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Eine Nutzer:in benötigt Unterstützung!', {exact: true})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Klingelton ist aus'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Anfrage annehmen'})).toBeDisabled();
    expect(await launch!.evaluate(element => element === document.getElementById('launch-screen'))).toBe(true);
    expect(backend.requests.filter(request => request === 'GET /api/assistanceToken')).toHaveLength(bootstrapRequests);
    expect(backend.requests).not.toContain('POST /api/beginAssistance');
});

test('supports direct admin URLs, reloads, and polling failure recovery', async ({page, backend}) => {
    backend.assistanceRequest = pendingAssistance();
    await page.goto('/admin/');
    await expect(page.getByRole('heading', {name: 'Admin', exact: true})).toBeFocused();
    await expect(page.getByRole('status')).toContainText('Eingehender Anruf');

    backend.offerStatus = 503;
    await expect(page.getByRole('status')).toHaveCount(0);
    backend.offerStatus = 200;
    await expect(page.getByRole('status')).toContainText('Eingehender Anruf');
    await page.reload();
    await expect(page.getByRole('heading', {name: 'Admin', exact: true})).toBeFocused();
    await expect(page.getByRole('status')).toContainText('Eingehender Anruf');
    await page.getByRole('link', {name: 'Zurück', exact: true}).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', {name: 'Admin', exact: true})).toBeFocused();
});

test('preserves the launch session across browser back and forward', async ({page, backend}) => {
    await page.goto('/');
    await expect.poll(() => backend.requests).toContain('GET /api/offerAssistance');
    const bootstrapRequests = backend.requests.filter(request => request === 'GET /api/assistanceToken').length;
    await page.getByRole('button', {name: 'Klingelton ist an'}).click();
    await page.getByRole('button', {name: 'Admin', exact: true}).click();
    await page.goBack();
    await expect(page.getByRole('button', {name: 'Admin', exact: true})).toBeFocused();
    await expect(page.getByRole('button', {name: 'Klingelton ist aus'})).toBeVisible();
    await page.goForward();
    await expect(page.getByRole('heading', {name: 'Admin', exact: true})).toBeFocused();
    await expect(page.locator('#calling-workflow')).toBeHidden();
    await page.goBack();
    await expect(page.getByRole('button', {name: 'Klingelton ist aus'})).toBeVisible();
    expect(backend.requests.filter(request => request === 'GET /api/assistanceToken')).toHaveLength(bootstrapRequests);
});
