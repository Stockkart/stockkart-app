import { describe, expect, it } from 'vitest';

import { DINE_IN_FEATURE, featureOn } from './tablesView';

describe('the Dine In plan rule', () => {
  it('counts as on unless the server enforces plans and the plan lacks it', () => {
    expect(featureOn(null, DINE_IN_FEATURE)).toBe(true);
    expect(featureOn({ enforcement: 'LOG_ONLY', features: [] }, DINE_IN_FEATURE)).toBe(true);
    expect(featureOn({ enforcement: 'ENFORCE', features: [] }, DINE_IN_FEATURE)).toBe(false);
    expect(
      featureOn({ enforcement: 'ENFORCE', features: [DINE_IN_FEATURE] }, DINE_IN_FEATURE),
    ).toBe(true);
  });
});
