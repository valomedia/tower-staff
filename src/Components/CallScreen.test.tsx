// Copyright © 2026 valo.media GmbH. All rights reserved.

import { PropsWithChildren, useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { CallEndReason as AcsCallEndReason, RemoteParticipant } from '@azure/communication-calling';
import { AppContext } from '../Routes/App';
import * as TowerApi from '../Api/TowerApi';
import CallScreen from './CallScreen';
import CallEndNotification from './CallEndNotification';
import { CallEndReason } from '../Models/CallEndReason';

jest.mock('../Routes/App', () => ({AppContext: require('react').createContext({})}));
jest.mock('../Api/TowerApi', () => ({beginAssistance: jest.fn()}));
jest.mock('./MapComponent', () => () => null);
jest.mock('./ProfileComponent', () => () => null);
jest.mock('@azure/communication-calling', () => ({Features: {DataChannel: 'data-channel'}}));
jest.mock('@azure/communication-react', () => ({
    CallProvider: ({children}: PropsWithChildren<{}>) => children,
    useCallAgent: () => ({join: mockJoin})
}));

const mockJoin = jest.fn();
const resetCallingStack = jest.fn();
const publishReason = jest.fn();
const assistance = {
    assistanceRequest: {
        user: {communicationUserId: 'caller', username: 'caller'},
        startDateTime: new Date()
    }
};

type ParticipantUpdate = {added: RemoteParticipant[], removed: RemoteParticipant[]};
type Listener = (event?: ParticipantUpdate) => void;

class MockParticipant {
    identifier: {communicationUserId: string};
    state: RemoteParticipant['state'] = 'Connecting';
    callEndReason?: AcsCallEndReason;
    videoStreams = [];
    listeners: Record<string, Set<() => void>> = {};
    constructor(id = 'caller') { this.identifier = {communicationUserId: id}; }
    on = (event: string, listener: () => void) => {
        (this.listeners[event] ??= new Set()).add(listener);
    };
    off = (event: string, listener: () => void) => { this.listeners[event]?.delete(listener); };
    setState(state: RemoteParticipant['state']) {
        this.state = state;
        this.listeners.stateChanged?.forEach(listener => listener());
    }
}

class MockCall {
    id = 'call-id';
    state = 'Connecting';
    callEndReason?: AcsCallEndReason = {code: 0, subCode: 0};
    remoteParticipants: RemoteParticipant[] = [];
    listeners: Record<string, Set<Listener>> = {};
    hangUp = jest.fn(async () => {});
    user = new MockParticipant();
    addParticipant = jest.fn((): RemoteParticipant | Promise<RemoteParticipant> => {
        const participant = this.user as unknown as RemoteParticipant;
        this.remoteParticipants.push(participant);
        this.emit('remoteParticipantsUpdated', {added: [participant], removed: []});
        // The stateful ACS client wraps the SDK's synchronous result in a Promise.
        return Promise.resolve(participant);
    });
    feature = jest.fn(() => ({
        createDataChannelSender: () => ({setParticipants: jest.fn()}),
        on: jest.fn()
    }));
    on = (event: string, listener: Listener) => {
        (this.listeners[event] ??= new Set()).add(listener);
    };
    off = (event: string, listener: Listener) => { this.listeners[event]?.delete(listener); };
    emit(event: string, value?: ParticipantUpdate) {
        this.listeners[event]?.forEach(listener => listener(value));
    }
    disconnect(reason?: AcsCallEndReason) {
        this.callEndReason = reason;
        this.state = 'Disconnected';
        this.emit('stateChanged');
    }
    removeUser(reason?: AcsCallEndReason, id = 'caller') {
        const participant = id === 'caller' ? this.user : new MockParticipant(id);
        participant.callEndReason = reason;
        const remoteParticipant = participant as unknown as RemoteParticipant;
        this.remoteParticipants = this.remoteParticipants.filter(user => user !== remoteParticipant);
        this.emit('remoteParticipantsUpdated', {added: [], removed: [remoteParticipant]});
    }
}

function Harness() {
    const [isOnCall, setIsOnCall] = useState(true);
    const [callEndReason, setCallEndReason] = useState<CallEndReason>();
    const [stackReady, setStackReady] = useState(true);
    resetCallingStack.mockImplementation(async () => { setStackReady(false); });

    return (
        <AppContext.Provider value={{
            isOnCall, setIsOnCall, callEndReason,
            setCallEndReason: reason => { publishReason(reason); setCallEndReason(reason); },
            isPresentingCallOptionsDialog: false,
            setIsPresentingCallOptionsDialog: () => {},
            isCallingStackReady: stackReady,
            setUserToken: () => {},
            resetCallingStack
        }}>
            <CallEndNotification reason={callEndReason}/>
            {stackReady && <CallScreen/>}
            <button onClick={() => { setCallEndReason(undefined); setIsOnCall(true); }}>Next call</button>
        </AppContext.Provider>
    );
}

let call: MockCall;

beforeEach(() => {
    jest.useFakeTimers({doNotFake: ['queueMicrotask']});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    Object.defineProperty(window.crypto, 'randomUUID', {configurable: true, value: () => 'group-id'});
    call = new MockCall();
    mockJoin.mockReturnValue(call);
    jest.mocked(TowerApi.beginAssistance).mockResolvedValue(assistance);
});

afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
});

