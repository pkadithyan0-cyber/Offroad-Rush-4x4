'use client';
import { useState, type FormEvent } from 'react';
import { messageOf } from '@/client/api';
import { signIn } from '@/client/net';
import { store } from '@/client/store';

/** Sign in or create an account. Guests keep their results when they create one. */
export function AccountForm({ onDone }: { onDone?(): void }) {
  const { profile } = store.use();
  const [kind, setKind] = useState<'login' | 'register'>(profile?.guest ? 'register' : 'login');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await signIn(kind, String(data.get('username')), String(data.get('password')));
      onDone?.();
    } catch (err) { setError(messageOf(err)); }
    setBusy(false);
  };
  return (
    <form className="form" onSubmit={submit}>
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={kind === 'login'} onClick={() => setKind('login')}>Sign in</button>
        <button type="button" role="tab" aria-selected={kind === 'register'} onClick={() => setKind('register')}>Create account</button>
      </div>
      {kind === 'register' && profile?.guest && <p className="note">Your results and garage as {profile.username} move to the new account.</p>}
      <label>Driver name<input name="username" autoComplete="username" required minLength={3} maxLength={16} /></label>
      <label>Password<input name="password" type="password" autoComplete={kind === 'login' ? 'current-password' : 'new-password'} required minLength={kind === 'login' ? 1 : 8} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button primary" disabled={busy}>{kind === 'login' ? 'Sign in' : 'Create account'}</button>
    </form>
  );
}
