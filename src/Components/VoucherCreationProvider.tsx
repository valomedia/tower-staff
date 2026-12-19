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

import { createContext, ReactNode, useCallback, useRef, useState } from 'react';
import { createVouchers } from '../Api/TowerApi';
import VoucherType from '../Models/VoucherType';

/**
 * Voucher issuance state shared within one app session.
 */
export const VoucherCreationContext = createContext<{
    codes: string[],
    isCreating: boolean,
    creationError?: string,
    create: (type: VoucherType, quantity: number) => Promise<void>
} | undefined>(undefined);

/**
 * Keep voucher issuance and the latest successful batch in app-session memory.
 *
 * Mount above the admin outlet and billing conditional
 * so navigation or billing cannot lose an in-flight result or reset its guard.
 * Failed requests are not retried and do not discard previously created codes.
 */
export default function VoucherCreationProvider({children}: {children: ReactNode}) {
    const [codes, setCodes] = useState<string[]>([]);
    const [isCreating, setIsCreating] = useState(false);
    const [creationError, setCreationError] = useState<string>();
    const inFlight = useRef(false);

    const create = useCallback(async (type: VoucherType, quantity: number) => {
        if (inFlight.current || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) { return; }
        // Guard synchronously: repeated submissions must not issue another batch.
        inFlight.current = true;
        setIsCreating(true);
        setCreationError(undefined);
        try {
            const result = await createVouchers(type, quantity);
            setCodes(result.codes);
        } catch {
            setCreationError('Die Erstellung konnte nicht bestätigt werden. '
                + 'Möglicherweise wurden bereits Gutscheine erstellt. '
                + 'Erneutes Erstellen kann zusätzliche Gutscheine erzeugen.');
        } finally {
            inFlight.current = false;
            setIsCreating(false);
        }
    }, []);

    return (
        <VoucherCreationContext.Provider value={{codes, isCreating, creationError, create}}>
            {children}
        </VoucherCreationContext.Provider>
    );
}
