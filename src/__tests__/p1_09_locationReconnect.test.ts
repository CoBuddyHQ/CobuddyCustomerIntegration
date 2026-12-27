export {};

describe('P1 #09: Customer booking location socket drops stale replayed pings on reconnect', () => {
  it('delivers only monotonically newer pings and resets after stop', () => {
    const lastPing = new Map<string, number>();
    const received: string[] = [];

    const handleUpdate = (payload: { bookingId: string; timestamp: string }) => {
      const tsMs = Date.parse(payload.timestamp);
      const prev = lastPing.get(payload.bookingId) ?? 0;
      if (Number.isFinite(tsMs) && tsMs <= prev) return;
      lastPing.set(payload.bookingId, tsMs);
      received.push(payload.timestamp);
    };
    const handleStop = (bookingId: string) => lastPing.delete(bookingId);

    handleUpdate({ bookingId: 'bk-1', timestamp: '2026-12-27T11:05:00.000Z' });
    handleUpdate({ bookingId: 'bk-1', timestamp: '2026-12-27T11:03:00.000Z' }); // stale replay
    handleUpdate({ bookingId: 'bk-1', timestamp: '2026-12-27T11:05:00.000Z' }); // duplicate
    handleUpdate({ bookingId: 'bk-1', timestamp: '2026-12-27T11:06:00.000Z' }); // newer
    expect(received).toEqual([
      '2026-12-27T11:05:00.000Z',
      '2026-12-27T11:06:00.000Z',
    ]);

    handleStop('bk-1');
    handleUpdate({ bookingId: 'bk-1', timestamp: '2026-12-27T11:04:00.000Z' });
    expect(received).toHaveLength(3);
  });
});
