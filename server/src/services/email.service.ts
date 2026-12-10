import nodemailer from 'nodemailer';
import { env } from '../config/env';

function wrapEcoTraceTemplate(title: string, bodyHtml: string, cta?: { label: string; url: string }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background-color:#F5F7F2;font-family:Inter,Arial,sans-serif;color:#172D23;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #d9e2dc;">
          <tr>
            <td style="background:#172D23;padding:20px 28px;color:#F5F7F2;">
              <span style="font-size:20px;font-weight:800;letter-spacing:-0.3px;">EcoTrace <span style="color:#22C55E;">AI</span></span>
              <div style="font-size:12px;color:#A3E635;margin-top:4px;">Circular Plastic Traceability &amp; Recycling</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h2 style="margin:0 0 14px 0;font-size:20px;color:#172D23;">${title}</h2>
              <div style="font-size:14px;line-height:1.6;color:#2c4237;">
                ${bodyHtml}
              </div>
              ${
                cta
                  ? `<div style="margin-top:24px;">
                      <a href="${cta.url}" style="display:inline-block;background:#22C55E;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:10px;">
                        ${cta.label}
                      </a>
                    </div>`
                  : ''
              }
            </td>
          </tr>
          <tr>
            <td style="background:#F5F7F2;padding:16px 28px;font-size:12px;color:#5a7065;border-top:1px solid #e4ebe6;">
              EcoTrace AI Platform • Automated Notification • Please do not reply directly if unmonitored.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

class EmailService {
  private transporter: nodemailer.Transporter | null = null;

  constructor() {
    if (env.SMTP_HOST) {
      this.transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE === 'true' || env.SMTP_PORT === 465,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
        ...(env.SMTP_USER && env.SMTP_PASS
          ? {
              auth: {
                user: env.SMTP_USER,
                pass: env.SMTP_PASS,
              },
            }
          : {}),
      });
    }
  }

  public isConfigured(): boolean {
    return this.transporter !== null;
  }

  public async verifyConnection(): Promise<{ verified: boolean; error?: string }> {
    if (!this.transporter) {
      return { verified: false, error: 'SMTP_HOST not configured' };
    }
    try {
      await this.transporter.verify();
      return { verified: true };
    } catch (err) {
      return { verified: false, error: (err as Error).message };
    }
  }

  public async sendEmail(
    to: string,
    subject: string,
    html: string,
    retries = 2
  ): Promise<boolean> {
    if (!this.transporter) {
      if (env.NODE_ENV === 'development') {
        console.log(`[Email Fallback] To: ${to} | Subject: ${subject}`);
      }
      return false;
    }

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        await this.transporter.sendMail({
          from: env.SMTP_FROM,
          to,
          subject,
          html,
        });
        return true;
      } catch (error) {
        if (attempt === retries) {
          console.error('Email delivery failed (non-blocking):', (error as Error).message);
          return false;
        }
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
    return false;
  }

  /** Fire-and-forget async dispatch so SMTP latency never blocks HTTP responses or DB transactions */
  public sendEmailAsync(to: string, subject: string, html: string): void {
    if (env.NODE_ENV === 'test') return;
    setImmediate(() => {
      this.sendEmail(to, subject, html).catch((err) => {
        console.error('Async email error:', (err as Error).message);
      });
    });
  }

  public sendWelcomeAndVerification(to: string, fullName: string, rawToken: string) {
    const verifyUrl = `${env.CLIENT_URL}/verify-email?token=${encodeURIComponent(rawToken)}`;
    const html = wrapEcoTraceTemplate(
      `Welcome to EcoTrace AI, ${fullName}!`,
      `<p>Thank you for joining <strong>EcoTrace AI</strong> to track and verify plastic recycling.</p>
       <p>Please verify your email address to activate all account features. This link expires in 24 hours.</p>`,
      { label: 'Verify Email Address', url: verifyUrl }
    );
    this.sendEmailAsync(to, 'Welcome to EcoTrace AI — Verify Your Email', html);
  }

  public sendPasswordReset(to: string, fullName: string, resetToken: string) {
    const resetUrl = `${env.CLIENT_URL}/reset-password?token=${encodeURIComponent(resetToken)}`;
    const html = wrapEcoTraceTemplate(
      'Reset Your EcoTrace AI Password',
      `<p>Hello ${fullName},</p>
       <p>We received a request to reset your password. Click the button below to set a new password. This link is single-use and expires in 1 hour.</p>
       <p style="font-size:12px;color:#5a7065;">If you did not request this, you can safely ignore this email.</p>`,
      { label: 'Reset Password', url: resetUrl }
    );
    this.sendEmailAsync(to, 'EcoTrace AI — Password Reset Request', html);
  }

  public sendAccountApproval(to: string, fullName: string, roleLabel: string, approved: boolean, reason?: string) {
    const html = approved
      ? wrapEcoTraceTemplate(
          `${roleLabel} Account Approved`,
          `<p>Hello ${fullName},</p>
           <p>Your <strong>${roleLabel}</strong> account on EcoTrace AI has been reviewed and <strong>approved</strong> by an administrator.</p>
           <p>You can now sign in and access your operational portal.</p>`,
          { label: 'Open EcoTrace AI Portal', url: `${env.CLIENT_URL}/login` }
        )
      : wrapEcoTraceTemplate(
          `${roleLabel} Registration Update`,
          `<p>Hello ${fullName},</p>
           <p>Your <strong>${roleLabel}</strong> registration was not approved at this time.</p>
           ${reason ? `<p><strong>Reason:</strong> ${reason}</p>` : ''}`
        );

    this.sendEmailAsync(
      to,
      approved ? `EcoTrace AI — ${roleLabel} Account Approved` : `EcoTrace AI — Registration Update`,
      html
    );
  }

  public sendPickupScheduled(to: string, fullName: string, batchNumber: string, collectorName: string) {
    const html = wrapEcoTraceTemplate(
      'Pickup Assigned & Scheduled',
      `<p>Hello ${fullName},</p>
       <p>Collector <strong>${collectorName}</strong> has been assigned to collect your waste batch <strong>${batchNumber}</strong>.</p>`,
      { label: 'Track Waste Batch', url: `${env.CLIENT_URL}/track/${encodeURIComponent(batchNumber)}` }
    );
    this.sendEmailAsync(to, `EcoTrace AI — Pickup Assigned (${batchNumber})`, html);
  }

  public sendCollectionConfirmed(to: string, fullName: string, batchNumber: string, weightKg: number, receiptNumber: string) {
    const html = wrapEcoTraceTemplate(
      'Waste Collection Confirmed',
      `<p>Hello ${fullName},</p>
       <p>Your waste batch <strong>${batchNumber}</strong> has been collected and weighed at <strong>${weightKg} kg</strong>.</p>
       <p><strong>Digital Receipt:</strong> ${receiptNumber}</p>`,
      { label: 'View Live Tracking', url: `${env.CLIENT_URL}/track/${encodeURIComponent(batchNumber)}` }
    );
    this.sendEmailAsync(to, `EcoTrace AI — Collection Confirmed (${batchNumber})`, html);
  }

  public sendRecyclingAndRewardSummary(
    to: string,
    fullName: string,
    batchNumber: string,
    recycledKg: number,
    pointsCredited: number,
    certificateNumber?: string
  ) {
    const certUrl = certificateNumber
      ? `${env.CLIENT_URL}/verify-certificate/${encodeURIComponent(certificateNumber)}`
      : `${env.CLIENT_URL}/track/${encodeURIComponent(batchNumber)}`;

    const html = wrapEcoTraceTemplate(
      'Recycling Verified & Rewards Credited!',
      `<p>Hello ${fullName},</p>
       <p>Your batch <strong>${batchNumber}</strong> has completed mass-balance verification:</p>
       <ul>
         <li><strong>Verified Recycled Quantity:</strong> ${recycledKg} kg</li>
         <li><strong>Reward Points Credited:</strong> ${pointsCredited} pts</li>
         ${certificateNumber ? `<li><strong>Certificate ID:</strong> ${certificateNumber}</li>` : ''}
       </ul>`,
      { label: certificateNumber ? 'View Recycling Certificate' : 'View Batch Passport', url: certUrl }
    );
    this.sendEmailAsync(to, `EcoTrace AI — Recycling Verified (${batchNumber})`, html);
  }
}

export const emailService = new EmailService();
