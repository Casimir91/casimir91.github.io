/* Groovebox · Mix FX: depth of the drums and of the mix. Three folding sections:
   1. Kick · bass inside: under the kick rings a tuned tail (a sine that lands on a note and holds it, as in a TR-808), with its harmonics,
      a sharper attack and an optional rumble (the reverb of the kick, only its lows, distorted and ducked at every hit).
   2. Reverb per instrument: every instrument has its own send to ONE shared reverb (one convolution, whatever the number of sends).
   3. Glue: treatments that make separate sounds seem to be played together.
   Everything that is off is also disconnected, so it costs nothing (phones). */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const KICKS = { modern: ['Modern', { tail: 75, len: 380, harm: 40, att: 30 }], sub: ['Sub 808', { tail: 90, len: 800, harm: 40, att: 30 }] };
export const REVS = [ // instrument, default amount (%), channel strips it feeds from
  ['kick', 'Kick', 25, ['kick']], ['snare', 'Snare', 35, ['snare', 'rim']], ['clap', 'Clap', 35, ['clap']], ['hat', 'Hi-hat', 20, ['hat']], ['ohat', 'Open hat', 20, ['ohat', 'crash']], ['cow', 'Cowbell', 30, ['cow', 'tom']],
  ['bass', 'Bass', 15, ['bass']], ['guitar', 'Guitar', 25, ['chank', 'chord', 'pluck']], ['kchords', 'Chords', 25, ['kchord']], ['klow', 'Low', 15, ['klow']], ['arp', 'Arp', 30, ['arp']], ['live', 'Keys live & pads', 25, ['keys']], ['vox', 'Voices', 30, ['vox']],
];
const GLUES = {
  body: ['Snare & clap body', 45, 100, '%', 'Adds the vibration modes of a round drum skin (frequency ratios 1 : 1.59 : 2.14 : 2.30, from the zeros of the Bessel functions): wood and skin under the hiss.'],
  par: ['Parallel compression', 35, 100, '%', 'A heavily squashed copy of the drums is added under the untouched one: the quiet details come up, the attacks stay.'],
  sat: ['Drum saturation', 20, 100, '%', 'A gentle soft clip on all the drums together: they share the same harmonics.'],
  wid: ['Stereo width', 40, 100, '%', 'Hats to the right, cowbell to the left, kick and bass in the centre. You need headphones or two speakers.'],
  duck: ['Bass ducks under the kick', 8, 18, 'dB', 'At every kick the bass drops for about 0.1 s, so the two lows do not cover each other (sidechain).'],
};
const PAN = { hat: 0.65, ohat: 0.65, cow: -0.75, snare: -0.12, clap: 0.15 };
const fresh = () => ({
  kick: { on: true, preset: 'modern', note: 'auto', ...KICKS.modern[1] }, rum: { on: false, amt: 40 },
  rev: { on: {}, amt: Object.fromEntries(REVS.map(([k, , d]) => [k, d])), t: 0.6, pre: 15 },
  glue: Object.fromEntries(Object.entries(GLUES).map(([k, g]) => [k, { on: false, amt: g[1] }])),
});
export const DR = fresh();
/** Reads what was saved, field by field (an unknown or broken value keeps its default). */
export function loadDepth(v) {
  if (!v || typeof v !== 'object') return;
  const num = (o, s, k, a, b) => { if (s && Number.isFinite(s[k])) o[k] = clamp(s[k], a, b); };
  const k = v.kick || {}; if (typeof k.on === 'boolean') DR.kick.on = k.on; if (KICKS[k.preset] || k.preset === 'mine') DR.kick.preset = k.preset;
  if (k.note === 'auto' || (Number.isInteger(k.note) && k.note >= 0 && k.note < 12)) DR.kick.note = k.note;
  num(DR.kick, k, 'tail', 0, 100); num(DR.kick, k, 'len', 120, 1000); num(DR.kick, k, 'harm', 0, 100); num(DR.kick, k, 'att', 0, 100);
  if (v.rum) { DR.rum.on = !!v.rum.on; num(DR.rum, v.rum, 'amt', 0, 100); }
  if (v.rev) { for (const [id] of REVS) { DR.rev.on[id] = !!v.rev.on?.[id]; num(DR.rev.amt, v.rev.amt, id, 0, 100); } num(DR.rev, v.rev, 't', 0.15, 2.5); num(DR.rev, v.rev, 'pre', 0, 60); }
  for (const id in GLUES) if (v.glue?.[id]) { DR.glue[id].on = !!v.glue[id].on; num(DR.glue[id], v.glue[id], 'amt', 0, GLUES[id][2]); }
}
/** Send level (0–100) of every channel strip. */
export function sends() {
  const o = {}; for (const [id, , , strips] of REVS) for (const s of strips) o[s] = DR.rev.on[id] ? DR.rev.amt[id] * (id === 'kick' ? 0.6 : 1) : 0;
  return o;
}
/** How early the drums must start: the compressor of the parallel path looks 6 ms ahead, so the plain drums wait for it.
 *  A whole number of samples: a sound that starts between two samples is interpolated and loses its highs (the hats got 3 dB duller). */
