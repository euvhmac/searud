import { describe, expect, it, vi } from 'vitest';
import {
  closedPort,
  describeWithTools,
  type FakeServer,
  toolsAvailable,
  useScriptHarness,
} from './harness';

// The live-session lock of the deploy, `.github/scripts/live-gate.sh` (spec 7.4 and 7.5, ADR 0006),
// run for real against a fake service and a fake gcloud. The point of the lock is to FAIL CLOSED:
// the only ways out with 0 are "nobody is live", the placeholder image and `SKIP_LIVE_CHECK=true`.

vi.setConfig({ testTimeout: 30_000 });

const SCRIPT = '.github/scripts/live-gate.sh';
const TOKEN = 'fake-id-token.for-tests.only';
const PLACEHOLDER = 'us-docker.pkg.dev/cloudrun/container/hello';
const REAL_IMAGE = 'us-central1-docker.pkg.dev/test-project/searud/app:0123456789abcdef';
const NOBODY_LIVE = JSON.stringify({ live: [] });

/** The environment the workflow gives the script, pointed at `service`. Retries are short for the tests. */
function gateEnv(service: FakeServer, overrides: Record<string, string | undefined> = {}) {
  return {
    PROJECT_ID: 'test-project',
    REGION: 'us-central1',
    SERVICE: 'searud',
    ID_TOKEN: TOKEN,
    FAKE_SERVICE_IMAGE: REAL_IMAGE,
    FAKE_SERVICE_URL: service.url,
    LIVE_GATE_RETRIES: '1',
    LIVE_GATE_RETRY_DELAY: '1',
    LIVE_GATE_MAX_TIME: '5',
    ...overrides,
  };
}

describe('tools of the deploy script tests', () => {
  it('has bash, curl and jq when running in CI', () => {
    // Without them the tests below cannot run; locally they are skipped, in CI that would turn a
    // runner without the tools into a green build, so here it is a failure.
    if (!process.env.CI) return;

    expect(
      toolsAvailable,
      'bash, curl and jq must be available in CI: the tests of the deploy scripts need them',
    ).toBe(true);
  });
});

