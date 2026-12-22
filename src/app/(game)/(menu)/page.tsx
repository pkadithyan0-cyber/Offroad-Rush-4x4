'use client';
import Link from 'next/link';
import { store } from '@/client/store';
import { Logo } from '@/components/ui';

export default function Home() {
  const { profile, room } = store.use();
  return (
    <main className="home">
      <h1><Logo /></h1>
      <nav className="signs" aria-label="Main menu">
        {room?.mode === 'multi' && <Link href={`/room/${room.code}`} className="return">Back to room {room.code}</Link>}
        <Link href="/play" className="first">Play</Link>
        <Link href="/multiplayer">Multiplayer</Link>
        <Link href="/garage">Garage</Link>
        <Link href="/leaderboard">Leaderboard</Link>
        <Link href="/settings">Settings</Link>
      </nav>
      {profile !== undefined && (
        <Link href="/profile" className="driver-chip">
          {profile ? <><b>{profile.username}</b><span>{profile.guest ? 'Guest. Create an account to keep your results' : `${profile.stats.wins} wins in ${profile.stats.races} races`}</span></> : <><b>Sign in</b><span>or start playing as a guest</span></>}
        </Link>
      )}
      <Link href="/admin" className="admin-link" prefetch={false}>Admin</Link>
    </main>
  );
}
