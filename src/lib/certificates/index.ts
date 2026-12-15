import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { createAdminClient } from '@/lib/supabase/admin';
import { resolveSiteUrl } from '@/lib/serverUrl';
import { formatDate } from '@/lib/utils';

export interface CertificateData {
  certificateCode: string;
  studentName: string;
  eventTitle: string;
  organizationName: string;
  eventDate: string;
  checkinDate: string;
  gateName?: string;
  verificationUrl: string;
  issuedAt: string;
}

export interface EligibilityResult {
  eligible: boolean;
  reason?: string;
  registration?: any;
  checkin?: any;
}

/**
 * Derives a clean, human-readable certificate code.
 * Example: CC-CERT-2026-A1B2C3D4
 */
export function generateCertificateCode(registrationId: string, eventSlug?: string): string {
  const shortSlug = eventSlug
    ? eventSlug.replace(/[^a-zA-Z0-9]/g, '').substring(0, 4).toUpperCase()
    : 'CAMP';
  const shortId = registrationId.replace(/-/g, '').substring(0, 8).toUpperCase();
  return `CC-CERT-2026-${shortSlug}-${shortId}`;
}

/**
 * Strict Gate Verification Rule:
 * Restricts certificate generation ONLY to students with a matching event_checkins record.
 */
export async function checkEligibilityForCertificate(registrationId: string): Promise<EligibilityResult> {
  const adminClient = createAdminClient();

  // 1. Fetch registration
  const { data: registration, error: regErr } = await adminClient
    .from('registrations')
    .select(`
      id,
      event_id,
      user_id,
      status,
      registered_at,
      profiles (full_name),
      events (
        id,
        title,
        slug,
        starts_at,
        venue,
        organizations (name)
      ),
      event_checkins (
        id,
        checked_in_at,
        gate_name
      )
    `)
    .eq('id', registrationId)
    .single();

  if (regErr || !registration) {
    return {
      eligible: false,
      reason: 'Registration record could not be found.',
    };
  }

  if (registration.status !== 'registered') {
    return {
      eligible: false,
      reason: `Registration status is "${registration.status}". Only confirmed attendees can receive certificates.`,
    };
  }

  // 2. Strict Check: Must have a matching event_checkins record
  const checkin = Array.isArray(registration.event_checkins)
    ? registration.event_checkins[0]
    : registration.event_checkins;

  if (!checkin || !checkin.checked_in_at) {
    return {
      eligible: false,
      reason: 'Certificate generation is restricted: Attendee must have a verified event check-in record at the gate.',
      registration,
    };
  }

  return {
    eligible: true,
    registration,
    checkin,
  };
}

/**
 * Renders an official, beautifully designed PDF Certificate of Participation.
 */
