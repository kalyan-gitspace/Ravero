import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  ImagePlus,
  ShieldCheck,
} from 'lucide-react-native';
import { driverApi, DriverApiError } from '../src/api/client';
import type {
  DriverVerificationApplication,
  VerificationFileField,
  VerificationSection,
} from '../src/api/types';

type VehicleCode = 'BIKE' | 'SCOOTY' | 'AUTO' | 'CAR';
type FuelType = 'FUEL' | 'EV';

const vehicleGroups: {
  category: string;
  vehicles: { code: VehicleCode; name: string; image: number }[];
}[] = [
  {
    category: 'Two-wheeler',
    vehicles: [
      { code: 'BIKE', name: 'Bike', image: require('../assets/vehicles/bike.jpeg') },
      { code: 'SCOOTY', name: 'Scooty', image: require('../assets/vehicles/scooty.png') },
    ],
  },
  {
    category: 'Three-wheeler',
    vehicles: [{ code: 'AUTO', name: 'Auto Rickshaw', image: require('../assets/vehicles/auto.jpeg') }],
  },
  {
    category: 'Four-wheeler',
    vehicles: [{ code: 'CAR', name: 'Car', image: require('../assets/vehicles/cab.jpeg') }],
  },
];

const documentSections: {
  key: VerificationSection;
  title: string;
  required: VerificationFileField[];
  labels: string[];
  icon: typeof Camera;
}[] = [
  { key: 'selfie', title: 'Selfie', required: ['selfie'], labels: ['Selfie'], icon: Camera },
  {
    key: 'aadhaar',
    title: 'Aadhaar Card',
    required: ['aadhaar_front', 'aadhaar_back'],
    labels: ['Front side', 'Back side'],
    icon: ShieldCheck,
  },
  {
    key: 'driving_licence',
    title: 'Driving Licence',
    required: ['licence_front', 'licence_back'],
    labels: ['Front side', 'Back side'],
    icon: ShieldCheck,
  },
  {
    key: 'vehicle_rc',
    title: 'Vehicle RC',
    required: ['rc_front', 'rc_back'],
    labels: ['Front side', 'Back side'],
    icon: ShieldCheck,
  },
  {
    key: 'vehicle_photos',
    title: 'Vehicle Photos',
    required: ['vehicle_front', 'vehicle_back'],
    labels: ['Front of vehicle', 'Back of vehicle'],
    icon: ImagePlus,
  },
];

const sectionStatusFields: Record<VerificationSection, keyof DriverVerificationApplication> = {
  selfie: 'selfieStatus',
  aadhaar: 'aadhaarStatus',
  driving_licence: 'licenceStatus',
  vehicle_rc: 'vehicleRcStatus',
  vehicle_photos: 'vehiclePhotosStatus',
};

interface PilotVerifyAccountScreenProps {
  onBack: () => void;
  onCompleted: () => void;
}

function messageFrom(error: unknown): string {
  if (error instanceof DriverApiError) return error.message;
  return error instanceof Error ? error.message : 'Could not complete verification. Please try again.';
}

function SelectionMark({ selected }: { selected: boolean }) {
  return (
    <View style={[styles.selectionMark, selected && styles.selectionMarkActive]}>
      {selected ? <Check color="#FFFFFF" size={14} strokeWidth={3} /> : null}
    </View>
  );
}

