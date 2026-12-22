'use client';
// The live 3D scene behind the menus: the player's own vehicle, driving Pine Ridge.
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { store, useSettings } from '@/client/store';
import { isMobile, QUALITY, type Quality } from '@/game/quality';
import { DEFAULT_LOADOUT } from '@/shared/vehicles';

const Stage = dynamic(() => import('./Stage'), { ssr: false });

export function Backdrop() {
  const { profile } = store.use(), { quality } = useSettings();
  const [shown, setShown] = useState(false);
  if (profile === undefined) return <div className="backdrop" />;
  const base: Quality = quality === 'low' || isMobile() ? QUALITY.low : QUALITY.medium;
  return (
    <div className={`backdrop ${shown ? 'shown' : ''}`} aria-hidden>
      <Stage
        key={JSON.stringify(profile?.loadout ?? null)}
        options={{ mode: 'demo', track: 'pine-ridge', loadout: profile?.loadout ?? DEFAULT_LOADOUT, quality: base, view: 'near', volume: null }}
        onReady={() => setShown(true)}
      />
    </div>
  );
}
