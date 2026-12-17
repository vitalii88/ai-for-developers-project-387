import { cleanup, configure } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { client } from './src/client/client.gen.ts';

// A zone west of UTC catches a page that uses the local zone, for a time and for a date (UTC midnight is the day before)
process.env.TZ = 'America/Los_Angeles';

// CI runs the linters beside the tests, and on a starved CPU a submit and its re-render outlast the default 1000 ms
configure({ asyncUtilTimeout: 4000 });

// Testing Library cleans up by itself only when Vitest globals are on; they are off here
afterEach(cleanup);

// Node cannot build a Request from a relative URL
client.setConfig({ baseUrl: 'http://localhost' });
// A test that sets no response fails instead of reusing the last one
beforeEach(() => {
  client.setConfig({ fetch: () => Promise.reject(new Error('this test set no fetch response')) });
});

// jsdom lacks these browser APIs and Mantine needs them (https://mantine.dev/guides/vitest/)
const { getComputedStyle } = window;
window.getComputedStyle = (elt) => getComputedStyle(elt);
window.HTMLElement.prototype.scrollIntoView = () => {};

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

if (!document.fonts) {
  Object.defineProperty(document, 'fonts', {
    writable: true,
    value: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
  });
}

// jsdom lacks it and ScrollRestoration calls it on every navigation
window.scrollTo = () => {};

class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

window.ResizeObserver = ResizeObserver;
