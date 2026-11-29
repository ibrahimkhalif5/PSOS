import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  generateAuthUrlMock,
  getTokenMock,
  setCredentialsMock,
  getProfileMock,
  saveAuthorizationMock
} = vi.hoisted(() => ({
  generateAuthUrlMock: vi.fn(),
  getTokenMock: vi.fn(),
  setCredentialsMock: vi.fn(),
  getProfileMock: vi.fn(),
  saveAuthorizationMock: vi.fn()
}));

vi.mock('../config/env.js', () => ({
  getGmailOAuthConfiguration: () => ({
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    callbackUrl: 'http://localhost:4000/api/integrations/gmail/callback',
    tokenEncryptionKey: Buffer.alloc(32, 7)
  })
}));

vi.mock('./gmailConnections.js', () => ({
  saveGmailAuthorization: saveAuthorizationMock
}));

vi.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: class {
        generateAuthUrl = generateAuthUrlMock;
        getToken = getTokenMock;
        setCredentials = setCredentialsMock;
      }
    },
    gmail: () => ({ users: { getProfile: getProfileMock } })
  }
}));

import {
  completeGmailAuthorization,
  createGmailAuthorizationUrl,
  gmailReadonlyScope
} from './gmailOAuth.js';

beforeEach(() => {
  vi.clearAllMocks();
  generateAuthUrlMock.mockReturnValue('https://accounts.google.test/consent');
  getTokenMock.mockResolvedValue({
    tokens: {
      access_token: 'access-token',
      refresh_token: 'refresh-token',
      scope: gmailReadonlyScope
    }
  });
  getProfileMock.mockResolvedValue({
    data: { emailAddress: 'Parent.Example@gmail.com' }
  });
  saveAuthorizationMock.mockResolvedValue({
    id: '65f1a4b2c3d4e5f678901236',
    email: 'parent.example@gmail.com',
    status: 'connected'
  });
});

describe('Gmail OAuth provider flow', () => {
  it('requests offline read-only Gmail access and account selection', () => {
    const url = createGmailAuthorizationUrl('one-time-state');

    expect(url).toBe('https://accounts.google.test/consent');
    expect(generateAuthUrlMock).toHaveBeenCalledWith({
      access_type: 'offline',
      prompt: 'consent select_account',
      scope: [gmailReadonlyScope],
      state: 'one-time-state'
    });
  });

  it('exchanges the code, reads only the mailbox profile, and saves the Gmail identity', async () => {
    const result = await completeGmailAuthorization(
      '65f1a4b2c3d4e5f678901234',
      'authorization-code'
    );

    expect(getTokenMock).toHaveBeenCalledWith('authorization-code');
    expect(setCredentialsMock).toHaveBeenCalledWith(
      expect.objectContaining({ access_token: 'access-token' })
    );
    expect(getProfileMock).toHaveBeenCalledWith({ userId: 'me' });
    expect(saveAuthorizationMock).toHaveBeenCalledWith(
      '65f1a4b2c3d4e5f678901234',
      'parent.example@gmail.com',
      {
        access_token: 'access-token',
        refresh_token: 'refresh-token',
        scope: gmailReadonlyScope
      }
    );
    expect(result).not.toHaveProperty('access_token');
    expect(JSON.stringify(result)).not.toContain('refresh-token');
  });

  it('rejects a token exchange that does not return an access token', async () => {
    getTokenMock.mockResolvedValue({ tokens: {} });

    await expect(
      completeGmailAuthorization(
        '65f1a4b2c3d4e5f678901234',
        'authorization-code'
      )
    ).rejects.toThrow('Google OAuth did not return an access token.');
    expect(getProfileMock).not.toHaveBeenCalled();
  });

  it('rejects a token exchange that lacks the requested read-only scope', async () => {
    getTokenMock.mockResolvedValue({
      tokens: { access_token: 'access-token', scope: 'openid email' }
    });

    await expect(
      completeGmailAuthorization(
        '65f1a4b2c3d4e5f678901234',
        'authorization-code'
      )
    ).rejects.toThrow(
      'Google did not grant the required Gmail read-only scope.'
    );
    expect(getProfileMock).not.toHaveBeenCalled();
  });
});
