'use client';
import { notFound, useParams, useRouter } from 'next/navigation';
import { useRef } from 'react';
import { store } from '@/client/store';
import { Drive } from '@/components/Drive';
import type { HudFeed } from '@/components/Hud';
import { isTrackId } from '@/shared/tracks';
import { DEFAULT_LOADOUT } from '@/shared/vehicles';

export default function FreeDrive() {
  const { track } = useParams<{ track: string }>(), router = useRouter(), { profile } = store.use();
  const feed = useRef<HudFeed>({ hud: null, snapshot: null });
  if (!isTrackId(track)) notFound();
  if (profile === undefined) return null;
  return <Drive session={{ mode: 'free', track, loadout: profile?.loadout ?? DEFAULT_LOADOUT }} feed={feed} onGame={() => {}} onLeave={() => router.push('/')} />;
}
