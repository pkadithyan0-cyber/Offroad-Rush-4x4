'use client';
import Link from 'next/link';
import { saveSettings, useSettings, type Settings } from '@/client/store';
import { Screen } from '@/components/ui';

function Choice<K extends keyof Settings>({ label, name, options }: { label: string; name: K; options: [Settings[K], string][] }) {
  const settings = useSettings();
  return (
    <fieldset className="choice"><legend>{label}</legend>
      <div>{options.map(([value, text]) => (
        <label key={String(value)}><input type="radio" name={name} checked={settings[name] === value} onChange={() => saveSettings({ [name]: value })} /><span>{text}</span></label>
      ))}</div>
    </fieldset>
  );
}

export default function SettingsPage() {
  const s = useSettings();
  return (
    <Screen title="Settings">
      <section className="panel settings">
        <label className="range">Sound <input type="range" min="0" max="1" step="0.05" value={s.volume} onChange={(e) => saveSettings({ volume: Number(e.target.value) })} /><output>{Math.round(s.volume * 100)}%</output></label>
        <Choice label="Graphics" name="quality" options={[['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]} />
        <Choice label="Camera" name="view" options={[['near', 'Close'], ['far', 'Far'], ['cockpit', 'Cockpit'], ['bonnet', 'Bonnet']]} />
        <Choice label="Speed" name="units" options={[['kmh', 'km/h'], ['mph', 'mph']]} />
        <Choice label="Touch button size" name="touchSize" options={[[0.85, 'Small'], [1, 'Normal'], [1.2, 'Large']]} />
        <Choice label="Touch steering" name="swapTouch" options={[[false, 'Left hand'], [true, 'Right hand']]} />
      </section>
      <section className="panel">
        <h2>Keyboard</h2>
        <dl className="keys">
          <div><dt><kbd>W</kbd><kbd>↑</kbd></dt><dd>Accelerate</dd></div><div><dt><kbd>S</kbd><kbd>↓</kbd></dt><dd>Reverse</dd></div>
          <div><dt><kbd>A</kbd><kbd>D</kbd><kbd>←</kbd><kbd>→</kbd></dt><dd>Steer</dd></div><div><dt><kbd>Space</kbd></dt><dd>Brake</dd></div><div><dt><kbd>Shift</kbd></dt><dd>Drift</dd></div>
          <div><dt><kbd>R</kbd></dt><dd>Reset to the road</dd></div><div><dt><kbd>C</kbd></dt><dd>Change camera</dd></div><div><dt><kbd>T</kbd></dt><dd>Restart (alone only)</dd></div><div><dt><kbd>Esc</kbd></dt><dd>Menu</dd></div>
        </dl>
      </section>
      <p><Link href="/credits">Credits: who made the vehicles, drivers and nature</Link></p>
    </Screen>
  );
}
