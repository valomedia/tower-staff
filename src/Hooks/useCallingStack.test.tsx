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

import { act } from 'react';
import { cleanup, renderHook } from '@testing-library/react';
import { CallAgent } from '@azure/communication-calling';
import { createStatefulCallClient, StatefulCallClient } from '@azure/communication-react';
import UserToken from '../Models/UserToken';
import useCallingStack from './useCallingStack';

jest.mock('@azure/communication-react', () => ({createStatefulCallClient: jest.fn()}), {virtual: true});
jest.mock('@azure/communication-common', () => ({AzureCommunicationTokenCredential: jest.fn()}));

const createClient = createStatefulCallClient as jest.MockedFunction<typeof createStatefulCallClient>;
const token: UserToken = {
    user: {communicationUserId: 'assistant', username: 'Assistant'},
    token: 'test-token',
    expiresOn: new Date('2099-01-01T00:00:00Z')
};
const agent = {} as CallAgent;

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(resolvePromise => { resolve = resolvePromise; });
    return {promise, resolve};
}

function createMockClient() {
    const permissions = {audio: true, video: false};
    const deviceManager = {askDevicePermission: jest.fn().mockResolvedValue(permissions)};
    const client = {
        getDeviceManager: jest.fn().mockResolvedValue(deviceManager),
        createCallAgent: jest.fn().mockResolvedValue(agent),
        dispose: jest.fn().mockResolvedValue(undefined)
    };
    return {client, deviceManager, permissions};
}

describe('useCallingStack initialization', () => {
    beforeEach(() => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        cleanup();
        jest.restoreAllMocks();
    });

    it('does not acquire microphone streams when the call agent rejects a token', async () => {
        const {client, deviceManager} = createMockClient();
        const error = new Error('Invalid token');
        client.createCallAgent.mockRejectedValue(error);
        createClient.mockReturnValue(client as unknown as StatefulCallClient);
        const {result, unmount} = renderHook(() => useCallingStack(token));
        await act(async () => {});

        expect(client.getDeviceManager).toHaveBeenCalledTimes(1);
        expect(client.createCallAgent).toHaveBeenCalledTimes(1);
        expect(deviceManager.askDevicePermission).not.toHaveBeenCalled();
        expect(client.dispose).toHaveBeenCalledTimes(1);
        expect(result.current.isCallingStackReady).toBe(false);
        expect(result.current.callClient).toBeUndefined();
        expect(result.current.callAgent).toBeUndefined();
        expect(console.error).toHaveBeenCalledWith('Failed to initialize ACS calling stack.', error);
        unmount();
        expect(client.dispose).toHaveBeenCalledTimes(1);
    });

    it('waits for authentication and permissions before publishing the calling stack', async () => {
        const {client, deviceManager, permissions} = createMockClient();
        const authenticated = deferred<CallAgent>();
        const permitted = deferred<typeof permissions>();
        client.createCallAgent.mockReturnValue(authenticated.promise);
        deviceManager.askDevicePermission.mockReturnValue(permitted.promise);
        createClient.mockReturnValue(client as unknown as StatefulCallClient);
        const {result, unmount} = renderHook(() => useCallingStack(token));
        await act(async () => {});
        expect(deviceManager.askDevicePermission).not.toHaveBeenCalled();
        expect(result.current.isCallingStackReady).toBe(false);

        await act(async () => { authenticated.resolve(agent); });
        expect(deviceManager.askDevicePermission).toHaveBeenCalledWith({audio: true, video: false});
        expect(result.current.isCallingStackReady).toBe(false);
        expect(result.current.callAgent).toBeUndefined();
        await act(async () => { permitted.resolve(permissions); });
        expect(result.current.isCallingStackReady).toBe(true);
        expect(result.current.callClient).toBe(client);
        expect(result.current.callAgent).toBe(agent);
        unmount();
        expect(client.dispose).toHaveBeenCalledTimes(1);
    });

    it('does not request permissions for an obsolete initialization', async () => {
        const first = createMockClient();
        const second = createMockClient();
        const authenticated = deferred<CallAgent>();
        first.client.createCallAgent.mockReturnValue(authenticated.promise);
        createClient.mockReturnValueOnce(first.client as unknown as StatefulCallClient)
            .mockReturnValueOnce(second.client as unknown as StatefulCallClient);
        const {result, rerender} = renderHook(({userToken}) => useCallingStack(userToken), {
            initialProps: {userToken: token}
        });
        await act(async () => {});
        rerender({userToken: {...token, token: 'replacement-token'}});
        await act(async () => {});
        await act(async () => { authenticated.resolve(agent); });

        expect(first.deviceManager.askDevicePermission).not.toHaveBeenCalled();
        expect(first.client.dispose).toHaveBeenCalled();
        expect(second.deviceManager.askDevicePermission).toHaveBeenCalledTimes(1);
        expect(second.client.dispose).not.toHaveBeenCalled();
        expect(result.current.callClient).toBe(second.client);
        expect(result.current.isCallingStackReady).toBe(true);
    });

    it('disposes an authenticated client when requesting permissions fails', async () => {
        const {client, deviceManager} = createMockClient();
        deviceManager.askDevicePermission.mockRejectedValue(new Error('Device unavailable'));
        createClient.mockReturnValue(client as unknown as StatefulCallClient);
        const {result} = renderHook(() => useCallingStack(token));
        await act(async () => {});

        expect(client.createCallAgent).toHaveBeenCalledTimes(1);
        expect(client.dispose).toHaveBeenCalledTimes(1);
        expect(result.current.isCallingStackReady).toBe(false);
        expect(result.current.callAgent).toBeUndefined();
    });
});
