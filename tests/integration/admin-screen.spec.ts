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

import { test, expect } from './fixtures';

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
