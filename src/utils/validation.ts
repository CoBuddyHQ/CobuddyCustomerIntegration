import { isValidPhoneNumber } from 'libphonenumber-js';

export const ValidationRules = {
  // Matches exactly 6 digits (OTP)
  OTP: /^[0-9]{6}$/,

  // Standard email validation
  EMAIL: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,

  // Unicode-aware name validation: letters (any script), marks, spaces, hyphens, apostrophes, periods
  NAME: /^[\p{L}\p{M}\s'.-]{2,100}$/u,
};

export const validatePhone = (phone: string): boolean => {
  if (!phone) return false;
  const compact = phone.trim().replace(/[\s().-]/g, '');
  const clean = compact.replace(/\D/g, '');
  // Basic fallback for 10-digit Indian numbers if no country code provided
  if (clean.length === 10 && !compact.startsWith('+') && /^[6-9]/.test(clean)) return true;
  try {
    return isValidPhoneNumber(compact.startsWith('00') ? `+${compact.slice(2)}` : compact);
  } catch {
    return false;
  }
};

export const normalizePhoneToE164 = (phone: string): string => {
  if (!phone) return '';
  let compact = phone.trim().replace(/[\s().-]/g, '');
  if (compact.startsWith('00')) compact = `+${compact.slice(2)}`;
  if (compact.startsWith('+')) {
    return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : '';
  }
  if (/^[6-9]\d{9}$/.test(compact)) return `+91${compact}`;
  if (/^91[6-9]\d{9}$/.test(compact)) return `+${compact}`;
  return '';
};

export const validateOTP = (otp: string): boolean => {
  return ValidationRules.OTP.test(otp.trim());
};

export const validateEmail = (email: string): boolean => {
  if (!email) return true; // Optional field in some places
  return ValidationRules.EMAIL.test(email.trim());
};

export const validateEmailRequired = (email: string): boolean => {
  const trimmed = email.trim();
  return trimmed.length > 0 && trimmed.length <= 254 && ValidationRules.EMAIL.test(trimmed);
};

export const validateName = (name: string): boolean => {
  const trimmed = name.trim();
  return trimmed.length >= 2 && trimmed.length <= 100 && ValidationRules.NAME.test(trimmed);
};

export const calculateExactAge = (dob: Date, today: Date = new Date()): number => {
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age;
};

export const parseStrictDOB = (dobInput: string): Date | null => {
  const trimmed = dobInput.trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const dob = new Date(year, month - 1, day);
  if (dob.getFullYear() !== year || dob.getMonth() !== month - 1 || dob.getDate() !== day) {
    return null;
  }
  return dob;
};

export const validateAge = (ageInput: string | number): boolean => {
  const raw = typeof ageInput === 'number' ? String(ageInput) : ageInput.trim();
  if (!/^\d{1,3}$/.test(raw)) return false;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 18 && parsed <= 120;
};

export const validateDOB = (dobInput: string): boolean => {
  const dob = parseStrictDOB(dobInput);
  if (!dob) return false;
  const age = calculateExactAge(dob);
  return age >= 18 && age <= 120;
};

export type CustomerDocType = 'AADHAAR' | 'PAN' | 'DRIVING_LICENSE' | 'DL' | 'PASSPORT' | 'VOTER_ID';

/**
 * Format validation only — NEVER treated as identity verification.
 * Preserves leading zeros on Aadhaar/VID strings.
 */
export const validateKycDocNumber = (docType: CustomerDocType, value: string): string | null => {
  const trimmed = value.trim();
  if (!trimmed) return 'Document number is required.';
  if (docType === 'AADHAAR') {
    const clean = trimmed.replace(/[\s-]/g, '');
    if (!/^\d{12}$/.test(clean) && !/^\d{16}$/.test(clean)) {
      return 'Enter a valid 12-digit Aadhaar number or 16-digit VID.';
    }
    return null;
  }
  if (docType === 'PAN') {
    const clean = trimmed.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(clean)) {
      return 'Enter a valid 10-character PAN (e.g. ABCDE1234F).';
    }
    return null;
  }
  if (docType === 'DRIVING_LICENSE' || docType === 'DL') {
    const clean = trimmed.replace(/[\s-]/g, '').toUpperCase();
    if (!/^[A-Z0-9]{8,20}$/.test(clean)) {
      return 'Enter a valid Driving Licence number (8–20 letters or digits).';
    }
    return null;
  }
  if (docType === 'PASSPORT') {
    const clean = trimmed.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z][0-9]{7}$/.test(clean)) {
      return 'Enter a valid 8-character Indian Passport number (e.g. A1234567).';
    }
    return null;
  }
  const clean = trimmed.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z]{3}[0-9]{7}$/.test(clean) && !/^[A-Z0-9]{10,16}$/.test(clean)) {
    return 'Enter a valid Voter ID (EPIC) number (e.g. ABC1234567).';
  }
  return null;
};

