import { Resend } from 'resend';
import {
  getEmailDeliveryConfiguration,
  type EmailDeliveryConfiguration
} from '../config/env.js';

interface VerificationEmailMessage {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
}

export interface VerificationEmailDependencies {
  getConfiguration: () => EmailDeliveryConfiguration;
  deliver: (
    apiKey: string,
    message: VerificationEmailMessage
  ) => Promise<{ error: unknown | null }>;
}

export class VerificationEmailDeliveryError extends Error {
  constructor() {
    super('Verification email delivery failed.');
    this.name = 'VerificationEmailDeliveryError';
  }
}

const defaultDependencies: VerificationEmailDependencies = {
  getConfiguration: () => getEmailDeliveryConfiguration(),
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

export async function sendVerificationEmail(
  email: string,
  rawToken: string,
  dependencies: VerificationEmailDependencies = defaultDependencies
): Promise<void> {
  try {
    const configuration = dependencies.getConfiguration();
    const verificationUrl = new URL(configuration.frontendVerificationUrl);
    verificationUrl.searchParams.set('token', rawToken);
    const verificationLink = verificationUrl.toString();
    const safeVerificationLink = escapeHtmlAttribute(verificationLink);

    const result = await dependencies.deliver(configuration.apiKey, {
      from: configuration.from,
      to: [email],
      subject: 'Verify your ParentSOS email address',
      text: [
        'Verify your ParentSOS email address using this link:',
        verificationLink,
        '',
        'This link can only be used once and expires after the configured verification period.'
      ].join('\n'),
      html: [
        '<p>Verify your ParentSOS email address.</p>',
        `<p><a href="${safeVerificationLink}">Verify email address</a></p>`,
        '<p>This link can only be used once and expires after the configured verification period.</p>'
      ].join('')
    });

    if (result.error) throw new VerificationEmailDeliveryError();
  } catch {
    throw new VerificationEmailDeliveryError();
  }
}