const look = (ctx) => Math.floor(0.006 * ctx.sampleRate) / ctx.sampleRate;
export const early = (ctx) => (DR.glue.par.on ? look(ctx) : 0);

// ---------------------------------------------------------------- the voices
/** The note of the tail, E1 (41 Hz) … D♯2 (78 Hz): the root of the bar, or the one you chose. root = pitch class (0 = C). */
export const tailFreq = (root) => { const pc = DR.kick.note === 'auto' ? root : DR.kick.note; return 440 * 2 ** ((28 + ((((pc - 4) % 12) + 12) % 12) - 69) / 12); };
const warmCache = new Map();
/** Soft clip with a bias: the two halves of the wave are bent differently, which gives even harmonics too (2nd, 4th …), not only odd ones. */
function warm(k, b) {
  const key = `${k.toFixed(2)}|${b.toFixed(2)}`; let c = warmCache.get(key);
  if (!c) { c = new Float32Array(1025); const n = Math.tanh(k + b) - Math.tanh(b); for (let i = 0; i < 1025; i++) c[i] = (Math.tanh(k * (i / 512 - 1) + b) - Math.tanh(b)) / n; if (warmCache.size > 60) warmCache.clear(); warmCache.set(key, c); }
  return c;
}
let last = null; // the tail that is ringing: a new kick cuts it (one voice at a time, like a real drum skin)
export function chokeTail(ctx, t) {
  if (!ctx.real || !last || last.ctx !== ctx.real || t <= last.t) return;
  last.g.gain.setTargetAtTime(0, Math.max(last.t, t - 0.005), 0.0015); try { last.o.stop(t + 0.02); } catch { /* already over */ }
  last = null;
}
export function kickInside(ctx, out, t, p, f1, noiseSrc, env, light) {
  const K = DR.kick, a = K.tail / 100, m = K.harm / 100, D = K.len / 1000, at = K.att / 100;
  if (a > 0) {
    const o = ctx.createOscillator(), g = ctx.createGain(), sh = ctx.createWaveShaper(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), lev = ctx.createGain();
    o.frequency.setValueAtTime(Math.max(p.f0, f1), t); o.frequency.exponentialRampToValueAtTime(f1, t + p.sweep / 1000); // the same glide as the kick: the two stay in phase
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.004); g.gain.setValueAtTime(1, t + 0.35 * D); g.gain.exponentialRampToValueAtTime(0.002, t + 1.25 * D);
    sh.curve = warm(0.4 + m * 6, 0.55 * m); sh.oversample = light ? 'none' : '2x';
    hp.type = 'highpass'; hp.frequency.value = 12; lp.type = 'lowpass'; lp.frequency.value = 500 + m * 1900; lp.Q.value = 0.6; lev.gain.value = 0.95 * a;
    o.connect(g).connect(sh).connect(hp).connect(lp).connect(lev).connect(out); o.start(t); o.stop(t + 1.25 * D + 0.01);
    if (ctx.real) last = { ctx: ctx.real, t, g: lev, o };
  }
  if (at > 0) {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 0.8; noiseSrc(ctx, t, 0.016).connect(bp).connect(env(ctx, t, 5.5 * at, 0.014)).connect(out);
    const c = ctx.createOscillator(); c.frequency.setValueAtTime(900, t); c.frequency.exponentialRampToValueAtTime(180, t + 0.012); c.connect(env(ctx, t, 1.55 * at, 0.018)).connect(out); c.start(t); c.stop(t + 0.04);
  }
}
/** The kick with a tail is turned down a little as a whole: body, tail and click add up, and the peak must not grow too much. */
export const kickTrim = () => (DR.kick.on ? 1 / (1 + 0.0045 * DR.kick.tail + 0.003 * DR.kick.att) : 1);
const MODES = [[1, 1, 1], [1.593, 0.7, 0.75], [2.136, 0.5, 0.6], [2.296, 0.4, 0.52], [2.653, 0.32, 0.45], [2.917, 0.25, 0.4]];
/** The drum skin under a snare or a clap: a few modes of a circular membrane, the higher the shorter. */
export function skin(ctx, out, t, f, dur, gain, noiseSrc, env, light) {
  const m = DR.glue.body.amt / 100; if (!DR.glue.body.on || m <= 0) return;
  for (const [r, g, d] of light ? MODES.slice(0, 3) : MODES) {
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(f * r * 1.12, t); o.frequency.exponentialRampToValueAtTime(f * r, t + 0.03);
    o.connect(env(ctx, t, g * m * gain, dur * d)).connect(out); o.start(t); o.stop(t + dur * d + 0.03);
  }
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2.2; bp.Q.value = 0.8; noiseSrc(ctx, t, 0.1).connect(bp).connect(env(ctx, t, m * gain * 0.75, 0.095)).connect(out);
}

