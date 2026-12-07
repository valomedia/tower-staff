/*
 * Copyright (c) 2023-2026 valo.media GmbH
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

//
//  App.tsx
//  tower-staff
//
//

import { createContext, Dispatch, SetStateAction, useCallback, useState } from 'react';
import { Outlet } from 'react-router-dom';
import './App.scss';
import LaunchScreen from '../Components/LaunchScreen';
import CallScreen from '../Components/CallScreen';
import banner from '../Assets/banner.svg';
import { CallAgentProvider, CallClientProvider } from '@azure/communication-react';
import UserToken from '../Models/UserToken';
import CallOptionsDialog from '../Components/CallOptionsDialog';
import useCallingStack from '../Hooks/useCallingStack';
import useAssistanceBilling from '../Hooks/useAssistanceBilling';
import BillingScreen from '../Components/BillingScreen';

const App = () => {

    /**
     * Whether a call is ongoing.
     */
    const [isOnCall, setIsOnCall] = useState(false);

    /**
     * Whether an incoming call is ringing.
     */
    const [isRinging, setIsRinging] = useState(false);

    const [isPresentingCallOptionsDialog, setIsPresentingCallOptionsDialog] = useState(true);

    const [userToken, setUserToken] = useState<UserToken|undefined>();

    const {callClient, callAgent, isCallingStackReady, resetCallingStack} = useCallingStack(userToken);
    const {isBillingPending, requestBilling, submitBillingChoice} = useAssistanceBilling();

    const onCallEnded = useCallback((meeting?: string) => {
        if (meeting) { requestBilling(meeting); }
        setIsOnCall(false);
    }, [requestBilling]);

    return (
        <div id='app'>
            <AppContext.Provider value={{
                isOnCall,
                setIsOnCall,
                isRinging,
                setIsRinging,
                isBillingPending,
                onCallEnded,
                isPresentingCallOptionsDialog,
                setIsPresentingCallOptionsDialog,
                isCallingStackReady,
                userToken,
                setUserToken,
                resetCallingStack
            }}>
                <header>
                    <img src={banner} alt='tower'/>
                </header>
                <div>
                    <LaunchScreen></LaunchScreen>
                    {isBillingPending && <BillingScreen onSubmit={submitBillingChoice}/>}
                    {callClient && callAgent &&
                        <CallClientProvider callClient={callClient}>
                            <CallAgentProvider callAgent={callAgent}>
                                {isPresentingCallOptionsDialog && !isBillingPending &&
                                    <CallOptionsDialog onClose={() => setIsPresentingCallOptionsDialog(false)}/>
                                }
                                <CallScreen/>
                            </CallAgentProvider>
                        </CallClientProvider>
                    }
                    {/* Billing takes priority even when the call ends on the admin route. */}
                    {!isBillingPending && <Outlet/>}
                </div>
            </AppContext.Provider>
        </div>
    );
};

/**
 * Context with app-wide state.
 */
export const AppContext = createContext<{
    isOnCall: boolean,
    setIsOnCall: Dispatch<SetStateAction<boolean>>,
    isRinging: boolean,
    setIsRinging: Dispatch<SetStateAction<boolean>>,
    isBillingPending: boolean,
    onCallEnded: (meeting?: string) => void,
    isPresentingCallOptionsDialog: boolean,
    setIsPresentingCallOptionsDialog: Dispatch<SetStateAction<boolean>>,
    isCallingStackReady: boolean,
    userToken?: UserToken,
    setUserToken: Dispatch<SetStateAction<UserToken|undefined>>,
    resetCallingStack: () => Promise<void>
}>({
    isOnCall: false,
    setIsOnCall: _ => {},
    isRinging: false,
    setIsRinging: _ => {},
    isBillingPending: false,
    onCallEnded: _ => {},
    isPresentingCallOptionsDialog: false,
    setIsPresentingCallOptionsDialog: _ => {},
    isCallingStackReady: false,
    userToken: undefined,
    setUserToken: _ => {},
    resetCallingStack: async () => {}
});

export default App;
