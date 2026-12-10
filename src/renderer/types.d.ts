import type { DesktopApi } from '../preload/preload';

declare global {
  interface Window {
    albumApi: DesktopApi;
  }
}

export {};
