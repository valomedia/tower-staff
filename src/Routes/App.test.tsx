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

import { act, ReactElement, ReactNode, useContext, useState } from 'react';
import { cleanup, fireEvent, render as renderComponent, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { Call, CallAgent, CallEndReason, CallState, RemoteParticipant, RemoteParticipantState } from '@azure/communication-calling';
import { StatefulCallClient, useCallAgent } from '@azure/communication-react';
import * as TowerApi from '../Api/TowerApi';
import useCallingStack from '../Hooks/useCallingStack';
import LaunchScreen from '../Components/LaunchScreen';
import App, { AppContext } from './App';
import AdminScreen from './AdminScreen';

// The legacy file transformer returns strings, which Jest 30 rejects.
// Static assets are irrelevant to these lifecycle tests.
jest.mock('./App.scss', () => ({}));
jest.mock('./AdminScreen.scss', () => ({}));
jest.mock('../Components/Dropdown.scss', () => ({}));
jest.mock('../Components/VoucherCreation.scss', () => ({}));
jest.mock('../Components/CallScreen.scss', () => ({}));
jest.mock('../Components/CallEndNotice.scss', () => ({}));
jest.mock('../Assets/call-end-tone.mp3', () => 'call-end-tone.mp3');
jest.mock('../Assets/call-error-tone.mp3', () => 'call-error-tone.mp3');
jest.mock('../Components/BillingScreen.scss', () => ({}));
jest.mock('../Components/CallOptionsDialog.scss', () => ({}));
jest.mock('../Components/LaunchScreen.scss', () => ({}));
jest.mock('../Assets/banner.svg', () => 'banner.svg');
jest.mock('../Assets/logo-animated.svg', () => 'logo.svg');
jest.mock('../Assets/video-chat-calling.m4a', () => 'ringtone.m4a');
jest.mock('../Api/TowerApi', () => ({
    beginAssistance: jest.fn(),
    endAssistance: jest.fn(),
    assistanceToken: jest.fn(),
    offerAssistance: jest.fn(),
    index: jest.fn(),
    createVouchers: jest.fn()
}));
jest.mock('../Hooks/useCallingStack', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@azure/communication-calling', () => ({
    Features: {DataChannel: 'DataChannel'},
    VideoStreamRenderer: jest.fn()
}));
jest.mock('@azure/communication-react', () => ({
    CallClientProvider: ({children}: {children: ReactNode}) => (
        <div data-testid='call-client-provider'>{children}</div>
    ),
    CallAgentProvider: ({children}: {children: ReactNode}) => (
        <div data-testid='call-agent-provider'>{children}</div>
    ),
    CallProvider: ({children, call}: {children: ReactNode, call?: Call}) => (
        <div data-testid='call-provider' data-call-id={call?.id}>{children}</div>
    ),
    useCallAgent: jest.fn()
}), {virtual: true}); // ACS exposes only main/module export conditions, which Jest does not resolve.
jest.mock('../Components/MapComponent', () => ({__esModule: true, default: () => null}));
jest.mock('../Components/ProfileComponent', () => ({__esModule: true, default: () => null}));
jest.mock('../Components/MicrophoneSelectionDropdown', () => ({__esModule: true, default: () => null}));
jest.mock('../Components/SpeakerSelectionDropdown', () => ({__esModule: true, default: () => null}));
jest.mock('../Components/LaunchScreen', () => ({__esModule: true, default: jest.fn()}));

// Launch polling has separate tests; this control only starts App's real call flow.
function MockLaunchControl() {
    const {isOnCall, isBillingPending, isCallingStackReady, setIsOnCall} = useContext(AppContext);
    return (
        <button
            disabled={isOnCall || isBillingPending || !isCallingStackReady}
            onClick={() => setIsOnCall(true)}
        >
            Accept test call
        </button>
    );
}

const beginAssistance = TowerApi.beginAssistance as jest.MockedFunction<typeof TowerApi.beginAssistance>;
const endAssistance = TowerApi.endAssistance as jest.MockedFunction<typeof TowerApi.endAssistance>;
const callingStack = useCallingStack as jest.MockedFunction<typeof useCallingStack>;
const callAgentHook = useCallAgent as jest.MockedFunction<typeof useCallAgent>;
const join = jest.fn();
const resetCallingStack = jest.fn<Promise<void>, []>();
const callAgent = {join} as unknown as CallAgent;
const callClient = {} as StatefulCallClient;
const groupId = '00000000-0000-4000-8000-000000000159';
const meeting = 'backend-meeting-159';
const assistanceRequest = {
    user: {communicationUserId: 'test-caller', username: 'Caller'},
    startDateTime: new Date('2026-01-01T12:00:00Z')
};
const removedParticipant = {identifier: assistanceRequest.user, callEndReason: {code: 0}} as unknown as RemoteParticipant;
const participantRemoval = {added: [], removed: [removedParticipant]};

type BeginResponse = Awaited<ReturnType<typeof TowerApi.beginAssistance>>;
type CallEvent = 'idChanged' | 'stateChanged' | 'remoteParticipantsUpdated';
type CallListener = (event?: {added: RemoteParticipant[], removed: RemoteParticipant[]}) => void;

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });
    return {promise, resolve, reject};
}

