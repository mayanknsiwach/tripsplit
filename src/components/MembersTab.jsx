import { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  Copy,
  Loader2,
  Shield,
  ShieldCheck,
  Ticket,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { formatDate, getTodayDateString } from '../utils/tripUtils';

export default function MembersTab({ trip, currentUser }) {
  const members = Array.isArray(trip?.members) ? trip.members : [];
  const currentMember = members.find((m) => m.uid === currentUser?.uid);
  const isAdmin = currentMember?.role === 'admin';
  const adminCount = members.filter((m) => m.role === 'admin').length;
  const activeCount = members.filter((m) => m.status !== 'left').length;

  const [copied, setCopied] = useState(false);
  const [updatingUid, setUpdatingUid] = useState('');
  const [error, setError] = useState('');

  // Inline "Mark as Left" date confirmation state
  const [leavingUid, setLeavingUid] = useState('');
  const [leaveDateInput, setLeaveDateInput] = useState(getTodayDateString());

  const inviteUrl = `${window.location.origin}/join/${trip.joinCode}`;

  async function handleCopyInviteLink() {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(inviteUrl);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = inviteUrl;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setError('Could not copy invite link automatically. Please copy it manually.');
    }
  }

  async function persistMembers(updatedMembers, targetUid) {
    setError('');
    setUpdatingUid(targetUid);
    try {
      await updateDoc(doc(db, 'trips', trip.id), {
        members: updatedMembers,
      });
    } catch (err) {
      console.error('Failed to update members:', err);
      setError(err?.message || 'Failed to update member details. Please try again.');
    } finally {
      setUpdatingUid('');
    }
  }

  async function handleToggleRole(member) {
    if (!isAdmin) return;

    const isLastAdminSelf =
      member.uid === currentUser?.uid && member.role === 'admin' && adminCount <= 1;
    if (isLastAdminSelf) {
      setError('You are the last admin on this trip and cannot demote yourself.');
      return;
    }

    const nextRole = member.role === 'admin' ? 'member' : 'admin';
    const updated = members.map((m) =>
      m.uid === member.uid ? { ...m, role: nextRole } : m
    );
    await persistMembers(updated, member.uid);
  }

  async function handleJoinDateChange(member, nextDate) {
    if (!isAdmin || !nextDate) return;
    if (member.leftAt && nextDate > member.leftAt) {
      setError('Join date cannot be after the member’s leave date.');
      return;
    }
    const updated = members.map((m) =>
      m.uid === member.uid ? { ...m, joinedAt: nextDate } : m
    );
    await persistMembers(updated, member.uid);
  }

  function startMarkAsLeft(member) {
    setError('');
    setLeavingUid(member.uid);
    setLeaveDateInput(getTodayDateString());
  }

  async function confirmMarkAsLeft(member) {
    if (!isAdmin) return;
    const chosenDate = leaveDateInput || getTodayDateString();
    if (member.joinedAt && chosenDate < member.joinedAt) {
      setError('Leave date cannot be earlier than the member’s join date.');
      return;
    }

    const updated = members.map((m) =>
      m.uid === member.uid ? { ...m, status: 'left', leftAt: chosenDate } : m
    );
    setLeavingUid('');
    await persistMembers(updated, member.uid);
  }

  async function handleReactivate(member) {
    if (!isAdmin) return;
    const updated = members.map((m) =>
      m.uid === member.uid ? { ...m, status: 'active', leftAt: null } : m
    );
    await persistMembers(updated, member.uid);
  }

  return (
    <div className="space-y-5">
      {/* Trip Pass / Invite Stub */}
      <section className="rounded-2xl border-2 border-dashed border-[#D6CEC2] bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F3E8D8] px-2.5 py-0.5 text-xs font-semibold text-[#8C5A2B]">
              <Ticket className="h-3.5 w-3.5" />
              <span>Trip Pass</span>
            </div>
            <h2 className="mt-2 font-display text-lg font-bold text-[#1C1917]">
              Invite fellow travelers
            </h2>
            <p className="mt-0.5 text-sm text-[#6B655E]">
              Share this join code or link so friends can join the trip.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:items-end">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E8E2D9] bg-[#FAF8F5] px-4 py-2 sm:justify-start">
              <span className="text-xs font-medium uppercase tracking-wider text-[#6B655E]">
                Code
              </span>
              <span className="font-mono text-xl font-bold tracking-[0.2em] text-[#1C1917]">
                {trip.joinCode}
              </span>
            </div>

            <button
              type="button"
              onClick={handleCopyInviteLink}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition-colors ${
                copied
                  ? 'border border-[#D95D39]/30 bg-[#F3E8D8] text-[#8C5A2B]'
                  : 'bg-[#D95D39] text-white hover:bg-[#C24B29]'
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Copy Invite Link</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-[#E8E2D9] bg-[#FAF8F5] px-3 py-2 text-xs text-[#6B655E] break-all">
          Invite URL: <span className="font-mono text-[#1C1917]">{inviteUrl}</span>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#F2C9C2] bg-[#FDF2F0] p-4 text-sm text-[#9E2A1C]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B83A2D]" />
          <span>{error}</span>
        </div>
      )}

      {/* Member List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#D95D39]" />
            <h2 className="font-display text-base font-bold text-[#1C1917]">
              Members ({members.length})
            </h2>
          </div>
          <span className="rounded-full bg-[#F3E8D8] px-2.5 py-0.5 text-xs font-semibold text-[#8C5A2B]">
            {activeCount} active
          </span>
        </div>

        {members.length === 0 ? (
          <div className="rounded-2xl border border-[#E8E2D9] bg-white px-6 py-10 text-center text-sm text-[#6B655E] shadow-sm">
            No members found on this trip yet.
          </div>
        ) : (
          <div className="space-y-3">
            {members.map((member) => {
              const isSelf = member.uid === currentUser?.uid;
              const isMemberAdmin = member.role === 'admin';
              const isLeft = member.status === 'left';
              const isUpdating = updatingUid === member.uid;
              const isLastAdminSelf = isSelf && isMemberAdmin && adminCount <= 1;
              const isConfirmingLeave = leavingUid === member.uid;

              const initials = (member.name || member.email || 'T')
                .split(' ')
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0].toUpperCase())
                .join('');

              return (
                <div
                  key={member.uid}
                  className={`rounded-2xl border border-[#E8E2D9] bg-white p-4 shadow-sm sm:p-5 ${
                    isLeft ? 'bg-[#FCFBF9] opacity-80' : ''
                  }`}
                >
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    {/* Member Identity & Metadata */}
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                          isLeft
                            ? 'bg-[#EFECE6] text-[#6B655E]'
                            : 'bg-[#F3E8D8] text-[#8C5A2B]'
                        }`}
                      >
                        {initials || 'T'}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-display text-base font-bold text-[#1C1917]">
                            {member.name || 'Traveler'}
                          </span>
                          {isSelf && (
                            <span className="rounded-full border border-[#E8E2D9] bg-[#FAF8F5] px-2 py-0.5 text-[11px] font-medium text-[#6B655E]">
                              You
                            </span>
                          )}

                          {/* Role Badge */}
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              isMemberAdmin
                                ? 'bg-[#F3E8D8] text-[#8C5A2B]'
                                : 'bg-[#EFECE6] text-[#6B655E]'
                            }`}
                          >
                            {isMemberAdmin ? (
                              <ShieldCheck className="h-3.5 w-3.5" />
                            ) : (
                              <Shield className="h-3.5 w-3.5" />
                            )}
                            {isMemberAdmin ? 'Admin' : 'Member'}
                          </span>

                          {/* Status Tag */}
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              isLeft
                                ? 'bg-[#EFECE6] text-[#6B655E]'
                                : 'bg-[#FDF1ED] text-[#D95D39]'
                            }`}
                          >
                            {isLeft ? 'Left' : 'Active'}
                          </span>
                        </div>

                        {member.email && (
                          <p className="mt-0.5 truncate text-sm text-[#6B655E]">
                            {member.email}
                          </p>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B655E]">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-[#8C5A2B]" />
                            Joined:{' '}
                            <strong className="font-medium text-[#1C1917]">
                              {formatDate(member.joinedAt)}
                            </strong>
                          </span>

                          {isLeft && member.leftAt && (
                            <span className="inline-flex items-center gap-1 text-[#8C5A2B]">
                              <Calendar className="h-3.5 w-3.5" />
                              Left:{' '}
                              <strong className="font-medium">
                                {formatDate(member.leftAt)}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Admin Controls */}
                    {isAdmin && (
                      <div className="flex flex-col gap-2.5 border-t border-[#E8E2D9] pt-3 md:items-end md:border-t-0 md:pt-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {/* Edit Join Date */}
                          <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-medium text-[#6B655E] focus-within:border-[#D95D39]">
                            <span>Joined:</span>
                            <input
                              type="date"
                              value={member.joinedAt || ''}
                              disabled={isUpdating}
                              onChange={(e) => handleJoinDateChange(member, e.target.value)}
                              aria-label={`Join date for ${member.name || 'member'}`}
                              className="bg-transparent text-xs font-semibold text-[#1C1917] focus:outline-none disabled:opacity-60"
                            />
                          </label>

                          {/* Toggle Role Button */}
                          <button
                            type="button"
                            onClick={() => handleToggleRole(member)}
                            disabled={isUpdating || isLastAdminSelf}
                            title={
                              isLastAdminSelf
                                ? 'Cannot demote the only admin on the trip'
                                : isMemberAdmin
                                  ? 'Demote to Member'
                                  : 'Promote to Admin'
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E2D9] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-[#FAF8F5] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            {isUpdating ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D95D39]" />
                            ) : (
                              <ShieldCheck className="h-3.5 w-3.5 text-[#D95D39]" />
                            )}
                            {isMemberAdmin ? 'Demote to Member' : 'Promote to Admin'}
                          </button>

                          {/* Mark as Left / Reactivate Button */}
                          {isLeft ? (
                            <button
                              type="button"
                              onClick={() => handleReactivate(member)}
                              disabled={isUpdating}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#D95D39] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#C24B29] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              Reactivate
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startMarkAsLeft(member)}
                              disabled={isUpdating}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6C99E] bg-[#F3E8D8] px-3 py-1.5 text-xs font-semibold text-[#8C5A2B] transition-colors hover:bg-[#EAD9C2] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                              Mark as Left
                            </button>
                          )}
                        </div>

                        {isConfirmingLeave && (
                          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E6C99E] bg-[#FDF6EB] p-2.5 text-xs">
                            <span className="font-medium text-[#8C5A2B]">Leave date:</span>
                            <input
                              type="date"
                              value={leaveDateInput}
                              min={member.joinedAt || undefined}
                              onChange={(e) => setLeaveDateInput(e.target.value)}
                              className="rounded-lg border border-[#E2DBD0] bg-white px-2 py-1 text-xs font-medium text-[#1C1917] focus:border-[#D95D39] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => confirmMarkAsLeft(member)}
                              disabled={isUpdating}
                              className="rounded-lg bg-[#D95D39] px-2.5 py-1 font-semibold text-white hover:bg-[#C24B29]"
                            >
                              Confirm Left
                            </button>
                            <button
                              type="button"
                              onClick={() => setLeavingUid('')}
                              className="rounded-lg px-2 py-1 font-medium text-[#6B655E] hover:bg-white"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