async function startCall(connectUser = true) {
    render(<Harness/>);
    await waitFor(() => expect(mockJoin).toHaveBeenCalledTimes(1));
    await act(async () => {
        call.state = 'Connected';
        call.emit('stateChanged');
        if (connectUser) { call.user.setState('Connected'); }
    });
}

function expectOutcome(reason: CallEndReason) {
    expect(publishReason).toHaveBeenCalledTimes(1);
    expect(publishReason).toHaveBeenLastCalledWith(reason);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
}

it('records assistant intent before remote-removal and disconnect callbacks fire', async () => {
    await startCall();
    call.hangUp.mockImplementation(async () => {
        call.removeUser({code: 0});
        call.disconnect({code: 0});
    });

    fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));

    await waitFor(() => expectOutcome('assistant'));
    expect(screen.getByRole('status')).toHaveTextContent('Sie haben den Anruf beendet.');
    expect(call.hangUp).toHaveBeenCalledTimes(1);
});

it('distinguishes a clean user departure from the subsequent local cleanup', async () => {
    await startCall();
    await act(async () => {
        call.user.setState('Disconnected');
        call.removeUser({code: 0});
    });
    act(() => { call.disconnect({code: 0}); });

    expectOutcome('user');
    expect(call.hangUp).toHaveBeenCalledWith({forEveryone: true});
});

it.each([{code: 410, subCode: 301005}, {code: 0, subCode: 4521}, undefined])(
    'preserves a remote failure after a clean cleanup: %j', async reason => {
        await startCall();
        await act(async () => { call.removeUser(reason); });
        act(() => { call.disconnect({code: 0}); });
        expectOutcome('error');
    }
);

it.each<[AcsCallEndReason, CallEndReason]>([
    [{code: 0, subCode: 4097}, 'user'],
    [{code: 410, subCode: 3101}, 'error']
])('handles whole-call termination before participant removal: %j', async (reason, outcome) => {
    await startCall();
    act(() => { call.disconnect(reason); call.removeUser(reason); });
    expectOutcome(outcome);
    expect(call.hangUp).not.toHaveBeenCalled();
});

it('uses the whole-call failure even if the removed participant has a clean reason', async () => {
    await startCall();
    act(() => {
        call.callEndReason = {code: 410, subCode: 3101};
        call.removeUser({code: 0});
        call.disconnect({code: 0});
    });
    expectOutcome('error');
});

it('ignores removal of anyone other than the requested user', async () => {
    await startCall();
    act(() => { call.removeUser({code: 410}, 'someone-else'); });
    expect(call.hangUp).not.toHaveBeenCalled();
    expect(publishReason).not.toHaveBeenCalled();
});

