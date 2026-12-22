// Keyboard and touch. Both fill in the same simple list of on/off controls.
import { noInput, type DriveInput } from './vehicle';

const KEYS: Record<string, keyof DriveInput> = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'reverse', ArrowDown: 'reverse',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'brake',
  ShiftLeft: 'drift', ShiftRight: 'drift',
};

/** Notes the keys held while the game is still loading, so that they count from the first moment. */
export function watchKeys() {
  const down = new Set<string>(), stop = new AbortController(), { signal } = stop;
  addEventListener('keydown', (e) => { if (KEYS[e.code] && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target as HTMLElement).closest?.('input, select, dialog')) down.add(e.code); }, { signal });
  addEventListener('keyup', (e) => { down.delete(e.code); }, { signal });
  addEventListener('blur', () => down.clear(), { signal });
  return { down, dispose: () => stop.abort() };
}

/** Touch buttons are any elements inside `root` with a data-control attribute. */
export function createControls(root: HTMLElement, on: { reset(): void; camera(): void; restart(): void; used(): void }, down: Iterable<string> = []) {
  const input = noInput();
  const held = new Set([...down].map((code) => `${code}:${KEYS[code]}`)); // every key and finger currently down
  const stop = new AbortController(), { signal } = stop;

  const refresh = () => {
    for (const name of Object.keys(input) as (keyof DriveInput)[]) input[name] = [...held].some((h) => h.endsWith(`:${name}`));
    if (held.size) on.used();
  };

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input, select, dialog')) return;
    if (e.code === 'KeyR' && !e.repeat) on.reset();
    if (e.code === 'KeyC' && !e.repeat) on.camera();
    if (e.code === 'KeyT' && !e.repeat) on.restart();
    const name = KEYS[e.code];
    if (!name) return;
    e.preventDefault(); // stops Space and the arrows scrolling or pressing buttons
    held.add(`${e.code}:${name}`);
    refresh();
  }, { signal });
  addEventListener('keyup', (e) => {
    if (held.delete(`${e.code}:${KEYS[e.code]}`)) refresh();
  }, { signal });

  const buttons = [...root.querySelectorAll<HTMLElement>('[data-control]')];
  for (const button of buttons) {
    const id = (e: PointerEvent) => `touch${e.pointerId}:${button.dataset.control}`;
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      button.setPointerCapture(e.pointerId); // keeps working if the finger slides off
      held.add(id(e));
      button.classList.add('pressed');
      refresh();
    }, { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(type, (e) => {
        held.delete(id(e));
        button.classList.remove('pressed');
        refresh();
      }, { signal });
    }
  }
  root.addEventListener('contextmenu', (e) => e.preventDefault(), { signal }); // long press on Android

  // Let go of everything when the player leaves the game.
  const releaseAll = () => {
    held.clear();
    buttons.forEach((b) => b.classList.remove('pressed'));
    refresh();
  };
  addEventListener('blur', releaseAll, { signal });
  document.addEventListener('visibilitychange', releaseAll, { signal });

  // Show the touch buttons on phones and tablets, and on any screen once it is touched.
  const showTouch = () => root.classList.add('is-touch');
  if (matchMedia('(pointer: coarse)').matches) showTouch();
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') showTouch(); }, { signal });

  refresh();
  return { input, dispose: () => stop.abort() };
}
