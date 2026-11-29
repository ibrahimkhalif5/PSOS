import { createInterface } from 'node:readline/promises';
import { stdin, stdout, stderr } from 'node:process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { connectMongoDB, disconnectMongoDB } from '../lib/mongodb.js';
import { HouseholdModel } from '../models/Household.js';
import { UserModel } from '../models/User.js';
import { createHouseholdInvitationForDevelopment } from '../services/householdInvitations.js';
import { validateCreateHouseholdInvitationInput } from '../validation/householdInvitation.js';

class DevelopmentHouseholdInvitationIssuerError extends Error {}

export interface HouseholdInvitationIssuerArguments {
  ownerEmail: string;
  invitedEmail: string;
}

export function normalizeInvitationIssuerEmail(
  emailInput: string,
  nodeEnvironment: string | undefined
): string {
  if (nodeEnvironment !== 'development') {
    throw new DevelopmentHouseholdInvitationIssuerError(
      'Invitation token issuance is available only when NODE_ENV is explicitly development.'
    );
  }

  const validation = validateCreateHouseholdInvitationInput({
    email: emailInput
  });
  if (!validation.success) {
    throw new DevelopmentHouseholdInvitationIssuerError(
      'Provide valid owner and invited email addresses.'
    );
  }
  return validation.value.email;
}

export function parseHouseholdInvitationIssuerArguments(
  arguments_: string[],
  nodeEnvironment: string | undefined
): HouseholdInvitationIssuerArguments {
  if (
    arguments_.length !== 4 ||
    arguments_[0] !== '--owner-email' ||
    arguments_[2] !== '--invited-email' ||
    !arguments_[1] ||
    !arguments_[3]
  ) {
    throw new DevelopmentHouseholdInvitationIssuerError(
      'Usage: npm run households:issue-invitation -- --owner-email <owner@example.test> --invited-email <coparent@example.test>'
    );
  }

  const ownerEmail = normalizeInvitationIssuerEmail(
    arguments_[1],
    nodeEnvironment
  );
  const invitedEmail = normalizeInvitationIssuerEmail(
    arguments_[3],
    nodeEnvironment
  );
  if (ownerEmail === invitedEmail) {
    throw new DevelopmentHouseholdInvitationIssuerError(
      'Owner and invited email addresses must be different.'
    );
  }
  return { ownerEmail, invitedEmail };
}

export function assertDevelopmentDatabaseConfirmation(answer: string): void {
  if (answer !== 'CONFIRM') {
    throw new DevelopmentHouseholdInvitationIssuerError(
      'Development database confirmation was not supplied.'
    );
  }
}

async function confirmDevelopmentDatabase(): Promise<void> {
  if (!stdin.isTTY) {
    throw new DevelopmentHouseholdInvitationIssuerError(
      'Run this command in an interactive terminal to confirm the database.'
    );
  }

  const prompt = createInterface({ input: stdin, output: stdout });
  let answer: string;
  try {
    answer = await prompt.question(
      'Confirm the configured MongoDB database is disposable or approved for development by typing CONFIRM: '
    );
  } finally {
    prompt.close();
  }

  assertDevelopmentDatabaseConfirmation(answer);
}

async function main(): Promise<void> {
  const arguments_ = parseHouseholdInvitationIssuerArguments(
    process.argv.slice(2),
    process.env.NODE_ENV
  );
  await confirmDevelopmentDatabase();
  await connectMongoDB();

  let invitationToken: string | undefined;
  let expiresAt: Date | undefined;
  try {
    const owner = await UserModel.findOne({ email: arguments_.ownerEmail })
      .select('_id')
      .exec();
    if (!owner) {
      throw new DevelopmentHouseholdInvitationIssuerError(
        'The household owner account was not found.'
      );
    }

    const household = await HouseholdModel.findOne({
      ownerUserId: owner._id
    })
      .select('_id name')
      .exec();
    if (!household) {
      throw new DevelopmentHouseholdInvitationIssuerError(
        'The supplied owner does not have a household.'
      );
    }

    const result = await createHouseholdInvitationForDevelopment(
      owner._id.toString(),
      household._id.toString(),
      arguments_.invitedEmail,
      household.name
    );
    if (result.status === 'self-invitation') {
      throw new DevelopmentHouseholdInvitationIssuerError(
        'The owner cannot invite their own account.'
      );
    }
    if (result.status === 'conflict') {
      throw new DevelopmentHouseholdInvitationIssuerError(
        'The invitation is ineligible or an active invitation/member already exists.'
      );
    }
    if (result.status === 'email-failed') {
      throw new DevelopmentHouseholdInvitationIssuerError(
        'The development invitation could not be created.'
      );
    }

    invitationToken = result.token;
    expiresAt = result.invitation.expiresAt;
  } finally {
    try {
      await disconnectMongoDB();
    } catch {
      stderr.write('Warning: database disconnect did not complete cleanly.\n');
    }
  }

  if (!invitationToken || !expiresAt) {
    throw new DevelopmentHouseholdInvitationIssuerError(
      'A development invitation token was not generated.'
    );
  }

  stdout.write(
    `Invitation token (copy once into Postman's local invitationToken variable; expires ${expiresAt.toISOString()}): ${invitationToken}\n`
  );
}

const invokedPath = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href
  : '';

if (import.meta.url === invokedPath) {
  void main().catch((error: unknown) => {
    if (error instanceof DevelopmentHouseholdInvitationIssuerError) {
      stderr.write(`${error.message}\n`);
    } else {
      stderr.write(
        'Unable to issue a development household invitation. Check the development database configuration.\n'
      );
    }
    process.exitCode = 1;
  });
}
