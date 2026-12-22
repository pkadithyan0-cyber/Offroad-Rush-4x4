// Keyboard and touch. Both fill in the same simple list of on/off controls.
const KEYS = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'reverse', ArrowDown: 'reverse',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'brake',
};

export function createControls({ onReset }) {
  const input = { forward: false, reverse: false, left: false, right: false, brake: false };
  const held = new Set(); // every key and finger currently down
  const hint = document.getElementById('hint');

  const refresh = () => {
    for (const name of Object.keys(input)) input[name] = [...held].some((h) => h.endsWith(`:${name}`));
    if (held.size) hint.classList.add('gone');
  };

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyR' && !e.repeat) onReset();
    const name = KEYS[e.code];
    if (!name) return;
    e.preventDefault(); // stops Space and the arrows scrolling or pressing buttons
    held.add(`${e.code}:${name}`);
    refresh();
  });
  addEventListener('keyup', (e) => {
    if (!KEYS[e.code]) return;
    e.preventDefault();
    held.delete(`${e.code}:${KEYS[e.code]}`);
    refresh();
  });

  const buttons = [...document.querySelectorAll('[data-control]')];
  for (const button of buttons) {
    const id = (e) => `touch${e.pointerId}:${button.dataset.control}`;
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      button.setPointerCapture(e.pointerId); // keeps working if the finger slides off
      held.add(id(e));
      button.classList.add('pressed');
      refresh();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (e) => {
        held.delete(id(e));
        button.classList.remove('pressed');
        refresh();
      });
    }
  }
  addEventListener('contextmenu', (e) => e.preventDefault()); // long press on Android

  const resetButton = document.getElementById('reset');
  resetButton.addEventListener('click', () => { onReset(); resetButton.blur(); });

  // Let go of everything when the player leaves the game.
  const releaseAll = () => {
    held.clear();
    buttons.forEach((b) => b.classList.remove('pressed'));
    refresh();
  };
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', releaseAll);

  // Show the touch buttons on phones and tablets, and on any screen once it is touched.
  const showTouch = () => document.body.classList.add('is-touch');
  if (matchMedia('(pointer: coarse)').matches) showTouch();
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') showTouch(); });

  return input;
}
