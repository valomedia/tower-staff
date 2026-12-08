// Copyright © 2026 valo.media GmbH. All rights reserved.

import { useEffect, useRef } from 'react';
import { CallEndReason } from '../Models/CallEndReason';
import callEndTone from '../Assets/call-end-tone.mp3';
import callErrorTone from '../Assets/call-error-tone.mp3';

const messages: Record<CallEndReason, string> = {
    assistant: 'Sie haben den Anruf beendet.',
    user: 'Die Nutzer:in hat den Anruf beendet.',
    error: 'Der Anruf wurde unterbrochen oder die Verbindung konnte nicht hergestellt werden.'
};

/** Kept outside the ACS providers so a calling-stack reset cannot cut off the tone. */
export default function CallEndNotification({reason}: {reason?: CallEndReason}) {
    const endAudioRef = useRef<HTMLAudioElement>(null);
    const errorAudioRef = useRef<HTMLAudioElement>(null);

    useEffect(() => {
        if (!reason) { return; }

        const audio = reason === 'error' ? errorAudioRef.current : endAudioRef.current;
        if (!audio) { return; }

        audio.currentTime = 0;
        void audio.play().catch(error => {
            // Playback restrictions or unavailable output must not hide the visual result.
            console.warn('Could not play the call-end tone.', error);
        });

        return () => {
            audio.pause();
            audio.currentTime = 0;
        };
    }, [reason]);

    return (
        <>
            <p role='status' aria-atomic='true'>{reason && messages[reason]}</p>
            <audio src={callEndTone} ref={endAudioRef} preload='auto'/>
            <audio src={callErrorTone} ref={errorAudioRef} preload='auto'/>
        </>
    );
}
