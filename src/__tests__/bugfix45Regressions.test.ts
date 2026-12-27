describe('45-bug audit regressions (Customer App)', () => {
  it('P1 #14 #15 #16 #17 #18 & P2 #32 #33 #36: static contract invariants hold', () => {
    const fs = require('fs');
    const path = require('path');

    const paySrc = fs.readFileSync(
      path.join(__dirname, '../screens/booking/PaymentScreen.tsx'),
      'utf8',
    );
    expect(paySrc).toContain("'checked_in'");
    expect(paySrc).toContain("'completed'");
    expect(paySrc).toContain('payLockRef.current ||');
    expect(paySrc).toContain('const freshBooking = await bookingApi.getBooking(bookingId)');
    expect(paySrc).toContain('hasInvalidDueAt');

    const tipSrc = fs.readFileSync(
      path.join(__dirname, '../screens/session/TipGratuityScreen.tsx'),
      'utf8',
    );
    expect(tipSrc).toContain('tipPayLockRef');
    expect(tipSrc).toContain('parsedCustomTip <= 0');
    expect(tipSrc).toContain('PAYMENT_TEST_MODE');

    const locSrc = fs.readFileSync(
      path.join(__dirname, '../screens/booking/LocationSelectionScreen.tsx'),
      'utf8',
    );
    expect(locSrc).toContain('autocompleteSeqRef');
    expect(locSrc).toContain('unsupportedRawCity');
    expect(locSrc).toContain('quotaFallback &&');

    const addMoneySrc = fs.readFileSync(
      path.join(__dirname, '../screens/wallet/AddMoneyScreen.tsx'),
      'utf8',
    );
    expect(addMoneySrc).toContain('PAYMENT_TEST_MODE ?');
    expect(addMoneySrc).toContain('proceedText: { fontSize: 16, fontWeight: \'bold\', color: _tc.onPrimary }');

    const mapCardSrc = fs.readFileSync(
      path.join(__dirname, '../components/map/LiveBookingMapCard.tsx'),
      'utf8',
    );
    expect(mapCardSrc).toContain('!(c.latitude === 0 && c.longitude === 0)');
    expect(mapCardSrc).not.toMatch(/<MapView[\s\S]*?region=\{/);
  });
});
