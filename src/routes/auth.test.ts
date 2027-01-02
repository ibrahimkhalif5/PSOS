import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const {
  registerUserMock,
  authenticateUserMock,
  authenticateWithGoogleMock,
  getAuthenticatedUserProfileMock,
  updateAuthenticatedUserProfileMock,
  verifyEmailTokenMock,
  createEmailVerificationChallengeMock,
  requestVerificationEmailMock,
  sendVerificationEmailMock,
  requestPasswordResetMock,
  completePasswordResetMock,
  requestAccountDeletionMock,
  resolveHouseholdAccessMock,
  createHouseholdMock
} = vi.hoisted(() => ({
  registerUserMock: vi.fn(),
  authenticateUserMock: vi.fn(),
  authenticateWithGoogleMock: vi.fn(),
  getAuthenticatedUserProfileMock: vi.fn(),
  updateAuthenticatedUserProfileMock: vi.fn(),
  verifyEmailTokenMock: vi.fn(),
  createEmailVerificationChallengeMock: vi.fn(),
  requestVerificationEmailMock: vi.fn(),
  sendVerificationEmailMock: vi.fn(),
  requestPasswordResetMock: vi.fn(),
  completePasswordResetMock: vi.fn(),
  requestAccountDeletionMock: vi.fn(),
  resolveHouseholdAccessMock: vi.fn(),
  createHouseholdMock: vi.fn()
}));

vi.mock('../services/registerUser.js', () => ({
  registerUser: registerUserMock
}));

vi.mock('../services/authenticateUser.js', () => ({
  authenticateUserWithEmailPassword: authenticateUserMock,
  getAuthenticatedUserProfile: getAuthenticatedUserProfileMock,
  updateAuthenticatedUserProfile: updateAuthenticatedUserProfileMock
}));

vi.mock('../services/googleIdentity.js', () => ({
  authenticateWithGoogle: authenticateWithGoogleMock
}));

vi.mock('../services/emailVerificationTokens.js', () => ({
  createEmailVerificationChallenge: createEmailVerificationChallengeMock
}));

vi.mock('../services/verificationEmail.js', () => ({
  sendVerificationEmail: sendVerificationEmailMock
}));

vi.mock('../services/requestVerificationEmail.js', () => ({
  requestVerificationEmail: requestVerificationEmailMock
}));

vi.mock('../services/verifyEmail.js', () => ({
  verifyEmailToken: verifyEmailTokenMock
}));

vi.mock('../services/passwordReset.js', () => ({
  requestPasswordReset: requestPasswordResetMock,
  completePasswordReset: completePasswordResetMock
}));

vi.mock('../services/accountDeletion.js', () => ({
  requestAccountDeletion: requestAccountDeletionMock
}));

vi.mock('../services/householdAccess.js', () => ({
  resolveHouseholdAccess: resolveHouseholdAccessMock
}));

vi.mock('../services/households.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../services/households.js')>();
  return { ...actual, createHousehold: createHouseholdMock };
});

import { app } from '../app.js';
import { logger } from '../lib/logger.js';
import {
  accountDeletionRateLimiter,
  passwordResetRateLimiter
} from '../lib/passwordResetRateLimit.js';

const minimumPolicyPassword = 'abcdef1!';

function registrationBody() {
  return {
    firstName: ' Maya ',
    lastName: ' Chen ',
    email: '  Maya.Chen@Example.COM  ',
    password: 'P@ssw0rd-Example',
    ageConfirmed: true,
    acceptTermsOfService: true,
    acceptPrivacyPolicy: true
  };
}

beforeEach(() => {
  registerUserMock.mockReset();
  authenticateUserMock.mockReset();
  authenticateWithGoogleMock.mockReset();
  getAuthenticatedUserProfileMock.mockReset();
  updateAuthenticatedUserProfileMock.mockReset();
  verifyEmailTokenMock.mockReset();
  createEmailVerificationChallengeMock.mockReset();
  requestVerificationEmailMock.mockReset();
  sendVerificationEmailMock.mockReset();
  requestPasswordResetMock.mockReset();
  completePasswordResetMock.mockReset();
  requestAccountDeletionMock.mockReset();
  resolveHouseholdAccessMock.mockReset();
  createHouseholdMock.mockReset();
  passwordResetRateLimiter.clear();
  accountDeletionRateLimiter.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  passwordResetRateLimiter.clear();
  accountDeletionRateLimiter.clear();
});

