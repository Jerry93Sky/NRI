import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

type Command = { label: string; run: () => void };

export function LibraryContextMenu({ x, y, label, commands, close }: {
  x: number; y: number; label: string; commands: Command[]; close: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const opener = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);

  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    element.style.left = Math.max(8, Math.min(x, innerWidth - rect.width - 8)) + 'px';
    element.style.top = Math.max(8, Math.min(y, innerHeight - rect.height - 8)) + 'px';
    element.querySelector<HTMLElement>('button')?.focus();
    const restore = opener.current;
    return () => { if (restore?.isConnected) restore.focus({ preventScroll: true }); };
  }, [x, y]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
      }
      close();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = [...event.currentTarget.querySelectorAll('button')];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    event.preventDefault();
    items[next]?.focus();
  }

  return createPortal(<div className="live-library-menu-scrim" onPointerDown={close} onContextMenu={event => { event.preventDefault(); close(); }}>
    <div className="live-library-menu" role="menu" aria-label={label} ref={menu} onKeyDown={onKeyDown}
      onPointerDown={event => event.stopPropagation()}>
      {commands.map(command => <button type="button" role="menuitem" key={command.label} onClick={() => {
        close();
        command.run();
      }}>{command.label}</button>)}
    </div>
  </div>, document.body);
}
