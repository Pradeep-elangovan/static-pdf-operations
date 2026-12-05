import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';

/**
 * A grid whose items can be dragged into a new order with a finger or a mouse.
 * It uses pointer events, because the browser's built-in drag and drop does not work on touch screens.
 * Only the grip handle starts a drag, so the rest of the card still scrolls the page normally.
 */

export type HandleProps = {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onContextMenu: (e: MouseEvent) => void;
};

type Ghost = { id: string; left: number; top: number; width: number; height: number };

type Props<T> = {
  items: T[];
  getId: (item: T) => string;
  /** Move the item at `from` to position `to`. */
  onMove: (from: number, to: number) => void;
  renderItem: (item: T, index: number, handleProps: HandleProps) => ReactNode;
  /** What follows the pointer while dragging. */
  renderGhost: (item: T, index: number) => ReactNode;
  label: string;
  className?: string;
};

const EDGE = 70; // px from the top or bottom of the screen where dragging scrolls the page

export function Sortable<T>({ items, getId, onMove, renderItem, renderGhost, label, className = 'grid' }: Props<T>) {
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const latest = useRef({ items, getId, onMove });
  latest.current = { items, getId, onMove };
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => () => stop.current?.(), []);

  const begin = (id: string, e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const li = (e.currentTarget as HTMLElement).closest('[data-sort-id]');
    if (!li) return;
    e.preventDefault();
    stop.current?.();

    const rect = li.getBoundingClientRect();
    const grabX = e.clientX - rect.left;
    const grabY = e.clientY - rect.top;
    let x = e.clientX;
    let y = e.clientY;
    let frame = 0;
    // After a move the list needs a render before the next move makes sense.
    let waitingFor: T[] | null = null;

    const show = () => setGhost({ id, left: x - grabX, top: y - grabY, width: rect.width, height: rect.height });

    const reorderUnderPointer = () => {
      const { items, getId, onMove } = latest.current;
      if (waitingFor === items) return;
      const target = document.elementFromPoint(x, y)?.closest('[data-sort-id]')?.getAttribute('data-sort-id');
      if (!target || target === id) return;
      const from = items.findIndex((it) => getId(it) === id);
      const to = items.findIndex((it) => getId(it) === target);
      if (from < 0 || to < 0 || from === to) return;
      waitingFor = items;
      onMove(from, to);
    };

    const onMoveEvent = (ev: globalThis.PointerEvent) => {
      x = ev.clientX;
      y = ev.clientY;
      show();
      reorderUnderPointer();
    };

    // Keep scrolling while the pointer rests near the top or bottom edge.
    const tick = () => {
      let speed = 0;
      if (y < EDGE) speed = -Math.ceil((EDGE - y) / 5);
      else if (y > window.innerHeight - EDGE) speed = Math.ceil((y - (window.innerHeight - EDGE)) / 5);
      if (speed) {
        window.scrollBy(0, speed);
        reorderUnderPointer();
      }
      frame = requestAnimationFrame(tick);
    };

    const finish = () => {
      window.removeEventListener('pointermove', onMoveEvent);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      cancelAnimationFrame(frame);
      document.body.classList.remove('sorting');
      stop.current = null;
      setGhost(null);
    };

    window.addEventListener('pointermove', onMoveEvent);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    document.body.classList.add('sorting');
    stop.current = finish;
    show();
    frame = requestAnimationFrame(tick);
  };

  const ghostIndex = ghost ? items.findIndex((it) => getId(it) === ghost.id) : -1;

  return (
    <>
      <ol className={className} aria-label={label}>
        {items.map((item, index) => {
          const id = getId(item);
          return (
            <li key={id} data-sort-id={id} className={ghost?.id === id ? 'card dragging' : 'card'}>
              {renderItem(item, index, {
                onPointerDown: (e) => begin(id, e),
                onContextMenu: (e) => e.preventDefault(),
              })}
            </li>
          );
        })}
      </ol>
      {ghost && ghostIndex >= 0 && (
        <div
          className="card drag-ghost"
          aria-hidden="true"
          style={{ left: ghost.left, top: ghost.top, width: ghost.width, height: ghost.height }}
        >
          {renderGhost(items[ghostIndex], ghostIndex)}
        </div>
      )}
    </>
  );
}
