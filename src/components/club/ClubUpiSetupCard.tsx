'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { saveClubUpiAction } from '@/lib/actions/settlements';
import { buildUpiPaymentUri, type ClubUpiDetails } from '@/lib/clubFinanceHelper';
import { QrCode, CheckCircle2, AlertCircle, Save, ShieldCheck } from 'lucide-react';

interface ClubUpiSetupCardProps {
  organizationId: string;
  clubName: string;
  initialUpi: ClubUpiDetails | null;
}

export function ClubUpiSetupCard({
  organizationId,
  clubName,
  initialUpi,
}: ClubUpiSetupCardProps) {
  const router = useRouter();
  const [upiId, setUpiId] = useState(initialUpi?.upi_id || '');
  const [accountHolderName, setAccountHolderName] = useState(
    initialUpi?.account_holder_name || clubName
  );
  const [bankName, setBankName] = useState(initialUpi?.bank_name || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [previewQr, setPreviewQr] = useState<string | null>(null);

  useEffect(() => {
    const clean = upiId.trim();
    if (!clean || !clean.includes('@')) {
      setPreviewQr(null);
      return;
    }

    let cancelled = false;
    const uri = buildUpiPaymentUri({
      upiId: clean,
      payeeName: accountHolderName.trim() || clubName,
      amount: 100,
      transactionNote: `${clubName} Test`,
    });

    QRCode.toDataURL(uri, { width: 180, margin: 1 })
      .then((url) => {
        if (!cancelled) setPreviewQr(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewQr(null);
      });

    return () => {
      cancelled = true;
    };
  }, [upiId, accountHolderName, clubName]);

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
      setError(err?.message || 'Unable to save club UPI ID.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E4DF] pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-[6px] bg-[#E9EDFF] text-[#3457D5] flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-serif font-bold text-[#191B20]">
              Direct Club Receiving UPI ID
            </h2>
            <p className="text-xs text-[#686C75]">
              CampusConnect holds <strong>₹0</strong>. All paid event fees go 100% directly to your club&apos;s UPI ID below.
            </p>
          </div>
        </div>

        {initialUpi?.upi_id ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#E8F5EE] border border-[#B7E2CD] text-xs font-semibold text-[#287A54] shrink-0">
            <ShieldCheck className="w-4 h-4" /> Active: {initialUpi.upi_id}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#FEF7EB] border border-[#FCE1B6] text-xs font-semibold text-[#A96818] shrink-0">
            <AlertCircle className="w-4 h-4" /> UPI ID Required for Paid Events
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

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <Input
              id="clubBankName"
              type="text"
              label="Bank Name (Optional)"
              placeholder="e.g. HDFC Bank / SBI"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
            />

            <Button
              type="submit"
              variant="primary"
              isLoading={saving}
              className="w-full sm:w-auto gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              {initialUpi?.upi_id ? 'Update Receiving UPI ID' : 'Save Receiving UPI ID'}
            </Button>
          </div>
        </div>

        {/* Live QR Preview */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center p-4 rounded-[6px] border border-[#E5E4DF] bg-[#F7F6F2]/60 text-center space-y-2">
          {previewQr ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewQr}
                alt="Club UPI QR Preview"
                className="w-32 h-32 rounded border border-[#E5E4DF] bg-white p-1"
              />
              <p className="text-[11px] font-mono text-[#191B20] font-semibold break-all">
                {upiId.trim()}
              </p>
              <p className="text-[10px] text-[#686C75]">
                Sample ₹100 QR preview • Attendees scan with GPay/PhonePe/Paytm
              </p>
            </>
          ) : (
            <div className="py-6 space-y-1.5">
              <QrCode className="w-8 h-8 text-[#686C75]/60 mx-auto" />
              <p className="text-xs text-[#686C75]">Enter a valid UPI ID to preview payment QR</p>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
