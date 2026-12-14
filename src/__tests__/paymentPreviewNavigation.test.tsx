import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { SessionPreviewModal } from '../screens/booking/testMode/SessionPreviewModal';
import * as liveSessions from '../services/api/session.api';
import * as reviews from '../services/api/reviews.api';
import * as bookings from '../services/api/booking.api';
import { ActiveSessionScreen } from '../screens/session/ActiveSessionScreen';
import '../i18n';

const flush = () => new Promise<void>(resolve => setImmediate(resolve));

it('runs beta check-in, session end and review without live writes', async () => {
  const spies = [
    jest.spyOn(bookings, 'getBooking'), jest.spyOn(liveSessions, 'getSessionForBooking'),
    jest.spyOn(liveSessions, 'getSessionById'), jest.spyOn(liveSessions, 'checkIn'),
    jest.spyOn(liveSessions, 'getCurrentSession'), jest.spyOn(liveSessions, 'endSession'),
    jest.spyOn(liveSessions, 'extendSession'), jest.spyOn(reviews, 'createReview'),
  ];
  let tree!: renderer.ReactTestRenderer;
  try {
    await act(async () => {
      tree = renderer.create(<SessionPreviewModal close={jest.fn()} booking={{
        id: 'ordinary-booking', companionId: 'ordinary-companion', activity: 'Coffee',
        date: '2026-12-14', time: '10:00', duration: 1, status: 'accepted', venue: 'Cafe',
      }} />);
      await flush();
    });
    const button = tree.root.findAll(el => el.props.accessibilityRole === 'button' &&
      typeof el.props.onPress === 'function' && /check.in/i.test(String(el.props.accessibilityLabel)))[0];
    expect(button).toBeDefined();
    await act(async () => { await button.props.onPress(); await flush(); });
    const code = tree.root.findAll(el => typeof el.props.children === 'string' &&
      /^\d$/.test(el.props.children) && typeof el.type === 'string').map(el => el.props.children).join('');
    expect(code).toMatch(/^\d{4}$/);
    const input = tree.root.findByType(TextInput);
    await act(async () => { input.props.onChangeText(code); });
    const start = tree.root.findAll(el => el.props.accessibilityLabel === 'Start test session' && el.props.onPress)[0];
    await act(async () => { start.props.onPress(); await flush(); });
    expect(tree.root.findAllByType(ActiveSessionScreen)).toHaveLength(1);
    async function press(label: string) {
      const action = tree.root.findAll(el => el.props.accessibilityLabel === label && el.props.onPress)[0];
      expect(action).toBeDefined();
      await act(async () => { await action.props.onPress(); await flush(); });
    }
    await press('End Early');
    expect(JSON.stringify(tree.toJSON())).toContain('End this test only');
    await press('Confirm & End Session');
    await press('Rate & Review Companion');
    await press('Review');
    await press('Finish test review');
    expect(JSON.stringify(tree.toJSON())).toContain('Test complete');
    spies.forEach(spy => expect(spy).not.toHaveBeenCalled());
  } finally {
    if (tree) await act(async () => tree.unmount());
    jest.restoreAllMocks();
  }
});
