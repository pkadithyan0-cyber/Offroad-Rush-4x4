'use client';
// The driving screen: canvas, display, touch buttons and the pause menu.
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getSettings, notify, saveSettings, useSettings } from '@/client/store';
import type { Game, GameOptions, Hud as HudData } from '@/game/game';
import { track } from '@/game/assets';
import { createControls, watchKeys } from '@/game/controls';
import { pickQuality } from '@/game/quality';
import { trackDef } from '@/shared/tracks';
import { Hud, type HudFeed } from './Hud';
import { Logo, Modal } from './ui';

const Stage = dynamic(() => import('./Stage'), { ssr: false });
type Session = Pick<GameOptions, 'mode' | 'track' | 'loadout' | 'link'>;

interface Props {
  session: Session;
  race?: React.ComponentProps<typeof Hud>['race'];
  feed: React.RefObject<HudFeed>;
  onGame(game: Game | null): void;
  onLeave(): void;
  /** Starts the race again. Free driving always can; a race with others cannot. */
  onRestart?(): void;
  waiting?: string;
  /** Hides the display and buttons, for the results. */
  over?: boolean;
  children?: ReactNode;
}
const VIEW_NAMES = { near: 'Close camera', far: 'Far camera', cockpit: 'Cockpit camera', bonnet: 'Bonnet camera' };

export function Drive({ session, race, feed, onGame, onLeave, onRestart, waiting, over, children }: Props) {
  const settings = useSettings();
  const root = useRef<HTMLDivElement>(null), game = useRef<Game | null>(null);
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(''), [paused, setPaused] = useState(false), [used, setUsed] = useState(false);
  const canRestart = session.mode === 'free' || !!onRestart;
  const restart = useRef(() => {});
  restart.current = () => {
    if (over || !canRestart) return;
    if (onRestart) onRestart(); else game.current?.restart();
  };
  const [options] = useState<GameOptions>(() => ({
    ...session, quality: pickQuality(getSettings().quality), view: getSettings().view, volume: getSettings().volume,
    onHud: (hud: HudData) => { feed.current.hud = hud; },
    onGate: (kind) => { if (kind === 'lap') notify('Lap complete'); },
  }));

  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    if (ready) return;
    track((done) => setLoaded((old) => Math.max(old, done)));
    return () => track(null);
  }, [ready]);
  const keys = useRef<ReturnType<typeof watchKeys> | null>(null);
  useEffect(() => { const k = (keys.current = watchKeys()); return () => k.dispose(); }, []);
  useEffect(() => {
    if (!ready) return;
    const controls = createControls(root.current!, {
      reset: () => void game.current?.reset(),
      camera: () => switchCamera(),
      restart: () => restart.current(),
      used: () => setUsed(true),
    }, keys.current?.down);
    game.current!.input = controls.input;
    return () => controls.dispose();
  }, [ready]);
  useEffect(() => { game.current?.setVolume(settings.volume); }, [settings.volume]);
  useEffect(() => () => { feed.current.hud = null; }, [feed]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' || e.repeat || document.querySelector('dialog[open]')) return;
      e.preventDefault(); // otherwise the same key press closes the menu again
      setPaused(true);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const switchCamera = () => {
    if (!game.current) return;
    const view = game.current.nextView();
    saveSettings({ view });
    notify(VIEW_NAMES[view]);
  };
  const fullscreen = async () => {
    if (document.fullscreenElement) return void document.exitFullscreen();
    await document.documentElement.requestFullscreen?.().catch(() => {});
    // Android can also turn the screen. Other browsers ignore this.
    await (screen.orientation as ScreenOrientation & { lock?(o: string): Promise<void> })?.lock?.('landscape').catch(() => {});
  };

  return (
    <div ref={root} className={`drive ${over ? 'over' : ''}`} style={{ '--touch': settings.touchSize } as React.CSSProperties}>
      <Stage options={options} onError={setFailed} onReady={(g) => { game.current = g; setReady(true); onGame(g); }} />
      {ready && !over && <Hud feed={feed} track={session.track} units={settings.units} race={race} />}

      {!over && <div className="drive-buttons">
        <button type="button" onClick={(e) => { void game.current?.reset(); e.currentTarget.blur(); }} aria-label="Put the vehicle back on the road">Reset<kbd>R</kbd></button>
        <button type="button" onClick={(e) => { switchCamera(); e.currentTarget.blur(); }} aria-label="Change the camera">Camera<kbd>C</kbd></button>
        <button type="button" onClick={(e) => { setPaused(true); e.currentTarget.blur(); }} aria-label="Pause menu">Menu<kbd>Esc</kbd></button>
      </div>}

      {ready && !over && !used && <div className="hint"><kbd>W</kbd> accelerate <kbd>S</kbd> reverse <kbd>A</kbd><kbd>D</kbd> steer <kbd>Space</kbd> brake <kbd>Shift</kbd> drift</div>}

      <div className={`touch ${settings.swapTouch ? 'swap' : ''}`} hidden={over}>
        <div className="pad">
          <button type="button" data-control="left" aria-label="Steer left"><svg viewBox="0 0 24 24"><path d="M16 4 6 12l10 8z" /></svg></button>
          <button type="button" data-control="right" aria-label="Steer right"><svg viewBox="0 0 24 24"><path d="m8 4 10 8-10 8z" /></svg></button>
        </div>
        <div className="pad">
          <button type="button" data-control="drift">Drift</button>
          <button type="button" data-control="brake" className="brake">Brake</button>
          <button type="button" data-control="reverse">Rev</button>
          <button type="button" data-control="forward" className="gas">Gas</button>
        </div>
      </div>

      {children}

      {(!ready || waiting) && (
        <div className={`loading ${ready ? 'clear' : ''}`}>
          <Logo />
          <p role="status">{failed || (ready ? waiting : `Building ${trackDef(session.track).name}…`)}</p>
          {!ready && !failed && <progress max={1} value={loaded} aria-label="Loading" />}
          {failed && <button type="button" className="button" onClick={onLeave}>Back to the menu</button>}
        </div>
      )}

      {paused && (
        <Modal title={race ? 'The race is still running' : 'Paused'} onClose={() => setPaused(false)}>
          <label className="range">Sound <input type="range" min="0" max="1" step="0.05" value={settings.volume} onChange={(e) => saveSettings({ volume: Number(e.target.value) })} /></label>
          <div className="stack">
            <button type="button" className="button primary" autoFocus onClick={() => setPaused(false)}>Keep driving</button>
            {canRestart && <button type="button" className="button" onClick={() => { setPaused(false); restart.current(); }}>Restart</button>}
            <button type="button" className="button" onClick={() => { void fullscreen(); setPaused(false); }}>Full screen</button>
            <button type="button" className="button danger" onClick={onLeave}>{race ? 'Leave the race' : 'Leave'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
