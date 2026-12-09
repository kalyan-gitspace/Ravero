import { Copy, Gift, Share2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Clipboard, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { customerApi } from '../src/api/client';

export default function ReferScreen() {
  const [copied, setCopied] = useState(false);
  const [referralCode, setReferralCode] = useState('RAVERO-GUEST');

  useEffect(() => {
    let active = true;
    void customerApi.getReferralCode()
      .then((code) => {
        if (active) setReferralCode(code);
      })
      .catch(() => {
        if (active) setReferralCode('Unavailable');
      });
    return () => {
      active = false;
    };
  }, []);

  const copyCode = () => {
    Clipboard.setString(referralCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareCode = () => {
    void Share.share({
      message: `Join me on RAVERO! Book convenient auto and cab rides through the RAVERO app.\n\nMy referral code: ${referralCode}`,
    });
  };

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <PageHeader subtitle="Invite friends and family" title="Refer Friends" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.heroCard}>
          <View style={styles.iconCircle}>
            <Icon color={colors.black} icon={Gift} size={30} />
          </View>
          <Text style={styles.heroTitle}>Invite friends to RAVERO</Text>
          <Text style={styles.heroSubtitle}>
            Share RAVERO with your friends and family for convenient, reliable auto and cab rides across Hyderabad.
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Your Referral Code</Text>
        <View style={styles.codeCard}>
          <Text style={styles.codeText}>{referralCode}</Text>
          <Pressable onPress={copyCode} style={styles.copyButton}>
            <Icon color={colors.black} icon={Copy} size={16} />
            <Text style={styles.copyText}>{copied ? 'Copied!' : 'Copy'}</Text>
          </Pressable>
        </View>

        <Pressable onPress={shareCode} style={styles.shareButton}>
          <Icon color={colors.white} icon={Share2} size={18} />
          <Text style={styles.shareButtonText}>Share Referral Code</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.white,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  heroCard: {
    alignItems: 'center',
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.greyLight,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  heroTitle: {
    color: colors.black,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  heroSubtitle: {
    marginTop: spacing.xs,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  sectionTitle: {
    color: colors.black,
    fontSize: 16,
    fontWeight: '700',
  },
  codeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.white,
  },
  codeText: {
    color: colors.black,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 2,
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
    backgroundColor: colors.greyLight,
  },
  copyText: {
    color: colors.black,
    fontSize: 12,
    fontWeight: '600',
  },
  disclaimerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.greyLight,
    borderRadius: radii.md,
  },
  disclaimerText: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  shareButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.black,
    borderRadius: radii.md,
  },
  shareButtonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '600',
  },
});
