import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  PasswordResetTokenModel,
  passwordResetTokenSchema
} from './PasswordResetToken.js';

const createdAt = new Date('2026-12-01T12:00:00.000Z');
const validToken = {
  user: new Types.ObjectId(),
  tokenHash: 'a'.repeat(64),
  createdAt,
  expiresAt: new Date('2026-12-01T12:30:00.000Z'),
  consumedAt: null
};

describe('PasswordResetToken model', () => {
  it('accepts a valid challenge with explicit expiration and consumption state', async () => {
    const token = new PasswordResetTokenModel(validToken);

    await expect(token.validate()).resolves.toBeUndefined();
    expect(token.user).toEqual(validToken.user);
    expect(token.expiresAt).toEqual(validToken.expiresAt);
    expect(token.consumedAt).toBeNull();
  });

  it('requires a valid SHA-256 token hash and a later expiration', async () => {
    const missingHash = new PasswordResetTokenModel({
      ...validToken,
      tokenHash: undefined
    });
    const malformedHash = new PasswordResetTokenModel({
      ...validToken,
      tokenHash: 'raw-token'
    });
    const invalidExpiration = new PasswordResetTokenModel({
      ...validToken,
      expiresAt: createdAt
    });

    await expect(missingHash.validate()).rejects.toMatchObject({
      errors: { tokenHash: expect.anything() }
    });
    await expect(malformedHash.validate()).rejects.toMatchObject({
      errors: { tokenHash: expect.anything() }
    });
    await expect(invalidExpiration.validate()).rejects.toMatchObject({
      errors: { expiresAt: expect.anything() }
    });
  });

  it('declares unique-hash, user lookup, and TTL cleanup indexes', () => {
    const indexes = passwordResetTokenSchema.indexes();
    const hashIndex = indexes.find(([fields]) => fields.tokenHash === 1);
    const userIndex = indexes.find(
      ([fields]) => fields.user === 1 && fields.createdAt === 1
    );
    const ttlIndex = indexes.find(
      ([fields]) => fields.expiresAt === 1 && Object.keys(fields).length === 1
    );

    expect(hashIndex?.[1]).toMatchObject({
      unique: true,
      name: 'password_reset_token_hash_unique'
    });
    expect(userIndex?.[1].name).toBe('password_reset_user_lookup');
    expect(ttlIndex?.[1]).toMatchObject({
      expireAfterSeconds: 0,
      name: 'password_reset_token_expiry_ttl'
    });
  });

  it('does not select or serialize the token hash', () => {
    const token = new PasswordResetTokenModel(validToken);

    expect(token.schema.path('tokenHash').options.select).toBe(false);
    expect(token.toObject()).not.toHaveProperty('tokenHash');
    expect(token.toJSON()).not.toHaveProperty('tokenHash');
    expect(JSON.stringify(token)).not.toContain(validToken.tokenHash);
  });
});
