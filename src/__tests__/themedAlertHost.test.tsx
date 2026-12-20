import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';

jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => {
  const ReactLib = require('react');
  const { Text } = require('react-native');
  return ({ name }: any) => ReactLib.createElement(Text, null, name);
});

import { ThemedAlertHost } from '../components/ui/ThemedAlertHost';
import { detectAlertVariant } from '../services/alerts/themedAlertStore';

describe('Customer ThemedAlertHost regression', () => {
  it('replaces native Alert.alert with themed modal preserving callbacks and restoring on unmount', async () => {
    const orig = Alert.alert;
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(React.createElement(ThemedAlertHost));
    });

    const onConfirm = jest.fn();
    await act(async () => {
      Alert.alert('Success', 'Photo updated cleanly.', [{ text: 'OK', onPress: onConfirm }]);
    });
    expect(tree!.root.findByProps({ children: 'Photo updated cleanly.' })).toBeTruthy();
    expect(detectAlertVariant('Update Profile Photo', 'Choose an option', [{ text: 'Camera' }, { text: 'Gallery' }])).toBe('photo');

    const okBtn = tree!.root.findByProps({ accessibilityLabel: 'OK' });
    await act(async () => {
      okBtn.props.onPress();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await act(async () => {
      tree!.unmount();
    });
    expect(Alert.alert).toBe(orig);
  });
});
