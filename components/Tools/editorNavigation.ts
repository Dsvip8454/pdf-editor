export type NavigationMode = 'off' | 'hand' | 'auto';

// One binding per viewport. Cleanup also handles switching tools during a drag.
export function bindNavigation(view: HTMLElement, mode: Exclude<NavigationMode, 'off'>, stop: () => void) {
  const abort = new AbortController();
  const options = { capture: true, signal: abort.signal };
  let pointer: number | null = null;
  let startX = 0, startY = 0, frame = 0;
  const release = () => {
    const id = pointer;
    pointer = null;
    delete view.dataset.dragging;
    if (id !== null && view.hasPointerCapture(id)) view.releasePointerCapture(id);
  };
  view.dataset.navigation = mode;
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') stop();
  }, options);
  window.addEventListener('blur', stop, options);
  if (mode === 'auto') {
    let last = performance.now(), y = view.scrollTop;
    const tick = (now: number) => {
      y += Math.min(100, now - last) * 0.045;
      last = now;
      view.scrollTop = y;
      if (view.scrollTop + view.clientHeight >= view.scrollHeight - 1) stop();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    view.addEventListener('wheel', stop, options);
    view.addEventListener('pointerdown', stop, options);
  } else {
    view.addEventListener('pointerdown', event => {
      event.preventDefault();
      event.stopPropagation();
      if (pointer !== null || event.button !== 0) return;
      view.setPointerCapture(event.pointerId);
      pointer = event.pointerId;
      view.dataset.dragging = 'true';
      startX = view.scrollLeft + event.clientX;
      startY = view.scrollTop + event.clientY;
    }, options);
    view.addEventListener('pointermove', event => {
      if (pointer !== event.pointerId) return;
      event.stopPropagation();
      view.scrollLeft = startX - event.clientX;
      view.scrollTop = startY - event.clientY;
    }, options);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      view.addEventListener(name, event => {
        if (pointer === event.pointerId) release();
      }, options);
    }
    view.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
    }, options);
  }
  return () => {
    abort.abort();
    cancelAnimationFrame(frame);
    release();
    delete view.dataset.navigation;
  };
}
