import React, { useState } from 'react';
import { KeyRound, Lock, Sparkles } from 'lucide-react';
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
  const [showUsername, setShowUsername] = useState(false);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await albumApi.login(showUsername ? name : '', password);
      if (!res.ok) {
        setErrorMsg(res.error || 'Incorrect password. Ask the studio owner for access.');
        return;
      }
      onAuthenticated();
    } finally {
      setBusy(false);
    }
  };

  void authStatus;

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 p-4 text-zinc-100">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/90 shadow-2xl">
        <div className="border-b border-zinc-800 bg-zinc-950/70 px-6 py-5 text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="flex items-center justify-center gap-1.5 text-lg font-bold text-zinc-100">
            <Sparkles className="h-4 w-4 text-amber-400" />
            EasyAlbum Studio
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Private Online Studio — Ask the owner for the access password
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4 p-6">
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
            This studio link is password-protected. Enter the pre-configured password provided by
            the owner to continue.
          </div>

          {showUsername && (
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                User Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter name assigned by owner"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Access Password
            </label>
            <input
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password..."
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 focus:border-amber-400 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            {busy ? 'Verifying...' : 'Unlock Studio'}
          </button>

          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                setShowUsername((v) => !v);
                setErrorMsg(null);
              }}
              className="text-[11px] text-zinc-500 underline hover:text-zinc-300"
            >
              {showUsername ? 'Use Owner Master Password' : 'Have an owner-issued username?'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
