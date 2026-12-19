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

import { act } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import * as TowerApi from '../Api/TowerApi';
import useVoucherCreation from '../Hooks/useVoucherCreation';
import AdminScreen from './AdminScreen';

jest.mock('./AdminScreen.scss', () => ({}));
jest.mock('../Components/Dropdown.scss', () => ({}));
jest.mock('../Components/VoucherCreation.scss', () => ({}));
jest.mock('./App', () => ({AppContext: jest.requireActual('react').createContext({isRinging: false})}));
jest.mock('../Api/TowerApi');

const index = jest.mocked(TowerApi.index);
const createVouchers = jest.mocked(TowerApi.createVouchers);
const voucherTypes = [
    {name: 'MINI', minutes: 20, validityDays: 30},
    {name: 'BASIC', minutes: 50, validityDays: 60}
];
const result = {codes: ['ABCD-2345', 'EFGH-6789'], expiresOn: new Date('2030-12-01T00:00:00Z')};
const codeText = result.codes.join('\n');
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

function VoucherOutlet() {
    const creation = useVoucherCreation();
    return <Outlet context={creation}/>;
}

function renderAdmin() {
    return render(
        <MemoryRouter initialEntries={['/admin']}>
            <Routes>
                <Route element={<VoucherOutlet/>}>
                    <Route path='/admin' element={<AdminScreen/>}/>
                </Route>
            </Routes>
        </MemoryRouter>
    );
}

function createButton() {
    return screen.getByRole('button', {name: 'Gutscheine erstellen'});
}

function copyButton() {
    return screen.getByRole('button', {name: 'Gutscheine kopieren'});
}

function codesField() {
    return screen.getByRole('textbox', {name: 'Zuletzt erstellte Gutscheine'});
}

async function createBatch() {
    await waitFor(() => expect(createButton()).toBeEnabled());
    fireEvent.click(createButton());
    await waitFor(() => expect(codesField()).toHaveValue(codeText));
}

beforeEach(() => {
    index.mockResolvedValue({voucherTypes});
    createVouchers.mockResolvedValue(result);
});

afterEach(() => {
    if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
    } else {
        Reflect.deleteProperty(navigator, 'clipboard');
    }
});

it('disables creation while loading and initializes the first backend type', async () => {
    let resolve!: (value: Awaited<ReturnType<typeof TowerApi.index>>) => void;
    index.mockReturnValue(new Promise(complete => { resolve = complete; }));
    renderAdmin();
    expect(createButton()).toBeDisabled();
    expect(copyButton()).toBeDisabled();
    expect(screen.getByRole('combobox', {name: 'Gutscheintyp'})).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Gutscheintypen werden geladen');

    await act(async () => { resolve({voucherTypes}); });
    expect(screen.getByRole('combobox', {name: 'Gutscheintyp'})).toHaveValue('0');
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual([
        'MINI – 20 Minuten, 30 Tage ab Einlösung',
        'BASIC – 50 Minuten, 60 Tage ab Einlösung'
    ]);
    fireEvent.click(createButton());
    await waitFor(() => expect(codesField()).toHaveValue(codeText));
    expect(createVouchers).toHaveBeenCalledWith(voucherTypes[0], 1);
});

it('submits selected terms and quantity, then copies the exact readonly codes', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText}});
    renderAdmin();
    await waitFor(() => expect(createButton()).toBeEnabled());
    fireEvent.change(screen.getByRole('combobox'), {target: {value: '1'}});
    fireEvent.change(screen.getByRole('spinbutton'), {target: {value: '2'}});
    await createBatch();

    expect(createVouchers).toHaveBeenCalledWith(voucherTypes[1], 2);
    expect(codesField()).toHaveAttribute('readonly');
    expect(codesField()).toBeEnabled();
    fireEvent.click(copyButton());
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Gutscheine kopiert.'));
    expect(writeText).toHaveBeenCalledWith(codeText);
    expect(createVouchers).toHaveBeenCalledTimes(1);
});

it('distinguishes presets even when their names are identical', async () => {
    const duplicateNames = voucherTypes.map(type => ({...type, name: 'SAME'}));
    index.mockResolvedValue({voucherTypes: duplicateNames});
    renderAdmin();
    await waitFor(() => expect(createButton()).toBeEnabled());
    fireEvent.change(screen.getByRole('combobox'), {target: {value: '1'}});
    await createBatch();
    expect(createVouchers).toHaveBeenCalledWith(duplicateNames[1], 1);
});

