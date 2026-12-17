import { createDebugLogger } from '../../shared/debug';
import { storageCache } from './storage';

export const debugLog = createDebugLogger(() => !!storageCache.settings.setting_debug);
