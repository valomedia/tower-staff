/*
 * Copyright (c) 2023-2026 valo.media GmbH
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

//
//  LaunchScreen.tsx
//  tower-staff
//
//
//

import { MutableRefObject, useContext, useEffect, useRef, useState } from 'react';
import logoAnimated from '../Assets/logo-animated.svg';
import videoChatCalling from '../Assets/video-chat-calling.m4a';
import './LaunchScreen.scss';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBell, faGear, faPhone } from '@fortawesome/free-solid-svg-icons';
import * as TowerApi from '../Api/TowerApi';
import { AppContext } from '../Routes/App';

const ASSISTANCE_SESSION_MAXIMUM_DURATION_MS = 7_200_000;

/*
 * The screen presented to the user upon opening the app.
 */
export default function LaunchScreen() {

    /**
     * State shared throughout the app.
     */
    const {
        isOnCall,
        setIsOnCall,
        isBillingPending,
        isPresentingCallOptionsDialog,
        setIsPresentingCallOptionsDialog,
        isCallingStackReady,
        userToken,
        setUserToken
    } = useContext(AppContext);

    const isBusy = isOnCall || isBillingPending;
    const headingRef = useRef<HTMLHeadingElement>(null);
    const wasBillingPendingRef = useRef(isBillingPending);

    useEffect(() => {
        if (wasBillingPendingRef.current && !isBillingPending) { headingRef.current?.focus(); }
        wasBillingPendingRef.current = isBillingPending;
    }, [isBillingPending]);

    /*
     * Whether a connection with the backend has been established.
     */
    const [hasBackend, setHasBackend] = useState(false);

    /*
     * Whether there is a user waiting for an assistant to pick up.
     *
     * This will become true when the app is connected, and there is a user waiting for assistance or currently
     * receiving assistance.
     */
    const [isRinging,setIsRinging] = useState(false);

    /*
     * Whether the ringtone is enabled.
     */
    const [isRingtoneEnabled, setIsRingtoneEnabled] = useState(true);

    /*
     * The audio element for the ringtone.
     */
    const audioRef = useRef() as MutableRefObject<HTMLAudioElement>;

    /*
     * Join call.
     */
    const handleAccept = () => {
        if (!isBusy && isCallingStackReady) { setIsOnCall(true); }
    };

    /*
     * Toggle ringtone.
     */
    const handleRingtoneToggle = () => {
        setIsRingtoneEnabled(!isRingtoneEnabled);
    };

    // Fetch the ACS token during bootstrap and retry on failure.
    useEffect(() => {
        let cancelled = false;
        let retryTimeoutId: number | undefined;

        const fetchAssistanceToken = async () => {
            try {
                const response = await TowerApi.assistanceToken();

                if (cancelled) { return; }

                setUserToken(response.userToken);
                setHasBackend(true);
            } catch {
                if (cancelled) { return; }

                setHasBackend(false);
                retryTimeoutId = window.setTimeout(() => {
                    void fetchAssistanceToken();
                }, 2000);
            }
        };

        void fetchAssistanceToken();

        return () => {
            cancelled = true;
            if (retryTimeoutId) {
                window.clearTimeout(retryTimeoutId);
            }
        };
    }, [setUserToken]);

    // Poll for pending assistance requests once backend setup is complete.
    useEffect(() => {
        if (isBusy) {
            setIsRinging(false);
            return;
        }

        if (!hasBackend) { return; }

        let cancelled = false;
        const intervalId = window.setInterval(() => {
            TowerApi
                .offerAssistance()
                .then(offerAssistanceResponse => {
                    if (!cancelled) { setIsRinging(!!offerAssistanceResponse.assistanceRequest); }
                })
                .catch(() => {
                    if (!cancelled) { setIsRinging(false); }
                });
        }, 2000);

        return () => {
            cancelled = true;
            window.clearInterval(intervalId);
        };
    }, [hasBackend, isBusy]);

    // Trigger ringtone.
    useEffect(
        () => {
            if (isRinging && isRingtoneEnabled && !isBusy) {
                if (audioRef.current.paused) {
                    audioRef.current.currentTime = 0;
                    audioRef.current.play().catch(() => {
                        // Can't play sound, presumably because the user hasn't interacted with the page yet.
                        setIsRingtoneEnabled(false)
                    });
                }
            } else {
                if (!audioRef.current.paused) {
                    audioRef.current.pause();
                }
            }
        },
        [isRinging, isBusy, isRingtoneEnabled]);

    // Refresh if a call comes in and the token is about to expire.
    useEffect(
        () => {
            // Refresh if our session is about to expire.
            if (isRinging && !isBusy
                && (userToken?.expiresOn.getTime() || 0) < Date.now() + ASSISTANCE_SESSION_MAXIMUM_DURATION_MS
            ) {window.location.reload();}
        },
        [isRinging, isBusy, userToken?.expiresOn]
    );

    return (
        <div id='launch-screen' className='screen' hidden={isBusy} inert={isBusy ? '' : undefined}>
            <main>
                <img src={logoAnimated} className='launch-screen-logo' alt='logo'/>
                <h1 ref={headingRef} tabIndex={-1}>Tower</h1>
                <p>
                    {
                        isOnCall ? 'Verbindung hergestellt'
                            : isRinging ? 'Eine Nutzer:in benötigt Unterstützung!'
                                : hasBackend ? 'Warten auf Anfragen…'
                                    : 'Verbindung wird hergestellt…'
                    }
                </p>
                <button
                    id='accept-button'
                    className='primary'
                    disabled={isBusy || !isRinging || !isCallingStackReady}
                    onClick={handleAccept}
                >
                    <FontAwesomeIcon icon={faPhone}/>
                    &nbsp;
                    Anfrage annehmen
                </button>
                <audio src={videoChatCalling} ref={audioRef} muted={isBusy} loop></audio>
                <nav>
                    <ul>
                        <li>
                            <a href={process.env.REACT_APP_SOURCE_URL} target='_blank' rel="noreferrer">
                                Quellcode
                            </a>
                        </li>
                    </ul>
                </nav>
            </main>
            <footer>
                <button
                    id='call-options-button'
                    disabled={!hasBackend}
                    className={isPresentingCallOptionsDialog ? 'active' : 'inactive'}
                    onClick={() => setIsPresentingCallOptionsDialog(!isPresentingCallOptionsDialog)}
                >
                    <FontAwesomeIcon icon={faGear} />
                </button>
                <button
                    id='ringtone-toggle-button'
                    className={isRingtoneEnabled ? 'active' : 'inactive'}
                    onClick={handleRingtoneToggle}
                >
                    <FontAwesomeIcon icon={faBell}/>
                    &nbsp;
                    Klingelton ist <strong>{isRingtoneEnabled ? 'an' : 'aus'}</strong>
                </button>
            </footer>
        </div>
    );

}