describe('POST /api/auth/google', () => {
  const user = {
    id: '65f1a4b2c3d4e5f678901234',
    firstName: 'Maya',
    lastName: 'Chen',
    email: 'maya.chen@example.com',
    emailVerified: true
  };
  const body = {
    credential: 'synthetic-google-id-token',
    ageConfirmed: true,
    acceptTermsOfService: true,
    acceptPrivacyPolicy: true
  };

  it('creates a cookie session for a verified Google identity', async () => {
    authenticateWithGoogleMock.mockResolvedValue({
      status: 'authenticated',
      user,
      isNewUser: true
    });
    getAuthenticatedUserProfileMock.mockResolvedValue(user);
    const client = request.agent(app);

    const signIn = await client
      .post('/api/auth/google')
      .set('Origin', 'http://localhost:3000')
      .send(body);

    expect(signIn.status).toBe(200);
    expect(signIn.body).toEqual({ data: { user, isNewUser: true } });
    expect(String(signIn.headers['set-cookie'])).toContain('parentsos.sid=');
    expect(authenticateWithGoogleMock).toHaveBeenCalledWith(body);
    expect(JSON.stringify(signIn.body)).not.toContain('synthetic-google-id-token');
    expect(JSON.stringify(signIn.body)).not.toContain('googleSubject');

    const currentUser = await client.get('/api/auth/me');
    expect(currentUser.status).toBe(200);
    expect(currentUser.body).toEqual({ data: { user } });
  });

  it('creates the same authenticated session for a returning Google user without consent fields', async () => {
    authenticateWithGoogleMock.mockResolvedValue({
      status: 'authenticated',
      user,
      isNewUser: false
    });
    getAuthenticatedUserProfileMock.mockResolvedValue(user);
    const client = request.agent(app);

    const signIn = await client
      .post('/api/auth/google')
      .set('Origin', 'http://localhost:3000')
      .send({ credential: 'fresh-returning-google-id-token' });

    expect(signIn.status).toBe(200);
    expect(signIn.body).toEqual({ data: { user, isNewUser: false } });
    expect(String(signIn.headers['set-cookie'])).toContain('parentsos.sid=');
    expect(authenticateWithGoogleMock).toHaveBeenCalledWith({
      credential: 'fresh-returning-google-id-token'
    });
    expect((await client.get('/api/auth/me')).body).toEqual({ data: { user } });
  });

  it('rejects unapproved origins and invalid request shapes', async () => {
    const unapprovedOrigin = await request(app)
      .post('/api/auth/google')
      .set('Origin', 'https://attacker.example')
      .send(body);
    const unexpectedField = await request(app)
      .post('/api/auth/google')
      .set('Origin', 'http://localhost:3000')
      .send({ ...body, role: 'admin' });

    expect(unapprovedOrigin.status).toBe(403);
    expect(unapprovedOrigin.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    expect(unexpectedField.status).toBe(400);
    expect(unexpectedField.body.error.code).toBe('VALIDATION_ERROR');
    expect(authenticateWithGoogleMock).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid-credential', 401, 'GOOGLE_CREDENTIAL_INVALID'],
    ['consent-required', 400, 'GOOGLE_REGISTRATION_CONSENT_REQUIRED'],
    ['account-conflict', 409, 'GOOGLE_ACCOUNT_CONFLICT'],
    ['profile-incomplete', 400, 'GOOGLE_PROFILE_INCOMPLETE'],
    ['configuration-missing', 503, 'GOOGLE_SIGN_IN_UNAVAILABLE'],
    ['configuration-mismatch', 503, 'GOOGLE_SIGN_IN_CONFIGURATION'],
    ['verification-unavailable', 503, 'GOOGLE_SIGN_IN_UNAVAILABLE'],
    ['policy-configuration-missing', 503, 'GOOGLE_SIGN_IN_UNAVAILABLE']
  ])('returns a controlled response for %s', async (status, httpStatus, code) => {
    authenticateWithGoogleMock.mockResolvedValue({ status });

    const response = await request(app)
      .post('/api/auth/google')
      .set('Origin', 'http://localhost:3000')
      .send(body);

    expect(response.status).toBe(httpStatus);
    expect(response.body.error.code).toBe(code);
  });
});

describe('POST /api/auth/forgot-password', () => {
  it('returns the same generic response for valid account lookup outcomes', async () => {
    const body = { email: '  Parent@Example.TEST  ' };
    const first = await request(app)
      .post('/api/auth/forgot-password')
      .send(body);
    const second = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'unknown@example.test' });

    expect(first.status).toBe(202);
    expect(second.status).toBe(202);
    expect(first.body).toEqual(second.body);
    expect(first.body.message).not.toContain('parent@example.test');
    expect(requestPasswordResetMock).toHaveBeenNthCalledWith(
      1,
      'parent@example.test'
    );
    expect(requestPasswordResetMock).toHaveBeenNthCalledWith(
      2,
      'unknown@example.test'
    );
  });

  it('rejects invalid addresses and unexpected fields', async () => {
    const invalidEmail = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'not-an-email' });
    const extraField = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'parent@example.test', role: 'admin' });

    expect(invalidEmail.status).toBe(400);
    expect(invalidEmail.body.error.details.email).toBeDefined();
    expect(extraField.status).toBe(400);
    expect(extraField.body.error.details.body).toBeDefined();
    expect(requestPasswordResetMock).not.toHaveBeenCalled();
  });

  it('rate limits repeated requests from the same IP', async () => {
    for (let index = 0; index < 10; index += 1) {
      const response = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'parent@example.test' });
      expect(response.status).toBe(202);
    }

    const limited = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'parent@example.test' });

    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('PASSWORD_RESET_RATE_LIMITED');
    expect(requestPasswordResetMock).toHaveBeenCalledTimes(10);
  });
});

