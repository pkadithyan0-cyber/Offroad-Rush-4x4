'use client';
// Connects the driving screen to a race on the server.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { ask, connect, serverNow } from '@/client/net';
import { notify } from '@/client/store';
import type { Game, RaceLink } from '@/game/game';
import type { RoomState, Snapshot } from '@/shared/protocol';
import type { Pose } from '@/shared/world';
import { Drive } from './Drive';
import type { HudFeed } from './Hud';
import { Countdown } from './Hud';

export function Race({ room, me, onLeave, onRestart, children }: { room: RoomState; me: number; onLeave(): void; onRestart?(): void; children?: ReactNode }) {
  const game = useRef<Game | null>(null), feed = useRef<HudFeed>({ hud: null, snapshot: null });
  const joined = useRef(false);
  // The list of drivers stays complete here, even when someone leaves.
  const players = useRef(new Map(room.players.map((p) => [p.id, p])));
  for (const p of room.players) players.current.set(p.id, p);
  const { raceId, startAt } = room;

  const session = useMemo(() => {
    const mine = room.players.find((p) => p.id === me)!;
    const link: RaceLink = {
      playerId: me, slot: mine.slot, laps: room.settings.laps, players: room.players, now: serverNow,
      move: (epoch, motion) => { const s = connect(); if (s.connected) s.emit('race:move', { epoch, motion }); },
      reset: () => ask<{ pose: Pose; epoch: number }>((s, ack) => s.emit('race:reset', ack)).catch((e: Error) => { notify(e.message); return null; }),
    };
    return { mode: 'race' as const, track: room.settings.track, loadout: mine.loadout, link };
    // One session per race
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raceId]);

  useEffect(() => {
    const socket = connect();
    const onSnapshot = (s: Snapshot) => {
      feed.current.snapshot = s;
      const g = game.current;
      if (!g) return;
      if (!joined.current) {
        // After a page reload in the middle of a race, continue from where the server has us.
        joined.current = true;
        const mine = s.players.find((p) => p[0] === me), at = g.vehicle.body.translation();
        if (mine && (mine[4] > 0 || Math.hypot(mine[1][0] - at.x, mine[1][2] - at.z) > 3)) {
          const [x, , z, , qy, , qw] = mine[1];
          g.place({ x, y: g.world.heightAt(x, z), z, yaw: 2 * Math.atan2(qy, qw) }, mine[4]);
        }
      }
      g.onSnapshot(s);
    };
    const onCorrect = ({ pose, epoch }: { pose: Pose; epoch: number }) => game.current?.place(pose, epoch);
    socket.on('race:snapshot', onSnapshot);
    socket.on('race:correct', onCorrect);
    return () => { socket.off('race:snapshot', onSnapshot); socket.off('race:correct', onCorrect); };
  }, [me]);
  useEffect(() => { if (game.current) game.current.startAt = startAt; }, [startAt]);

  // The server has ended the race: whoever is still driving stops here.
  const over = room.phase === 'results';
  useEffect(() => { if (game.current) game.current.over = over; }, [over]);

  const behind = room.players.filter((p) => !p.loaded).map((p) => p.name);
  return (
    <Drive
      session={session} feed={feed} onLeave={onLeave} onRestart={onRestart} over={over}
      onGame={(g) => {
        game.current = g;
        if (!g) return;
        g.startAt = startAt;
        g.over = over;
        connect().emit('race:loaded', { raceId: raceId! });
      }}
      waiting={room.phase === 'loading' ? `Waiting for ${behind.slice(0, 3).join(', ')}${behind.length > 3 ? ` and ${behind.length - 3} more` : ''}…` : undefined}
      race={{ me, players: [...players.current.values()], laps: room.settings.laps, startAt }}
    >
      <Countdown startAt={startAt} />
      {children}
    </Drive>
  );
}
