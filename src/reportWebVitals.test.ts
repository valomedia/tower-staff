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

import reportWebVitals from './reportWebVitals';

const mockObservers = {
    onCLS: jest.fn(),
    onINP: jest.fn(),
    onFCP: jest.fn(),
    onLCP: jest.fn(),
    onTTFB: jest.fn()
};

jest.mock('web-vitals', () => mockObservers);

// Yields one macrotask so the lazy `import('web-vitals')` promise chain settles.
const flushPromises = () => new Promise<void>(resolve => setTimeout(resolve, 0));

describe('reportWebVitals', () => {
    beforeEach(() => {
        Object.values(mockObservers).forEach(observer => observer.mockClear());
    });

    it('registers all supported observers with the supplied callback', async () => {
        // A plain function: `jest.fn()` mocks come from another realm and fail the `instanceof Function` guard.
        const callback = () => {};

        const result = reportWebVitals(callback);
        await flushPromises();

        expect(result).toBeUndefined();
        Object.values(mockObservers).forEach(observer => {
            expect(observer).toHaveBeenCalledTimes(1);
            expect(observer).toHaveBeenCalledWith(callback);
        });
    });

    it.each([
        ['absent', undefined],
        ['null', null],
        ['non-function', 'not a function']
    ])('registers nothing for a %s callback', async (_name, value) => {
        reportWebVitals(value as never);
        await flushPromises();

        Object.values(mockObservers).forEach(observer => {
            expect(observer).not.toHaveBeenCalled();
        });
    });
});
