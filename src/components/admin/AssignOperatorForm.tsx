'use client';

import { useState } from 'react';
import { assignClubOperatorAction } from '@/lib/actions/admin';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UserPlus, CheckCircle2, AlertCircle } from 'lucide-react';

interface AssignOperatorFormProps {
  clubId: string;
}

export function AssignOperatorForm({ clubId }: AssignOperatorFormProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'owner' | 'admin' | 'organizer'>('organizer');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    setLoading(true);
    setMessage(null);
    setError(null);

    try {
      const res = await assignClubOperatorAction(clubId, email, role);
      if (res.success) {
        setMessage(res.message);
        setEmail('');
      } else {
        setError(res.message);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to assign operator');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleAssign} className="p-4 bg-[#F7F6F2] rounded-[6px] border border-[#E5E4DF] space-y-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#191B20]">
        <UserPlus className="w-3.5 h-3.5 text-[#3457D5]" />
        Assign Operator by Email
      </div>

      {message && (
        <div className="p-2.5 bg-[#E8F5EE] border border-[#B7E2CD] rounded text-xs text-[#287A54] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-2.5 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-xs text-[#B43C3C] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <Input
          type="email"
          placeholder="student-lead@gmail.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="bg-white text-xs"
        />

        <select
          value={role}
          onChange={(e) => setRole(e.target.value as any)}
          className="h-10 px-3 rounded-[6px] border border-[#E5E4DF] bg-white text-xs text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none"
        >
          <option value="organizer">Organizer</option>
          <option value="admin">Club Admin</option>
          <option value="owner">Club Owner</option>
        </select>

        <Button
          type="submit"
          variant="primary"
          isLoading={loading}
          className="shrink-0 text-xs px-4"
        >
          Assign Operator
        </Button>
      </div>
      <p className="text-[11px] text-[#686C75]">
        User must already have registered an account. Their profile will be promoted to club operator role.
      </p>
    </form>
  );
}