// ---------------------------------------------------------------- the shared reverb
/** Impulse response of a small room: silence (pre-delay), a few early reflections, then noise that falls by 60 dB in t60 seconds.
 *  The low-cut (160 Hz: a muddy reverb hides the kick) and the high-cut (7.5 kHz) are computed here once, so they cost nothing while playing. */
export function roomIR(ctx) {
  const sr = ctx.sampleRate, t60 = DR.rev.t, p0 = Math.round((DR.rev.pre / 1000) * sr), n = Math.ceil(sr * t60 * 1.1), b = ctx.createBuffer(2, p0 + n, sr);
  const flt = (d, type, f) => { const w = (2 * Math.PI * f) / sr, c = Math.cos(w), al = Math.sin(w) / 1.414, s = type === 'hp' ? 1 : -1, k = (1 + s * c) / 2 / (1 + al), a1 = (-2 * c) / (1 + al), a2 = (1 - al) / (1 + al); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < d.length; i++) { const x = d[i], y = k * (x - 2 * s * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; } };
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let s = 9001 + 77 * c, lp = 0;
    for (let i = 0; i < n; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const t = i / sr, k = 0.75 - 0.6 * Math.min(1, t / t60);
      lp += k * (s / 2147483648 - 1 - lp); d[p0 + i] = lp * 10 ** ((-2.7 * t) / t60) * Math.min(1, t / 0.012);
    }
    [[3.1, 0.9], [5.3, 0.75], [8.9, 0.65], [12.7, 0.5], [17.9, 0.42], [23.3, 0.33]].forEach(([ms, g], j) => { const i = p0 + Math.round(((ms + (c ? 0.42 * (j + 1) : 0)) * sr) / 1000); if (i < d.length) d[i] += (j % 2 ? -1 : 1) * g; });
    flt(d, 'hp', 160); flt(d, 'lp', 7500);
  }
  return b;
}

