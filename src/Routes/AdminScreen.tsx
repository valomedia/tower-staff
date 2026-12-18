//
//  AdminScreen.tsx
//  tower-staff
//
//  Created by Arne Engelland on 2026-04-01.
//

import { FormEvent, useContext, useEffect, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faPhone } from '@fortawesome/free-solid-svg-icons';
import './AdminScreen.scss';
import { AppContext } from './App';
import { index } from '../Api/TowerApi';
import Dropdown from '../Components/Dropdown';
import useVoucherCreation from '../Hooks/useVoucherCreation';
import VoucherType from '../Models/VoucherType';

/**
 * Admin panel route for assistant-only controls and operational information.
 *
 * The route is rendered inside the app shell so call state remains mounted while the
 * assistant views admin content.
 */
export default function AdminScreen() {
    /**
     * Shared ringing state used to surface an incoming-call shortcut while the admin panel is open.
     */
    const { isRinging } = useContext(AppContext);
    const headingRef = useRef<HTMLHeadingElement>(null);
    const {codes, isCreating, creationError, create} = useOutletContext<ReturnType<typeof useVoucherCreation>>();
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

    useEffect(() => headingRef.current?.focus(), []);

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

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!type || !validQuantity) { return; }
        setCopyFeedback(undefined);
        void create(type, Number(quantity));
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
        <div id='admin-screen' className='screen'>
            <div className='admin-screen'>
                <div className='admin-screen-header'>
                    <div>
                        <p className='eyebrow'>Admin</p>
                        <h1 ref={headingRef} tabIndex={-1}>Admin</h1>
                    </div>
                    <Link to='/' className='back-link'>
                        <FontAwesomeIcon icon={faArrowLeft}/>
                        &nbsp;
                        Zurück
                    </Link>
                </div>
                {isRinging && (
                    <div className='incoming-call-notice' role='status' aria-label='Eingehender Anruf' aria-live='polite'>
                        <FontAwesomeIcon icon={faPhone} />
                        <span>Eingehender Anruf</span>
                        <Link to='/' className='back-link'>
                            Zum Anruf
                        </Link>
                    </div>
                )}
                <section className='admin-screen-content' aria-labelledby='voucher-heading'>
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
            </div>
        </div>
    );
}
