import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { RideServiceTypeCode, RideCategory } from '../../src/booking/rideSelection';
import {
  defaultServiceTypeByCategory,
  getRideCategoryForServiceType,
} from '../../src/booking/rideSelection';

export type PaymentMethod = 'CASH' | 'QR_CODE';
export type RentalTripType = 'ONE_WAY' | 'ROUND_TRIP';

export interface FareRouteQuote {
  token: string;
  expiresAt: string;
  customerId: string | null;
  pickup: { latitude: number; longitude: number };
  dropoff: { latitude: number; longitude: number };
}

interface BookingSelectionValue {
  rentalMode: boolean;
  rentalTripType: RentalTripType;
  selectedCategory: RideCategory;
  selectedServiceTypeCode: RideServiceTypeCode;
  titaniumPointsByServiceType: Partial<Record<RideServiceTypeCode, number>>;
  paymentMethod: PaymentMethod;
  scheduledAt: string | null;
  fareRouteQuote: FareRouteQuote | null;
  selectCategory: (category: RideCategory) => void;
  setRentalTripType: (tripType: RentalTripType) => void;
  selectServiceType: (code: RideServiceTypeCode) => void;
  selectRentalServiceType: (code: RideServiceTypeCode) => void;
  exitRentalMode: () => void;
  setTitaniumPointsForServiceType: (code: RideServiceTypeCode, points: number) => void;
  setPaymentMethod: (method: PaymentMethod) => void;
  setScheduledAt: (date: string | null) => void;
  setFareRouteQuote: (quote: FareRouteQuote | null) => void;
}

const BookingSelectionContext = createContext<BookingSelectionValue | null>(null);

export function BookingSelectionProvider({ children }: { children: ReactNode }) {
  const [selectedServiceTypeCode, setSelectedServiceTypeCode] =
    useState<RideServiceTypeCode>('AUTO');
  const [selectedCategory, setSelectedCategory] = useState<RideCategory>('Auto');
  const [rentalMode, setRentalMode] = useState(false);
  const [rentalTripType, setRentalTripType] = useState<RentalTripType>('ONE_WAY');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);
  const [fareRouteQuote, setFareRouteQuote] = useState<FareRouteQuote | null>(null);
  const [titaniumPointsByServiceType, setTitaniumPointsByServiceType] =
    useState<Partial<Record<RideServiceTypeCode, number>>>({});
  const selectCategory = useCallback((category: RideCategory) => {
    setSelectedCategory(category);
    setRentalMode(category === 'Rentals');
    setSelectedServiceTypeCode(defaultServiceTypeByCategory[category]);
  }, []);

  const selectServiceType = useCallback((code: RideServiceTypeCode) => {
    setSelectedCategory(getRideCategoryForServiceType(code));
    setRentalMode(false);
    setSelectedServiceTypeCode(code);
  }, []);

  const selectRentalServiceType = useCallback((code: RideServiceTypeCode) => {
    if (!code.startsWith('CAB_')) {
      throw new Error('Rental bookings require one of the six Cab categories.');
    }
    setSelectedCategory('Rentals');
    setRentalMode(true);
    setSelectedServiceTypeCode(code);
  }, []);

  const exitRentalMode = useCallback(() => {
    setSelectedCategory('Cab');
    setRentalMode(false);
  }, []);

  const setTitaniumPointsForServiceType = useCallback(
    (code: RideServiceTypeCode, points: number) => {
      setTitaniumPointsByServiceType((current) => ({ ...current, [code]: points }));
    },
    [],
  );

  const value = useMemo<BookingSelectionValue>(
    () => ({
      rentalMode,
      rentalTripType,
      selectedCategory,
      selectedServiceTypeCode,
      titaniumPointsByServiceType,
      paymentMethod,
      scheduledAt,
      fareRouteQuote,
      selectCategory,
      setRentalTripType,
      selectServiceType,
      selectRentalServiceType,
      exitRentalMode,
      setTitaniumPointsForServiceType,
      setPaymentMethod,
      setScheduledAt,
      setFareRouteQuote,
    }),
    [
      paymentMethod,
      rentalMode,
      rentalTripType,
      scheduledAt,
      fareRouteQuote,
      titaniumPointsByServiceType,
      selectCategory,
      selectServiceType,
      selectRentalServiceType,
      exitRentalMode,
      setTitaniumPointsForServiceType,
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