describe('POST /api/auth/reset-password', () => {
  const token = Buffer.alloc(32, 7).toString('base64url');

  it('completes a valid reset without returning the raw token', async () => {
    completePasswordResetMock.mockResolvedValue({ status: 'reset' });

    const response = await request(app)
      .post('/api/auth/reset-password')
      .send({ token, newPassword: minimumPolicyPassword });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Password has been reset successfully.');
    expect(JSON.stringify(response.body)).not.toContain(token);
    expect(completePasswordResetMock).toHaveBeenCalledWith(
      token,
      minimumPolicyPassword
    );
  });

  it('returns one generic error for expired, reused, and invalid tokens', async () => {
    completePasswordResetMock.mockResolvedValue({ status: 'invalid-token' });
    const response = await request(app)
      .post('/api/auth/reset-password')
      .send({ token, newPassword: 'new-password-63' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_PASSWORD_RESET_TOKEN');
    expect(response.body.error.message).toContain('invalid, expired, or');
  });

  it('validates password policy and rejects unexpected fields', async () => {
    const shortPassword = await request(app)
      .post('/api/auth/reset-password')
      .send({ token, newPassword: 'short' });
    const extraField = await request(app)
      .post('/api/auth/reset-password')
      .send({ token, newPassword: 'new-password-63', email: 'parent@example.test' });

    expect(shortPassword.status).toBe(400);
    expect(shortPassword.body.error.details.newPassword).toBeDefined();
    expect(extraField.status).toBe(400);
    expect(extraField.body.error.details.body).toBeDefined();
    expect(completePasswordResetMock).not.toHaveBeenCalled();
  });
});

describe('new password policy', () => {
  it.each([
    ['numbers only', '12345678', 'Must include at least one letter. Must include at least one special character.'],
    ['letters only', 'abcdefgh', 'Must include at least one number. Must include at least one special character.'],
    ['missing a special character', 'abcdef12', 'Must include at least one special character.'],
    ['whitespace in place of a special character', 'abcdef1 \t', 'Must include at least one special character.'],
    ['missing a number', 'abcdefg!', 'Must include at least one number.'],
    ['missing a letter', '1234567!', 'Must include at least one letter.'],
    ['shorter than eight characters', 'abcde1!', 'Must be between 8 and 32 characters.'],
    ['longer than 32 characters', `${'a'.repeat(31)}1!`, 'Must be between 8 and 32 characters.']
  ])('reports the same requirements when the password is %s', async (_label, password, message) => {
    const registration = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), password });
    const reset = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: Buffer.alloc(32, 7).toString('base64url'), newPassword: password });

    expect(registration.status).toBe(400);
    expect(registration.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: { password: message }
    });
    expect(reset.status).toBe(400);
    expect(reset.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: { newPassword: message }
    });
    expect(registerUserMock).not.toHaveBeenCalled();
    expect(completePasswordResetMock).not.toHaveBeenCalled();
  });
});

describe('POST /api/auth/login', () => {
  const user = {
    id: '65f1a4b2c3d4e5f678901234',
    firstName: 'Maya',
    lastName: 'Chen',
    email: 'maya.chen@example.com',
    emailVerified: true
  };
  const loginBody = {
    email: ' Maya.Chen@Example.COM ',
    password: 'P@ssw0rd-Example'
  };

  it.each([
    ['current policy', loginBody.password],
    ['legacy policy', 'legacyletters']
  ])('authenticates a verified account and creates a safe session cookie under the %s', async (_policy, password) => {
    authenticateUserMock.mockResolvedValue({ status: 'authenticated', user });
    getAuthenticatedUserProfileMock.mockResolvedValue(user);
    const client = request.agent(app);

    const login = await client
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ ...loginBody, password });

    expect(login.status).toBe(200);
    expect(login.body).toEqual({ data: { user } });
    expect(String(login.headers['set-cookie'])).toContain('parentsos.sid=');
    expect(String(login.headers['set-cookie'])).toContain('HttpOnly');
    expect(String(login.headers['set-cookie'])).toContain('SameSite=Lax');
    expect(authenticateUserMock).toHaveBeenCalledWith(
      'maya.chen@example.com',
      password
    );
    expect(JSON.stringify(login.body)).not.toContain('passwordHash');
    expect(JSON.stringify(login.body)).not.toContain('registrationMethod');

    const currentUser = await client.get('/api/auth/me');
    expect(currentUser.status).toBe(200);
    expect(currentUser.body).toEqual({ data: { user } });
    expect(getAuthenticatedUserProfileMock).toHaveBeenCalledWith(user.id);
  });

  it('returns generic credentials errors for incorrect credentials', async () => {
    authenticateUserMock.mockResolvedValue({ status: 'invalid-credentials' });

    const response = await request(app)
      .post('/api/auth/login')
      .send(loginBody);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(response.body.error.message).toBe('Email or password is incorrect.');
    expect(JSON.stringify(response.body)).not.toContain('maya.chen@example.com');
  });

  it('rejects accounts whose email is not verified', async () => {
    authenticateUserMock.mockResolvedValue({ status: 'email-not-verified' });

    const response = await request(app)
      .post('/api/auth/login')
      .send(loginBody);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('validates missing and malformed login inputs', async () => {
    const missing = await request(app).post('/api/auth/login').send({});
    const invalidEmail = await request(app)
      .post('/api/auth/login')
      .send({ ...loginBody, email: 'not-an-email' });
    const missingPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'maya@example.com' });

    expect(missing.status).toBe(400);
    expect(invalidEmail.status).toBe(400);
    expect(missingPassword.status).toBe(400);
    expect(authenticateUserMock).not.toHaveBeenCalled();
  });

  it('rejects unapproved browser origins', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://attacker.example')
      .send(loginBody);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    expect(authenticateUserMock).not.toHaveBeenCalled();
  });
});

