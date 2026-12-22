'use client';
// Loads the player, and shows messages on top of every game page.
import { useEffect, type ReactNode } from 'react';
import { connect, loadProfile } from '@/client/net';
import { loadSettings, store } from '@/client/store';
import { Modal } from './ui';

export function Shell({ children }: { children: ReactNode }) {
  const { notice, ended, profile } = store.use();
  useEffect(() => { loadSettings(); void loadProfile(); }, []);
  return (
    <>
      {children}
      {notice && <div className="notice" role="status">{notice}</div>}
      {ended && (
        <Modal title="Disconnected">
          <p>{ended}</p>
          <button type="button" className="button primary" autoFocus onClick={() => { store.set({ ended: null }); if (profile) connect(); else void loadProfile(); }}>{profile ? 'Play here' : 'OK'}</button>
        </Modal>
      )}
    </>
  );
}
