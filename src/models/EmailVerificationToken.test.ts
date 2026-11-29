import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  EmailVerificationTokenModel,
  emailVerificationTokenSchema
} from './EmailVerificationToken.js';

const createdAt = new Date('2026-11-25T12:00:00.000Z');
const validToken = {
  user: new Types.ObjectId(),
  tokenHash: 'a'.repeat(64),
  createdAt,
  expiresAt: new Date('2026-11-25T13:00:00.000Z'),
  consumedAt: null
};

describe('EmailVerificationToken model', () => {
  it('accepts a valid challenge with explicit expiration and consumption state', async () => {
    const token = new EmailVerificationTokenModel(validToken);

    await expect(token.validate()).resolves.toBeUndefined();
    expect(token.user).toEqual(validToken.user);
    expect(token.createdAt).toEqual(createdAt);
    expect(token.expiresAt).toEqual(validToken.expiresAt);
    expect(token.consumedAt).toBeNull();
  });

  it('requires a User reference', async () => {
    const token = new EmailVerificationTokenModel({
      ...validToken,
      user: undefined
    });

    await expect(token.validate()).rejects.toMatchObject({
      errors: { user: expect.anything() }
    });
  });

  it('requires a SHA-256 token hash', async () => {
    const missingHash = new EmailVerificationTokenModel({
      ...validToken,
      tokenHash: undefined
    });
    const malformedHash = new EmailVerificationTokenModel({
      ...validToken,
      tokenHash: 'plaintext-token'
    });

    await expect(missingHash.validate()).rejects.toMatchObject({
      errors: { tokenHash: expect.anything() }
    });
    await expect(malformedHash.validate()).rejects.toMatchObject({
      errors: { tokenHash: expect.anything() }
    });
  });

  it('requires an expiration later than creation', async () => {
    const missingExpiration = new EmailVerificationTokenModel({
      ...validToken,
      expiresAt: undefined
    });
    const token = new EmailVerificationTokenModel({
      ...validToken,
      expiresAt: createdAt
    });

    await expect(missingExpiration.validate()).rejects.toMatchObject({
      errors: { expiresAt: expect.anything() }
    });
    await expect(token.validate()).rejects.toMatchObject({
      errors: { expiresAt: expect.anything() }
    });
  });

  it('declares unique hash, user lookup, and expiration cleanup indexes', () => {
    const indexes = emailVerificationTokenSchema.indexes();
    const hashIndex = indexes.find(([fields]) => fields.tokenHash === 1);
    const userIndex = indexes.find(
      ([fields]) => fields.user === 1 && fields.consumedAt === 1 && fields.expiresAt === 1
    );
    const ttlIndex = indexes.find(
      ([fields]) => fields.expiresAt === 1 && Object.keys(fields).length === 1
    );

    expect(hashIndex?.[1]).toMatchObject({
      unique: true,
      name: 'email_verification_token_hash_unique'
    });
    expect(userIndex?.[1].name).toBe('email_verification_user_lookup');
    expect(ttlIndex?.[1]).toMatchObject({
      expireAfterSeconds: 0,
      name: 'email_verification_expiry_ttl'
    });
  });

  it('excludes the token hash from normal queries and serialization', () => {
    const token = new EmailVerificationTokenModel(validToken);

    expect(token.schema.path('tokenHash').options.select).toBe(false);
    expect(token.toObject()).not.toHaveProperty('tokenHash');
    expect(token.toJSON()).not.toHaveProperty('tokenHash');
    expect(JSON.stringify(token)).not.toContain(validToken.tokenHash);
  });
});
