//
//  AdminScreen.tsx
//  tower-staff
//
//  Created by Arne Engelland on 2026-04-01.
//

import { useContext, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faPhone } from '@fortawesome/free-solid-svg-icons';
import './AdminScreen.scss';
import { AppContext } from './App';
import VoucherCreation from '../Components/VoucherCreation';

/**
 * Admin panel route for assistant-only controls and operational information.
 *
 * The route is rendered inside the app shell so call state remains mounted while the
 * assistant views admin content.
 */
export default function AdminScreen() {
    /**
     * Shared ringing state used to surface an incoming-call shortcut while the admin panel is open.
     */
    const { isRinging } = useContext(AppContext);
    const headingRef = useRef<HTMLHeadingElement>(null);

    useEffect(() => headingRef.current?.focus(), []);

    return (
        <div id='admin-screen' className='screen'>
            <div className='admin-screen'>
                <div className='admin-screen-header'>
                    <div>
                        <p className='eyebrow'>Admin</p>
                        <h1 ref={headingRef} tabIndex={-1}>Admin</h1>
                    </div>
                    <Link to='/' className='back-link'>
                        <FontAwesomeIcon icon={faArrowLeft}/>
                        &nbsp;
                        Zurück
                    </Link>
                </div>
                {isRinging && (
                    <div className='incoming-call-notice' role='status' aria-label='Eingehender Anruf' aria-live='polite'>
                        <FontAwesomeIcon icon={faPhone} />
                        <span>Eingehender Anruf</span>
                        <Link to='/' className='back-link'>
                            Zum Anruf
                        </Link>
                    </div>
                )}
                <VoucherCreation/>
            </div>
        </div>
    );
}
