'use client';
import { useState, type FormEvent } from 'react';
import { api, messageOf } from '@/client/api';
import { Logo } from '@/components/ui';

export default function AdminLogin() {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api('admin/login', 'POST', { username: String(data.get('username')), password: String(data.get('password')) });
      location.assign('/admin');
    } catch (err) { setError(messageOf(err)); setBusy(false); }
  };
  return (
    <main className="admin-login">
      <Logo small />
      <h1>Admin sign-in</h1>
      <form className="form" onSubmit={submit}>
        <label>Name<input name="username" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>Sign in</button>
      </form>
    </main>
  );
}
