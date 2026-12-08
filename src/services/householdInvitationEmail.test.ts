import { describe, expect, it, vi } from 'vitest';
import type { HouseholdInvitationEmailConfiguration } from '../config/env.js';
import {
  sendHouseholdInvitationEmail,
  HouseholdInvitationEmailDeliveryError,
  type HouseholdInvitationEmailDependencies
} from './householdInvitationEmail.js';

const configuration: HouseholdInvitationEmailConfiguration = {
  apiKey: 're_test_synthetic_key',
  from: 'ParentSOS <notifications@parentsos.ai>',
  frontendInvitationUrl: 'https://app.example.test/accept-invitation'
};

function makeDependencies(
  overrides: Partial<HouseholdInvitationEmailDependencies> = {}
) {
  const getConfiguration = vi.fn(() => configuration);
  const deliver = vi.fn<HouseholdInvitationEmailDependencies['deliver']>(
    async () => ({ error: null })
  );
  const dependencies: HouseholdInvitationEmailDependencies = {
    getConfiguration,
    deliver,
    ...overrides
  };
  return { dependencies, deliver };
}

describe('household invitation email', () => {
  it('sends the one-time token in a fragment, not a query string', async () => {
    const dependencies = makeDependencies();
    const token = Buffer.alloc(32, 4).toString('base64url');
    const expiresAt = new Date('2026-12-03T20:00:00.000Z');

    await sendHouseholdInvitationEmail(
      'coparent@example.test',
      token,
      '<Chen & Family>',
      expiresAt,
      dependencies.dependencies
    );

    const message = dependencies.deliver.mock.calls[0]?.[1];
    expect(message?.from).toBe('ParentSOS <notifications@parentsos.ai>');
    expect(message?.to).toEqual(['coparent@example.test']);
    expect(message?.subject).toBe(
      'You are invited to join a ParentSOS household'
    );
    expect(message?.text).toContain(
      `https://app.example.test/accept-invitation#token=${token}`
    );
    expect(message?.html).toContain(
      '&lt;Chen &amp; Family&gt;'
    );
    expect(message?.html).toContain(
      `#token=${token}`
    );
    expect(new URL(message?.text.match(/https:\/\/\S+/)?.[0] ?? '').search).toBe(
      ''
    );
  });

  it('returns a safe error when delivery fails', async () => {
    const dependencies = makeDependencies({
      deliver: vi.fn(async () => ({
        error: new Error('private provider response')
      }))
    });

    await expect(
      sendHouseholdInvitationEmail(
        'coparent@example.test',
        'synthetic-token',
        undefined,
        new Date(),
        dependencies.dependencies
      )
    ).rejects.toBeInstanceOf(HouseholdInvitationEmailDeliveryError);
  });
});
