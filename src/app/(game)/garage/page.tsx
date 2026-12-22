'use client';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, messageOf } from '@/client/api';
import { ensurePlayer } from '@/client/net';
import { notify, store, useSettings } from '@/client/store';
import { Action } from '@/components/ui';
import { equipmentOf } from '@/game/models';
import type { Profile } from '@/shared/protocol';
import { DEFAULT_LOADOUT, PAINTS, RIMS, VEHICLES, vehicleDef, type Loadout, type PaintId, type RimId, type Tuning, type VehicleId } from '@/shared/vehicles';

const Garage3D = dynamic(() => import('@/components/Garage3D'), { ssr: false });
const between = (v: number, lo: number, hi: number) => 0.18 + 0.82 * Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
const BARS: [string, (t: Tuning) => number][] = [
  ['Top speed', (t) => between(t.topSpeed, 26.5, 31.4)],
  ['Acceleration', (t) => between(t.engineForce / t.mass, 6.2, 9)],
  ['Grip', (t) => between(t.gripMud + t.gripGrass, 2.4, 2.97)],
  ['Rock and sand', (t) => between(t.gripRock + t.gripSand, 2.5, 3.05)],
  ['Mud and water', (t) => between(t.wading, 0.6, 1.8)],
];
const EQUIPMENT = [['rack', 'Roof rack'], ['lights', 'Light bar'], ['snorkel', 'Snorkel']] as const;
const same = (a: Loadout, b: Loadout) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

