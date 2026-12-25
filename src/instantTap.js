// Instant tap layer: one tap is one action on every platform.
//
// A control that only listens for `click` waits for the browser to build that
// click after the finger lifts. Touches that roll a few pixels, a child that is
// repainted during the press, iOS's click rules for non-button elements and
// the old double-tap zoom window can all delay it or drop it, so the button
// looks dead until a second tap.
//
// This layer records the press on pointerdown. On a clean release over the same
// control it dispatches the click at once (so every existing click handler runs
// immediately on the first tap, on iOS, Android and desktop), then swallows the
// one duplicate click the browser sends for that same press. Keyboard clicks
// and script clicks are never touched.
//
// It also installs a passive touchstart listener: iOS Safari only paints the
// existing :active pressed styles on touch when such a listener exists.

/** Everything that acts as one control. Kept in one place so the menu tap
 *  guard and this layer agree on what "the same control" means. */
export const TAP_CONTROL_SELECTOR = [
  'button',
  '[role="button"]',
  '[data-go]', '[data-play]', '[data-pause]', '[data-back]', '[data-store]', '[data-bucks]', '[data-buy]',
  '[data-chal]', '[data-chal-tab]', '[data-chal-retry]', '[data-chal-next]', '[data-chal-exit]', '[data-chal-guide]',
  '[data-shop-kind]', '[data-shop-tab]', '[data-shop-filter]', '[data-shop-buy]', '[data-shop-back]', '[data-store-back]',
  '[data-roster]', '[data-demo]', '[data-demo-close]', '[data-retry-thumb]', '[data-level-step]',
  '.shop-card', '.level-card',
  '[data-gal-filter]', '[data-gal-preview]', '[data-gal-action]', '[data-rp]',
  '#store-sheet', '#shop-sheet', '#shop-flyer', '#roster-sheet', '#roster-info-sheet', '#launch-sheet', '#daily-prize',
].join(',');

/** Finger travel that still counts as a tap inside the same control. */
export const TAP_SLOP = 24;
/** How far outside a control's box a release may land and still count: a press
 *  scales a control down a little (the :active / .is-pressed look), so an edge
 *  tap can lift just outside the shrunk box. */
export const TAP_EDGE_PAD = 20;
/** How long after a tap the browser's own click for that press may arrive. */
export const TAP_CLICK_WINDOW_MS = 900;
/** A press older than this is stale (its pointerup was lost). */
const PRESS_MAX_AGE_MS = 3000;

let installed = false;

export function isTapInstalled() {
  return installed;
}

/** Test hook: allow a fresh install in another document. */
export function __resetInstantTapForTest() {
  installed = false;
}

function controlEnabled(control) {
  if (!control || control.nodeType !== 1 || !control.isConnected) return false;
  if (control.disabled) return false;
  if (control.getAttribute && control.getAttribute('aria-disabled') === 'true') return false;
  if (control.closest && control.closest('[inert]')) return false;
  return true;
}

/**
 * Install the layer on the current document. Safe to call more than once: the
 * listeners are added only on the first call.
 */