function createParticipant(initialState: RemoteParticipantState = 'Connected') {
    const listeners = new Set<() => void>();
    return {
        identifier: assistanceRequest.user,
        state: initialState,
        callEndReason: undefined as CallEndReason | undefined,
        videoStreams: [],
        on: jest.fn((event: string, listener: () => void) => {
            if (event === 'stateChanged') { listeners.add(listener); }
        }),
        off: jest.fn((event: string, listener: () => void) => {
            if (event === 'stateChanged') { listeners.delete(listener); }
        }),
        emitStateChanged: () => listeners.forEach(listener => listener())
    };
}

function createCall(initialState: CallState = 'Connected') {
    const listeners = new Map<CallEvent, Set<CallListener>>();
    const participant = createParticipant();
    const dataChannel = {
        createDataChannelSender: jest.fn().mockReturnValue({setParticipants: jest.fn()}),
        on: jest.fn()
    };
    return {
        id: 'acs-call-id-not-the-backend-meeting',
        state: initialState,
        callEndReason: (initialState === 'Disconnected' ? {code: 0} : undefined) as CallEndReason | undefined,
        remoteParticipants: [],
        participant,
        hangUp: jest.fn<Promise<void>, [{forEveryone: boolean}]>().mockResolvedValue(undefined),
        addParticipant: jest.fn().mockReturnValue(participant),
        feature: jest.fn().mockReturnValue(dataChannel),
        on: jest.fn((event: CallEvent, listener: CallListener) => {
            if (!listeners.has(event)) { listeners.set(event, new Set()); }
            listeners.get(event)!.add(listener);
        }),
        off: jest.fn((event: CallEvent, listener: CallListener) => {
            listeners.get(event)?.delete(listener);
        }),
        listenersFor: (event: CallEvent) => Array.from(listeners.get(event) ?? []),
        emit: (event: CallEvent, update?: Parameters<CallListener>[0]) => {
            Array.from(listeners.get(event) ?? []).forEach(listener => listener(update));
        }
    };
}

type TestCall = ReturnType<typeof createCall>;

// Actually remove and remount CallScreen when reset completes.
// Keeping the providers mounted would miss the App-owned billing regression.
function useTestCallingStack(): ReturnType<typeof useCallingStack> {
    const [ready, setReady] = useState(true);
    return {
        callClient: ready ? callClient : undefined,
        callAgent: ready ? callAgent : undefined,
        isCallingStackReady: ready,
        resetCallingStack: async () => {
            setReady(false);
            await resetCallingStack();
            setReady(true);
        }
    };
}

function HistoryControls() {
    const navigate = useNavigate();
    return <>
        <button onClick={() => navigate(-1)}>History back</button>
        <button onClick={() => navigate(1)}>History forward</button>
    </>;
}

function render(ui: ReactElement) {
    return renderComponent(
        <MemoryRouter>
            <HistoryControls/>
            <Routes>
                <Route path='/' element={ui}>
                    <Route path='admin' element={<AdminScreen/>}/>
                </Route>
            </Routes>
        </MemoryRouter>
    );
}

async function acceptCall(call: TestCall, backendMeeting = meeting) {
    beginAssistance.mockResolvedValueOnce({meeting: backendMeeting, assistanceRequest});
    join.mockReturnValueOnce(call);
    await act(async () => {
        fireEvent.click(screen.getByRole('button', {name: 'Accept test call'}));
    });
}

function changeCallState(call: TestCall, state: CallState) {
    act(() => {
        call.state = state;
        if (state === 'Disconnected') { call.callEndReason ??= {code: 0}; }
        call.emit('stateChanged');
    });
}

async function advanceTime(milliseconds: number) {
    await act(async () => { jest.advanceTimersByTime(milliseconds); });
}

function billingHeading() {
    return screen.getByRole('heading', {name: 'Anruf beendet'});
}

function expectNoBilling() {
    expect(screen.queryByRole('heading', {name: 'Anruf beendet'})).not.toBeInTheDocument();
}

