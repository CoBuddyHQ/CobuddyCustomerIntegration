import {
  calculateExactAge,
  normalizePhoneToE164,
  parseStrictDOB,
  validateAge,
  validateDOB,
  validateKycDocNumber,
  validateName,
  validatePhone,
} from '../utils/validation';

describe('Customer field validation audit', () => {
  it('supports Unicode Indian names and initials with dots while rejecting digits', () => {
    expect(validateName('आर्यन शर्मा')).toBe(true);
    expect(validateName('R. K. Sharma')).toBe(true);
    expect(validateName("D'Souza")).toBe(true);
    expect(validateName('A1')).toBe(false);
    expect(validateName(' ')).toBe(false);
  });

  it('normalizes and validates E.164 phone numbers without stripping +', () => {
    expect(normalizePhoneToE164('9876543210')).toBe('+919876543210');
    expect(normalizePhoneToE164('+91 98765-43210')).toBe('+919876543210');
    expect(normalizePhoneToE164('00919876543210')).toBe('+919876543210');
    expect(normalizePhoneToE164('+65 9123 4567')).toBe('+6591234567');
    expect(validatePhone('+919876543210')).toBe(true);
    expect(validatePhone('0000000000')).toBe(false);
  });

  it('validates strict DD/MM/YYYY DOB and integer ages without truncation tricks', () => {
    expect(parseStrictDOB('31/02/2000')).toBeNull();
    expect(parseStrictDOB('01abc/01/2000')).toBeNull();
    expect(validateDOB('1/1/2000')).toBe(false);
    expect(validateDOB('15/08/1995')).toBe(true);
    expect(validateAge('18abc')).toBe(false);
    expect(validateAge('18.5')).toBe(false);
    expect(validateAge(17)).toBe(false);
    expect(validateAge(18)).toBe(true);
    expect(validateAge(105)).toBe(true);
    expect(validateAge(121)).toBe(false);
    const dob = parseStrictDOB('25/12/2000')!;
    expect(calculateExactAge(dob, new Date(2026, 11, 20))).toBe(25);
    expect(calculateExactAge(dob, new Date(2026, 11, 25))).toBe(26);
  });

  it('validates synthetic KYC document formats and keeps leading zeros intact', () => {
    expect(validateKycDocNumber('AADHAAR', '0123 4567 8901')).toBeNull();
    expect(validateKycDocNumber('AADHAAR', '0123 4567 8901 2345')).toBeNull();
    expect(validateKycDocNumber('AADHAAR', '1234')).not.toBeNull();
    expect(validateKycDocNumber('PAN', 'ABCDE1234F')).toBeNull();
    expect(validateKycDocNumber('PAN', 'BAD1')).not.toBeNull();
    expect(validateKycDocNumber('DRIVING_LICENSE', 'MH-1220200012345')).toBeNull();
    expect(validateKycDocNumber('PASSPORT', 'A1234567')).toBeNull();
    expect(validateKycDocNumber('VOTER_ID', 'ABC1234567')).toBeNull();
  });
});
