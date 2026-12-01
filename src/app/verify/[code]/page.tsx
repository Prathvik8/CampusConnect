import { verifyCertificateByCode } from '@/lib/certificates';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { CheckCircle2, ShieldCheck, Calendar, MapPin, Download, AlertTriangle, ArrowLeft, Building2 } from 'lucide-react';

interface VerifyPageProps {
  params: Promise<{ code: string }>;
}

export default async function CertificateVerificationPage({ params }: VerifyPageProps) {
  const { code } = await params;
  const result = await verifyCertificateByCode(code);

  return (
    <div className="max-w-2xl mx-auto px-4 py-12 space-y-8">
      <div>
        <Link
          href="/events"
          className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to CampusConnect
        </Link>
      </div>

      {result.verified && result.certificate ? (
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] overflow-hidden shadow-sm">
          {/* Header Banner */}
          <div className="bg-[#287A54] text-white p-6 sm:p-8 space-y-2 text-center sm:text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-white/20 text-white text-[11px] font-semibold uppercase tracking-wider">
                <ShieldCheck className="w-3.5 h-3.5" /> Authenticated Credential
              </div>
              <h1 className="text-2xl font-serif font-bold text-white">
                Verified Certificate of Participation
              </h1>
              <p className="text-xs text-white/80">
                Official Attendance Record • Global Academy of Technology
              </p>
            </div>
            <div className="text-center sm:text-right">
              <span className="text-[11px] uppercase tracking-wider text-white/70 block">Credential ID</span>
              <span className="text-sm font-mono font-bold">{result.certificate.certificateCode}</span>
            </div>
          </div>

          {/* Certificate Content Details */}
          <div className="p-6 sm:p-8 space-y-6">
            <div className="space-y-1">
              <span className="text-xs uppercase font-semibold text-[#686C75] tracking-wider block">
                Certificate Awarded To
              </span>
              <h2 className="text-3xl font-serif font-bold text-[#191B20]">
                {result.certificate.studentName}
              </h2>
            </div>

            <div className="p-4 bg-[#F7F6F2] border border-[#E5E4DF] rounded-[6px] space-y-3 text-xs">
              <div className="flex items-start gap-2.5">
                <Building2 className="w-4 h-4 text-[#3457D5] shrink-0 mt-0.5" />
                <div>
                  <span className="text-[#686C75] block font-semibold uppercase">Event Participated</span>
                  <span className="font-semibold text-sm text-[#191B20] mt-0.5 block">
                    {result.certificate.eventTitle}
                  </span>
                  <span className="text-[#686C75]">
                    Hosted by {result.certificate.organizationName}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E5E4DF]">
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-[#3457D5]" />
                  <div>
                    <span className="text-[#686C75] uppercase text-[10px] block font-semibold">Event Date</span>
                    <span className="font-medium text-[#191B20]">{result.certificate.eventDate}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#287A54]" />
                  <div>
                    <span className="text-[#686C75] uppercase text-[10px] block font-semibold">Gate Admission</span>
                    <span className="font-medium text-[#287A54]">
                      Verified at {result.certificate.gateName || 'Main Gate'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Verification Status Pill */}
            <div className="p-4 bg-[#E8F5EE] border border-[#B7E2CD] rounded-[6px] flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#287A54] shrink-0" />
              <div className="text-xs text-[#287A54]">
                <p className="font-bold">Database Verification Passed</p>
                <p className="text-[11px] text-[#287A54]/90 mt-0.5">
                  This certificate corresponds to an immutable gate check-in record verified by authorized campus organizers.
                </p>
              </div>
            </div>

            {/* Actions */}
            <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
              <a
                href={result.certificate.verificationUrl}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[#3457D5] hover:bg-[#2643AA] text-white text-xs font-semibold uppercase tracking-wider px-5 py-2.5 rounded-[4px] transition-colors"
              >
                <Download className="w-4 h-4" /> Share Verification URL
              </a>
              <span className="text-xs text-[#686C75]">
                Issued: {result.certificate.issuedAt}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-8 text-center space-y-4 shadow-xs">
          <div className="w-12 h-12 rounded-full bg-[#FDF0F0] text-[#B43C3C] flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-[#191B20]">Certificate Not Found</h1>
          <p className="text-xs text-[#686C75] max-w-md mx-auto leading-relaxed">
            No verified event participation record was found matching credential code{' '}
            <code className="px-1.5 py-0.5 bg-[#F7F6F2] rounded border text-[#191B20] font-mono">{code}</code>.
            Certificates are only issued to students with confirmed gate check-ins.
          </p>
          <div className="pt-2">
            <Link
              href="/events"
              className="inline-block text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline"
            >
              Browse Campus Events Directory &rarr;
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
