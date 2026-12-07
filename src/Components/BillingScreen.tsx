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
import './BillingScreen.scss';

type Props = {
    onSubmit: (nonBillable: boolean) => void
};

export default function BillingScreen({onSubmit}: Props): JSX.Element {
    const headingRef = useRef<HTMLHeadingElement>(null);

    useEffect(() => headingRef.current?.focus(), []);

    return (
        <div id='billing-screen' className='screen'>
            <main aria-labelledby='billing-heading'>
                <h1 id='billing-heading' ref={headingRef} tabIndex={-1}>Anruf beendet</h1>
                <p>Soll dieser Anruf der Nutzer:in in Rechnung gestellt werden?</p>
                <p>Ohne Auswahl wird der Anruf nach 60 Sekunden automatisch als nicht abrechenbar beendet.</p>
                <div className='billing-actions'>
                    <button className='primary' onClick={() => onSubmit(false)}>Anruf abrechnen</button>
                    <button onClick={() => onSubmit(true)}>Nicht abrechnen</button>
                </div>
            </main>
        </div>
    );
}
