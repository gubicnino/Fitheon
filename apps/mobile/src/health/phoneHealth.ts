// Everywhere but Android: the mock. `phoneHealth.android.ts` replaces this file there.
import type { PhoneHealth } from './phoneHealth.types';
import { mockHealth } from './useMockHealth';

export const phoneHealth: PhoneHealth = mockHealth;
