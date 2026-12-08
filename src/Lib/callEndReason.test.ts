// Copyright © 2026 valo.media GmbH. All rights reserved.

import { getCallEndReason } from './callEndReason';

it.each([
    {code: 0},
    {code: 0, subCode: 0},
    {code: 0, subCode: 4097},
    {code: 0, subCode: 5000},
    {code: 0, subCode: 5003},
    {code: 0, subCode: 5300},
    {code: 487, subCode: 0},
    {code: 487, subCode: 10024},
    {code: 487, subCode: 540487},
    {code: 603, subCode: 0}
])('recognizes a clean remote end: %j', diagnostics => {
    expect(getCallEndReason(diagnostics, undefined, true)).toBe('user');
    expect(getCallEndReason(diagnostics, 'assistant', true)).toBe('assistant');
    expect(getCallEndReason(diagnostics, 'error', true)).toBe('error');
});

it.each([
    {code: 0, subCode: 4521},
    {code: 410, subCode: 3100},
    {code: 410, subCode: 3101},
    {code: 410, subCode: 301005},
    {code: 496, subCode: 7},
    {code: 487, subCode: 10004},
    {code: 0, subCode: 999999},
    {code: 500}
])('does not mistake an error for a hangup: %j', diagnostics => {
    expect(getCallEndReason(diagnostics, undefined, true)).toBe('error');
    expect(getCallEndReason(diagnostics, 'assistant', true)).toBe('error');
    expect(getCallEndReason(diagnostics, 'user')).toBe('error');
});

it.each([0, 487])('recognizes setup cancellation only with local intent (code %s)', code => {
    const diagnostics = {code, subCode: 4501};
    expect(getCallEndReason(diagnostics, 'assistant')).toBe('assistant');
    expect(getCallEndReason(diagnostics)).toBe('error');
    expect(getCallEndReason(diagnostics, 'error')).toBe('error');
});

it.each([
    {code: 0},
    {code: 0, subCode: 0},
    {code: 0, subCode: 5003},
    {code: 487, subCode: 0},
    {code: 487, subCode: 540487}
])('requires connection or explicit intent for ambiguous diagnostics: %j', diagnostics => {
    expect(getCallEndReason(diagnostics, undefined, false)).toBe('error');
    expect(getCallEndReason(diagnostics, 'assistant', false)).toBe('assistant');
    expect(getCallEndReason(diagnostics, 'user', false)).toBe('user');
    expect(getCallEndReason(diagnostics, 'error', false)).toBe('error');
});

it.each([
    {code: 603, subCode: 0},
    {code: 487, subCode: 10024},
    {code: 0, subCode: 4097},
    {code: 0, subCode: 5000},
    {code: 0, subCode: 5300}
])('recognizes definitive remote intent before connection: %j', diagnostics => {
    expect(getCallEndReason(diagnostics, undefined, false)).toBe('user');
    expect(getCallEndReason(diagnostics, 'error', false)).toBe('error');
});

it('does not attribute missing diagnostics to the user', () => {
    expect(getCallEndReason()).toBe('error');
    expect(getCallEndReason(undefined, 'assistant')).toBe('assistant');
    expect(getCallEndReason(undefined, 'user')).toBe('user');
});
