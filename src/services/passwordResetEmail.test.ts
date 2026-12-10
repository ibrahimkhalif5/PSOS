import { describe, expect, it, vi } from 'vitest';
import {
  getPasswordResetEmailConfiguration,
  type PasswordResetEmailConfiguration
} from '../config/env.js';
import {
  PasswordResetEmailDeliveryError,
  sendPasswordResetEmail,
  type PasswordResetEmailDependencies
} from './passwordResetEmail.js';

const configuration: PasswordResetEmailConfiguration = {
  apiKey: 're_test_synthetic_key',
  from: 'ParentSOS <notifications@example.test>',
  frontendPasswordResetUrl:
    'https://app.example.test/reset-password?source=account'
};

function makeDependencies(
  overrides: Partial<PasswordResetEmailDependencies> = {}
) {
  const deliver = vi.fn<PasswordResetEmailDependencies['deliver']>(
    async () => ({ error: null })
  );
  const dependencies: PasswordResetEmailDependencies = {
    getConfiguration: () => configuration,
    deliver,
    ...overrides
  };
  return { dependencies, deliver };
}

describe('password reset email delivery', () => {
  it('sends a reset-password link with a single-use token in the URL', async () => {
    const mocks = makeDependencies();
    const rawToken = Buffer.alloc(32, 7).toString('base64url');

    await sendPasswordResetEmail(
      'parent@example.test',
      rawToken,
      mocks.dependencies
    );

    expect(mocks.deliver).toHaveBeenCalledOnce();
    const call = mocks.deliver.mock.calls[0];
    if (!call) throw new Error('Expected the email provider to be called.');
    const [apiKey, message] = call;
    expect(apiKey).toBe(configuration.apiKey);
    expect(message).toMatchObject({
      from: configuration.from,
      to: ['parent@example.test'],
      subject: 'Reset your ParentSOS password'
    });
    const link = message.text.match(/https:\/\/\S+/)?.[0];
    expect(link).toBeDefined();
    expect(new URL(link!).pathname).toBe('/reset-password');
    expect(new URL(link!).searchParams.get('token')).toBe(rawToken);
    expect(message.html).toContain('&amp;token=');
  });

  it('does not expose provider errors or token values', async () => {
    const mocks = makeDependencies({
      deliver: vi.fn(async () => ({
        error: new Error('private provider response')
      }))
    });
    const error = await sendPasswordResetEmail(
      'parent@example.test',
      'synthetic-reset-token',
      mocks.dependencies
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PasswordResetEmailDeliveryError);
    expect(error).toMatchObject({
      message: 'Password reset email delivery failed.',
      category: 'provider'
    });
    expect(error instanceof Error ? error.message : '').not.toContain(
      'private provider response'
    );
    expect(JSON.stringify(error)).not.toContain('synthetic-reset-token');
  });

  it('classifies invalid configuration without exposing its contents', async () => {
    const mocks = makeDependencies({
      getConfiguration: () => {
        throw new Error('private configuration detail');
      }
    });

    const error = await sendPasswordResetEmail(
      'parent@example.test',
      'synthetic-reset-token',
      mocks.dependencies
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PasswordResetEmailDeliveryError);
    expect(error).toMatchObject({ category: 'configuration' });
    expect(mocks.deliver).not.toHaveBeenCalled();
    expect(JSON.stringify(error)).not.toContain('private configuration detail');
  });

  it('requires an HTTPS reset page in production', () => {
    expect(() =>
      getPasswordResetEmailConfiguration(
        {
          RESEND_API_KEY: 're_test_synthetic_key',
          RESEND_FROM_EMAIL: 'notifications@example.test',
          FRONTEND_PASSWORD_RESET_URL:
            'http://app.example.test/reset-password'
        },
        'production'
      )
    ).toThrow('FRONTEND_PASSWORD_RESET_URL must be a safe HTTPS URL.');
  });
});
