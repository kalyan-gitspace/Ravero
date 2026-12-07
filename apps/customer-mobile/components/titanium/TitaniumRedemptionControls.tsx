import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, Sparkles } from 'lucide-react-native';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../Icon';

interface TitaniumRedemptionControlsProps {
  availablePoints: number | null;
  balanceError?: string | null;
  appliedPoints: number;
  variant: 'dialog' | 'wallet';
  onConfirm: (points: number) => number | void | Promise<number | void>;
  onCancel: () => void;
  onRemove: () => void;
}

export function TitaniumRedemptionControls({
  availablePoints,
  balanceError = null,
  appliedPoints,
  variant,
  onConfirm,
  onCancel,
  onRemove,
}: TitaniumRedemptionControlsProps) {
  const [pointsMode, setPointsMode] = useState<'all' | 'custom' | null>(
    appliedPoints > 0 ? 'custom' : null,
  );
  const [customPoints, setCustomPoints] = useState(
    appliedPoints > 0 ? String(appliedPoints) : '',
  );
  const [showExistingDiscountWarning, setShowExistingDiscountWarning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const confirmationInFlight = useRef(false);
  const isWallet = variant === 'wallet';

  const points = pointsMode === 'all'
    ? availablePoints ?? 0
    : pointsMode === 'custom' && /^[1-9]\d*$/.test(customPoints)
      ? Number(customPoints)
      : 0;
  const invalidCustom = pointsMode === 'custom' &&
    customPoints !== '' &&
    (!Number.isSafeInteger(points) || points <= 0);
  const exceedsBalance = pointsMode === 'custom' &&
    points > 0 &&
    availablePoints !== null &&
    points > availablePoints;
  const confirmDisabled =
    availablePoints === null ||
    balanceError !== null ||
    appliedPoints > 0 ||
    confirming ||
    (pointsMode === 'all'
      ? !Number.isSafeInteger(points) || points <= 0
      : pointsMode !== 'custom' ||
        !Number.isSafeInteger(points) ||
        points <= 0 ||
        points > availablePoints);

  const resetDraft = () => {
    setPointsMode(appliedPoints > 0 ? 'custom' : null);
    setCustomPoints(appliedPoints > 0 ? String(appliedPoints) : '');
  };

  const handleCancel = () => {
    setShowExistingDiscountWarning(false);
    resetDraft();
    onCancel();
  };

  const handleRemove = () => {
    setShowExistingDiscountWarning(false);
    setPointsMode(null);
    setCustomPoints('');
    onRemove();
  };

  return (
    <View style={[styles.content, isWallet && styles.walletContent]}>
      {isWallet ? (
        <Text style={styles.walletHeading}>Titanium Points discount</Text>
      ) : (
        <>
          <View style={styles.titleRow}>
            <View style={styles.titaniumLogo}>
              <Icon color={colors.white} icon={Sparkles} size={19} />
            </View>
            <Text style={styles.title}>Titanium Points</Text>
          </View>
          <Text style={styles.balance}>
            Available Titanium Points: {availablePoints ?? 'Loading…'}
          </Text>
        </>
      )}
      {balanceError ? (
        <Text accessibilityRole="alert" style={styles.warning}>{balanceError}</Text>
      ) : null}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: pointsMode === 'all' }}
        onPress={() => {
          setConfirmError(null);
          if (appliedPoints > 0) {
            setShowExistingDiscountWarning(true);
            return;
          }
          setShowExistingDiscountWarning(false);
          setPointsMode((current) => current === 'all' ? null : 'all');
          setCustomPoints('');
        }}
        style={styles.checkboxRow}
      >
        <View style={[styles.checkbox, pointsMode === 'all' && styles.checkboxSelected]}>
          {pointsMode === 'all' ? <Icon color={colors.white} icon={Check} size={15} /> : null}
        </View>
        <Text style={styles.checkboxText}>
          Use all my available {availablePoints ?? '—'} Ti points
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setConfirmError(null);
          setShowExistingDiscountWarning(false);
          if (pointsMode !== 'custom') {
            setCustomPoints('');
            setPointsMode('custom');
          }
        }}
        style={styles.customHeading}
      >
        <Text style={styles.checkboxText}>Enter custom Ti points for discount</Text>
      </Pressable>
      <TextInput
        accessibilityLabel="Custom Titanium Points"
        keyboardType="number-pad"
        editable={pointsMode !== 'all'}
        onFocus={() => {
          setConfirmError(null);
          setShowExistingDiscountWarning(appliedPoints > 0);
          setPointsMode('custom');
        }}
        value={customPoints}
        onChangeText={(value) => {
          if (!/^\d*$/.test(value)) return;
          setConfirmError(null);
          setPointsMode('custom');
          setCustomPoints(value);
        }}
        placeholder="Custom points"
        style={[styles.input, pointsMode !== 'custom' && styles.inputDisabled]}
      />
      {invalidCustom ? (
        <Text style={styles.warning}>Enter positive whole Ti points only.</Text>
      ) : null}
      {exceedsBalance ? (
        <Text style={styles.warning}>
          You cannot enter more points than your available balance.
        </Text>
      ) : null}
      {appliedPoints > 0 && showExistingDiscountWarning ? (
        <Text style={styles.warning}>
          Remove the existing discount before applying a different amount.
        </Text>
      ) : null}
      {confirmError ? (
        <Text accessibilityRole="alert" style={styles.warning}>{confirmError}</Text>
      ) : null}
      {points > 0 ? (
        <Text style={styles.conversion}>
          {points} Ti pt{points === 1 ? '' : 's'} = ₹{(points * 0.5).toFixed(2)}
        </Text>
      ) : null}
      <View style={[styles.actions, isWallet && styles.walletActions]}>
        {appliedPoints > 0 ? (
          <Pressable
            accessibilityRole="button"
            onPress={handleRemove}
            style={styles.removeButton}
          >
            <Text style={styles.removeText}>Remove discount</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" onPress={handleCancel} style={styles.cancelButton}>
          <Text>Cancel</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: confirmDisabled }}
          disabled={confirmDisabled}
          onPress={() => {
            if (confirmationInFlight.current || confirmDisabled) return;
            confirmationInFlight.current = true;
            setConfirming(true);
            setConfirmError(null);
            void Promise.resolve()
              .then(() => onConfirm(points))
              .then((applied) => {
                const confirmedPoints =
                  typeof applied === 'number' && Number.isSafeInteger(applied) && applied > 0
                    ? applied
                    : points;
                setPointsMode('custom');
                setCustomPoints(String(confirmedPoints));
              })
              .catch((error: unknown) => {
                setConfirmError(
                  error instanceof Error ? error.message : 'Could not apply Titanium Points.',
                );
              })
              .finally(() => {
                confirmationInFlight.current = false;
                setConfirming(false);
              });
          }}
          style={[styles.confirmButton, confirmDisabled && styles.confirmDisabled]}
        >
          <Text style={styles.confirmText}>{confirming ? 'Applying…' : 'Confirm'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.sm,
  },
  walletContent: {
    marginTop: spacing.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  walletHeading: {
    color: colors.black,
    fontSize: 15,
    fontWeight: '700',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  titaniumLogo: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: colors.black,
  },
  title: { color: colors.black, fontSize: 18, fontWeight: '700' },
  balance: { color: colors.textSecondary, fontSize: 12 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  checkbox: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
  },
  checkboxSelected: { borderColor: colors.black, backgroundColor: colors.black },
  checkboxText: { flex: 1, color: colors.black, fontSize: 12 },
  customHeading: { marginTop: spacing.xs },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    color: colors.black,
  },
  inputDisabled: { backgroundColor: colors.greyLight, opacity: 0.6 },
  warning: { color: '#A32222', fontSize: 11 },
  conversion: { color: colors.black, fontSize: 12, fontWeight: '700' },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  walletActions: { flexWrap: 'wrap' },
  cancelButton: {
    minWidth: 78,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 'auto',
  },
  removeText: { color: '#A32222', fontSize: 12, fontWeight: '600' },
  confirmButton: {
    minWidth: 98,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.black,
  },
  confirmDisabled: { opacity: 0.4 },
  confirmText: { color: colors.white, fontWeight: '700' },
});
