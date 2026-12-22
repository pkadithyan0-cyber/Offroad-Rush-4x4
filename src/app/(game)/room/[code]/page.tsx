'use client';
// One address for the whole life of a room: lobby, race and results.
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { messageOf } from '@/client/api';
import { ask, ensurePlayer, loadProfile, setRoom } from '@/client/net';
import { notify, store } from '@/client/store';
import { Lobby } from '@/components/Lobby';
import { Race } from '@/components/Race';
import { Results } from '@/components/Results';
import { Logo, Screen } from '@/components/ui';
import type { RoomState } from '@/shared/protocol';

export default function RoomPage() {
  const code = useParams<{ code: string }>().code.toUpperCase(), router = useRouter();
  const { profile, room, connection } = store.use();
  const [error, setError] = useState(''), [finished, setFinished] = useState<RoomState | null>(null);
  const inside = useRef(false), leaving = useRef(false), raced = useRef<string | null>(null);
  const known = profile !== undefined, here = room?.code === code ? room : null;

  // Opened from a shared link, or after a reload: join first.
  useEffect(() => {
    if (!known || leaving.current) return;
    if (store.get().room?.code === code) { inside.current = true; return; }
    if (inside.current) return;
    let cancelled = false;
    (async () => {
      try {
        await ensurePlayer();
        const reply = await ask<{ room: RoomState }>((s, ack) => s.emit('room:join', { code }, ack));
        if (cancelled) return;
        inside.current = true;
        setRoom(reply.room);
      } catch (e) { if (!cancelled) setError(messageOf(e)); }
    })();
    return () => { cancelled = true; };
  }, [known, code]);

  // The server says that we are no longer in the room.
  useEffect(() => {
    if (here) inside.current = true;
    else if (inside.current && !leaving.current && connection === 'on' && !finished) router.replace('/multiplayer');
  }, [here, connection, finished, router]);

  if (here && here.raceId && here.phase !== 'results') raced.current = here.raceId;
  const results = here?.phase === 'results' && here.raceId === raced.current ? here : null;
  // Keep the result on screen even when someone else already went back to the lobby.
  useEffect(() => { if (results) { setFinished(results); void loadProfile(false); } }, [results]);
  const racing = here && ['loading', 'countdown', 'racing'].includes(here.phase);
  useEffect(() => { if (racing) setFinished(null); }, [racing]);

  const leave = async () => {
    leaving.current = true;
    await ask((s, ack) => s.emit('room:leave', ack)).catch(() => {});
    setRoom(null);
    router.push('/');
  };
  const again = async () => {
    if (store.get().room?.phase === 'results') await ask((s, ack) => s.emit('room:again', ack));
    setFinished(null);
  };

  const restart = () => ask((s, ack) => s.emit('room:again', ack)).catch((e) => notify(messageOf(e)));

  if (error) return <Screen title="Room" back="/multiplayer" backLabel="Multiplayer"><section className="panel narrow"><p className="error" role="alert">{error}</p></section></Screen>;
  const me = profile?.id;
  if (me && here && (racing || results)) {
    return (
      <Race key={here.raceId} room={here} me={me} onLeave={leave} onRestart={here.mode === 'solo' ? () => void restart() : undefined}>
        {results && <Results room={results} me={me} onAgain={again} onLeave={leave} />}
      </Race>
    );
  }
  if (me && finished) return <div className="drive over"><Results room={finished} me={me} onAgain={again} onLeave={leave} /></div>;
  if (me && here) return <Screen title="Waiting room" wide><Lobby room={here} me={me} onLeave={leave} /></Screen>;
  return <div className="loading"><Logo /><p role="status">Joining room {code}…</p></div>;
}
