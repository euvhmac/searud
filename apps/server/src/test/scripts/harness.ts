import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe } from 'vitest';

// Helpers to test the shell scripts of the deploy (`.github/scripts/live-gate.sh` and
// `smoke-test.sh`, spec 7.5). The scripts run for real, as child processes of `bash`, against
//   - a fake HTTP server on 127.0.0.1 that plays the service (and records what it was asked), and
//   - a fake `gcloud` at the start of the PATH, a script that prints the image or the URL of the
//     service according to the `--format` it is given (the only thing the scripts ask of gcloud).
// They need `bash`, `curl` and `jq` (the ubuntu runner has all three). In CI a missing one FAILS the
// tests; on a machine without them (Windows without jq, say) the tests are skipped with a warning,
// the same rule as the database tests (spec 1.6): "skipped" must never turn into a green build.

/** The root of the repository: the scripts are run from there, as the workflow does. */
const REPO_ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));

/** Variables the scripts read. They are cleared before each run so a developer's shell cannot leak in. */
const SCRIPT_VARIABLES = [
  'PROJECT_ID',
  'REGION',
  'SERVICE',
  'PUBLIC_URL',
  'ID_TOKEN',
  'SKIP_LIVE_CHECK',
  'LIVE_GATE_MAX_TIME',
  'LIVE_GATE_RETRIES',
  'LIVE_GATE_RETRY_DELAY',
  'SMOKE_ATTEMPTS',
  'SMOKE_DELAY',
  'SMOKE_MAX_TIME',
  'GITHUB_SHA',
  'FAKE_GCLOUD_FAIL',
  'FAKE_SERVICE_IMAGE',
  'FAKE_SERVICE_URL',
];

// (The script avoids the braces form of the shell variables on purpose: `${` inside a plain string
// is flagged by the linter as a template that forgot its backticks.)
const FAKE_GCLOUD = [
  '#!/usr/bin/env bash',
  '# A stand-in for gcloud (tests of the deploy scripts): answers `gcloud run services describe`',
  '# from the environment, according to the --format it is given.',
  'if [ "$1" = "--probe" ]; then echo fake-gcloud-ok; exit 0; fi',
  'if [ -n "$FAKE_GCLOUD_FAIL" ]; then echo "fake gcloud: failing on purpose" >&2; exit 1; fi',
  'for arg in "$@"; do',
  '  case "$arg" in',
  '    --format=*image*) echo "$FAKE_SERVICE_IMAGE"; exit 0 ;;',
  '    --format=*status.url*) echo "$FAKE_SERVICE_URL"; exit 0 ;;',
  '  esac',
  'done',
  'echo "fake gcloud: unexpected arguments: $*" >&2',
  'exit 64',
  '',
].join('\n');

/** Writes the fake `gcloud` into a new temporary directory and returns the directory. */
function writeFakeGcloud(): string {
  const dir = mkdtempSync(join(tmpdir(), 'searud-fake-gcloud-'));
  const file = join(dir, 'gcloud');
  writeFileSync(file, FAKE_GCLOUD, { encoding: 'utf8', mode: 0o755 });
  chmodSync(file, 0o755);
  return dir;
}

/** The environment of a script run: the current one, minus the script variables, plus `extra`. */
function scriptEnv(binDir: string, extra: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of SCRIPT_VARIABLES) delete env[name];
  // On Windows the variable is called `Path`: set that key, not a second `PATH`.
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
  env[pathKey] = `${binDir}${delimiter}${env[pathKey] ?? ''}`;
  for (const [name, value] of Object.entries(extra)) {
    if (value === undefined) delete env[name];
    else env[name] = value;
  }
  return env;
}

/** True when `bash` finds curl and jq and the fake gcloud answers: everything the tests need. */
function probeTools(): boolean {
  const binDir = writeFakeGcloud();
  try {
    const probe = spawnSync(
      'bash',
      ['-c', 'command -v curl > /dev/null && command -v jq > /dev/null && gcloud --probe'],
      { env: scriptEnv(binDir, {}), encoding: 'utf8', timeout: 20_000, windowsHide: true },
    );
    return probe.status === 0 && probe.stdout.includes('fake-gcloud-ok');
  } catch {
    return false;
  } finally {
    rmSync(binDir, { recursive: true, force: true });
  }
}

/** Whether `bash`, `curl` and `jq` work here. In CI, the guard test below fails when they do not. */
export const toolsAvailable = probeTools();

if (!toolsAvailable && !process.env.CI) {
  console.warn(
    'The tests of the deploy scripts are skipped: bash, curl and jq are needed (in CI they are required).',
  );
}

/** `describe` for tests that run the scripts: skipped without the tools locally, never in CI. */
export const describeWithTools = describe.skipIf(!toolsAvailable && !process.env.CI);

export interface RecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly authorization: string | undefined;
}

export interface FakeReply {
  readonly status: number;
  readonly body?: string;
  readonly headers?: Record<string, string>;
}

/** Decides the answer to a request; `nth` counts the requests of this server from 1. */
export type Responder = (request: RecordedRequest, nth: number) => FakeReply;

export interface FakeServer {
  /** `http://127.0.0.1:<port>`, what the fake gcloud prints as the service URL. */
  readonly url: string;
  readonly requests: readonly RecordedRequest[];
  close(): Promise<void>;
}

/** A fake service: answers every request with `respond` and writes it down. */
export async function startFakeServer(respond: Responder): Promise<FakeServer> {
  const requests: RecordedRequest[] = [];
  const server = createServer((request, response) => {
    const recorded: RecordedRequest = {
      method: request.method ?? '',
      path: request.url ?? '',
      authorization: request.headers.authorization,
    };
    requests.push(recorded);
    const reply = respond(recorded, requests.length);
    response.writeHead(reply.status, { 'content-type': 'application/json', ...reply.headers });
    response.end(reply.body ?? '');
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string')
    throw new Error('the fake server has no port');
  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** A TCP port nothing listens on: the "service is down" case. */
export async function closedPort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const server = createNetServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

export interface ScriptRun {
  /** The exit code; null when the run was killed after `timeoutMs`. */
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  /** stdout and stderr together, for assertions on what the log would show. */
  readonly output: string;
}

function runBash(script: string, env: NodeJS.ProcessEnv, timeoutMs: number): Promise<ScriptRun> {
  return new Promise((resolve, reject) => {
    const child = spawn('bash', [script], {
      cwd: REPO_ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, output: `${stdout}${stderr}` });
    });
  });
}

export interface ScriptHarness {
  /** Starts a fake service that lives until the end of the test. */
  serve(respond: Responder): Promise<FakeServer>;
  /** Runs `bash <script>` from the root of the repository with the fake gcloud first on the PATH. */
  run(
    script: string,
    env: Record<string, string | undefined>,
    options?: { timeoutMs?: number },
  ): Promise<ScriptRun>;
}

/**
 * Call it inside a `describe`: it creates the fake gcloud before the tests and removes it after,
 * and closes the fake services after each test.
 */
export function useScriptHarness(): ScriptHarness {
  let binDir = '';
  const servers: FakeServer[] = [];
  beforeAll(() => {
    binDir = writeFakeGcloud();
  });
  afterAll(() => {
    rmSync(binDir, { recursive: true, force: true });
  });
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.close()));
  });
  return {
    async serve(respond) {
      const server = await startFakeServer(respond);
      servers.push(server);
      return server;
    },
    run: (script, env, options = {}) =>
      runBash(script, scriptEnv(binDir, env), options.timeoutMs ?? 60_000),
  };
}
