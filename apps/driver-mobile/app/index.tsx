import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  AppState,
  type AppStateStatus,
  Image,
  KeyboardAvoidingView,
  Linking,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Switch,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, House, WalletCards, Inbox, Menu as MenuIcon, Search, Trash2, X } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { BlurView } from 'expo-blur';
import { DriverApiError, driverApi } from '../src/api/client';
import type {
  DriverEarnings,
  DriverNotification,
  DriverProfile,
  DriverRide,
  DriverRideRequest,
} from '../src/api/types';
import {
  activeRideStatuses,
  canCancelRide,
  getNextRideStatus,
  type DriverRideStatus,
} from '../src/driver/rideLifecycle';
import { PilotHomeMap } from '../components/PilotHomeMap';
import { PilotHomeSheet } from '../components/PilotHomeSheet';
import { PilotMenuScreen } from '../components/PilotMenuScreen';
import { PilotVerifyAccountScreen, pickProfilePhoto } from '../components/PilotVerifyAccountScreen';
import { DutySnakeBorder } from '../components/DutySnakeBorder';
import { computeDutyBorderBottomOffset } from '../utils/dutySnakeGeometry';
import { DriverFilterMap } from '../components/DriverFilterMap';

type AppSection = 'home' | 'earnings' | 'inbox' | 'menu' | 'profile';

type RegionFilter = {
  name: string;
  placeId?: string;
  boundary: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };
};
type RegionCard = { id: string; regions: RegionFilter[] };
type ReturnLocationCard = {
  id: string;
  name: string;
  address: string;
  placeId?: string;
  latitude: number;
  longitude: number;
};

const driverVehicleTypes = [
  { code: 'BIKE', label: 'Bike' },
  { code: 'SCOOTY', label: 'Scooty' },
  { code: 'AUTO', label: 'Auto' },
  { code: 'CAB_ECO_NON_AC', label: 'Eco Non-AC' },
  { code: 'CAB_ECO_AC', label: 'Eco AC' },
  { code: 'CAB_PREMIUM_NON_AC', label: 'Premium Non-AC' },
  { code: 'CAB_PREMIUM_AC', label: 'Premium AC' },
  { code: 'CAB_XL_NON_AC', label: 'XL Non-AC' },
  { code: 'CAB_XL_AC', label: 'XL AC' },
] as const;

function messageFrom(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message: unknown }).message === 'string'
  ) {
    return (error as { message: string }).message;
  }
  return 'Something went wrong. Please try again.';
}

