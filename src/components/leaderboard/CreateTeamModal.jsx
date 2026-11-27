import { LuTriangleAlert, LuX } from 'react-icons/lu';
import { useCreateTeamForm } from '../../hooks/useTeamForms';
import { ACCOUNT_COLORS } from '../../lib/accounts';
import { teamAccountOptions } from '../../lib/teams';
import { btnOutline, btnPrimary } from '../../lib/ui';

export default function CreateTeamModal({ isOpen, onClose, onSuccess, tradingAccounts = [] }) {
  const {
    name, setName, tag, setTag, description, setDescription, color, setColor, accountId, setAccountId,
    loading, error, publishedAccounts, handleSubmit,
  } = useCreateTeamForm({ open: isOpen, tradingAccounts, onClose, onSuccess });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-zinc-950/60 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl transition-all">
        <div className="border-b border-zinc-100 px-6 py-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-zinc-900">Create New Team</h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              aria-label="Close"
            >
              <LuX className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Form a trading clan and compete with other teams on the leaderboard.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block font-semibold text-zinc-700 mb-1">
                Team Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={30}
                placeholder="e.g. Bullish Traders"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm text-zinc-900 focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-zinc-700 mb-1">
                Tag <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={5}
                placeholder="BULL"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm font-bold uppercase tracking-wider text-zinc-900 focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-zinc-700 mb-1">Description</label>
            <textarea
              rows={2}
              maxLength={150}
              placeholder="What is your team's focus or motto?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs text-zinc-900 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-zinc-700 mb-1.5">Team Color Theme</label>
            <div className="flex items-center gap-2">
              {ACCOUNT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-7 w-7 rounded-full transition ${
                    color === c ? 'scale-110 ring-2 ring-violet-600 ring-offset-2' : 'hover:scale-105 opacity-80'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-zinc-700 mb-1">
              Representing Account
            </label>
            {publishedAccounts.length === 0 ? (
              <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800">
                <LuTriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>
                  You don't have any published trading accounts yet. Your team will be created, but to contribute PnL to your team rank, publish an account in <strong>Accounts</strong>.
                </span>
              </div>
            ) : (
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs text-zinc-900 focus:border-violet-500 focus:outline-none"
              >
                {teamAccountOptions(publishedAccounts).map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            )}
          </div>

          <div className="mt-6 flex justify-end gap-2 border-t border-zinc-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className={`${btnOutline} !px-4 !py-2 text-xs`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className={`${btnPrimary} !px-5 !py-2 text-xs font-semibold`}
            >
              {loading ? 'Creating…' : 'Create Team'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
