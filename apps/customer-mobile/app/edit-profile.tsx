import { Check, CheckCircle2, KeyRound, RefreshCw, X } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { useCustomerAuth } from '../components/auth/AuthProvider';
import { ApiError } from '../src/api/client';

type Gender = 'Male' | 'Female' | 'Others';

function normalizePhoneNumber(value: string): string {
  const digits = value.replace(/[\s()-]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.length === 10) return `+91${digits}`;
  return digits.length > 10 && digits.startsWith('91') ? `+${digits}` : `+91${digits}`;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export default function EditProfileScreen() {
  const router = useRouter();
  const { customer, getProfile, updateProfile, sendPhoneChangeOtp, verifyPhoneChange } =
    useCustomerAuth();

  const [fullName, setFullName] = useState(customer?.fullName ?? '');
  const [email, setEmail] = useState(customer?.email ?? '');
  const [gender, setGender] = useState<Gender | null>((customer?.gender as Gender) ?? null);
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [verifiedPhone, setVerifiedPhone] = useState(customer?.phone ?? '');

  const [saving, setSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // OTP Verification modal state
  const [otpModalVisible, setOtpModalVisible] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [developmentOtp, setDevelopmentOtp] = useState<string | null>(null);
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const cooldownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    void getProfile()
      .then((profile) => {
        setFullName(profile.fullName ?? '');
        setEmail(profile.email ?? '');
        setGender((profile.gender as Gender) ?? null);
        setPhone(profile.phone);
        setVerifiedPhone(profile.phone);
      })
      .catch(() => {
        // Fall back to current customer in context
      });
  }, [getProfile]);

  useEffect(() => {
    if (resendCooldown > 0) {
      cooldownTimerRef.current = setInterval(() => {
        setResendCooldown((prev) => {
          if (prev <= 1) {
            if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
    };
  }, [resendCooldown]);

  const isPhoneChanged = normalizePhoneNumber(phone) !== normalizePhoneNumber(verifiedPhone);

  const startPhoneVerification = async () => {
    const normalized = normalizePhoneNumber(phone);
    if (!/^\+[1-9]\d{9,14}$/.test(normalized)) {
      setErrorMessage('Enter a valid 10-digit mobile number.');
      return;
    }
    if (normalized === normalizePhoneNumber(verifiedPhone)) {
      setErrorMessage('This number is already verified.');
      return;
    }

    setOtpSending(true);
    setErrorMessage(null);
    setOtpError(null);
    setOtpCode('');

    try {
      const result = await sendPhoneChangeOtp(normalized);
      setDevelopmentOtp(result.developmentOtp ?? null);
      setResendCooldown(60);
      setOtpModalVisible(true);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Could not send verification code. Please try again.',
      );
    } finally {
      setOtpSending(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    const normalized = normalizePhoneNumber(phone);
    setOtpSending(true);
    setOtpError(null);
    try {
      const result = await sendPhoneChangeOtp(normalized);
      setDevelopmentOtp(result.developmentOtp ?? null);
      setResendCooldown(60);
    } catch (err) {
      setOtpError(err instanceof ApiError ? err.message : 'Could not resend code. Please try again.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleConfirmOtp = async () => {
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setOtpError('Please enter the 6-digit verification code.');
      return;
    }

    const normalized = normalizePhoneNumber(phone);
    setOtpVerifying(true);
    setOtpError(null);

    try {
      const updatedProfile = await verifyPhoneChange(normalized, otpCode.trim());
      setVerifiedPhone(updatedProfile.phone);
      setPhone(updatedProfile.phone);
      setOtpModalVisible(false);
      setSuccessMessage('Mobile number verified successfully! You can now save your changes.');
    } catch (err) {
      setOtpError(err instanceof ApiError ? err.message : 'Incorrect verification code.');
    } finally {
      setOtpVerifying(false);
    }
  };

  const handleSaveChanges = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    // Validation
    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setErrorMessage('Full name is required and must be at least 2 characters.');
      return;
    }

    const trimmedEmail = email.trim();
    if (trimmedEmail.length > 0 && !isValidEmail(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (isPhoneChanged) {
      setErrorMessage('Please verify your new phone number before saving profile changes.');
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        fullName: trimmedName,
        email: trimmedEmail.length > 0 ? trimmedEmail : null,
        gender: gender ?? null,
      });
      setSuccessMessage('Profile changes saved successfully!');
      setTimeout(() => {
        router.back();
      }, 1200);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Could not save profile changes. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <PageHeader subtitle="Personal details & mobile verification" title="Edit profile" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardContainer}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {successMessage ? (
            <View style={styles.successBanner}>
              <Icon color="#008000" icon={CheckCircle2} size={18} />
              <Text style={styles.successText}>{successMessage}</Text>
            </View>
          ) : null}

          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Full Name */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              Full name <Text style={styles.requiredMark}>*</Text>
            </Text>
            <TextInput
              accessibilityLabel="Full name"
              autoCapitalize="words"
              onChangeText={(val) => {
                setFullName(val);
                setErrorMessage(null);
              }}
              placeholder="Enter your full name"
              placeholderTextColor={colors.textSecondary}
              style={styles.input}
              value={fullName}
            />
          </View>

          {/* Email */}
          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.fieldLabel}>Email</Text>
              <Text style={styles.optionalBadge}>Optional</Text>
            </View>
            <TextInput
              accessibilityLabel="Email"
              autoCapitalize="none"
              keyboardType="email-address"
              onChangeText={(val) => {
                setEmail(val);
                setErrorMessage(null);
              }}
              placeholder="e.g. name@example.com"
              placeholderTextColor={colors.textSecondary}
              style={styles.input}
              value={email}
            />
          </View>

          {/* Gender */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Gender</Text>
            <View style={styles.genderRow}>
              {(['Male', 'Female', 'Others'] as Gender[]).map((option) => {
                const selected = gender === option;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    key={option}
                    onPress={() => setGender(option)}
                    style={[styles.genderPill, selected && styles.genderPillSelected]}
                  >
                    {selected ? <Icon color={colors.white} icon={Check} size={15} /> : null}
                    <Text
                      style={[styles.genderText, selected && styles.genderTextSelected]}
                    >
                      {option}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Phone Number */}
          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.fieldLabel}>
                Phone number <Text style={styles.requiredMark}>*</Text>
              </Text>
              {!isPhoneChanged ? (
                <View style={styles.verifiedRow}>
                  <Icon color="#008000" icon={CheckCircle2} size={14} />
                  <Text style={styles.verifiedText}>Mobile number verified</Text>
                </View>
              ) : null}
            </View>
            <View style={styles.phoneInputRow}>
              <TextInput
                accessibilityLabel="Phone number"
                keyboardType="phone-pad"
                onChangeText={(val) => {
                  setPhone(val);
                  setErrorMessage(null);
                }}
                placeholder="+919876543210"
                placeholderTextColor={colors.textSecondary}
                style={[styles.input, styles.phoneInput]}
                value={phone}
              />
              {isPhoneChanged ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={otpSending}
                  onPress={() => void startPhoneVerification()}
                  style={styles.verifyButton}
                >
                  {otpSending ? (
                    <ActivityIndicator color={colors.white} size="small" />
                  ) : (
                    <Text style={styles.verifyButtonText}>Verify phone number</Text>
                  )}
                </Pressable>
              ) : null}
            </View>
            {isPhoneChanged ? (
              <Text style={styles.phoneHint}>
                Phone number changed. OTP verification is required before saving your profile.
              </Text>
            ) : null}
          </View>

          {/* Save Button */}
          <Pressable
            accessibilityRole="button"
            disabled={saving || isPhoneChanged}
            onPress={() => void handleSaveChanges()}
            style={[styles.saveButton, (saving || isPhoneChanged) && styles.disabledButton]}
          >
            {saving ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.saveButtonText}>Save changes</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* OTP Verification Modal */}
      <Modal
        animationType="slide"
        onRequestClose={() => setOtpModalVisible(false)}
        transparent
        visible={otpModalVisible}
      >
        <View style={styles.modalScrim}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderCopy}>
                <Text style={styles.modalTitle}>Verify Mobile Number</Text>
                <Text style={styles.modalSubtitle}>
                  Enter the 6-digit code for {normalizePhoneNumber(phone)}
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Close OTP verification"
                onPress={() => setOtpModalVisible(false)}
                style={styles.modalClose}
              >
                <Icon color={colors.textSecondary} icon={X} size={18} />
              </Pressable>
            </View>

            {/* Development OTP Banner */}
            {developmentOtp ? (
              <View style={styles.devOtpBanner}>
                <Icon color={colors.black} icon={KeyRound} size={18} />
                <View style={styles.devOtpCopy}>
                  <Text style={styles.devOtpLabel}>Temporary development OTP:</Text>
                  <Text style={styles.devOtpCode}>{developmentOtp}</Text>
                  <Text style={styles.devOtpSub}>
                    Development-only testing code. In production, SMS delivery is used.
                  </Text>
                </View>
              </View>
            ) : null}

            {otpError ? <Text style={styles.otpErrorText}>{otpError}</Text> : null}

            <Text style={styles.otpInputLabel}>Enter 6-digit OTP</Text>
            <TextInput
              accessibilityLabel="6-digit OTP"
              autoFocus
              keyboardType="number-pad"
              maxLength={6}
              onChangeText={setOtpCode}
              placeholder="000000"
              placeholderTextColor={colors.textSecondary}
              style={styles.otpInput}
              value={otpCode}
            />

            <View style={styles.otpActions}>
              <Pressable
                disabled={resendCooldown > 0 || otpSending}
                onPress={() => void handleResendOtp()}
                style={styles.resendButton}
              >
                <Icon color={colors.textSecondary} icon={RefreshCw} size={14} />
                <Text style={styles.resendText}>
                  {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
                </Text>
              </Pressable>

              <Pressable
                disabled={otpVerifying || otpCode.trim().length !== 6}
                onPress={() => void handleConfirmOtp()}
                style={[
                  styles.confirmOtpButton,
                  (otpVerifying || otpCode.trim().length !== 6) && styles.disabledButton,
                ]}
              >
                {otpVerifying ? (
                  <ActivityIndicator color={colors.white} size="small" />
                ) : (
                  <Text style={styles.confirmOtpText}>Verify & Update</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.white,
  },
  keyboardContainer: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: '#E8F5E9',
    borderWidth: 1,
    borderColor: '#C8E6C9',
  },
  successText: {
    flex: 1,
    color: '#1B5E20',
    fontSize: 13,
    fontWeight: '600',
  },
  errorBanner: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: '#FDECEC',
    borderWidth: 1,
    borderColor: '#F9D0D0',
  },
  errorText: {
    color: '#B00020',
    fontSize: 13,
    lineHeight: 18,
  },
  fieldGroup: {
    gap: spacing.xs,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  fieldLabel: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  requiredMark: {
    color: '#B00020',
  },
  optionalBadge: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  verifiedText: {
    color: '#008000',
    fontSize: 11,
    fontWeight: '600',
  },
  input: {
    minHeight: 50,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.greyLight,
    color: colors.black,
    fontSize: 15,
  },
  genderRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: 4,
  },
  genderPill: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.white,
  },
  genderPillSelected: {
    borderColor: colors.black,
    backgroundColor: colors.black,
  },
  genderText: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
  },
  genderTextSelected: {
    color: colors.white,
  },
  phoneInputRow: {
    gap: spacing.sm,
  },
  phoneInput: {
    flex: 1,
  },
  verifyButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    backgroundColor: colors.black,
    borderRadius: radii.md,
  },
  verifyButtonText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  phoneHint: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  saveButton: {
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.black,
    borderRadius: radii.md,
    marginTop: spacing.md,
  },
  disabledButton: {
    opacity: 0.5,
  },
  saveButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  modalScrim: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalContent: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.lg * 2,
    borderTopRightRadius: radii.lg * 2,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  modalHeaderCopy: {
    flex: 1,
  },
  modalTitle: {
    color: colors.black,
    fontSize: 18,
    fontWeight: '700',
  },
  modalSubtitle: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 12,
  },
  modalClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.greyLight,
  },
  devOtpBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.greyLight,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  devOtpCopy: {
    flex: 1,
  },
  devOtpLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  devOtpCode: {
    color: colors.black,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 4,
    marginVertical: 2,
  },
  devOtpSub: {
    color: colors.textSecondary,
    fontSize: 10,
    lineHeight: 14,
  },
  otpErrorText: {
    color: '#B00020',
    fontSize: 12,
  },
  otpInputLabel: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
  },
  otpInput: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.black,
    borderRadius: radii.md,
    textAlign: 'center',
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 8,
    backgroundColor: colors.white,
    color: colors.black,
  },
  otpActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  resendButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: spacing.sm,
  },
  resendText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  confirmOtpButton: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.black,
    borderRadius: radii.md,
  },
  confirmOtpText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
});