it('ignores duplicate termination events and clears the hangup watchdog', async () => {
    await startCall();
    const staleDisconnect = Array.from(call.listeners.stateChanged)[0];
    await act(async () => {
        call.removeUser({code: 0});
        call.removeUser({code: 0});
    });
    act(() => {
        call.disconnect({code: 0});
        staleDisconnect();
        jest.advanceTimersByTime(10000);
    });
    expectOutcome('user');
    expect(call.hangUp).toHaveBeenCalledTimes(1);
    expect(resetCallingStack).not.toHaveBeenCalled();
});

it.each(['reject', 'throw', 'timeout'])(
    'reports an error once when hangup fails (%s), surviving calling-stack unmount', async failure => {
        await startCall();
        if (failure === 'reject') { call.hangUp.mockRejectedValue(new Error('Hangup failed')); }
        if (failure === 'throw') { call.hangUp.mockImplementation(() => { throw new Error('Hangup failed'); }); }

        fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));
        await act(async () => { jest.advanceTimersByTime(10000); });

        expectOutcome('error');
        expect(resetCallingStack).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('status')).toHaveTextContent('Der Anruf wurde unterbrochen');
        expect(screen.queryByRole('button', {name: 'Auflegen'})).not.toBeInTheDocument();
        expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
    }
);

it('reports hangup rejection even if ACS has already emitted a clean disconnect', async () => {
    await startCall();
    call.hangUp.mockImplementation(async () => {
        call.disconnect({code: 0});
        throw new Error('Media cleanup failed');
    });
    fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));

    await waitFor(() => expectOutcome('error'));
    expect(resetCallingStack).toHaveBeenCalledTimes(1);
});

it('preserves a participant failure reported during assistant hangup', async () => {
    await startCall();
    call.hangUp.mockImplementation(async () => {
        call.removeUser({code: 410, subCode: 301005});
        call.disconnect({code: 0});
    });
    fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));

    await waitFor(() => expectOutcome('error'));
    expect(call.hangUp).toHaveBeenCalledTimes(1);
});

it('lets a whole-call disconnect finish before attempting redundant cleanup', async () => {
    await startCall();
    await act(async () => { call.removeUser({code: 0}); call.disconnect({code: 0, subCode: 4097}); });

    expectOutcome('user');
    expect(call.hangUp).not.toHaveBeenCalled();
});

it('ignores a late hangup rejection after forced teardown', async () => {
    await startCall();
    let reject!: (error: Error) => void;
    call.hangUp.mockReturnValue(new Promise((_, fail) => { reject = fail; }));
    fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));
    await act(async () => { jest.advanceTimersByTime(10000); });
    await act(async () => { reject(new Error('Late rejection')); });

    expectOutcome('error');
    expect(resetCallingStack).toHaveBeenCalledTimes(1);
});

it('reports beginAssistance failure without attributing it to the user', async () => {
    jest.mocked(TowerApi.beginAssistance).mockRejectedValue(new Error('Backend unavailable'));
    render(<Harness/>);
    await waitFor(() => expectOutcome('error'));
    expect(mockJoin).not.toHaveBeenCalled();
});

it('reports a join failure', async () => {
    mockJoin.mockImplementation(() => { throw new Error('Join failed'); });
    render(<Harness/>);
    await waitFor(() => expectOutcome('error'));
});

it('awaits the stateful participant result before tracking it and completing setup', async () => {
    let resolve!: (participant: RemoteParticipant) => void;
    call.addParticipant.mockReturnValue(new Promise(done => { resolve = done; }));
    await startCall(false);
    act(() => { call.emit('stateChanged'); });

    expect(call.addParticipant).toHaveBeenCalledTimes(1);
    expect(call.feature).not.toHaveBeenCalled();
    expect(screen.getAllByRole('button').find(button => button.id === 'disable-video-button')).toBeDisabled();
    expect(resetCallingStack).not.toHaveBeenCalled();

    // No participant-added event: the resolved participant must also be tracked directly.
    call.user.state = 'Connected';
    await act(async () => { resolve(call.user as unknown as RemoteParticipant); });

    expect(call.user.listeners.stateChanged.size).toBe(1);
    expect(call.feature).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button').find(button => button.id === 'disable-video-button')).toBeEnabled();
    expect(publishReason).not.toHaveBeenCalled();
    expect(resetCallingStack).not.toHaveBeenCalled();
    act(() => { call.disconnect({code: 0}); });
    expectOutcome('user');
});