describe('GET /api/auth/me and POST /api/auth/logout', () => {
  const user = {
    id: '65f1a4b2c3d4e5f678901234',
    firstName: 'Maya',
    lastName: 'Chen',
    email: 'maya.chen@example.com',
    emailVerified: true
  };

  it('returns 401 when there is no authenticated session', async () => {
    const response = await request(app).get('/api/auth/me');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    expect(getAuthenticatedUserProfileMock).not.toHaveBeenCalled();
  });

  it('destroys the session, clears the cookie, and denies access afterward', async () => {
    authenticateUserMock.mockResolvedValue({ status: 'authenticated', user });
    getAuthenticatedUserProfileMock.mockResolvedValue(user);
    const client = request.agent(app);

    const login = await client
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email: user.email, password: 'P@ssw0rd-Example' });
    expect(login.status).toBe(200);

    const logout = await client
      .post('/api/auth/logout')
      .set('Origin', 'http://localhost:3000');

    expect(logout.status).toBe(204);
    expect(String(logout.headers['set-cookie'])).toContain('parentsos.sid=');
    expect(String(logout.headers['set-cookie'])).toContain('Expires=');

    const afterLogout = await client.get('/api/auth/me');
    expect(afterLogout.status).toBe(401);
    expect(getAuthenticatedUserProfileMock).not.toHaveBeenCalled();

    const repeatedLogout = await client
      .post('/api/auth/logout')
      .set('Origin', 'http://localhost:3000');
    expect(repeatedLogout.status).toBe(204);
  });
});

describe('PATCH /api/auth/me', () => {
  const user = {
    id: '65f1a4b2c3d4e5f678901234',
    firstName: 'Maya',
    lastName: 'Chen',
    email: 'maya.chen@example.com',
    emailVerified: true
  };

  async function createAuthenticatedClient() {
    authenticateUserMock.mockResolvedValue({ status: 'authenticated', user });
    const client = request.agent(app);
    const login = await client
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email: user.email, password: 'P@ssw0rd-Example' });
    expect(login.status).toBe(200);
    return client;
  }

  it('requires an authenticated session', async () => {
    const response = await request(app)
      .patch('/api/auth/me')
      .set('Origin', 'http://localhost:3000')
      .send({ firstName: 'Taylor' });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    expect(updateAuthenticatedUserProfileMock).not.toHaveBeenCalled();
  });

  it('rejects an unapproved origin', async () => {
    const response = await request(app)
      .patch('/api/auth/me')
      .set('Origin', 'https://attacker.example')
      .send({ firstName: 'Taylor' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    expect(updateAuthenticatedUserProfileMock).not.toHaveBeenCalled();
  });

  it('updates one name and returns the safe profile shape', async () => {
    const updatedUser = { ...user, firstName: 'Taylor' };
    updateAuthenticatedUserProfileMock.mockResolvedValue(updatedUser);
    const client = await createAuthenticatedClient();

    const response = await client
      .patch('/api/auth/me')
      .set('Origin', 'http://localhost:3000')
      .send({ firstName: ' Taylor ' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { user: updatedUser } });
    expect(updateAuthenticatedUserProfileMock).toHaveBeenCalledWith(
      user.id,
      { firstName: 'Taylor' }
    );
  });

  it('clears lastName when the request supplies a blank value', async () => {
    const { lastName: _lastName, ...firstNameOnlyUser } = user;
    updateAuthenticatedUserProfileMock.mockResolvedValue(firstNameOnlyUser);
    const client = await createAuthenticatedClient();

    const response = await client
      .patch('/api/auth/me')
      .set('Origin', 'http://localhost:3000')
      .send({ lastName: '  ' });

    expect(response.status).toBe(200);
    expect(response.body.data.user).toEqual(firstNameOnlyUser);
    expect(response.body.data.user).not.toHaveProperty('lastName');
    expect(updateAuthenticatedUserProfileMock).toHaveBeenCalledWith(
      user.id,
      { lastName: null }
    );
  });

  it.each([
    {
      name: 'blank firstName',
      body: { firstName: '  ' },
      field: 'firstName'
    },
    {
      name: 'invalid firstName type',
      body: { firstName: 42 },
      field: 'firstName'
    },
    {
      name: 'invalid lastName type',
      body: { lastName: 42 },
      field: 'lastName'
    },
    {
      name: 'protected fields',
      body: { firstName: 'Taylor', role: 'admin' },
      field: 'body'
    },
    {
      name: 'empty update',
      body: {},
      field: 'body'
    }
  ])('rejects $name without calling the update service', async ({ body, field }) => {
    const client = await createAuthenticatedClient();
    const response = await client
      .patch('/api/auth/me')
      .set('Origin', 'http://localhost:3000')
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details[field]).toEqual(expect.any(String));
    expect(updateAuthenticatedUserProfileMock).not.toHaveBeenCalled();
  });
});

