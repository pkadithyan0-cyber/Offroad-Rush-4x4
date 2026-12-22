'use client';
import { QUALIFY, type RoomState } from '@/shared/protocol';
import { formatTime, ordinal } from '@/shared/race';
import { trackDef } from '@/shared/tracks';
import { vehicleDef } from '@/shared/vehicles';
import { notify, useSettings } from '@/client/store';
import { messageOf } from '@/client/api';
import { Action } from './ui';

export function Results({ room, me, onAgain, onLeave }: { room: RoomState; me: number; onAgain(): Promise<unknown>; onLeave(): void }) {
  const { units } = useSettings();
  const solo = room.mode === 'solo', all = room.results!;
  const top = all.filter((r) => r.time !== null).slice(0, QUALIFY), winner = top[0], mine = top.find((r) => r.id === me);
  const speed = (v: number) => `${Math.round(v * (units === 'mph' ? 2.23694 : 3.6))} ${units === 'mph' ? 'mph' : 'km/h'}`;
  const headline = !winner ? 'Nobody finished' : solo ? formatTime(winner.time) : winner.id === me ? 'You win!' : `${winner.name} wins`;
  const note = !winner ? ''
    : solo ? `${vehicleDef(winner.vehicle).name}. Best lap ${formatTime(winner.bestLap)}, top speed ${speed(winner.topSpeed)}, average ${speed(winner.averageSpeed)}, ${winner.resets} ${winner.resets === 1 ? 'reset' : 'resets'}.`
      : mine ? (mine.position > 1 ? `You finished ${ordinal(mine.position)}, ${(mine.time! - winner.time!).toFixed(3)} s behind.` : '')
        : `You did not finish. ${top.length >= QUALIFY ? `The race ended when the first ${QUALIFY} drivers crossed the line.` : 'The race is over.'}`;
  return (
    <section className="results" aria-label="Race results">
      <p className="results-track">{trackDef(room.settings.track).name}, {room.settings.laps} {room.settings.laps === 1 ? 'lap' : 'laps'}</p>
      <h1>{headline}</h1>
      {note && <p className="results-sub" role="status">{note}</p>}
      {!solo && top.length > 0 && (
        <div className="table-wrap podium">
          <table>
            <thead><tr><th scope="col">Place</th><th scope="col">Driver</th><th scope="col" className="num">Time</th></tr></thead>
            <tbody>{top.map((r) => (
              <tr key={r.id} className={r.id === me ? 'me' : ''}><td className="place">{ordinal(r.position)}</td><th scope="row">{r.name}</th><td className="num strong">{formatTime(r.time)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div className="row">
        <Action className="button primary big" run={onAgain} onError={(e) => notify(messageOf(e))}>Play again</Action>
        <button type="button" className="button big" onClick={onLeave}>Main menu</button>
      </div>
    </section>
  );
}
