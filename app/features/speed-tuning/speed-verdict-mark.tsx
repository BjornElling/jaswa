export type SpeedVerdict = 'good' | 'warn' | 'bad' | 'none';

/* A tick, a cross — yellow where what is missing is only a warning — or a dash, large enough to be read down a column of lines
   before any name is: the one question the page is opened to answer. */
export function SpeedVerdictMark({ state, small = false }: { state: SpeedVerdict; small?: boolean }) {
  const path = state === 'good' ? 'M3.5 8.5l3 3 6-7'
    : state === 'bad' || state === 'warn' ? 'M4 4l8 8M12 4l-8 8' : 'M4 8h8';
  return <span className={small ? 'speed-summary-mark speed-summary-mark-small' : 'speed-summary-mark'} data-state={state} aria-hidden="true">
    <svg viewBox="0 0 16 16"><path d={path} /></svg>
  </span>;
}
