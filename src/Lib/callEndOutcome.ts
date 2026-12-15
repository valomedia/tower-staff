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

import type { CallEndReason } from '@azure/communication-calling';

/** The cause presented to the assistant after a call ends. */
export type CallEndOutcome = 'assistant' | 'user' | 'error';

/** A single completion, also used as the identity of its notification. */
export type CallCompletion = {outcome: CallEndOutcome, meeting?: string};

function isNormalEnd(reason: CallEndReason, assistantHungUp: boolean): boolean {
    // ACS also uses code 0 for abrupt app closure (subCode 4521).
    // https://learn.microsoft.com/azure/communication-services/resources/troubleshooting/voice-video-calling/troubleshooting-codes
    const subCode = reason.subCode ?? 0;
    if (reason.code === 0 && [0, 4097, 5003, 5300].includes(subCode)) { return true; }
    // ACS cancellation while joining can return 0/4501 or 487/4501.
    // These diagnostics can also describe setup failures, so require explicit local intent.
    return assistantHungUp && (
        ((reason.code === 0 || reason.code === 487) && subCode === 4501)
            || (reason.code === 487 && [0, 540487].includes(subCode))
    );
}

/**
 * Infer the initiator from explicit local intent and ACS termination diagnostics.
 * Capture remote diagnostics before local cleanup can replace them with success.
 * Missing diagnostics and failed setup are reported as unexpected termination,
 * not as proof that the user deliberately hung up.
 */
export function getCallEndOutcome({
    assistantHungUp = false,
    remoteConnected = false,
    callEndReason,
    remoteEndReason,
    failed = false
}: {
    assistantHungUp?: boolean,
    remoteConnected?: boolean,
    callEndReason?: CallEndReason,
    remoteEndReason?: CallEndReason,
    failed?: boolean
}): CallEndOutcome {
    if (failed || (callEndReason && !isNormalEnd(callEndReason, assistantHungUp))
        || (remoteEndReason && !isNormalEnd(remoteEndReason, assistantHungUp))) {
        return 'error';
    }
    if (assistantHungUp) { return 'assistant'; }
    if (remoteConnected && (remoteEndReason || callEndReason)) { return 'user'; }
    return 'error';
}
