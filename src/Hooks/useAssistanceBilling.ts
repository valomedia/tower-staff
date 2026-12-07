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

import { useCallback, useEffect, useRef, useState } from 'react';
import { endAssistance } from '../Api/TowerApi';

const BILLING_DECISION_TIMEOUT_MS = 60_000;

type BillingDecision = {
    meeting: string,
    deadline: number
};

/**
 * Keep billing independent of ACS provider teardown.
 * The backend includes time spent deciding in the call duration.
 */
export default function useAssistanceBilling(): {
    isBillingPending: boolean,
    requestBilling: (meeting: string) => void,
    submitBillingChoice: (nonBillable: boolean) => void
} {
    const [pendingDecision, setPendingDecision] = useState<BillingDecision>();
    const pendingDecisionRef = useRef<BillingDecision>();

    const requestBilling = useCallback((meeting: string) => {
        if (pendingDecisionRef.current) { return; }

        const decision = {meeting, deadline: Date.now() + BILLING_DECISION_TIMEOUT_MS};
        pendingDecisionRef.current = decision;
        setPendingDecision(decision);
    }, []);

    const submitBillingChoice = useCallback((nonBillable: boolean) => {
        if (!pendingDecision || pendingDecisionRef.current !== pendingDecision) { return; }

        // Consume synchronously so clicks and the timeout cannot submit twice.
        pendingDecisionRef.current = undefined;
        setPendingDecision(undefined);
        void endAssistance(
            pendingDecision.meeting,
            nonBillable || Date.now() >= pendingDecision.deadline
        ).catch(error => console.error('Failed to end assistance.', error));
    }, [pendingDecision]);

    useEffect(() => {
        if (!pendingDecision) { return; }

        const timeout = window.setTimeout(
            () => submitBillingChoice(true),
            Math.max(0, pendingDecision.deadline - Date.now())
        );
        return () => window.clearTimeout(timeout);
    }, [pendingDecision, submitBillingChoice]);

    return {isBillingPending: !!pendingDecision, requestBilling, submitBillingChoice};
}
