import Link from 'next/link';
import { User, Users, Shield, ArrowRight, ArrowLeft } from 'lucide-react';

interface LoginLandingPageProps {
  searchParams: Promise<{
    next?: string;
  }>;
}

export default async function LoginLandingPage({ searchParams }: LoginLandingPageProps) {
  const { next } = await searchParams;
  const nextParam = next ? `?next=${encodeURIComponent(next)}` : '';

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 sm:py-20 space-y-6 sm:space-y-12">
      <div className="text-center space-y-3 max-w-xl mx-auto">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/80 backdrop-blur-md border border-white/60 text-xs uppercase font-semibold text-[#191B20] hover:bg-white transition-colors shadow-xs mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Homepage
        </Link>
        <h1 className="text-3xl sm:text-4xl font-serif font-bold text-white drop-shadow-[0_2px_10px_rgba(15,23,42,0.55)]">
          Sign in to CampusConnect
        </h1>
        <p className="text-sm text-white/90 drop-shadow-[0_1px_6px_rgba(15,23,42,0.5)]">
          Select your dedicated portal to access your passes, club operations, or administrative controls.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* 1. Participant Portal */}
        <div className="bg-white/80 backdrop-blur-xl border border-white/65 rounded-[12px] p-6 flex flex-col justify-between hover:bg-white/90 hover:border-[#3457D5]/60 transition-all shadow-[0_16px_40px_rgba(15,23,42,0.22)] space-y-6">
          <div className="space-y-4">
            <div className="w-12 h-12 rounded bg-[#E9EDFF] flex items-center justify-center text-[#3457D5]">
              <User className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#191B20]">Participant</h2>
              <p className="text-xs text-[#686C75] leading-relaxed">
                For students and attendees. Claim event passes, access admission QR codes, and review attendance records.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <Link
              href={`/login/participant${nextParam}`}
              className="w-full inline-flex items-center justify-center gap-2 bg-[#3457D5] hover:bg-[#2643AA] text-white font-medium text-xs uppercase tracking-wider py-2.5 rounded-[4px] transition-colors"
            >
              Participant Sign In <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <div className="text-center text-[11px] text-[#686C75]">
              New attendee?{' '}
              <Link href="/signup" className="text-[#3457D5] font-semibold hover:underline">
                Register here
              </Link>
            </div>
          </div>
        </div>

        {/* 2. Club Portal */}
        <div className="bg-white/80 backdrop-blur-xl border border-white/65 rounded-[12px] p-6 flex flex-col justify-between hover:bg-white/90 hover:border-[#287A54]/60 transition-all shadow-[0_16px_40px_rgba(15,23,42,0.22)] space-y-6">
          <div className="space-y-4">
            <div className="w-12 h-12 rounded bg-[#E8F5EE] flex items-center justify-center text-[#287A54]">
              <Users className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#191B20]">Club & Society</h2>
              <p className="text-xs text-[#686C75] leading-relaxed">
                For authorized campus clubs. Publish hackathons, manage rosters, scan gate tickets, and review analytics.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <Link
              href={`/login/club${nextParam}`}
              className="w-full inline-flex items-center justify-center gap-2 bg-[#191B20] hover:bg-[#32363E] text-white font-medium text-xs uppercase tracking-wider py-2.5 rounded-[4px] transition-colors"
            >
              Club Operator Sign In <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <p className="text-center text-[11px] text-[#686C75]">
              Credentials issued exclusively by Admin
            </p>
          </div>
        </div>

        {/* 3. Administrator Portal */}
        <div className="bg-white/80 backdrop-blur-xl border border-white/65 rounded-[12px] p-6 flex flex-col justify-between hover:bg-white/90 hover:border-[#A96818]/60 transition-all shadow-[0_16px_40px_rgba(15,23,42,0.22)] space-y-6">
          <div className="space-y-4">
            <div className="w-12 h-12 rounded bg-[#FEF7EB] flex items-center justify-center text-[#A96818]">
              <Shield className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#191B20]">Central Admin</h2>
              <p className="text-xs text-[#686C75] leading-relaxed">
                For university administrators. Provision club accounts, manage operators, oversee campus-wide events, and audit logs.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <Link
              href={`/login/admin${nextParam}`}
              className="w-full inline-flex items-center justify-center gap-2 border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] font-medium text-xs uppercase tracking-wider py-2.5 rounded-[4px] transition-colors"
            >
              Administrator Access <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <p className="text-center text-[11px] text-[#686C75]">
              Restricted campus access
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