describe('App call completion and billing', () => {
    let resetCompleted: ReturnType<typeof deferred<void>>;

    beforeEach(() => {
        jest.useFakeTimers();
        jest.spyOn(console, 'log').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
        jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
        jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
        jest.spyOn(crypto, 'randomUUID').mockReturnValue(groupId);
        resetCompleted = deferred<void>();
        resetCallingStack.mockReturnValue(resetCompleted.promise);
        callingStack.mockImplementation(useTestCallingStack);
        (LaunchScreen as jest.MockedFunction<typeof LaunchScreen>).mockImplementation(() => <MockLaunchControl/>);
        callAgentHook.mockReturnValue(callAgent);
        endAssistance.mockResolvedValue(undefined);
        jest.mocked(TowerApi.index).mockResolvedValue({voucherTypes: [{name: 'MINI', minutes: 20, validityDays: 30}]});
    });

    afterEach(() => {
        cleanup();
        jest.clearAllTimers();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it.each([
        {choice: 'Anruf abrechnen', nonBillable: false},
        {choice: 'Nicht abrechnen', nonBillable: true}
    ])('submits "$choice" with the backend meeting after normal disconnect', async ({choice, nonBillable}) => {
        const call = createCall('Connecting');
        render(<App/>);
        await acceptCall(call);
        changeCallState(call, 'Connected');
        changeCallState(call, 'Connected');

        expect(join).toHaveBeenCalledWith({groupId});
        expect(call.addParticipant).toHaveBeenCalledTimes(1);
        expect(call.addParticipant).toHaveBeenCalledWith(assistanceRequest.user);
        expect(call.feature).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('call-provider')).toHaveAttribute('data-call-id', call.id);

        changeCallState(call, 'Disconnected');

        expect(billingHeading()).toBeVisible();
        expect(billingHeading()).toHaveFocus();
        expect(billingHeading().closest('[data-testid$="provider"]')).toBeNull();
        expect(document.getElementById('call-screen')).not.toBeVisible();
        expect(screen.queryByRole('heading', {name: 'Anrufoptionen'})).not.toBeInTheDocument();
        expect(endAssistance).not.toHaveBeenCalled();
        expect(resetCallingStack).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', {name: choice}));

        expect(endAssistance).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledWith(meeting, nonBillable);
        expectNoBilling();
        expect(screen.getByRole('button', {name: 'Accept test call'})).toBeEnabled();
        await advanceTime(60_000);
        expect(endAssistance).toHaveBeenCalledTimes(1);
    });

    it('defaults to non-billable exactly 60 seconds after disconnect', async () => {
        const call = createCall();
        render(<App/>);
        await acceptCall(call);
        changeCallState(call, 'Disconnected');

        await advanceTime(59_999);
        expect(billingHeading()).toBeVisible();
        expect(endAssistance).not.toHaveBeenCalled();
        await advanceTime(1);

        expect(endAssistance).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledWith(meeting, true);
        expectNoBilling();
        await advanceTime(60_000);
        expect(endAssistance).toHaveBeenCalledTimes(1);
    });

    it.each(['local hangup', 'remote participant removal'])('finalizes %s once on disconnect', async reason => {
        const call = createCall();
        const hangUp = deferred<void>();
        call.hangUp.mockReturnValue(hangUp.promise);
        render(<App/>);
        await acceptCall(call);

        if (reason === 'local hangup') {
            fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));
            fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));
        } else {
            act(() => {
                call.emit('remoteParticipantsUpdated', participantRemoval);
                call.emit('remoteParticipantsUpdated', participantRemoval);
            });
        }

        expect(call.hangUp).toHaveBeenCalledTimes(1);
        expect(call.hangUp).toHaveBeenCalledWith({forEveryone: true});
        expect(screen.getByRole('button', {name: 'Auflegen'})).toBeDisabled();
        expectNoBilling();
        expect(endAssistance).not.toHaveBeenCalled();

        changeCallState(call, 'Disconnected');
        expectNoBilling();
        await act(async () => { hangUp.resolve(); });
        expect(billingHeading()).toBeVisible();
        expect(screen.getByRole('status')).toHaveTextContent(
            reason === 'local hangup' ? 'Du hast aufgelegt.' : 'Die Nutzer:in hat aufgelegt.'
        );
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
        expect(document.querySelector('audio')).toHaveAttribute('src', 'call-end-tone.mp3');
        fireEvent.click(screen.getByRole('button', {name: 'Nicht abrechnen'}));
        await advanceTime(10_000);

        expect(resetCallingStack).not.toHaveBeenCalled();
        expect(endAssistance).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledWith(meeting, true);
        expectNoBilling();
    });

    it.each(['hangup rejection', 'hangup watchdog'])('keeps billing and its deadline across %s provider teardown', async reason => {
        const call = createCall();
        const hangUp = deferred<void>();
        call.hangUp.mockReturnValue(hangUp.promise);
        render(<App/>);
        await acceptCall(call);
        const originalCallProvider = screen.getByTestId('call-provider');
        fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));

        if (reason === 'hangup rejection') {
            await act(async () => { hangUp.reject(new Error('ACS hangup failed')); });
        } else {
            await advanceTime(9_999);
            expect(resetCallingStack).not.toHaveBeenCalled();
            expectNoBilling();
            await advanceTime(1);
        }

        expect(resetCallingStack).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('call-client-provider')).not.toBeInTheDocument();
        expect(screen.queryByTestId('call-agent-provider')).not.toBeInTheDocument();
        expect(screen.queryByTestId('call-provider')).not.toBeInTheDocument();
        expect(document.getElementById('call-screen')).toBeNull();
        expect(screen.getByRole('status')).toHaveTextContent('Die Verbindung wurde unerwartet beendet.');
        expect(document.querySelector('audio')).toHaveAttribute('src', 'call-error-tone.mp3');
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
        const heading = billingHeading();
        expect(heading).toBeVisible();
        expect(heading).toHaveFocus();
        expect(endAssistance).not.toHaveBeenCalled();

        await advanceTime(20_000);
        await act(async () => { resetCompleted.resolve(); });

        expect(screen.getByTestId('call-provider')).not.toBe(originalCallProvider);
        expect(billingHeading()).toBe(heading);
        expect(screen.queryByRole('heading', {name: 'Anrufoptionen'})).not.toBeInTheDocument();
        expect(beginAssistance).toHaveBeenCalledTimes(1);
        await advanceTime(39_999);
        expect(endAssistance).not.toHaveBeenCalled();
        await advanceTime(1);

        expect(endAssistance).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledWith(meeting, true);
        expectNoBilling();
        expect(screen.getByRole('button', {name: 'Accept test call'})).toBeEnabled();
        expect(resetCallingStack).toHaveBeenCalledTimes(1);
    });

    it('lets staff submit without providers or an API response, and ignores a late API rejection during the next call', async () => {
        const firstCall = createCall();
        const submission = deferred<void>();
        firstCall.hangUp.mockRejectedValue(new Error('ACS hangup failed'));
        endAssistance.mockReturnValueOnce(submission.promise);
        render(<App/>);
        await acceptCall(firstCall);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));
        });
        expect(screen.queryByTestId('call-provider')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', {name: 'Anruf abrechnen'}));
        expect(endAssistance).toHaveBeenCalledWith(meeting, false);
        expectNoBilling();
        await act(async () => { resetCompleted.resolve(); });

        const nextCall = createCall();
        await acceptCall(nextCall, 'next-backend-meeting');
        await act(async () => { submission.reject(new Error('Backend unavailable')); });
        await advanceTime(60_000);

        expect(screen.getByRole('button', {name: 'Auflegen'})).toBeEnabled();
        expectNoBilling();
        expect(resetCallingStack).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledTimes(1);
        expect(nextCall.hangUp).not.toHaveBeenCalled();
        changeCallState(nextCall, 'Disconnected');
        fireEvent.click(screen.getByRole('button', {name: 'Nicht abrechnen'}));
        expect(endAssistance).toHaveBeenNthCalledWith(2, 'next-backend-meeting', true);
    });

    it('ignores duplicate and queued stale events and a late hangup rejection after the next call starts', async () => {
        const firstCall = createCall();
        const hangUp = deferred<void>();
        firstCall.hangUp.mockReturnValue(hangUp.promise);
        render(<App/>);
        await acceptCall(firstCall);
        // Retain queued callbacks even after off(), as a real SDK event may already be dispatched.
        const staleStateChanged = firstCall.listenersFor('stateChanged')[0];
        const staleParticipantsUpdated = firstCall.listenersFor('remoteParticipantsUpdated')[0];
        fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));
        changeCallState(firstCall, 'Disconnected');
        // An unresolved cleanup is bounded by the watchdog, even after disconnect.
        await advanceTime(10_000);
        await act(async () => { resetCompleted.resolve(); });
        const heading = billingHeading();

        expect(firstCall.listenersFor('idChanged')).toHaveLength(0);
        expect(firstCall.listenersFor('stateChanged')).toHaveLength(0);
        expect(firstCall.listenersFor('remoteParticipantsUpdated')).toHaveLength(0);
        act(() => {
            staleStateChanged();
            staleStateChanged();
            staleParticipantsUpdated(participantRemoval);
        });
        expect(billingHeading()).toBe(heading);
        expect(endAssistance).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', {name: 'Anruf abrechnen'}));

        const nextCall = createCall();
        await acceptCall(nextCall, 'next-backend-meeting');
        await act(async () => {
            staleStateChanged();
            staleParticipantsUpdated(participantRemoval);
            firstCall.state = 'Connected';
            staleStateChanged();
            hangUp.reject(new Error('Late hangup failure'));
        });
        await advanceTime(10_000);

        expectNoBilling();
        expect(screen.getByRole('button', {name: 'Auflegen'})).toBeEnabled();
        expect(nextCall.hangUp).not.toHaveBeenCalled();
        expect(firstCall.hangUp).toHaveBeenCalledTimes(1);
        expect(firstCall.addParticipant).toHaveBeenCalledTimes(1);
        expect(resetCallingStack).toHaveBeenCalledTimes(1);
        expect(beginAssistance).toHaveBeenCalledTimes(2);
        expect(endAssistance).toHaveBeenCalledTimes(1);
        changeCallState(nextCall, 'Disconnected');
        fireEvent.click(screen.getByRole('button', {name: 'Nicht abrechnen'}));
        expect(endAssistance).toHaveBeenCalledTimes(2);
        expect(endAssistance).toHaveBeenNthCalledWith(1, meeting, false);
        expect(endAssistance).toHaveBeenNthCalledWith(2, 'next-backend-meeting', true);
    });

    it('does not bill when beginAssistance fails before returning a meeting', async () => {
        beginAssistance.mockRejectedValueOnce(new Error('Begin failed'));
        render(<App/>);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', {name: 'Accept test call'}));
        });

        expectNoBilling();
        expect(join).not.toHaveBeenCalled();
        expect(screen.getByRole('button', {name: 'Accept test call'})).toBeEnabled();
        expect(resetCallingStack).not.toHaveBeenCalled();
        await advanceTime(60_000);
        expect(endAssistance).not.toHaveBeenCalled();
    });

    it('retains the backend meeting for billing when ACS join fails', async () => {
        beginAssistance.mockResolvedValueOnce({meeting, assistanceRequest});
        join.mockImplementationOnce(() => { throw new Error('Join failed'); });
        render(<App/>);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', {name: 'Accept test call'}));
        });

        expect(billingHeading()).toBeVisible();
        expect(endAssistance).not.toHaveBeenCalled();
        expect(resetCallingStack).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', {name: 'Nicht abrechnen'}));
        expect(endAssistance).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledWith(meeting, true);
        expectNoBilling();
    });

    it('ends a cancelled late begin as non-billable without joining or disturbing the next call', async () => {
        const pendingBegin = deferred<BeginResponse>();
        beginAssistance.mockReturnValueOnce(pendingBegin.promise);
        render(<App/>);
        fireEvent.click(screen.getByRole('button', {name: 'Accept test call'}));
        fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));
        expectNoBilling();
        expect(endAssistance).not.toHaveBeenCalled();
        expect(join).not.toHaveBeenCalled();

        const nextCall = createCall();
        await acceptCall(nextCall, 'next-backend-meeting');
        await act(async () => {
            pendingBegin.resolve({meeting: 'cancelled-backend-meeting', assistanceRequest});
        });

        expect(join).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledWith('cancelled-backend-meeting', true);
        expectNoBilling();
        expect(screen.getByRole('button', {name: 'Auflegen'})).toBeEnabled();
        expect(nextCall.hangUp).not.toHaveBeenCalled();
        expect(resetCallingStack).not.toHaveBeenCalled();
        changeCallState(nextCall, 'Disconnected');
        fireEvent.click(screen.getByRole('button', {name: 'Anruf abrechnen'}));
        expect(endAssistance).toHaveBeenCalledTimes(2);
        expect(endAssistance).toHaveBeenNthCalledWith(2, 'next-backend-meeting', false);
    });

    it('finalizes a join that is already disconnected without waiting for an SDK event', async () => {
        const call = createCall('Disconnected');
        render(<App/>);
        await acceptCall(call);

        expect(billingHeading()).toBeVisible();
        expect(call.addParticipant).not.toHaveBeenCalled();
        expect(call.feature).not.toHaveBeenCalled();
        expect(call.hangUp).not.toHaveBeenCalled();
        expect(resetCallingStack).not.toHaveBeenCalled();
        expect(call.listenersFor('stateChanged')).toHaveLength(0);
        expect(endAssistance).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', {name: 'Nicht abrechnen'}));
        expect(endAssistance).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledWith(meeting, true);
    });

    it('hides call controls and options on admin without replacing the call', async () => {
        const call = createCall();
        render(<App/>);
        await acceptCall(call);
        const provider = screen.getByTestId('call-provider');
        const listeners = call.listenersFor('stateChanged');
        const adminButton = screen.getByRole('button', {name: 'Admin'});
        fireEvent.click(adminButton);

        expect(screen.getByRole('heading', {name: 'Admin'})).toHaveFocus();
        expect(document.getElementById('calling-workflow')).toHaveAttribute('hidden');
        expect(document.getElementById('calling-workflow')).toHaveAttribute('inert');
        expect(document.getElementById('call-options-dialog')).not.toBeVisible();
        expect(screen.queryByRole('button', {name: 'Auflegen'})).not.toBeInTheDocument();
        expect(screen.getByTestId('call-provider')).toBe(provider);

        fireEvent.click(screen.getByRole('link', {name: 'Zurück'}));
        expect(screen.getByRole('button', {name: 'Auflegen'})).toBeVisible();
        expect(screen.getByRole('button', {name: /Fertig/})).toHaveFocus();
        fireEvent.click(screen.getByRole('button', {name: /Fertig/}));
        fireEvent.click(adminButton);
        fireEvent.click(screen.getByRole('link', {name: 'Zurück'}));
        expect(adminButton).toHaveFocus();
        expect(screen.getByTestId('call-provider')).toBe(provider);
        expect(call.listenersFor('stateChanged')).toEqual(listeners);
        expect(beginAssistance).toHaveBeenCalledTimes(1);
        expect(join).toHaveBeenCalledTimes(1);
        expect(call.hangUp).not.toHaveBeenCalled();
        expect(resetCallingStack).not.toHaveBeenCalled();
    });

    it('shares ringing with admin and resumes polling without stealing focus after billing', async () => {
        (LaunchScreen as jest.MockedFunction<typeof LaunchScreen>).mockImplementation(
            jest.requireActual('../Components/LaunchScreen').default
        );
        const assistanceToken = TowerApi.assistanceToken as jest.MockedFunction<typeof TowerApi.assistanceToken>;
        const offerAssistance = TowerApi.offerAssistance as jest.MockedFunction<typeof TowerApi.offerAssistance>;
        assistanceToken.mockResolvedValue({userToken: {
            user: {communicationUserId: 'assistant', username: 'Assistant'},
            token: 'test-token',
            expiresOn: new Date(Date.now() + 86_400_000)
        }});
        offerAssistance.mockResolvedValue({assistanceRequest});
        jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
        jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
        const call = createCall();
        beginAssistance.mockResolvedValueOnce({meeting, assistanceRequest});
        join.mockReturnValueOnce(call);
        render(<App/>);
        await act(async () => {});
        await advanceTime(2_000);
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', {name: /Anfrage annehmen/}));
        });
        fireEvent.click(screen.getByRole('button', {name: 'Admin'}));
        expect(screen.queryByRole('status', {name: 'Eingehender Anruf'})).not.toBeInTheDocument();
        changeCallState(call, 'Disconnected');
        await advanceTime(20_000);
        expect(offerAssistance).toHaveBeenCalledTimes(1);
        // One ringtone and one call-end tone; billing must not restart the ringtone.
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
        expect(document.querySelector('audio')?.muted).toBe(true);
        fireEvent.click(screen.getByRole('button', {name: 'Nicht abrechnen'}));

        expect(screen.getByRole('heading', {name: 'Admin'})).toHaveFocus();
        expect(screen.queryByRole('status', {name: 'Eingehender Anruf'})).not.toBeInTheDocument();
        await advanceTime(2_000);
        expect(screen.getByRole('status', {name: 'Eingehender Anruf'})).toHaveTextContent('Eingehender Anruf');
        expect(screen.getByRole('heading', {name: 'Admin'})).toHaveFocus();
        expect(offerAssistance).toHaveBeenCalledTimes(2);
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(3);
        expect(endAssistance).toHaveBeenCalledWith(meeting, true);
    });

    it.each(['billing', 'navigation'])('clears voucher codes when the admin screen unmounts for %s', async interruption => {
        jest.mocked(TowerApi.createVouchers).mockResolvedValue({
            codes: ['ABCD-2345'], expiresOn: new Date('2030-12-01T00:00:00Z')
        });
        const call = createCall();
        render(<App/>);
        await acceptCall(call);
        await act(async () => { fireEvent.click(screen.getByRole('button', {name: 'Admin'})); });
        await act(async () => { fireEvent.click(screen.getByRole('button', {name: 'Gutscheine erstellen'})); });
        expect(screen.getByRole('textbox', {name: 'Zuletzt erstellte Gutscheine'})).toHaveValue('ABCD-2345');

        if (interruption === 'billing') {
            changeCallState(call, 'Disconnected');
            expect(billingHeading()).toBeVisible();
            fireEvent.click(screen.getByRole('button', {name: 'Nicht abrechnen'}));
        } else {
            fireEvent.click(screen.getByRole('link', {name: 'Zurück'}));
            fireEvent.click(screen.getByRole('button', {name: 'Admin'}));
        }
        expect(screen.getByRole('textbox', {name: 'Zuletzt erstellte Gutscheine'})).toHaveValue('');
        expect(screen.getByRole('button', {name: 'Gutscheine kopieren'})).toBeDisabled();
        expect(TowerApi.createVouchers).toHaveBeenCalledTimes(1);
    });

    it('preserves the active call across browser back and forward', async () => {
        const call = createCall();
        render(<App/>);
        await acceptCall(call);
        const clientProvider = screen.getByTestId('call-client-provider');
        const agentProvider = screen.getByTestId('call-agent-provider');
        const provider = screen.getByTestId('call-provider');
        const listeners = call.listenersFor('stateChanged');
        fireEvent.click(screen.getByRole('button', {name: 'Admin'}));
        fireEvent.click(screen.getByRole('button', {name: 'History back'}));
        expect(screen.getByRole('button', {name: 'Auflegen'})).toBeEnabled();
        fireEvent.click(screen.getByRole('button', {name: 'History forward'}));
        expect(screen.getByRole('heading', {name: 'Admin'})).toHaveFocus();
        fireEvent.click(screen.getByRole('link', {name: 'Zurück'}));

        expect(screen.getByTestId('call-client-provider')).toBe(clientProvider);
        expect(screen.getByTestId('call-agent-provider')).toBe(agentProvider);
        expect(screen.getByTestId('call-provider')).toBe(provider);
        expect(call.listenersFor('stateChanged')).toEqual(listeners);
        expect(beginAssistance).toHaveBeenCalledTimes(1);
        expect(join).toHaveBeenCalledTimes(1);
        expect(call.hangUp).not.toHaveBeenCalled();
        expect(resetCallingStack).not.toHaveBeenCalled();
        expect(endAssistance).not.toHaveBeenCalled();
        expect(screen.getByRole('button', {name: 'Auflegen'})).toBeEnabled();
    });

    it('keeps billing visible and preserves its deadline across admin history navigation', async () => {
        const call = createCall();
        render(<App/>);
        await acceptCall(call);
        fireEvent.click(screen.getByRole('button', {name: 'Admin'}));
        changeCallState(call, 'Disconnected');
        const heading = billingHeading();
        await advanceTime(20_000);
        fireEvent.click(screen.getByRole('button', {name: 'History back'}));
        fireEvent.click(screen.getByRole('button', {name: 'History forward'}));

        expect(billingHeading()).toBe(heading);
        expect(heading).toBeVisible();
        expect(heading).toHaveFocus();
        expect(screen.queryByRole('heading', {name: 'Admin'})).not.toBeInTheDocument();
        await advanceTime(39_999);
        expect(endAssistance).not.toHaveBeenCalled();
        await advanceTime(1);
        expect(endAssistance).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledWith(meeting, true);
        expectNoBilling();
        expect(screen.getByRole('heading', {name: 'Admin'})).toHaveFocus();
        await advanceTime(60_000);
        expect(endAssistance).toHaveBeenCalledTimes(1);
    });

    it.each(['disconnect', 'hangup rejection', 'hangup watchdog'])('shows billing instead of admin after %s', async reason => {
        const call = createCall();
        const hangUp = deferred<void>();
        call.hangUp.mockReturnValue(hangUp.promise);
        render(<App/>);
        await acceptCall(call);
        fireEvent.click(screen.getByRole('button', {name: 'Admin'}));
        expect(screen.getByRole('heading', {name: 'Admin'})).toBeVisible();
        if (reason !== 'disconnect') {
            act(() => { call.emit('remoteParticipantsUpdated', participantRemoval); });
        }

        if (reason === 'disconnect') {
            changeCallState(call, 'Disconnected');
        } else if (reason === 'hangup rejection') {
            await act(async () => { hangUp.reject(new Error('ACS hangup failed')); });
        } else {
            await advanceTime(10_000);
        }

        expect(screen.queryByRole('heading', {name: 'Admin'})).not.toBeInTheDocument();
        expect(billingHeading()).toBeVisible();
        expect(billingHeading()).toHaveFocus();
        expect(endAssistance).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', {name: 'Anruf abrechnen'}));
        expect(endAssistance).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledWith(meeting, false);
        expectNoBilling();
        expect(screen.getByRole('heading', {name: 'Admin'})).toBeVisible();
        expect(screen.getByRole('heading', {name: 'Admin'})).toHaveFocus();
        await advanceTime(60_000);
        expect(endAssistance).toHaveBeenCalledTimes(1);
    });

    it.each([
        {reason: {code: 0}, message: 'Die Nutzer:in hat aufgelegt.', tone: 'call-end-tone.mp3'},
        {reason: {code: 0, subCode: 4521}, message: 'Die Verbindung wurde unerwartet beendet.', tone: 'call-error-tone.mp3'},
        {reason: {code: 410, subCode: 3101}, message: 'Die Verbindung wurde unerwartet beendet.', tone: 'call-error-tone.mp3'},
        {reason: undefined, message: 'Die Verbindung wurde unerwartet beendet.', tone: 'call-error-tone.mp3'}
    ])('preserves participant diagnostics $reason across local cleanup', async ({reason, message, tone}) => {
        const call = createCall();
        render(<App/>);
        await acceptCall(call);
        const staleRemoval = call.listenersFor('remoteParticipantsUpdated')[0];
        const update = {added: [], removed: [call.participant as unknown as RemoteParticipant]};
        call.participant.callEndReason = reason;
        await act(async () => { call.emit('remoteParticipantsUpdated', update); });
        expect(call.hangUp).toHaveBeenCalledTimes(1);
        // Local cleanup supplies a success code even when the user dropped unexpectedly.
        call.participant.callEndReason = {code: 0};
        changeCallState(call, 'Disconnected');
        act(() => { staleRemoval(update); });

        expect(screen.getByRole('status')).toHaveTextContent(message);
        expect(document.querySelector('audio')).toHaveAttribute('src', tone);
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
        expect(call.participant.off).toHaveBeenCalledWith('stateChanged', expect.any(Function));
    });

    it.each(['participants first', 'call first'])('handles whole-call disconnection with %s', async order => {
        const call = createCall();
        render(<App/>);
        await acceptCall(call);
        const removal = call.listenersFor('remoteParticipantsUpdated')[0];
        const stateChanged = call.listenersFor('stateChanged')[0];
        call.callEndReason = {code: 0, subCode: 4097};
        call.participant.callEndReason = call.callEndReason;
        call.participant.state = 'Disconnected';
        const update = {added: [], removed: [call.participant as unknown as RemoteParticipant]};
        act(() => {
            if (order === 'participants first') { removal(update); }
            call.state = 'Disconnected';
            stateChanged();
            removal(update);
            stateChanged();
        });

        expect(screen.getByRole('status')).toHaveTextContent('Die Nutzer:in hat aufgelegt.');
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
        expect(call.hangUp).not.toHaveBeenCalled();
    });

    it.each([
        {code: 496, subCode: 7},
        {code: 0, subCode: 4521},
        {code: 0, subCode: 99999}
    ])('reports a whole-call failure with diagnostics %j', async reason => {
        const call = createCall();
        render(<App/>);
        await acceptCall(call);
        call.callEndReason = reason;
        changeCallState(call, 'Disconnected');
        expect(screen.getByRole('status')).toHaveTextContent('Die Verbindung wurde unerwartet beendet.');
        expect(document.querySelector('audio')).toHaveAttribute('src', 'call-error-tone.mp3');
    });

    it.each([
        {code: 0, subCode: 4501},
        {code: 487, subCode: 4501},
        {code: 487, subCode: 0},
        {code: 487, subCode: 540487}
    ])('announces assistant cancellation during connection with diagnostics %j', async reason => {
        const call = createCall('Connecting');
        render(<App/>);
        await acceptCall(call);
        await act(async () => { fireEvent.click(screen.getByRole('button', {name: 'Auflegen'})); });
        call.callEndReason = reason;
        changeCallState(call, 'Disconnected');
        expect(screen.getByRole('status')).toHaveTextContent('Du hast aufgelegt.');
        expect(document.querySelector('audio')).toHaveAttribute('src', 'call-end-tone.mp3');
        expect(call.addParticipant).not.toHaveBeenCalled();
        expect(resetCallingStack).not.toHaveBeenCalled();
    });

    it('does not mistake an invitation failure for a user hangup', async () => {
        const call = createCall();
        call.participant.state = 'Connecting';
        render(<App/>);
        await acceptCall(call);
        await act(async () => { call.emit('remoteParticipantsUpdated', participantRemoval); });
        changeCallState(call, 'Disconnected');
        expect(screen.getByRole('status')).toHaveTextContent('Die Verbindung wurde unerwartet beendet.');
    });

    it('tracks the user connecting after invitation and ignores unrelated participant removal', async () => {
        const call = createCall();
        call.participant.state = 'Connecting';
        render(<App/>);
        await acceptCall(call);
        act(() => {
            call.participant.state = 'Connected';
            call.participant.emitStateChanged();
            call.emit('remoteParticipantsUpdated', {added: [], removed: [{
                identifier: {communicationUserId: 'another-participant'},
                callEndReason: {code: 0}
            } as RemoteParticipant]});
        });
        expect(call.hangUp).not.toHaveBeenCalled();
        expectNoBilling();
        changeCallState(call, 'Disconnected');
        expect(screen.getByRole('status')).toHaveTextContent('Die Nutzer:in hat aufgelegt.');
    });

    it('reports a hangup rejection after disconnect as an error and survives the provider reset', async () => {
        const call = createCall();
        const hangUp = deferred<void>();
        call.hangUp.mockReturnValue(hangUp.promise);
        render(<App/>);
        await acceptCall(call);
        fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));
        changeCallState(call, 'Disconnected');
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
        await act(async () => { hangUp.reject(new Error('Media cleanup failed')); });
        const notice = screen.getByRole('status');
        expect(notice).toHaveTextContent('Die Verbindung wurde unerwartet beendet.');
        expect(resetCallingStack).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('call-provider')).not.toBeInTheDocument();
        await advanceTime(3_000);
        await act(async () => { resetCompleted.resolve(); });
        expect(screen.getByRole('status')).toBe(notice);
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
        await advanceTime(2_999);
        expect(notice).toBeVisible();
        await advanceTime(1);
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
        expect(billingHeading()).toBeVisible();
    });

    it('clears the previous notice on acceptance and announces an identical outcome again', async () => {
        render(<App/>);
        const call = createCall();
        await acceptCall(call);
        changeCallState(call, 'Disconnected');
        expect(screen.getByRole('status')).toHaveTextContent('Die Nutzer:in hat aufgelegt.');
        await advanceTime(3_000);
        fireEvent.click(screen.getByRole('button', {name: 'Nicht abrechnen'}));
        const nextCall = createCall();
        await acceptCall(nextCall, 'next-meeting');
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
        changeCallState(nextCall, 'Disconnected');
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
        await advanceTime(3_000);
        expect(screen.getByRole('status')).toHaveTextContent('Die Nutzer:in hat aufgelegt.');
        await advanceTime(3_000);
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('shows completion feedback outside the hidden admin workflow', async () => {
        const call = createCall();
        render(<App/>);
        await acceptCall(call);
        fireEvent.click(screen.getByRole('button', {name: 'Admin'}));
        changeCallState(call, 'Disconnected');
        const notice = screen.getByRole('status');
        expect(notice).toBeVisible();
        expect(notice.closest('#calling-workflow')).toBeNull();
        expect(billingHeading()).toHaveFocus();
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    });

    it('finalizes at the watchdog without resetting if the SDK disconnected but omitted its event', async () => {
        const call = createCall();
        render(<App/>);
        await acceptCall(call);
        await act(async () => { fireEvent.click(screen.getByRole('button', {name: 'Auflegen'})); });
        call.state = 'Disconnected';
        await advanceTime(10_000);

        expect(billingHeading()).toBeVisible();
        expect(resetCallingStack).not.toHaveBeenCalled();
        expect(endAssistance).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', {name: 'Nicht abrechnen'}));
        expect(endAssistance).toHaveBeenCalledTimes(1);
        expect(endAssistance).toHaveBeenCalledWith(meeting, true);
    });
});
