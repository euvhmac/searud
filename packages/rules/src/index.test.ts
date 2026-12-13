import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index';

describe('@searud/rules', () => {
  it('is wired into the workspace', () => {
    expect(PACKAGE_NAME).toBe('@searud/rules');
  });
});
