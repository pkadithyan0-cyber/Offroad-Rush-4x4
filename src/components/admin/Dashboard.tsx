'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, messageOf } from '@/client/api';
import { mapX } from '@/client/outline';
import type { RaceResult, RoomMode } from '@/shared/protocol';
import { formatTime } from '@/shared/race';
import { trackDef, type TrackId } from '@/shared/tracks';
import { vehicleDef } from '@/shared/vehicles';
import { GATES } from '@/shared/world';
import type { LiveRoom } from '@/server/hub';
import type { GameSettings } from '@/server/settings';
import { Action, Logo, Modal, TrackMap } from '../ui';

interface Overview {
  totals: { players: number; registered: number; newToday: number; online: number; rooms: number; racing: number; races: number; racesToday: number };
  rooms: LiveRoom[]; now: number; log: { id: number; at: number; admin: string; action: string }[];
}
interface PlayerRow { id: number; username: string; guest: boolean; banned: boolean; online: boolean; createdAt: number; lastSeen: number; races: number }
interface RaceRow { id: string; track: TrackId; laps: number; mode: RoomMode; code: string; startedAt: number; endedAt: number; results: RaceResult[] }

const date = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const COLORS = ['#ff8a1f', '#4fb3bf', '#f2d04a', '#e0584a', '#8fc26a', '#b79ae0', '#f0a9b8', '#6f9fe8', '#d9d4c2', '#b98552'];
const PHASES = { lobby: 'In the lobby', loading: 'Loading', countdown: 'Starting', racing: 'Racing', results: 'Results' };
type Report = (e: unknown) => void;

export function Dashboard({ name }: { name: string }) {
  const [tab, setTab] = useState<'live' | 'players' | 'history' | 'settings'>('live');
  const [message, setMessage] = useState('');
  const report = useCallback<Report>((e) => {
    if ((e as { status?: number }).status === 401) return location.assign('/admin/login');
    setMessage(typeof e === 'string' ? e : messageOf(e));
  }, []);
  useEffect(() => { if (!message) return; const t = setTimeout(() => setMessage(''), 5000); return () => clearTimeout(t); }, [message]);
  return (
    <>
      <header className="admin-head">
        <Logo small />
        <nav className="tabs" aria-label="Admin sections">
          {([['live', 'Live'], ['players', 'Players'], ['history', 'Race history'], ['settings', 'Settings']] as const).map(([id, text]) => <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} aria-selected={tab === id} onClick={() => setTab(id)}>{text}</button>)}
        </nav>
        <div><span>{name}</span><Action className="link" run={async () => { await api('admin/logout', 'POST'); location.assign('/admin/login'); }} onError={report}>Sign out</Action></div>
      </header>
      <main className="admin-main">
        {tab === 'live' && <Live report={report} />}
        {tab === 'players' && <Players report={report} />}
        {tab === 'history' && <History report={report} />}
        {tab === 'settings' && <SettingsTab report={report} />}
      </main>
      {message && <div className="notice" role="status">{message}</div>}
    </>
  );
}

function Live({ report }: { report: Report }) {
  const [data, setData] = useState<Overview | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, stopped = false;
    const load = async () => {
      try { const next = await api<Overview>('admin/overview'); if (!stopped) setData(next); } catch (e) { report(e); }
      if (!stopped) timer = setTimeout(load, 1000);
    };
    void load();
    return () => { stopped = true; clearTimeout(timer); };
  }, [report]);
  if (!data) return <p role="status">Loading…</p>;
  const { totals: t, rooms } = data;
  const racing = rooms.filter((r) => r.frames.length), idle = rooms.filter((r) => !r.frames.length);
  return (
    <>
      <dl className="stats">
        <div><dt>Total players</dt><dd data-testid="total-players">{t.players}</dd><small>{t.registered} with an account, {t.newToday} new today</small></div>
        <div><dt>Online now</dt><dd data-testid="online">{t.online}</dd></div>
        <div><dt>Active rooms</dt><dd data-testid="rooms">{t.rooms}</dd><small>{t.racing} racing</small></div>
        <div><dt>Races</dt><dd>{t.races}</dd><small>{t.racesToday} today</small></div>
      </dl>
      <h2>Live races</h2>
      {!racing.length && <p className="empty-note">No race is running.</p>}
      <div className="live-races">{racing.map((r) => <LiveRace key={r.code} room={r} now={data.now} report={report} />)}</div>
      <h2>Other rooms</h2>
      {!idle.length ? <p className="empty-note">No open rooms.</p> : (
        <div className="table-wrap"><table>
          <thead><tr><th scope="col">Room</th><th scope="col">State</th><th scope="col">Track</th><th scope="col">Players</th><th /></tr></thead>
          <tbody>{idle.map((r) => <tr key={r.code}><th scope="row">{r.code}</th><td>{PHASES[r.phase]}</td><td>{trackDef(r.track).name}</td><td>{r.players.map((p) => p.name).join(', ')}</td><td className="num"><CloseRoom code={r.code} report={report} /></td></tr>)}</tbody>
        </table></div>
      )}
      <h2>Admin activity</h2>
      <ul className="log">{data.log.map((l) => <li key={l.id}><time>{date(l.at)}</time><b>{l.admin}</b>{l.action}</li>)}</ul>
    </>
  );
}
const CloseRoom = ({ code, report }: { code: string; report: Report }) => (
  <Action className="link danger" run={async () => { await api(`admin/rooms/${code}`, 'DELETE'); report(`Room ${code} closed`); }} onError={report}>Close room</Action>
);

