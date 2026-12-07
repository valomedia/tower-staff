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

test('rejects invalid ACS credentials without starting microphone streams', async ({page, backend}) => {
    await page.addInitScript(() => {
        const observedWindow = window as typeof window & {microphoneRequests: number};
        observedWindow.microphoneRequests = 0;
        const original = navigator.mediaDevices.getUserMedia;
        // Observe the browser boundary without replacing the SDK or media behavior.
        navigator.mediaDevices.getUserMedia = function (constraints) {
            if (constraints?.audio) { observedWindow.microphoneRequests++; }
            return original.call(this, constraints);
        };
    });
    const initializationFailed = page.waitForEvent('console', message =>
        message.type() === 'error' && message.text().includes('Failed to initialize ACS calling stack.')
    );
    await page.goto('/');
    await initializationFailed;

    expect(await page.evaluate(() => (window as typeof window & {microphoneRequests: number}).microphoneRequests))
        .toBe(0);
    await expect(page.getByRole('button', {name: 'Anfrage annehmen'})).toBeDisabled();
    await expect.poll(() => backend.requests.filter(request => request === 'GET /api/offerAssistance').length)
        .toBeGreaterThanOrEqual(2);
});
