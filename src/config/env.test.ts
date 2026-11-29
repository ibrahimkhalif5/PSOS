import { describe, expect, it } from 'vitest';
import {
  getHouseholdInvitationEmailConfiguration,
  getAuthorizedFrontendOrigin,
  getSessionSecret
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
          EMAIL_FROM: 'ParentSOS <no-reply@example.test>',
          FRONTEND_INVITATION_URL:
            'http://localhost:3000/accept-invitation'
        },
        'development'
      );
      expect(config.frontendInvitationUrl).toBe(
        'http://localhost:3000/accept-invitation'
      );

      expect(() =>
        getHouseholdInvitationEmailConfiguration(
          {
            RESEND_API_KEY: 're_test_synthetic_key',
            EMAIL_FROM: 'ParentSOS <no-reply@example.test>',
            FRONTEND_INVITATION_URL:
              'http://parentsos.example/accept-invitation'
          },
          'production'
        )
      ).toThrow('FRONTEND_INVITATION_URL must be a safe HTTPS URL.');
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
