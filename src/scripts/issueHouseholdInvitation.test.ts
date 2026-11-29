import { describe, expect, it } from 'vitest';
import {
  assertDevelopmentDatabaseConfirmation,
  normalizeInvitationIssuerEmail,
  parseHouseholdInvitationIssuerArguments
} from './issueHouseholdInvitation.js';

describe('development household invitation issuer guards', () => {
  it('requires NODE_ENV to be explicitly development', () => {
    expect(() =>
      normalizeInvitationIssuerEmail('owner@example.test', undefined)
    ).toThrow('explicitly development');
    expect(() =>
      normalizeInvitationIssuerEmail('owner@example.test', 'production')
    ).toThrow('explicitly development');
  });

  it('parses and normalizes both valid email arguments', () => {
    expect(
      parseHouseholdInvitationIssuerArguments(
        [
          '--owner-email',
          ' Owner@Example.Test ',
          '--invited-email',
          ' CoParent@Example.Test '
        ],
        'development'
      )
    ).toEqual({
      ownerEmail: 'owner@example.test',
      invitedEmail: 'coparent@example.test'
    });
  });

  it('rejects invalid arguments, addresses, and self-invitations', () => {
    expect(() =>
      parseHouseholdInvitationIssuerArguments(
        ['--owner-email', 'owner@example.test'],
        'development'
      )
    ).toThrow('Usage:');
    expect(() =>
      parseHouseholdInvitationIssuerArguments(
        [
          '--owner-email',
          'owner@example.test',
          '--invited-email',
          'not-an-email'
        ],
        'development'
      )
    ).toThrow('valid owner and invited email');
    expect(() =>
      parseHouseholdInvitationIssuerArguments(
        [
          '--owner-email',
          'Owner@example.test',
          '--invited-email',
          'owner@example.test'
        ],
        'development'
      )
    ).toThrow('must be different');
  });

  it('requires the exact interactive database confirmation phrase', () => {
    expect(() => assertDevelopmentDatabaseConfirmation('confirm')).toThrow(
      'confirmation was not supplied'
    );
    expect(() => assertDevelopmentDatabaseConfirmation('CONFIRM')).not.toThrow();
  });
});
