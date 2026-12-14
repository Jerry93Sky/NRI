// Original engraved line icons for the tabletop. Decorative alongside translated labels.
const paths = {
  bridge: 'M2 5v15m20-15v15M1 7Q12 17 23 7M1 16h22M7 11v5m5-4v4m5-5v5M5 20q2-2 4 0t4 0t4 0',
  deck: 'M2 7l10-5 10 5-10 6zM2 7v4l10 6 10-6V7M5 13v7h2v-5m10 0v5h2v-7M6 5l10 6M10 3l10 6',
  chandelier:'M12 1v6m-2 1 2-2 2 2-2 3zM2 10q0 7 10 6 10 1 10-6m-20 0V7m20 3V7M7 13v-3m10 3v-3M5 13q7 9 14 0m-9 6 2 3 2-3',
  book:'M4 17V5L18 2v14L6 19q-3 1-2-2m0 2q0 3 4 2l12-3V5M8 5v13m3-10 4-1',
  bottle:'M9 2h6v3H9zm1 3v5c-7 4-6 12 2 12s9-8 2-12V5M6 15q3-2 6 0t6 0M9 17l1 2',
  stone:'M2 16l3-9 9-4 6 4 2 9-8 5-9-1zM5 7l5 4 10-4m-10 4 4 10m-4-10-8 5',
  compass:'M12 1v4m0 14v4M1 12h4m14 0h4M12 3a9 9 0 1 0 .1 0M17 7l-3 7-7 3 3-7zM10 10l4 4',
  focus:'M12 1v5m0 12v5M1 12h5m12 0h5M12 4a8 8 0 1 0 .1 0M12 10a2 2 0 1 0 .1 0',
  sun:'M12 1v4m0 14v4M1 12h4m14 0h4M12 7a5 5 0 1 0 .1 0M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3',
  dice:'M12 1l10 6v11l-10 5-10-5V7zM12 1 6 16h12zM6 16 2 7h20l-4 9-6 7z',
  knight:'M5 22h15C15 16 25 9 12 4L9 1v4L2 12l2 3 7-3Q11 16 5 18zM7 18h11M9 8v1m6-4q4 5 0 10',
  combat:'M4 21l5-5M3 15l6 6M7 15 19 3l3-1-1 4L9 18M4 2l7 7-3 3-6-7V2zm10 13 6 6m-5 0 6-6',
  world:'M2 20 9 6l4 8 3-5 6 11zM6 12l3 1 2-2M16 3v2m-3-1 1 1m5-1-1 1',
  exit:'M12 2H4v20h8m-3-10h13l-6-6m6 6-6 6',
};
export function Glyph({ id }: { id: keyof typeof paths }) {
  return <svg className="ed-glyph" aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><path d={paths[id]}/></svg>;
}