export function installInstantTap() {
  if (typeof document === 'undefined' || typeof window === 'undefined' || installed) return false;
  installed = true;

  const presses = new Map();     // pointerId -> press record
  const pendingNative = [];      // controls whose browser click must be ignored
  let dispatching = false;

  function pruneNative(now) {
    while (pendingNative.length && pendingNative[0].until < now) pendingNative.shift();
  }

  function prunePresses(now) {
    for (const [id, press] of presses) {
      if (now - press.at > PRESS_MAX_AGE_MS) presses.delete(id);
    }
  }

  function onDown(e) {
    const now = performance.now();
    prunePresses(now);
    // Any other fresh press means this is a multi-touch gesture (pinch, two
    // thumbs): none of those presses may count as a tap.
    const multi = presses.size > 0;
    if (multi) {
      for (const press of presses.values()) press.multi = true;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) {
      presses.delete(e.pointerId);
      return;
    }
    const target = e.target && e.target.nodeType === 1 ? e.target : null;
    const control = target && target.closest ? target.closest(TAP_CONTROL_SELECTOR) : null;
    presses.set(e.pointerId, {
      control,
      target: target || control,
      x: e.clientX,
      y: e.clientY,
      at: now,
      primary: e.isPrimary !== false,
      multi,
    });
  }

  function onCancel(e) {
    presses.delete(e.pointerId);
  }

  function onUp(e) {
    const press = presses.get(e.pointerId);
    presses.delete(e.pointerId);
    if (!press || !press.primary || press.multi) return;
    const control = press.control;
    if (!controlEnabled(control)) return;
    const travel = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (travel > TAP_SLOP) return;
    // A finger that lands on another control is a drag between controls, not a
    // tap on the first one.
    const upTarget = e.target && e.target.nodeType === 1 ? e.target : null;
    const upControl = upTarget && upTarget.closest ? upTarget.closest(TAP_CONTROL_SELECTOR) : null;
    if (upControl && upControl !== control && !control.contains(upControl) && !upControl.contains(control)) return;
    const rect = control.getBoundingClientRect();
    if (e.clientX < rect.left - TAP_EDGE_PAD || e.clientX > rect.right + TAP_EDGE_PAD
      || e.clientY < rect.top - TAP_EDGE_PAD || e.clientY > rect.bottom + TAP_EDGE_PAD) return;
    activate(press, control, e);
  }

  function activate(press, control, e) {
    // Dispatch on the element the finger actually pressed (the inner icon or
    // label) so delegated handlers see the same target a native click gives.
    const target = press.target && press.target.isConnected
      && (press.target === control || control.contains(press.target))
      ? press.target
      : control;
    const now = performance.now();
    pruneNative(now);
    pendingNative.push({ control, until: now + TAP_CLICK_WINDOW_MS });
    if (pendingNative.length > 12) pendingNative.shift();

    let ev = null;
    try {
      const Ctor = typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
      ev = new Ctor('click', {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        detail: 1,
        button: 0,
        buttons: 0,
        clientX: e.clientX,
        clientY: e.clientY,
        screenX: e.screenX,
        screenY: e.screenY,
        pointerId: e.pointerId != null ? e.pointerId : 1,
        pointerType: e.pointerType || 'mouse',
        isPrimary: true,
      });
    } catch (err) {
      try {
        ev = new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          composed: true,
          view: window,
          detail: 1,
          button: 0,
          buttons: 0,
          clientX: e.clientX,
          clientY: e.clientY,
          screenX: e.screenX,
          screenY: e.screenY,
        });
      } catch (err2) {
        ev = null;
      }
    }
    if (!ev) return;
    try {
      Object.defineProperty(ev, '__ouchInstantTap', { value: true });
    } catch (err) {
      try { ev.__ouchInstantTap = true; } catch (err2) { /* marker is optional */ }
    }
    dispatching = true;
    try {
      target.dispatchEvent(ev);
    } catch (err) {
      // A broken listener must never block the next tap.
      try { console.error('[ouch tap]', err); } catch (err2) { /* ignore */ }
    } finally {
      dispatching = false;
    }
  }

  // Capture phase on document: this runs before every app click guard, so the
  // browser's duplicate click for a press we already answered never reaches it.
  //
  // The browser builds that click after the pointer is released, by which time
  // the screen may already have changed: a touch's duplicate click can land on
  // whatever is now under the finger on the NEW screen. So the one click that
  // follows a tap we answered is dropped whatever its target is. A fresh tap,
  // a keyboard click and a script click all arrive on their own terms.
  function onClickCapture(e) {
    if (dispatching) return;
    // Only a real pointer click has detail > 0. Keyboard and script clicks
    // (detail 0) are always left alone.
    if (!(e.detail > 0)) return;
    const now = performance.now();
    pruneNative(now);
    if (!pendingNative.length) return;
    pendingNative.shift();
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
  }

  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('pointercancel', onCancel, true);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('blur', () => { presses.clear(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) presses.clear();
  });
  document.addEventListener('click', onClickCapture, true);
  // Passive: turns on the existing :active pressed styles on iOS Safari at
  // once and never delays or cancels a scroll or a tap.
  document.addEventListener('touchstart', () => {}, { passive: true });
  return true;
}