describeWithTools('live-gate.sh', () => {
  const harness = useScriptHarness();

  describe('lets the deploy go on', () => {
    it('when the service says that nobody is live', async () => {
      const service = await harness.serve(() => ({
        status: 200,
        body: NOBODY_LIVE,
        headers: { 'cache-control': 'no-store' },
      }));

      const result = await harness.run(SCRIPT, gateEnv(service));

      expect(result.code, result.output).toBe(0);
      expect(result.output).toContain('No live sessions');
      // It asked the service gcloud named, on the right route, with the token as a bearer.
      expect(service.requests).toEqual([
        { method: 'GET', path: '/internal/live-sessions', authorization: `Bearer ${TOKEN}` },
      ]);
    });

    it('when the first attempt fails with a transient 500 and the retry says nobody is live', async () => {
      // The answer of the failed attempt must not be mixed with the good one.
      const service = await harness.serve((_request, nth) =>
        nth === 1
          ? { status: 500, body: '{"error":"internal_error"}' }
          : { status: 200, body: NOBODY_LIVE },
      );

      const result = await harness.run(SCRIPT, gateEnv(service));

      expect(result.code, result.output).toBe(0);
      expect(service.requests).toHaveLength(2);
    });

    it('without asking the service when it still runs the placeholder image (first deploy)', async () => {
      const service = await harness.serve(() => ({ status: 500 }));

      for (const image of [PLACEHOLDER, `${PLACEHOLDER}@sha256:${'0'.repeat(64)}`]) {
        const result = await harness.run(SCRIPT, gateEnv(service, { FAKE_SERVICE_IMAGE: image }));

        expect(result.code, result.output).toBe(0);
        expect(result.output).toContain('First deploy');
      }
      expect(service.requests).toHaveLength(0);
    });

    it('without asking the service when SKIP_LIVE_CHECK is true', async () => {
      const service = await harness.serve(() => ({
        status: 200,
        body: JSON.stringify({ live: [{ id: 'a-session' }] }),
      }));

      const result = await harness.run(SCRIPT, gateEnv(service, { SKIP_LIVE_CHECK: 'true' }));

      expect(result.code, result.output).toBe(0);
      expect(result.output).toContain('skipped by the skip_live_check input');
      expect(service.requests).toHaveLength(0);
    });
  });

  describe('blocks the deploy (fails closed)', () => {
    it('when a game session is live', async () => {
      const service = await harness.serve(() => ({
        status: 200,
        body: JSON.stringify({ live: [{ id: 'one' }, { id: 'two' }] }),
      }));

      const result = await harness.run(SCRIPT, gateEnv(service));

      expect(result.code, result.output).toBe(1);
      expect(result.output).toContain('2 live session(s) in progress');
    });

    it('when the service fails (HTTP 500), after the retries', async () => {
      const service = await harness.serve(() => ({
        status: 500,
        body: '{"error":"internal_error"}',
      }));

      const result = await harness.run(SCRIPT, gateEnv(service));

      expect(result.code, result.output).toBe(1);
      expect(result.output).toContain('HTTP 500');
      // One attempt plus LIVE_GATE_RETRIES=1: curl really retried a 5xx.
      expect(service.requests).toHaveLength(2);
    });

    it('when the service has no deploy identity configured (HTTP 503), after the retries', async () => {
      const service = await harness.serve(() => ({
        status: 503,
        body: '{"error":"service_unavailable","message":"The deploy identity is not configured"}',
      }));

      const result = await harness.run(SCRIPT, gateEnv(service));

      expect(result.code, result.output).toBe(1);
      expect(result.output).toContain('HTTP 503');
      expect(result.output).toContain('DEPLOY_SA_EMAIL');
      expect(result.output).toContain('The deploy identity is not configured');
      expect(service.requests).toHaveLength(2);
    });

    it('when the token is rejected (HTTP 401), without retrying: the workflow is run again instead', async () => {
      const service = await harness.serve(() => ({
        status: 401,
        body: '{"error":"unauthenticated","message":"The token is not valid"}',
      }));

      const result = await harness.run(SCRIPT, gateEnv(service));

      expect(result.code, result.output).toBe(1);
      expect(result.output).toContain('HTTP 401');
      expect(result.output).toContain('trailing slash');
      expect(result.output).toContain('run the workflow again');
      expect(service.requests).toHaveLength(1);
    });

    it('when the token belongs to another identity (HTTP 403)', async () => {
      const service = await harness.serve(() => ({
        status: 403,
        body: '{"error":"forbidden","message":"This identity may not ask"}',
      }));

      const result = await harness.run(SCRIPT, gateEnv(service));

      expect(result.code, result.output).toBe(1);
      expect(result.output).toContain('HTTP 403');
      expect(result.output).toContain('id_token_include_email');
      expect(service.requests).toHaveLength(1);
    });

    it('when the service has no such route (HTTP 404)', async () => {
      const service = await harness.serve(() => ({ status: 404, body: '<html>hello</html>' }));

      const result = await harness.run(SCRIPT, gateEnv(service));

      expect(result.code, result.output).toBe(1);
      expect(result.output).toContain('HTTP 404');
      expect(result.output).toContain('skip_live_check');
    });

    it.each([
      ['an object without "live"', '{"unexpected":true}'],
      ['an empty object', '{}'],
      ['"live" as null', '{"live":null}'],
      ['"live" as a string', '{"live":"none"}'],
      ['"live" as an object', '{"live":{}}'],
      ['an array', '[]'],
      ['a number', '0'],
      ['text that is not JSON', '<html>oops</html>'],
      ['an empty body', ''],
    ])('when the answer is %s, not a list of sessions', async (_label, body) => {
      const service = await harness.serve(() => ({ status: 200, body }));

      const result = await harness.run(SCRIPT, gateEnv(service));

      expect(result.code, result.output).toBe(1);
      expect(result.output).toContain('Unexpected answer');
    });

    it('when the answer is a redirect, even with the right body: only a 200 counts', async () => {
      const service = await harness.serve(() => ({
        status: 308,
        body: NOBODY_LIVE,
        headers: { location: 'https://example.com/internal/live-sessions' },
      }));

      const result = await harness.run(SCRIPT, gateEnv(service));

      expect(result.code, result.output).toBe(1);
      expect(result.output).toContain('HTTP 308');
    });

    it('when the service cannot be reached', async () => {
      const down = `http://127.0.0.1:${await closedPort()}`;
      const service = await harness.serve(() => ({ status: 200, body: NOBODY_LIVE }));

      const result = await harness.run(SCRIPT, gateEnv(service, { FAKE_SERVICE_URL: down }));

      expect(result.code, result.output).toBe(1);
      expect(result.output).toContain('did not answer 200');
      expect(service.requests).toHaveLength(0);
    });

    it('when there is no ID token', async () => {
      const service = await harness.serve(() => ({ status: 200, body: NOBODY_LIVE }));

      for (const token of [undefined, '']) {
        const result = await harness.run(SCRIPT, gateEnv(service, { ID_TOKEN: token }));

        expect(result.code, result.output).toBe(1);
        expect(result.output).toContain('ID_TOKEN is not set');
      }
      expect(service.requests).toHaveLength(0);
    });

    it('when gcloud cannot read the service', async () => {
      const service = await harness.serve(() => ({ status: 200, body: NOBODY_LIVE }));

      const result = await harness.run(SCRIPT, gateEnv(service, { FAKE_GCLOUD_FAIL: '1' }));

      expect(result.code, result.output).toBe(1);
      expect(result.output).toContain('Could not read the service');
      expect(service.requests).toHaveLength(0);
    });

    it('unless SKIP_LIVE_CHECK is exactly "true"', async () => {
      const service = await harness.serve(() => ({
        status: 200,
        body: JSON.stringify({ live: [{ id: 'a-session' }] }),
      }));

      for (const value of ['false', '1', 'yes', 'TRUE']) {
        const result = await harness.run(SCRIPT, gateEnv(service, { SKIP_LIVE_CHECK: value }));

        expect(result.code, `${value}: ${result.output}`).toBe(1);
      }
    });

    it('when a required variable is missing', async () => {
      const service = await harness.serve(() => ({ status: 200, body: NOBODY_LIVE }));

      for (const name of ['PROJECT_ID', 'REGION', 'SERVICE']) {
        const result = await harness.run(SCRIPT, gateEnv(service, { [name]: undefined }));

        expect(result.code, `${name}: ${result.output}`).toBe(1);
        expect(result.output).toContain(`${name} is not set`);
      }
      expect(service.requests).toHaveLength(0);
    });
  });

  it('keeps the token out of the log: it appears only in the line that masks it', async () => {
    for (const reply of [
      { status: 200, body: NOBODY_LIVE },
      { status: 401, body: '{"error":"unauthenticated"}' },
      { status: 200, body: '{"live":[{"id":"x"}]}' },
    ]) {
      const service = await harness.serve(() => reply);

      const result = await harness.run(SCRIPT, gateEnv(service));

      const linesWithToken = result.output.split(/\r?\n/).filter((line) => line.includes(TOKEN));
      expect(linesWithToken).toEqual([`::add-mask::${TOKEN}`]);
    }
  });
});
