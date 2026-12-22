'use client';
// The race display. Values that change every frame are written straight to the page;
// everything else goes through React a few times a second.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { mapX } from '@/client/outline';
import { serverNow } from '@/client/net';
import type { Hud as HudData } from '@/game/game';
import { QUALIFY, type RoomPlayer, type Snapshot } from '@/shared/protocol';
import { formatTime, ordinal } from '@/shared/race';
import type { TrackId } from '@/shared/tracks';
import { PAINTS } from '@/shared/vehicles';
import { GATES } from '@/shared/world';
import { TrackMap } from './ui';

const GROUND = { road: 'Trail', grass: 'Grass', sand: 'Sand', rock: 'Rock', bog: 'Deep mud', water: 'Water' };

export interface HudFeed { hud: HudData | null; snapshot: Snapshot | null }
interface Props {
  feed: RefObject<HudFeed>; track: TrackId; units: 'kmh' | 'mph';
  race?: { me: number; players: RoomPlayer[]; laps: number; startAt: number | null };
}

const ARC = 2 * Math.PI * 52 * 0.75;
interface Slow { ground: string; lap: number; checkpoint: number; best: number | null; finish: number | null; warning: string; order: { id: number; finish: number | null }[] }

export function Hud({ feed, track, units, race }: Props) {
  const speed = useRef<HTMLElement>(null), gear = useRef<HTMLElement>(null), arc = useRef<SVGCircleElement>(null), clock = useRef<HTMLElement>(null);
  const arrow = useRef<SVGGElement>(null), dots = useRef(new Map<number, SVGCircleElement>());
  const [slow, setSlow] = useState<Slow | null>(null);
  const latest = useRef(race);
  latest.current = race;
  const factor = units === 'mph' ? 2.23694 : 3.6;

  useEffect(() => {
    let frame = 0, last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const { hud, snapshot } = feed.current, r = latest.current;
      // One more frame may come after the display has been removed, for example at the finish.
      if (!hud || !speed.current || !gear.current || !arc.current || !arrow.current) return;
      speed.current.textContent = String(Math.round(hud.speed * factor));
      gear.current.textContent = hud.gear < 0 ? 'R' : hud.gear === 0 ? 'N' : String(hud.gear);
      arc.current.style.strokeDashoffset = String(ARC * (1 - Math.min(1, hud.speed / 33)));
      arrow.current.setAttribute('transform', `translate(${mapX(hud.me.x)} ${-hud.me.z}) rotate(${(-hud.me.yaw * 180) / Math.PI})`);
      for (const o of hud.others) {
        const dot = dots.current.get(o.id);
        dot?.setAttribute('cx', String(mapX(o.x)));
        dot?.setAttribute('cy', String(-o.z));
      }
      if (clock.current && r) clock.current.textContent = formatTime(hud.finish ?? (r.startAt === null ? 0 : Math.max(0, (serverNow() - r.startAt) / 1000)));
      if (now - last < 160) return;
      last = now;
      const order = [...(snapshot?.players ?? [])]
        .sort((a, b) => (a[3] ?? Infinity) - (b[3] ?? Infinity) || b[2] - a[2]).map((p) => ({ id: p[0], finish: p[3] }));
      setSlow({
        ground: hud.drifting ? 'Drift' : GROUND[hud.surface], lap: hud.lap, checkpoint: hud.checkpoint, best: hud.bestLap, finish: hud.finish, order,
        warning: hud.finish !== null ? '' : hud.missed ? 'Missed the checkpoint. Go back through the gate.' : hud.wrongWay ? 'Wrong way' : hud.stuck ? 'Stuck? Press Reset to get back on the road.' : '',
      });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [feed, factor]);

  const color = (id: number) => { const p = race?.players.find((x) => x.id === id); return p ? PAINTS[p.loadout.paint].color : '#fff'; };
  const order = slow?.order.length ? slow.order : race?.players.map((p) => ({ id: p.id, finish: null })) ?? [];
  const place = race ? order.findIndex((o) => o.id === race.me) + 1 : 0;
  const crowd = race && race.players.length > 1;

  return (
    <div className="hud">
      {race && (
        <div className="hud-race">
          {crowd && place > 0 && <div className="hud-place"><b>{ordinal(place)}</b><span>of {race.players.length}</span></div>}
          <div className="hud-time"><b ref={clock}>0:00.000</b>
            <span>Lap {slow?.lap ?? 1}/{race.laps} · Checkpoint {slow?.checkpoint ?? 0}/{GATES - 1}{slow?.best ? ` · Best ${formatTime(slow.best)}` : ''}</span>
          </div>
        </div>
      )}
      {crowd && (
        <ol className="hud-order" aria-label="Live positions">
          {order.map((o, i) => (
            <li key={o.id} className={o.id === race.me ? 'me' : ''}>
              <span>{i + 1}</span><i style={{ background: color(o.id) }} />{race.players.find((p) => p.id === o.id)?.name ?? '…'}
              {o.finish !== null && <time>{formatTime(o.finish)}</time>}
            </li>
          ))}
        </ol>
      )}
      <div className="hud-map">
        <TrackMap track={track} />
        <svg viewBox="-205 -205 410 410" aria-hidden>
          {race?.players.filter((p) => p.id !== race.me).map((p) => (
            <circle key={p.id} r="11" fill={color(p.id)} ref={(el) => { if (el) dots.current.set(p.id, el); else dots.current.delete(p.id); }} />
          ))}
          <g ref={arrow}><path d="M0-19 13 15 0 8-13 15Z" /></g>
        </svg>
      </div>
      <div className="hud-speed">
        <svg viewBox="0 0 120 120" aria-hidden>
          <circle cx="60" cy="60" r="52" strokeDasharray={`${ARC} 999`} />
          <circle cx="60" cy="60" r="52" ref={arc} className="live" strokeDasharray={`${ARC} 999`} strokeDashoffset={ARC} />
        </svg>
        <b ref={speed}>0</b><span>{units === 'mph' ? 'mph' : 'km/h'}</span>
        <i ref={gear} aria-label="Gear">N</i>
        <small className={slow?.ground === 'Drift' ? 'drift' : ''}>{slow?.ground}</small>
      </div>
      {slow?.warning && <div className="hud-warning" role="status">{slow.warning}</div>}
      {crowd && slow?.finish != null && place > 0 && place <= QUALIFY && <div className="hud-warning calm" role="status">You finished {ordinal(place)}. {race.players.length > QUALIFY ? `The race ends when ${QUALIFY} drivers have finished.` : 'Waiting for the others.'}</div>}
    </div>
  );
}

/** 3, 2, 1, GO */
export function Countdown({ startAt }: { startAt: number | null }) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (startAt === null) return;
    const timer = setInterval(() => {
      const left = (startAt - serverNow()) / 1000;
      setText(left > 3 ? '' : left > 0 ? String(Math.ceil(left)) : left > -1 ? 'GO' : '');
      if (left < -1) clearInterval(timer);
    }, 40);
    return () => clearInterval(timer);
  }, [startAt]);
  return text ? <div key={text} className={`countdown ${text === 'GO' ? 'go' : ''}`} aria-live="assertive">{text}</div> : null;
}
