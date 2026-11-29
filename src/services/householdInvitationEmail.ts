import { Resend } from 'resend';
import {
  getHouseholdInvitationEmailConfiguration,
  type HouseholdInvitationEmailConfiguration
} from '../config/env.js';

interface HouseholdInvitationEmailMessage {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
}

export interface HouseholdInvitationEmailDependencies {
  getConfiguration: () => HouseholdInvitationEmailConfiguration;
  deliver: (
    apiKey: string,
    message: HouseholdInvitationEmailMessage
  ) => Promise<{ error: unknown | null }>;
}

export class HouseholdInvitationEmailDeliveryError extends Error {
  constructor() {
    super('Household invitation email delivery failed.');
    this.name = 'HouseholdInvitationEmailDeliveryError';
  }
}

const defaultDependencies: HouseholdInvitationEmailDependencies = {
  getConfiguration: () => getHouseholdInvitationEmailConfiguration(),
  deliver: async (apiKey, message) => {
    const { error } = await new Resend(apiKey).emails.send(message);
    return { error };
  }
};

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function sendHouseholdInvitationEmail(
  email: string,
  rawToken: string,
  householdName: string | undefined,
  expiresAt: Date,
  dependencies: HouseholdInvitationEmailDependencies = defaultDependencies
): Promise<void> {
  try {
    const configuration = dependencies.getConfiguration();
    const invitationUrl = new URL(configuration.frontendInvitationUrl);
    invitationUrl.hash = new URLSearchParams({ token: rawToken }).toString();
    const invitationLink = invitationUrl.toString();
    const safeInvitationLink = escapeHtmlAttribute(invitationLink);
    const householdLabel = householdName || 'the co-parent household';
    const expiration = expiresAt.toISOString();
    const safeHouseholdLabel = escapeHtmlAttribute(householdLabel);

    const result = await dependencies.deliver(configuration.apiKey, {
      from: configuration.from,
      to: [email],
      subject: 'You are invited to join a ParentSOS household',
      text: [
        `You have been invited to join ${householdLabel} on ParentSOS.`,
        'Sign in or create and verify your ParentSOS account, then accept the invitation using this link:',
        invitationLink,
        '',
        `This invitation can be used once and expires at ${expiration}.`
      ].join('\n'),
      html: [
        `<p>You have been invited to join ${safeHouseholdLabel} on ParentSOS.</p>`,
        '<p>Sign in or create and verify your ParentSOS account, then accept the invitation:</p>',
        `<p><a href="${safeInvitationLink}">Review household invitation</a></p>`,
        `<p>This invitation can be used once and expires at ${expiration}.</p>`
      ].join('')
    });

    if (result.error) throw new HouseholdInvitationEmailDeliveryError();
  } catch {
    throw new HouseholdInvitationEmailDeliveryError();
  }
}