it('also accepts the underlying SDK synchronous participant result', async () => {
    call.addParticipant.mockReturnValue(call.user as unknown as RemoteParticipant);
    await startCall();

    expect(call.feature).toHaveBeenCalledTimes(1);
    expect(resetCallingStack).not.toHaveBeenCalled();
    act(() => { call.disconnect({code: 0}); });
    expectOutcome('user');
});

it.each(['throw', 'reject'])('reports participant invitation failure (%s) and resets the active call', async failure => {
    if (failure === 'throw') { call.addParticipant.mockImplementation(() => { throw new Error('Invite failed'); }); }
    if (failure === 'reject') { call.addParticipant.mockRejectedValue(new Error('Invite failed')); }
    await startCall();
    expectOutcome('error');
    expect(resetCallingStack).toHaveBeenCalledTimes(1);
    expect(call.feature).not.toHaveBeenCalled();
});

it('does not complete invitation setup while the assistant is hanging up', async () => {
    let resolve!: (participant: RemoteParticipant) => void;
    call.addParticipant.mockReturnValue(new Promise(done => { resolve = done; }));
    await startCall(false);
    call.hangUp.mockReturnValue(new Promise(() => {}));
    fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));

    await act(async () => { resolve(call.user as unknown as RemoteParticipant); });

    expect(call.user.listeners.stateChanged).toBeUndefined();
    expect(call.feature).not.toHaveBeenCalled();
    expect(publishReason).not.toHaveBeenCalled();
    expect(resetCallingStack).not.toHaveBeenCalled();
});

it.each(['resolve', 'reject'])('ignores a late invitation %s after the next call starts', async completion => {
    let resolve!: (participant: RemoteParticipant) => void;
    let reject!: (error: Error) => void;
    call.addParticipant.mockReturnValue(new Promise((done, fail) => { resolve = done; reject = fail; }));
    await startCall(false);
    const oldCall = call;
    act(() => { oldCall.disconnect({code: 603}); });
    expectOutcome('user');

    call = new MockCall();
    mockJoin.mockReturnValue(call);
    fireEvent.click(screen.getByRole('button', {name: 'Next call'}));
    await waitFor(() => expect(mockJoin).toHaveBeenCalledTimes(2));
    await act(async () => {
        call.state = 'Connected';
        call.emit('stateChanged');
        call.user.setState('Connected');
    });
    await act(async () => {
        if (completion === 'resolve') { resolve(oldCall.user as unknown as RemoteParticipant); }
        else { reject(new Error('Late invitation rejection')); }
    });

    expect(oldCall.user.listeners.stateChanged).toBeUndefined();
    expect(oldCall.feature).not.toHaveBeenCalled();
    expect(call.feature).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button').find(button => button.id === 'disable-video-button')).toBeEnabled();
    expect(publishReason).toHaveBeenCalledTimes(1);
    expect(resetCallingStack).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
});

it.each([{code: 0, subCode: 0}, {code: 0}, undefined])(
    'reports asynchronous invitation failure despite successful local cleanup: %j', async reason => {
        await startCall(false);
        act(() => { call.user.setState('Ringing'); });
        call.hangUp.mockImplementation(async () => { call.disconnect({code: 0, subCode: 0}); });

        await act(async () => { call.removeUser(reason); });

        expectOutcome('error');
        expect(screen.getByRole('status')).toHaveTextContent('die Verbindung konnte nicht hergestellt werden');
        expect(call.addParticipant).toHaveBeenCalledTimes(1);
        expect(call.hangUp).toHaveBeenCalledWith({forEveryone: true});
        expect(resetCallingStack).not.toHaveBeenCalled();
    }
);

