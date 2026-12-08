import { describe, expect, it, vi } from 'vitest';
import {
  getEmailDeliveryConfiguration,
  type EmailDeliveryConfiguration
} from '../config/env.js';
import {
  sendVerificationEmail,
  VerificationEmailDeliveryError,
  type VerificationEmailDependencies
} from './verificationEmail.js';

const configuration: EmailDeliveryConfiguration = {
  apiKey: 're_test_synthetic_key',
  from: 'ParentSOS <notifications@parentsos.ai>',
  frontendVerificationUrl: 'https://app.example.test/verify-email?source=registration'
};

function makeDependencies(
  overrides: Partial<VerificationEmailDependencies> = {}
) {
  const getConfiguration = vi.fn(() => configuration);
  const deliver = vi.fn<VerificationEmailDependencies['deliver']>(
    async (_apiKey, _message) => ({ error: null })
  );
  const dependencies: VerificationEmailDependencies = {
    getConfiguration,
    deliver,
    ...overrides
  };

  return { dependencies, getConfiguration, deliver };
}

describe('verification email delivery', () => {
  it('sends a frontend verification URL and both text and HTML content', async () => {
    const mocks = makeDependencies();
    const rawToken = Buffer.alloc(32, 7).toString('base64url');

    await sendVerificationEmail(
      'maya@example.test',
      rawToken,
      mocks.dependencies
    );

    expect(mocks.deliver).toHaveBeenCalledTimes(1);
    const firstCall = mocks.deliver.mock.calls[0];
    if (!firstCall) throw new Error('Expected the email provider to be called.');
    const [apiKey, message] = firstCall;
    expect(apiKey).toBe(configuration.apiKey);
    expect(message).toMatchObject({
      from: 'ParentSOS <notifications@parentsos.ai>',
      to: ['maya@example.test'],
      subject: 'Verify your ParentSOS email address'
    });
    const urlInText = message.text.match(/https:\/\/\S+/)?.[0];
    expect(urlInText).toBeDefined();
    expect(new URL(urlInText!).searchParams.get('token')).toBe(rawToken);
    expect(message.html).toContain('&amp;token=');
  });

  it('turns provider errors into a safe delivery error', async () => {
    const mocks = makeDependencies({
      deliver: vi.fn(async () => ({
        error: new Error('private provider response and API key')
      }))
    });

    const error = await sendVerificationEmail(
      'maya@example.test',
      'synthetic-token',
      mocks.dependencies
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(VerificationEmailDeliveryError);
    expect(error).toMatchObject({
      message: 'Verification email delivery failed.'
    });
    if (!(error instanceof Error)) throw new Error('Expected a delivery error.');
    expect(error.message).not.toContain('private provider response');
  });

  it('requires configured Resend credentials, sender, and frontend URL', () => {
    expect(() => getEmailDeliveryConfiguration({})).toThrow(
      'RESEND_FROM_EMAIL must be configured'
    );
  });

  it('uses the verified ParentSOS sender from Resend environment configuration', () => {
    expect(
      getEmailDeliveryConfiguration({
        RESEND_API_KEY: 're_test_synthetic_key',
        RESEND_FROM_EMAIL: 'notifications@parentsos.ai',
        FRONTEND_VERIFICATION_URL: 'http://localhost:3000/verify-email'
      }).from
    ).toBe('ParentSOS <notifications@parentsos.ai>');
  });

  it('requires HTTPS frontend links in production', () => {
    expect(() =>
      getEmailDeliveryConfiguration(
        {
          RESEND_API_KEY: 're_test_synthetic_key',
          RESEND_FROM_EMAIL: 'notifications@parentsos.ai',
          FRONTEND_VERIFICATION_URL: 'http://app.example.test/verify-email'
        },
        'production'
      )
    ).toThrow('FRONTEND_VERIFICATION_URL must be a safe HTTPS URL.');
  });
});
