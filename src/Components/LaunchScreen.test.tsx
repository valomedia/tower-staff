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

import { act, ComponentProps, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as TowerApi from '../Api/TowerApi';
import { AppContext } from '../Routes/App';
import LaunchScreen from './LaunchScreen';

jest.mock('../Routes/App', () => ({AppContext: jest.requireActual('react').createContext({})}));
jest.mock('../Api/TowerApi');
jest.mock('./LaunchScreen.scss', () => ({}));
jest.mock('../Assets/logo-animated.svg', () => 'logo.svg');
jest.mock('../Assets/video-chat-calling.m4a', () => 'ringtone.m4a');

const assistanceToken = TowerApi.assistanceToken as jest.MockedFunction<typeof TowerApi.assistanceToken>;
const offerAssistance = TowerApi.offerAssistance as jest.MockedFunction<typeof TowerApi.offerAssistance>;
const assistanceRequest = {
    user: {communicationUserId: 'test-caller', username: 'Caller'},
    startDateTime: new Date('2026-01-01T12:00:00Z')
};

type ContextValue = ComponentProps<typeof AppContext.Provider>['value'];

function context(overrides: Partial<ContextValue> = {}): ContextValue {
    return {
        isOnCall: false,
        setIsOnCall: jest.fn(),
        isRinging: false,
        setIsRinging: jest.fn(),
        isBillingPending: false,
        onCallEnded: jest.fn(),
        isPresentingCallOptionsDialog: false,
        setIsPresentingCallOptionsDialog: jest.fn(),
        isCallingStackReady: true,
        userToken: {
            user: {communicationUserId: 'assistant', username: 'Assistant'},
            token: 'test-token',
            expiresOn: new Date(Date.now() + 86_400_000)
        },
        setUserToken: jest.fn(),
        resetCallingStack: jest.fn(),
        ...overrides
    };
}

function LaunchHarness({value}: {value: ContextValue}) {
    const [isRinging, setIsRinging] = useState(value.isRinging);
    return (
        <AppContext.Provider value={{...value, isRinging, setIsRinging}}>
            <LaunchScreen/>
        </AppContext.Provider>
    );
}

function launch(value: ContextValue): JSX.Element {
    return <MemoryRouter><LaunchHarness value={value}/></MemoryRouter>;
}

async function advanceTime(milliseconds: number): Promise<void> {
    await act(async () => { jest.advanceTimersByTime(milliseconds); });
}

describe('LaunchScreen billing gate', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        assistanceToken.mockResolvedValue({userToken: context().userToken!});
        offerAssistance.mockResolvedValue({assistanceRequest});
        jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
        jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    });

    afterEach(() => {
        cleanup();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('blocks polling, ringing and acceptance during billing, then resumes', async () => {
        const value = context({isBillingPending: true});
        const {rerender} = render(launch(value));
        await act(async () => {});
        await advanceTime(60_000);

        const accept = screen.getByRole('button', {name: /Anfrage annehmen/, hidden: true});
        expect(document.getElementById('launch-screen')).toHaveAttribute('hidden');
        expect(document.getElementById('launch-screen')).toHaveAttribute('inert');
        expect(accept).toBeDisabled();
        expect(offerAssistance).not.toHaveBeenCalled();
        expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
        expect(document.querySelector('audio')?.muted).toBe(true);
        fireEvent.click(accept);
        expect(value.setIsOnCall).not.toHaveBeenCalled();

        rerender(launch({...value, isBillingPending: false}));
        expect(screen.getByRole('heading', {name: 'Tower'})).toHaveFocus();
        await advanceTime(2_000);
        expect(offerAssistance).toHaveBeenCalledTimes(1);
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
        expect(document.querySelector('audio')?.muted).toBe(false);
        expect(accept).toBeEnabled();
        expect(document.getElementById('launch-screen')).not.toHaveAttribute('inert');
        fireEvent.click(accept);
        expect(value.setIsOnCall).toHaveBeenCalledWith(true);
    });

    it('ignores an offer response that arrives after entering billing', async () => {
        let resolveOffer!: (value: Awaited<ReturnType<typeof TowerApi.offerAssistance>>) => void;
        offerAssistance.mockReturnValueOnce(new Promise(resolve => { resolveOffer = resolve; }));
        const value = context();
        const {rerender} = render(launch(value));
        await act(async () => {});
        await advanceTime(2_000);
        expect(offerAssistance).toHaveBeenCalledTimes(1);

        rerender(launch({...value, isBillingPending: true}));
        await act(async () => resolveOffer({assistanceRequest}));
        await advanceTime(60_000);
        expect(offerAssistance).toHaveBeenCalledTimes(1);
        expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

        rerender(launch(value));
        expect(screen.getByRole('button', {name: /Anfrage annehmen/})).toBeDisabled();
        await advanceTime(2_000);
        expect(screen.getByRole('button', {name: /Anfrage annehmen/})).toBeEnabled();
    });
});