it('does not mistake a clean group disconnect for a connected user', async () => {
    await startCall(false);
    act(() => { call.disconnect({code: 0, subCode: 0}); });
    expectOutcome('error');
    expect(call.hangUp).not.toHaveBeenCalled();
});

it.each([{code: 603, subCode: 0}, {code: 487, subCode: 10024}])(
    'recognizes an explicit decline before connection and preserves it through cleanup: %j', async reason => {
        await startCall(false);
        call.hangUp.mockImplementation(async () => { call.disconnect({code: 0}); });

        await act(async () => { call.removeUser(reason); });

        expectOutcome('user');
        expect(resetCallingStack).not.toHaveBeenCalled();
    }
);

it('recognizes assistant cancellation while the invitation is pending', async () => {
    await startCall(false);
    call.hangUp.mockImplementation(async () => {
        call.removeUser({code: 0, subCode: 0});
        call.disconnect({code: 0});
    });

    fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));

    await waitFor(() => expectOutcome('assistant'));
    expect(resetCallingStack).not.toHaveBeenCalled();
});

it('samples an already-connected participant and deduplicates state listeners', async () => {
    call.user.state = 'Connected';
    await startCall(false);
    // One existing logging listener and one connection-history listener.
    expect(call.user.listeners.stateChanged.size).toBe(2);
    call.hangUp.mockImplementation(async () => { call.disconnect({code: 0}); });

    await act(async () => {
        call.user.setState('Disconnected');
        call.removeUser({code: 0});
    });

    expectOutcome('user');
    expect(call.user.listeners.stateChanged.size).toBe(1);
});

it('does not count another participant as the requested user connecting', async () => {
    await startCall(false);
    const otherParticipant = new MockParticipant('someone-else');
    otherParticipant.state = 'Connected';
    act(() => {
        call.emit('remoteParticipantsUpdated', {
            added: [otherParticipant as unknown as RemoteParticipant], removed: []
        });
    });
    call.hangUp.mockImplementation(async () => { call.disconnect({code: 0}); });

    await act(async () => { call.removeUser({code: 0}); });

    expectOutcome('error');
});

it('does not start a late call after the assistant cancels during setup', async () => {
    let resolve!: (value: typeof assistance) => void;
    jest.mocked(TowerApi.beginAssistance).mockReturnValue(new Promise(done => { resolve = done; }));
    render(<Harness/>);
    fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));
    await act(async () => { resolve(assistance); });

    expectOutcome('assistant');
    expect(mockJoin).not.toHaveBeenCalled();
});

it.each([0, 487])('recognizes assistant cancellation of a connecting call (code %s)', async code => {
    render(<Harness/>);
    await waitFor(() => expect(mockJoin).toHaveBeenCalledTimes(1));
    call.hangUp.mockImplementation(async () => { call.disconnect({code, subCode: 4501}); });

    fireEvent.click(screen.getByRole('button', {name: 'Auflegen'}));

    await waitFor(() => expectOutcome('assistant'));
    expect(resetCallingStack).not.toHaveBeenCalled();
});

it('does not allow stale callbacks to end the next call', async () => {
    await startCall();
    const oldCall = call;
    const staleDisconnect = Array.from(oldCall.listeners.stateChanged)[0];
    const staleUserCallbacks = Array.from(oldCall.user.listeners.stateChanged);
    act(() => { oldCall.disconnect({code: 0}); });

    call = new MockCall();
    mockJoin.mockReturnValue(call);
    fireEvent.click(screen.getByRole('button', {name: 'Next call'}));
    await waitFor(() => expect(mockJoin).toHaveBeenCalledTimes(2));
    await act(async () => {
        call.state = 'Connected';
        call.emit('stateChanged');
        staleDisconnect();
        staleUserCallbacks.forEach(listener => listener());
    });

    expect(publishReason).toHaveBeenCalledTimes(1);
    expect(resetCallingStack).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    act(() => { call.disconnect({code: 0}); });
    expect(publishReason).toHaveBeenCalledTimes(2);
    expect(publishReason).toHaveBeenLastCalledWith('error');
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
});
