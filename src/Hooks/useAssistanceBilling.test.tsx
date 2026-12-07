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

import { StrictMode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { endAssistance } from '../Api/TowerApi';
import useAssistanceBilling from './useAssistanceBilling';

jest.mock('../Api/TowerApi');
const endAssistanceMock = endAssistance as jest.MockedFunction<typeof endAssistance>;

describe('useAssistanceBilling', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        endAssistanceMock.mockResolvedValue(undefined);
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('does not submit when the prompt opens and keeps a fixed deadline across rerenders', () => {
        const {result, rerender} = renderHook(useAssistanceBilling, {wrapper: StrictMode});
        act(() => result.current.requestBilling('meeting'));
        expect(result.current.isBillingPending).toBe(true);
        expect(endAssistanceMock).not.toHaveBeenCalled();

        act(() => jest.advanceTimersByTime(30_000));
        rerender();
        act(() => result.current.requestBilling('meeting'));
        act(() => jest.advanceTimersByTime(29_999));
        expect(endAssistanceMock).not.toHaveBeenCalled();
        act(() => jest.advanceTimersByTime(1));

        expect(result.current.isBillingPending).toBe(false);
        expect(endAssistanceMock).toHaveBeenCalledTimes(1);
        expect(endAssistanceMock).toHaveBeenCalledWith('meeting', true);
    });

    it.each([false, true])('consumes a nonBillable=%s choice once, even before React rerenders', nonBillable => {
        const {result} = renderHook(useAssistanceBilling);
        act(() => result.current.requestBilling('meeting'));
        const submit = result.current.submitBillingChoice;
        act(() => {
            submit(nonBillable);
            submit(!nonBillable);
            jest.advanceTimersByTime(60_000);
        });

        expect(result.current.isBillingPending).toBe(false);
        expect(endAssistanceMock).toHaveBeenCalledTimes(1);
        expect(endAssistanceMock).toHaveBeenCalledWith('meeting', nonBillable);
    });

    it('uses non-billable after the deadline even if the browser has delayed the timer', () => {
        const {result} = renderHook(useAssistanceBilling);
        act(() => result.current.requestBilling('meeting'));
        jest.setSystemTime(Date.now() + 60_000);
        act(() => result.current.submitBillingChoice(false));

        expect(endAssistanceMock).toHaveBeenCalledWith('meeting', true);
    });

    it('ignores a stale decision callback during the next meeting', () => {
        const {result} = renderHook(useAssistanceBilling);
        act(() => result.current.requestBilling('first'));
        const staleSubmit = result.current.submitBillingChoice;
        act(() => staleSubmit(false));
        act(() => result.current.requestBilling('second'));
        act(() => staleSubmit(true));

        expect(result.current.isBillingPending).toBe(true);
        expect(endAssistanceMock).toHaveBeenCalledTimes(1);
        act(() => jest.advanceTimersByTime(60_000));
        expect(endAssistanceMock).toHaveBeenNthCalledWith(2, 'second', true);
    });

    it('dismisses immediately without awaiting the request', () => {
        endAssistanceMock.mockReturnValue(new Promise(() => {}));
        const {result} = renderHook(useAssistanceBilling);
        act(() => result.current.requestBilling('meeting'));
        act(() => result.current.submitBillingChoice(false));

        expect(result.current.isBillingPending).toBe(false);
        act(() => jest.advanceTimersByTime(120_000));
        expect(endAssistanceMock).toHaveBeenCalledTimes(1);
    });

    it('handles a rejected request without retrying or reopening the prompt', async () => {
        const error = new Error('Network error');
        const log = jest.spyOn(console, 'error').mockImplementation(() => {});
        endAssistanceMock.mockRejectedValue(error);
        const {result} = renderHook(useAssistanceBilling);
        act(() => result.current.requestBilling('meeting'));
        await act(async () => result.current.submitBillingChoice(true));

        expect(log).toHaveBeenCalledWith('Failed to end assistance.', error);
        expect(result.current.isBillingPending).toBe(false);
        act(() => jest.advanceTimersByTime(120_000));
        expect(endAssistanceMock).toHaveBeenCalledTimes(1);
    });

    it('clears the timer on unmount', () => {
        const {result, unmount} = renderHook(useAssistanceBilling);
        act(() => result.current.requestBilling('meeting'));
        unmount();
        act(() => jest.advanceTimersByTime(60_000));

        expect(endAssistanceMock).not.toHaveBeenCalled();
    });
});
