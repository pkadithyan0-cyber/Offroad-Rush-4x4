'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TRACKS, type TrackId } from '@/shared/tracks';
import { trackOutline } from '@/client/outline';

export const Logo = ({ small }: { small?: boolean }) => (
  <span className={`logo ${small ? 'small' : ''}`}><span>Offroad</span><span>Rush <em>4x4</em></span></span>
);

export function Screen({ title, back = '/', backLabel = 'Menu', wide, children, action }: { title: string; back?: string; backLabel?: string; wide?: boolean; children: ReactNode; action?: ReactNode }) {
  return (
    <main className={`screen ${wide ? 'wide' : ''}`}>
      <header className="screen-head">
        <Link className="back" href={back}><svg viewBox="0 0 24 24" aria-hidden><path d="M15 4 7 12l8 8" /></svg>{backLabel}</Link>
        <h1>{title}</h1>
        {action}
      </header>
      {children}
    </main>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose?(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className="modal" onCancel={(e) => { e.preventDefault(); onClose?.(); }} aria-label={title}>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}

/** A button that runs something on the server and cannot be pressed twice. */
export function Action({ run, onError, children, className = 'button', disabled, title }: { run(): Promise<unknown> | unknown; onError?(e: unknown): void; children: ReactNode; className?: string; disabled?: boolean; title?: string }) {
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  return (
    <button
      type="button" className={className} disabled={disabled || busy} aria-busy={busy} title={title}
      onClick={async () => {
        setBusy(true);
        try { await run(); } catch (e) { onError?.(e); }
        if (mounted.current) setBusy(false);
      }}
    >{children}</button>
  );
}

export function TrackMap({ track, className = 'track-map' }: { track: TrackId; className?: string }) {
  const { road, river } = trackOutline(track);
  return (
    <svg className={className} viewBox="-205 -205 410 410" aria-hidden>
      <path d={river} className="map-river" /><path d={road} className="map-road" />
    </svg>
  );
}

export function TrackPicker({ value, onChange, disabled }: { value: TrackId; onChange(t: TrackId): void; disabled?: boolean }) {
  return (
    <div className="tracks" role="radiogroup" aria-label="Track">
      {TRACKS.map((t) => (
        <button key={t.id} type="button" role="radio" aria-checked={t.id === value} disabled={disabled} onClick={() => onChange(t.id)}>
          <TrackMap track={t.id} />
          <span><b>{t.name}</b><small>{t.tagline}</small></span>
          <i>{t.difficulty}</i>
        </button>
      ))}
    </div>
  );
}

export function Stepper({ label, value, min, max, onChange, disabled }: { label: string; value: number; min: number; max: number; onChange(n: number): void; disabled?: boolean }) {
  return (
    <div className="stepper">
      <span>{label}</span>
      <div>
        <button type="button" aria-label={`Fewer: ${label}`} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>−</button>
        <output>{value}</output>
        <button type="button" aria-label={`More: ${label}`} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  );
}