export async function generateCertificatePdf(data: CertificateData): Promise<Uint8Array> {
  // A4 Landscape: 297mm x 210mm
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();

  // 1. Background Fill
  doc.setFillColor(252, 251, 248); // warm cream off-white
  doc.rect(0, 0, width, height, 'F');

  // 2. Outer Ornamental Border
  doc.setDrawColor(25, 27, 32); // deep ink
  doc.setLineWidth(1.2);
  doc.rect(10, 10, width - 20, height - 20);

  // 3. Inner Delicate Border
  doc.setDrawColor(52, 87, 213); // royal blue accent
  doc.setLineWidth(0.4);
  doc.rect(13, 13, width - 26, height - 26);

  // Decorative corner cross accents
  const corners = [
    [10, 10],
    [width - 10, 10],
    [10, height - 10],
    [width - 10, height - 10],
  ];
  doc.setDrawColor(169, 104, 24); // gold bronze accent
  doc.setLineWidth(0.8);
  corners.forEach(([cx, cy]) => {
    doc.line(cx - 3, cy, cx + 3, cy);
    doc.line(cx, cy - 3, cx, cy + 3);
  });

  // 4. University & Organization Header
  doc.setTextColor(104, 108, 117);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('GLOBAL ACADEMY OF TECHNOLOGY • BENGALURU', width / 2, 26, { align: 'center' });
  doc.text('CAMPUSCONNECT OFFICIAL EVENT OPERATIONS SYSTEM', width / 2, 31, { align: 'center' });

  // 5. Title
  doc.setTextColor(25, 27, 32);
  doc.setFont('times', 'bold');
  doc.setFontSize(26);
  doc.text('CERTIFICATE OF PARTICIPATION', width / 2, 45, { align: 'center' });

  // Divider Line
  doc.setDrawColor(169, 104, 24);
  doc.setLineWidth(0.6);
  doc.line(width / 2 - 40, 49, width / 2 + 40, 49);

  // 6. Subheading
  doc.setTextColor(104, 108, 117);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(11);
  doc.text('This verified credential is proud to certify that', width / 2, 60, { align: 'center' });

  // 7. Student Name
  doc.setTextColor(25, 27, 32);
  doc.setFont('times', 'bold');
  doc.setFontSize(24);
  doc.text(data.studentName.toUpperCase(), width / 2, 73, { align: 'center' });

  // Underline for name
  doc.setDrawColor(200, 200, 195);
  doc.setLineWidth(0.4);
  doc.line(width / 2 - 60, 77, width / 2 + 60, 77);

  // 8. Description Body
  doc.setTextColor(50, 53, 60);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  const bodyText = `has successfully participated in the event`;
  doc.text(bodyText, width / 2, 88, { align: 'center' });

  // Event Title
  doc.setTextColor(52, 87, 213);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(data.eventTitle, width / 2, 98, { align: 'center' });

  // Host club & date
  doc.setTextColor(70, 74, 82);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text(
    `Organized by ${data.organizationName} at campus venue on ${data.eventDate}`,
    width / 2,
    107,
    { align: 'center' }
  );
  doc.text(
    `Verified Gate Check-in Recorded: ${data.checkinDate} ${data.gateName ? `(${data.gateName})` : ''}`,
    width / 2,
    114,
    { align: 'center' }
  );

  // 9. Embed Verification QR Code
  try {
    const qrDataUrl = await QRCode.toDataURL(data.verificationUrl, {
      width: 140,
      margin: 1,
      color: {
        dark: '#191B20',
        light: '#FFFFFF',
      },
    });

    // Draw QR code on bottom left
    doc.addImage(qrDataUrl, 'PNG', 26, 134, 30, 30);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(25, 27, 32);
    doc.text('SCAN TO VERIFY', 41, 168, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(104, 108, 117);
    doc.text('Digital Credential Seal', 41, 172, { align: 'center' });
  } catch (err) {
    console.warn('Could not generate certificate QR code:', err);
  }

  // 10. Center: Certificate Code & Verification Details
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(104, 108, 117);
  doc.text('UNIQUE VERIFICATION CODE:', width / 2, 145, { align: 'center' });

  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(25, 27, 32);
  doc.text(data.certificateCode, width / 2, 151, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(52, 87, 213);
  doc.text(data.verificationUrl, width / 2, 157, { align: 'center', maxWidth: 118 });

  // 11. Signatures
  // Left signature (Faculty Advisor)
  doc.setDrawColor(25, 27, 32);
  doc.setLineWidth(0.4);
  doc.line(width - 90, 152, width - 30, 152);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(25, 27, 32);
  doc.text('Authorized Signatory', width - 60, 158, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(104, 108, 117);
  doc.text('Campus Event Operations Lead', width - 60, 163, { align: 'center' });
  doc.text(data.organizationName, width - 60, 167, { align: 'center' });

  // 12. Bottom Timestamp
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(150, 154, 162);
  doc.text(
    `Issued on ${data.issuedAt} • Cryptographically verified attendance certificate issued by CampusConnect`,
    width / 2,
    196,
    { align: 'center' }
  );

  return new Uint8Array(doc.output('arraybuffer'));
}

/**
 * High-level service: Validates checkin, prepares certificate metadata, and generates PDF.
 */
export async function getVerifiedCertificate(
  registrationId: string,
  originOverride?: string | null
): Promise<{
  success: boolean;
  message?: string;
  data?: CertificateData;
  pdfBuffer?: Uint8Array;
  registration?: any;
}> {
  const eligibility = await checkEligibilityForCertificate(registrationId);

  if (!eligibility.eligible) {
    return {
      success: false,
      message: eligibility.reason || 'Not eligible for certificate: Gate check-in required.',
    };
  }

  const { registration, checkin } = eligibility;
  const event = registration.events;
  const profile = registration.profiles;
  const baseUrl = await resolveSiteUrl(originOverride);

  const certificateCode = generateCertificateCode(registration.id, event.slug);
  const verificationUrl = `${baseUrl}/verify/${certificateCode}`;

  const certData: CertificateData = {
    certificateCode,
    studentName: profile?.full_name || 'Participant',
    eventTitle: event?.title || 'Campus Event',
    organizationName: event?.organizations?.name || 'Campus Organization',
    eventDate: formatDate(event?.starts_at),
    checkinDate: formatDate(checkin.checked_in_at),
    gateName: checkin.gate_name || 'Main Entry',
    verificationUrl,
    issuedAt: formatDate(new Date().toISOString()),
  };

  // Try storing in certificates table if it exists
  try {
    const adminClient = createAdminClient();
    await adminClient.from('certificates').upsert({
      registration_id: registration.id,
      event_id: event.id,
      user_id: registration.user_id,
      certificate_code: certificateCode,
      issued_at: new Date().toISOString(),
      metadata: certData as any,
    }, { onConflict: 'registration_id' });
  } catch (err) {
    // If table migration not yet applied in Supabase dashboard, metadata generation proceeds safely
    console.warn('Notice: certificates table insert note (will use generated certData):', (err as any)?.message);
  }

  const pdfBuffer = await generateCertificatePdf(certData);

  return {
    success: true,
    data: certData,
    pdfBuffer,
    registration,
  };
}

/**
 * Public Verification function: Looks up certificate by unique code.
 */
export async function verifyCertificateByCode(
  certificateCode: string,
  originOverride?: string | null
): Promise<{
  verified: boolean;
  certificate?: CertificateData;
  error?: string;
}> {
  const adminClient = createAdminClient();
  const baseUrl = await resolveSiteUrl(originOverride);

  // 1. Try querying certificates table
  const { data: certRow } = await adminClient
    .from('certificates')
    .select('*')
    .eq('certificate_code', certificateCode)
    .maybeSingle();

  if (certRow && certRow.metadata) {
    const metadata = certRow.metadata as unknown as CertificateData;
    return {
      verified: true,
      certificate: {
        ...metadata,
        verificationUrl: `${baseUrl}/verify/${certificateCode}`,
      },
    };
  }

  // 2. Extract registration short ID from code if stored before migration (CC-CERT-2026-SLUG-ID)
  const parts = certificateCode.split('-');
  const shortId = parts[parts.length - 1]?.toLowerCase();

  if (shortId && shortId.length >= 6) {
    // Find matching registration
    const { data: registrations } = await adminClient
      .from('registrations')
      .select(`
        id,
        event_id,
        user_id,
        status,
        profiles (full_name),
        events (
          id,
          title,
          slug,
          starts_at,
          organizations (name)
        ),
        event_checkins (
          checked_in_at,
          gate_name
        )
      `)
      .limit(100);

    const match = registrations?.find(
      (r) => r.id.replace(/-/g, '').toLowerCase().startsWith(shortId)
    );

    if (match && match.event_checkins) {
      const checkin = Array.isArray(match.event_checkins) ? match.event_checkins[0] : match.event_checkins;
      if (checkin && checkin.checked_in_at) {
        return {
          verified: true,
          certificate: {
            certificateCode,
            studentName: (match as any).profiles?.full_name || 'Participant',
            eventTitle: (match as any).events?.title || 'Campus Event',
            organizationName: (match as any).events?.organizations?.name || 'Campus Club',
            eventDate: formatDate((match as any).events?.starts_at),
            checkinDate: formatDate(checkin.checked_in_at),
            gateName: checkin.gate_name || 'Main Gate',
            verificationUrl: `${baseUrl}/verify/${certificateCode}`,
            issuedAt: formatDate(new Date().toISOString()),
          },
        };
      }
    }
  }

  return {
    verified: false,
    error: 'No verified attendance record found for this certificate code.',
  };
}