// ---------------------------------------------------------------- nodes that live in the graph
const ramp = (p, v, ctx, now) => (now ? (p.value = v) : p.setTargetAtTime(v, ctx.currentTime, 0.02));
/** Connects a → b while `on`; when switched off it waits for the fade, then disconnects (nothing left running). `h` remembers the state. */
function feed(h, a, b, on) {
  clearTimeout(h.off);
  if (on) { if (!h.in) { a.connect(b); h.in = true; } }
  else if (h.in) h.off = setTimeout(() => { try { a.disconnect(b); } catch { /* gone */ } h.in = false; }, 300);
}
/** Drum bus: saturation, then parallel compression. Input → … → out. */
export function buildGlue(ctx, out) {
  const G = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const input = G(1), sDry = G(1), sIn = G(0.6), sh = ctx.createWaveShaper(), sWet = G(0), mid = G(1), pDir = G(1), pIn = G(1), del = ctx.createDelay(0.05), pDry = G(0), comp = ctx.createDynamicsCompressor(), pHp = ctx.createBiquadFilter(), pWet = G(0);
  pHp.type = 'highpass'; pHp.frequency.value = 150; pHp.Q.value = 0.7; // the squashed copy has no deep lows: otherwise every kick would push the hats down
  del.delayTime.value = look(ctx); comp.threshold.value = -26; comp.knee.value = 6; comp.ratio.value = 14; comp.attack.value = 0.004; comp.release.value = 0.09;
  input.connect(sDry); sDry.connect(mid); sIn.connect(sh); sh.connect(sWet); sWet.connect(mid);
  mid.connect(pDir); pDir.connect(out); pIn.connect(del); del.connect(pDry); pDry.connect(out); pIn.connect(pHp); pHp.connect(comp); comp.connect(pWet); pWet.connect(out);
  const s1 = {}, s2 = {}, nodes = [input, sDry, sIn, sh, sWet, mid, pDir, pIn, del, pDry, pHp, comp, pWet];
  const h = { input, nodes, apply(now) {
    const { sat, par } = DR.glue, k = 1 + (sat.amt / 100) * 5, a = par.amt / 100;
    if (sat.on) sh.curve = warm(k, 0);
    feed(s1, input, sIn, sat.on); ramp(sDry.gain, sat.on ? 0 : 1, ctx, now); ramp(sWet.gain, sat.on ? Math.sqrt((Math.tanh(k) / Math.tanh(0.6 * k)) * (Math.tanh(k) / (0.6 * k))) : 0, ctx, now); // level match, half way between keeping the peaks and keeping the quiet parts
    feed(s2, mid, pIn, par.on); ramp(pDir.gain, par.on ? 0 : 1, ctx, now); ramp(pDry.gain, par.on ? 1 - 0.1 * a : 0, ctx, now); ramp(pWet.gain, par.on ? 0.5 * a : 0, ctx, now);
  }, free() { clearTimeout(s1.off); clearTimeout(s2.off); for (const n of nodes) { try { n.disconnect(); } catch { /* gone */ } } } };
  h.apply(true); return h;
}
/** Rumble: kick → long reverb → only the lows → soft clip → low-pass → ducked at every kick → out. */
export function buildRumble(ctx, out, impulse) {
  const G = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; }, F = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const input = G(1), conv = ctx.createConvolver(), sh = ctx.createWaveShaper(), duck = G(1), lev = G(0); conv.buffer = impulse(ctx, 0.9); sh.curve = warm(2.6, 0.4);
  const mono = G(12); mono.channelCount = 1; mono.channelCountMode = 'explicit'; // lows in stereo are weak and unstable: one channel
  [input, conv, F('lowpass', 120, 0.8), F('lowpass', 120, 0.8), mono, sh, F('highpass', 28, 0.7), F('lowpass', 420, 0.6), duck, lev, out].reduce((a, b) => (a.connect(b), b));
  return { input, out: lev, apply() { ramp(lev.gain, DR.rum.on ? (DR.rum.amt / 100) * 0.22 : 0, ctx); }, hit(t) { duck.gain.setTargetAtTime(0.05, t, 0.004); duck.gain.setTargetAtTime(1, t + 0.06, 0.06); } };
}
/** The end of a channel strip of the loops: panner (drums) or ducking gain (bass). Returns the node that goes on, or `vol` itself. */
export function stripTail(ctx, id, vol, strip) {
  if (PAN[id] && ctx.createStereoPanner) { strip.pan = ctx.createStereoPanner(); strip.fix = ctx.createGain(); strip.fix.gain.value = Math.SQRT2; vol.connect(strip.pan); strip.pan.connect(strip.fix); return strip.fix; } // a mono sound panned in the centre loses 3 dB per side: √2 gives them back
  if (id === 'bass') { strip.duck = ctx.createGain(); vol.connect(strip.duck); return strip.duck; }
  return vol;
}
export function applyPan(ctx, set, now) { for (const id in PAN) if (set[id]?.pan) ramp(set[id].pan.pan, DR.glue.wid.on ? (PAN[id] * DR.glue.wid.amt) / 100 : 0, ctx, now); }
export function duckBass(strip, t) {
  const d = DR.glue.duck; if (!d.on || d.amt <= 0 || !strip?.duck) return; const g = strip.duck.gain;
  g.setTargetAtTime(10 ** (-d.amt / 20), t - 0.002, 0.004); g.setTargetAtTime(1, t + 0.05, 0.07);
}
/** Feeds (or stops feeding) the reverb from every strip of a set, and the rumble from its kick. */
export function wireSet(set, mix, rum) {
  for (const id in set) { const s = set[id]; if (s?.send) feed((s.fSend ||= {}), s.vol, s.send, (mix[id]?.send || 0) > 0); }
  if (rum) feed((set.kick.fRum ||= {}), set.kick.vol, rum.input, DR.rum.on);
}

