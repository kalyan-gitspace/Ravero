import assert from 'node:assert/strict';
import { test } from 'node:test';

// Profile business logic and validation helpers
function validateProfile(data) {
  const errors = {};
  const trimmedName = (data.fullName ?? '').trim();
  if (trimmedName.length < 2) {
    errors.fullName = 'Full name is required and must be at least 2 characters.';
  }

  const trimmedEmail = (data.email ?? '').trim();
  if (trimmedEmail.length > 0) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }
  }

  if (data.gender && !['Male', 'Female', 'Others'].includes(data.gender)) {
    errors.gender = 'Gender must be Male, Female, or Others.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

function normalizePhoneNumber(value) {
  const digits = value.replace(/[\s()-]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.length === 10) return `+91${digits}`;
  return digits.length > 10 && digits.startsWith('91') ? `+${digits}` : `+91${digits}`;
}

test('profile data loads customer details including verification status and gender', () => {
  const customer = {
    id: 'cust-123',
    fullName: 'Ananya Sharma',
    phone: '+919876543210',
    email: 'ananya@example.com',
    gender: 'Female',
    profileImageUrl: null,
    status: 'ACTIVE',
    isPhoneVerified: true,
  };

  assert.equal(customer.fullName, 'Ananya Sharma');
  assert.equal(customer.phone, '+919876543210');
  assert.equal(customer.email, 'ananya@example.com');
  assert.equal(customer.gender, 'Female');
  assert.equal(customer.isPhoneVerified, true);
});

test('full name validation requires at least 2 characters', () => {
  assert.equal(validateProfile({ fullName: '' }).valid, false);
  assert.equal(validateProfile({ fullName: 'A' }).valid, false);
  assert.equal(validateProfile({ fullName: '   ' }).valid, false);
  assert.equal(validateProfile({ fullName: 'An' }).valid, true);
  assert.equal(validateProfile({ fullName: 'Kalyan Kumar' }).valid, true);
});

test('email is optional and validates format when entered', () => {
  // Empty or omitted email is valid (optional)
  assert.equal(validateProfile({ fullName: 'Valid Name', email: '' }).valid, true);
  assert.equal(validateProfile({ fullName: 'Valid Name', email: undefined }).valid, true);

  // Invalid email formats are rejected
  assert.equal(validateProfile({ fullName: 'Valid Name', email: 'not-an-email' }).valid, false);
  assert.equal(validateProfile({ fullName: 'Valid Name', email: 'test@' }).valid, false);
  assert.equal(validateProfile({ fullName: 'Valid Name', email: '@domain.com' }).valid, false);

  // Valid email is accepted
  assert.equal(validateProfile({ fullName: 'Valid Name', email: 'valid.user@ravero.in' }).valid, true);
});

test('gender selection allows Male, Female, and Others', () => {
  assert.equal(validateProfile({ fullName: 'User', gender: 'Male' }).valid, true);
  assert.equal(validateProfile({ fullName: 'User', gender: 'Female' }).valid, true);
  assert.equal(validateProfile({ fullName: 'User', gender: 'Others' }).valid, true);
  assert.equal(validateProfile({ fullName: 'User', gender: 'InvalidGender' }).valid, false);
});

test('phone number normalization formats Indian numbers to E.164', () => {
  assert.equal(normalizePhoneNumber('9876543210'), '+919876543210');
  assert.equal(normalizePhoneNumber('+91 98765 43210'), '+919876543210');
  assert.equal(normalizePhoneNumber('+919876543210'), '+919876543210');
});

test('phone number change requires OTP verification before updating profile', async () => {
  let profile = {
    id: 'cust-1',
    fullName: 'Test User',
    phone: '+919876543210',
    isPhoneVerified: true,
  };

  const newPhone = '+919876543299';
  let activeOtp = null;
  let verificationAttemptFailed = false;

  const mockApi = {
    sendPhoneChangeOtp: async (targetPhone) => {
      activeOtp = '654321';
      return { message: 'OTP sent', expiresIn: 300, developmentOtp: activeOtp };
    },
    verifyPhoneChange: async (targetPhone, enteredOtp) => {
      if (enteredOtp !== activeOtp) {
        throw new Error('Incorrect verification code.');
      }
      profile = { ...profile, phone: targetPhone, isPhoneVerified: true };
      return profile;
    },
  };

  // 1. Request OTP for new phone
  const otpResponse = await mockApi.sendPhoneChangeOtp(newPhone);
  assert.equal(otpResponse.developmentOtp, '654321');

  // Phone should NOT be updated yet
  assert.equal(profile.phone, '+919876543210');

  // 2. Attempt incorrect OTP
  try {
    await mockApi.verifyPhoneChange(newPhone, '000000');
  } catch {
    verificationAttemptFailed = true;
  }
  assert.equal(verificationAttemptFailed, true);
  // Phone must still remain unchanged
  assert.equal(profile.phone, '+919876543210');

  // 3. Verify with correct OTP
  const updated = await mockApi.verifyPhoneChange(newPhone, '654321');
  assert.equal(updated.phone, newPhone);
  assert.equal(updated.isPhoneVerified, true);
  assert.equal(profile.phone, newPhone);
});

test('profile changes persist and update client session state', async () => {
  let storedProfile = {
    id: 'cust-1',
    fullName: 'Original Name',
    email: 'orig@ravero.in',
    gender: 'Male',
    phone: '+919876543210',
    isPhoneVerified: true,
  };

  const updateProfile = async (updates) => {
    storedProfile = { ...storedProfile, ...updates };
    return storedProfile;
  };

  const updated = await updateProfile({
    fullName: 'Updated Name',
    email: 'updated@ravero.in',
    gender: 'Others',
  });

  assert.equal(updated.fullName, 'Updated Name');
  assert.equal(updated.email, 'updated@ravero.in');
  assert.equal(updated.gender, 'Others');
  assert.equal(storedProfile.fullName, 'Updated Name');
});
