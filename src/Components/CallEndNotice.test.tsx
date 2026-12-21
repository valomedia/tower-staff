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
import { cleanup, render, screen } from '@testing-library/react';
import type { CallCompletion, CallEndOutcome } from '../Lib/callEndOutcome';
import CallEndNotice from './CallEndNotice';

jest.mock('./CallEndNotice.scss', () => ({}));
jest.mock('../Assets/call-end-tone.mp3', () => 'call-end-tone.mp3');
jest.mock('../Assets/call-error-tone.mp3', () => 'call-error-tone.mp3');

async function advanceTime(milliseconds: number): Promise<void> {
    await act(async () => { jest.advanceTimersByTime(milliseconds); });
}

describe('CallEndNotice', () => {
    let onDismiss: jest.Mock<void, [CallCompletion]>;

    beforeEach(() => {
        jest.useFakeTimers();
        onDismiss = jest.fn();
        jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
        jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    });

    afterEach(() => {
        cleanup();
        jest.clearAllTimers();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('stays silent and schedules no dismissal without a completion', async () => {
        const {container} = render(<CallEndNotice onDismiss={onDismiss}/>);

        expect(screen.queryByRole('status')).not.toBeInTheDocument();
        expect(container.querySelector('audio')).not.toHaveAttribute('src');
        expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
        expect(jest.getTimerCount()).toBe(0);
        await advanceTime(6_000);
        expect(onDismiss).not.toHaveBeenCalled();
    });

    it.each<{outcome: CallEndOutcome, message: string, tone: string}>([
        {outcome: 'assistant', message: 'Du hast aufgelegt.', tone: 'call-end-tone.mp3'},
        {outcome: 'user', message: 'Die Nutzer:in hat aufgelegt.', tone: 'call-end-tone.mp3'},
        {outcome: 'error', message: 'Die Verbindung wurde unerwartet beendet.', tone: 'call-error-tone.mp3'}
    ])('announces the $outcome outcome and plays its tone from the beginning', ({outcome, message, tone}) => {
        const {container, rerender} = render(<CallEndNotice onDismiss={onDismiss}/>);
        const audio = container.querySelector('audio')!;
        audio.currentTime = 2;

        rerender(<CallEndNotice completion={{outcome}} onDismiss={onDismiss}/>);

        const notice = screen.getByRole('status');
        expect(notice).toBeVisible();
        expect(notice.textContent).toBe(message);
        expect(notice).toHaveClass(outcome);
        expect(notice).toHaveAttribute('aria-atomic', 'true');
        expect(audio).toHaveAttribute('src', tone);
        expect(audio.currentTime).toBe(0);
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
        expect(onDismiss).not.toHaveBeenCalled();
    });

    it('requests dismissal exactly once at six seconds with the original completion', async () => {
        const completion: CallCompletion = {outcome: 'user', meeting: 'meeting-1'};
        const {rerender} = render(<CallEndNotice completion={completion} onDismiss={onDismiss}/>);

        await advanceTime(5_999);
        expect(screen.getByRole('status')).toBeVisible();
        expect(onDismiss).not.toHaveBeenCalled();
        await advanceTime(1);
        expect(onDismiss).toHaveBeenCalledTimes(1);
        expect(onDismiss.mock.calls[0][0]).toBe(completion);
        await advanceTime(6_000);
        expect(onDismiss).toHaveBeenCalledTimes(1);

        rerender(<CallEndNotice onDismiss={onDismiss}/>);
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
        expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
    });

    it('gives a replacement completion its own tone and full deadline even when its fields are identical', async () => {
        const first: CallCompletion = {outcome: 'user', meeting: 'same-meeting'};
        const second: CallCompletion = {...first};
        const {container, rerender} = render(<CallEndNotice completion={first} onDismiss={onDismiss}/>);
        const audio = container.querySelector('audio')!;
        await advanceTime(3_000);
        audio.currentTime = 2;

        rerender(<CallEndNotice completion={second} onDismiss={onDismiss}/>);

        expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
        expect(audio.currentTime).toBe(0);
        await advanceTime(3_000);
        expect(onDismiss).not.toHaveBeenCalled();
        await advanceTime(2_999);
        expect(onDismiss).not.toHaveBeenCalled();
        await advanceTime(1);
        expect(onDismiss).toHaveBeenCalledTimes(1);
        expect(onDismiss.mock.calls[0][0]).toBe(second);
        await advanceTime(6_000);
        expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('announces another identical completion after the previous notice has been dismissed', async () => {
        const first: CallCompletion = {outcome: 'assistant', meeting: 'same-meeting'};
        const second: CallCompletion = {...first};
        const {rerender} = render(<CallEndNotice completion={first} onDismiss={onDismiss}/>);
        await advanceTime(6_000);
        expect(onDismiss).toHaveBeenCalledTimes(1);
        expect(onDismiss.mock.calls[0][0]).toBe(first);
        rerender(<CallEndNotice onDismiss={onDismiss}/>);

        rerender(<CallEndNotice completion={second} onDismiss={onDismiss}/>);

        expect(screen.getByRole('status')).toHaveTextContent('Du hast aufgelegt.');
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
        await advanceTime(5_999);
        expect(onDismiss).toHaveBeenCalledTimes(1);
        await advanceTime(1);
        expect(onDismiss).toHaveBeenCalledTimes(2);
        expect(onDismiss.mock.calls[1][0]).toBe(second);
    });

    it('does not replay audio or extend the deadline when completion and callback references stay stable', async () => {
        const completion: CallCompletion = {outcome: 'error', meeting: 'meeting-1'};
        const {container, rerender} = render(<CallEndNotice completion={completion} onDismiss={onDismiss}/>);
        const audio = container.querySelector('audio')!;
        await advanceTime(3_000);
        audio.currentTime = 2;

        rerender(<CallEndNotice completion={completion} onDismiss={onDismiss}/>);
        rerender(<CallEndNotice completion={completion} onDismiss={onDismiss}/>);

        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
        expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
        expect(audio.currentTime).toBe(2);
        await advanceTime(2_999);
        expect(onDismiss).not.toHaveBeenCalled();
        await advanceTime(1);
        expect(onDismiss).toHaveBeenCalledTimes(1);
        expect(onDismiss.mock.calls[0][0]).toBe(completion);
    });

    it.each(['clearing the completion', 'unmounting'])('pauses audio and cancels pending dismissal when %s', async action => {
        const completion: CallCompletion = {outcome: 'user'};
        const {container, rerender, unmount} = render(<CallEndNotice completion={completion} onDismiss={onDismiss}/>);
        await advanceTime(3_000);

        if (action === 'unmounting') {
            unmount();
        } else {
            rerender(<CallEndNotice onDismiss={onDismiss}/>);
            expect(container.querySelector('audio')).not.toHaveAttribute('src');
        }

        expect(screen.queryByRole('status')).not.toBeInTheDocument();
        expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
        expect(jest.getTimerCount()).toBe(0);
        await advanceTime(6_000);
        expect(onDismiss).not.toHaveBeenCalled();
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    });

    it('keeps focus on the existing control when announcing a completion', () => {
        const {rerender} = render(<>
            <button>Abrechnen</button>
            <CallEndNotice onDismiss={onDismiss}/>
        </>);
        const billingButton = screen.getByRole('button', {name: 'Abrechnen'});
        billingButton.focus();

        rerender(<>
            <button>Abrechnen</button>
            <CallEndNotice completion={{outcome: 'user'}} onDismiss={onDismiss}/>
        </>);

        expect(screen.getByRole('status')).toBeVisible();
        expect(billingButton).toHaveFocus();
    });

    it('keeps the visual notice and dismissal deadline when playback rejects', async () => {
        const error = new Error('Autoplay blocked');
        const completion: CallCompletion = {outcome: 'error'};
        jest.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValueOnce(error);
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

        await act(async () => {
            render(<CallEndNotice completion={completion} onDismiss={onDismiss}/>);
        });

        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith('Could not play the call-end tone.', error);
        expect(screen.getByRole('status')).toHaveTextContent('Die Verbindung wurde unerwartet beendet.');
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
        await advanceTime(5_999);
        expect(screen.getByRole('status')).toBeVisible();
        expect(onDismiss).not.toHaveBeenCalled();
        await advanceTime(1);
        expect(onDismiss).toHaveBeenCalledTimes(1);
        expect(onDismiss.mock.calls[0][0]).toBe(completion);
    });
});
