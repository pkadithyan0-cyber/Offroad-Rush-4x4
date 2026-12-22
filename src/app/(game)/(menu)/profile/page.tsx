'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { api, messageOf } from '@/client/api';
import { loadProfile, signOut } from '@/client/net';
import { notify, store } from '@/client/store';
import { AccountForm } from '@/components/Account';
import { Action, Screen } from '@/components/ui';
import type { Profile, RaceResult, RoomMode } from '@/shared/protocol';
import { formatTime, ordinal } from '@/shared/race';
import { trackDef, type TrackId } from '@/shared/tracks';

interface Race { id: string; track: TrackId; laps: number; mode: RoomMode; endedAt: number; results: RaceResult[] }

export default function ProfilePage() {
  const { profile } = store.use(), router = useRouter(), id = profile?.id;
  const [races, setRaces] = useState<Race[]>([]);
  useEffect(() => {
    if (!id) return;
    void loadProfile();
    api<{ races: Race[] }>('profile/history').then((r) => setRaces(r.races)).catch(() => {});
  }, [id]);
  const rename = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      const reply = await api<{ profile: Profile }>('profile', 'PATCH', { username: String(new FormData(e.currentTarget).get('username')) });
      store.set({ profile: reply.profile });
      notify('Name changed');
    } catch (err) { notify(messageOf(err)); }
  };
  if (profile === undefined) return <Screen title="Driver">{null}</Screen>;
  if (!profile) return <Screen title="Sign in"><section className="panel narrow"><AccountForm onDone={() => router.push('/')} /></section></Screen>;
  const { stats } = profile;
  return (
    <Screen title={profile.username}>
      <section className="panel">
        <dl className="stats">
          <div><dt>Races</dt><dd>{stats.races}</dd></div><div><dt>Finished</dt><dd>{stats.finished}</dd></div><div><dt>Wins</dt><dd>{stats.wins}</dd></div><div><dt>Podiums</dt><dd>{stats.podiums}</dd></div>
          {stats.bestLaps.map((b) => <div key={b.track}><dt>{trackDef(b.track).name}</dt><dd>{formatTime(b.bestLap)}</dd></div>)}
        </dl>
      </section>
      {profile.guest && <section className="panel narrow"><h2>Keep your results</h2><AccountForm /></section>}
      <section className="panel narrow">
        <form className="form inline" onSubmit={rename}><label>Driver name<input key={profile.username} name="username" defaultValue={profile.username} minLength={3} maxLength={16} required /></label><button className="button">Rename</button></form>
        {!profile.guest && <Action run={async () => { await signOut(); router.push('/'); }} onError={(e) => notify(messageOf(e))}>Sign out</Action>}
      </section>
      <section className="panel">
        <h2>Recent races</h2>
        {!races.length && <p className="empty-note">Your finished races appear here.</p>}
        {!!races.length && <div className="table-wrap"><table>
          <thead><tr><th scope="col">Track</th><th scope="col">Date</th><th scope="col" className="num">Place</th><th scope="col" className="num">Time</th><th scope="col" className="num">Best lap</th></tr></thead>
          <tbody>{races.map((r) => {
            const mine = r.results.find((x) => x.id === profile.id)!;
            return <tr key={r.id}><th scope="row">{trackDef(r.track).name}, {r.laps} {r.laps === 1 ? 'lap' : 'laps'}</th><td>{new Date(r.endedAt).toLocaleDateString()}</td><td className="num">{r.mode === 'solo' ? 'Solo' : mine.time === null ? '–' : `${ordinal(mine.position)} of ${r.results.length}`}</td><td className="num strong">{mine.time === null ? 'Not finished' : formatTime(mine.time)}</td><td className="num">{formatTime(mine.bestLap)}</td></tr>;
          })}</tbody>
        </table></div>}
      </section>
    </Screen>
  );
}