function LiveRace({ room, now, report }: { room: LiveRoom; now: number; report: Report }) {
  const order = [...room.frames].sort((a, b) => (a[3] ?? Infinity) - (b[3] ?? Infinity) || b[2] - a[2]);
  const color = (id: number) => COLORS[Math.max(0, room.players.findIndex((p) => p.id === id)) % COLORS.length];
  const total = room.laps * GATES + 1;
  return (
    <article className="live-race">
      <div className="live-map">
        <TrackMap track={room.track} />
        <svg viewBox="-205 -205 410 410" aria-hidden>{order.map(([id, m]) => <circle key={id} r="10" cx={mapX(m[0])} cy={-m[2]} fill={color(id)} />)}</svg>
      </div>
      <div>
        <h3>{room.code}<span>{trackDef(room.track).name}, {room.laps} {room.laps === 1 ? 'lap' : 'laps'}{room.mode === 'solo' ? ', solo' : ''}</span></h3>
        <p className="live-clock">{room.startAt ? formatTime(Math.max(0, now - room.startAt) / 1000).slice(0, -4) : ''}</p>
        <ol>{order.map(([id, , progress, finish]) => {
          const p = room.players.find((x) => x.id === id);
          return <li key={id}><i style={{ background: color(id) }} />{p?.name}{p && !p.connected && ' (offline)'}<span>{finish !== null ? formatTime(finish) : `${Math.min(99, Math.floor((progress / total) * 100))}%`}</span></li>;
        })}</ol>
        <CloseRoom code={room.code} report={report} />
      </div>
    </article>
  );
}

function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage(p: number): void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return <div className="pager"><button type="button" className="button" disabled={!page} onClick={() => onPage(page - 1)}>Previous</button><span>Page {page + 1} of {pages}</span><button type="button" className="button" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>Next</button></div>;
}

function Players({ report }: { report: Report }) {
  const [query, setQuery] = useState(''), [page, setPage] = useState(0);
  const [data, setData] = useState<{ total: number; pageSize: number; players: PlayerRow[] } | null>(null);
  const [editing, setEditing] = useState<{ kind: 'rename' | 'delete'; player: PlayerRow } | null>(null);
  const load = useCallback(() => api<typeof data>(`admin/players?q=${encodeURIComponent(query)}&page=${page}`).then(setData).catch(report), [query, page, report]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  const change = async (p: PlayerRow, method: string, body?: unknown) => { await api(`admin/players/${p.id}`, method, body); setEditing(null); await load(); };
  const rename = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); change(editing!.player, 'PATCH', { username: String(new FormData(e.currentTarget).get('username')) }).catch(report); };
  return (
    <>
      <label className="search">Find a player<input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} /></label>
      {data && !data.players.length && <p className="empty-note">No players found.</p>}
      {!!data?.players.length && <div className="table-wrap"><table>
        <thead><tr><th scope="col">Name</th><th scope="col">State</th><th scope="col" className="num">Races</th><th scope="col">Joined</th><th scope="col">Last seen</th><th scope="col">Actions</th></tr></thead>
        <tbody>{data.players.map((p) => (
          <tr key={p.id}>
            <th scope="row">{p.username}{p.guest && <small> guest</small>}</th>
            <td>{p.banned ? <span className="tag bad">Banned</span> : p.online ? <span className="tag good">Online</span> : 'Offline'}</td>
            <td className="num">{p.races}</td><td>{date(p.createdAt)}</td><td>{date(p.lastSeen)}</td>
            <td className="actions">
              <button type="button" className="link" onClick={() => setEditing({ kind: 'rename', player: p })}>Rename</button>
              {p.online && <Action className="link" run={() => change(p, 'PATCH', { kick: true })} onError={report}>Kick</Action>}
              <Action className="link" run={() => change(p, 'PATCH', { banned: !p.banned })} onError={report}>{p.banned ? 'Unban' : 'Ban'}</Action>
              <button type="button" className="link danger" onClick={() => setEditing({ kind: 'delete', player: p })}>Delete</button>
            </td>
          </tr>
        ))}</tbody>
      </table></div>}
      {data && <Pager page={page} size={data.pageSize} total={data.total} onPage={setPage} />}
      {editing?.kind === 'rename' && <Modal title={`Rename ${editing.player.username}`} onClose={() => setEditing(null)}><form className="form" onSubmit={rename}><label>New name<input name="username" defaultValue={editing.player.username} minLength={3} maxLength={16} required autoFocus /></label><div className="row"><button className="button primary">Rename</button><button type="button" className="button" onClick={() => setEditing(null)}>Cancel</button></div></form></Modal>}
      {editing?.kind === 'delete' && <Modal title={`Delete ${editing.player.username}?`} onClose={() => setEditing(null)}><p>The account and its leaderboard times are removed. This cannot be undone.</p><div className="row"><Action className="button danger" run={() => change(editing.player, 'DELETE')} onError={report}>Delete player</Action><button type="button" className="button" autoFocus onClick={() => setEditing(null)}>Cancel</button></div></Modal>}
    </>
  );
}

