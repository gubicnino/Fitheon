import { Platform } from 'react-native';

/** What the phone's own health store is called. */
export const HEALTH_NAME = Platform.OS === 'android' ? 'Health Connect' : 'Apple Health';
