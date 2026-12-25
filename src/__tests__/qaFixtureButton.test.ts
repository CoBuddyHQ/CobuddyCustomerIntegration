import { isQaFixtureUiEnabled } from '../components/qa/QaFixtureButton';

describe('QaFixtureButton visibility guards (Customer)', () => {
  it('stays hidden in production or non-dev release builds', () => {
    expect(isQaFixtureUiEnabled(false, 'development')).toBe(false);
    expect(isQaFixtureUiEnabled(false, 'staging')).toBe(false);
    expect(isQaFixtureUiEnabled(false, 'production')).toBe(false);
    expect(isQaFixtureUiEnabled(true, 'production')).toBe(false);
    expect(isQaFixtureUiEnabled(true, 'PRODUCTION')).toBe(false);
  });

  it('enables only in non-production dev/QA builds', () => {
    expect(isQaFixtureUiEnabled(true, 'development')).toBe(true);
    expect(isQaFixtureUiEnabled(true, 'staging')).toBe(true);
  });
});
