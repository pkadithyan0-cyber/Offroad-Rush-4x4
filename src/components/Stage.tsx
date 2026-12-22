'use client';
// The React Three Fiber canvas that runs a Game.
import { Component, useEffect, useRef, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Game, type GameOptions } from '@/game/game';

const FAILED = 'The game could not start. Update your browser, and check that hardware acceleration (WebGL) is turned on.';

interface Props { options: GameOptions; onReady?(game: Game): void; onError?(message: string): void }

function Runner({ options, onReady, onError }: Props) {
  const gl = useThree((s) => s.gl), setDpr = useThree((s) => s.setDpr);
  const game = useRef<Game | null>(null);
  const events = useRef({ onReady, onError });
  events.current = { onReady, onError };
  const load = useRef({ frames: 0, elapsed: 0, last: 0 });

  // The options describe one session, so a change of them never restarts the game.
  const first = useRef(options);
  useEffect(() => {
    let cancelled = false, created: Game | null = null;
    const begin = async () => {
      await document.fonts.load('700 74px "Barlow Condensed"').catch(() => {}); // used on the signs
      if (cancelled) return;
      created = await Game.create(gl, new THREE.Scene(), first.current);
      if (cancelled) return created.dispose();
      await gl.compileAsync(created.scene, created.follow.camera);
      if (cancelled) return;
      game.current = created;
      if (process.env.NODE_ENV === 'development') Object.assign(window, { __game: created });
      events.current.onReady?.(created);
    };
    // Let the loading screen appear first.
    const timer = setTimeout(() => {
      begin().catch((error) => { console.error(error); if (!cancelled) events.current.onError?.(FAILED); });
    }, 30);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (game.current) { game.current = null; created?.dispose(); } else created?.dispose();
    };
  }, [gl]);

  // A priority above 0 means that the game draws the frame, not React Three Fiber.
  useFrame(({ size }, delta) => {
    game.current?.frame(delta, size.width, size.height);
    // If the device cannot keep up, lower the resolution a little at a time.
    const l = load.current;
    if (!game.current || delta > 0.5) return;
    l.frames++;
    l.elapsed += delta;
    if (l.elapsed < 2) return;
    const ratio = gl.getPixelRatio();
    if (l.frames / l.elapsed < 48 && ratio > 0.75) setDpr(Math.max(0.75, ratio * 0.85));
    l.frames = l.elapsed = 0;
  }, 1);
  return null;
}

class Guard extends Component<{ onError?(m: string): void; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error(error); this.props.onError?.(FAILED); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function Stage(props: Props) {
  return (
    <Guard onError={props.onError}>
      <Canvas
        className="stage" shadows="percentage" dpr={Math.min(devicePixelRatio, props.options.quality.pixelRatio)}
        gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95 }}
      >
        <Runner {...props} />
      </Canvas>
    </Guard>
  );
}
