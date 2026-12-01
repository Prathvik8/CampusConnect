import nodemailer from 'nodemailer';

export interface EmailSendResult {
  success: boolean;
  messageId?: string;
  mode: 'real_smtp' | 'sendgrid' | 'simulated_dev';
  error?: string;
}

/**
 * Initializes and caches the Nodemailer transporter.
 * Supports SendGrid API Key, standard SMTP, or development simulated mode.
 */
function getTransporter() {
  const sendgridKey = process.env.SENDGRID_API_KEY;
  const smtpHost = process.env.SMTP_HOST;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  if (sendgridKey) {
    return {
      transporter: nodemailer.createTransport({
        host: 'smtp.sendgrid.net',
        port: 587,
        auth: {
          user: 'apikey',
          pass: sendgridKey,
        },
      }),
      mode: 'sendgrid' as const,
    };
  }

  if (smtpHost && smtpUser && smtpPass) {
    return {
      transporter: nodemailer.createTransport({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true' || process.env.SMTP_PORT === '465',
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      }),
      mode: 'real_smtp' as const,
    };
  }

  // Simulated development mode (logs to console without crashing)
  return {
    transporter: null,
    mode: 'simulated_dev' as const,
  };
}

const DEFAULT_FROM = process.env.EMAIL_FROM || 'CampusConnect <notifications@campusconnect.gat.ac.in>';

/**
 * Sends a generic formatted email with automatic preview logging in dev.
 */
