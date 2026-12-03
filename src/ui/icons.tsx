const base = { fill: 'none', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' } as const;

export const Back = () => (
  <svg {...base} width="22" height="22" viewBox="0 0 24 24" stroke="currentColor"><path d="m15 18-6-6 6-6" /></svg>
);
export const Upload = ({ size = 22 }: { size?: number }) => (
  <svg {...base} width={size} height={size} viewBox="0 0 24 24" stroke="currentColor"><path d="M12 15V4" /><path d="m7 9 5-5 5 5" /><path d="M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" /></svg>
);
export const Lock = () => (
  <svg {...base} width="18" height="18" viewBox="0 0 24 24" stroke="currentColor"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);
export const Search = () => (
  <svg {...base} width="20" height="20" viewBox="0 0 24 24" stroke="currentColor"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
export const Swap = () => (
  <svg {...base} width="26" height="26" viewBox="0 0 24 24" stroke="var(--n)"><path d="M4 8h14l-3-3" /><path d="M20 16H6l3 3" /></svg>
);
export const Chain = () => (
  <svg {...base} width="26" height="26" viewBox="0 0 24 24" stroke="var(--n)"><circle cx="12" cy="5" r="2" /><circle cx="5" cy="18" r="2" /><circle cx="19" cy="18" r="2" /><path d="M10.8 6.8 6.2 16" /><path d="M7 18h10" /><path d="M17.8 16 13.2 6.8" /></svg>
);
/** An open hand: someone does you a favour. */
export const Hand = () => (
  <svg {...base} width="26" height="26" viewBox="0 0 24 24" stroke="var(--n)"><path d="M18 11V6a2 2 0 0 0-4 0v5" /><path d="M14 10V4a2 2 0 0 0-4 0v6" /><path d="M10 10.5V6a2 2 0 0 0-4 0v8" /><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" /></svg>
);
export const Close = () => (
  <svg {...base} width="20" height="20" viewBox="0 0 24 24" stroke="currentColor"><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const Copy = () => (
  <svg {...base} width="20" height="20" viewBox="0 0 24 24" stroke="currentColor"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>
);
export const Check = () => (
  <svg {...base} width="20" height="20" viewBox="0 0 24 24" stroke="currentColor"><path d="m5 12 5 5 9-10" /></svg>
);
export const Chevron = ({ open }: { open?: boolean }) => (
  <svg {...base} width="20" height="20" viewBox="0 0 24 24" stroke="var(--muted)" style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform .15s' }}><path d="m6 9 6 6 6-6" /></svg>
);
export const Arrow = () => (
  <svg {...base} width="14" height="14" viewBox="0 0 24 24" stroke="var(--muted)" stroke-width="2.4"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);
export const Calendar = () => (
  <svg {...base} width="20" height="20" viewBox="0 0 24 24" stroke="var(--muted)"><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></svg>
);

export const Logo = () => (
  <span class="logo" aria-hidden="true"><i /><i /><i /><i /></span>
);
