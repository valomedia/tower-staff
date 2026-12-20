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

import { FormEvent, useEffect, useState } from 'react';
import { createVouchers, index } from '../Api/TowerApi';
import VoucherType from '../Models/VoucherType';
import Dropdown from './Dropdown';
import './VoucherCreation.scss';

/**
 * Create batches from backend voucher types and copy the latest successful codes.
 */
export default function VoucherCreation() {
    const [codes, setCodes] = useState<string[]>([]);
    const [isCreating, setIsCreating] = useState(false);
    const [creationError, setCreationError] = useState<string>();
    const [voucherTypes, setVoucherTypes] = useState<VoucherType[]>();
    const [loadError, setLoadError] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [selectedType, setSelectedType] = useState<string | undefined>('0');
    const [quantity, setQuantity] = useState('1');
    const [isCopying, setIsCopying] = useState(false);
    const [copyFeedback, setCopyFeedback] = useState<{text: string, message: string}>();
    const codeText = codes.join('\n');
    const type = voucherTypes?.find((_, index) => String(index) === selectedType);
    const validQuantity = Number.isInteger(Number(quantity)) && Number(quantity) >= 1 && Number(quantity) <= 100;

    useEffect(() => {
        let cancelled = false;
        setVoucherTypes(undefined);
        setLoadError(false);
        void index().then(result => {
            if (cancelled) { return; }
            setVoucherTypes(result.voucherTypes ?? []);
            setSelectedType('0');
        }).catch(() => {
            if (!cancelled) { setLoadError(true); }
        });
        return () => { cancelled = true; };
    }, [loadAttempt]);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!type || !validQuantity) { return; }
        setCopyFeedback(undefined);
        setIsCreating(true);
        setCreationError(undefined);
        try {
            const result = await createVouchers(type, Number(quantity));
            setCodes(result.codes);
        } catch {
            setCreationError('Die Erstellung konnte nicht bestätigt werden. '
                + 'Möglicherweise wurden bereits Gutscheine erstellt. '
                + 'Erneutes Erstellen kann zusätzliche Gutscheine erzeugen.');
        } finally {
            setIsCreating(false);
        }
    }

    async function copyCodes() {
        setIsCopying(true);
        setCopyFeedback(undefined);
        try {
            await navigator.clipboard.writeText(codeText);
            setCopyFeedback({text: codeText, message: 'Gutscheine kopiert.'});
        } catch {
            setCopyFeedback({text: codeText, message: 'Kopieren nicht möglich. Bitte die Codes im Textfeld markieren und manuell kopieren.'});
        } finally {
            setIsCopying(false);
        }
    }

    return (
        <section className='voucher-creation' aria-labelledby='voucher-heading'>
            <h2 id='voucher-heading'>Gutscheine erstellen</h2>
            {loadError ? (
                <div>
                    <p role='alert'>Gutscheintypen konnten nicht geladen werden.</p>
                    <button type='button' onClick={() => setLoadAttempt(attempt => attempt + 1)}>
                        Erneut laden
                    </button>
                </div>
            ) : !voucherTypes ? (
                <p role='status' aria-label='Gutscheine'>Gutscheintypen werden geladen …</p>
            ) : voucherTypes.length === 0 && (
                <p role='status' aria-label='Gutscheine'>Keine Gutscheintypen verfügbar.</p>
            )}
            <form onSubmit={submit}>
                <fieldset disabled={!voucherTypes?.length || isCreating}>
                    <Dropdown
                        label='Gutscheintyp'
                        options={(voucherTypes ?? []).map((type, index) => ({
                            id: String(index),
                            name: `${type.name} – ${type.minutes} Minuten, ${type.validityDays} Tage ab Einlösung`
                        }))}
                        selectedOption={selectedType}
                        onChange={setSelectedType}
                    />
                    <label htmlFor='voucher-quantity'>Anzahl (1–100)</label>
                    <input
                        id='voucher-quantity'
                        type='number'
                        min={1}
                        max={100}
                        step={1}
                        required
                        value={quantity}
                        onChange={event => setQuantity(event.target.value)}
                    />
                    <button type='submit' className='primary' disabled={!type || !validQuantity || isCreating}>
                        Gutscheine erstellen
                    </button>
                </fieldset>
            </form>
            {isCreating && <p role='status' aria-label='Gutscheine'>Gutscheine werden erstellt …</p>}
            {creationError && <p role='alert'>{creationError}</p>}
            <div className='voucher-result'>
                <label htmlFor='voucher-codes'>Zuletzt erstellte Gutscheine</label>
                <textarea id='voucher-codes' readOnly rows={6} value={codeText} spellCheck={false}/>
                <button type='button' className='primary' disabled={!codeText || isCopying} onClick={copyCodes}>
                    Gutscheine kopieren
                </button>
                {copyFeedback?.text === codeText && (
                    <p role='status' aria-label='Gutscheine'>{copyFeedback.message}</p>
                )}
            </div>
        </section>
    );
}
