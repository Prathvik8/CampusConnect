'use client';

import { useState } from 'react';
import { updateProfileAction } from '@/lib/actions/profile';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Check, Copy, User, Mail, Shield, Save, CheckCircle2 } from 'lucide-react';

interface ProfileFormProps {
  initialName: string;
  email: string;
  usn?: string;
  userId: string;
  role: string;
  createdAt: string;
}

export function ProfileForm({
  initialName,
  email,
  usn,
  userId,
  role,
  createdAt,
}: ProfileFormProps) {
  const [fullName, setFullName] = useState(initialName);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCopyId = () => {
    navigator.clipboard.writeText(userId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFeedback(null);

    const formData = new FormData();
    formData.append('fullName', fullName);

    try {
      const res = await updateProfileAction(formData);
      setFeedback(res);
      if (res.success) {
        setTimeout(() => setFeedback(null), 4000);
      }
    } catch (err: any) {
      setFeedback({
        success: false,
        message: err?.message || 'Failed to update profile.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const roleLabel =
    role === 'admin'
      ? 'University Administrator'
      : role === 'club'
      ? 'Club Lead / Organizer'
      : 'Student Participant';

  return (
    <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 sm:p-8 space-y-6 shadow-xs">
      <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-5">
        <div>
          <h2 className="text-lg font-semibold text-[#191B20]">Account Identity</h2>
          <p className="text-xs text-[#686C75]">
            Manage your personal profile and institutional credentials.
          </p>
        </div>
        <Badge
          variant={role === 'admin' ? 'warning' : role === 'club' ? 'success' : 'default'}
        >
          {roleLabel}
        </Badge>
      </div>

      <form onSubmit={handleSubmit} suppressHydrationWarning className="space-y-5">
        {/* Full Name */}
        <div className="space-y-1.5">
          <label htmlFor="fullName" className="text-xs font-semibold text-[#191B20] flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-[#3457D5]" /> Full Name
          </label>
          <Input
            id="fullName"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            className="w-full text-sm"
            placeholder="Your full legal or student name"
          />
        </div>

        {/* Email Address (Read-only) */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-[#191B20] flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-[#3457D5]" /> Registered Institutional Email
          </label>
          <div className="flex items-center gap-2">
            <Input
              type="email"
              value={email}
              disabled
              className="bg-[#F7F6F2]/70 text-[#686C75] cursor-not-allowed text-sm"
            />
            <span className="shrink-0 text-[11px] font-semibold text-[#287A54] bg-[#E8F5EE] border border-[#B7E2CD] px-2.5 py-2 rounded">
              Verified
            </span>
          </div>
          <p className="text-[11px] text-[#686C75]">
            Email address is tied to your institutional authentication credentials.
          </p>
        </div>

        {/* USN (if registered with one) */}
        {usn && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#191B20] flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#3457D5]" /> University Seat Number (USN)
            </label>
            <Input
              type="text"
              value={usn}
              disabled
              className="bg-[#F7F6F2]/70 font-mono text-sm text-[#191B20] cursor-not-allowed"
            />
          </div>
        )}

        {/* User UUID */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-[#191B20] flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-[#3457D5]" /> Unique Account Identifier (UUID)
          </label>
          <div className="flex items-center gap-2">
            <Input
              type="text"
              value={userId}
              disabled
              className="bg-[#F7F6F2]/70 font-mono text-xs text-[#686C75] cursor-not-allowed"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyId}
              className="shrink-0 flex items-center gap-1 text-xs"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#287A54]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </div>

        {/* Feedback Message */}
        {feedback && (
          <div
            className={`p-3 text-xs rounded border flex items-center gap-2 ${
              feedback.success
                ? 'bg-[#E8F5EE] text-[#287A54] border-[#B7E2CD]'
                : 'bg-[#FDF2F2] text-[#B43C3C] border-[#F8B4B4]'
            }`}
          >
            {feedback.success ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : null}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Save Button */}
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-[#686C75]" suppressHydrationWarning>
            Member since {new Date(createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
          </span>
          <Button
            type="submit"
            disabled={isSaving || fullName.trim() === initialName.trim()}
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving ? 'Saving...' : 'Save Profile'}
          </Button>
        </div>
      </form>
    </div>
  );
}
