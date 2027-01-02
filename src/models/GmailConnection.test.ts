import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import {
  GmailConnectionModel,
  gmailConnectionSchema
} from './GmailConnection.js';

describe('GmailConnection model', () => {
  it('excludes encrypted credentials from queries and serialization', () => {
    expect(
      gmailConnectionSchema.path('encryptedAccessToken').options.select
    ).toBe(false);
    expect(
      gmailConnectionSchema.path('encryptedRefreshToken').options.select
    ).toBe(false);

    const connection = new GmailConnectionModel({
      _id: new Types.ObjectId(),
      user: new Types.ObjectId(),
      email: 'parent@example.com',
      encryptedAccessToken: 'encrypted-access',
      encryptedRefreshToken: 'encrypted-refresh',
      status: 'connected'
    });

    const json = connection.toJSON();
    expect(json.encryptedAccessToken).toBeUndefined();
    expect(json.encryptedRefreshToken).toBeUndefined();
  });

  it('prevents one Google account from being linked more than once', () => {
    expect(gmailConnectionSchema.indexes()).toContainEqual([
      { email: 1 },
      expect.objectContaining({ unique: true })
    ]);
  });

  it('defaults monitoring preferences to empty selections', () => {
    const connection = new GmailConnectionModel({
      user: new Types.ObjectId(),
      email: 'parent@example.com',
      encryptedAccessToken: 'encrypted-access',
      status: 'connected'
    });

    expect(connection.senderEmails).toEqual([]);
    expect(connection.labelIds).toEqual([]);
    expect(connection.blockedSenderEmails).toEqual([]);
    expect(connection.blockedLabelIds).toEqual([]);
    expect(connection.monitoringRevision).toBe(0);
    expect(connection.monitoringApproval).toBeUndefined();
    expect(gmailConnectionSchema.path('monitoringApproval').options.select).toBe(false);
  });
});
