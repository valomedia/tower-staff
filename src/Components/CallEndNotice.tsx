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

import { useEffect, useRef } from 'react';
import { CallCompletion, CallEndOutcome } from '../Lib/callEndOutcome';
import callEndTone from '../Assets/call-end-tone.mp3';
import callErrorTone from '../Assets/call-error-tone.mp3';
import './CallEndNotice.scss';

const NOTICE_DURATION_MS = 6000;
const messages: Record<CallEndOutcome, string> = {
    assistant: 'Du hast aufgelegt.',
    user: 'Die Nutzer:in hat aufgelegt.',
    error: 'Die Verbindung wurde unerwartet beendet.'
};

/**
 * Briefly announce one completed call without taking focus from billing.
 * Keep this mounted outside the calling providers so a reset cannot replay the tone
 * or interrupt the notice.
 * Each completion must be a fresh object, even for consecutive identical outcomes.
 */
export default function CallEndNotice({completion, onDismiss}: {
    completion?: CallCompletion,
    onDismiss: (completion: CallCompletion) => void
}) {
    const audioRef = useRef<HTMLAudioElement>(null);

    useEffect(() => {
        if (!completion) { return; }
        const audio = audioRef.current;
        if (audio) {
            audio.currentTime = 0;
            void audio.play().catch(error => {
                // Autoplay restrictions or missing output must not hide the visual feedback.
                console.warn('Could not play the call-end tone.', error);
            });
        }
        const timeout = setTimeout(() => onDismiss(completion), NOTICE_DURATION_MS);
        return () => {
            clearTimeout(timeout);
            audio?.pause();
        };
    }, [completion, onDismiss]);

    return <>
        {completion && <div id='call-end-notice' className={completion.outcome} role='status' aria-atomic='true'>
            {messages[completion.outcome]}
        </div>}
        <audio
            ref={audioRef}
            src={completion ? (completion.outcome === 'error' ? callErrorTone : callEndTone) : undefined}
            preload='auto'
        />
    </>;
}
