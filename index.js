/**
 * @format
 */
import 'react-native-gesture-handler';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { registerCustomerBackgroundMessageHandler } from './src/services/notifications/pushNotification.service';

// Must run at top level before AppRegistry so FCM background/quit pushes are handled.
registerCustomerBackgroundMessageHandler();

AppRegistry.registerComponent(appName, () => App);
