import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';

/** How close to the top or bottom of the screen (px) a drag starts scrolling the page, and how fast at most (px per second). */
const EDGE_BAND = 96;
const MAX_SPEED = 1200;

/**
 * Drag-to-reorder for a list shown as a grid, with the mouse or a finger (Pointer Events, no library).
 * The list follows the pointer while dragging and `onDrop` gets the new order when it is let go.
 * A mouse drags the whole item; a finger only drags from its `data-sort-handle`, so the page still scrolls.
 * Held near the top or bottom of the screen, the page scrolls by itself, faster the closer to the edge.
 */
export function useSortable<T>(items: T[], key: (item: T) => number, onDrop: (items: T[]) => void) {
  const [drag, setDrag] = useState<{ id: number; list: T[] } | null>(null);
  // The latest state and callbacks, for the window listeners set up once per drag.
  const latest = useRef({ drag, items, key, onDrop });
  latest.current = { drag, items, key, onDrop };

  // Followed on the window, not the item: reordering moves the item in the page under the pointer.
  const dragId = drag?.id;
  useEffect(() => {
    if (dragId == null) return;
    let pointer: { x: number; y: number } | null = null;
    // The item under the pointer takes the dragged item's place.
    const hitTest = (x: number, y: number) => {
      const { drag, key } = latest.current;
      if (!drag) return;
      const over = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-sort-id]');
      const overId = Number(over?.dataset.sortId);
      if (!over || overId === drag.id) return;
      const to = drag.list.findIndex((item) => key(item) === overId);
      if (to < 0) return;
      const list = moved(drag.list, drag.list.findIndex((item) => key(item) === drag.id), to);
      latest.current.drag = { id: drag.id, list };
      setDrag({ id: drag.id, list });
    };
    const move = (e: globalThis.PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY };
      hitTest(pointer.x, pointer.y);
    };
    // Each frame: scroll when the pointer is in the edge band, then see what is under it now.
    // By time, not by frame, so it goes as fast on a 120 Hz phone as on a slow one.
    let last = performance.now();
    let frame = requestAnimationFrame(function scroll(now) {
      const seconds = Math.min(now - last, 100) / 1000;
      last = now;
      if (pointer) {
        const band = Math.min(EDGE_BAND, window.innerHeight / 4);
        const fromTop = pointer.y - band;
        const fromBottom = window.innerHeight - band - pointer.y;
        const depth = fromTop < 0 ? fromTop / band : fromBottom < 0 ? -fromBottom / band : 0;
        if (depth) {
          const before = window.scrollY;
          window.scrollBy(0, Math.max(-1, Math.min(1, depth)) * MAX_SPEED * seconds);
          if (window.scrollY !== before) hitTest(pointer.x, pointer.y);
        }
      }
      frame = requestAnimationFrame(scroll);
    });
    const up = () => {
      const { drag, items, key, onDrop } = latest.current;
      setDrag(null);
      if (drag && drag.list.some((item, i) => key(item) !== key(items[i]))) onDrop(drag.list);
    };
    const cancel = () => setDrag(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      cancelAnimationFrame(frame);
    };
  }, [dragId]);

  const itemProps = (id: number) => ({
    'data-sort-id': id,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const target = e.target as HTMLElement;
      if (e.button !== 0 || target.closest('button')) return;
      if (e.pointerType !== 'mouse' && !target.closest('[data-sort-handle]')) return;
      e.preventDefault();
      setDrag({ id, list: items });
    },
    // Pictures inside would otherwise start the browser's own drag.
    onDragStart: (e: DragEvent<HTMLElement>) => e.preventDefault(),
  });

  return { list: drag?.list ?? items, dragging: drag?.id ?? null, itemProps };
}

/** The list with the item at `from` moved to `to`. */
export function moved<T>(list: T[], from: number, to: number) {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
