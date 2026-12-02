import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useCustomerAuth } from '../auth/AuthProvider';
import { customerApi } from '../../src/api/client';

interface TitaniumBalanceValue {
  balance: number | null;
  refreshBalance: () => Promise<number>;
}

const TitaniumBalanceContext = createContext<TitaniumBalanceValue | null>(null);

export function TitaniumBalanceProvider({ children }: { children: ReactNode }) {
  const { status, customer } = useCustomerAuth();
  const [balance, setBalance] = useState<number | null>(null);
  const [balanceCustomerId, setBalanceCustomerId] = useState<string | null>(null);

  const refreshBalance = useCallback(async () => {
    if (status !== 'authenticated' || !customer) {
      throw new Error('Sign in to load Titanium Points.');
    }
    const currentBalance = await customerApi.getTitaniumBalance();
    setBalance(currentBalance);
    setBalanceCustomerId(customer.id);
    return currentBalance;
  }, [customer, status]);

  useEffect(() => {
    if (status !== 'authenticated' || !customer) return;
    void Promise.resolve()
      .then(refreshBalance)
      .catch((error: unknown) => {
        console.error('Could not load Titanium Points balance.', error);
      });
  }, [customer, refreshBalance, status]);

  const value = useMemo(
    () => ({
      balance:
        status === 'authenticated' && customer && balanceCustomerId === customer.id
          ? balance
          : null,
      refreshBalance,
    }),
    [balance, balanceCustomerId, customer, refreshBalance, status],
  );

  return (
    <TitaniumBalanceContext.Provider value={value}>
      {children}
    </TitaniumBalanceContext.Provider>
  );
}

export function useTitaniumBalance(): TitaniumBalanceValue {
  const context = useContext(TitaniumBalanceContext);
  if (!context) {
    throw new Error('useTitaniumBalance must be used within TitaniumBalanceProvider.');
  }
  return context;
}
