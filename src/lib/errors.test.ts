import { describe, expect, it } from 'vitest';

import { NotAuthenticated, NotReachable, ServerRefusal } from '../api/transport';
import { t } from '../i18n';
import { errorText } from './errors';

describe('errorText', () => {
  it('not reachable: one line, retry helps', () => {
    expect(errorText(new NotReachable('TIMEOUT'))).toEqual({
      title: t('common.notReachable'),
      retry: true,
    });
  });

  it('a refusal: the server text word for word, retry does not help', () => {
    expect(errorText(new ServerRefusal(400, 'Insufficient stock'))).toEqual({
      title: 'Insufficient stock',
      retry: false,
    });
  });

  it('a plan problem adds where to renew', () => {
    expect(errorText(new ServerRefusal(402, 'Plan or trial has expired'))).toEqual({
      title: 'Plan or trial has expired',
      line: t('common.planOnComputer'),
      retry: false,
    });
  });

  it('a wrong password and anything else', () => {
    expect(errorText(new NotAuthenticated('Invalid email or password')).title).toBe(
      'Invalid email or password',
    );
    expect(errorText(new Error('boom'))).toEqual({
      title: t('common.somethingWentWrong'),
      retry: true,
    });
  });
});