it('does not invent voucher types when none are configured', async () => {
    index.mockResolvedValue({voucherTypes: []});
    renderAdmin();
    expect(await screen.findByText('Keine Gutscheintypen verfügbar.')).toBeVisible();
    expect(createButton()).toBeDisabled();
    expect(copyButton()).toBeDisabled();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(createVouchers).not.toHaveBeenCalled();
});

it('shows catalogue failures and allows explicitly reloading them', async () => {
    index.mockRejectedValueOnce(new Error('Offline'));
    renderAdmin();
    expect(await screen.findByRole('alert')).toHaveTextContent('Gutscheintypen konnten nicht geladen werden.');
    expect(createButton()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', {name: 'Erneut laden'}));
    await waitFor(() => expect(createButton()).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(index).toHaveBeenCalledTimes(2);
    expect(createVouchers).not.toHaveBeenCalled();
});

it.each(['', '0', '101', '1.5'])('rejects invalid quantity "%s" without creating vouchers', async quantity => {
    renderAdmin();
    await waitFor(() => expect(createButton()).toBeEnabled());
    fireEvent.change(screen.getByRole('spinbutton'), {target: {value: quantity}});
    expect(createButton()).toBeDisabled();
    fireEvent.submit(createButton().closest('form')!);
    expect(createVouchers).not.toHaveBeenCalled();
});

it('allows the maximum batch size', async () => {
    renderAdmin();
    await waitFor(() => expect(createButton()).toBeEnabled());
    fireEvent.change(screen.getByRole('spinbutton'), {target: {value: '100'}});
    await createBatch();
    expect(createVouchers).toHaveBeenCalledWith(voucherTypes[0], 100);
});

it('prevents concurrent creation even when the form is submitted twice synchronously', async () => {
    let resolve!: (value: typeof result) => void;
    createVouchers.mockReturnValue(new Promise(complete => { resolve = complete; }));
    renderAdmin();
    await waitFor(() => expect(createButton()).toBeEnabled());
    const form = createButton().closest('form')!;
    act(() => {
        fireEvent.submit(form);
        fireEvent.submit(form);
    });
    expect(createVouchers).toHaveBeenCalledTimes(1);
    expect(createButton()).toBeDisabled();
    expect(screen.getByRole('combobox')).toBeDisabled();
    expect(screen.getByRole('spinbutton')).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Gutscheine werden erstellt');
    await act(async () => { resolve(result); });
    expect(codesField()).toHaveValue(codeText);
    expect(createButton()).toBeEnabled();
});

it('retains previous codes after a failed creation and never retries automatically', async () => {
    renderAdmin();
    await createBatch();
    createVouchers.mockRejectedValueOnce(new Error('Offline'));
    fireEvent.click(createButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Möglicherweise wurden bereits Gutscheine erstellt.');
    expect(codesField()).toHaveValue(codeText);
    expect(copyButton()).toBeEnabled();
    expect(createVouchers).toHaveBeenCalledTimes(2);
    expect(createButton()).toBeEnabled();
    fireEvent.click(createButton());
    await waitFor(() => expect(createButton()).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(createVouchers).toHaveBeenCalledTimes(3);
});

it.each(['missing', 'rejected'])('keeps codes selectable when clipboard access is %s', async mode => {
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: mode === 'missing' ? undefined : {writeText: jest.fn().mockRejectedValue(new Error('Denied'))}
    });
    renderAdmin();
    await createBatch();
    fireEvent.click(copyButton());
    expect(await screen.findByRole('status')).toHaveTextContent('Bitte die Codes im Textfeld markieren und manuell kopieren.');
    expect(codesField()).toHaveValue(codeText);
    expect(codesField()).toBeEnabled();
    expect(copyButton()).toBeEnabled();
});

it('does not report clipboard success until the write completes', async () => {
    let resolve!: () => void;
    const writeText = jest.fn().mockReturnValue(new Promise<void>(complete => { resolve = complete; }));
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText}});
    renderAdmin();
    await createBatch();
    fireEvent.click(copyButton());
    expect(copyButton()).toBeDisabled();
    expect(screen.queryByText('Gutscheine kopiert.')).not.toBeInTheDocument();
    await act(async () => { resolve(); });
    expect(screen.getByRole('status')).toHaveTextContent('Gutscheine kopiert.');
});
