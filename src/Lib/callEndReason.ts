// Copyright © 2026 valo.media GmbH. All rights reserved.

import type { CallEndReason as AcsCallEndReason } from '@azure/communication-calling';
import { CallEndReason } from '../Models/CallEndReason';

/**
 * Recognize clean ACS hangups, including ending a group call for everyone.
 * Code 0 alone is insufficient: subcode 4521 means abrupt disconnection.
 * Unknown diagnostics must not be presented as an intentional hangup.
 * See https://learn.microsoft.com/azure/communication-services/resources/troubleshooting/voice-video-calling/troubleshooting-codes
 */
const isNormalCallEnd = ({code, subCode = 0}: AcsCallEndReason): boolean =>
    (code === 0 && [0, 4097, 5000, 5003, 5300].includes(subCode))
    || (code === 487 && [0, 10024, 540487].includes(subCode))
    || (code === 603 && subCode === 0);

// These diagnostics establish remote intent even if the invitation never connected.
const isExplicitRemoteEnd = ({code, subCode = 0}: AcsCallEndReason): boolean =>
    (code === 0 && [4097, 5000, 5300].includes(subCode))
    || (code === 487 && subCode === 10024)
    || (code === 603 && subCode === 0);

export const getCallEndReason = (
    diagnostics?: AcsCallEndReason,
    pendingReason?: CallEndReason,
    hasUserConnected = false
): CallEndReason => {
    // ACS can report 4501 when cancelling an outgoing call before it finishes connecting.
    // Only explicit local intent makes this a normal cancellation.
    if (pendingReason === 'assistant' && diagnostics?.subCode === 4501
        && (diagnostics.code === 0 || diagnostics.code === 487)) {
        return 'assistant';
    }

    // A successful cleanup hangup must not erase an earlier connection failure.
    if (pendingReason === 'error' || (diagnostics && !isNormalCallEnd(diagnostics))) {
        return 'error';
    }

    // Failed invitations can carry fallback 0/0 diagnostics.
    // A nominally clean end alone does not prove that the user ever joined or hung up.
    return pendingReason ?? (diagnostics && (hasUserConnected || isExplicitRemoteEnd(diagnostics)) ? 'user' : 'error');
};