export async function sendEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}): Promise<EmailSendResult> {
  const { transporter, mode } = getTransporter();

  if (!transporter) {
    console.log('\n============================================================');
    console.log('📨 [CampusConnect Automated Email Service — Simulated]');
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log('Text preview:', text || '(HTML message)');
    console.log('============================================================\n');

    return {
      success: true,
      mode: 'simulated_dev',
      messageId: `sim_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
    };
  }

  try {
    const info = await transporter.sendMail({
      from: DEFAULT_FROM,
      to,
      subject,
      text: text || subject,
      html,
    });

    console.log(`✅ [CampusConnect Email] Dispatched (${mode}) message ID: ${info.messageId} to ${to}`);
    return {
      success: true,
      mode,
      messageId: info.messageId,
    };
  } catch (err: any) {
    console.error(`❌ [CampusConnect Email Error] Failed to send email to ${to}:`, err.message);
    return {
      success: false,
      mode,
      error: err.message,
    };
  }
}

/**
 * Sends Registration Confirmation or Waitlist Notification email upon signup.
 */
export async function sendRegistrationConfirmationEmail({
  to,
  studentName,
  eventTitle,
  organizationName,
  startsAt,
  venue,
  ticketUrl,
  isWaitlisted = false,
  queuePosition,
}: {
  to: string;
  studentName: string;
  eventTitle: string;
  organizationName: string;
  startsAt: string;
  venue: string;
  ticketUrl: string;
  isWaitlisted?: boolean;
  queuePosition?: number;
}): Promise<EmailSendResult> {
  const subject = isWaitlisted
    ? `Waitlist Confirmed: ${eventTitle} (Position #${queuePosition || 1})`
    : `Admission Pass Confirmed: ${eventTitle}`;

  const statusBadge = isWaitlisted
    ? `<span style="display:inline-block;padding:4px 10px;background-color:#FEF7EB;color:#A96818;font-size:12px;font-weight:700;border-radius:4px;text-transform:uppercase;letter-spacing:0.05em;border:1px solid #FCE1B6;">Waitlist Position #${queuePosition || 1}</span>`
    : `<span style="display:inline-block;padding:4px 10px;background-color:#E8F5EE;color:#287A54;font-size:12px;font-weight:700;border-radius:4px;text-transform:uppercase;letter-spacing:0.05em;border:1px solid #B7E2CD;">Confirmed Admission</span>`;

  const heroMessage = isWaitlisted
    ? `You have been added to the official event waitlist. As soon as a registered attendee cancels their reservation, our automated operations engine will immediately promote your spot and issue your admission pass.`
    : `Your attendee admission pass has been registered and verified in the database. Please present your digital cryptographic QR ticket at the gate for rapid admission check-in.`;

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #F7F6F2; margin: 0; padding: 32px 16px; color: #191B20;">
  <div style="max-width: 580px; margin: 0 auto; background-color: #FFFFFF; border-radius: 8px; border: 1px solid #E5E4DF; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
    
    <!-- Top Header -->
    <div style="background-color: #191B20; color: #FFFFFF; padding: 24px 28px;">
      <p style="margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: #A0A5AF; font-weight: 600;">
        CampusConnect • Global Academy of Technology
      </p>
      <h1 style="margin: 8px 0 0; font-size: 22px; font-weight: 700; line-height: 1.3;">
        ${eventTitle}
      </h1>
      <p style="margin: 6px 0 0; font-size: 13px; color: #E5E4DF;">
        Hosted by ${organizationName}
      </p>
    </div>

    <!-- Body -->
    <div style="padding: 28px;">
      <div style="margin-bottom: 20px;">
        ${statusBadge}
      </div>

      <p style="font-size: 15px; margin: 0 0 16px; line-height: 1.5;">
        Hello <strong>${studentName}</strong>,
      </p>

      <p style="font-size: 14px; margin: 0 0 24px; line-height: 1.6; color: #4B4F58;">
        ${heroMessage}
      </p>

      <!-- Event Details Card -->
      <div style="background-color: #F7F6F2; border: 1px solid #E5E4DF; border-radius: 6px; padding: 18px; margin-bottom: 26px;">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr>
            <td style="padding: 6px 0; color: #686C75; font-weight: 600; text-transform: uppercase; font-size: 11px; width: 35%;">Date & Time</td>
            <td style="padding: 6px 0; color: #191B20; font-weight: 600;">${startsAt}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #686C75; font-weight: 600; text-transform: uppercase; font-size: 11px;">Venue</td>
            <td style="padding: 6px 0; color: #191B20; font-weight: 600;">${venue}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #686C75; font-weight: 600; text-transform: uppercase; font-size: 11px;">Organizing Club</td>
            <td style="padding: 6px 0; color: #191B20;">${organizationName}</td>
          </tr>
        </table>
      </div>

      <!-- Action Button -->
      <div style="text-align: center; margin-bottom: 24px;">
        <a href="${ticketUrl}" style="display: inline-block; background-color: #3457D5; color: #FFFFFF; text-decoration: none; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; padding: 12px 28px; border-radius: 4px;">
          ${isWaitlisted ? 'View Waitlist Status' : 'View Admission QR Pass'} &rarr;
        </a>
      </div>

      <p style="font-size: 12px; color: #686C75; line-height: 1.5; margin: 0;">
        💡 <strong>Tip:</strong> If you are no longer able to attend, please cancel your pass in your student dashboard so waitlisted peers can take your spot.
      </p>
    </div>

    <!-- Footer -->
    <div style="background-color: #FAFAFA; border-top: 1px solid #E5E4DF; padding: 16px 28px; font-size: 11px; color: #8F939D; text-align: center;">
      CampusConnect • Official Event Operations Platform • Global Academy of Technology
    </div>
  </div>
</body>
</html>
`;

  return sendEmail({
    to,
    subject,
    html,
    text: `${subject}\n\nHello ${studentName},\n${heroMessage}\n\nEvent: ${eventTitle}\nHost: ${organizationName}\nWhen: ${startsAt}\nVenue: ${venue}\n\nAccess your pass here: ${ticketUrl}`,
  });
}

/**
 * Sends notification when a student is automatically promoted from waitlist to registered!
 */
export async function sendWaitlistPromotionEmail({
  to,
  studentName,
  eventTitle,
  organizationName,
  startsAt,
  venue,
  ticketUrl,
}: {
  to: string;
  studentName: string;
  eventTitle: string;
  organizationName: string;
  startsAt: string;
  venue: string;
  ticketUrl: string;
}): Promise<EmailSendResult> {
  const subject = `Good News: You're In! Confirmed Pass for ${eventTitle}`;

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #F7F6F2; margin: 0; padding: 32px 16px; color: #191B20;">
  <div style="max-width: 580px; margin: 0 auto; background-color: #FFFFFF; border-radius: 8px; border: 1px solid #E5E4DF; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
    
    <div style="background-color: #287A54; color: #FFFFFF; padding: 24px 28px;">
      <p style="margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: #C5EAD7; font-weight: 600;">
        Waitlist Auto-Promotion Confirmed
      </p>
      <h1 style="margin: 8px 0 0; font-size: 22px; font-weight: 700; line-height: 1.3;">
        ${eventTitle}
      </h1>
      <p style="margin: 6px 0 0; font-size: 13px; color: #E8F5EE;">
        Hosted by ${organizationName}
      </p>
    </div>

    <div style="padding: 28px;">
      <p style="font-size: 15px; margin: 0 0 16px; line-height: 1.5;">
        Congratulations <strong>${studentName}</strong>!
      </p>

      <p style="font-size: 14px; margin: 0 0 24px; line-height: 1.6; color: #4B4F58;">
        An attendee previously registered for <strong>${eventTitle}</strong> has cancelled their pass. Because you were at the top of the waitlist queue, our system has automatically promoted you to a <strong>confirmed registered attendee</strong>!
      </p>

      <div style="background-color: #F7F6F2; border: 1px solid #E5E4DF; border-radius: 6px; padding: 18px; margin-bottom: 26px;">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr>
            <td style="padding: 6px 0; color: #686C75; font-weight: 600; text-transform: uppercase; font-size: 11px; width: 35%;">Date & Time</td>
            <td style="padding: 6px 0; color: #191B20; font-weight: 600;">${startsAt}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #686C75; font-weight: 600; text-transform: uppercase; font-size: 11px;">Venue</td>
            <td style="padding: 6px 0; color: #191B20; font-weight: 600;">${venue}</td>
          </tr>
        </table>
      </div>

      <div style="text-align: center; margin-bottom: 24px;">
        <a href="${ticketUrl}" style="display: inline-block; background-color: #287A54; color: #FFFFFF; text-decoration: none; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; padding: 12px 28px; border-radius: 4px;">
          Access Your QR Ticket Pass &rarr;
        </a>
      </div>
    </div>

    <div style="background-color: #FAFAFA; border-top: 1px solid #E5E4DF; padding: 16px 28px; font-size: 11px; color: #8F939D; text-align: center;">
      CampusConnect • Official Event Operations Platform • Global Academy of Technology
    </div>
  </div>
</body>
</html>
`;

  return sendEmail({
    to,
    subject,
    html,
    text: `${subject}\n\nCongratulations ${studentName},\nYou have been promoted from the waitlist to registered for ${eventTitle}!\n\nWhen: ${startsAt}\nVenue: ${venue}\n\nView your pass: ${ticketUrl}`,
  });
}

/**
 * Sends automated 24-hour reminder email before the event starts.
 */
export async function sendEventReminderEmail({
  to,
  studentName,
  eventTitle,
  organizationName,
  startsAt,
  venue,
  ticketUrl,
}: {
  to: string;
  studentName: string;
  eventTitle: string;
  organizationName: string;
  startsAt: string;
  venue: string;
  ticketUrl: string;
}): Promise<EmailSendResult> {
  const subject = `Reminder: ${eventTitle} starts in 24 Hours!`;

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #F7F6F2; margin: 0; padding: 32px 16px; color: #191B20;">
  <div style="max-width: 580px; margin: 0 auto; background-color: #FFFFFF; border-radius: 8px; border: 1px solid #E5E4DF; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
    
    <div style="background-color: #3457D5; color: #FFFFFF; padding: 24px 28px;">
      <p style="margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: #D7DFFF; font-weight: 600;">
        24-Hour Event Reminder
      </p>
      <h1 style="margin: 8px 0 0; font-size: 22px; font-weight: 700; line-height: 1.3;">
        ${eventTitle}
      </h1>
      <p style="margin: 6px 0 0; font-size: 13px; color: #E5E4DF;">
        Hosted by ${organizationName}
      </p>
    </div>

    <div style="padding: 28px;">
      <p style="font-size: 15px; margin: 0 0 16px; line-height: 1.5;">
        Hi <strong>${studentName}</strong>,
      </p>

      <p style="font-size: 14px; margin: 0 0 24px; line-height: 1.6; color: #4B4F58;">
        This is a friendly reminder that <strong>${eventTitle}</strong> is scheduled to begin in approximately 24 hours. Please have your QR ticket ready on your mobile device for quick check-in at the gate.
      </p>

      <div style="background-color: #F7F6F2; border: 1px solid #E5E4DF; border-radius: 6px; padding: 18px; margin-bottom: 26px;">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr>
            <td style="padding: 6px 0; color: #686C75; font-weight: 600; text-transform: uppercase; font-size: 11px; width: 35%;">Start Time</td>
            <td style="padding: 6px 0; color: #191B20; font-weight: 600;">${startsAt}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #686C75; font-weight: 600; text-transform: uppercase; font-size: 11px;">Venue Location</td>
            <td style="padding: 6px 0; color: #191B20; font-weight: 600;">${venue}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #686C75; font-weight: 600; text-transform: uppercase; font-size: 11px;">Admission Gate</td>
            <td style="padding: 6px 0; color: #191B20;">Main Entry Scanner</td>
          </tr>
        </table>
      </div>

      <div style="text-align: center; margin-bottom: 24px;">
        <a href="${ticketUrl}" style="display: inline-block; background-color: #3457D5; color: #FFFFFF; text-decoration: none; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; padding: 12px 28px; border-radius: 4px;">
          Open Admission QR Ticket Pass &rarr;
        </a>
      </div>

      <p style="font-size: 12px; color: #686C75; line-height: 1.5; margin: 0;">
        ⚠️ <em>If you cannot attend, please cancel your pass in your student dashboard to free up capacity for waitlisted peers.</em>
      </p>
    </div>

    <div style="background-color: #FAFAFA; border-top: 1px solid #E5E4DF; padding: 16px 28px; font-size: 11px; color: #8F939D; text-align: center;">
      CampusConnect • Official Event Operations Platform • Global Academy of Technology
    </div>
  </div>
</body>
</html>
`;

  return sendEmail({
    to,
    subject,
    html,
    text: `${subject}\n\nHi ${studentName},\nReminder: ${eventTitle} begins in 24 hours!\n\nWhen: ${startsAt}\nVenue: ${venue}\n\nAccess your QR pass: ${ticketUrl}`,
  });
}
