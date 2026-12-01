'use client';

import { useState } from 'react';
import { updateUserRoleAction } from '@/lib/actions/admin';
import type { UserRole } from '@/types/database';

interface UserRoleSwitcherProps {
  userId: string;
  currentRole: UserRole;
  userEmail: string;
}

export function UserRoleSwitcher({ userId, currentRole, userEmail }: UserRoleSwitcherProps) {
  const [role, setRole] = useState<UserRole>(currentRole);
  const [loading, setLoading] = useState(false);

  const handleChange = async (newRole: UserRole) => {
    if (newRole === role) return;

    const confirmed = window.confirm(
      `Are you sure you want to change ${userEmail}'s role to "${newRole}"?`
    );
    if (!confirmed) return;

    setLoading(true);
    try {
      const res = await updateUserRoleAction(userId, newRole);
      if (res.success) {
        setRole(newRole);
      } else {
        alert(res.message);
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to update role');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="inline-flex items-center gap-1">
      <select
        value={role}
        disabled={loading}
        onChange={(e) => handleChange(e.target.value as UserRole)}
        className="h-8 px-2 rounded-[4px] border border-[#E5E4DF] bg-white text-xs font-medium text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none disabled:opacity-50"
      >
        <option value="participant">Participant</option>
        <option value="club">Club Operator</option>
        <option value="admin">Administrator</option>
      </select>
      {loading && <span className="text-[10px] text-[#686C75] animate-pulse">Saving...</span>}
    </div>
  );
}