describe('POST /api/auth/register', () => {
  it('returns a safe success response for a created account', async () => {
    registerUserMock.mockResolvedValue({
      status: 'created',
      id: '65f1a4b2c3d4e5f678901234',
      email: 'maya.chen@example.com'
    });
    createEmailVerificationChallengeMock.mockResolvedValue({
      rawToken: 'synthetic-raw-verification-token'
    });

    const body = { ...registrationBody(), password: minimumPolicyPassword };
    const response = await request(app).post('/api/auth/register').send(body);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      message: 'Account created. Email verification is required before sign-in.',
      data: {
        user: {
          id: '65f1a4b2c3d4e5f678901234',
          email: 'maya.chen@example.com',
          emailVerified: false
        }
      }
    });
    expect(JSON.stringify(response.body)).not.toContain(body.password);
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    expect(createEmailVerificationChallengeMock).toHaveBeenCalledWith(
      expect.objectContaining({ emailVerifiedAt: null })
    );
    expect(sendVerificationEmailMock).toHaveBeenCalledWith(
      'maya.chen@example.com',
      'synthetic-raw-verification-token'
    );
    expect(registerUserMock).toHaveBeenCalledWith(
      expect.objectContaining({
        firstName: 'Maya',
        lastName: 'Chen',
        email: 'maya.chen@example.com',
        password: body.password,
        ageConfirmed: true,
        acceptTermsOfService: true,
        acceptPrivacyPolicy: true
      })
    );
  });

  it('keeps account creation successful when verification email delivery fails', async () => {
    registerUserMock.mockResolvedValue({
      status: 'created',
      id: '65f1a4b2c3d4e5f678901234',
      email: 'maya.chen@example.com'
    });
    createEmailVerificationChallengeMock.mockResolvedValue({
      rawToken: 'synthetic-raw-verification-token'
    });
    sendVerificationEmailMock.mockRejectedValue(
      new Error('RESEND_API_KEY=private-provider-error')
    );
    const errorLog = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    const response = await request(app)
      .post('/api/auth/register')
      .send(registrationBody());

    expect(response.status).toBe(201);
    expect(response.body.data.user.emailVerified).toBe(false);
    expect(JSON.stringify(response.body)).not.toContain('private-provider-error');
    expect(errorLog).toHaveBeenCalledWith(
      'Registration verification email could not be delivered'
    );
  });

  it('rejects a missing first name', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), firstName: ' ' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.firstName).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it.each([
    ['omitted', undefined],
    ['blank', '   ']
  ])('accepts a %s last name during registration', async (_label, lastName) => {
    registerUserMock.mockResolvedValue({
      status: 'created',
      id: '65f1a4b2c3d4e5f678901234',
      email: 'maya.chen@example.com'
    });
    createEmailVerificationChallengeMock.mockResolvedValue({
      rawToken: 'synthetic-raw-verification-token'
    });
    const body = { ...registrationBody(), lastName };

    const response = await request(app).post('/api/auth/register').send(body);

    expect(response.status).toBe(201);
    expect(response.body.data.user.emailVerified).toBe(false);
    const registrationInput = registerUserMock.mock.calls[0]?.[0];
    expect(registrationInput).toMatchObject({
      firstName: 'Maya',
      email: 'maya.chen@example.com',
      password: body.password,
      ageConfirmed: true,
      acceptTermsOfService: true,
      acceptPrivacyPolicy: true
    });
    expect(registrationInput).not.toHaveProperty('lastName');
    expect(createEmailVerificationChallengeMock).toHaveBeenCalledOnce();
    expect(sendVerificationEmailMock).toHaveBeenCalledWith(
      'maya.chen@example.com',
      'synthetic-raw-verification-token'
    );
  });

  it('rejects a non-string last name', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), lastName: 42 });

    expect(response.status).toBe(400);
    expect(response.body.error.details.lastName).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid email', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), email: 'invalid-email' });

    expect(response.status).toBe(400);
    expect(response.body.error.details.email).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('rejects passwords shorter than eight characters', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), password: 'short7!' });

    expect(response.status).toBe(400);
    expect(response.body.error.details.password).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('rejects passwords longer than 32 characters', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), password: 'x'.repeat(33) });

    expect(response.status).toBe(400);
    expect(response.body.error.details.password).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('requires explicit age confirmation', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), ageConfirmed: undefined });

    expect(response.status).toBe(400);
    expect(response.body.error.details.ageConfirmed).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('rejects false age confirmation', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), ageConfirmed: false });

    expect(response.status).toBe(400);
    expect(response.body.error.details.ageConfirmed).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('rejects incorrectly typed age confirmation', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), ageConfirmed: 'true' });

    expect(response.status).toBe(400);
    expect(response.body.error.details.ageConfirmed).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('requires explicit Terms of Service acceptance', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), acceptTermsOfService: undefined });

    expect(response.status).toBe(400);
    expect(response.body.error.details.acceptTermsOfService).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('rejects Terms of Service acceptance set to false', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), acceptTermsOfService: false });

    expect(response.status).toBe(400);
    expect(response.body.error.details.acceptTermsOfService).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('requires explicit Privacy Policy acceptance', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), acceptPrivacyPolicy: undefined });

    expect(response.status).toBe(400);
    expect(response.body.error.details.acceptPrivacyPolicy).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('rejects Privacy Policy acceptance set to false', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), acceptPrivacyPolicy: false });

    expect(response.status).toBe(400);
    expect(response.body.error.details.acceptPrivacyPolicy).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('rejects unknown and privileged fields', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        ...registrationBody(),
        _id: 'client-controlled-id',
        passwordHash: 'client-controlled-hash',
        registrationMethod: 'google',
        emailVerifiedAt: '2026-01-01T00:00:00.000Z',
        isAdmin: true
      });

    expect(response.status).toBe(400);
    expect(response.body.error.details.body).toBeDefined();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('returns a controlled conflict response for duplicate accounts', async () => {
    registerUserMock.mockResolvedValue({ status: 'duplicate' });

    const response = await request(app)
      .post('/api/auth/register')
      .send(registrationBody());

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: 'REGISTRATION_CONFLICT',
        message: 'Unable to register using the supplied details.'
      }
    });
    expect(JSON.stringify(response.body)).not.toContain('maya.chen@example.com');
  });

  it('returns a safe server error when registration fails unexpectedly', async () => {
    registerUserMock.mockRejectedValue(
      new Error('mongodb://user:secret@example.invalid/database')
    );
    const errorLog = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    const response = await request(app)
      .post('/api/auth/register')
      .send(registrationBody());

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('secret');
    expect(errorLog).toHaveBeenCalledWith('Registration request failed');
  });

  it('returns unavailable when policy configuration is missing', async () => {
    registerUserMock.mockResolvedValue({ status: 'policy-configuration-missing' });

    const response = await request(app)
      .post('/api/auth/register')
      .send(registrationBody());

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('REGISTRATION_UNAVAILABLE');
  });

  it('returns a controlled error for malformed JSON', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"firstName":');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON.'
      }
    });
    expect(registerUserMock).not.toHaveBeenCalled();
  });
});

