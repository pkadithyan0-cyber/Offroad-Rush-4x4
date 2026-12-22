'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { api, messageOf } from '@/client/api';
import { ask, ensurePlayer } from '@/client/net';
import { notify } from '@/client/store';
import { Action, Screen, Stepper, TrackPicker } from '@/components/ui';
import { MAX_LAPS, MIN_PLAYERS, type RoomState } from '@/shared/protocol';
import type { TrackId } from '@/shared/tracks';

export default function Multiplayer() {
  const router = useRouter();
  const [track, setTrack] = useState<TrackId>('pine-ridge'), [chosenLaps, setLaps] = useState<number | null>(null), [defaultLaps, setDefaultLaps] = useState(2), [maxPlayers, setMax] = useState(6), [limit, setLimit] = useState(10);
  const [code, setCode] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const laps = chosenLaps ?? defaultLaps; // the default may arrive after the player has chosen
  useEffect(() => {
    api<{ defaultLaps: number; maxPlayersPerRoom: number }>('config').then((c) => {
      setDefaultLaps(c.defaultLaps);
      setLimit(c.maxPlayersPerRoom);
      setMax((m) => Math.min(m, c.maxPlayersPerRoom));
    }).catch(() => {});
  }, []);
  const open = (room: RoomState) => router.push(`/room/${room.code}`);
  const create = async () => {
    await ensurePlayer();
    open((await ask<{ room: RoomState }>((s, ack) => s.emit('room:create', { mode: 'multi', settings: { track, laps, maxPlayers } }, ack))).room);
  };
  const join = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await ensurePlayer();
      open((await ask<{ room: RoomState }>((s, ack) => s.emit('room:join', { code }, ack))).room);
    } catch (err) { setError(messageOf(err)); }
    setBusy(false);
  };
  return (
    <Screen title="Multiplayer" wide>
      <div className="split">
        <section className="panel">
          <h2>Join a room</h2>
          <form className="form" onSubmit={join}>
            <label>Room code
              <input className="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="K7QXM" />
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="button primary big" disabled={busy || code.length !== 5}>Join room</button>
          </form>
          <p className="note">Get the code from the player who created the room.</p>
        </section>
        <section className="panel">
          <h2>Create a room</h2>
          <TrackPicker value={track} onChange={setTrack} />
          <Stepper label="Laps" value={laps} min={1} max={MAX_LAPS} onChange={setLaps} />
          <Stepper label="Players" value={maxPlayers} min={MIN_PLAYERS} max={limit} onChange={setMax} />
          <Action className="button primary big" run={create} onError={(e) => notify(messageOf(e))}>Create room</Action>
        </section>
      </div>
    </Screen>
  );
}
