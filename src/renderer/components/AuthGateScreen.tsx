import React, { useState } from 'react';
import { CheckCircle2, KeyRound, Lock, ShieldCheck, Sparkles, UserPlus } from 'lucide-react';
import { AuthStatus } from '../../shared/types';
import { albumApi } from '../api';

interface AuthGateScreenProps {
  authStatus: AuthStatus;
  onAuthenticated: () => void;
}

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  authStatus,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'request'>('login');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requestSentMsg, setRequestSentMsg] = useState<string | null>(null);

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await albumApi.setupAdminPassword(password);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not set password.');
        return;
      }
      onAuthenticated();
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setRequestSentMsg(null);
    setBusy(true);
    try {
      const res = await albumApi.login(name, password);
      if (!res.ok) {
        setErrorMsg(res.error || 'Sign in failed.');
        return;
      }
      onAuthenticated();
    } finally {
      setBusy(false);
    }
  };

  const handleRequestAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setRequestSentMsg(null);
    setBusy(true);
    try {
      const res = await albumApi.requestAccess({ name, password, note });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not submit request.');
        return;
      }
      setRequestSentMsg(
        `Access request submitted for "${name}". Once the studio owner approves your request, sign in using your Name and Password.`
      );
      setMode('login');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 p-4 text-zinc-100">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/90 shadow-2xl">
        {/* Top Brand Header */}
        <div className="border-b border-zinc-800 bg-zinc-950/70 px-6 py-5 text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="flex items-center justify-center gap-1.5 text-lg font-bold text-zinc-100">
            <Sparkles className="h-4 w-4 text-amber-400" />
            EasyAlbum Studio
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            {!authStatus.adminConfigured
              ? 'Set your Owner Password to protect online access'
              : 'Online Studio — Password or Owner Approval Required'}
          </p>
        </div>

        <div className="p-6">
          {!authStatus.adminConfigured ? (
            <form onSubmit={handleSetupAdmin} className="space-y-4">
              <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-[11px] text-sky-200">
                Create the master <strong>Owner / Admin Password</strong>. Only users you create or
                approve with a password will be able to access your albums online.
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Create Owner Password (min 4 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter strong password..."
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 focus:border-amber-400 focus:outline-none"
                />
              </div>
              {errorMsg && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {errorMsg}
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                {busy ? 'Locking Studio...' : 'Set Owner Password & Enter'}
              </button>
            </form>
          ) : (
            <>
              {/* Switch Sign In / Request Access */}
              <div className="mb-5 grid grid-cols-2 rounded-xl border border-zinc-800 bg-zinc-950 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
                    mode === 'login'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('request');
                    setErrorMsg(null);
                    setRequestSentMsg(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
                    mode === 'request'
                      ? 'bg-sky-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Request Access
                </button>
              </div>

              {requestSentMsg && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{requestSentMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {errorMsg}
                </div>
              )}

              {mode === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-300">
                      Name / Username <span className="text-zinc-500">(leave blank for Owner)</span>
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="admin (or your approved name)"
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-300">Password</label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password..."
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
                  >
                    <Lock className="h-4 w-4" />
                    {busy ? 'Checking...' : 'Sign In to Studio'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRequestAccess} className="space-y-3.5">
                  <p className="text-[11px] text-zinc-400">
                    Submit your name &amp; password below. You can enter only after the studio
                    owner clicks <strong>Approve</strong>.
                  </p>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-300">Your Name</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Rahul / Designer 2"
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-300">
                      Choose a Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 4 characters"
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-300">
                      Note for Owner (optional)
                    </label>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="e.g. Bride's brother / Assistant"
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-sky-400 disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    {busy ? 'Sending Request...' : 'Request Owner Approval'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
