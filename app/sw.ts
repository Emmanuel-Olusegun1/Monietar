/// <reference lib="webworker" />
import { Serwist, NetworkFirst, ExpirationPlugin } from 'serwist';

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: Array<{ url: string; revision: string | null }>
}

export const manifest = self.__SW_MANIFEST = self.__SW_MANIFEST || [];

const serwist = new Serwist({
  precacheEntries: manifest,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      matcher: ({ request, url }) => request.mode === 'navigate'
        && url.origin === self.location.origin
        && /^\/dashboard(?:\/(?:overview|sales|transactions|inventory))?\/?$/.test(url.pathname),
      handler: new NetworkFirst({
        cacheName: 'monietar-dashboard-shell-v1',
        networkTimeoutSeconds: 3,
        plugins: [new ExpirationPlugin({ maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 30 })],
      }),
    },
  ],
});

serwist.addEventListeners();