describe('/api/auth/account-deletion', () => {
  const user = {
    id: '65f1a4b2c3d4e5f678901234',
    firstName: 'Maya',
    lastName: 'Chen',
    email: 'maya.chen@example.com',
    emailVerified: true
  };
  const body = {
    confirmDeletion: true,
    scope: 'account',
    reason: 'privacy_concerns',
    currentPassword: 'P@ssw0rd-Example'
  };

  async function signedInClient() {
    authenticateUserMock.mockResolvedValue({ status: 'authenticated', user });
    const client = request.agent(app);
    const login = await client
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email: user.email, password: body.currentPassword });
    expect(login.status).toBe(200);
    return client;
  }

  it('deletes the account, clears the session, and reports completed deletion', async () => {
    requestAccountDeletionMock.mockResolvedValue({ status: 'deleted' });
    const client = await signedInClient();

    const response = await client
      .post('/api/auth/account-deletion')
      .set('Origin', 'http://localhost:3000')
      .send(body);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: {
        deletionCompleted: true,
        alreadyDeleted: false
      }
    });
    expect(String(response.headers['set-cookie'])).toContain('Expires=');
    expect((await client.get('/api/auth/me')).status).toBe(401);
    expect(requestAccountDeletionMock).toHaveBeenCalledWith(
      user.id,
      body,
      undefined
    );
  });

  it.each([undefined, ''])('passes verified Google session authentication with an omitted or empty password', async (currentPassword) => {
    authenticateWithGoogleMock.mockResolvedValue({
      status: 'authenticated',
      user,
      isNewUser: false
    });
    requestAccountDeletionMock.mockResolvedValue({ status: 'deleted' });
    const client = request.agent(app);
    const login = await client
      .post('/api/auth/google')
      .set('Origin', 'http://localhost:3000')
      .send({
        credential: 'synthetic-google-id-token',
        ageConfirmed: true,
        acceptTermsOfService: true,
        acceptPrivacyPolicy: true
      });
    expect(login.status).toBe(200);

    const response = await client
      .post('/api/auth/account-deletion')
      .set('Origin', 'http://localhost:3000')
      .send({
        confirmDeletion: true,
        scope: 'account',
        reason: 'privacy_concerns',
        ...(currentPassword === undefined ? {} : { currentPassword })
      });

    expect(response.status).toBe(200);
    expect(requestAccountDeletionMock).toHaveBeenCalledWith(
      user.id,
      {
        confirmDeletion: true,
        scope: 'account',
        reason: 'privacy_concerns',
        ...(currentPassword === undefined ? {} : { currentPassword })
      },
      { userId: user.id, authenticatedAt: expect.any(Number) }
    );
  });

  it('does not carry Google authentication into a subsequent password session', async () => {
    authenticateWithGoogleMock.mockResolvedValue({
      status: 'authenticated',
      user,
      isNewUser: false
    });
    const otherUser = { ...user, id: '65f1a4b2c3d4e5f678901236' };
    authenticateUserMock.mockResolvedValue({
      status: 'authenticated',
      user: otherUser
    });
    requestAccountDeletionMock.mockResolvedValue({
      status: 'google-reauthentication-required'
    });

    const client = request.agent(app);
    await client
      .post('/api/auth/google')
      .set('Origin', 'http://localhost:3000')
      .send({ credential: 'synthetic-google-id-token' });
    const passwordLogin = await client
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email: otherUser.email, password: body.currentPassword });
    expect(passwordLogin.status).toBe(200);

    const deletion = await client
      .post('/api/auth/account-deletion')
      .set('Origin', 'http://localhost:3000')
      .send(body);

    expect(deletion.status).toBe(403);
    expect(deletion.body.error.code).toBe('GOOGLE_REAUTHENTICATION_REQUIRED');
    expect(requestAccountDeletionMock).toHaveBeenLastCalledWith(
      otherUser.id,
      body,
      undefined
    );
  });

  it('does not carry Google authentication into another session or password login', async () => {
    authenticateWithGoogleMock.mockResolvedValue({
      status: 'authenticated',
      user,
      isNewUser: false
    });
    const googleClient = request.agent(app);
    await googleClient
      .post('/api/auth/google')
      .set('Origin', 'http://localhost:3000')
      .send({ credential: 'synthetic-google-id-token' });

    const passwordClient = await signedInClient();
    requestAccountDeletionMock.mockResolvedValue({ status: 'google-reauthentication-required' });
    const otherSession = await passwordClient
      .post('/api/auth/account-deletion')
      .set('Origin', 'http://localhost:3000')
      .send(body);
    expect(otherSession.body.error.code).toBe('GOOGLE_REAUTHENTICATION_REQUIRED');
    expect(requestAccountDeletionMock).toHaveBeenLastCalledWith(user.id, body, undefined);

    const otherUser = { ...user, id: '65f1a4b2c3d4e5f678901236' };
    authenticateUserMock.mockResolvedValue({ status: 'authenticated', user: otherUser });
    const login = await googleClient
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email: otherUser.email, password: body.currentPassword });
    expect(login.status).toBe(200);
    await googleClient
      .post('/api/auth/account-deletion')
      .set('Origin', 'http://localhost:3000')
      .send(body);
    expect(requestAccountDeletionMock).toHaveBeenLastCalledWith(otherUser.id, body, undefined);
  });

  it('requires authentication and explicit valid confirmation', async () => {
    const unauthenticated = await request(app)
      .post('/api/auth/account-deletion')
      .set('Origin', 'http://localhost:3000')
      .send(body);
    expect(unauthenticated.status).toBe(401);

    const client = await signedInClient();
    const missingConfirmation = await client
      .post('/api/auth/account-deletion')
      .set('Origin', 'http://localhost:3000')
      .send({ ...body, confirmDeletion: false });
    expect(missingConfirmation.status).toBe(400);
    expect(missingConfirmation.body.error.details.confirmDeletion).toBeDefined();
    expect(requestAccountDeletionMock).not.toHaveBeenCalled();
  });

  it('treats a repeated request from a stale session as already deleted', async () => {
    requestAccountDeletionMock.mockResolvedValue({ status: 'already-deleted' });
    const client = await signedInClient();
    const response = await client
      .post('/api/auth/account-deletion')
      .set('Origin', 'http://localhost:3000')
      .send(body);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: {
        deletionCompleted: true,
        alreadyDeleted: true
      }
    });
    expect((await client.get('/api/auth/me')).status).toBe(401);
  });

  it.each([
    ['reauthentication-required', 403, 'RECENT_AUTHENTICATION_REQUIRED'],
    ['google-reauthentication-required', 403, 'GOOGLE_REAUTHENTICATION_REQUIRED'],
    ['invalid-credentials', 401, 'INVALID_CREDENTIALS'],
    ['household-owner-required', 403, 'HOUSEHOLD_OWNER_REQUIRED'],
    ['coparent-account', 403, 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED'],
    ['shared-household', 409, 'SHARED_HOUSEHOLD_DELETION_BLOCKED']
  ])('maps %s to a safe client error', async (status, httpStatus, code) => {
    requestAccountDeletionMock.mockResolvedValue({ status });
    const client = await signedInClient();

    const response = await client
      .post('/api/auth/account-deletion')
      .set('Origin', 'http://localhost:3000')
      .send(body);

    expect(response.status).toBe(httpStatus);
    expect(response.body.error.code).toBe(code);
  });

  it('allows registration, deletion, old-session denial, and same-email re-registration', async () => {
    const originalUser = { ...user, id: '65f1a4b2c3d4e5f678901234' };
    const replacementUser = { ...user, id: '65f1a4b2c3d4e5f678901236' };
    registerUserMock
      .mockResolvedValueOnce({
        status: 'created',
        id: originalUser.id,
        email: originalUser.email
      })
      .mockResolvedValueOnce({
        status: 'created',
        id: replacementUser.id,
        email: replacementUser.email
      });
    createEmailVerificationChallengeMock
      .mockResolvedValueOnce({ rawToken: 'synthetic-first-verification-token' })
      .mockResolvedValueOnce({ rawToken: 'synthetic-second-verification-token' });
    verifyEmailTokenMock.mockResolvedValue({ status: 'verified' });
    authenticateUserMock
      .mockResolvedValueOnce({ status: 'authenticated', user: originalUser })
      .mockResolvedValueOnce({ status: 'invalid-credentials' })
      .mockResolvedValueOnce({ status: 'authenticated', user: replacementUser });
    requestAccountDeletionMock.mockResolvedValue({ status: 'deleted' });
    const client = request.agent(app);

    const firstRegistration = await client
      .post('/api/auth/register')
      .send(registrationBody());
    expect(firstRegistration.status).toBe(201);
    expect(firstRegistration.body.data.user.id).toBe(originalUser.id);
    await client
      .post('/api/auth/verify-email')
      .send({ token: 'synthetic-first-verification-token' });
    const firstLogin = await client
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email: originalUser.email, password: registrationBody().password });
    expect(firstLogin.status).toBe(200);

    const deletion = await client
      .post('/api/auth/account-deletion')
      .set('Origin', 'http://localhost:3000')
      .send(body);
    expect(deletion.status).toBe(200);
    expect(deletion.body.data.deletionCompleted).toBe(true);
    expect((await client.get('/api/auth/me')).status).toBe(401);

    const oldCredentials = await client
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email: originalUser.email, password: registrationBody().password });
    expect(oldCredentials.status).toBe(401);
    expect(oldCredentials.body.error.code).toBe('INVALID_CREDENTIALS');

    const secondRegistration = await client
      .post('/api/auth/register')
      .send(registrationBody());
    expect(secondRegistration.status).toBe(201);
    expect(secondRegistration.body.data.user.id).toBe(replacementUser.id);
    expect(secondRegistration.body.data.user.id).not.toBe(originalUser.id);
    await client
      .post('/api/auth/verify-email')
      .send({ token: 'synthetic-second-verification-token' });
    const secondLogin = await client
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email: replacementUser.email, password: registrationBody().password });
    expect(secondLogin.status).toBe(200);

    resolveHouseholdAccessMock.mockResolvedValueOnce(null).mockResolvedValueOnce({
      role: 'owner',
      household: { id: '65f1a4b2c3d4e5f678901237' }
    });
    expect((await client.get('/api/households/me')).status).toBe(404);
    createHouseholdMock.mockResolvedValue({
      status: 'created',
      household: { id: '65f1a4b2c3d4e5f678901237' }
    });
    const newHousehold = await client
      .post('/api/households')
      .set('Origin', 'http://localhost:3000')
      .send({});
    expect(newHousehold.status).toBe(201);
    expect((await client.get('/api/households/me')).status).toBe(200);
    expect(registerUserMock).toHaveBeenCalledTimes(2);
    expect(registerUserMock.mock.calls[0][0]).toMatchObject({
      email: originalUser.email,
      password: registrationBody().password
    });
    expect(registerUserMock.mock.calls[1][0]).toMatchObject({
      email: originalUser.email,
      password: registrationBody().password
    });
  });

  it('removes the obsolete status endpoint', async () => {
    const response = await request(app).get('/api/auth/account-deletion');
    expect(response.status).toBe(404);
  });
});