function formatWaitingDuration(acceptedAt: string | null, now: number): string {
  if (!acceptedAt || now <= 0) return 'Waiting timer is running.';
  const seconds = Math.max(0, Math.floor((now - new Date(acceptedAt).getTime()) / 1000));
  const minutes = Math.floor(seconds / 60);
  return `Waiting for ${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

function money(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function titleCase(value: string): string {
  return value.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function normalizeIndianPhone(value: string): string {
  const trimmed = value.trim();
  const compact = trimmed.replace(/[\s()-]/g, '');
  return compact.startsWith('+') ? compact : `+91${compact.replace(/^0+/, '')}`;
}

function Button({
  title,
  onPress,
  disabled = false,
  secondary = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        secondary && styles.secondaryButton,
        disabled && styles.disabledButton,
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{title}</Text>
    </Pressable>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize = 'words',
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: 'default' | 'phone-pad' | 'number-pad' | 'decimal-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={COLORS.muted}
        style={styles.input}
        value={value}
      />
    </View>
  );
}

function DocumentStatus({ label, status }: { label: string; status: string }) {
  const tone = status === 'APPROVED' || status === 'ACTIVE' ? styles.goodText : styles.pendingText;
  return (
    <View style={styles.documentRow}>
      <Text style={styles.bodyText}>{label}</Text>
      <Text style={[styles.smallStrong, tone]}>{titleCase(status)}</Text>
    </View>
  );
}

export default function IndexScreen() {
  const insets = useSafeAreaInsets();
  const [booting, setBooting] = useState(true);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [surname, setSurname] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [pilotAccountExists, setPilotAccountExists] = useState(false);
  const [developmentOtp, setDevelopmentOtp] = useState<string | null>(null);
  const [profile, setProfile] = useState<DriverProfile | null>(null);
  const [profilePhotoUri, setProfilePhotoUri] = useState<string | null>(null);
  const [requests, setRequests] = useState<DriverRideRequest[]>([]);
  const [rides, setRides] = useState<DriverRide[]>([]);
  const [earnings, setEarnings] = useState<DriverEarnings | null>(null);
  const [notifications, setNotifications] = useState<DriverNotification[]>([]);
  const [filterVisible, setFilterVisible] = useState(false);
  const [getRides, setGetRides] = useState(true);
  const [getParcels, setGetParcels] = useState(true);
  const [preferredRegions, setPreferredRegions] = useState<unknown[]>([]);
  const [returnLocation, setReturnLocation] = useState<{
    name: string;
    address: string;
    placeId?: string;
    latitude: number;
    longitude: number;
  } | null>(null);
  const [returnLocationRadiusKm, setReturnLocationRadiusKm] = useState(5);
  const [regionSearch, setRegionSearch] = useState('');
  const [regionResults, setRegionResults] = useState<{ id: string; name: string; displayName: string; coordinates: { latitude: number; longitude: number } }[]>([]);
  const [locationSearch, setLocationSearch] = useState('');
  const [locationResults, setLocationResults] = useState<{ id: string; name: string; displayName: string; coordinates: { latitude: number; longitude: number } }[]>([]);
  const [regionCards, setRegionCards] = useState<RegionCard[]>([]);
  const [returnLocationCards, setReturnLocationCards] = useState<ReturnLocationCard[]>([]);
  const [activeFilterType, setActiveFilterType] = useState<'REGION' | 'RETURN_LOCATION' | null>(null);
  const [activeFilterCardId, setActiveFilterCardId] = useState<string | null>(null);
  const [selectedRegionSuggestion, setSelectedRegionSuggestion] = useState<{ id: string; name: string; displayName: string; coordinates: { latitude: number; longitude: number } } | null>(null);
  const [regionDraft, setRegionDraft] = useState<RegionFilter[]>([]);
  const [selectedLocationSuggestion, setSelectedLocationSuggestion] = useState<{ id: string; name: string; displayName: string; coordinates: { latitude: number; longitude: number } } | null>(null);
  const [manualDrawing, setManualDrawing] = useState(false);
  const [manualDrawingPoints, setManualDrawingPoints] = useState<{ latitude: number; longitude: number }[]>([]);
  const [section, setSection] = useState<AppSection>('home');
  const [menuScreen, setMenuScreen] = useState<'menu' | 'verify-account'>('menu');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [filterSuccess, setFilterSuccess] = useState<'selected' | 'cleared' | false>(false);
  const [appIsActive, setAppIsActive] = useState(AppState.currentState === 'active');
  const [currentTime, setCurrentTime] = useState(0);
  const [rentalDistanceKm, setRentalDistanceKm] = useState('');
  const [rentalTollsAmount, setRentalTollsAmount] = useState('0');
  const [rentalParkingAmount, setRentalParkingAmount] = useState('0');
  const [tabPositions, setTabPositions] = useState<
    Partial<Record<AppSection, { x: number; y: number; width: number; height: number }>>
  >({});
  const [tabIconPositions, setTabIconPositions] = useState<
    Partial<Record<AppSection, { x: number; y: number; width: number; height: number }>>
  >({});
  const [movingX] = useState(() => new Animated.Value(0));
  const [movingY] = useState(() => new Animated.Value(0));
  const tabIndicatorInitialized = useRef(false);
  const previousTabSection = useRef<AppSection>(section);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [tabPositionerHeight, setTabPositionerHeight] = useState(0);

  const borderBottomOffset = computeDutyBorderBottomOffset({
    navClearanceHeight: tabPositionerHeight,
    bottomInset: insets.bottom,
  });

  const dashboardInFlight = useRef(false);
  const profileEpoch = useRef(0);
  const locationUpdateInFlight = useRef(false);
  const actionInFlight = useRef(false);
  const locationPermissionRequested = useRef(false);

  const [licenseNumber, setLicenseNumber] = useState('');
  const [vehicleMake, setVehicleMake] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [vehicleRegistration, setVehicleRegistration] = useState('');
  const [vehicleServiceTypeCode, setVehicleServiceTypeCode] = useState('AUTO');

  const waitingTimerActive = rides.some((ride) =>
    ride.waitingSessions.some((session) => session.status === 'ACCEPTED'),
  );

  const reloadDashboard = useCallback(async () => {
    if (dashboardInFlight.current) return;
    dashboardInFlight.current = true;
    const epoch = profileEpoch.current;
    try {
      const nextProfile = await driverApi.getProfile();
      if (epoch !== profileEpoch.current) return;
      setProfile(nextProfile);
      const [nextRides, nextEarnings, nextNotifications, nextRequests] = await Promise.all([
        driverApi.getRides(),
        driverApi.getEarnings(),
        driverApi.getNotifications(),
        nextProfile.isAvailable ? driverApi.getRequests() : Promise.resolve([]),
      ]);
      if (epoch !== profileEpoch.current) return;
      setProfile(nextProfile);
      setRides(nextRides);
      setEarnings(nextEarnings);
      setNotifications(nextNotifications);
      setRequests(nextRequests);
      setFullName(nextProfile.fullName ?? '');
      setLicenseNumber(nextProfile.driverLicenseNumber ?? '');
      setVehicleMake(nextProfile.vehicle?.make ?? '');
      setVehicleModel(nextProfile.vehicle?.model ?? '');
      setVehicleYear(nextProfile.vehicle ? String(nextProfile.vehicle.year) : '');
      setVehicleColor(nextProfile.vehicle?.color ?? '');
      setVehiclePlate(nextProfile.vehicle?.plateNumber ?? '');
      setVehicleRegistration(nextProfile.vehicle?.registrationNumber ?? '');
      setVehicleServiceTypeCode(nextProfile.vehicle?.categoryCode ?? 'AUTO');
      setError(null);
      setRestoreError(null);
    } catch (requestError) {
      if (epoch === profileEpoch.current) {
        setError(messageFrom(requestError));
      }
    } finally {
      dashboardInFlight.current = false;
    }
  }, []);

  const restore = useCallback(async () => {
    setBooting(true);
    setRestoreError(null);
    try {
      const driver = await driverApi.restoreSession();
      if (!driver) {
        setAuthenticated(false);
        setBooting(false);
        return;
      }
      setAuthenticated(true);
      await reloadDashboard();
    } catch (requestError) {
      if (requestError instanceof DriverApiError && requestError.status === 401) {
        setAuthenticated(false);
        setRestoreError(null);
        setError('Your saved session expired. Sign in again to continue.');
      } else {
        setRestoreError(messageFrom(requestError));
      }
    } finally {
      setBooting(false);
    }
  }, [reloadDashboard]);

  useEffect(() => {
    const position = tabPositions[section];
    const iconPosition = tabIconPositions[section];
    if (!position || !iconPosition || section === 'profile') return;
    const targetX = position.x + (position.width - 42) / 2;
    const targetY = position.y + iconPosition.y + (iconPosition.height - 34) / 2;

    if (!tabIndicatorInitialized.current || previousTabSection.current === section) {
      tabIndicatorInitialized.current = true;
      previousTabSection.current = section;
      movingX.setValue(targetX);
      movingY.setValue(targetY);
      return;
    }

    previousTabSection.current = section;
    const useNativeDriver = Platform.OS !== 'web';
    Animated.parallel([
      Animated.timing(movingX, {
        toValue: targetX,
        duration: 360,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver,
      }),
      Animated.timing(movingY, {
        toValue: targetY,
        duration: 360,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver,
      }),
    ]).start();
  }, [movingX, movingY, section, tabIconPositions, tabPositions]);


  useEffect(() => {
    if (!authenticated || locationPermissionRequested.current || Platform.OS === 'web') return;
    locationPermissionRequested.current = true;
    Alert.alert(
      'Location access',
      'RAVERO-PILOT needs foreground location access to center the map and share live location while you are on duty.',
      [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Allow',
          onPress: async () => {
            const permission = await Location.requestForegroundPermissionsAsync();
            if (!permission.granted) {
              Alert.alert(
                'Location unavailable',
                permission.canAskAgain
                  ? 'Location permission was not granted. You can enable it later.'
                  : 'Location access is disabled. Open settings to enable it.',
                permission.canAskAgain
                  ? undefined
                  : [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Open settings', onPress: () => void Linking.openSettings() },
                    ],
              );
            }
          },
        },
      ],
    );
  }, [authenticated]);

  useEffect(() => {
    if (!authenticated || !profile?.userId) return undefined;
    let active = true;
    void driverApi.getProfilePhoto()
      .then((photo) => {
        if (active) {
          setProfilePhotoUri(photo ? `data:${photo.contentType};base64,${photo.base64}` : null);
        }
      })
      .catch((photoError: unknown) => {
        if (active) setError(messageFrom(photoError));
      });
    return () => {
      active = false;
    };
  }, [authenticated, profile?.userId]);

  useEffect(() => {
    driverApi.setSessionExpiredHandler(() => {
      setAuthenticated(false);
      setProfile(null);
      setProfilePhotoUri(null);
      setError('Your session expired. Sign in again to continue.');
    });
    void Promise.resolve().then(restore);
    return () => driverApi.setSessionExpiredHandler(null);
  }, [restore]);

  useEffect(() => {
    if (requests.length === 0 && !waitingTimerActive) return undefined;
    const initialUpdate = setTimeout(() => setCurrentTime(Date.now()), 0);
    const interval = setInterval(() => setCurrentTime(Date.now()), 1000);
    return () => {
      clearTimeout(initialUpdate);
      clearInterval(interval);
    };
  }, [requests.length, waitingTimerActive]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state: AppStateStatus) => {
      setAppIsActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const activeRide = rides.find((ride) => activeRideStatuses.has(ride.status));
    if (!authenticated || (!profile?.isAvailable && !activeRide) || !appIsActive) return undefined;
    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;

    void Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 10_000,
        distanceInterval: 25,
      },
      (location) => {
        if (cancelled || locationUpdateInFlight.current) return;
        locationUpdateInFlight.current = true;
        void driverApi
          .updateLocation({
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            accuracy: location.coords.accuracy ?? undefined,
            heading: location.coords.heading ?? undefined,
            speed: location.coords.speed ?? undefined,
            timestamp: new Date(location.timestamp).toISOString(),
            activeRideId: activeRide?.id,
          })
          .then(() => {
            setNotice(null);
          })
          .catch((locationError: unknown) => setNotice(messageFrom(locationError)))
          .finally(() => {
            locationUpdateInFlight.current = false;
          });
      },
      (reason) => setNotice(`Location updates paused: ${reason}`),
    )
      .then((locationSubscription) => {
        if (cancelled) locationSubscription.remove();
        else subscription = locationSubscription;
      })
      .catch((locationError: unknown) => setNotice(messageFrom(locationError)));

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [appIsActive, authenticated, profile?.isAvailable, rides]);

  useEffect(() => {
    const hasActiveRide = rides.some((ride) => activeRideStatuses.has(ride.status));
    if (!authenticated || (!profile?.isAvailable && !hasActiveRide) || !appIsActive) return undefined;
    const interval = setInterval(() => {
      void reloadDashboard();
    }, 8_000);
    return () => clearInterval(interval);
  }, [appIsActive, authenticated, profile?.isAvailable, reloadDashboard, rides]);

  const runAction = async (key: string, action: () => Promise<void>) => {
    if (actionInFlight.current) return false;
    actionInFlight.current = true;
    setWorking(key);
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(messageFrom(actionError));
      return false;
    } finally {
      actionInFlight.current = false;
      setWorking(null);
    }
    return true;
  };

  const sendOtp = async () => {
    await runAction('send-otp', async () => {
      const normalizedPhone = normalizeIndianPhone(phone);
      if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
        throw new Error('Enter a valid mobile number with its country code.');
      }
      setPhone(normalizedPhone);
      const result = await driverApi.sendOtp(normalizedPhone);
      setOtpSent(true);
      setPilotAccountExists(result.accountExists);
      setFirstName('');
      setSurname('');
      setOtp('');
      setDevelopmentOtp(result.developmentOtp ?? null);
      setNotice(result.message);
    });
  };

  const resendOtp = async () => {
    await runAction('resend-otp', async () => {
      const normalizedPhone = normalizeIndianPhone(phone);
      const result = await driverApi.sendOtp(normalizedPhone);
      setOtp('');
      setDevelopmentOtp(result.developmentOtp ?? null);
      setNotice(result.message);
    });
  };

  const verifyOtp = async () => {
    await runAction('verify-otp', async () => {
      const normalizedPhone = normalizeIndianPhone(phone);
      const registration =
        !pilotAccountExists
          ? {
              firstName: firstName.trim(),
              surname: surname.trim(),
            }
          : undefined;
      if (!pilotAccountExists && (!registration?.firstName || !registration?.surname)) {
        throw new Error('Enter your first name and surname.');
      }
      await driverApi.verifyOtp(normalizedPhone, otp.trim(), registration);
      setAuthenticated(true);
      setProfile(null);
      setNotice(null);
      await reloadDashboard();
    });
  };

  const signOut = async () => {
    await runAction('logout', async () => {
      try {
        await driverApi.logout();
      } finally {
        setAuthenticated(false);
        setProfile(null);
        setProfilePhotoUri(null);
        setRequests([]);
        setRides([]);
        setEarnings(null);
        setNotifications([]);
        setOtpSent(false);
        setOtp('');
        setNotice('You have signed out.');
      }
    });
  };

  const selectProfilePhoto = async () => {
    await runAction('profile-photo', async () => {
      const photo = await pickProfilePhoto();
      if (!photo) return;
      await driverApi.uploadProfilePhoto(photo.contentType, photo.base64);
      setProfilePhotoUri(`data:${photo.contentType};base64,${photo.base64}`);
    });
  };

  const saveProfile = async () => {
    if (!profile) return;
    await runAction('save-profile', async () => {
      const data: {
        fullName?: string;
        driverLicenseNumber?: string;
        vehicle?: {
          make: string;
          model: string;
          year: number;
          color: string;
          plateNumber: string;
          registrationNumber: string;
          serviceTypeCode: string;
        };
      } = {};
      if (fullName.trim() !== (profile.fullName ?? '')) data.fullName = fullName.trim();
      if (licenseNumber.trim() !== (profile.driverLicenseNumber ?? '')) {
        data.driverLicenseNumber = licenseNumber.trim();
      }
      const vehicleValues = [
        vehicleMake.trim(),
        vehicleModel.trim(),
        vehicleYear.trim(),
        vehicleColor.trim(),
        vehiclePlate.trim(),
        vehicleRegistration.trim(),
      ];
      const vehicleChanged =
        !profile.vehicle ||
        vehicleServiceTypeCode !== (profile.vehicle?.categoryCode ?? 'AUTO') ||
        vehicleValues.some((value, index) => {
          const current = [
            profile.vehicle?.make,
            profile.vehicle?.model,
            profile.vehicle ? String(profile.vehicle.year) : '',
            profile.vehicle?.color,
            profile.vehicle?.plateNumber,
            profile.vehicle?.registrationNumber,
          ][index] ?? '';
          return value !== current;
        });
      if (vehicleValues.some(Boolean) && vehicleChanged) {
        if (vehicleValues.some((value) => !value)) {
          throw new Error('Complete every vehicle field before saving the vehicle details.');
        }
        data.vehicle = {
          make: vehicleMake.trim(),
          model: vehicleModel.trim(),
          year: Number(vehicleYear),
          color: vehicleColor.trim(),
          plateNumber: vehiclePlate.trim(),
          registrationNumber: vehicleRegistration.trim(),
          serviceTypeCode: vehicleServiceTypeCode,
        };
      }
      if (!Object.keys(data).length) {
        throw new Error('There are no profile changes to save.');
      }
      const updatedProfile = await driverApi.updateProfile(data);
      setProfile(updatedProfile);
      setNotice('Profile saved. Changed licence or vehicle details require manual verification.');
      await reloadDashboard();
    });
  };

  const toggleAvailability = async () => {
    await runAction('availability', async () => {
      if (!profile) {
        throw new Error('Driver profile is still loading. Please try again.');
      }
      if (!profile.isAvailable) {
        let permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted) {
          permission = await Location.requestForegroundPermissionsAsync();
        }
        if (permission.status !== 'granted') {
          throw new Error('Location permission is required to go online. Enable it in system settings and try again.');
        }
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (
          !Number.isFinite(location.coords.latitude) ||
          !Number.isFinite(location.coords.longitude)
        ) {
          throw new Error('A fresh device location could not be obtained. Please try again.');
        }
        const updatedProfile = await driverApi.setAvailability(true, {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        });
        profileEpoch.current += 1;
        setProfile(updatedProfile);
        setNotice('You are online. Keep the app open to receive requests and send location updates.');
      } else {
        const updatedProfile = await driverApi.setAvailability(false);
        profileEpoch.current += 1;
        setProfile(updatedProfile);
        setRequests([]);
        setNotice(null);
      }
      await reloadDashboard();
    });
  };

  const openFilters = async () => {
    try {
      const preferences = await driverApi.getPreferences();
      setGetRides(preferences.getRides);
      setGetParcels(preferences.getParcels);
      setPreferredRegions(preferences.preferredRegions);
      setReturnLocation(preferences.returnLocation);
      setReturnLocationRadiusKm(preferences.returnLocationRadiusKm);
      setRegionCards((preferences as unknown as { regionCards?: RegionCard[] }).regionCards ?? []);
      setReturnLocationCards((preferences as unknown as { returnLocationCards?: ReturnLocationCard[] }).returnLocationCards ?? []);
      setActiveFilterType((preferences as unknown as { activeFilterType?: 'REGION' | 'RETURN_LOCATION' | null }).activeFilterType ?? null);
      setActiveFilterCardId((preferences as unknown as { activeFilterCardId?: string | null }).activeFilterCardId ?? null);
    } catch (filterError) {
      setError(filterError instanceof Error ? filterError.message : 'Could not load filter preferences.');
    }
    setFilterVisible(true);
  };

  const searchRegion = async () => {
    try {
      setRegionResults(await driverApi.searchPlaces(regionSearch));
      setError(null);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : 'Could not search regions.');
    }
  };

  const searchReturnLocation = async () => {
    try {
      setLocationResults(await driverApi.searchPlaces(locationSearch));
      setError(null);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : 'Could not search locations.');
    }
  };

  useEffect(() => {
    const query = regionSearch.trim();
    if (query.length < 2) {
      return;
    }
    const timer = setTimeout(() => void searchRegion(), 350);
    return () => clearTimeout(timer);
  }, [regionSearch]);

  useEffect(() => {
    const query = locationSearch.trim();
    if (query.length < 2) {
      return;
    }
    const timer = setTimeout(() => void searchReturnLocation(), 350);
    return () => clearTimeout(timer);
  }, [locationSearch]);

  const addSelectedRegion = async () => {
    if (!selectedRegionSuggestion) {
      setError('Select a Google Places result before adding a region.');
      return;
    }
    try {
      const boundary = await driverApi.getRegionBoundary(selectedRegionSuggestion);
      if (!boundary.boundaryAvailable || !boundary.region) {
        setManualDrawing(true);
        setError(boundary.message ?? 'A reliable administrative boundary was not found for this location.');
        return;
      }
      const region = boundary.region;
      setRegionDraft((current) => {
        if (current.some((item) => item.placeId === region.placeId)) return current;
        return [...current, region];
      });
      setPreferredRegions((current) => {
        if (current.some((item) => (item as { placeId?: string }).placeId === region.placeId)) return current;
        return [...current, region];
      });
      setRegionResults([]);
      setSelectedRegionSuggestion(null);
      setRegionSearch('');
      setError(null);
    } catch (boundaryError) {
      setError(boundaryError instanceof Error ? boundaryError.message : 'Administrative boundary unavailable.');
    }
  };

  const saveRegionCard = () => {
    if (regionDraft.length === 0) {
      setError('Add at least one region before saving a region card.');
      return;
    }
    const id = `region-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setRegionCards((current) => [...current, { id, regions: regionDraft }]);
    setRegionDraft([]);
    setPreferredRegions([]);
    setError(null);
  };

  const addManualRegion = () => {
    if (!selectedRegionSuggestion) {
      setError('Select a Google Places result before drawing a custom region.');
      return;
    }
    if (manualDrawingPoints.length < 3) {
      setError('Draw at least three points on the map before adding the custom region.');
      return;
    }
    const ring = [
      ...manualDrawingPoints.map((point) => [point.longitude, point.latitude]),
      [manualDrawingPoints[0].longitude, manualDrawingPoints[0].latitude],
    ];
    const region: RegionFilter = {
      name: selectedRegionSuggestion.name,
      placeId: `drawn-${selectedRegionSuggestion.id}`,
      boundary: { type: 'Polygon', coordinates: [ring] },
    };
    setRegionDraft((current) => {
      if (current.some((item) => item.placeId === region.placeId)) return current;
      return [...current, region];
    });
    setPreferredRegions((current) => {
      if (current.some((item) => (item as { placeId?: string }).placeId === region.placeId)) return current;
      return [...current, region];
    });
    setManualDrawing(false);
    setManualDrawingPoints([]);
    setRegionResults([]);
    setSelectedRegionSuggestion(null);
    setRegionSearch('');
    setError(null);
  };

  const saveFilters = async () => {
    await runAction('preferences', async () => {
      const savedReturnLocation = returnLocation
        ? {
            name: returnLocation.name,
            address: returnLocation.address,
            ...(returnLocation.placeId ? { placeId: returnLocation.placeId } : {}),
            latitude: returnLocation.latitude,
            longitude: returnLocation.longitude,
          }
        : null;
      const updated = await driverApi.updatePreferences({
        getRides,
        getParcels,
        preferredRegions,
        returnLocation: savedReturnLocation,
        returnLocationRadiusKm,
        regionCards,
        returnLocationCards,
        activeFilterType,
        activeFilterCardId,
      });
      setProfile(updated);
      setFilterVisible(false);
      setSection('home');
      setFilterSuccess(savedReturnLocation ? 'selected' : 'cleared');
      setTimeout(() => setFilterSuccess(false), 2200);
      if (activeFilterType === 'REGION') {
        setNotice('You will get rides only in your selected region(s).');
      } else if (activeFilterType === 'RETURN_LOCATION') {
        setNotice('You will get rides targeting your selected location.');
      } else {
        setNotice('Location filters cleared. You are open to all eligible rides.');
      }
    });
  };

  const acceptRequest = async (request: DriverRideRequest) => {
    await runAction(`accept-${request.id}`, async () => {
      const ride = await driverApi.acceptRequest(request.id);
      setNotice('Ride accepted.');
      setRequests([]);
      setRides((current) => [ride, ...current.filter((item) => item.id !== ride.id)]);
      await reloadDashboard();
    });
  };

  const rejectRequest = async (request: DriverRideRequest) => {
    await runAction(`reject-${request.id}`, async () => {
      await driverApi.rejectRequest(request.id);
      setRequests((current) => current.filter((item) => item.id !== request.id));
      setNotice('Ride request rejected.');
    });
  };

  const transitionRide = async (ride: DriverRide, status: DriverRideStatus) => {
    await runAction(`ride-${ride.id}`, async () => {
      if (status === 'TRIP_COMPLETED' && ride.isRental) {
        const distanceKm = Number(rentalDistanceKm);
        const tollsAmount = Number(rentalTollsAmount);
        const parkingAmount = Number(rentalParkingAmount);
        if (
          !Number.isFinite(distanceKm) ||
          distanceKm <= 0 ||
          !Number.isFinite(tollsAmount) ||
          tollsAmount < 0 ||
          !Number.isFinite(parkingAmount) ||
          parkingAmount < 0
        ) {
          throw new Error('Enter the actual rental distance and valid toll and parking amounts.');
        }
        await driverApi.finalizeRentalFare(ride.id, {
          actualDistanceMeters: Math.round(distanceKm * 1000),
          tollsAmount,
          parkingAmount,
        });
      }
      const updatedRide = await driverApi.updateRideStatus(ride.id, status);
      setRides((current) => [updatedRide, ...current.filter((item) => item.id !== ride.id)]);
      setNotice(status === 'TRIP_COMPLETED' ? 'Trip completed. Cash collection recorded.' : `Ride marked ${titleCase(status)}.`);
      await reloadDashboard();
    });
  };

  const respondToWaiting = async (
    ride: DriverRide,
    sessionId: string,
    action: 'ACCEPT' | 'DECLINE' | 'RESUME',
  ) => {
    await runAction(`waiting-${ride.id}`, async () => {
      await driverApi.respondToRentalWaiting(ride.id, sessionId, action);
      setNotice(
        action === 'ACCEPT'
          ? 'Waiting timer started.'
          : action === 'DECLINE'
            ? 'Waiting request declined. No waiting charge was added.'
            : 'Waiting timer stopped and the ride resumed.',
      );
      await reloadDashboard();
    });
  };
  const markRead = async (notification: DriverNotification) => {
    await runAction(`notification-${notification.id}`, async () => {
      await driverApi.markNotificationRead(notification.id);
      setNotifications((current) =>
        current.map((item) => item.id === notification.id ? { ...item, isRead: true } : item),
      );
    });
  };

  const activeRide = rides.find((ride) => activeRideStatuses.has(ride.status)) ?? null;
  const activeRideNextStatus = activeRide ? getNextRideStatus(activeRide.status) : null;
  const activeWaitingRequest = activeRide?.waitingSessions.find(
    (session) => session.status === 'REQUESTED',
  );
  const activeWaitingSession = activeRide?.waitingSessions.find(
    (session) => session.status === 'ACCEPTED',
  );

  if (booting) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator color={COLORS.accent} size="large" />
        <Text style={styles.mutedText}>Restoring your secure driver session…</Text>
      </SafeAreaView>
    );
  }

  if (restoreError && !authenticated) {
    return (
      <SafeAreaView style={styles.centered}>
        <Image
          accessibilityLabel="RAVERO"
          resizeMode="contain"
          source={require('../assets/branding/ravero-logo-approved.png')}
          style={styles.authLogo}
        />
        <Text style={styles.brandName}>RAVERO-PILOT</Text>
        <Text style={styles.screenTitle}>Connection needed</Text>
        <Text style={styles.bodyText}>{restoreError}</Text>
        <Button title="Retry connection" onPress={() => void restore()} />
      </SafeAreaView>
    );
  }

  if (!authenticated) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flex}
        >
          <ScrollView contentContainerStyle={styles.authContent} keyboardShouldPersistTaps="handled">
            <Image
              accessibilityLabel="RAVERO"
              resizeMode="contain"
              source={require('../assets/branding/ravero-logo-approved.png')}
              style={styles.authLogo}
            />
            <Text style={styles.brandName}>RAVERO-PILOT</Text>
            <Text style={styles.screenTitle}>
              {otpSent
                ? pilotAccountExists
                  ? 'Pilot verification'
                  : 'RAVERO-PILOT Registration'
                : 'Pilot Sign In'}
            </Text>
            <Text style={styles.mutedText}>Use your mobile number to receive a one-time code.</Text>
            {error ? <Text style={styles.errorBanner}>{error}</Text> : null}
            {notice ? <Text style={styles.noticeBanner}>{notice}</Text> : null}
            {!otpSent ? (
              <>
                <Field
                  label="Mobile number"
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="+91 98765 43210"
                  keyboardType="phone-pad"
                  autoCapitalize="none"
                />
                <Button
                  title={working === 'send-otp' ? 'Sending…' : 'Send OTP'}
                  disabled={Boolean(working) || phone.trim().length < 8}
                  onPress={() => void sendOtp()}
                />
              </>
            ) : (
              <>
                {!pilotAccountExists ? (
                  <>
                    <Text style={styles.smallMuted}>Mobile number · {phone}</Text>
                    <Field
                      label="First name"
                      value={firstName}
                      onChangeText={setFirstName}
                      placeholder="First name"
                    />
                    <Field
                      label="Surname"
                      value={surname}
                      onChangeText={setSurname}
                      placeholder="Surname"
                    />
                  </>
                ) : (
                  <Text style={styles.smallMuted}>Mobile number · {phone}</Text>
                )}
                <Field
                  label="One-time code"
                  value={otp}
                  onChangeText={setOtp}
                  placeholder="6-digit code"
                  keyboardType="decimal-pad"
                  autoCapitalize="none"
                />
                {developmentOtp ? (
                  <Text style={styles.devCode}>Local development code: {developmentOtp}</Text>
                ) : null}
                <Button
                  title={
                    working === 'verify-otp'
                      ? pilotAccountExists
                        ? 'Verifying…'
                        : 'Registering…'
                      : pilotAccountExists
                        ? 'Verify and sign in'
                        : 'Register & Sign in'
                  }
                  disabled={
                    Boolean(working) ||
                    otp.trim().length !== 6 ||
                    (!pilotAccountExists && (!firstName.trim() || !surname.trim()))
                  }
                  onPress={() => void verifyOtp()}
                />
                <Button
                  title={working === 'resend-otp' ? 'Resending…' : 'Resend OTP'}
                  secondary
                  disabled={Boolean(working)}
                  onPress={() => void resendOtp()}
                />
                <Button
                  title="Use a different number"
                  secondary
                  disabled={Boolean(working)}
                  onPress={() => {
                    setOtpSent(false);
                    setPilotAccountExists(false);
                    setFirstName('');
                    setSurname('');
                    setOtp('');
                    setDevelopmentOtp(null);
                  }}
                />
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.brandWrap}>
          <Image
            accessibilityLabel="RAVERO"
            resizeMode="contain"
            source={require('../assets/branding/ravero-wordmark.png')}
            style={styles.brandLogo}
          />
        </View>
        <Pressable
          accessibilityLabel="Open notifications"
          accessibilityRole="button"
          onPress={() => setSection('inbox')}
          style={styles.headerAction}
        >
          <Bell color="#FFFFFF" size={20} strokeWidth={1.8} />
        </Pressable>
      </View>

      {section === 'home' ? (
        <View style={styles.homeStage}>
          <PilotHomeMap recenterSignal={recenterSignal} />
          <DutySnakeBorder
            isAvailable={Boolean(profile?.isAvailable)}
            bottomOffset={borderBottomOffset}
          />
          <PilotHomeSheet
            isAvailable={Boolean(profile?.isAvailable)}
            activeTarget={profile?.returnLocation ?? null}
            dutyStartedAt={profile?.dutyStartedAt}
            dutyDate={profile?.dutyDate}
            cumulativeDutyMs={profile?.cumulativeDutyMs}
            working={working === 'availability'}
            earningsLoading={!earnings}
            todayEarnings={earnings?.todayEarnings ?? 0}
            dutyError={error}
            onToggleDuty={() => void toggleAvailability()}
            onOpenFilters={() => void openFilters()}
            onRecenter={() => setRecenterSignal((value) => value + 1)}
          />
        </View>
      ) : (
        <ScrollView
          style={styles.homeScroll}
          contentContainerStyle={[styles.content, { paddingBottom: 112 + insets.bottom }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        {error ? <Text style={styles.errorBanner}>{error}</Text> : null}
        {notice ? <Text style={styles.noticeBanner}>{notice}</Text> : null}

        {section === 'earnings' ? (
          <>
            <Text style={styles.screenTitle}>Earnings</Text>
            <View style={styles.card}>
              <Text style={styles.cardEyebrow}>TOTAL CASH FARES</Text>
              <Text style={styles.earningsAmount}>{money(earnings?.totalEarnings ?? 0)}</Text>
              <View style={styles.statRow}>
                <Stat label="Completed rides" value={String(earnings?.completedRideCount ?? 0)} />
                <Stat label="Today" value={String(earnings?.todayRideCount ?? 0)} />
                <Stat label="Cash recorded" value={money(earnings?.cashCollected ?? 0)} />
              </View>
              <Text style={styles.smallMuted}>Commission ₹0 · Platform fee ₹0</Text>
            </View>
            <Text style={styles.sectionTitle}>Completed rides</Text>
            {rides.filter((ride) => ride.status === 'TRIP_COMPLETED').map((ride) => (
              <RideCard key={ride.id} ride={ride} />
            ))}
            {!rides.some((ride) => ride.status === 'TRIP_COMPLETED') ? (
              <EmptyState text="Completed rides and cash totals will appear after your first trip." />
            ) : null}
          </>
        ) : null}

        {section === 'inbox' ? (
          <>
            <Text style={styles.screenTitle}>Inbox</Text>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>No messages</Text>
              <Text style={styles.smallMuted}>Pilot inbox updates will appear here.</Text>
            </View>
          </>
        ) : null}

        {section === 'menu' && menuScreen === 'menu' ? (
          <PilotMenuScreen
            profile={profile}
            photoUri={profilePhotoUri}
            signingOut={working === 'logout'}
            onSelectPhoto={() => void selectProfilePhoto()}
            onVerifyAccount={() => {
              setMenuScreen('verify-account');
              setNotice(null);
            }}
            onEditProfile={() => {
              setSection('profile');
              setNotice(null);
            }}
            onVehicles={() => setNotice('Vehicle management is coming soon.')}
            onSettings={() => setNotice('Settings are coming soon.')}
            onSignOut={() => void signOut()}
          />
        ) : null}

        {section === 'menu' && menuScreen === 'verify-account' ? (
          <PilotVerifyAccountScreen
            onBack={() => setMenuScreen('menu')}
            onCompleted={() => {
              setMenuScreen('menu');
              void reloadDashboard();
            }}
          />
        ) : null}

        {section === 'profile' ? (
          <>
            <Text style={styles.screenTitle}>Driver profile</Text>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Verification</Text>
              <DocumentStatus label="Driver profile" status={profile?.verificationStatus ?? 'PENDING'} />
              <DocumentStatus
                label="Driving licence"
                status={profile?.documents.find((document) => document.type === 'DRIVING_LICENCE')?.status ?? 'NOT_SUBMITTED'}
              />
              <DocumentStatus
                label="Vehicle"
                status={profile?.vehicle?.status ?? 'NOT_SUBMITTED'}
              />
              <DocumentStatus
                label="Registration certificate"
                status={profile?.vehicle?.documents.find((document) => document.type === 'RC')?.status ?? 'NOT_SUBMITTED'}
              />
              <Text style={styles.smallMuted}>
                Verification is manual. Submitting documents does not approve your account.
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Your details</Text>
              <Text style={styles.smallMuted}>Phone · {profile?.phone}</Text>
              <Field label="Full name" value={fullName} onChangeText={setFullName} placeholder="Full name" />
              <Field
                label="Driving licence number"
                value={licenseNumber}
                onChangeText={setLicenseNumber}
                placeholder="Licence number"
                autoCapitalize="characters"
              />
              <Text style={styles.sectionTitle}>Vehicle type</Text>
              <View style={styles.vehicleTypeOptions}>
                {driverVehicleTypes.map((vehicleType) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: vehicleServiceTypeCode === vehicleType.code }}
                    key={vehicleType.code}
                    onPress={() => setVehicleServiceTypeCode(vehicleType.code)}
                    style={[
                      styles.vehicleTypeOption,
                      vehicleServiceTypeCode === vehicleType.code && styles.vehicleTypeOptionSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.vehicleTypeOptionText,
                        vehicleServiceTypeCode === vehicleType.code && styles.vehicleTypeOptionTextSelected,
                      ]}
                    >
                      {vehicleType.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.sectionTitle}>Vehicle details</Text>
              <Field label="Make" value={vehicleMake} onChangeText={setVehicleMake} placeholder="Vehicle make" />
              <Field label="Model" value={vehicleModel} onChangeText={setVehicleModel} placeholder="Vehicle model" />
              <Field
                label="Year"
                value={vehicleYear}
                onChangeText={setVehicleYear}
                placeholder="2024"
                keyboardType="number-pad"
              />
              <Field label="Color" value={vehicleColor} onChangeText={setVehicleColor} placeholder="Black" />
              <Field
                label="Plate number"
                value={vehiclePlate}
                onChangeText={setVehiclePlate}
                placeholder="TS 09 AB 1234"
                autoCapitalize="characters"
              />
              <Field
                label="Registration number"
                value={vehicleRegistration}
                onChangeText={setVehicleRegistration}
                placeholder="Registration number"
                autoCapitalize="characters"
              />
              <Button
                title={working === 'save-profile' ? 'Saving…' : 'Save profile'}
                disabled={Boolean(working)}
                onPress={() => void saveProfile()}
              />
            </View>
          </>
        ) : null}
      </ScrollView>
      )}

      <Modal
        visible={filterVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterVisible(false)}
      >
        <View style={styles.filterModalBackdrop}>
          <View style={styles.filterPanel}>
            <View style={styles.filterHeader}>
              <Text style={styles.filterTitle}>Ride filters</Text>
              <Pressable accessibilityLabel="Close filter panel" accessibilityRole="button" onPress={() => setFilterVisible(false)} style={styles.filterCloseButton}>
                <X size={18} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.filterContent}>
              <View style={styles.filterSwitchRow}>
                <Text style={styles.filterLabel}>Get-Rides</Text>
                <Switch value={getRides} onValueChange={setGetRides} trackColor={{ true: '#16A34A' }} />
              </View>
              <View style={styles.filterSwitchRow}>
                <Text style={styles.filterLabel}>Get-Parcels</Text>
                <Switch value={getParcels} onValueChange={setGetParcels} trackColor={{ true: '#16A34A' }} />
              </View>

              {false ? (
              <>
              <Text style={styles.filterSectionTitle}>Get specific region rides</Text>
              <View style={styles.filterSearchRow}>
                <TextInput
                  value={regionSearch}
                  onChangeText={(text) => {
                    setRegionSearch(text);
                    if (text.trim().length < 2) setRegionResults([]);
                  }}
                  onSubmitEditing={() => void searchRegion()}
                  placeholder="Search region"
                  style={styles.filterSearchInput}
                />
                <Pressable accessibilityLabel="Search region" accessibilityRole="button" onPress={() => void searchRegion()} style={styles.filterSearchButton}>
                  <Search size={18} />
                </Pressable>
              </View>
              {regionResults.map((result) => (
                <Pressable
                  key={result.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setSelectedRegionSuggestion(result);
                    setRegionSearch(result.displayName);
                    setRegionResults([]);
                  }}
                  style={styles.filterResult}
                >
                  <Text style={styles.filterResultName}>{result.displayName}</Text>
                </Pressable>
              ))}
              <DriverFilterMap
                coordinate={null}
                regions={preferredRegions as { boundary: { coordinates: number[][][] } }[]}
                drawingMode={manualDrawing}
                drawingPoints={manualDrawingPoints}
                onDrawingPoint={(point) => {
                  setManualDrawingPoints((current) => [...current, point]);
                }}
              />
              {manualDrawing ? (
                <View style={styles.manualDrawingCard}>
                  <Text style={styles.manualDrawingTitle}>Draw this custom region</Text>
                  <Text style={styles.manualDrawingCopy}>Tap the map to add at least three polygon points. This is a user-drawn region, not an administrative boundary.</Text>
                  <View style={styles.manualDrawingActions}>
                    <Pressable accessibilityRole="button" onPress={() => setManualDrawingPoints([])} style={styles.manualDrawingSecondary}>
                      <Text style={styles.manualDrawingSecondaryText}>Clear points</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={addManualRegion} style={styles.manualDrawingPrimary}>
                      <Text style={styles.manualDrawingPrimaryText}>Add drawn region</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
              {regionDraft.length ? (
                <View style={styles.regionDraftCard}>
                  {regionDraft.map((region) => (
                    <Pressable
                      key={region.placeId ?? region.name}
                      accessibilityRole="button"
                      onPress={() => {
                        setRegionDraft((current) => current.filter((item) => item.placeId !== region.placeId));
                        setPreferredRegions((current) => current.filter((item) => (item as { placeId?: string }).placeId !== region.placeId));
                      }}
                      style={styles.regionChip}
                    >
                      <Text style={styles.regionChipText}>{region.name} ×</Text>
                    </Pressable>
                  ))}
                  <Pressable accessibilityRole="button" onPress={saveRegionCard} style={styles.smallBlackButton}>
                    <Text style={styles.smallBlackButtonText}>Save region card</Text>
                  </Pressable>
                </View>
              ) : null}
              {regionCards.map((card) => (
                <View
                  key={card.id}
                  style={[
                    styles.savedCard,
                    activeFilterType === 'RETURN_LOCATION' && activeFilterCardId === card.id
                      ? styles.savedCardSelected
                      : null,
                  ]}
                >
                  <Pressable
                    accessibilityLabel={activeFilterCardId === card.id ? 'Unselect region card' : 'Select region card'}
                    accessibilityRole="button"
                    onPress={() => {
                      if (activeFilterType === 'REGION' && activeFilterCardId === card.id) {
                        setActiveFilterType(null);
                        setActiveFilterCardId(null);
                        setPreferredRegions([]);
                      } else {
                        setActiveFilterType('REGION');
                        setActiveFilterCardId(card.id);
                        setPreferredRegions(card.regions);
                      }
                      setReturnLocation(null);
                    }}
                    style={[styles.selectionControl, activeFilterType === 'REGION' && activeFilterCardId === card.id && styles.selectionControlActive]}
                  >
                    {activeFilterType === 'REGION' && activeFilterCardId === card.id ? <Text style={styles.selectionTick}>✓</Text> : null}
                  </Pressable>
                  <View style={styles.savedCardCopy}>
                    {card.regions.map((region) => (
                      <View key={region.placeId ?? region.name} style={styles.savedRegionRow}>
                        <Text style={styles.savedCardName}>{region.name}</Text>
                        <Pressable
                          accessibilityLabel={`Remove ${region.name}`}
                          accessibilityRole="button"
                          onPress={() => {
                            const nextRegions = card.regions.filter((item) => item.placeId !== region.placeId);
                            if (nextRegions.length === 0) {
                              setRegionCards((current) => current.filter((item) => item.id !== card.id));
                              if (activeFilterCardId === card.id) {
                                setActiveFilterType(null);
                                setActiveFilterCardId(null);
                                setPreferredRegions([]);
                              }
                            } else {
                              setRegionCards((current) => current.map((item) => item.id === card.id ? { ...item, regions: nextRegions } : item));
                              if (activeFilterCardId === card.id) setPreferredRegions(nextRegions);
                            }
                          }}
                        >
                          <Text style={styles.savedCardX}>×</Text>
                        </Pressable>
                      </View>
                    ))}
                  </View>
                  <Pressable
                    accessibilityLabel="Delete region card"
                    accessibilityRole="button"
                    onPress={() => {
                      setRegionCards((current) => current.filter((item) => item.id !== card.id));
                      if (activeFilterCardId === card.id) {
                        setActiveFilterType(null);
                        setActiveFilterCardId(null);
                        setPreferredRegions([]);
                      }
                    }}
                    style={styles.deleteButton}
                  >
                    <Trash2 size={17} color="#B00020" />
                  </Pressable>
                </View>
              ))}
              </>
              ) : null}
              <Text style={styles.filterSectionTitle}>Return to Target location</Text>
              <View style={styles.filterSearchRow}>
                <TextInput
                  value={locationSearch}
                  onChangeText={(text) => {
                    setLocationSearch(text);
                    if (text.trim().length < 2) setLocationResults([]);
                  }}
                  onSubmitEditing={() => void searchReturnLocation()}
                  placeholder="Search destination"
                  style={styles.filterSearchInput}
                />
                <Pressable accessibilityLabel="Search destination" accessibilityRole="button" onPress={() => void searchReturnLocation()} style={styles.filterSearchButton}>
                  <Search size={18} />
                </Pressable>
              </View>
              {locationResults.map((result) => (
                <Pressable
                  key={result.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setSelectedLocationSuggestion(result);
                    const id = `location-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
                    const card: ReturnLocationCard = {
                      id,
                      name: result.name,
                      address: result.displayName,
                      placeId: result.id,
                      latitude: result.coordinates.latitude,
                      longitude: result.coordinates.longitude,
                    };
                    const existing = returnLocationCards.find((item) =>
                      item.placeId && item.placeId === card.placeId,
                    );
                    const activatedCard = existing ?? card;
                    setReturnLocationCards((current) => existing ? current : [...current, card]);
                    setActiveFilterType('RETURN_LOCATION');
                    setActiveFilterCardId(activatedCard.id);
                    setPreferredRegions([]);
                    setReturnLocation(activatedCard);
                    setLocationSearch('');
                    setLocationResults([]);
                    setSelectedLocationSuggestion(null);
                  }}
                  style={styles.filterResult}
                >
                  <Text style={styles.filterResultName}>{result.name}</Text>
                  <Text style={styles.filterMuted}>{result.displayName}</Text>
                </Pressable>
              ))}
              {returnLocation && activeFilterCardId ? (
                <View style={styles.targetingIndicator}>
                  <Text style={styles.targetingHeading}>Targeting</Text>
                  <Text style={styles.targetingText}>
                    {`${returnLocation.name} - ${returnLocation.address}`}
                  </Text>
                </View>
              ) : null}
              <DriverFilterMap
                coordinate={returnLocation}
                regions={[]}
                onGpsError={(message) => setError(message)}
                onSelectCoordinate={(coordinate: { latitude: number; longitude: number }) =>
                  setReturnLocation({
                    name: 'Selected map location',
                    address: `${coordinate.latitude.toFixed(6)}, ${coordinate.longitude.toFixed(6)}`,
                    latitude: coordinate.latitude,
                    longitude: coordinate.longitude,
                  })
                }
              />
              {returnLocationCards.map((card) => (
                <View
                  key={card.id}
                  style={[
                    styles.savedCard,
                    activeFilterType === 'RETURN_LOCATION' && activeFilterCardId === card.id
                      ? styles.savedCardSelected
                      : null,
                  ]}
                >
                  <Pressable
                    accessibilityLabel={`Select ${card.name}`}
                    accessibilityRole="button"
                    onPress={() => {
                      if (activeFilterType === 'RETURN_LOCATION' && activeFilterCardId === card.id) {
                        setActiveFilterType(null);
                        setActiveFilterCardId(null);
                        setReturnLocation(null);
                      } else {
                        setActiveFilterType('RETURN_LOCATION');
                        setActiveFilterCardId(card.id);
                        setReturnLocation(card);
                        setPreferredRegions([]);
                      }
                    }}
                    style={[styles.selectionControl, activeFilterType === 'RETURN_LOCATION' && activeFilterCardId === card.id && styles.selectionControlActive]}
                  >
                    {activeFilterType === 'RETURN_LOCATION' && activeFilterCardId === card.id ? <Text style={styles.selectionTick}>✓</Text> : null}
                  </Pressable>
                  <View style={styles.savedCardCopy}>
                    <Text style={styles.savedCardName}>{card.name}</Text>
                    <Text style={styles.filterMuted}>{card.address}</Text>
                  </View>
                  <Pressable
                    accessibilityLabel={`Delete ${card.name}`}
                    accessibilityRole="button"
                    onPress={() => {
                      setReturnLocationCards((current) => current.filter((item) => item.id !== card.id));
                      if (activeFilterCardId === card.id) {
                        setActiveFilterType(null);
                        setActiveFilterCardId(null);
                        setReturnLocation(null);
                      }
                    }}
                    style={styles.deleteButton}
                  >
                    <Trash2 size={17} color="#B00020" />
                  </Pressable>
                </View>
              ))}

              <Pressable
                accessibilityRole="button"
                disabled={Boolean(working)}
                onPress={() => void saveFilters()}
                style={styles.filterSaveButton}
              >
                <Text style={styles.filterSaveText}>{working === 'preferences' ? 'Saving…' : 'Save'}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {filterSuccess ? (
        <View accessibilityLiveRegion="polite" style={styles.filterSuccessPopup}>
          <Text style={styles.filterSuccessText}>
            {filterSuccess === 'selected'
              ? 'Target location is set successfully'
              : 'Target location cleared. Casual rides enabled'}
          </Text>
        </View>
      ) : null}

      <View
        pointerEvents="box-none"
        nativeID="pilot-tab-bar-positioner"
        onLayout={(event) => {
          const nextHeight = event.nativeEvent.layout.height;
          setTabPositionerHeight((prev) => (Math.abs(prev - nextHeight) < 0.5 ? prev : nextHeight));
        }}
        style={[styles.tabPositioner, { paddingBottom: Math.max(insets.bottom, 16) }]}
      >
        <View nativeID="pilot-tab-bar-container" style={styles.tabBar}>
          <BlurView
            intensity={Platform.OS === 'web' ? 8 : 8}
            tint="default"
            pointerEvents="none"
            style={styles.tabBlur}
          />
          <View style={styles.tabs}>
            {tabPositions[section] && tabIconPositions[section] ? (
              <Animated.View
                nativeID="pilot-tab-indicator"
                pointerEvents="none"
                style={[
                  styles.movingIndicator,
                  { transform: [{ translateX: movingX }, { translateY: movingY }] },
                ]}
              />
            ) : null}
            <Tab
              title="Home"
              icon={House}
              section="home"
              selected={section === 'home'}
              tabPositions={tabPositions}
              setTabPositions={setTabPositions}
              tabIconPositions={tabIconPositions}
              setTabIconPositions={setTabIconPositions}
              onPress={() => setSection('home')}
            />
            <Tab
              title="Earnings"
              icon={WalletCards}
              section="earnings"
              selected={section === 'earnings'}
              tabPositions={tabPositions}
              setTabPositions={setTabPositions}
              tabIconPositions={tabIconPositions}
              setTabIconPositions={setTabIconPositions}
              onPress={() => setSection('earnings')}
            />
            <Tab
              title="Inbox"
              icon={Inbox}
              section="inbox"
              selected={section === 'inbox'}
              tabPositions={tabPositions}
              setTabPositions={setTabPositions}
              tabIconPositions={tabIconPositions}
              setTabIconPositions={setTabIconPositions}
              onPress={() => setSection('inbox')}
            />
            <Tab
              title="Menu"
              icon={MenuIcon}
              section="menu"
              selected={section === 'menu'}
              tabPositions={tabPositions}
              setTabPositions={setTabPositions}
              tabIconPositions={tabIconPositions}
              setTabIconPositions={setTabIconPositions}
              onPress={() => {
                setMenuScreen('menu');
                setSection('menu');
              }}
            />
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

function RideDetails({ ride }: { ride: DriverRide }) {
  return (
    <View style={styles.rideDetails}>
      <Text style={styles.bodyText}>Pickup · {ride.pickup.label} — {ride.pickup.address}</Text>
      <Text style={styles.bodyText}>Dropoff · {ride.dropoff.label} — {ride.dropoff.address}</Text>
      <Text style={styles.smallStrong}>
        {ride.distanceKm.toFixed(2)} km · {Math.round(ride.estimatedDurationMinutes)} min · {money(ride.estimatedFare)}
      </Text>
      {ride.isRental ? (
        <Text style={styles.smallMuted}>
          {ride.rentalPackageHours} Hour rental · package fare with independent distance and time overage.
        </Text>
      ) : null}
      <Text style={styles.smallMuted}>Payment · Cash · {titleCase(ride.paymentStatus)}</Text>
    </View>
  );
}

function RequestCard({
  request,
  now,
  working,
  onAccept,
  onReject,
}: {
  request: DriverRideRequest;
  now: number;
  working: boolean;
  onAccept: () => void;
  onReject: () => void;
}) {
  const secondsRemaining = Math.max(0, Math.ceil((new Date(request.expiresAt).getTime() - now) / 1000));
  return (
    <View style={styles.card}>
      <View style={styles.requestTop}>
        <Text style={styles.cardEyebrow}>
          NEW REQUEST{secondsRemaining >= 0 ? ` · ${secondsRemaining}s` : ''}
        </Text>
        <Text style={styles.requestFare}>{money(request.estimatedFare)}</Text>
      </View>
      <Text style={styles.bodyText}>Pickup · {request.pickup.label} — {request.pickup.address}</Text>
      <Text style={styles.bodyText}>Dropoff · {request.dropoff.label} — {request.dropoff.address}</Text>
      <Text style={styles.smallStrong}>
        {request.isRental ? `${request.rentalPackageHours} Hour rental · ${request.serviceTypeName} · ` : ''}
        {request.distanceKm.toFixed(2)} km · {Math.round(request.estimatedDurationMinutes)} min · Cash
      </Text>
      <View style={styles.buttonRow}>
        <View style={styles.flex}>
          <Button
            title={working ? 'Working…' : 'Accept'}
            disabled={working || (secondsRemaining === 0 && now > 0)}
            onPress={onAccept}
          />
        </View>
        <View style={styles.flex}>
          <Button title="Reject" secondary disabled={working} onPress={onReject} />
        </View>
      </View>
    </View>
  );
}

async function openGoogleMapsNavigation(destination: {
  label: string;
  address: string;
  latitude: number;
  longitude: number;
}) {
  if (
    !Number.isFinite(destination.latitude) ||
    !Number.isFinite(destination.longitude) ||
    destination.latitude < -90 ||
    destination.latitude > 90 ||
    destination.longitude < -180 ||
    destination.longitude > 180 ||
    (destination.latitude === 0 && destination.longitude === 0)
  ) {
    Alert.alert('Navigation unavailable', 'This ride has invalid destination coordinates.');
    return;
  }
  const coordinates = `${destination.latitude.toFixed(6)},${destination.longitude.toFixed(6)}`;
  const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(coordinates)}&travelmode=driving&dir_action=navigate`;
  try {
    const supported = await Linking.canOpenURL(url);
    if (supported) {
      await Linking.openURL(url);
      return;
    }
    await Linking.openURL(url);
  } catch {
    Alert.alert(
      'Could not open navigation',
      'Google Maps could not be opened. Check the app or try again.',
    );
  }
}

function RideCard({ ride }: { ride: DriverRide }) {
  return (
    <View style={styles.card}>
      <View style={styles.requestTop}>
        <Text style={styles.cardTitle}>{titleCase(ride.status)}</Text>
        <Text style={styles.smallStrong}>{money(ride.estimatedFare)}</Text>
      </View>
      <RideDetails ride={ride} />
      {activeRideStatuses.has(ride.status) ? (
        <View style={styles.buttonRow}>
          <View style={styles.flex}>
            <Button
              title="Navigate to Pickup"
              secondary={ride.status === 'TRIP_STARTED'}
              onPress={() => void openGoogleMapsNavigation(ride.pickup)}
            />
          </View>
          {['TRIP_STARTED', 'DRIVER_ARRIVED'].includes(ride.status) ? (
            <View style={styles.flex}>
              <Button
                title="Navigate to Destination"
                onPress={() => void openGoogleMapsNavigation(ride.dropoff)}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      <Text style={styles.smallMuted}>
        {ride.completedAt ? `Completed ${new Date(ride.completedAt).toLocaleString()}` : `Requested ${new Date(ride.createdAt).toLocaleString()}`}
      </Text>
    </View>
  );
}

function NotificationCard({
  notification,
  onPress,
}: {
  notification: DriverNotification;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.notification, !notification.isRead && styles.unreadNotification]}>
      <View style={styles.flex}>
        <Text style={styles.smallStrong}>{notification.title}</Text>
        <Text style={styles.bodyText}>{notification.body}</Text>
      </View>
      {!notification.isRead ? <Text style={styles.linkText}>Mark read</Text> : null}
    </Pressable>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.mutedText}>{text}</Text>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.smallMuted}>{label}</Text>
      <Text style={styles.smallStrong}>{value}</Text>
    </View>
  );
}

function Tab({
  title,
  icon: IconComponent,
  section,
  selected,
  tabPositions,
  setTabPositions,
  tabIconPositions,
  setTabIconPositions,
  onPress,
}: {
  title: string;
  icon: LucideIcon;
  section: AppSection;
  selected: boolean;
  tabPositions: Partial<Record<AppSection, { x: number; y: number; width: number; height: number }>>;
  setTabPositions: Dispatch<
    SetStateAction<
      Partial<Record<AppSection, { x: number; y: number; width: number; height: number }>>
    >
  >;
  tabIconPositions: Partial<Record<AppSection, { x: number; y: number; width: number; height: number }>>;
  setTabIconPositions: Dispatch<
    SetStateAction<
      Partial<Record<AppSection, { x: number; y: number; width: number; height: number }>>
    >
  >;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      nativeID={`pilot-tab-${section}`}
      onPress={onPress}
      onLayout={(event) => {
        const { x, y, width, height } = event.nativeEvent.layout;
        const previous = tabPositions[section];
        if (
          previous?.x === x &&
          previous.y === y &&
          previous.width === width &&
          previous.height === height
        ) {
          return;
        }
        setTabPositions((current) => ({ ...current, [section]: { x, y, width, height } }));
      }}
      style={styles.tab}
    >
      <View
        nativeID={`pilot-tab-icon-${section}`}
        onLayout={(event) => {
          const { x, y, width, height } = event.nativeEvent.layout;
          const previous = tabIconPositions[section];
          if (
            previous?.x === x &&
            previous.y === y &&
            previous.width === width &&
            previous.height === height
          ) {
            return;
          }
          setTabIconPositions((current) => ({ ...current, [section]: { x, y, width, height } }));
        }}
        style={[styles.tabIcon, selected && styles.selectedTabIcon]}
      >
        <IconComponent
          color={selected ? '#FFFFFF' : '#666666'}
          size={20}
          strokeWidth={selected ? 2 : 1.7}
        />
      </View>
      <Text style={[styles.tabText, selected && styles.selectedTabText]}>{title}</Text>
    </Pressable>
  );
}

const COLORS = {
  background: '#F5F6F2',
  surface: '#FFFFFF',
  ink: '#10120E',
  muted: '#687064',
  border: '#E2E6DE',
  accent: '#A8D900',
  danger: '#A6332A',
  good: '#27724A',
  pending: '#80621E',
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  homeScroll: { flex: 1 },
  homeStage: { flex: 1, width: '100%', backgroundColor: '#E5E7E2', overflow: 'hidden' },
  homeMapContainer: { flex: 1, width: '100%', backgroundColor: '#E5E7E2' },
  fullMap: { ...StyleSheet.absoluteFill, left: 0, right: 0, bottom: 0, top: 0 },
  earningsPill: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    height: 38,
    minWidth: 112,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 8,
    backgroundColor: '#000000',
  },
  rupeeSymbol: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  earningsDigital: {
    color: '#FFFFFF',
    fontSize: 20,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
  },
  bottomSheet: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 88,
    height: 178,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D4D7D0',
  },
  sheetHandleArea: { height: 16, alignItems: 'center', justifyContent: 'center' },
  dutyButton: {
    position: 'absolute',
    left: 18,
    top: 24,
    height: 54,
    width: 132,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 27,
  },
  dutyOn: { backgroundColor: '#22A447' },
  dutyOff: { backgroundColor: '#D84A3A' },
  dutyButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  gpsButton: {
    position: 'absolute',
    right: 18,
    top: 24,
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 27,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C8CDD4',
  },
  gpsIcon: { color: '#4285F4', fontSize: 30, lineHeight: 34 },
  sheetStatus: { position: 'absolute', left: 18, right: 18, top: 88, height: 58 },
  sheetTitle: { color: '#10120E', fontSize: 18, fontWeight: '900' },
  searchingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 },
  searchingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22A447' },
  searchingText: { color: '#687064', fontSize: 13, fontWeight: '700' },
  sheetContent: { position: 'absolute', left: 18, right: 18, top: 146, bottom: 10 },
  centered: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  authContent: { flexGrow: 1, justifyContent: 'center', padding: 20, paddingTop: 32, paddingBottom: 32 },
  content: { paddingHorizontal: 24, paddingTop: 18, paddingBottom: 36, gap: 14 },
  header: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    backgroundColor: '#000000',
  },
  brandWrap: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandLogo: { width: 108, height: 24 },
  headerAction: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: 20,
    backgroundColor: 'transparent',
    marginLeft: 8,
  },
  brand: { color: COLORS.ink, fontSize: 24, fontWeight: '900', letterSpacing: 4 },
  brandName: { color: COLORS.ink, fontSize: 16, fontWeight: '900', letterSpacing: 1.2 },
  authLogo: { width: 220, height: 96, alignSelf: 'center', marginBottom: 10 },
  headerSubtitle: { color: COLORS.muted, fontSize: 10, fontWeight: '800', letterSpacing: 2 },
  screenTitle: { color: COLORS.ink, fontSize: 23, fontWeight: '800', marginTop: 8 },
  welcomeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 2 },
  mutedText: { color: COLORS.muted, fontSize: 14, lineHeight: 20, marginTop: 6 },
  bodyText: { color: COLORS.ink, fontSize: 14, lineHeight: 20, marginTop: 6 },
  smallMuted: { color: COLORS.muted, fontSize: 12, lineHeight: 17, marginTop: 8 },
  smallStrong: { color: COLORS.ink, fontSize: 13, fontWeight: '700', marginTop: 8 },
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  cardTitle: { color: COLORS.ink, fontSize: 17, fontWeight: '800' },
  cardEyebrow: { color: COLORS.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.1 },
  statusPill: { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7 },
  onlinePill: { backgroundColor: '#E5F4C5' },
  offlinePill: { backgroundColor: '#ECEEE9' },
  statusText: { color: COLORS.ink, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  button: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  secondaryButton: { backgroundColor: '#EFF1EB', borderWidth: 1, borderColor: COLORS.border },
  disabledButton: { opacity: 0.48 },
  buttonText: { color: COLORS.ink, fontSize: 15, fontWeight: '800' },
  secondaryButtonText: { color: COLORS.ink },
  field: { gap: 6, marginTop: 10 },
  vehicleTypeOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  vehicleTypeOption: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  vehicleTypeOptionSelected: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  vehicleTypeOptionText: { color: COLORS.ink, fontSize: 12, fontWeight: '700' },
  vehicleTypeOptionTextSelected: { color: COLORS.surface },
  fieldLabel: { color: COLORS.ink, fontSize: 13, fontWeight: '700' },
  input: {
    height: 48,
    color: COLORS.ink,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  errorBanner: {
    color: COLORS.danger,
    backgroundColor: '#FCEBE8',
    borderRadius: 10,
    padding: 12,
    lineHeight: 19,
  },
  noticeBanner: {
    color: COLORS.ink,
    backgroundColor: '#EDF5D8',
    borderRadius: 10,
    padding: 12,
    lineHeight: 19,
  },
  devCode: { color: COLORS.pending, backgroundColor: '#F8F1D9', padding: 10, borderRadius: 8, marginTop: 10 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  sectionTitle: { color: COLORS.ink, fontSize: 17, fontWeight: '800', marginTop: 4 },
  linkText: { color: COLORS.good, fontSize: 13, fontWeight: '800' },
  emptyState: { backgroundColor: '#ECEFE8', borderRadius: 12, padding: 16, minHeight: 62, justifyContent: 'center' },
  rideDetails: { gap: 2, marginVertical: 4 },
  requestTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  requestFare: { color: COLORS.ink, fontSize: 18, fontWeight: '900' },
  buttonRow: { flexDirection: 'row', gap: 10, marginTop: 2 },
  documentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  goodText: { color: COLORS.good },
  pendingText: { color: COLORS.pending },
  earningsAmount: { color: COLORS.ink, fontSize: 30, fontWeight: '900', marginVertical: 6 },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginVertical: 8 },
  stat: { minWidth: '28%', flexGrow: 1 },
  notification: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  unreadNotification: { borderLeftWidth: 4, borderLeftColor: COLORS.accent },
  filterModalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  filterPanel: {
    width: '100%',
    maxWidth: 430,
    maxHeight: '82%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: COLORS.surface,
    paddingBottom: 18,
  },
  filterHeader: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  filterTitle: { color: COLORS.ink, fontSize: 18, fontWeight: '800' },
  filterClose: { color: COLORS.ink, fontSize: 14, fontWeight: '700' },
  filterCloseButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: COLORS.border },
  filterContent: { padding: 18, paddingBottom: 28, gap: 10 },
  filterSwitchRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filterLabel: { color: COLORS.ink, fontSize: 15, fontWeight: '700' },
  filterSectionTitle: { marginTop: 12, color: COLORS.ink, fontSize: 15, fontWeight: '800' },
  filterSearch: {
    height: 46,
    marginTop: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    color: COLORS.ink,
  },
  filterSearchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filterSearchInput: { flex: 1, height: 46, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, color: COLORS.ink },
  filterSearchButton: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: COLORS.border },
  regionDraftCard: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 10, gap: 8 },
  regionChip: { alignSelf: 'flex-start', borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 10, paddingVertical: 6 },
  regionChipText: { color: COLORS.ink, fontSize: 12, fontWeight: '700' },
  smallBlackButton: { height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#000000' },
  smallBlackButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  manualDrawingCard: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 10, gap: 8 },
  manualDrawingTitle: { color: COLORS.ink, fontSize: 13, fontWeight: '800' },
  manualDrawingCopy: { color: COLORS.muted, fontSize: 12, lineHeight: 17 },
  manualDrawingActions: { flexDirection: 'row', gap: 8 },
  manualDrawingSecondary: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: COLORS.border },
  manualDrawingSecondaryText: { color: COLORS.ink, fontSize: 12, fontWeight: '700' },
  manualDrawingPrimary: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#000000' },
  manualDrawingPrimaryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  savedCard: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, padding: 10 },
  savedCardSelected: { borderWidth: 2, borderColor: '#000000' },
  selectionControl: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1.5, borderColor: COLORS.ink },
  selectionControlActive: { backgroundColor: '#16A34A', borderColor: '#16A34A' },
  selectionTick: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  savedCardCopy: { flex: 1, gap: 2 },
  savedCardName: { color: COLORS.ink, fontSize: 13, fontWeight: '800' },
  savedRegionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  savedCardX: { color: COLORS.ink, fontSize: 18, lineHeight: 20, paddingHorizontal: 4 },
  deleteButton: { paddingHorizontal: 8, paddingVertical: 6 },
  deleteButtonText: { color: '#B00020', fontSize: 11, fontWeight: '800' },
  regionRemoveRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  regionRemoveButton: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 7 },
  regionRemoveText: { color: COLORS.ink, fontSize: 12, fontWeight: '700' },
  filterResult: { gap: 3, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 10 },
  filterResultName: { color: COLORS.ink, fontSize: 13, fontWeight: '700' },
  filterMuted: { color: COLORS.muted, fontSize: 12, lineHeight: 17 },
  targetingIndicator: { borderWidth: 2, borderColor: '#D32F2F', borderRadius: 12, backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 9, gap: 2 },
  targetingHeading: { color: '#111111', fontSize: 12, fontWeight: '900' },
  targetingText: { color: '#111111', fontSize: 13, fontWeight: '400' },
  filterSaveButton: { height: 48, marginTop: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#000000' },
  filterSaveText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  filterSuccessPopup: { position: 'absolute', alignSelf: 'center', bottom: 96, width: '78%', maxWidth: 300, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.78)', paddingHorizontal: 14, paddingVertical: 10, zIndex: 100 },
  filterSuccessText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  tabPositioner: {
    position: 'absolute',
    right: 16,
    bottom: 0,
    left: 16,
    zIndex: 20,
    alignItems: 'center',
  },
  tabBar: {
    width: '100%',
    maxWidth: 390,
    minHeight: 72,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 40,
    backgroundColor: 'rgba(255,255,255,0.025)',
  },
  tabBlur: {
    ...StyleSheet.absoluteFill,
    zIndex: 0,
  },
  tabs: {
    width: '100%',
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 8,
  },
  movingIndicator: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 42,
    height: 34,
    borderRadius: 18,
    backgroundColor: '#000000',
  },
  tab: { flex: 1, minWidth: 0, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabIcon: { width: 42, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: 'transparent' },
  selectedTabIcon: { backgroundColor: 'transparent' },
  tabText: { color: '#666666', fontSize: 10, fontWeight: '500' },
  selectedTabText: { color: '#000000', fontWeight: '700' },
  signOut: { padding: 8 },
});
