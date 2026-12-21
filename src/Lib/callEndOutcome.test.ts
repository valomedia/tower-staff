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

import { getCallEndOutcome } from './callEndOutcome';

type OutcomeInput = Parameters<typeof getCallEndOutcome>[0];

const cleanReasons = [
    {label: 'omitted subcode', reason: {code: 0}},
    {label: 'subcode 0', reason: {code: 0, subCode: 0}},
    {label: 'subcode 4097', reason: {code: 0, subCode: 4097}},
    {label: 'subcode 5003', reason: {code: 0, subCode: 5003}},
    {label: 'subcode 5300', reason: {code: 0, subCode: 5300}}
];

const failureReasons = [
    {label: 'abrupt app closure', reason: {code: 0, subCode: 4521}},
    {label: 'network timeout', reason: {code: 408, subCode: 10244}},
    {label: 'service unavailable', reason: {code: 503}},
    {label: 'unknown code with a clean-looking subcode', reason: {code: 99999, subCode: 0}},
    {label: 'unknown subcode with code 0', reason: {code: 0, subCode: 99999}}
];

describe('getCallEndOutcome', () => {
    describe.each(['callEndReason', 'remoteEndReason'] as const)('%s diagnostics', source => {
        it.each(cleanReasons)('identifies a connected user hangup for code 0 and $label', ({reason}) => {
            expect(getCallEndOutcome({remoteConnected: true, [source]: reason})).toBe('user');
        });

        it.each(cleanReasons)('does not infer a user hangup before connection for code 0 and $label', ({reason}) => {
            expect(getCallEndOutcome({[source]: reason})).toBe('error');
            expect(getCallEndOutcome({remoteConnected: false, [source]: reason})).toBe('error');
        });

        it.each(cleanReasons)('honors assistant intent with code 0 and $label', ({reason}) => {
            expect(getCallEndOutcome({assistantHungUp: true, [source]: reason})).toBe('assistant');
            expect(getCallEndOutcome({
                assistantHungUp: true,
                remoteConnected: true,
                [source]: reason
            })).toBe('assistant');
        });

        it.each(failureReasons)('reports $label as an error', ({reason}) => {
            expect(getCallEndOutcome({remoteConnected: true, [source]: reason})).toBe('error');
        });

        it.each(failureReasons)('does not let assistant intent or clean cleanup override $label', ({reason}) => {
            expect(getCallEndOutcome({
                assistantHungUp: true,
                remoteConnected: true,
                callEndReason: {code: 0},
                remoteEndReason: {code: 0},
                [source]: reason
            })).toBe('error');
        });
    });

    it.each([false, true])('reports missing termination metadata as an error with remoteConnected=%s', remoteConnected => {
        expect(getCallEndOutcome({remoteConnected})).toBe('error');
    });

    it('defaults to an error without intent, connection or diagnostics', () => {
        expect(getCallEndOutcome({})).toBe('error');
    });

    it.each([false, true])('honors explicit assistant intent without diagnostics with remoteConnected=%s', remoteConnected => {
        expect(getCallEndOutcome({assistantHungUp: true, remoteConnected})).toBe('assistant');
    });

    it.each([
        {code: 0, subCode: 4501},
        {code: 487, subCode: 4501},
        {code: 487, subCode: 0},
        {code: 487, subCode: 540487}
    ])('recognizes cancellation %j only with explicit local intent and no failure', reason => {
        expect(getCallEndOutcome({assistantHungUp: true, callEndReason: reason})).toBe('assistant');
        expect(getCallEndOutcome({callEndReason: reason})).toBe('error');
        expect(getCallEndOutcome({remoteConnected: true, remoteEndReason: reason})).toBe('error');
        expect(getCallEndOutcome({assistantHungUp: true, callEndReason: reason, failed: true})).toBe('error');
        expect(getCallEndOutcome({
            assistantHungUp: true, callEndReason: reason, remoteEndReason: {code: 410, subCode: 3101}
        })).toBe('error');
    });

    it('identifies a user hangup when both diagnostic sources are clean', () => {
        expect(getCallEndOutcome({
            remoteConnected: true,
            callEndReason: {code: 0, subCode: 5003},
            remoteEndReason: {code: 0, subCode: 5300}
        })).toBe('user');
    });

    it.each<{label: string, input: OutcomeInput}>([
        {label: 'missing diagnostics', input: {}},
        {label: 'assistant intent', input: {assistantHungUp: true}},
        {
            label: 'clean user termination',
            input: {remoteConnected: true, callEndReason: {code: 0}, remoteEndReason: {code: 0}}
        },
        {
            label: 'assistant intent and clean cleanup',
            input: {
                assistantHungUp: true,
                remoteConnected: true,
                callEndReason: {code: 0, subCode: 4097},
                remoteEndReason: {code: 0, subCode: 5003}
            }
        }
    ])('preserves the sticky failure flag despite $label', ({input}) => {
        expect(getCallEndOutcome({...input, failed: true})).toBe('error');
    });
});