// =================================================================================================================================
/** The three sections of Mix FX. api: { $, NOTES, save, sends(), glue(), pan(), rumble(), reverb(), kick(), root(), hear(), solo() } */
export function initDepth(api) {
  const { $, NOTES } = api, el = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };
  const rows = [];
  /** A row: on/off button (or a plain name), slider, value. get() → [on, value]; set(on, value). */
  function row(box, { name, min = 0, max = 100, step = 1, fmt = (v) => v + ' %', get, set, toggle = true, desc = '' }) {
    const r = el(`<div class="dp-row">${toggle ? `<button class="toggle" aria-pressed="false">${name}</button>` : `<span>${name}</span>`}<input type="range" min="${min}" max="${max}" step="${step}" aria-label="${name}"><output></output>${desc ? `<small>${desc}</small>` : ''}</div>`);
    const b = r.querySelector('button'), i = r.querySelector('input'), o = r.querySelector('output');
    const paint = () => { const [on, v] = get(); i.value = v; o.textContent = toggle && !on ? 'off' : fmt(v); r.classList.toggle('off', !on); b?.setAttribute('aria-pressed', String(on)); };
    b?.addEventListener('click', () => { const [on, v] = get(); set(!on, v); refresh(); api.save(); });
    i.addEventListener('input', () => { set(true, +i.value); refresh(); }); i.addEventListener('change', api.save);
    rows.push(paint); box.append(r);
  }
  const ms = (v) => v + ' ms', sec = (v) => (+v).toFixed(2) + ' s';
  // 1. kick
  const K = DR.kick, kBox = $('#dpKick');
  $('#dpPre').innerHTML = '<span>Kick</span><button data-kp="dry">Dry</button>' + Object.entries(KICKS).map(([k, [n]]) => `<button data-kp="${k}">${n}</button>`).join('');
  $('#dpNote').innerHTML = '<span>Note</span><button data-kn="auto">Follow the key</button>' + [4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2, 3].map((n) => `<button data-kn="${n}">${NOTES[n]}</button>`).join('');
  $('#dpPre').addEventListener('click', (e) => { const b = e.target.closest('[data-kp]'); if (!b) return; const p = b.dataset.kp; if (p === 'dry') K.on = false; else { K.on = true; K.preset = p; Object.assign(K, KICKS[p][1]); } refresh(); api.kick(true); api.save(); });
  $('#dpNote').addEventListener('click', (e) => { const b = e.target.closest('[data-kn]'); if (!b) return; K.note = b.dataset.kn === 'auto' ? 'auto' : +b.dataset.kn; K.on = true; refresh(); api.kick(true); api.save(); });
  const kr = (k, name, min, max, step, fmt, desc) => row(kBox, { name, min, max, step, fmt, toggle: false, desc, get: () => [K.on, K[k]], set: (_, v) => { K.on = true; K[k] = v; const p = KICKS[K.preset]; if (p && p[1][k] !== v) K.preset = 'mine'; api.kick(false); } });
  kr('tail', 'Tail level', 0, 100, 1, undefined, 'How loud the note under the kick is.');
  kr('len', 'Tail length', 120, 1000, 10, ms, 'Short = a full, tight kick; long = an 808. The next kick always cuts it.');
  kr('harm', 'Tail harmonics', 0, 100, 1, undefined, 'A phone cannot play 55 Hz, but it plays 110, 165, 220 Hz … and the ear rebuilds the low note (missing fundamental).');
  kr('att', 'Attack', 0, 100, 1, undefined, 'The first 15 ms: the click that cuts through the mix.');
  row($('#dpRum'), { name: 'Rumble', get: () => [DR.rum.on, DR.rum.amt], set: (on, v) => { DR.rum.on = on; DR.rum.amt = v; api.rumble(); }, desc: 'The reverb of the kick, only its lows, distorted: the rolling floor of techno.' });
  $('#dpHear').addEventListener('click', () => api.hear());
  $('#dpSolo').addEventListener('click', () => { api.solo(); refresh(); });
  // 2. reverb
  for (const [id, name] of REVS) row($('#dpRev'), { name, get: () => [!!DR.rev.on[id], DR.rev.amt[id]], set: (on, v) => { DR.rev.on[id] = on; DR.rev.amt[id] = v; api.sends(); } });
  row($('#dpRoom'), { name: 'Decay (RT60)', min: 0.15, max: 2.5, step: 0.05, fmt: sec, toggle: false, get: () => [true, DR.rev.t], set: (_, v) => { DR.rev.t = v; api.reverb(); }, desc: 'Time for the reverb to fall by 60 dB: 0.3 s a small room, 1.5 s a hall.' });
  row($('#dpRoom'), { name: 'Pre-delay', min: 0, max: 60, step: 1, fmt: ms, toggle: false, get: () => [true, DR.rev.pre], set: (_, v) => { DR.rev.pre = v; api.reverb(); }, desc: 'Silence before the first reflection: 15 ms ≈ a path 5 m longer than the direct sound.' });
  $('#dpRevOff').addEventListener('click', () => { DR.rev.on = {}; api.sends(); refresh(); api.save(); });
  // 3. glue
  for (const [id, [name, , max, unit, desc]] of Object.entries(GLUES)) row($('#dpGlue'), { name, max, fmt: (v) => v + ' ' + unit, desc, get: () => [DR.glue[id].on, DR.glue[id].amt], set: (on, v) => { DR.glue[id].on = on; DR.glue[id].amt = v; if (id === 'wid') api.pan(); else if (id === 'par' || id === 'sat') api.glue(); } });
  function refresh() {
    for (const p of rows) p();
    const press = (sel, attr, v) => document.querySelectorAll(`${sel} [${attr}]`).forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute(attr) === String(v))));
    press('#dpPre', 'data-kp', K.on ? K.preset : 'dry'); press('#dpNote', 'data-kn', K.on ? K.note : '');
    const root = K.note === 'auto' ? api.root() : K.note;
    $('#dpKickChip').textContent = (K.on ? `${K.preset === 'mine' ? 'Mine' : KICKS[K.preset][0]} · ${NOTES[root]} ${tailFreq(root).toFixed(0)} Hz` : 'Dry') + (DR.rum.on ? ' · rumble' : '');
    const on = REVS.filter(([id]) => DR.rev.on[id]).map(([, n]) => n); $('#dpRevChip').textContent = !on.length ? 'off' : (on.length > 3 ? `${on.length} instruments` : on.join(' + ')) + ` · ${DR.rev.t.toFixed(2)} s`;
    const gl = Object.keys(GLUES).filter((k) => DR.glue[k].on); $('#dpGlueChip').textContent = gl.length ? (gl.length > 2 ? `${gl.length} on` : gl.map((k) => GLUES[k][0]).join(' + ')) : 'off';
    $('#dpSolo').setAttribute('aria-pressed', String(api.isSolo()));
  }
  refresh();
  return { refresh, /** factory values for one instrument of the rack ('drums' also resets kick, rumble and glue) */ reset(slot, ids) {
    const f = fresh(); if (slot === 'drums') { Object.assign(DR.kick, f.kick); Object.assign(DR.rum, f.rum); for (const k in f.glue) Object.assign(DR.glue[k], f.glue[k]); }
    for (const [id, , d, strips] of REVS) if (strips.some((s) => ids.includes(s))) { DR.rev.on[id] = false; DR.rev.amt[id] = d; }
    api.sends(); api.glue(); api.pan(); api.rumble(); refresh();
  } };
}
