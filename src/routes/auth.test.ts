import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const {
  registerUserMock,
  authenticateUserMock,
  getAuthenticatedUserProfileMock,
  verifyEmailTokenMock,
  createEmailVerificationChallengeMock,
  requestVerificationEmailMock,
  sendVerificationEmailMock
} = vi.hoisted(() => ({
  registerUserMock: vi.fn(),
  authenticateUserMock: vi.fn(),
  getAuthenticatedUserProfileMock: vi.fn(),
  verifyEmailTokenMock: vi.fn(),
  createEmailVerificationChallengeMock: vi.fn(),
  requestVerificationEmailMock: vi.fn(),
  sendVerificationEmailMock: vi.fn()
}));

vi.mock('../services/registerUser.js', () => ({
  registerUser: registerUserMock
}));

vi.mock('../services/authenticateUser.js', () => ({
  authenticateUserWithEmailPassword: authenticateUserMock,
  getAuthenticatedUserProfile: getAuthenticatedUserProfileMock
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

import { app } from '../app.js';
import { logger } from '../lib/logger.js';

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
  getAuthenticatedUserProfileMock.mockReset();
  verifyEmailTokenMock.mockReset();
  createEmailVerificationChallengeMock.mockReset();
  requestVerificationEmailMock.mockReset();
  sendVerificationEmailMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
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

  it('authenticates a verified account and creates a safe session cookie', async () => {
    authenticateUserMock.mockResolvedValue({ status: 'authenticated', user });
    getAuthenticatedUserProfileMock.mockResolvedValue(user);
    const client = request.agent(app);

    const login = await client
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send(loginBody);

    expect(login.status).toBe(200);
    expect(login.body).toEqual({ data: { user } });
    expect(String(login.headers['set-cookie'])).toContain('parentsos.sid=');
    expect(String(login.headers['set-cookie'])).toContain('HttpOnly');
    expect(String(login.headers['set-cookie'])).toContain('SameSite=Lax');
    expect(authenticateUserMock).toHaveBeenCalledWith(
      'maya.chen@example.com',
      loginBody.password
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

    const body = registrationBody();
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

  it('rejects a missing last name', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...registrationBody(), lastName: '' });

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
