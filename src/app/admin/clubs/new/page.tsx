'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClubByAdminAction, CreateClubResult } from '@/lib/actions/admin';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Copy, AlertCircle, KeyRound } from 'lucide-react';

export default function NewClubAdminPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateClubResult | null>(null);
  const [copied, setCopied] = useState<'all' | 'email' | 'password' | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    try {
      const res = await createClubByAdminAction(formData);
      if (res.success) {
        setResult(res);
      } else {
        setError(res.message);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to provision club.');
    } finally {
      setLoading(false);
    }
  };

  const copyValue = (value: string, type: 'all' | 'email' | 'password') => {
    navigator.clipboard.writeText(value);
    setCopied(type);
    setTimeout(() => setCopied(null), 2000);
  };

  const copyCredentials = () => {
    if (!result) return;
    const text = `CampusConnect Club Credentials\nPortal: /login/club\nAccount: ${result.operatorEmail}\nTemporary Password: ${result.temporaryPassword}\nNote: Password change required upon first login.`;
    copyValue(text, 'all');
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-12 space-y-8">
      <div>
        <Link
          href="/admin/dashboard"
          className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Admin Console
        </Link>
        <h1 className="text-3xl font-serif font-bold text-[#191B20] mt-3">
          Provision Authorized Club
        </h1>
        <p className="text-sm text-[#686C75] mt-1">
          Create an official university society and generate secure initial credentials for its designated operator.
        </p>
      </div>

      {result ? (
        <div className="bg-white border border-[#B7E2CD] rounded-[8px] p-6 space-y-5 shadow-xs">
          <div className="flex items-center gap-2.5 text-[#287A54]">
            <CheckCircle2 className="w-6 h-6" />
            <h2 className="text-lg font-bold">Club Provisioned Successfully!</h2>
          </div>

          <div className="p-4 bg-[#FEF7EB] border border-[#FCE1B6] rounded-[6px] space-y-3 text-xs text-[#191B20]">
            <div className="flex items-center gap-2 font-bold text-[#A96818]">
              <KeyRound className="w-4 h-4" />
              <span>Initial Club Operator Credentials</span>
            </div>
            <p className="text-[#686C75]">
              These credentials will only be displayed once. Copy and share them securely with the student club lead:
            </p>
            <div className="p-3 bg-white border border-[#E5E4DF] rounded font-mono space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span><strong>Login Portal:</strong> <code className="select-all">/login/club</code></span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate"><strong>Operator Email:</strong> <code className="select-all">{result.operatorEmail}</code></span>
                <button
                  type="button"
                  onClick={() => copyValue(result.operatorEmail || '', 'email')}
                  className="shrink-0 px-2 py-0.5 text-[10px] font-sans font-semibold uppercase tracking-wider border border-[#E5E4DF] rounded hover:bg-[#F7F6F2]"
                >
                  {copied === 'email' ? 'Copied' : 'Copy Email'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate"><strong>Temporary Password:</strong> <code className="select-all">{result.temporaryPassword}</code></span>
                <button
                  type="button"
                  onClick={() => copyValue(result.temporaryPassword || '', 'password')}
                  className="shrink-0 px-2 py-0.5 text-[10px] font-sans font-semibold uppercase tracking-wider border border-[#E5E4DF] rounded hover:bg-[#F7F6F2]"
                >
                  {copied === 'password' ? 'Copied' : 'Copy Password'}
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button onClick={copyCredentials} variant="primary" className="gap-2">
              <Copy className="w-4 h-4" /> {copied === 'all' ? 'Copied All!' : 'Copy Full Summary'}
            </Button>
            <Link
              href="/admin/clubs"
              className="px-4 py-2 border border-[#E5E4DF] rounded-[6px] text-xs font-semibold uppercase tracking-wider text-[#191B20] hover:bg-[#F7F6F2]"
            >
              View All Clubs
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 space-y-6 shadow-xs">
          {error && (
            <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-xs text-[#B43C3C] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#686C75] border-b border-[#E5E4DF] pb-2">
              1. Organization Details
            </h2>

            <Input
              id="name"
              name="name"
              label="Official Club / Society Name"
              placeholder="e.g. Artificial Intelligence Club"
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="slug"
                name="slug"
                label="Unique Identifier / Slug"
                placeholder="e.g. ai-club"
                required
              />
              <Input
                id="institution_name"
                name="institution_name"
                label="Institution / Campus"
                defaultValue="Global Academy of Technology, Bengaluru"
                required
              />
            </div>

            <Input
              id="official_email"
              name="official_email"
              type="email"
              label="Official Club Email"
              placeholder="ai-society@university.edu"
              required
            />

            <Textarea
              id="description"
              name="description"
              label="Club Mission / Description"
              placeholder="Explain the activities and objectives of the club..."
              required
              rows={3}
            />
          </div>

          <div className="space-y-4 pt-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#686C75] border-b border-[#E5E4DF] pb-2">
              2. Initial Club Operator Account
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="operator_name"
                name="operator_name"
                label="Operator Full Name"
                placeholder="e.g. Jordan Hayes"
                required
              />
              <Input
                id="operator_email"
                name="operator_email"
                type="email"
                label="Operator Login Email"
                placeholder="operator@university.edu"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="status" className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]">
                Initial Status
              </label>
              <select
                suppressHydrationWarning
                name="status"
                id="status"
                className="w-full h-10 px-3 rounded-[6px] border border-[#E5E4DF] bg-white text-sm text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none"
              >
                <option value="active">Active (Granted Access)</option>
                <option value="suspended">Suspended (Restricted)</option>
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E5E4DF] flex items-center justify-end gap-3">
            <Link
              href="/admin/dashboard"
              className="px-4 py-2 border border-[#E5E4DF] rounded-[6px] text-xs font-semibold uppercase tracking-wider text-[#191B20] hover:bg-[#F7F6F2]"
            >
              Cancel
            </Link>
            <Button type="submit" variant="primary" isLoading={loading}>
              Provision Club Account
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
