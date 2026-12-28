// Globals the web app reaches for, typed for `tsc` (see jsconfig.json).
import type * as core from '@tauri-apps/api/core';
import type * as event from '@tauri-apps/api/event';

declare global {
  interface Window {
    /** Present inside the Tauri app (`withGlobalTauri`). */
    __TAURI__?: { core: typeof core; event: typeof event };
    /** The vendored library, once Today has loaded it. */
    Astronomy?: any;
    /** Older Safari. */
    webkitAudioContext?: typeof AudioContext;
  }
  interface Navigator {
    /** Safari's Audio Session API. */
    audioSession?: { type: string };
    /** Approximate memory in GB (Chromium). */
    deviceMemory?: number;
  }
}