function History({ report }: { report: Report }) {
  const [page, setPage] = useState(0), [data, setData] = useState<{ total: number; pageSize: number; races: RaceRow[] } | null>(null), [removing, setRemoving] = useState<RaceRow | null>(null);
  const load = useCallback(() => api<typeof data>(`admin/races?page=${page}`).then(setData).catch(report), [page, report]);
  useEffect(() => { void load(); }, [load]);
  if (!data) return <p role="status">Loading…</p>;
  return (
    <>
      {!data.races.length && <p className="empty-note">Finished races appear here.</p>}
      {data.races.map((r) => (
        <details key={r.id} className="race">
          <summary><b>{trackDef(r.track).name}</b><span>{r.mode === 'solo' ? 'Solo' : `Room ${r.code}`}, {r.laps} {r.laps === 1 ? 'lap' : 'laps'}</span><span>{r.results[0]?.time != null ? `${r.results[0].name}, ${formatTime(r.results[0].time)}` : 'Nobody finished'}</span><time>{date(r.endedAt)}</time></summary>
          <div className="table-wrap"><table>
            <thead><tr><th scope="col">Place</th><th scope="col">Driver</th><th scope="col">Vehicle</th><th scope="col" className="num">Time</th><th scope="col" className="num">Best lap</th><th scope="col" className="num">Top km/h</th><th scope="col" className="num">Average km/h</th><th scope="col" className="num">Resets</th></tr></thead>
            <tbody>{r.results.map((x) => <tr key={x.position}><td>{x.position}</td><th scope="row">{x.name}</th><td>{vehicleDef(x.vehicle).name}</td><td className="num">{x.time !== null ? formatTime(x.time) : x.out === 'left' ? 'Left' : 'Not finished'}</td><td className="num">{formatTime(x.bestLap)}</td><td className="num">{Math.round(x.topSpeed * 3.6)}</td><td className="num">{Math.round(x.averageSpeed * 3.6)}</td><td className="num">{x.resets}</td></tr>)}</tbody>
          </table></div>
          <button type="button" className="link danger" onClick={() => setRemoving(r)}>Delete race</button>
        </details>
      ))}
      <Pager page={page} size={data.pageSize} total={data.total} onPage={setPage} />
      {removing && <Modal title="Delete this race?" onClose={() => setRemoving(null)}><p>Its times also disappear from the leaderboard. This cannot be undone.</p><div className="row"><Action className="button danger" run={async () => { await api(`admin/races/${removing.id}`, 'DELETE'); setRemoving(null); await load(); }} onError={report}>Delete race</Action><button type="button" className="button" autoFocus onClick={() => setRemoving(null)}>Cancel</button></div></Modal>}
    </>
  );
}

function SettingsTab({ report }: { report: Report }) {
  const [s, setS] = useState<GameSettings | null>(null);
  useEffect(() => { api<{ settings: GameSettings }>('admin/settings').then((r) => setS(r.settings)).catch(report); }, [report]);
  if (!s) return <p role="status">Loading…</p>;
  const toggle = (key: 'maintenance' | 'registrationOpen' | 'guestsAllowed', label: string, help: string) => (
    <label className="toggle"><input type="checkbox" checked={s[key]} onChange={(e) => setS({ ...s, [key]: e.target.checked })} /><span><b>{label}</b><small>{help}</small></span></label>
  );
  const number = (key: 'maxRooms' | 'maxPlayersPerRoom' | 'defaultLaps', label: string, min: number, max: number) => (
    <label className="number">{label}<input type="number" min={min} max={max} required value={Number.isNaN(s[key]) ? '' : s[key]} onChange={(e) => setS({ ...s, [key]: e.target.valueAsNumber })} /></label>
  );
  return (
    <form className="admin-settings" onSubmit={(e) => { e.preventDefault(); api<{ settings: GameSettings }>('admin/settings', 'PUT', s).then((r) => { setS(r.settings); report('Settings saved'); }).catch(report); }}>
      {toggle('maintenance', 'Maintenance', 'No new rooms or races. Races in progress carry on.')}
      {toggle('registrationOpen', 'New accounts', 'Players can create an account.')}
      {toggle('guestsAllowed', 'Guests', 'Players can start without an account.')}
      {number('maxRooms', 'Rooms at the same time', 1, 500)}
      {number('maxPlayersPerRoom', 'Players per room', 2, 10)}
      {number('defaultLaps', 'Default laps', 1, 5)}
      <button className="button primary">Save settings</button>
    </form>
  );
}
