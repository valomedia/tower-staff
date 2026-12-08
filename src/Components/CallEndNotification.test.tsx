// Copyright © 2026 valo.media GmbH. All rights reserved.

import { render, screen, waitFor } from '@testing-library/react';
import CallEndNotification from './CallEndNotification';
import { CallEndReason } from '../Models/CallEndReason';

beforeEach(() => {
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

it.each<[CallEndReason, string, string]>([
    ['assistant', 'Sie haben den Anruf beendet.', 'call-end-tone.mp3'],
    ['user', 'Die Nutzer:in hat den Anruf beendet.', 'call-end-tone.mp3'],
    ['error', 'Der Anruf wurde unterbrochen', 'call-error-tone.mp3']
])('announces %s with the matching tone once', (reason, message, tone) => {
    const {rerender} = render(<CallEndNotification reason={reason}/>);

    expect(screen.getByRole('status')).toHaveTextContent(message);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(jest.mocked(HTMLMediaElement.prototype.play).mock.instances[0]).toHaveAttribute('src', tone);

    rerender(<CallEndNotification reason={reason}/>);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
});

it('clears the notice and stops the sound for a new call, then plays the same outcome again', () => {
    const {rerender} = render(<CallEndNotification reason='user'/>);
    rerender(<CallEndNotification/>);

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);

    rerender(<CallEndNotification reason='user'/>);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
});

it('keeps the message if the browser rejects playback', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.mocked(HTMLMediaElement.prototype.play).mockRejectedValue(new Error('Autoplay blocked'));

    render(<CallEndNotification reason='error'/>);

    expect(screen.getByRole('status')).toHaveTextContent('Der Anruf wurde unterbrochen');
    await waitFor(() => expect(console.warn).toHaveBeenCalledTimes(1));
});

it('does not play a tone before any call has ended', () => {
    render(<CallEndNotification/>);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
});
