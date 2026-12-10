import { Resend } from 'resend';
import {
  getPasswordResetEmailConfiguration,
  type PasswordResetEmailConfiguration
} from '../config/env.js';

interface PasswordResetEmailMessage {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
}

export interface PasswordResetEmailDependencies {
  getConfiguration: () => PasswordResetEmailConfiguration;
  deliver: (
    apiKey: string,
    message: PasswordResetEmailMessage
  ) => Promise<{ error: unknown | null }>;
}

export class PasswordResetEmailDeliveryError extends Error {
  constructor(readonly category: 'configuration' | 'provider') {
    super('Password reset email delivery failed.');
    this.name = 'PasswordResetEmailDeliveryError';
  }
}

const defaultDependencies: PasswordResetEmailDependencies = {
  getConfiguration: () => getPasswordResetEmailConfiguration(),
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

export async function sendPasswordResetEmail(
  email: string,
  rawToken: string,
  dependencies: PasswordResetEmailDependencies = defaultDependencies
): Promise<void> {
  let configuration: PasswordResetEmailConfiguration;
  let resetLink: string;
  try {
    configuration = dependencies.getConfiguration();
    const resetUrl = new URL(configuration.frontendPasswordResetUrl);
    resetUrl.searchParams.set('token', rawToken);
    resetLink = resetUrl.toString();
  } catch {
    throw new PasswordResetEmailDeliveryError('configuration');
  }

  const safeResetLink = escapeHtmlAttribute(resetLink);
  try {
    const result = await dependencies.deliver(configuration.apiKey, {
      from: configuration.from,
      to: [email],
      subject: 'Reset your ParentSOS password',
      text: [
        'Use this link to reset your ParentSOS password:',
        resetLink,
        '',
        'This single-use link expires after the configured password reset period.',
        'If you did not request a password reset, you can ignore this email.'
      ].join('\n'),
      html: [
        '<p>A password reset was requested for your ParentSOS account.</p>',
        `<p><a href="${safeResetLink}">Reset password</a></p>`,
        '<p>This single-use link expires after the configured password reset period.</p>',
        '<p>If you did not request a password reset, you can ignore this email.</p>'
      ].join('')
    });

    if (result.error) throw new Error('Provider rejected the email.');
  } catch {
    throw new PasswordResetEmailDeliveryError('provider');
  }
}