export default function Garage() {
  const { profile, room } = store.use(), { units } = useSettings();
  const owned = profile?.loadout ?? DEFAULT_LOADOUT;
  const [draft, setDraft] = useState<Loadout | null>(null), [busy, setBusy] = useState(true), [open, setOpen] = useState(false);
  const loadout = draft ?? owned, vehicle = vehicleDef(loadout.vehicle), at = VEHICLES.indexOf(vehicle), selected = owned.vehicle === loadout.vehicle;
  const strip = useRef<HTMLDivElement>(null), pending = useRef<Loadout | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fits = equipmentOf(vehicle.id), { tuning } = vehicle;

  const save = async () => {
    clearTimeout(timer.current);
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    await ensurePlayer();
    const reply = await api<{ profile: Profile }>('profile', 'PATCH', { loadout: next });
    store.set({ profile: reply.profile });
  };
  // Leaving the garage quickly still saves the last change.
  useEffect(() => () => { void save().catch(() => {}); }, []);

  /** Shows another vehicle in its own colours. Nothing is saved until it is selected. */
  const show = (id: VehicleId) => setDraft(id === owned.vehicle ? { ...owned } : { ...loadout, vehicle: id, paint: vehicleDef(id).paint });
  const step = (by: number) => show(VEHICLES[(at + by + VEHICLES.length) % VEHICLES.length].id);
  const select = async () => {
    pending.current = loadout;
    await save();
    notify(`${vehicle.name} is ready to race`);
  };
  /** Changes to the vehicle you already drive are saved at once. */
  const change = (c: Partial<Loadout>) => {
    const next = { ...loadout, ...c };
    setDraft(next);
    if (!selected) return;
    pending.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { save().catch((e) => notify(messageOf(e))); }, 500);
  };

  const keys = useRef(step);
  keys.current = step;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      if ((e.target as HTMLElement).closest?.('input, .garage-custom')) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); keys.current(e.key === 'ArrowRight' ? 1 : -1); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  // Keep the shown vehicle in view in the row.
  useEffect(() => {
    const row = strip.current, card = row?.children[at] as HTMLElement | undefined;
    if (row && card) row.scrollTo({ left: card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2, behavior: 'smooth' });
  }, [at]);
  const onLoading = useCallback((b: boolean) => setBusy(b), []);

  return (
    <main className={`garage ${open ? 'customizing' : ''}`}>
      <div className="garage-view"><Garage3D loadout={loadout} aside={open} onLoading={onLoading} /></div>
      <div className="garage-shade" />

      <header className="garage-top">
        <Link className="back" href={room?.mode === 'multi' ? `/room/${room.code}` : '/'}><svg viewBox="0 0 24 24" aria-hidden><path d="M15 4 7 12l8 8" /></svg>{room?.mode === 'multi' ? 'Back to room' : 'Back'}</Link>
        {busy && <span className="garage-busy" role="status">Loading…</span>}
      </header>

      <section className="garage-info" aria-live="polite">
        <p>{vehicle.kind}</p>
        <h1>{vehicle.name}</h1>
        <p className="garage-text">{vehicle.description}</p>
        <dl className="bars">
          {BARS.map(([name, value]) => (
            <div key={name}><dt>{name}</dt><dd><i style={{ width: `${value(tuning) * 100}%` }} /></dd></div>
          ))}
        </dl>
        <dl className="facts">
          <div><dt>{units === 'mph' ? 'mph' : 'km/h'}</dt><dd>{Math.round(tuning.topSpeed * (units === 'mph' ? 2.23694 : 3.6))}</dd></div>
          <div><dt>horsepower</dt><dd>{Math.round(tuning.enginePower / 745.7)}</dd></div>
          <div><dt>kg</dt><dd>{tuning.mass.toLocaleString('en')}</dd></div>
        </dl>
      </section>

      {open && (
        <section className="garage-custom" aria-label="Customize">
          <header><h2>Customize</h2><button type="button" className="button" onClick={() => setOpen(false)}>Done</button></header>
          <fieldset className="swatches"><legend>Paint: {PAINTS[loadout.paint].name}</legend>
            {(Object.keys(PAINTS) as PaintId[]).map((id) => <button key={id} type="button" aria-label={PAINTS[id].name} aria-pressed={loadout.paint === id} style={{ background: PAINTS[id].color }} onClick={() => change({ paint: id })} />)}
          </fieldset>
          <fieldset className="swatches"><legend>Rims: {RIMS[loadout.rims].name}</legend>
            {(Object.keys(RIMS) as RimId[]).map((id) => <button key={id} type="button" aria-label={RIMS[id].name} aria-pressed={loadout.rims === id} style={{ background: RIMS[id].color }} onClick={() => change({ rims: id })} />)}
          </fieldset>
          {EQUIPMENT.some(([key]) => fits[key]) && (
            <fieldset className="checks"><legend>Equipment</legend>
              {EQUIPMENT.filter(([key]) => fits[key]).map(([key, name]) => <label key={key}><input type="checkbox" checked={loadout[key]} onChange={(e) => change({ [key]: e.target.checked })} />{name}</label>)}
            </fieldset>
          )}
          {!selected && <p className="note">Select this vehicle to keep these changes.</p>}
        </section>
      )}

      <footer className="garage-bottom">
        <div className="carousel">
          <button type="button" className="carousel-step" aria-label="Previous vehicle" onClick={() => step(-1)}><svg viewBox="0 0 24 24" aria-hidden><path d="M15 4 7 12l8 8" /></svg></button>
          <div ref={strip} className="carousel-row" role="radiogroup" aria-label="Vehicle">
            {VEHICLES.map((v) => (
              <button key={v.id} type="button" role="radio" aria-checked={v.id === vehicle.id} className={v.id === owned.vehicle ? 'mine' : ''} onClick={() => show(v.id)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/images/vehicles/${v.id}.webp`} alt="" width="320" height="180" draggable={false} />
                <span>{v.name}</span>
              </button>
            ))}
          </div>
          <button type="button" className="carousel-step" aria-label="Next vehicle" onClick={() => step(1)}><svg viewBox="0 0 24 24" aria-hidden><path d="m9 4 8 8-8 8" /></svg></button>
        </div>
        <div className="garage-actions">
          <button type="button" className="button big" aria-expanded={open} onClick={() => setOpen(!open)}>Customize</button>
          <Action className="button primary big" disabled={selected && same(loadout, owned)} run={select} onError={(e) => notify(messageOf(e))}>{selected ? 'Selected' : 'Select Vehicle'}</Action>
        </div>
      </footer>
    </main>
  );
}