describe('POST /api/auth/resend-verification', () => {
  const genericResponse = {
    message: 'If the address is eligible, a verification email will be sent shortly.'
  };

  it('normalizes the email and always returns the enumeration-safe response', async () => {
    requestVerificationEmailMock.mockResolvedValue(undefined);

    const response = await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: '  Maya.Chen@Example.COM  ' });

    expect(response.status).toBe(202);
    expect(response.body).toEqual(genericResponse);
    expect(requestVerificationEmailMock).toHaveBeenCalledWith(
      'maya.chen@example.com'
    );
    expect(JSON.stringify(response.body)).not.toContain('maya.chen@example.com');
  });

  it('rejects invalid addresses without calling the resend service', async () => {
    const response = await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: 'not-an-email' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(requestVerificationEmailMock).not.toHaveBeenCalled();
  });

  it('returns the same generic response when resend delivery fails', async () => {
    requestVerificationEmailMock.mockRejectedValue(
      new Error('RESEND_API_KEY=private-provider-error')
    );
    const errorLog = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    const response = await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: 'maya.chen@example.com' });

    expect(response.status).toBe(202);
    expect(response.body).toEqual(genericResponse);
    expect(JSON.stringify(response.body)).not.toContain('private-provider-error');
    expect(errorLog).toHaveBeenCalledWith(
      'Verification email request could not be completed'
    );
  });
});

