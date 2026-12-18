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

import { assistanceToken, beginAssistance, createImageDownloadUrl, createVouchers, endAssistance, index } from './TowerApi';

describe('TowerApi', () => {
    const fetchMock = jest.fn();

    beforeEach(() => {
        process.env.REACT_APP_TOWER_API_ENDPOINT = 'https://tower.example';
        global.fetch = fetchMock;
    });

    afterEach(() => {
        fetchMock.mockReset();
    });

    it('fetches an assistance token from the configured endpoint', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            text: async () => JSON.stringify({
                userToken: {
                    token: 'test-token',
                    expiresOn: '2025-05-05T12:34:56.789Z'
                }
            })
        });

        const result = await assistanceToken();

        expect(fetchMock).toHaveBeenCalledWith(
            'https://tower.example/assistanceToken',
            expect.objectContaining({
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                }
            })
        );
        expect(result.userToken.token).toBe('test-token');
        expect(result.userToken.expiresOn).toBeInstanceOf(Date);
    });

    it('posts request bodies and revives URL and Date response fields', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            text: async () => JSON.stringify({
                downloadUrl: 'https://files.example/photo.jpg',
                expiresOn: '2025-05-05T12:34:56.789Z'
            })
        });

        const result = await createImageDownloadUrl('photo-key');

        expect(fetchMock).toHaveBeenCalledWith(
            'https://tower.example/createImageDownloadUrl',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({key: 'photo-key'})
            })
        );
        expect(result.downloadUrl).toBeInstanceOf(URL);
        expect(result.downloadUrl.href).toBe('https://files.example/photo.jpg');
        expect(result.expiresOn).toBeInstanceOf(Date);
    });

    it('preserves the backend meeting ID when beginning assistance', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            text: async () => JSON.stringify({
                meeting: 'backend-meeting',
                assistanceRequest: {
                    user: {communicationUserId: 'caller', username: 'Caller'},
                    startDateTime: '2026-12-01T12:00:00.000Z'
                }
            })
        });

        const result = await beginAssistance();

        expect(result.meeting).toBe('backend-meeting');
        expect(result.assistanceRequest.startDateTime).toBeInstanceOf(Date);
        expect(fetchMock).toHaveBeenCalledWith(
            'https://tower.example/beginAssistance',
            expect.objectContaining({method: 'POST', credentials: 'include'})
        );
    });

    it.each([false, true])('posts the billing choice nonBillable=%s with the meeting ID', async nonBillable => {
        fetchMock.mockResolvedValue({ok: true, text: async () => '{}'});

        await expect(endAssistance('backend-meeting', nonBillable)).resolves.toBeUndefined();

        expect(fetchMock).toHaveBeenCalledWith(
            'https://tower.example/endAssistance',
            {
                method: 'POST',
                credentials: 'include',
                headers: {'Accept': 'application/json', 'Content-Type': 'application/json'},
                body: JSON.stringify({meeting: 'backend-meeting', nonBillable})
            }
        );
    });

    it('does not retry failed completion requests', async () => {
        fetchMock.mockResolvedValue({ok: false, statusText: 'Not Found'});

        await expect(endAssistance('backend-meeting', true)).rejects.toThrow('Not Found');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('loads configured voucher types without reviving their names', async () => {
        const voucherTypes = [
            {name: 'MINI', minutes: 20, validityDays: 30},
            {name: 'https://example.com', minutes: 50, validityDays: 60},
            {name: '2026-01-01T00:00:00.000Z', minutes: 100, validityDays: 90}
        ];
        fetchMock.mockResolvedValue({ok: true, text: async () => JSON.stringify({voucherTypes})});

        await expect(index()).resolves.toEqual({voucherTypes});
        expect(fetchMock).toHaveBeenCalledWith(
            'https://tower.example/',
            expect.objectContaining({method: 'GET', credentials: 'include'})
        );
    });

    it('creates vouchers with the exact selected terms and quantity', async () => {
        const type = {name: 'BASIC', minutes: 50, validityDays: 30};
        const codes = ['ABCD-2345', 'EFGH-6789'];
        const expiresOn = '2030-12-01T12:34:56.000Z';
        fetchMock.mockResolvedValue({ok: true, text: async () => JSON.stringify({codes, expiresOn})});

        await expect(createVouchers(type, 2)).resolves.toEqual({codes, expiresOn: new Date(expiresOn)});
        expect(fetchMock).toHaveBeenCalledWith(
            'https://tower.example/createVouchers',
            {
                method: 'POST',
                credentials: 'include',
                headers: {'Accept': 'application/json', 'Content-Type': 'application/json'},
                body: JSON.stringify({quantity: 2, ...type})
            }
        );
    });

    it.each(['Bad Request', 'Unauthorized', 'Internal Server Error'])('does not retry voucher creation after %s', async statusText => {
        fetchMock.mockResolvedValue({ok: false, statusText});

        await expect(createVouchers({name: 'MINI', minutes: 20, validityDays: 30}, 1)).rejects.toThrow(statusText);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not retry voucher creation after a network failure', async () => {
        fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

        await expect(createVouchers({name: 'MINI', minutes: 20, validityDays: 30}, 1)).rejects.toThrow('Failed to fetch');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('throws when the backend responds with an error status', async () => {
        fetchMock.mockResolvedValue({ok: false, statusText: 'Unauthorized'});

        await expect(assistanceToken()).rejects.toThrow('Unauthorized');
    });
});
