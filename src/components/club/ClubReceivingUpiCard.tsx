'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { saveClubUpiAction } from '@/lib/actions/settlements';
import type { ClubUpiDetails } from '@/lib/clubFinanceHelper';
import { Wallet, CheckCircle2, AlertCircle, Save, ShieldCheck } from 'lucide-react';

interface ClubReceivingUpiCardProps {
  organizationId: string;
  clubName: string;
  initialUpi: ClubUpiDetails | null;
}

export function ClubReceivingUpiCard({
  organizationId,
  clubName,
  initialUpi,
}: ClubReceivingUpiCardProps) {
  const router = useRouter();
  const [upiId, setUpiId] = useState(initialUpi?.upi_id || '');
  const [accountHolderName, setAccountHolderName] = useState(
    initialUpi?.account_holder_name || clubName
  );
  const [bankName, setBankName] = useState(initialUpi?.bank_name || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await saveClubUpiAction({
        organizationId,
        upiId: upiId.trim(),
        accountHolderName: accountHolderName.trim(),
        bankName: bankName.trim() || undefined,
      });

      if (res.success) {
        setSuccess(res.message);
        router.refresh();
      } else {
        setError(res.message);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to save club receiving UPI ID.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E4DF] pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-[6px] bg-[#E8F5EE] text-[#287A54] flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-serif font-bold text-[#191B20]">
              Club Receiving UPI ID
            </h2>
            <p className="text-xs text-[#686C75]">
              Configure the official UPI ID for {clubName} to receive event payment payouts processed via Razorpay.
            </p>
          </div>
        </div>

        {initialUpi?.upi_id ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#E8F5EE] border border-[#B7E2CD] text-xs font-semibold text-[#287A54] shrink-0">
            <ShieldCheck className="w-4 h-4" /> Active: {initialUpi.upi_id}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#FEF7EB] border border-[#FCE1B6] text-xs font-semibold text-[#A96818] shrink-0">
            <AlertCircle className="w-4 h-4" /> Receiving UPI Not Configured
          </span>
        )}
      </div>

      {error && (
        <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-xs text-[#B43C3C] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-3 bg-[#E8F5EE] border border-[#B7E2CD] rounded text-xs text-[#287A54] flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Input
            id="clubUpiId"
            type="text"
            label="Club UPI ID (VPA)"
            placeholder="e.g. codingclub@okaxis or 9876543210@ybl"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            required
          />

          <Input
            id="clubUpiHolder"
            type="text"
            label="Account Holder / Club Name"
            placeholder="e.g. Coding Club GAT"
            value={accountHolderName}
            onChange={(e) => setAccountHolderName(e.target.value)}
            required
          />

          <Input
            id="clubBankName"
            type="text"
            label="Bank Name (Optional)"
            placeholder="e.g. HDFC Bank / SBI"
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-[#686C75]">
            Student payments continue using automated Razorpay Checkout and appear automatically in the ledger below.
          </p>
          <Button
            type="submit"
            variant="primary"
            isLoading={saving}
            className="w-full sm:w-auto gap-1.5 shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            {initialUpi?.upi_id ? 'Update Receiving UPI ID' : 'Save Receiving UPI ID'}
          </Button>
        </div>
      </form>
    </div>
  );
}