describe('POST /api/auth/verify-email', () => {
  const token = Buffer.alloc(32, 7).toString('base64url');

  it('returns a safe success response for a valid token', async () => {
    verifyEmailTokenMock.mockResolvedValue({ status: 'verified' });

    const response = await request(app)
      .post('/api/auth/verify-email')
      .send({ token });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      message: 'Email verified successfully.',
      data: { emailVerified: true }
    });
    expect(verifyEmailTokenMock).toHaveBeenCalledWith(token);
    expect(JSON.stringify(response.body)).not.toContain(token);
    expect(JSON.stringify(response.body)).not.toContain('tokenHash');
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
  });

  it('rejects a missing token', async () => {
    const response = await request(app)
      .post('/api/auth/verify-email')
      .send({});

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.token).toBeDefined();
    expect(verifyEmailTokenMock).not.toHaveBeenCalled();
  });

  it('rejects empty or malformed tokens without echoing them', async () => {
    const emptyTokenResponse = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: '' });

    expect(emptyTokenResponse.status).toBe(400);
    expect(emptyTokenResponse.body.error.code).toBe('VALIDATION_ERROR');

    for (const invalidToken of ['not-a-token', 'A'.repeat(44)]) {
      const response = await request(app)
        .post('/api/auth/verify-email')
        .send({ token: invalidToken });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(JSON.stringify(response.body)).not.toContain(invalidToken);
    }
    expect(verifyEmailTokenMock).not.toHaveBeenCalled();
  });

  it('rejects extra fields so clients cannot supply account state', async () => {
    const response = await request(app)
      .post('/api/auth/verify-email')
      .send({
        token,
        emailVerifiedAt: '2026-11-25T12:00:00.000Z',
        userId: 'client-controlled-id'
      });

    expect(response.status).toBe(400);
    expect(response.body.error.details.body).toBeDefined();
    expect(verifyEmailTokenMock).not.toHaveBeenCalled();
  });

  it('returns one generic response for unknown, expired, and consumed tokens', async () => {
    verifyEmailTokenMock.mockResolvedValue({ status: 'invalid-token' });

    const response = await request(app)
      .post('/api/auth/verify-email')
      .send({ token });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'INVALID_VERIFICATION_TOKEN',
        message: 'This verification link is invalid, expired, or has already been used.'
      }
    });
  });

  it('returns a safe server error when verification fails', async () => {
    verifyEmailTokenMock.mockRejectedValue(
      new Error(`transaction failed: ${token} mongodb://secret`)
    );
    const errorLog = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    const response = await request(app)
      .post('/api/auth/verify-email')
      .send({ token });

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('EMAIL_VERIFICATION_FAILED');
    expect(JSON.stringify(response.body)).not.toContain(token);
    expect(JSON.stringify(response.body)).not.toContain('secret');
    expect(errorLog).toHaveBeenCalledWith('Email verification request failed');
  });
});
