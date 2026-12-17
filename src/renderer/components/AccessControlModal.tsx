import React, { useEffect, useState } from 'react';
import {
  Check,
  KeyRound,
  LogOut,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { AccessUserPublic, AuthStatus } from '../../shared/types';
import { albumApi } from '../api';

interface AccessControlModalProps {
  authStatus: AuthStatus;
  onRefreshStatus: () => void;
  onClose: () => void;
}

export const AccessControlModal: React.FC<AccessControlModalProps> = ({
  authStatus,
  onRefreshStatus,
  onClose,
}) => {
  const [users, setUsers] = useState<AccessUserPublic[]>([]);
  const [newUserName, setNewUserName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserNote, setNewUserNote] = useState('');
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [requireLocal, setRequireLocal] = useState(authStatus.requireOnLocalhost);
  const [msg, setMsg] = useState<string | null>(null);

  const loadUsers = async () => {
    try {
      const list = await albumApi.listAccessUsers();
      setUsers(list);
    } catch {
      // non-admin or failed
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const list = await albumApi.createApprovedUser({
        name: newUserName,
        password: newUserPassword,
        note: newUserNote,
      });
      setUsers(list);
      setMsg(`Approved access created for "${newUserName}".`);
      setNewUserName('');
      setNewUserPassword('');
      setNewUserNote('');
      onRefreshStatus();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to create user.');
    }
  };

  const handleSaveAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await albumApi.changeAdminPassword(adminPasswordInput);
    if (!res.ok) {
      setMsg(res.error || 'Could not update password.');
      return;
    }
    setAdminPasswordInput('');
    setMsg('Owner / Admin password updated!');
    onRefreshStatus();
  };

  const pendingUsers = users.filter((u) => u.status === 'pending');
  const otherUsers = users.filter((u) => u.status !== 'pending');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-100">
                Online Access &amp; Password Control
              </h2>
              <p className="text-[11px] text-zinc-400">
                Approve/reject people requesting online access or create passwords for allowed users
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {msg && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-amber-200">
              {msg}
            </div>
          )}

          {/* Pending Requests */}
          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-zinc-200">
                Pending Online Access Requests ({pendingUsers.length})
              </span>
              <button
                type="button"
                onClick={() => void loadUsers()}
                className="text-[11px] text-sky-400 underline hover:text-sky-300"
              >
                Refresh
              </button>
            </div>
            {pendingUsers.length === 0 ? (
              <p className="text-[11px] text-zinc-500">
                No pending requests right now. Anyone who visits your online link without a password
                can submit a request here for your approval.
              </p>
            ) : (
              <div className="space-y-2">
                {pendingUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5"
                  >
                    <div>
                      <div className="font-bold text-amber-200">{u.name}</div>
                      {u.note && <div className="text-[10px] text-zinc-300">{u.note}</div>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          setUsers(await albumApi.setAccessUserStatus(u.id, 'active'));
                          setMsg(`Approved access for "${u.name}".`);
                          onRefreshStatus();
                        }}
                        className="flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 font-bold text-zinc-950 hover:bg-emerald-400"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Allow
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setUsers(await albumApi.setAccessUserStatus(u.id, 'rejected'));
                          setMsg(`Denied access for "${u.name}".`);
                          onRefreshStatus();
                        }}
                        className="flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1 font-semibold text-red-300 hover:bg-red-500/25"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Deny
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Direct Create User + Password */}
          <form
            onSubmit={handleCreateMember}
            className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5"
          >
            <div className="flex items-center gap-1.5 font-bold text-zinc-200">
              <UserPlus className="h-3.5 w-3.5 text-sky-400" />
              Pre-Allow a Person with Name &amp; Password
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                required
                minLength={2}
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                placeholder="Name (e.g. Rahul)"
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs"
              />
              <input
                type="password"
                required
                minLength={4}
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
                placeholder="Password (min 4 chars)"
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={newUserNote}
                onChange={(e) => setNewUserNote(e.target.value)}
                placeholder="Note (optional)"
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-bold text-zinc-950 hover:bg-sky-400"
            >
              + Add &amp; Allow User
            </button>
          </form>

          {/* Existing Allowed / Revoked Users */}
          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
            <div className="font-bold text-zinc-200">
              Managed Users ({otherUsers.length})
            </div>
            {otherUsers.length === 0 ? (
              <p className="text-[11px] text-zinc-500">No extra users added yet.</p>
            ) : (
              <div className="space-y-1.5">
                {otherUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-zinc-100">{u.name}</span>
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                          u.status === 'active'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-red-500/20 text-red-300'
                        }`}
                      >
                        {u.status === 'active' ? 'Allowed' : u.status}
                      </span>
                      {u.note && <span className="ml-2 text-[10px] text-zinc-400">({u.note})</span>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {u.status === 'active' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            setUsers(await albumApi.setAccessUserStatus(u.id, 'revoked'));
                            setMsg(`Revoked online access for "${u.name}".`);
                            onRefreshStatus();
                          }}
                          className="rounded border border-amber-500/40 px-2 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/15"
                        >
                          Revoke
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            setUsers(await albumApi.setAccessUserStatus(u.id, 'active'));
                            setMsg(`Re-allowed online access for "${u.name}".`);
                            onRefreshStatus();
                          }}
                          className="rounded border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/15"
                        >
                          Allow Again
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          setUsers(await albumApi.deleteAccessUser(u.id));
                          onRefreshStatus();
                        }}
                        className="rounded p-1 text-zinc-500 hover:text-red-400"
                        title="Delete user"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Owner / Admin Password & Localhost Lock */}
          <form
            onSubmit={handleSaveAdminPassword}
            className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5"
          >
            <div className="flex items-center gap-1.5 font-bold text-zinc-200">
              <KeyRound className="h-3.5 w-3.5 text-amber-400" />
              Owner / Admin Master Password{' '}
              <span className="text-[10px] font-normal text-emerald-300">
                ({authStatus.adminConfigured ? 'Configured' : 'Not set yet'})
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                required
                minLength={4}
                value={adminPasswordInput}
                onChange={(e) => setAdminPasswordInput(e.target.value)}
                placeholder={authStatus.adminConfigured ? 'Enter new owner password...' : 'Set owner password...'}
                className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-zinc-950 hover:bg-amber-400"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Save Password
              </button>
            </div>
            <label className="flex cursor-pointer items-center gap-2 pt-1 text-[11px] text-zinc-400">
              <input
                type="checkbox"
                checked={requireLocal}
                onChange={async (e) => {
                  const next = await albumApi.setRequireLoginOnLocalhost(e.target.checked);
                  setRequireLocal(next);
                  onRefreshStatus();
                }}
                className="accent-amber-500"
              />
              Also require login on local PC (`localhost:5173`) — online / LAN access is ALWAYS locked
            </label>
          </form>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-800 px-5 py-3 text-xs">
          {authStatus.authRequired ? (
            <button
              type="button"
              onClick={async () => {
                await albumApi.logout();
                onRefreshStatus();
                onClose();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 font-semibold text-red-300 hover:bg-red-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          ) : (
            <span className="text-[11px] text-zinc-500">
              Online visitors are always gated by password &amp; your approval
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-zinc-800 px-4 py-1.5 font-semibold text-zinc-200 hover:bg-zinc-700"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
