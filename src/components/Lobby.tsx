'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, messageOf } from '@/client/api';
import { ask } from '@/client/net';
import { notify } from '@/client/store';
import { MAX_LAPS, MIN_PLAYERS, type RoomSettings, type RoomState } from '@/shared/protocol';
import { trackDef } from '@/shared/tracks';
import { PAINTS, vehicleDef } from '@/shared/vehicles';
import { Action, Stepper, TrackMap, TrackPicker } from './ui';

const report = (e: unknown) => notify(messageOf(e));

export function Lobby({ room, me, onLeave }: { room: RoomState; me: number; onLeave(): void }) {
  const host = room.hostId === me, mine = room.players.find((p) => p.id === me), { settings } = room;
  const [limit, setLimit] = useState(10), [site, setSite] = useState('');
  useEffect(() => { 
    setSite(location.origin);
    api<{ maxPlayersPerRoom: number; wifiAddress: string | null }>('config').then((c) => {
      setLimit(c.maxPlayersPerRoom);
      // "localhost" only opens on this computer, so friends get its Wi-Fi address.
      if (c.wifiAddress) setSite(`http://${c.wifiAddress}${location.port && `:${location.port}`}`);
    }).catch(() => {});
  }, []);
  const change = (s: Partial<RoomSettings>) => ask((io, ack) => io.emit('room:settings', { ...settings, ...s }, ack)).catch(report);
  const others = room.players.filter((p) => p.id !== room.hostId), waiting = others.filter((p) => !p.ready);
  const blocked = room.players.length < MIN_PLAYERS ? 'Share the code. You need at least 2 players.' : waiting.length ? `Waiting for ${waiting.map((p) => p.name).join(', ')}` : '';

  const share = async () => {
    // Only the address of the game. The code goes in the message, for Multiplayer, Join a room.
    const url = site || location.origin, text = `Race me. Room code ${room.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'OFFROAD RUSH 4x4', text, url });
      else { await navigator.clipboard.writeText(`${text}\n${url}`); notify('Link and room code copied'); }
    } catch (e) { if ((e as Error).name !== 'AbortError') notify(`Send this: ${url}, room code ${room.code}`); }
  };

  return (
    <div className="lobby">
      <section className="panel">
        <div className="room-code">
          <div><span>Room code</span><b data-testid="room-code">{room.code}</b></div>
          <button type="button" className="button" onClick={share}>Share link</button>
        </div>
        {site && <p className="note">Friends open <b>{site}</b>, then Multiplayer, and enter the code.</p>}
        <h2>Drivers <small>{room.players.length} of {settings.maxPlayers}</small></h2>
        <ul className="drivers">
          {room.players.map((p) => (
            <li key={p.id} className={p.connected ? '' : 'away'}>
              <i style={{ background: PAINTS[p.loadout.paint].color }} />
              <span><b>{p.name}{p.id === me ? ' (you)' : ''}</b><small>{vehicleDef(p.loadout.vehicle).name}</small></span>
              <em className={p.id === room.hostId || p.ready ? 'yes' : ''}>{!p.connected ? 'Reconnecting' : p.id === room.hostId ? 'Host' : p.ready ? 'Ready' : 'Not ready'}</em>
              {host && p.id !== me && <Action className="link" run={() => ask((s, ack) => s.emit('room:kick', { id: p.id }, ack))} onError={report}>Remove</Action>}
            </li>
          ))}
          {Array.from({ length: Math.max(0, Math.min(settings.maxPlayers, 10) - room.players.length) }, (_, i) => <li key={`e${i}`} className="empty">Open place</li>)}
        </ul>
        <div className="row">
          {host
            ? <Action className="button primary big" disabled={!!blocked} run={() => ask((s, ack) => s.emit('room:start', ack))} onError={report}>Start race</Action>
            : <Action className={`button big ${mine?.ready ? '' : 'primary'}`} run={() => ask((s, ack) => s.emit('room:ready', { ready: !mine?.ready }, ack))} onError={report}>{mine?.ready ? 'Not ready' : 'Ready'}</Action>}
          <Link className="button big" href="/garage">Change vehicle</Link>
          <button type="button" className="button big" onClick={onLeave}>Leave room</button>
        </div>
        {(host ? blocked : mine?.ready ? 'The host starts the race.' : '') && <p className="note">{host ? blocked : 'The host starts the race.'}</p>}
      </section>
      <section className="panel">
        <h2>Race</h2>
        {host ? (
          <>
            <TrackPicker value={settings.track} onChange={(track) => change({ track })} />
            <Stepper label="Laps" value={settings.laps} min={1} max={MAX_LAPS} onChange={(laps) => change({ laps })} />
            <Stepper label="Players" value={settings.maxPlayers} min={Math.max(MIN_PLAYERS, room.players.length)} max={limit} onChange={(maxPlayers) => change({ maxPlayers })} />
          </>
        ) : (
          <div className="chosen">
            <TrackMap track={settings.track} />
            <div><b>{trackDef(settings.track).name}</b><p>{trackDef(settings.track).tagline}</p><p>{settings.laps} {settings.laps === 1 ? 'lap' : 'laps'}, {trackDef(settings.track).difficulty.toLowerCase()}</p></div>
          </div>
        )}
      </section>
    </div>
  );
}
