import type { ReactNode } from 'react';

const paths = {
  people: <><circle cx="9" cy="8" r="3" /><path d="M3 19v-2a6 6 0 0 1 12 0v2m1-14a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5" /></>,
  sheet: <><path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14" /></>,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m16 8-2.5 5.5L8 16l2.5-5.5z" /></>,
  camera: <><path d="M4 7h4l2-3h4l2 3h4v12H4Z" /><circle cx="12" cy="13" r="3" /></>,
  lamp: <><path d="m7 8 2-3h6l2 3-1 10H8zm-1 12h12M9 5V4a3 3 0 0 1 6 0v1" /><path d="M12 15c2-1 1-3 0-5-1 2-2 4 0 5Z" /></>,
  layout: <><rect x="3" y="5" width="18" height="14" rx="1" /><path d="M12 5v14m-6-8 2 2 2-2m4 2 2-2 2 2" /></>,
  hand: <><path d="M5 10c1-1 2 0 4 2V6c0-2 3-2 3 0v4-6c0-2 3-2 3 0v6-4c0-2 3-2 3 0v5-2c0-2 3-2 3 0v6c0 3-3 6-6 6h-2c-2 0-3-1-4-3l-4-5c-1-1-1-2 0-3Z" /></>,
  folder: <><path d="M3 7V5h6l2 2h10v12H3zM3 10h18" /></>,
  map: <><path d="m3 6 6-2 6 3 6-2v14l-6 2-6-3-6 2zm6-2v14m6-11v14" /></>,
  token: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="10" r="3" /><path d="M6 17c3-5 9-5 12 0" /></>,
  archive: <><rect x="3" y="4" width="18" height="4" rx="1" /><path d="M5 8v12h14V8m-10 4h6" /></>,
  upload: <><path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5" /></>,
  expand: <><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6" /></>,
  undo: <><path d="m9 4-6 6 6 6m-5-6h10c5 0 7 3 7 8" /></>,
  redo: <><path d="m15 4 6 6-6 6m5-6H10c-5 0-7 3-7 8" /></>,
  dice: <><path d="m12 2 9 6v9l-9 5-9-5V8zm-9 6 9 5 9-5m-9 5v9" /><circle cx="16" cy="15" r=".7" /></>,
  chat: <path d="M4 4h16v12H9l-5 5zM7 8h10M7 12h7" />,
  flag: <path d="M5 22V3m1 1c4-3 7 3 12 0v9c-5 3-8-3-12 0" />,
} satisfies Record<string, ReactNode>;

export function InstrumentIcon({ name }: { name: keyof typeof paths }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55"
    strokeLinecap="round" strokeLinejoin="round" className="instrument-icon" aria-hidden="true">{paths[name]}</svg>;
}
