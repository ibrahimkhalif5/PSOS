import { createInterface } from 'node:readline/promises';
import { stdin, stdout, stderr } from 'node:process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getEmailVerificationTokenLifetimeMs } from '../config/env.js';
import { connectMongoDB, disconnectMongoDB } from '../lib/mongodb.js';
import { EmailVerificationTokenModel } from '../models/EmailVerificationToken.js';
import { UserModel } from '../models/User.js';
import { createEmailVerificationChallenge } from '../services/emailVerificationTokens.js';

class DevelopmentTokenIssuerError extends Error {}

export function normalizeSyntheticAccountEmail(
  emailInput: string,
  nodeEnvironment: string | undefined
): string {
  if (nodeEnvironment !== 'development') {
    throw new DevelopmentTokenIssuerError(
      'Token issuance is available only when NODE_ENV is explicitly development.'
    );
  }

  const email = emailInput.trim().toLowerCase();
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.test$/.test(email)
  ) {
    throw new DevelopmentTokenIssuerError(
      'Provide an existing synthetic account using the reserved .test email domain.'
    );
  }

  return email;
}

function getEmailArgument(arguments_: string[]): string {
  if (
    arguments_.length !== 2 ||
    arguments_[0] !== '--email' ||
    !arguments_[1]
  ) {
    throw new DevelopmentTokenIssuerError(
      'Usage: npm run auth:issue-verification-token -- --email <synthetic-user@example.test>'
    );
  }

  return arguments_[1];
}

async function confirmDevelopmentDatabase(): Promise<void> {
  if (!stdin.isTTY) {
    throw new DevelopmentTokenIssuerError(
      'Run this command in an interactive terminal to confirm the database.'
    );
  }

  const prompt = createInterface({ input: stdin, output: stdout });
  let answer: string;
  try {
    answer = await prompt.question(
      'Confirm this is a disposable or approved development database by typing CONFIRM: '
    );
  } finally {
    prompt.close();
  }

  if (answer !== 'CONFIRM') {
    throw new DevelopmentTokenIssuerError('Development database confirmation was not supplied.');
  }
}

async function main(): Promise<void> {
  const email = normalizeSyntheticAccountEmail(
    getEmailArgument(process.argv.slice(2)),
    process.env.NODE_ENV
  );
  getEmailVerificationTokenLifetimeMs();
  await confirmDevelopmentDatabase();

  await connectMongoDB();
  let rawToken: string | undefined;
  try {
    const account = await UserModel.findOne({
      email,
      registrationMethod: 'email_password'
    })
      .select('_id emailVerifiedAt')
      .exec();

    if (!account) {
      throw new DevelopmentTokenIssuerError(
        'No matching synthetic email/password account was found.'
      );
    }
    if (account.emailVerifiedAt !== null) {
      throw new DevelopmentTokenIssuerError('The account is already verified.');
    }

    const activeChallenge = await EmailVerificationTokenModel.exists({
      user: account._id,
      consumedAt: null,
      expiresAt: { $gt: new Date() }
    }).exec();
    if (activeChallenge) {
      throw new DevelopmentTokenIssuerError(
        'An unexpired challenge already exists; no additional test token was issued.'
      );
    }

    const challenge = await createEmailVerificationChallenge(account);
    rawToken = challenge.rawToken;
  } finally {
    try {
      await disconnectMongoDB();
    } catch {
      stderr.write('Warning: database disconnect did not complete cleanly.\n');
    }
  }

  if (!rawToken) {
    throw new DevelopmentTokenIssuerError('A test verification token was not generated.');
  }

  stdout.write(`Verification token (copy once; do not save or share): ${rawToken}\n`);
}

const invokedPath = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href
  : '';

if (import.meta.url === invokedPath) {
  void main().catch((error: unknown) => {
    if (error instanceof DevelopmentTokenIssuerError) {
      stderr.write(`${error.message}\n`);
    } else if (
      error instanceof Error &&
      error.message.startsWith('EMAIL_VERIFICATION_TOKEN_TTL_SECONDS')
    ) {
      stderr.write(`${error.message}\n`);
    } else {
      stderr.write('Unable to issue a test verification token. Check development configuration.\n');
    }
    process.exitCode = 1;
  });
}
