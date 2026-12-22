'use client';
import { useEffect, useState } from 'react';
import { api, messageOf } from '@/client/api';
import { store } from '@/client/store';
import { Screen } from '@/components/ui';
import { formatTime } from '@/shared/race';
import { TRACKS } from '@/shared/tracks';
import { vehicleDef, type VehicleId } from '@/shared/vehicles';

interface Row { id: number; name: string; vehicle: VehicleId | null; value: number; races: number }

export default function Leaderboard() {
  const { profile } = store.use();
  const [tab, setTab] = useState<string>(TRACKS[0].id), [rows, setRows] = useState<Row[] | null>(null), [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    setRows(null);
    setError('');
    api<{ rows: Row[] }>(tab === 'wins' ? 'leaderboard?by=wins' : `leaderboard?track=${tab}`)
      .then((r) => { if (current) setRows(r.rows); }).catch((e) => { if (current) setError(messageOf(e)); });
    return () => { current = false; };
  }, [tab]);
  const wins = tab === 'wins';
  return (
    <Screen title="Leaderboard">
      <section className="panel">
        <div className="tabs" role="tablist">
          {TRACKS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.name}</button>)}
          <button type="button" role="tab" aria-selected={wins} onClick={() => setTab('wins')}>Most wins</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {rows?.length === 0 && <p className="empty-note">{wins ? 'No multiplayer wins yet.' : 'No lap times yet. Finish a race here to set the first one.'}</p>}
        {!!rows?.length && (
          <div className="table-wrap"><table>
            <thead><tr><th scope="col">Rank</th><th scope="col">Driver</th>{!wins && <th scope="col">Vehicle</th>}<th scope="col" className="num">{wins ? 'Wins' : 'Best lap'}</th><th scope="col" className="num">Races</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={r.id} className={r.id === profile?.id ? 'me' : ''}>
                <td className="place">{i + 1}</td><th scope="row">{r.name}</th>{!wins && <td>{r.vehicle && vehicleDef(r.vehicle).name}</td>}
                <td className="num strong">{wins ? r.value : formatTime(r.value)}</td><td className="num">{r.races}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </Screen>
  );
}
