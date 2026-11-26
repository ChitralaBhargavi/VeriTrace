import nodemailer from 'nodemailer';
import { config } from '../config/env';
import { RegistrationRole } from '../models/registration.model';

type DeliveryResult =
  | { status: 'NOT_CONFIGURED' }
  | { status: 'SENT' }
  | { status: 'FAILED'; error: string };

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

function transport() {
  const { host, port, secure, user, password } = config.email;
  if (!host || !user || !password || !Number.isInteger(port) || port < 1 || port > 65535) {
    return null;
  }
  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass: password },
  });
}

export async function sendRegistrationDecisionEmail(input: {
  email: string;
  fullName: string;
  organizationName: string;
  role: RegistrationRole;
  approved: boolean;
  rejectionReason?: string;
}): Promise<DeliveryResult> {
  const mailTransport = transport();
  if (!mailTransport) return { status: 'NOT_CONFIGURED' };

  const name = escapeHtml(input.fullName);
  const role = input.role === 'SUPPLIER' ? 'Supplier' : 'Third-Party Verifier';
  const organization = escapeHtml(input.organizationName);
  const loginUrl = `${config.publicAppUrl}/login`;
  const subject = input.approved
    ? 'Your VeriTrace Account Has Been Approved'
    : 'Update on Your VeriTrace Account Application';
  const body = input.approved
    ? `<p>Your ${escapeHtml(role)} account for ${organization} has been approved.</p><p>You can now <a href="${escapeHtml(loginUrl)}">sign in to VeriTrace</a>.</p>`
    : `<p>Your ${escapeHtml(role)} application for ${organization} was not approved.</p><p><strong>Reason:</strong> ${escapeHtml(input.rejectionReason ?? '')}</p><p>Contact your VeriTrace administrator if you have questions or need to discuss resubmission.</p>`;

  try {
    await mailTransport.sendMail({
      from: config.email.from,
      to: input.email,
      subject,
      html: `<main style="font-family:Arial,sans-serif;line-height:1.6;color:#19332d"><h1 style="color:#176b53">VeriTrace account update</h1><p>Hello ${name},</p>${body}<p>Regards,<br>VeriTrace</p></main>`,
      text: input.approved
        ? `Hello ${input.fullName}, your ${role} account for ${input.organizationName} has been approved. Sign in at ${loginUrl}.`
        : `Hello ${input.fullName}, your ${role} application for ${input.organizationName} was not approved. Reason: ${input.rejectionReason ?? ''}`,
    });
    return { status: 'SENT' };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 1000) : 'Email delivery failed.';
    console.error('Registration decision email delivery failed:', error);
    return { status: 'FAILED', error: message };
  }
}
