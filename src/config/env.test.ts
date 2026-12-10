import { describe, expect, it } from 'vitest';
import {
  getEmailDeliveryConfiguration,
  getPasswordResetEmailConfiguration,
  getPasswordResetTokenLifetimeMs,
  getResendFromAddress,
  getHouseholdInvitationEmailConfiguration,
  getAuthorizedFrontendOrigin,
  getSessionSecret,
  validatePasswordResetEmailConfiguration,
  validateResendSenderConfiguration
} from './env.js';

describe('session environment configuration', () => {
  it('requires a high-entropy session secret', () => {
    expect(() => getSessionSecret({})).toThrow('at least 32 bytes');
    expect(() => getSessionSecret({ SESSION_SECRET: 'too-short' })).toThrow(
      'at least 32 bytes'
    );
    expect(
      getSessionSecret({
        SESSION_SECRET: 'a'.repeat(32)
      })
    ).toBe('a'.repeat(32));
  });

  describe('household invitation email configuration', () => {
    it('accepts a local development invitation page and requires HTTPS in production', () => {
      const config = getHouseholdInvitationEmailConfiguration(
        {
          RESEND_API_KEY: 're_test_synthetic_key',
          RESEND_FROM_EMAIL: 'notifications@example.test',
          FRONTEND_INVITATION_URL:
            'http://localhost:3000/accept-invitation'
        },
        'development'
      );
      expect(config.from).toBe('ParentSOS <notifications@example.test>');
      expect(config.frontendInvitationUrl).toBe(
        'http://localhost:3000/accept-invitation'
      );

      expect(() =>
        getHouseholdInvitationEmailConfiguration(
          {
            RESEND_API_KEY: 're_test_synthetic_key',
            RESEND_FROM_EMAIL: 'notifications@example.test',
            FRONTEND_INVITATION_URL:
              'http://parentsos.example/accept-invitation'
          },
          'production'
        )
      ).toThrow('FRONTEND_INVITATION_URL must be a safe HTTPS URL.');
    });
  });

  describe('Resend sender configuration', () => {
    it('formats a plain address with the ParentSOS display name', () => {
      expect(
        getResendFromAddress({
          RESEND_FROM_EMAIL: 'notifications@parentsos.ai'
        })
      ).toBe('ParentSOS <notifications@parentsos.ai>');
    });

    describe('password reset configuration', () => {
      it('accepts a local reset page and requires HTTPS in production', () => {
        expect(
          getPasswordResetEmailConfiguration(
            {
              RESEND_API_KEY: 're_test_synthetic_key',
              RESEND_FROM_EMAIL: 'notifications@example.test',
              FRONTEND_PASSWORD_RESET_URL:
                'http://localhost:3000/reset-password'
            },
            'development'
          ).frontendPasswordResetUrl
        ).toBe('http://localhost:3000/reset-password');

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

      it('fails production startup when reset-email configuration is incomplete', () => {
        expect(() =>
          validatePasswordResetEmailConfiguration(
            {
              FRONTEND_ORIGIN: 'https://psos-production.up.railway.app',
              NODE_ENV: 'production',
              RESEND_API_KEY: 're_test_synthetic_key',
              RESEND_FROM_EMAIL: 'notifications@example.test'
            },
            'production'
          )
        ).toThrow('Password reset email configuration is incomplete.');

        expect(() =>
          validatePasswordResetEmailConfiguration(
            {
              FRONTEND_ORIGIN: 'https://psos-production.up.railway.app',
              NODE_ENV: 'production',
              RESEND_API_KEY: 're_test_synthetic_key',
              RESEND_FROM_EMAIL: 'notifications@example.test',
              FRONTEND_PASSWORD_RESET_URL:
                'https://psos-production.up.railway.app/reset-password'
            },
            'production'
          )
        ).not.toThrow();
      });

      it('rejects reset URLs that drift from the configured production frontend origin', () => {
        expect(() =>
          getPasswordResetEmailConfiguration(
            {
              FRONTEND_ORIGIN: 'https://psos-production.up.railway.app',
              RESEND_API_KEY: 're_test_synthetic_key',
              RESEND_FROM_EMAIL: 'notifications@example.test',
              FRONTEND_PASSWORD_RESET_URL:
                'https://old-frontend.example/reset-password'
            },
            'production'
          )
        ).toThrow('configured frontend origin');

        expect(() =>
          getPasswordResetEmailConfiguration(
            {
              RESEND_API_KEY: 're_test_synthetic_key',
              RESEND_FROM_EMAIL: 'notifications@example.test',
              FRONTEND_PASSWORD_RESET_URL:
                'http://localhost:3000/wrong-page'
            },
            'development'
          )
        ).toThrow('/reset-password page');
      });

      it('uses a bounded default token lifetime and validates overrides', () => {
        expect(getPasswordResetTokenLifetimeMs({})).toBe(30 * 60 * 1_000);
        expect(
          getPasswordResetTokenLifetimeMs({
            PASSWORD_RESET_TOKEN_TTL_SECONDS: '900'
          })
        ).toBe(15 * 60 * 1_000);
        expect(() =>
          getPasswordResetTokenLifetimeMs({
            PASSWORD_RESET_TOKEN_TTL_SECONDS: '0'
          })
        ).toThrow('positive whole number');
      });
    });

    it('preserves a preformatted sender without double wrapping', () => {
      expect(
        getResendFromAddress({
          RESEND_FROM_EMAIL: 'ParentSOS <notifications@parentsos.ai>'
        })
      ).toBe('ParentSOS <notifications@parentsos.ai>');
    });

    it('rejects missing and malformed senders with a clear configuration error', () => {
      expect(() => getResendFromAddress({})).toThrow(
        'RESEND_FROM_EMAIL must be configured'
      );
      expect(() =>
        getResendFromAddress({ RESEND_FROM_EMAIL: 'not-an-email' })
      ).toThrow('RESEND_FROM_EMAIL must be a valid email address');
      expect(() =>
        getResendFromAddress({
          RESEND_FROM_EMAIL: 'ParentSOS <notifications@parentsos.ai>\r\nBcc: other@example.test'
        })
      ).toThrow('RESEND_FROM_EMAIL must be a valid email address');
    });

    it('requires a valid sender at startup when email delivery is configured or in production', () => {
      expect(() =>
        validateResendSenderConfiguration(
          { NODE_ENV: 'development' },
          'development'
        )
      ).not.toThrow();
      expect(() =>
        validateResendSenderConfiguration(
          {
            NODE_ENV: 'development',
            RESEND_API_KEY: 're_test_synthetic_key'
          },
          'development'
        )
      ).toThrow('RESEND_FROM_EMAIL must be configured');
      expect(() =>
        validateResendSenderConfiguration(
          { NODE_ENV: 'production' },
          'production'
        )
      ).toThrow('RESEND_FROM_EMAIL must be configured');
    });

    it('requires the sender for account verification email configuration', () => {
      expect(() =>
        getEmailDeliveryConfiguration({
          RESEND_API_KEY: 're_test_synthetic_key',
          FRONTEND_VERIFICATION_URL: 'http://localhost:3000/verify-email'
        })
      ).toThrow('RESEND_FROM_EMAIL must be configured');
    });
  });

  it('validates and normalizes the authorized frontend origin', () => {
    expect(
      getAuthorizedFrontendOrigin(
        { FRONTEND_ORIGIN: 'https://parentsos.example/' },
        'production'
      )
    ).toBe('https://parentsos.example');
    expect(() =>
      getAuthorizedFrontendOrigin(
        { FRONTEND_ORIGIN: 'http://parentsos.example' },
        'production'
      )
    ).toThrow('safe HTTPS origin');
  });

  it('allows only local HTTP origins outside production', () => {
    expect(
      getAuthorizedFrontendOrigin(
        { FRONTEND_ORIGIN: 'http://localhost:3000' },
        'development'
      )
    ).toBe('http://localhost:3000');
    expect(() =>
      getAuthorizedFrontendOrigin(
        { FRONTEND_ORIGIN: 'http://parentsos.example' },
        'development'
      )
    ).toThrow('safe HTTPS origin');
  });
});
