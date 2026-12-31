import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NotAuthenticated, NotReachable } from '../../api/transport';
import { renderScreen } from '../../../test-support/screen-harness';
import { SignInScreen } from './SignInScreen';

const signedOut = { phase: 'signedOut', expired: false } as const;

function fill(email: string, password: string) {
  fireEvent.change(screen.getByTestId('sign-in-email-input'), { target: { value: email } });
  fireEvent.change(screen.getByTestId('sign-in-password-input'), { target: { value: password } });
  fireEvent.click(screen.getByTestId('sign-in-submit'));
}

describe('SignInScreen', () => {
  it('checks the fields before calling the server', () => {
    const { session } = renderScreen(<SignInScreen />, { state: signedOut, bill: false });
    fill('not-an-email', '');
    expect(screen.getByTestId('sign-in-email-error').textContent).toBe('Enter your email address.');
    expect(screen.getByTestId('sign-in-password-error').textContent).toBe('Enter your password.');
    expect(session.signIn).not.toHaveBeenCalled();
  });

  it('signs in with the trimmed email', async () => {
    const { session } = renderScreen(<SignInScreen />, { state: signedOut, bill: false });
    fill(' rakesh@shop.in ', 'secret');
    await waitFor(() =>
      expect(session.signIn).toHaveBeenCalledWith({ email: 'rakesh@shop.in', password: 'secret' }),
    );
  });

  it("shows the server's answer to a wrong password, and a network line otherwise", async () => {
    const { session } = renderScreen(<SignInScreen />, { state: signedOut, bill: false });
    session.signIn.mockRejectedValueOnce(new NotAuthenticated('Invalid email or password'));
    fill('rakesh@shop.in', 'wrong');
    expect((await screen.findByTestId('sign-in-error')).textContent).toContain(
      'Invalid email or password',
    );
    session.signIn.mockRejectedValueOnce(new NotReachable('TIMEOUT'));
    fireEvent.click(screen.getByTestId('sign-in-submit'));
    await waitFor(() =>
      expect(screen.getByTestId('sign-in-error').textContent).toContain("Can't reach StockKart"),
    );
  });

  it('after a session ended it asks to sign in again; Google is hidden without a client id', () => {
    renderScreen(<SignInScreen />, { state: { phase: 'signedOut', expired: true }, bill: false });
    expect(screen.getByTestId('sign-in-expired').textContent).toContain('Please sign in again.');
    expect(screen.queryByTestId('sign-in-google')).toBeNull();
  });

  it('forgot password and sign up open the website', () => {
    const { services } = renderScreen(<SignInScreen />, { state: signedOut, bill: false });
    fireEvent.click(screen.getByTestId('sign-in-forgot'));
    fireEvent.click(screen.getByTestId('sign-in-signup'));
    expect(services.openUrl).toHaveBeenNthCalledWith(1, 'https://stockkart.co.in/forgot-password');
    expect(services.openUrl).toHaveBeenNthCalledWith(2, 'https://stockkart.co.in/signup');
  });
});
