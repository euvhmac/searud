import { describe, expect, it, vi } from 'vitest';
import {
  closedPort,
  describeWithTools,
  type FakeServer,
  type Responder,
  useScriptHarness,
} from './harness';

// The smoke test after the deploy, `.github/scripts/smoke-test.sh` (spec 7.4), run for real against
// a fake service and a fake gcloud. The tools it needs (bash, curl, jq) are guarded in
// live-gate.test.ts: in CI their absence fails there, and here the tests fail to run.

vi.setConfig({ testTimeout: 30_000 });

const SCRIPT = '.github/scripts/smoke-test.sh';
const SHA = '0123456789abcdef0123456789abcdef01234567';
const OLD_SHA = 'fedcba9876543210fedcba9876543210fedcba98';

/** The environment the workflow gives the script. Few, quick attempts, so that a failure is fast. */
function smokeEnv(service: FakeServer, overrides: Record<string, string | undefined> = {}) {
  return {
    PROJECT_ID: 'test-project',
    REGION: 'us-central1',
    SERVICE: 'searud',
    GITHUB_SHA: SHA,
    FAKE_SERVICE_URL: service.url,
    SMOKE_ATTEMPTS: '3',
    SMOKE_DELAY: '1',
    SMOKE_MAX_TIME: '5',
    ...overrides,
  };
}

const paths = (service: FakeServer): string[] => service.requests.map((request) => request.path);

/** The app: `/healthz` reports `version` and `/readyz` answers `ready` (200) or 503. */
function app(version: string, ready = true): Responder {
  return (request) => {
    if (request.path === '/healthz') {
      return { status: 200, body: JSON.stringify({ status: 'ok', version }) };
    }
    if (request.path === '/readyz') {
      return ready
        ? { status: 200, body: '{"status":"ready"}' }
        : { status: 503, body: '{"error":"not_ready","message":"database unavailable"}' };
    }
    return { status: 404, body: '{"error":"not_found"}' };
  };
}

describeWithTools('smoke-test.sh', () => {
  const harness = useScriptHarness();

  it('passes when /healthz reports the SHA of the deploy and /readyz answers 200', async () => {
    const service = await harness.serve(app(SHA));

    const result = await harness.run(SCRIPT, smokeEnv(service));

    expect(result.code, result.output).toBe(0);
    expect(result.output).toContain('Smoke test passed');
    expect(paths(service)).toEqual(['/healthz', '/readyz']);
  });

  it('waits for the new revision: the old one answers first', async () => {
    const service = await harness.serve((request, nth) =>
      app(nth === 1 ? OLD_SHA : SHA)(request, nth),
    );

    const result = await harness.run(SCRIPT, smokeEnv(service));

    expect(result.code, result.output).toBe(0);
    expect(result.output).toContain('waiting for');
    expect(paths(service)).toEqual(['/healthz', '/healthz', '/readyz']);
  });

  it('waits for the database: /readyz answers 503 at first, as it does while Direct VPC comes up', async () => {
    let readyz = 0;
    const service = await harness.serve((request, nth) => {
      if (request.path === '/readyz') readyz += 1;
      return app(SHA, readyz !== 1)(request, nth);
    });

    const result = await harness.run(SCRIPT, smokeEnv(service));

    expect(result.code, result.output).toBe(0);
    expect(paths(service)).toEqual(['/healthz', '/readyz', '/healthz', '/readyz']);
  });

  it('fails when /healthz never reports the SHA (the old revision still serves)', async () => {
    const service = await harness.serve(app(OLD_SHA));

    const result = await harness.run(SCRIPT, smokeEnv(service));

    expect(result.code, result.output).toBe(1);
    expect(result.output).toContain(`still reports '${OLD_SHA}'`);
    // Three attempts, and /readyz is not even asked about a revision that is not the new one.
    expect(paths(service)).toEqual(['/healthz', '/healthz', '/healthz']);
  });

  it('fails when only a prefix of the SHA matches', async () => {
    const service = await harness.serve(app(SHA.slice(0, 7)));

    const result = await harness.run(SCRIPT, smokeEnv(service));

    expect(result.code, result.output).toBe(1);
  });

  it('fails when the new revision cannot reach the database (/readyz keeps answering 503)', async () => {
    const service = await harness.serve(app(SHA, false));

    const result = await harness.run(SCRIPT, smokeEnv(service));

    expect(result.code, result.output).toBe(1);
    expect(result.output).toContain('/readyz answers 503');
    expect(result.output).toContain('database');
  });

  it('fails when the service does not answer', async () => {
    const service = await harness.serve(app(SHA));
    const down = `http://127.0.0.1:${await closedPort()}`;

    const result = await harness.run(SCRIPT, smokeEnv(service, { FAKE_SERVICE_URL: down }));

    expect(result.code, result.output).toBe(1);
    expect(result.output).toContain("still reports 'nothing'");
  });

  it('fails when gcloud cannot read the service', async () => {
    const service = await harness.serve(app(SHA));

    const result = await harness.run(SCRIPT, smokeEnv(service, { FAKE_GCLOUD_FAIL: '1' }));

    expect(result.code, result.output).toBe(1);
    expect(result.output).toContain('Could not read the URL');
    expect(service.requests).toHaveLength(0);
  });

  it('fails when a required variable is missing', async () => {
    const service = await harness.serve(app(SHA));

    for (const name of ['PROJECT_ID', 'REGION', 'SERVICE', 'GITHUB_SHA']) {
      const result = await harness.run(SCRIPT, smokeEnv(service, { [name]: undefined }));

      expect(result.code, `${name}: ${result.output}`).toBe(1);
      expect(result.output).toContain(`${name} is not set`);
    }
    expect(service.requests).toHaveLength(0);
  });

  describe('the custom domain (PUBLIC_URL)', () => {
    it('is checked too, and says nothing when it serves the same SHA', async () => {
      const service = await harness.serve(app(SHA));
      const domain = await harness.serve(app(SHA));

      const result = await harness.run(SCRIPT, smokeEnv(service, { PUBLIC_URL: domain.url }));

      expect(result.code, result.output).toBe(0);
      expect(result.output).not.toContain('::warning::');
      expect(paths(domain)).toEqual(['/healthz']);
    });

    it('only warns when it serves another version: a domain problem does not undo a healthy deploy', async () => {
      const service = await harness.serve(app(SHA));
      const domain = await harness.serve(app(OLD_SHA));

      const result = await harness.run(SCRIPT, smokeEnv(service, { PUBLIC_URL: domain.url }));

      expect(result.code, result.output).toBe(0);
      expect(result.output).toContain('::warning::');
      expect(result.output).toContain(OLD_SHA);
    });

    it('only warns when it does not answer at all', async () => {
      const service = await harness.serve(app(SHA));
      const down = `http://127.0.0.1:${await closedPort()}`;

      const result = await harness.run(SCRIPT, smokeEnv(service, { PUBLIC_URL: down }));

      expect(result.code, result.output).toBe(0);
      expect(result.output).toContain('::warning::');
      expect(result.output).toContain("reports 'nothing'");
    });
  });
});
