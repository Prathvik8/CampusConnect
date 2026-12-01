'use client';

import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { setClubStatusAction, deleteClubSafelyAction } from '@/lib/actions/admin';
import { ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';

interface ClubAdminActionsProps {
  clubId: string;
  currentStatus: 'active' | 'suspended' | 'deleted';
  clubName: string;
}

export function ClubAdminActions({ clubId, currentStatus, clubName }: ClubAdminActionsProps) {
  const [isPending, startTransition] = useTransition();

  const handleToggleStatus = () => {
    const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
    const confirmMsg =
      nextStatus === 'suspended'
        ? `Are you sure you want to suspend "${clubName}"? Operators will be locked out from organizing events.`
        : `Re-activate "${clubName}"?`;

    if (!confirm(confirmMsg)) return;

    startTransition(async () => {
      await setClubStatusAction(clubId, nextStatus);
    });
  };

  const handleDelete = () => {
    const confirmMsg = `DANGER: Are you sure you want to delete "${clubName}"? This will soft-delete the organization and revoke operator access.`;
    if (!confirm(confirmMsg)) return;

    startTransition(async () => {
      await deleteClubSafelyAction(clubId);
    });
  };

  if (currentStatus === 'deleted') {
    return (
      <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-xs text-[#B43C3C] font-semibold">
        This club has been deleted.
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {currentStatus === 'active' ? (
        <Button
          onClick={handleToggleStatus}
          variant="outline"
          isLoading={isPending}
          className="text-[#A96818] border-[#FCE1B6] hover:bg-[#FEF7EB] gap-1.5"
        >
          <ShieldAlert className="w-4 h-4" /> Suspend Club
        </Button>
      ) : (
        <Button
          onClick={handleToggleStatus}
          variant="primary"
          isLoading={isPending}
          className="bg-[#287A54] hover:bg-[#206344] gap-1.5"
        >
          <ShieldCheck className="w-4 h-4" /> Activate Club
        </Button>
      )}

      <Button
        onClick={handleDelete}
        variant="danger"
        isLoading={isPending}
        className="gap-1.5"
      >
        <Trash2 className="w-4 h-4" /> Delete Club
      </Button>
    </div>
  );
}
