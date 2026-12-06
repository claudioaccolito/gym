// Pittogrammi originali degli esercizi (viewBox 64×64, tratto = currentColor).
// "eq" = attrezzo (disegnato più tenue), "body" = figura.
const db = (x, y, w = 12) => `<path d="M${x - w / 2} ${y}h${w}"/><path d="M${x - w / 2} ${y - 4}v8M${x + w / 2} ${y - 4}v8" stroke-width="4"/>`;

const RAW = {
  'chest-press': {
    eq: '<path d="M14 12v38M14 46h20M56 6v52M10 58h50"/><rect x="48" y="26" width="8" height="22" rx="1"/><path d="M44 20v12"/>',
    body: '<circle cx="21" cy="12" r="5"/><path d="M22 18l1 24M23 42h12l1 14M23 25l21 1"/>',
  },
  'lat-machine': {
    eq: '<path d="M56 4v54M18 4h38M37 4v7M18 12h38M24 44h22M44 38h8"/>',
    body: '<circle cx="36" cy="24" r="5"/><path d="M36 30v14M36 44h10v12M35 33L24 13M37 33l11-20"/>',
  },
  'leg-extension': {
    eq: '<path d="M12 14v32M12 46h24M30 46v12M20 58h20"/><circle cx="53" cy="38" r="4"/>',
    body: '<circle cx="18" cy="14" r="5"/><path d="M18 20l1 23M19 43h16l14-7M19 28l8 12"/>',
  },
  'curl-scott': {
    eq: '<path d="M27 28l14 14M38 42v16M28 58h20"/><path d="M24 20h14M24 16v8M38 16v8" stroke-width="4"/>',
    body: '<circle cx="15" cy="12" r="5"/><path d="M15 18l2 22M17 40l-4 18M17 40l5 18M17 23l17 14 -4-15"/>',
  },
  'bench-press': {
    eq: `<path d="M8 42h40M14 42v14M42 42v14"/>${db(23, 15)}`,
    body: '<circle cx="11" cy="35" r="5"/><path d="M16 38h20M36 38l9 8v10M23 38V19"/>',
  },
  'curl-standing': {
    eq: `${db(18, 42, 10)}${db(46, 18, 10)}`,
    body: '<circle cx="32" cy="9" r="5"/><path d="M32 15v22M32 37l-6 21M32 37l6 21M31 19l-10 11v8M33 19l7 12 5-10"/>',
  },
  crunch: {
    eq: '<path d="M4 56h56"/>',
    body: '<circle cx="15" cy="38" r="5"/><path d="M20 42l14 10M34 52l10-14 8 14M24 45l4-7"/>',
  },
  'heel-touch': {
    eq: '<path d="M4 56h56"/>',
    body: '<circle cx="12" cy="43" r="5"/><path d="M17 46l19 6M36 52l8-14 6 14M20 48l26 4"/>',
  },
  'pec-deck': {
    eq: '<path d="M8 6h48M8 6v52M56 6v52M22 46h20"/><rect x="13" y="12" width="5" height="18" rx="2"/><rect x="46" y="12" width="5" height="18" rx="2"/>',
    body: '<circle cx="32" cy="13" r="5"/><path d="M32 19v25M28 46l-3 12M36 46l3 12M32 24H18v-8M32 24h14v-8"/>',
  },
  'leg-press': {
    eq: '<path d="M6 34l14 20h12M40 56l18-36"/><path d="M44 22l12 6" stroke-width="4"/>',
    body: '<circle cx="11" cy="30" r="5"/><path d="M14 36l10 14M24 50l12-14 12-8M16 40l8 2"/>',
  },
  'seated-row': {
    eq: '<path d="M4 54h56M54 36v18M58 44H40"/>',
    body: '<circle cx="18" cy="20" r="5"/><path d="M18 26v22M18 48l32-2M18 31l10 10h12"/>',
  },
  'shoulder-press': {
    eq: '<path d="M14 8v40M14 44h24M52 4v54M44 58h16M28 6h12"/>',
    body: '<circle cx="22" cy="14" r="5"/><path d="M22 20v22M22 42h14v14M22 25l9-7 3-12"/>',
  },
  'leg-curl': {
    eq: '<path d="M6 42h44M12 42v14M44 42v14"/><circle cx="52" cy="22" r="4"/>',
    body: '<circle cx="11" cy="33" r="5"/><path d="M16 36h20M36 36h10l4-12M20 37l4 4"/>',
  },
  'calf-raise': {
    eq: '<rect x="18" y="50" width="26" height="8" rx="1"/><path d="M52 44V26M47 31l5-5 5 5"/>',
    body: '<circle cx="31" cy="8" r="5"/><path d="M31 14v22M31 36l-2 12M31 36l3 12M29 48l3 2M34 48l3 2M31 20l-8 12M31 20l8 12"/>',
  },
  plank: {
    eq: '<path d="M4 54h56"/>',
    body: '<circle cx="11" cy="34" r="5"/><path d="M16 38l38 10M18 39l-2 9h10M54 48l2 4"/>',
  },
  'face-pull': {
    eq: '<path d="M56 4v54M48 58h14M56 18L38 16"/>',
    body: '<circle cx="22" cy="12" r="5"/><path d="M22 18v22M22 40l-6 18M22 40l6 18M22 23l8-8 8 1M22 26l9-4 7-6"/>',
  },
  // icone generiche per esercizi aggiunti a mano
  machine: {
    eq: '<path d="M14 6v52M50 6v52M8 58h48M14 10h36M32 10v10"/><rect x="24" y="30" width="16" height="22" rx="2"/><path d="M24 37h16M24 44h16"/>',
    body: '',
  },
  dumbbell: { eq: '', body: '<path d="M18 32h28"/><rect x="10" y="22" width="8" height="20" rx="2"/><rect x="46" y="22" width="8" height="20" rx="2"/><path d="M6 27v10M58 27v10"/>' },
  barbell: { eq: '', body: '<path d="M4 32h56"/><rect x="12" y="20" width="6" height="24" rx="2"/><rect x="46" y="20" width="6" height="24" rx="2"/><rect x="19" y="24" width="4" height="16" rx="1"/><rect x="41" y="24" width="4" height="16" rx="1"/>' },
  bodyweight: { eq: '<path d="M4 58h56"/>', body: '<circle cx="32" cy="10" r="5"/><path d="M32 16v20M32 36l-8 20M32 36l8 20M32 22l-12-8M32 22l12-8"/>' },
};

export const ICON_KEYS = Object.keys(RAW);

export function icon(key, cls = 'ex-icon') {
  const i = RAW[key] || RAW.bodyweight;
  return `<svg class="${cls}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <g class="eq">${i.eq}</g><g class="body">${i.body}</g></svg>`;
}
