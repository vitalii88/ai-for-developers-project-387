import { createHash } from 'node:crypto'
import { defineConfig } from '@playwright/test'

// Not 8080 and 5173, so it runs next to mise run dev; the offset gives each worktree its own ports
const offset = createHash('sha256').update(import.meta.dirname).digest().readUInt32BE(0) % 900
const API_PORT = 18080 + offset
const WEB_PORT = 15173 + offset
// Set by mise run e2e-deployed: the specs run against the deployed service, with no local servers
const deployed = process.env.E2E_BASE_URL

// hk stops a step with SIGKILL, and the servers run in their own process group: they stop when stdin, Playwright's pipe, closes
const tiedToRun = (command: string) =>
  // Holding Playwright's output pipes, the watcher would hide a server that exits by itself
  `exec 3<&0; { cat <&3; kill 0; } >/dev/null 2>&1 & ${command}`

export default defineConfig({
  testDir: './e2e',
  // One server and one database: bookings of any type conflict, so tests must not run side by side
  workers: 1,
  reporter: 'list',
  use: { baseURL: deployed ?? `http://localhost:${WEB_PORT}` },
  webServer: deployed ? undefined : [
    {
      name: 'api',
      cwd: '../backend',
      // The binary runs in a new temp dir, so its data/ starts empty; the trap removes the dir on shutdown
      command: tiedToRun(`dir=$(mktemp -d) && trap 'rm -rf "$dir"' EXIT TERM && go build -o "$dir/server" . && (cd "$dir" && exec ./server)`),
      env: { PORT: String(API_PORT) },
      url: `http://127.0.0.1:${API_PORT}/api/event-types`,
      reuseExistingServer: false,
      // A cold build compiles the SQLite driver, which takes a while
      timeout: 300_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    },
    {
      name: 'web',
      command: tiedToRun(`npx --no -- vite --port ${WEB_PORT} --strictPort`),
      env: { API_PROXY: `http://127.0.0.1:${API_PORT}` },
      url: `http://localhost:${WEB_PORT}/`,
      reuseExistingServer: false,
    },
  ],
})
