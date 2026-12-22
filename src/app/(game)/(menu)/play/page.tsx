'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, messageOf } from '@/client/api';
import { ask, ensurePlayer } from '@/client/net';
import { notify } from '@/client/store';
import { Action, Screen, Stepper, TrackPicker } from '@/components/ui';
import { MAX_LAPS, type RoomState } from '@/shared/protocol';
import type { TrackId } from '@/shared/tracks';

export default function Play() {
  const router = useRouter();
  const [track, setTrack] = useState<TrackId>('pine-ridge'), [chosenLaps, setLaps] = useState<number | null>(null), [defaultLaps, setDefaultLaps] = useState(2);
  const laps = chosenLaps ?? defaultLaps; // the default may arrive after the player has chosen
  useEffect(() => { api<{ defaultLaps: number }>('config').then((c) => setDefaultLaps(c.defaultLaps)).catch(() => {}); }, []);
  const race = async () => {
    await ensurePlayer();
    const { room } = await ask<{ room: RoomState }>((s, ack) => s.emit('room:create', { mode: 'solo', settings: { track, laps, maxPlayers: 1 } }, ack));
    router.push(`/room/${room.code}`);
  };
  return (
    <Screen title="Play">
      <section className="panel">
        <TrackPicker value={track} onChange={setTrack} />
        <Stepper label="Laps" value={laps} min={1} max={MAX_LAPS} onChange={setLaps} />
        <div className="row">
          <Action className="button primary big" run={race} onError={(e) => notify(messageOf(e))}>Race the clock</Action>
          <button type="button" className="button big" onClick={() => router.push(`/drive/${track}`)}>Free drive</button>
        </div>
        <p className="note">Race times count for the leaderboard. Free drive has no timer and no checkpoints.</p>
      </section>
    </Screen>
  );
}
