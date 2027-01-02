// Draws every image in the profile README: assets/<name>.svg.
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
// The README is one wine-coloured poster cut into slices, so it can carry links. Every slice shares the
// same flat background and sits flush against the next one. Same colours, type and objects as matheusmartinho.dev.
const W = 880, BG = "#40222d", CREAM = "#ede0cc", SOFT = "#d9c8b4", MIST = "#a9bcc0", LIME = "#caf438", ORANGE = "#f2552e";
const MONO = "'SF Mono','JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const SANS = "Sora,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const ART = path.join(__dirname, "..", "art");
const b64 = file => fs.readFileSync(path.join(ART, file)).toString("base64");
const art = name => "data:image/webp;base64," + b64(`${name}.webp`);
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const nf = n => n.toLocaleString("en-US");
const FONT = `@font-face{font-family:Sora;font-weight:100 800;src:url(data:font/woff2;base64,${b64("sora.woff2")}) format("woff2")}`;
// round: which end of the poster this slice is, if any
const slice = (h, label, body, { round = "", w = W } = {}) => {
  const r = 26, top = round === "top" ? `M0 ${r}A${r} ${r} 0 0 1 ${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}` : `M0 0H${w}`;
  const end = { bottom: `V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}Z`, left: `V${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}Z`, right: `V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H0Z` }[round] || `V${h}H0Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(label)}"><style>${FONT}@media(prefers-reduced-motion:reduce){*{animation:none!important}}</style><path d="${top}${end}" fill="${BG}"/><g font-family="${SANS}">${body}</g></svg>`;
};
const T = (x, y, s, size, fill, o = {}) => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}"${o.f ? ` font-family="${o.f}"` : ''}${o.w ? ` font-weight="${o.w}"` : ''}${o.a ? ` text-anchor="${o.a}"` : ''}${o.ls ? ` letter-spacing="${o.ls}"` : ''}${o.x || ''}>${esc(s)}</text>`;
const lines = (x, y, step, list, size, fill, o) => list.map((s, i) => T(x, y + i * step, s, size, fill, o)).join("");
const PAD = 56;
const title = (n, s, y = 96) => T(PAD, y, n, 27, LIME, { f: MONO }) + T(PAD + 62, y, s, 42, CREAM, { w: 700, ls: -1 });

// Plays a list of drawings one after the other, each on screen for `sec` seconds. Without motion, the first one stays.
// Words use `turns`: one leaves before the next arrives, so two lines never overlap.
function reel(id, items, sec, fade = .7, turns = false) {
  const n = items.length, all = n * sec, p = s => (s / all * 100).toFixed(2) + "%";
  return `<style>.${id}{opacity:0;animation:${id} ${all}s linear infinite}.${id}:first-child{opacity:1}@keyframes ${id}{0%{opacity:0}${p(fade)},${p(turns ? sec - fade : sec)}{opacity:1}${p(turns ? sec : sec + fade)},100%{opacity:0}}</style><g>${items.map((x, i) => `<g class="${id}" style="animation-delay:${(i * sec - all - fade).toFixed(2)}s">${x}</g>`).join("")}</g>`;
}

