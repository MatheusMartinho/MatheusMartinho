// Draws every image in the profile README: assets/<name>-dark.svg and assets/<name>-light.svg.
//
//   node .github/scripts/readme.js --fetch   refresh assets/stats.json, then draw
//   node .github/scripts/readme.js           draw from the files already here
//
// Data: assets/oss.json (written by oss-sync.js) and assets/stats.json.
// Zero dependencies. Runs in a GitHub Action with the built-in GITHUB_TOKEN.

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const LOGIN = process.env.GH_LOGIN || "MatheusMartinho";
// GH_PAT (optional) keeps private contributions counted even if the profile ever hides them.
const TOKEN = process.env.GH_PAT || process.env.GITHUB_TOKEN;
const PITCH_URL = "https://bykbcrhrxubcnmyrjmvh.supabase.co/functions/v1/public-stats?v=6";
const STATS = path.join(ROOT, "assets", "stats.json");
const readJson = f => JSON.parse(fs.readFileSync(f, "utf8"));

// ---------- data ----------
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

async function fetchYear() {
  if (!TOKEN) throw new Error("GITHUB_TOKEN missing");
  const query = "query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{contributionCount date}}}}}}";
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json", "User-Agent": "profile-readme" },
    body: JSON.stringify({ query, variables: { login: LOGIN } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`calendar failed: ${res.status} ${JSON.stringify(json.errors || json)}`);
  const cal = json.data.user.contributionsCollection.contributionCalendar;
  const weeks = cal.weeks.map(w => w.contributionDays);
  return {
    total: cal.totalContributions,
    weeks: weeks.map(w => w.reduce((sum, d) => sum + d.contributionCount, 0)),
    // [week index, label] for every week that holds the first day of a month
    months: weeks.flatMap((w, i) => { const d = w.find(x => x.date.endsWith("-01")); return d ? [[i, MONTHS[+d.date.slice(5, 7) - 1]]] : []; }),
  };
}

// The app already publishes its numbers as a card; its label reads "4,058 check-ins, 696 fans, 2,576 predictions".
async function fetchPitch() {
  const res = await fetch(PITCH_URL, { headers: { "User-Agent": "profile-readme" } });
  if (!res.ok) throw new Error(`pitch stats failed: ${res.status}`);
  const card = await res.text();
  const read = word => { const m = card.match(new RegExp(`([\\d,]+) ${word}`)); if (!m) throw new Error(`pitch stats: no ${word}`); return +m[1].replace(/,/g, ""); };
  return { checkins: read("check-ins"), fans: read("fans"), predictions: read("predictions") };
}

async function refresh() {
  const stats = fs.existsSync(STATS) ? readJson(STATS) : {};
  Object.assign(stats, await fetchYear());
  // The app being down should not stop the rest: keep the last numbers.
  try { stats.pitch = await fetchPitch(); } catch (e) { if (!stats.pitch) throw e; console.warn(`${e.message}; keeping the last numbers`); }
  fs.writeFileSync(STATS, JSON.stringify(stats) + "\n");
}

// ---------- drawing helpers ----------
// Colours stay as var(--x) while drawing and become plain hex on write, one file per theme:
// inside an <img>, prefers-color-scheme follows the system and not the theme picked on GitHub.
const THEMES = {
  dark: { pg: "#0d1117", ink: "#f0f3f6", mut: "#9198a1", soft: "#59616b", hair: "#30363d", b1: "#e8eaed", b2: "#7b838d" },
  light: { pg: "#ffffff", ink: "#1f2328", mut: "#59636e", soft: "#a9b1ba", hair: "#d1d9e0", b1: "#f1f3f5", b2: "#aab3bd" },
};
const ink = "var(--ink)", mut = "var(--mut)", hair = "var(--hair)";
const MONO = "'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const SYS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const art = name => "data:image/webp;base64," + fs.readFileSync(path.join(__dirname, "..", "art", `${name}.webp`)).toString("base64");
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const nf = n => n.toLocaleString("en-US");
const svg = (w, h, label, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${body}</svg>`;
const T = (x, y, s, size, fill, o = {}) => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}"${o.f ? ` font-family="${o.f}"` : ''}${o.w ? ` font-weight="${o.w}"` : ''}${o.a ? ` text-anchor="${o.a}"` : ''}${o.ls ? ` letter-spacing="${o.ls}"` : ''}${o.x || ''}>${o.raw ? s : esc(s)}</text>`;

// ---------- the receipt: prints, tears off, prints again. The barcode is Code 39 and really scans ----------
const C39 = { '*': 'nwnnwnwnn', N: 'nnnnwnnww', F: 'nnwnwwnnn', 3: 'wnwwnnnnn' };
function barcode(txt, cx, y, h, n, ink) {
  let x = 0, out = '';
  for (const ch of `*${txt}*`) { [...C39[ch]].forEach((e, i) => { const w = e === 'w' ? n * 2.6 : n; if (i % 2 === 0) out += `<rect x="${x.toFixed(2)}" width="${w.toFixed(2)}" height="${h}"/>`; x += w; }); x += n; }
  return `<g transform="translate(${(cx - x / 2).toFixed(1)} ${y})" fill="${ink}">${out}</g>`;
}
// The printer, its shadow and the paper are my own artwork, the same three pieces as on my site.
// Everything here is measured in pixels of that art and scaled as one group.
const STEPS = [['Greenpeace', 2016], ['Mackenzie', 2018], ['IT support', 2021], ['Canada', 2022], ['Solo builds', 2024], ['Ushuaia', 2025], ['The Pitch', 2026]];
function receipt(id, x, y, k) {
  const W = 423, H = 758, TIP = 7, L = 30, R = W - 30, fs = 18.4, ink = '#2b2024', up = s => String(s).toUpperCase();
  const t = (x, y, s, size, o = {}) => T(x, y, up(s), size, ink, { f: MONO, ls: +(size * .02).toFixed(2), ...o });
  const cut = y => `<path d="M${L} ${y}H${R}" stroke="${ink}" stroke-opacity=".55" stroke-dasharray="4 3"/>`;
  const adv = fs * .62, row = ([name, year], i) => {
    const y = 172 + i * 37.7, s = `${String(i + 1).padStart(2, '0')} ${name}`;
    return t(L, y, s, fs) + t(R, y, year, fs, { a: 'end' }) + `<path d="M${(L + s.length * adv + 9).toFixed(1)} ${y}H${(R - 4 * adv - 9).toFixed(1)}" stroke="${ink}" stroke-opacity=".5" stroke-width="1.4" stroke-dasharray="1.4 2.6"/>`;
  };
  // the paper leaves the slot narrow and opens to its full width: [height, left edge, right edge]
  const edge = [[0, 14, 405], [6, 12.5, 406], [16, 11, 408], [31, 9, 410.5], [46, 7, 412], [76, 5, 415], [106, 3.4, 417], [146, 2.2, 419], [186, 1.4, 420], [346, .8, 421.4], [H + 200, .8, 421.4]];
  const mouth = 'M' + [...edge.map(([y, , r]) => `${r} ${y}`), ...edge.map(([y, l]) => `${l} ${y}`).reverse()].join('L') + 'Z';
  // one tug per line: move, stop for a blink, move again
  const stops = [61, 153, 185, 298, 321, 375, 413, 450, 488, 526, 564, 601, 627, 664, 700, H], CYCLE = 22, DROP = 91;
  const frames = sign => {
    let at = 1, from = TIP, out = `0%,1%{transform:translateY(${sign * (TIP - H)}px);opacity:1}`;
    for (const to of stops) { at += (to - from) / 250 / CYCLE * 100; out += `${at.toFixed(2)}%{transform:translateY(${sign * (to - H)}px)}`; at += .055 / CYCLE * 100; out += `${at.toFixed(2)}%{transform:translateY(${sign * (to - H)}px)}`; from = to; }
    return out;
  };
  const home = sign => `96%{transform:translateY(${sign * (TIP - H)}px);opacity:0}98%,100%{transform:translateY(${sign * (TIP - H)}px);opacity:1}`;
  const still = `${DROP}%{transform:none;opacity:1;animation-timing-function:cubic-bezier(.5,0,.9,.5)}`;
  return `<style>.${id}p,.${id}s,.${id}u{animation:${id}p ${CYCLE}s ease-in-out -6s infinite}.${id}u{animation-name:${id}u}.${id}s{animation-name:${id}s}
@keyframes ${id}p{${frames(1)}${still}94%{transform:translateY(130px);opacity:0}94.01%{transform:translateY(${TIP - H}px);opacity:0}${home(1)}}
@keyframes ${id}s{${frames(1)}${still}92.5%{transform:none;opacity:0}94%{transform:none;opacity:0}94.01%{transform:translateY(${TIP - H}px);opacity:0}${home(1)}}
@keyframes ${id}u{${frames(-1)}${still}94%{transform:none}94.01%{transform:translateY(${H - TIP}px)}100%{transform:translateY(${H - TIP}px);opacity:1}}
@media(prefers-reduced-motion:reduce){.${id}p,.${id}s,.${id}u{animation:none}}</style>
<defs><clipPath id="${id}m"><path d="${mouth}"/></clipPath><clipPath id="${id}w"><rect x="-68" y="0" width="552" height="${H}"/></clipPath>
<linearGradient id="${id}f" gradientUnits="userSpaceOnUse" x2="0" y1="${H - 70}" y2="${H - 4}"><stop stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="${id}e" maskUnits="userSpaceOnUse" x="-68" y="0" width="552" height="${H}"><rect x="-68" width="552" height="${H}" fill="url(#${id}f)"/></mask>
<linearGradient id="${id}g" x2="0" y2="1"><stop stop-color="#18120e" stop-opacity=".62"/><stop offset=".1" stop-color="#18120e" stop-opacity=".16"/><stop offset=".34" stop-color="#18120e" stop-opacity=".05"/><stop offset="1" stop-color="#18120e" stop-opacity="0"/></linearGradient></defs>
<g transform="translate(${x} ${y}) scale(${k})"><image href="${art('printer')}" width="552" height="895" style="filter:drop-shadow(0 16px 20px rgba(0,0,0,.3))"/>
<g transform="translate(68 237)"><g class="${id}s"><g mask="url(#${id}e)"><g class="${id}u"><image href="${art('printer-shadow')}" x="-68" width="552" height="658"/></g></g></g>
<g style="filter:drop-shadow(0 7px 8px rgba(0,0,0,.24))"><g clip-path="url(#${id}m)"><g class="${id}p"><g clip-path="url(#${id}w)"><image href="${art('printer-paper')}" y="${H - 1214}" width="${W}" height="1214"/></g>
${t(W / 2, 79, 'Journey receipt', 24.3, { w: 700, a: 'middle', ls: 1.9 })}${t(W / 2, 106, 'not a tax document', 14.4, { a: 'middle', x: ' opacity=".75"' })}
${cut(131)}${STEPS.map(row).join('')}${cut(437)}
${t(L, 478, 'Total', fs)}${t(L, 514, 'Varejo Consolidado', 30.5, { w: 700, ls: 0 })}${t(L, 546, 'Expo · C# · .NET · Vue', fs)}${cut(573)}
${barcode('NF3', W / 2, 608, 75, 2.6, ink)}${t(W / 2, 713, 'thank you, come again', 15.8, { a: 'middle' })}
</g></g></g><g class="${id}s"><g clip-path="url(#${id}w)"><g class="${id}u"><g clip-path="url(#${id}m)"><rect width="${W}" height="40" fill="url(#${id}g)"/></g></g></g></g></g></g>`;
}

// ---------- off the clock: four small loops ----------
function clock(id, c, gap, w) {
  const h = w, s = w / 4, tile = (i, inner, t, sub) => `<g transform="translate(${i * (w + gap)} 0)"><clipPath id="${id}t${i}"><rect width="${w}" height="${h}" rx="${c.r}"/></clipPath><g clip-path="url(#${id}t${i})">${inner}</g>${c.line ? `<rect x=".75" y=".75" width="${w - 1.5}" height="${h - 1.5}" rx="${c.r}" fill="none" stroke="${c.line}" stroke-width="1.5"/>` : ''}${T(2, h + 34, t, 21, c.text, { w: 700 })}${T(2, h + 59, sub, 16, c.mute)}</g>`;
  let sq = ''; for (let r = 0; r < 4; r++) for (let f = 0; f < 4; f++) sq += `<rect x="${f * s}" y="${r * s}" width="${s + .5}" height="${s + .5}" fill="${(r + f) % 2 ? c.b2 : c.b1}"/>`;
  const knight = `<path d="M22 45h22v-4c0-3-2-5-2-9 0-12-5-20-17-22l-2-5-4 6c-6 4-9 10-12 17-1 3 1 6 4 6l4-1 7-4c1 4-1 7-4 10-2 2-3 4-3 6z" fill="${c.knight}" stroke="${c.kedge}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="20" cy="18" r="1.7" fill="${c.kedge}"/>`;
  const k = s / 52;
  const chess = `${sq}<rect x="${s}" y="${s}" width="${s}" height="${s}" fill="${c.acc}" opacity=".9"/><g class="${id}n" transform-origin="0 0"><g transform="translate(${2 * s} ${3 * s}) scale(${k})">${knight}</g></g>`;
  const u = w / 200, wave = (y, amp, L) => { let d = `M${-2 * L} ${y}`; for (let x = -2 * L; x < w + 2 * L; x += L) d += `q${L / 4} ${-amp} ${L / 2} 0t${L / 2} 0`; return d + `V${h + 20}H${-2 * L}Z`; };
  const sail = `<rect width="${w}" height="${h}" fill="${c.air}"/><path class="${id}v2" d="${wave(h * .67, 9 * u, 66 * u)}" fill="${c.sea1}"/><g class="${id}b"><g transform="scale(${u})"><path d="M100 132V34" stroke="${c.hull}" stroke-width="3.4" stroke-linecap="round"/><path d="M105 38Q142 78 150 122H105Z" fill="${c.sail}"/><path d="M95 50Q72 88 56 122H95Z" fill="${c.jib}"/><path d="M46 131H156Q150 156 128 156H72Q54 154 46 131Z" fill="${c.hull}"/></g></g><path class="${id}v1" d="${wave(h * .77, 10 * u, 80 * u)}" fill="${c.sea2}"/>`;
  const lane = (o) => `<rect x="${w * .27 - o}" y="${h * .13 - o}" width="${w * .46 + 2 * o}" height="${h * .74 + 2 * o}" rx="${w * .23 + o}"`;
  const run = `<rect width="${w}" height="${h}" fill="${c.track}"/><g fill="none" stroke="${c.lane}" stroke-width="1.6">${[0, 11, 22].map(o => lane(o) + '/>').join('')}</g>${lane(5.5)} fill="none" stroke="${c.runner}" stroke-width="8" stroke-linecap="round" pathLength="1000" stroke-dasharray="120 880" class="${id}r"/>${T(w / 2, h / 2 + 2, '5K', 34, c.tnum, { w: 800, a: 'middle' })}${T(w / 2, h / 2 + 24, '12½ laps', 14, c.tnum, { a: 'middle' })}`;
  const m = `<rect width="${w}" height="${h}" fill="${c.sky}"/><circle cx="${w * .7}" cy="${h * .3}" r="${w * .085}" fill="${c.sun}"/><path d="M0 ${h * .66}L${w * .2} ${h * .4}L${w * .34} ${h * .55}L${w * .55} ${h * .26}L${w * .8} ${h * .56}L${w * .9} ${h * .47}L${w} ${h * .58}V${h}H0Z" fill="${c.m1}"/><path d="M${w * .55} ${h * .26}l${w * .095} ${h * .114}l-${w * .05} ${h * .012}l-${w * .04} -${h * .03}l-${w * .05} ${h * .045}l-${w * .045} -${h * .02}Z" fill="${c.snow}"/><path d="M0 ${h * .74}Q${w * .3} ${h * .62} ${w * .6} ${h * .72}T${w} ${h * .69}V${h}H0Z" fill="${c.m2}"/>`;
  const vf = `<g fill="none" stroke="${c.vf}" stroke-width="2.4" stroke-linecap="round">${[[.14, .14, 1, 1], [.86, .14, -1, 1], [.14, .86, 1, -1], [.86, .86, -1, -1]].map(([x, y, a, b]) => `<path d="M${x * w} ${y * h + b * 20}V${y * h}H${x * w + a * 20}"/>`).join('')}</g><rect class="${id}f" width="${w}" height="${h}" fill="#fff" opacity="0"/>`;
  return `<style>
.${id}n{animation:${id}n 7s cubic-bezier(.6,0,.2,1) infinite}@keyframes ${id}n{0%,14%{transform:none}28%{transform:translate(0,-${2 * s}px)}38%,82%{transform:translate(-${s}px,-${2 * s}px)}96%,100%{transform:none}}
.${id}b{transform-origin:${w / 2}px ${h * .78}px;animation:${id}b 4.6s ease-in-out infinite}@keyframes ${id}b{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg) translateY(-3px)}}
.${id}v1{animation:${id}v1 5s linear infinite}@keyframes ${id}v1{to{transform:translateX(${80 * u}px)}}.${id}v2{animation:${id}v2 7s linear infinite}@keyframes ${id}v2{to{transform:translateX(${-66 * u}px)}}
.${id}r{animation:${id}r 6s linear infinite}@keyframes ${id}r{to{stroke-dashoffset:-1000}}
.${id}f{animation:${id}f 8s infinite}@keyframes ${id}f{0%,60%{opacity:0}61%{opacity:.95}66%,100%{opacity:0}}
@media(prefers-reduced-motion:reduce){.${id}n,.${id}b,.${id}v1,.${id}v2,.${id}r,.${id}f{animation:none}}</style>` +
    tile(0, chess, 'Chess', 'I open with the knight') + tile(1, sail, 'Sailing', 'When there is wind') + tile(2, run, 'Long runs', 'Around São Paulo') + tile(3, m + vf, 'Photography', 'Jasper, −30 °C');
}

// ---------- the road: a hiker walks, the trail lights up behind, and he is still on the way to Vienna ----------
const STOPS = ['São Paulo', 'Vancouver', 'Jasper', 'Puerto Varas', 'Ushuaia', 'Vienna'];
function route(id, c, x, y, w) {
  const p = w / 5, CYCLE = .96, STRIDE = 37, v = STRIDE / CYCLE, end = 4.72 * p, walk = end / v, T0 = walk + 1.6, pc = s => (s / T0 * 100).toFixed(2) + '%', A0 = `${T0.toFixed(2)}s linear -${(1.32 * p / v).toFixed(2)}s infinite`;
  const reach = i => i * p / v, lamp = i => i === 0 ? '' : `.${id}s${i}{animation:${id}s${i} ${A0}}@keyframes ${id}s${i}{0%,${pc(reach(i) - .25)}{opacity:.38}${pc(reach(i) + .15)},${pc(T0 - .7)}{opacity:1}100%{opacity:.38}}`;
  // One leg: thigh and shin rotate. The standing leg stays straight, the returning one bends.
  const leg = (k, color) => `<g class="${id}c${k}"><path d="M0 0V11" stroke="${color}" stroke-width="5.400" stroke-linecap="round"/><g transform="translate(0 11)"><g class="${id}j${k}"><path d="M0 0V10.500M0 10.500H3.400" fill="none" stroke="${color}" stroke-width="4.600" stroke-linecap="round" stroke-linejoin="round"/></g></g></g>`;
  return `<style>
.${id}m{animation:${id}m ${A0}}@keyframes ${id}m{0%{transform:translateX(0);opacity:0}${pc(.5)}{opacity:1}${pc(walk - .9)}{opacity:1}${pc(walk)},100%{transform:translateX(${end.toFixed(1)}px);opacity:0}}
.${id}t{stroke-dasharray:${(4 * p).toFixed(1)};animation:${id}t ${A0}}@keyframes ${id}t{0%{stroke-dashoffset:${(4 * p).toFixed(1)};opacity:1}${pc(4 * p / v)},${pc(T0 - .7)}{stroke-dashoffset:0;opacity:1}100%{stroke-dashoffset:0;opacity:0}}
${[1, 2, 3, 4].map(lamp).join('')}
.${id}c1,.${id}c2{animation:${id}c ${CYCLE}s linear infinite}.${id}j1,.${id}j2{animation:${id}j ${CYCLE}s linear infinite}.${id}c2,.${id}j2{animation-delay:-${CYCLE / 2}s}
@keyframes ${id}c{0%{transform:rotate(-25deg)}50%{transform:rotate(23deg)}62%{transform:rotate(16deg)}84%{transform:rotate(-26deg)}100%{transform:rotate(-25deg)}}
@keyframes ${id}j{0%{transform:rotate(3deg)}14%{transform:rotate(9deg)}36%{transform:rotate(4deg)}50%{transform:rotate(22deg)}68%{transform:rotate(58deg)}88%{transform:rotate(14deg)}100%{transform:rotate(3deg)}}
.${id}b{animation:${id}b ${CYCLE / 2}s ease-in-out infinite}@keyframes ${id}b{0%,100%{transform:translateY(1.300px)}50%{transform:translateY(-.500px)}}
.${id}a{animation:${id}a ${CYCLE}s ease-in-out infinite}@keyframes ${id}a{0%,100%{transform:rotate(16deg)}50%{transform:rotate(-20deg)}}
@media(prefers-reduced-motion:reduce){[class^="${id}"]{animation:none!important}.${id}m{transform:translateX(${(4 * p).toFixed(1)}px)}.${id}t{stroke-dashoffset:0}}</style>
<g transform="translate(${x} ${y})"><path d="M0 0H${4 * p}" stroke="${c.line}" stroke-width="3" opacity=".28"/><path d="M${4 * p + 12} 0H${5 * p - 8}" stroke="${c.line}" stroke-width="3" stroke-dasharray="1 9" stroke-linecap="round" opacity=".6"/><path class="${id}t" d="M0 0H${4 * p}" stroke="${c.trail}" stroke-width="4"/>
${STOPS.map((n, i) => `<circle cx="${i * p}" r="7.500" fill="${c.bg}"/><g${i && i < 5 ? ` class="${id}s${i}"` : ''}><circle cx="${i * p}" r="6" fill="${i === 5 ? 'none' : c.trail}" stroke="${i === 5 ? c.line : c.trail}" stroke-width="3"/></g>${T((i * p).toFixed(1), 38, n + (c.tail || ''), 18.5, c.text, { a: i === 0 ? 'start' : i === 5 ? 'end' : 'middle', w: 600, x: i === 0 ? ' dx="-8"' : i === 5 ? ' dx="8"' : '' })}`).join('')}
<g class="${id}m"><g transform="translate(0 -3.4) scale(${c.z || 1.12})"><g class="${id}b">
<g transform="translate(-1 -21.500)">${leg(2, c.far)}</g>
<g transform="rotate(9 -1 -22)"><rect x="-17" y="-43" width="13.500" height="22" rx="4.500" fill="${c.pack}"/><rect x="-18.500" y="-48.500" width="16" height="6.500" rx="3.200" fill="${c.mat}"/><path d="M-16 -32.500H-6" stroke="${c.strap}" stroke-width="1.800" stroke-linecap="round"/><path d="M-1 -38V-22" stroke="${c.body}" stroke-width="9" stroke-linecap="round"/><path d="M-4.500 -41Q3.500 -39 2 -30Q0 -26 -4.500 -25" fill="none" stroke="${c.pack}" stroke-width="2"/><circle cx="1" cy="-50.500" r="5.400" fill="${c.body}"/><path d="M-4.700 -52.200Q-3 -57.500 2 -56.800Q6.400 -56 6.600 -52.200L11 -51.600" fill="${c.mat}" stroke="${c.mat}" stroke-width="1.400" stroke-linejoin="round" stroke-linecap="round"/></g>
<g transform="translate(-1 -21.500)">${leg(1, c.body)}</g>
<g transform="translate(4 -36.500)"><g class="${id}a"><path d="M0 0L5 8.500L12.500 5.500" fill="none" stroke="${c.arm}" stroke-width="3.800" stroke-linecap="round" stroke-linejoin="round"/><path d="M12.200 1.500L15.500 34" stroke="${c.pole}" stroke-width="1.800" stroke-linecap="round"/></g></g>
</g></g></g></g>`;
}

const phone = (id, n, x, y, w, rot = 0, edge = '#3b3b40') => { const h = w * 2.1737, r = w * .13, b = w * .034; return `<g transform="translate(${x} ${y}) rotate(${rot} ${w / 2} ${h / 2})"><rect x="${-b}" y="${-b}" width="${w + 2 * b}" height="${h + 2 * b}" rx="${r + b}" fill="#08080a" stroke="${edge}" stroke-width="1.6"/><clipPath id="${id}"><rect width="${w}" height="${h}" rx="${r}"/></clipPath><image href="${art(n)}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/></g>`; };

// ---------- the images ----------
const images = {
  hero() {
    return svg(880, 420, 'Matheus Martinho. I take ideas off the page.', `<style>.bh{transform-origin:440px 108px;animation:bh 9s ease-in-out infinite}@keyframes bh{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(7deg)}}@media(prefers-reduced-motion:reduce){.bh{animation:none}}</style>
<g class="bh"><image href="${art('sticker')}" x="352" y="20" width="176" height="176"/></g><g font-family="${SYS}">${T(440, 306, 'Matheus Martinho', 92, ink, { w: 700, a: 'middle', ls: -4.2 })}${T(440, 366, 'I take ideas off the page.', 34, mut, { w: 500, a: 'middle', ls: -.6 })}</g>`);
  },
  work() {
    return svg(880, 510, 'A receipt coming out of a printer, one line per step of my journey: Greenpeace 2016, Mackenzie 2018, IT support 2021, Canada 2022, solo builds 2024, Ushuaia 2025, The Pitch 2026. Total: Varejo Consolidado, contract software engineer since October 2026. Expo, C#, .NET and Vue.', `${receipt('br', 48, 10, .48)}<g font-family="${SYS}">${T(404, 214, 'Varejo', 62, ink, { w: 700, ls: -2.4 })}${T(404, 278, 'Consolidado', 62, ink, { w: 700, ls: -2.4 })}${T(406, 332, 'Contract software engineer,', 25, mut)}${T(406, 366, 'since October 2026.', 25, mut)}</g>`);
  },
  stack() {
    const g = [['Every day', ['C#, .NET, Vue,', 'TypeScript, React Native']], ['Also', ['Node, Expo,', 'PostgreSQL, Supabase']], ['Copilot', ['Claude']]];
    let y = 0, o = ''; for (const [l, ls] of g) { o += `<path d="M0 ${y + 1}H880" stroke="${hair}" stroke-width="1.5"/>${T(0, y + 66, l, 24, mut)}`; ls.forEach((t, i) => o += T(232, y + 70 + i * 60, t, 52, ink, { w: 700, ls: -1.8 })); y += ls.length * 60 + 44; }
    return svg(880, y, 'Every day: C#, .NET, Vue, TypeScript, React Native. Also: Node, Expo, PostgreSQL, Supabase. Copilot: Claude.', `<g font-family="${SYS}">${o}</g>`);
  },
  clock() { return svg(880, 270, 'Off the clock: chess, sailing, long runs, photography', `<g font-family="${SYS}">${clock('bk', { r: 26, text: ink, mute: mut, b1: 'var(--b1)', b2: 'var(--b2)', acc: '#caf438', knight: '#111', kedge: '#fff', air: '#f6d58b', sea1: '#3f86b8', sea2: '#1f5c8c', sail: '#fff', jib: '#e8553a', hull: '#1b2430', track: '#d2553a', lane: '#ffe9df', runner: '#fff', tnum: '#fff', sky: '#bcd7ea', sun: '#fff', m1: '#5c7f97', snow: '#fff', m2: '#24394a', vf: '#fff', line: hair }, 24, 202)}</g>`); },
  oss() {
    const uniq = l => [...new Set(l.map(p => p.org))], m = uniq(merged), op = uniq(open).filter(o => !m.includes(o));
    const L = [], cw = s => [...s].reduce((a, c) => a + ('il,.I '.includes(c) ? .29 : 'mwMW'.includes(c) ? .86 : /[A-Z]/.test(c) ? .68 : .55), 0) * 45; let cur = [], w = 0;
    [...m.map(n => [n, 1]), ...op.map(n => [n, 0])].forEach(([n, on], i, a) => { const t = n + (i < a.length - 1 ? ',' : '.'), ww = cw(t + ' '); if (w + ww > 872) { L.push(cur); cur = []; w = 0; } cur.push([t, on]); w += ww; }); L.push(cur);
    const h = 62 + L.length * 62;
    return svg(880, h, `Merged in ${m.join(', ')}. In review in ${op.join(', ')}.`, `<g font-family="${SYS}"><circle cx="9" cy="20" r="8" fill="${ink}"/>${T(27, 28, `${merged.length} pull requests merged`, 23, ink, { w: 600 })}<circle cx="329" cy="20" r="6.9" fill="none" stroke="${mut}" stroke-width="2.2"/>${T(347, 28, `${open.length} waiting for review`, 23, mut)}${L.map((l, i) => `<text x="-2" y="${102 + i * 62}" font-size="50" font-weight="700" letter-spacing="-1.8">${l.map(([t, on]) => `<tspan fill="${on ? ink : 'var(--soft)'}">${esc(t)} </tspan>`).join('')}</text>`).join('')}</g>`);
  },
  year() {
    const { weeks, months } = stats, max = Math.max(...weeks), bw = 880 / weeks.length;
    return svg(880, 330, `${nf(stats.total)} contributions in the last twelve months`, `<g font-family="${SYS}"><text x="-3" y="66" font-size="82" font-weight="700" letter-spacing="-3.6" fill="${ink}">${nf(stats.total)}<tspan dx="22" font-size="25" font-weight="400" letter-spacing="0" fill="${mut}">contributions, week by week</tspan></text>
${weeks.map((n, i) => { const h = Math.max(4, n / max * 176); return `<rect x="${(i * bw + 1.6).toFixed(1)}" y="${(286 - h).toFixed(1)}" width="${(bw - 5).toFixed(1)}" height="${h.toFixed(1)}" rx="5" fill="${n === max ? '#a5cc1a' : n ? ink : hair}"/>`; }).join('')}${months.map(([i, m]) => T((i * bw).toFixed(1), 318, m, 17, mut)).join('')}</g>`);
  },
  pitch() {
    const n = (x, v, l) => T(x, 610, nf(v), 52, ink, { w: 700, a: 'middle', ls: -2 }) + T(x, 642, l, 21, mut, { a: 'middle' });
    return svg(880, 662, `The Pitch, my football app, live on the App Store and Google Play: ${nf(stats.pitch.checkins)} stadium check-ins, ${nf(stats.pitch.fans)} fans, ${nf(stats.pitch.predictions)} predictions`, `<defs><linearGradient id="bpg" x2="0" y2="1"><stop offset=".72" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="bpm"><rect width="880" height="540" fill="url(#bpg)"/></mask></defs><g font-family="${SYS}">${T(440, 66, 'The Pitch', 72, ink, { w: 700, a: 'middle', ls: -3 })}${T(440, 112, 'My football app. Live on both stores.', 27, mut, { a: 'middle' })}</g>
<g mask="url(#bpm)">${phone('bp1', 'app-matches', 172, 208, 168)}${phone('bp3', 'app-duel', 540, 208, 168)}${phone('bp2', 'app-checkins', 338, 156, 204)}</g><g font-family="${SYS}">${n(160, stats.pitch.checkins, 'stadium check-ins')}${n(440, stats.pitch.fans, 'fans')}${n(720, stats.pitch.predictions, 'predictions')}</g>`);
  },
  road() {
    return svg(880, 464, 'Three years in Canada, then a backpack: São Paulo, Vancouver, Jasper, Puerto Varas, Ushuaia, and next Vienna', `<defs><linearGradient id="brg" x2="0" y2="1"><stop offset=".6" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="brm"><rect y="120" width="880" height="214" fill="url(#brg)"/></mask></defs><g font-family="${SYS}">${T(-2, 54, 'Three years in Canada,', 58, ink, { w: 700, ls: -2.3 })}${T(-2, 116, 'then a backpack.', 58, ink, { w: 700, ls: -2.3 })}</g><image href="${art('mountains')}" x="0" y="128" width="880" height="207" mask="url(#brm)"/><g font-family="${SYS}">${route('br2', { line: ink, trail: '#8fc31f', bg: 'var(--pg)', text: ink, body: ink, arm: mut, far: mut, pole: mut, mat: '#e8553a', pack: '#a5d422', strap: '#1b2430' }, 22, 412, 838)}</g>`);
  },
  // textLength pins the width, so the arrow sits right after the word in any system font.
  link(label, width) {
    return svg(width + 34, 60, label, `<g font-family="${SYS}">${T(0, 40, label, 34, ink, { w: 700, ls: -1, x: ` textLength="${width}" lengthAdjust="spacingAndGlyphs"` })}<path d="M${width + 13} 36l13 -13m-10 0h10v10" fill="none" stroke="${mut}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>`);
  },
};

// ---------- write ----------
const oss = readJson(path.join(ROOT, "assets", "oss.json"));
const merged = oss.filter(p => p.status === "merged"), open = oss.filter(p => p.status === "open");
let stats;

(async () => {
  if (process.argv.includes("--fetch")) await refresh();
  stats = readJson(STATS);
  const files = {
    hero: images.hero(), work: images.work(), pitch: images.pitch(), stack: images.stack(), road: images.road(), clock: images.clock(), oss: images.oss(), year: images.year(),
    "link-app-store": images.link("App Store", 139), "link-google-play": images.link("Google Play", 164),
    "link-email": images.link("Email", 82), "link-linkedin": images.link("LinkedIn", 128), "link-instagram": images.link("Instagram", 142), "link-site": images.link("Site", 51),
  };
  for (const [name, image] of Object.entries(files))
    for (const [theme, colors] of Object.entries(THEMES))
      fs.writeFileSync(path.join(ROOT, "assets", `${name}-${theme}.svg`), image.replace(/var\(--(\w+)\)/g, (_, key) => colors[key]) + "\n");
  console.log(`drew ${Object.keys(files).length} images: ${nf(stats.total)} contributions, ${merged.length} merged, ${open.length} open, ${nf(stats.pitch.checkins)} check-ins`);
})().catch(e => { console.error(e); process.exit(1); });
