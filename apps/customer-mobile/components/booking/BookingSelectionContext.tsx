import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { RideServiceTypeCode, RideCategory } from '../../src/booking/rideSelection';
import {
  defaultServiceTypeByCategory,
  getRideCategoryForServiceType,
} from '../../src/booking/rideSelection';

export type PaymentMethod = 'CASH' | 'QR_CODE';

interface BookingSelectionValue {
  selectedCategory: RideCategory;
  selectedServiceTypeCode: RideServiceTypeCode;
  paymentMethod: PaymentMethod;
  scheduledAt: string | null;
  selectCategory: (category: RideCategory) => void;
  selectServiceType: (code: RideServiceTypeCode) => void;
  setPaymentMethod: (method: PaymentMethod) => void;
  setScheduledAt: (date: string | null) => void;
}

const BookingSelectionContext = createContext<BookingSelectionValue | null>(null);

export function BookingSelectionProvider({ children }: { children: ReactNode }) {
  const [selectedServiceTypeCode, setSelectedServiceTypeCode] =
    useState<RideServiceTypeCode>('AUTO');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);
  const selectedCategory = getRideCategoryForServiceType(selectedServiceTypeCode);

  const selectCategory = useCallback((category: RideCategory) => {
    setSelectedServiceTypeCode(defaultServiceTypeByCategory[category]);
  }, []);

  const selectServiceType = useCallback((code: RideServiceTypeCode) => {
    setSelectedServiceTypeCode(code);
  }, []);

  const value = useMemo<BookingSelectionValue>(
    () => ({
      selectedCategory,
      selectedServiceTypeCode,
      paymentMethod,
      scheduledAt,
      selectCategory,
      selectServiceType,
      setPaymentMethod,
      setScheduledAt,
    }),
    [
      paymentMethod,
      scheduledAt,
      selectCategory,
      selectServiceType,
      selectedCategory,
      selectedServiceTypeCode,
    ],
  );

  return (
    <BookingSelectionContext.Provider value={value}>
      {children}
    </BookingSelectionContext.Provider>
  );
}

export function useBookingSelection(): BookingSelectionValue {
  const context = useContext(BookingSelectionContext);
  if (!context) {
    throw new Error('useBookingSelection must be used within BookingSelectionProvider.');
  }
  return context;
}
