'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Mail, CheckCircle, AlertCircle } from 'lucide-react';

interface SendRemindersButtonProps {
  eventId: string;
}

export function SendRemindersButton({ eventId }: SendRemindersButtonProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleSend = async () => {
    setLoading(true);
    setResult(null);

    try {
      const res = await fetch(`/api/cron/reminders?eventId=${encodeURIComponent(eventId)}`, {
        method: 'POST',
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setResult({
          success: true,
          message: `Dispatched ${data.remindersSent} reminder email(s) successfully!`,
        });
      } else {
        setResult({
          success: false,
          message: data.error || data.message || 'Failed to dispatch reminders.',
        });
      }
    } catch (err: any) {
      setResult({
        success: false,
        message: err?.message || 'Error triggering reminder service.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
      <Button
        onClick={handleSend}
        isLoading={loading}
        variant="outline"
        size="sm"
        className="text-xs font-semibold"
      >
        <Mail className="w-3.5 h-3.5 mr-1 text-[#3457D5]" /> Dispatch 24h Reminders
      </Button>

      {result && (
        <span
          className={`text-[11px] font-medium flex items-center gap-1 ${
            result.success ? 'text-[#287A54]' : 'text-[#B43C3C]'
          }`}
        >
          {result.success ? <CheckCircle className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
          {result.message}
        </span>
      )}
    </div>
  );
}
