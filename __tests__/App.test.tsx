/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
jest.mock('../src/navigation/RootNavigator', () => ({ RootNavigator: () => null }));
jest.mock('../src/components/system/GitHubUpdatePrompt', () => ({ GitHubUpdatePrompt: () => null }));
jest.mock('../src/services/api/discovery.api', () => {
  const actual = jest.requireActual('../src/services/api/discovery.api');
  return {
    ...actual,
    syncRemoteConfigAndMasterData: jest.fn(async () => ({})),
  };
});
import App from '../App';

test('renders correctly', async () => {
  let renderer: any;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<App />);
  });
  await ReactTestRenderer.act(async () => {
    renderer.unmount();
  });
}, 30000);

