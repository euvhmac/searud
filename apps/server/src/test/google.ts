import { createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey, SignJWT } from 'jose';
import { GOOGLE_ISSUER } from '../auth/oidc';
import { TEST_PUBLIC_URL } from './app';

// A stand-in for Google's signing keys, so that the checks of `/internal/*` run for real (real
// signatures, real claims) without a network: a key pair made for the test, the public half as a
// local JWKS (what the app gets instead of Google's remote one), and a way to sign ID tokens the
// way Google signs the deploy service account's.

/** The deploy service account of the tests. An address of a service account, never a person's. */
export const TEST_DEPLOY_SA_EMAIL = 'searud-deploy@searud-test.iam.gserviceaccount.com';

const KEY_ID = 'test-google-key';

/** Claims of the default token, and what a test overrides to break it (`undefined` removes one). */
export type TokenClaims = Readonly<Record<string, unknown>>;

export interface FakeGoogleKeys {
  /** What the app gets as `jwks`: the public half of the key. */
  readonly jwks: JWTVerifyGetKey;
  /**
   * An ID token signed with this key, as Google signs the deploy service account's: RS256, issued
   * by Google, for the app's audience, valid for 10 minutes, for the deploy service account with a
   * verified e-mail. `claims` replaces or (as `undefined`) removes any of these.
   */
  sign(claims?: TokenClaims): Promise<string>;
}

/** The claims of a good token, `iat` and `exp` counted from now. */
function defaultClaims(): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: GOOGLE_ISSUER,
    aud: TEST_PUBLIC_URL,
    sub: '102030405060708090000',
    iat: now,
    exp: now + 10 * 60,
    email: TEST_DEPLOY_SA_EMAIL,
    email_verified: true,
  };
}

/** A new key pair. Keys of two calls are different, even though both use the same key id. */
export async function createFakeGoogleKeys(): Promise<FakeGoogleKeys> {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: KEY_ID, alg: 'RS256', use: 'sig' };

  return {
    jwks: createLocalJWKSet({ keys: [jwk] }),
    async sign(claims = {}) {
      const payload = { ...defaultClaims(), ...claims };
      for (const [name, value] of Object.entries(payload)) {
        if (value === undefined) delete payload[name];
      }
      return await new SignJWT(payload)
        .setProtectedHeader({ alg: 'RS256', kid: KEY_ID })
        .sign(privateKey);
    },
  };
}

let shared: Promise<FakeGoogleKeys> | undefined;

/** One key pair per test file: generating an RSA key takes long enough to notice when repeated. */
export function sharedFakeGoogleKeys(): Promise<FakeGoogleKeys> {
  shared ??= createFakeGoogleKeys();
  return shared;
}