export function PilotVerifyAccountScreen({
  onBack,
  onCompleted,
}: PilotVerifyAccountScreenProps) {
  const [step, setStep] = useState<'vehicle' | 'documents' | 'complete'>('vehicle');
  const [selectedVehicle, setSelectedVehicle] = useState<VehicleCode | null>(null);
  const [fuelType, setFuelType] = useState<FuelType | null>(null);
  const [application, setApplication] = useState<DriverVerificationApplication | null>(null);
  const [images, setImages] = useState<Partial<Record<VerificationFileField, string>>>({});
  const [loadingApplication, setLoadingApplication] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const existing = await driverApi.getVerificationApplication();
        if (!active || !existing) return;
        setApplication(existing);
        setFuelType(existing.fuelType);
        const code = existing.serviceTypeCode === 'CAB_ECO_NON_AC'
          ? 'CAR'
          : existing.serviceTypeCode as VehicleCode;
        if (['BIKE', 'SCOOTY', 'AUTO', 'CAR'].includes(code)) setSelectedVehicle(code);
        if (existing.status !== 'DRAFT') setStep('documents');
        const restoredImages: Partial<Record<VerificationFileField, string>> = {};
        for (const file of existing.files) {
          const stored = await driverApi.getVerificationFile(file.field);
          if (active && stored) restoredImages[file.field] = `data:${stored.contentType};base64,${stored.base64}`;
        }
        if (active) setImages(restoredImages);
      } catch (loadError) {
        if (active) setError(messageFrom(loadError));
      } finally {
        if (active) setLoadingApplication(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const selectedVehicleName = useMemo(
    () => vehicleGroups.flatMap((group) => group.vehicles).find((vehicle) => vehicle.code === selectedVehicle)?.name,
    [selectedVehicle],
  );

  const continueToDocuments = async () => {
    if (!selectedVehicle || !fuelType) return;
    setBusy('selection');
    setError(null);
    try {
      const saved = await driverApi.saveVerificationSelection(selectedVehicle, fuelType);
      setApplication(saved);
      setStep('documents');
    } catch (saveError) {
      setError(messageFrom(saveError));
    } finally {
      setBusy(null);
    }
  };

  const chooseImage = async (field: VerificationFileField, useCamera: boolean) => {
    setError(null);
    setBusy(field);
    try {
      if (useCamera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new Error('Camera permission is needed to capture a selfie.');
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: true,
        base64: true,
        quality: 0.65,
        ...(field === 'selfie' ? { aspect: [1, 1] as [number, number] } : {}),
      };
      const result = useCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset?.base64) throw new Error('The selected image could not be read. Choose another image.');
      if (asset.base64.length * 0.75 > 2 * 1024 * 1024) {
        throw new Error('Choose an image smaller than 2 MB.');
      }
      const contentType = asset.mimeType ?? 'image/jpeg';
      await driverApi.uploadVerificationFile(field, contentType, asset.base64);
      setImages((current) => ({ ...current, [field]: `data:${contentType};base64,${asset.base64}` }));
      setApplication((current) => current
        ? { ...current, [sectionStatusFields[documentSections.find((section) => section.required.includes(field))!.key]]: 'NOT_SUBMITTED' }
        : current);
    } catch (pickError) {
      setError(messageFrom(pickError));
    } finally {
      setBusy(null);
    }
  };

  const submitSection = async (section: VerificationSection) => {
    const config = documentSections.find((item) => item.key === section);
    if (!config || !config.required.every((field) => images[field])) return;
    setError(null);
    setBusy(section);
    try {
      await driverApi.submitVerificationSection(section);
      setApplication((current) => current
        ? { ...current, [sectionStatusFields[section]]: 'SUBMITTED' }
        : current);
    } catch (submitError) {
      setError(messageFrom(submitError));
    } finally {
      setBusy(null);
    }
  };

  const submitApplication = async () => {
    if (!application) return;
    setError(null);
    setBusy('application');
    try {
      const result = await driverApi.submitVerificationApplication();
      setApplication((current) => current
        ? { ...current, status: result.status, submittedAt: result.submittedAt }
        : current);
      setStep('complete');
    } catch (submitError) {
      setError(messageFrom(submitError));
    } finally {
      setBusy(null);
    }
  };

  const replaceImage = (field: VerificationFileField) => {
    void chooseImage(field, false);
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Pressable accessibilityRole="button" onPress={step === 'vehicle' ? onBack : () => setStep('vehicle')} style={styles.backButton}>
        <ArrowLeft color="#111111" size={20} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>
      {step === 'vehicle' ? (
        <>
          <Text style={styles.title}>Verify account</Text>
          <Text style={styles.intro}>Choose a vehicle and fuel type to begin your verification.</Text>
          {vehicleGroups.map((group) => (
            <View key={group.category} style={styles.group}>
              <Text style={styles.groupTitle}>{group.category}</Text>
              <View style={styles.vehicleGrid}>
                {group.vehicles.map((vehicle) => {
                  const selected = selectedVehicle === vehicle.code;
                  return (
                    <Pressable
                      key={vehicle.code}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => setSelectedVehicle(vehicle.code)}
                      style={[styles.vehicleTile, selected && styles.vehicleTileSelected]}
                    >
                      <View style={styles.vehicleLogoWrap}>
                        <Image source={vehicle.image} resizeMode="contain" style={styles.vehicleLogo} />
                      </View>
                      <Text style={[styles.vehicleName, selected && styles.vehicleNameSelected]}>{vehicle.name}</Text>
                      <SelectionMark selected={selected} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
          {selectedVehicle ? (
            <View style={styles.fuelPanel}>
              <Text style={styles.groupTitle}>Choose fuel type</Text>
              <View style={styles.fuelOptions}>
                {(['FUEL', 'EV'] as const).map((fuel) => (
                  <Pressable
                    key={fuel}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: fuelType === fuel }}
                    onPress={() => setFuelType(fuel)}
                    style={[styles.fuelOption, fuelType === fuel && styles.fuelOptionSelected]}
                  >
                    <SelectionMark selected={fuelType === fuel} />
                    <Text style={styles.fuelLabel}>{fuel === 'FUEL' ? 'Fuel' : 'EV'}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={!selectedVehicle || !fuelType || Boolean(busy)}
            onPress={() => void continueToDocuments()}
            style={[styles.primaryButton, (!selectedVehicle || !fuelType || Boolean(busy)) && styles.disabledButton]}
          >
            <Text style={styles.primaryButtonText}>{busy === 'selection' ? 'Saving…' : 'Continue to verification'}</Text>
            <ChevronRight color="#FFFFFF" size={19} />
          </Pressable>
        </>
      ) : step === 'documents' ? (
        <>
          <Text style={styles.title}>Documents & photos</Text>
          <Text style={styles.intro}>
            {selectedVehicleName || application?.vehicleCategory.name || 'Selected vehicle'} · {fuelType || application?.fuelType || 'Fuel'}
          </Text>
          {loadingApplication ? <ActivityIndicator color="#111111" /> : null}
          {application?.status !== 'DRAFT' ? (
            <View style={styles.pendingBanner}>
              <ShieldCheck color="#236B45" size={18} />
              <Text style={styles.pendingText}>Submitted · Pending review</Text>
            </View>
          ) : null}
          {documentSections.map((section) => {
            const Icon = section.icon;
            const status = application?.[sectionStatusFields[section.key]] ?? 'NOT_SUBMITTED';
            const submitted = status === 'SUBMITTED';
            const sectionReady = section.required.every((field) => Boolean(images[field]));
            return (
              <View key={section.key} style={styles.documentCard}>
                <View style={styles.documentHeading}>
                  <View style={styles.sectionIcon}><Icon color="#111111" size={18} /></View>
                  <View style={styles.documentHeadingCopy}>
                    <Text style={styles.documentTitle}>{section.title}</Text>
                    <Text style={[styles.documentStatus, submitted && styles.documentStatusSubmitted]}>
                      {submitted ? 'Submitted · Pending review' : sectionReady ? 'Ready to submit' : 'Not uploaded'}
                    </Text>
                  </View>
                </View>
                <View style={section.required.length === 1 ? styles.singleImageRow : styles.imageRow}>
                  {section.required.map((field, index) => {
                    const imageUri = images[field];
                    return (
                      <Pressable
                        key={field}
                        accessibilityRole="button"
                        disabled={application?.status !== 'DRAFT' || Boolean(busy)}
                        onPress={() => replaceImage(field)}
                        style={[styles.imageSlot, section.required.length === 1 && styles.singleImageSlot]}
                      >
                        {imageUri ? (
                          <Image source={{ uri: imageUri }} resizeMode="cover" style={styles.previewImage} />
                        ) : (
                          <>
                            <ImagePlus color="#777777" size={22} />
                            <Text style={styles.imagePlaceholder}>Add image</Text>
                          </>
                        )}
                        <Text style={styles.imageLabel}>{section.labels[index]}</Text>
                        {busy === field ? <ActivityIndicator style={styles.imageLoading} color="#111111" /> : null}
                      </Pressable>
                    );
                  })}
                </View>
                {section.key === 'selfie' && application?.status === 'DRAFT' ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={Boolean(busy)}
                    onPress={() => void chooseImage('selfie', true)}
                    style={styles.cameraButton}
                  >
                    <Camera color="#111111" size={17} />
                    <Text style={styles.cameraButtonText}>Take selfie</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={!sectionReady || submitted || application?.status !== 'DRAFT' || Boolean(busy)}
                  onPress={() => void submitSection(section.key)}
                  style={[
                    styles.sectionSubmitButton,
                    (!sectionReady || submitted || application?.status !== 'DRAFT' || Boolean(busy)) && styles.disabledButton,
                  ]}
                >
                  <Text style={styles.sectionSubmitText}>{submitted ? 'Submitted' : busy === section.key ? 'Submitting…' : `Submit ${section.title}`}</Text>
                </Pressable>
              </View>
            );
          })}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {application?.status === 'DRAFT' ? (
            <Pressable
              accessibilityRole="button"
              disabled={!documentSections.every((section) => application[sectionStatusFields[section.key]] === 'SUBMITTED') || Boolean(busy)}
              onPress={() => void submitApplication()}
              style={[
                styles.primaryButton,
                (!documentSections.every((section) => application[sectionStatusFields[section.key]] === 'SUBMITTED') || Boolean(busy)) && styles.disabledButton,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                {busy === 'application' ? 'Submitting application…' : 'Submit for verification review'}
              </Text>
              <ChevronRight color="#FFFFFF" size={19} />
            </Pressable>
          ) : (
            <Text style={styles.reviewNote}>Your documents are securely stored and awaiting authorised review.</Text>
          )}
        </>
      ) : (
        <View style={styles.completePanel}>
          <View style={styles.completeIcon}><Check color="#FFFFFF" size={28} strokeWidth={3} /></View>
          <Text style={styles.title}>Application submitted</Text>
          <Text style={styles.completeCopy}>Your documents are pending review. You’ll see your status here once an authorised reviewer completes verification.</Text>
          <Pressable accessibilityRole="button" onPress={onCompleted} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Back to Menu</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

export async function pickProfilePhoto(): Promise<{ contentType: string; base64: string } | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    base64: true,
    quality: 0.65,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset?.base64) throw new Error('The selected image could not be read. Choose another image.');
  if (asset.base64.length * 0.75 > 2 * 1024 * 1024) throw new Error('Choose a photo smaller than 2 MB.');
  return { contentType: asset.mimeType ?? 'image/jpeg', base64: asset.base64 };
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 36, gap: 14 },
  backButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 34 },
  backText: { color: '#111111', fontSize: 13, fontWeight: '700' },
  title: { color: '#10120E', fontSize: 23, fontWeight: '800' },
  intro: { marginTop: -7, color: '#687064', fontSize: 13, lineHeight: 19 },
  group: { gap: 9, marginTop: 3 },
  groupTitle: { color: '#10120E', fontSize: 15, fontWeight: '800' },
  vehicleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  vehicleTile: {
    width: '48%',
    minHeight: 121,
    flexGrow: 1,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E6DE',
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
  },
  vehicleTileSelected: { borderColor: '#111111', borderWidth: 2 },
  vehicleLogoWrap: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 14,
    backgroundColor: '#F3F4F1',
  },
  vehicleLogo: { width: '100%', height: '100%' },
  vehicleName: { color: '#242622', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  vehicleNameSelected: { color: '#111111' },
  selectionMark: {
    width: 21,
    height: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#B9BDB6',
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
  },
  selectionMarkActive: { backgroundColor: '#111111', borderColor: '#111111' },
  fuelPanel: { gap: 10, padding: 14, borderRadius: 14, backgroundColor: '#F4F5F2' },
  fuelOptions: { flexDirection: 'row', gap: 10 },
  fuelOption: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#E2E6DE',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
  },
  fuelOptionSelected: { borderColor: '#111111' },
  fuelLabel: { color: '#111111', fontSize: 14, fontWeight: '700' },
  primaryButton: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#111111',
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  disabledButton: { opacity: 0.42 },
  error: { padding: 11, borderRadius: 10, backgroundColor: '#FCEBE8', color: '#A6332A', fontSize: 13 },
  pendingBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 11, backgroundColor: '#E8F4EB' },
  pendingText: { color: '#236B45', fontSize: 13, fontWeight: '700' },
  documentCard: { gap: 11, padding: 13, borderRadius: 14, borderWidth: 1, borderColor: '#E2E6DE', backgroundColor: '#FFFFFF' },
  documentHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: '#F1F2EF' },
  documentHeadingCopy: { flex: 1 },
  documentTitle: { color: '#111111', fontSize: 14, fontWeight: '800' },
  documentStatus: { marginTop: 3, color: '#777777', fontSize: 11, fontWeight: '600' },
  documentStatusSubmitted: { color: '#236B45' },
  imageRow: { flexDirection: 'row', gap: 9 },
  singleImageRow: { alignItems: 'center' },
  imageSlot: {
    position: 'relative',
    flex: 1,
    minHeight: 112,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#C8CDD4',
    borderRadius: 11,
    backgroundColor: '#F8F9F7',
  },
  singleImageSlot: { width: '58%', flex: 0, minHeight: 150 },
  previewImage: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  imagePlaceholder: { color: '#777777', fontSize: 11, fontWeight: '600' },
  imageLabel: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
    paddingVertical: 5,
    color: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.65)',
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  imageLoading: { position: 'absolute', top: 8, right: 8 },
  cameraButton: { alignSelf: 'flex-start', minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, borderRadius: 9, backgroundColor: '#F1F2EF' },
  cameraButtonText: { color: '#111111', fontSize: 12, fontWeight: '700' },
  sectionSubmitButton: { minHeight: 41, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#111111' },
  sectionSubmitText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  reviewNote: { color: '#687064', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  completePanel: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 14, paddingVertical: 60 },
  completeIcon: { width: 62, height: 62, alignItems: 'center', justifyContent: 'center', borderRadius: 31, backgroundColor: '#236B45' },
  completeCopy: { color: '#687064', fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
