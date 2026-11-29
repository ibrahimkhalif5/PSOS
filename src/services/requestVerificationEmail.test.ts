import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type {
  RequestVerificationEmailDependencies,
  VerificationEmailRecipient
} from './requestVerificationEmail.js';
import {
  requestVerificationEmail,
  VERIFICATION_RESEND_COOLDOWN_MS
} from './requestVerificationEmail.js';

const now = new Date('2026-11-25T12:00:00.000Z');
const recipient: VerificationEmailRecipient = {
  _id: new Types.ObjectId(),
  email: 'maya@example.test',
  emailVerifiedAt: null
};

function makeDependencies(
  overrides: Partial<RequestVerificationEmailDependencies> = {}
) {
  const findRecipient = vi.fn(
    overrides.findRecipient ?? (async () => recipient)
  );
  const hasRecentChallenge = vi.fn(
    overrides.hasRecentChallenge ?? (async () => false)
  );
  const createChallenge = vi.fn(
    overrides.createChallenge ??
      (async () => ({ rawToken: 'synthetic-raw-verification-token' }))
  );
  const sendEmail = vi.fn(overrides.sendEmail ?? (async () => undefined));
  const getNow = vi.fn(overrides.now ?? (() => new Date(now)));
  const dependencies: RequestVerificationEmailDependencies = {
    findRecipient,
    hasRecentChallenge,
    createChallenge,
    sendEmail,
    now: getNow
  };

  return {
    dependencies,
    findRecipient,
    hasRecentChallenge,
    createChallenge,
    sendEmail,
    getNow
  };
}

describe('requestVerificationEmail', () => {
  it('does not send for unknown or already-verified accounts', async () => {
    const unknown = makeDependencies({
      findRecipient: async () => null
    });
    const verified = makeDependencies({
      findRecipient: async () => ({ ...recipient, emailVerifiedAt: now })
    });

    await requestVerificationEmail('unknown@example.test', unknown.dependencies);
    await requestVerificationEmail('maya@example.test', verified.dependencies);

    expect(unknown.hasRecentChallenge).not.toHaveBeenCalled();
    expect(unknown.createChallenge).not.toHaveBeenCalled();
    expect(verified.createChallenge).not.toHaveBeenCalled();
    expect(verified.sendEmail).not.toHaveBeenCalled();
  });

  it('honors the cooldown based on recent active challenges', async () => {
    const mocks = makeDependencies({
      hasRecentChallenge: async () => true
    });

    await requestVerificationEmail('maya@example.test', mocks.dependencies);

    expect(mocks.hasRecentChallenge).toHaveBeenCalledWith(
      recipient._id,
      new Date(now.getTime() - VERIFICATION_RESEND_COOLDOWN_MS),
      now
    );
    expect(mocks.createChallenge).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('issues a new challenge and sends it when outside the cooldown', async () => {
    const mocks = makeDependencies();

    await requestVerificationEmail('maya@example.test', mocks.dependencies);

    expect(mocks.createChallenge).toHaveBeenCalledWith(recipient);
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      recipient.email,
      'synthetic-raw-verification-token'
    );
  });

  it('does not send twice for concurrent requests for one account', async () => {
    let releaseChallengeCheck!: (hasRecentChallenge: boolean) => void;
    const challengeCheck = new Promise<boolean>((resolve) => {
      releaseChallengeCheck = resolve;
    });
    const mocks = makeDependencies({
      hasRecentChallenge: () => challengeCheck
    });

    const firstRequest = requestVerificationEmail(
      'maya@example.test',
      mocks.dependencies
    );
    await vi.waitFor(() => expect(mocks.hasRecentChallenge).toHaveBeenCalledOnce());
    await requestVerificationEmail('maya@example.test', mocks.dependencies);
    releaseChallengeCheck(false);
    await firstRequest;

    expect(mocks.createChallenge).toHaveBeenCalledOnce();
    expect(mocks.sendEmail).toHaveBeenCalledOnce();
  });

  it('releases the in-flight guard after delivery errors', async () => {
    const mocks = makeDependencies({
      sendEmail: vi
        .fn()
        .mockRejectedValueOnce(new Error('provider failed'))
        .mockResolvedValueOnce(undefined)
    });

    await expect(
      requestVerificationEmail('maya@example.test', mocks.dependencies)
    ).rejects.toThrow('provider failed');
    await requestVerificationEmail('maya@example.test', mocks.dependencies);

    expect(mocks.sendEmail).toHaveBeenCalledTimes(2);
  });
});