// ---------- the receipt: prints, tears off, prints again. The barcode is Code 39 and really scans ----------
const C39 = { '*': 'nwnnwnwnn', N: 'nnnnwnnww', F: 'nnwnwwnnn', 3: 'wnwwnnnnn' };
function barcode(txt, cx, y, h, n, ink) {
  let x = 0, out = '';
  for (const ch of `*${txt}*`) { [...C39[ch]].forEach((e, i) => { const w = e === 'w' ? n * 2.6 : n; if (i % 2 === 0) out += `<rect x="${x.toFixed(2)}" width="${w.toFixed(2)}" height="${h}"/>`; x += w; }); x += n; }
  return `<g transform="translate(${(cx - x / 2).toFixed(1)} ${y})" fill="${ink}">${out}</g>`;
}
// The printer, its shadow and the paper are my own artwork, the same three pieces as on my site.
// Everything here is measured in pixels of that art and scaled as one group.
const STEPS = [['Greenpeace', 2016], ['Mackenzie', 2019], ['IT support', 2021], ['Canada', 2022], ['Solo builds', 2024], ['Ushuaia', 2025], ['The Pitch', 2026]];
function receipt(id, x, y, k) {
  const W = 423, H = 758, TIP = 7, L = 30, R = W - 30, fs = 23.5, ink = '#2b2024', up = s => String(s).toUpperCase();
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
${t(W / 2, 79, 'Journey receipt', 30, { w: 700, a: 'middle', ls: 1.9 })}${t(W / 2, 106, 'not a tax document', 18.5, { a: 'middle', x: ' opacity=".75"' })}
${cut(131)}${STEPS.map(row).join('')}${cut(437)}
${t(L, 473, 'Total', fs)}${t(L, 511, 'Varejo Consolidado', 33, { w: 700, ls: 0 })}${t(L, 547, 'Expo · C# · .NET · Vue', fs)}${cut(573)}
${barcode('NF3', W / 2, 608, 75, 2.6, ink)}${t(W / 2, 713, 'thank you, come again', 20.5, { a: 'middle' })}
</g></g></g><g class="${id}s"><g clip-path="url(#${id}w)"><g class="${id}u"><g clip-path="url(#${id}m)"><rect width="${W}" height="40" fill="url(#${id}g)"/></g></g></g></g></g></g>`;
}

// ---------- the slices ----------
const phone = (id, n, x, y, w, edge = '#6d4a55') => { const h = w * 2.1737, r = w * .13, b = w * .034; return `<g transform="translate(${x} ${y})"><rect x="${-b}" y="${-b}" width="${w + 2 * b}" height="${h + 2 * b}" rx="${r + b}" fill="#08080a" stroke="${edge}" stroke-width="1.6"/><clipPath id="${id}"><rect width="${w}" height="${h}" rx="${r}"/></clipPath><image href="${art(n)}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/></g>`; };

// The book spreads, photographed from the 3D pop-up book on the site. [file, year, caption]
const BOOK = [[0, '', 'Every page pops up'], [1, 2016, 'First job, at Greenpeace'], [2, 2019, 'Computer Science at Mackenzie'], [3, 2021, 'IT support'], [4, 2022, 'Vancouver, then the Rockies'], [5, 2024, 'Three builds of my own'], [6, 2025, 'Puerto Varas, then down to Ushuaia'], [8, 2026, 'Contractor at Varejo Consolidado']];
// One record per project that merged a pull request, with the sleeve I made for it.
const RECORDS = { 'Kodus': 'kodus', 'Evolution API': 'evolution', 'Storyblok': 'storyblok', 'Open Food Facts': 'openfood', 'Backstage': 'backstage', 'Excalidraw': 'excalidraw', 'VTEX': 'vtex', 'Dynatrace': 'dynatrace', 'Anthropic': 'anthropic', 'Apple': 'swift', 'Nature Conservancy': 'animl' };

const images = {
  hero() {
    const fx = 536, fw = 288, fh = fw * 637 / 464, face = (n, i) => `<g${i ? ` class="ey e${i}"` : ''}><image href="${art('face-' + n)}" x="${fx + fw * .3755}" y="${84 + fh * .3145}" width="${fw * .246}" height="${fh * .252}" preserveAspectRatio="none"/></g>`;
    return slice(736, "Hi! I'm Matheus Moura Martinho and I take ideas off the page.", `<style>.st{transform-origin:110px 104px;animation:st 9s ease-in-out infinite}@keyframes st{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(8deg)}}
.ey{opacity:0;animation:12s step-end infinite}.e1{animation-name:e1}.e2{animation-name:e2}.e3{animation-name:e3}@keyframes e1{0%{opacity:0}22%{opacity:1}36%{opacity:0}}@keyframes e2{0%{opacity:0}36%{opacity:1}52%{opacity:0}}@keyframes e3{0%{opacity:0}78%{opacity:1}90%{opacity:0}}</style>
<g class="st"><image href="${art('sticker')}" x="48" y="42" width="124" height="124"/></g>
<g transform="rotate(-2 680 280)" style="filter:drop-shadow(0 20px 18px rgba(15,4,9,.5))"><image href="${art('frame')}" x="${fx}" y="84" width="${fw}" height="${fh}" preserveAspectRatio="none"/>${face('frente', 0)}${face('esquerda', 1)}${face('direita', 2)}${face('baixo', 3)}</g>
${T(PAD, 232, "Hi! I'm", 26, LIME, { f: MONO })}${lines(PAD - 3, 298, 64, ['MATHEUS', 'MOURA', 'MARTINHO.'], 62, CREAM, { w: 700, ls: -1.6 })}${lines(PAD - 1, 484, 46, ['and I take ideas', 'off the page.'], 38, MIST, { w: 600, ls: -.8 })}
${lines(PAD, 606, 42, ["Software engineer in São Paulo. I like owning the whole", "thing: the design, the app, the API, the database and", "the support reply at 2am."], 27, SOFT)}`, { round: "top" });
  },
  work() {
    return slice(500, 'A receipt coming out of a printer, one line per step of my journey. Total: Varejo Consolidado, contract software engineer since October 2026.', `${receipt('br', 66, 44, .46)}${T(404, 150, 'Right now', 26, LIME, { f: MONO })}${lines(401, 218, 62, ['Varejo', 'Consolidado'], 62, CREAM, { w: 700, ls: -2 })}${lines(404, 336, 40, ['Contract software engineer,', 'since October 2026. Expo up', 'front, C# and .NET behind it.'], 27, SOFT)}`);
  },
  journey() {
    const h = W * 1440 / 2420;
    return slice(760, 'My journey as a pop-up book, 2016 to today: Greenpeace, Mackenzie, IT support, Canada, solo builds, Patagonia, Varejo Consolidado.', `${title('01.', 'My journey')}${reel('bk', BOOK.map(([n]) => `<image href="${art('book-' + n)}" y="130" width="${W}" height="${h.toFixed(1)}"/>`), 4)}${reel('bt', BOOK.map(([, year, text]) => `<text x="440" y="712" text-anchor="middle" font-size="27" fill="${SOFT}">${year ? `<tspan fill="${LIME}" font-family="${MONO}">${year}</tspan><tspan dx="16">${esc(text)}</tspan>` : esc(text)}</text>`), 4, .25, true)}`);
  },
  pitch() {
    const p = stats.pitch, n = (x, v, l) => T(x, 730, nf(v), 58, LIME, { w: 700, a: 'middle', ls: -2 }) + T(x, 772, l, 26, SOFT, { a: 'middle' });
    return slice(810, `The Pitch, my football app, live on the App Store and Google Play: ${nf(p.checkins)} stadium check-ins, ${nf(p.fans)} fans, ${nf(p.predictions)} predictions`, `${title('02.', 'The Pitch')}${lines(PAD, 148, 40, ['A passport for football fans. I took it from an empty repo', 'to both app stores on my own, in three and a half months.'], 27, SOFT)}
<defs><linearGradient id="pg" x2="0" y2="1"><stop offset=".8" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="pm"><rect width="880" height="660" fill="url(#pg)"/></mask></defs><g mask="url(#pm)">${phone('p1', 'app-matches', 158, 290, 176)}${phone('p3', 'app-duel', 546, 290, 176)}${phone('p2', 'app-checkins', 332, 240, 216)}</g>
${n(168, p.checkins, 'stadium check-ins')}${n(450, p.fans, 'fans')}${n(712, p.predictions, 'predictions')}`);
  },
  stack() {
    return slice(566, 'Two hands hold a letter: what do I use every day? C# and .NET, Expo and React Native, TypeScript, Vue and Node, Claude. I also speak Next.js, Supabase, Tailwind, Python, PostgreSQL, Vercel, Git, Cursor and Jupyter.', `<style>.lt{transform-origin:440px 283px;animation:lt 7s ease-in-out infinite}@keyframes lt{0%,100%{transform:rotate(-.7deg)}50%{transform:rotate(.8deg) translateY(-4px)}}</style><g class="lt"><image href="${art('letter')}" x="-20" y="-10" width="920" height="584" preserveAspectRatio="xMidYMid slice"/></g>`);
  },
  oss() {
    const orgs = [...new Set(merged.map(p => p.org))].filter(o => RECORDS[o]), k = 600 / 660.8, dx = -18, dy = 196, cx = dx + 273 * k, cy = dy + 257 * k, r = 199 * k;
    const count = o => { const n = merged.filter(p => p.org === o).length; return `${n} PR${n > 1 ? 's' : ''} merged`; };
    return slice(700, `Open source: ${merged.length} pull requests merged, ${open.length} in review. Merged in ${[...new Set(merged.map(p => p.org))].join(', ')}.`, `${title('03.', 'Open source')}${lines(PAD, 148, 40, ["Problems I solved in other people's code.", ], 27, SOFT)}
<style>.sp{transform-origin:${cx.toFixed(1)}px ${cy.toFixed(1)}px;animation:sp 4.5s linear infinite}@keyframes sp{to{transform:rotate(360deg)}}</style>
<image href="${art('deck')}" x="${dx}" y="${dy}" width="600" height="${(532.9 * k).toFixed(1)}"/>
${reel('dc', orgs.map(o => `<g class="sp"><image href="${art(`records/${RECORDS[o]}-disc`)}" x="${(cx - r).toFixed(1)}" y="${(cy - r).toFixed(1)}" width="${(2 * r).toFixed(1)}" height="${(2 * r).toFixed(1)}"/></g>`), 5, .5)}
<image href="${art('arm')}" x="${dx}" y="${dy}" width="600" height="${(532.9 * k).toFixed(1)}"/>
${reel('sl', orgs.map(o => `<g style="filter:drop-shadow(0 10px 10px rgba(15,4,9,.45))"><image href="${art(`records/${RECORDS[o]}-sleeve`)}" x="588" y="222" width="240" height="240"/></g>`), 5, .5)}
${reel('nm', orgs.map(o => `${T(588, 512, o, 30, CREAM, { w: 700, ls: -.8 })}${T(588, 550, count(o), 25, SOFT)}`), 5, .25, true)}
<circle cx="596" cy="602" r="7" fill="${LIME}"/>${T(614, 611, `${merged.length} merged`, 25, CREAM, { w: 600 })}<circle cx="596" cy="644" r="6" fill="none" stroke="${SOFT}" stroke-width="2"/>${T(614, 653, `${open.length} in review`, 25, SOFT)}`);
  },
  frames() {
    return slice(736, 'Frames, my photography: Patagonia, Vancouver, Alberta and sailing in São Paulo', `${title('04.', 'Frames')}${T(PAD, 148, 'I carry a camera along the way.', 27, SOFT)}${reel('tr', ['patagonia', 'vancouver', 'alberta', 'vela'].map(n => `<image href="${art('trip-' + n)}" y="186" width="${W}" height="550"/>`), 5, .9)}`);
  },
  year() {
    const { weeks, months } = stats, max = Math.max(...weeks), w = W - 2 * PAD, bw = w / weeks.length;
    return slice(470, `${nf(stats.total)} contributions in the last twelve months`, `${title('05.', 'Last twelve months', 112)}<text x="${PAD - 2}" y="196" font-size="58" font-weight="700" letter-spacing="-2" fill="${LIME}">${nf(stats.total)}<tspan dx="16" font-size="27" font-weight="400" letter-spacing="0" fill="${SOFT}">contributions, week by week</tspan></text>
${weeks.map((n, i) => { const h = Math.max(4, n / max * 176); return `<rect x="${(PAD + i * bw + 1.4).toFixed(1)}" y="${(406 - h).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${n === max ? LIME : CREAM}" opacity="${n ? 1 : .25}"/>`; }).join('')}${months.filter((m, i) => i % 2 === 0 && m[0] < 50).map(([i, m]) => T((PAD + i * bw).toFixed(1), 444, m, 22, SOFT)).join('')}`);
  },
  talk() {
    return slice(430, "Let's talk?", `<style>.cd{transform-origin:640px 220px;animation:cd 8s ease-in-out infinite}@keyframes cd{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(-3deg) translateY(-5px)}}</style>${T(PAD, 150, 'So, what now?', 26, LIME, { f: MONO })}${lines(PAD - 3, 222, 66, ["Let's talk?"], 62, CREAM, { w: 700, ls: -2 })}${lines(PAD, 282, 40, ['Products, engineering,', 'open source, football or film.'], 27, SOFT)}
<g class="cd" style="filter:drop-shadow(0 16px 16px rgba(15,4,9,.5))"><clipPath id="cc"><rect x="496" y="96" width="330" height="215" rx="6"/></clipPath><image href="${art('card')}" x="496" y="96" width="330" height="215.4" clip-path="url(#cc)"/></g>`);
  },
  // Half-width buttons: two of them side by side make one row of the poster.
  button(label, side, { solid = false, round = "", top = 0, h = 104 } = {}) {
    const w = W / 2, x = side === 'left' ? PAD : 12, bw = w - PAD - 12;
    return slice(h, label, `<rect x="${x}" y="${top}" width="${bw}" height="76" rx="38" fill="${solid ? LIME : '#2a131c'}"/>${T(x + bw / 2 - 12, top + 48, label, 28, solid ? '#170a10' : CREAM, { w: 600, a: 'middle', ls: -.4, x: ' class="lb"' })}<path d="M${x + bw - 52} ${top + 46}l15 -15m-12 0h12v12" fill="none" stroke="${solid ? '#170a10' : LIME}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`, { w, round });
  },
};

// ---------- write ----------
const oss = readJson(path.join(ROOT, "assets", "oss.json"));
const merged = oss.filter(p => p.status === "merged"), open = oss.filter(p => p.status === "open");
let stats;

(async () => {
  if (process.argv.includes("--fetch")) await refresh();
  stats = readJson(STATS);
  const b = images.button, files = {
    hero: images.hero(), work: images.work(), journey: images.journey(), pitch: images.pitch(),
    "store-apple": b("App Store", "left", { solid: true }), "store-google": b("Google Play", "right", { solid: true }),
    stack: images.stack(), oss: images.oss(), frames: images.frames(), year: images.year(), talk: images.talk(),
    "link-site": b("My site", "left", { solid: true, h: 92 }), "link-email": b("Email", "right", { h: 92 }),
    "link-linkedin": b("LinkedIn", "left", { round: "left", h: 132 }), "link-instagram": b("Instagram", "right", { round: "right", h: 132 }),
  };
  for (const [name, image] of Object.entries(files)) fs.writeFileSync(path.join(ROOT, "assets", `${name}.svg`), image + "\n");
  console.log(`drew ${Object.keys(files).length} images: ${nf(stats.total)} contributions, ${merged.length} merged, ${open.length} open, ${nf(stats.pitch.checkins)} check-ins`);
})().catch(e => { console.error(e); process.exit(1); });
