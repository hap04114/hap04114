// Builds dist/stats.svg and dist/activity.svg from the GitHub GraphQL API.
// Runs in the "pink contribution snake" workflow; needs GITHUB_TOKEN and USER in env.
import { writeFileSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
const user = process.env.USER_LOGIN;
const token = process.env.GITHUB_TOKEN;

const query = `query($login:String!){
  user(login:$login){
    followers{totalCount}
    repositories(ownerAffiliations:OWNER, isFork:false, first:100, privacy:PUBLIC){
      totalCount
      nodes{ stargazerCount languages(first:10, orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name } } } }
    }
    contributionsCollection{
      totalCommitContributions totalPullRequestContributions totalIssueContributions
      contributionCalendar{ totalContributions weeks{ contributionDays{ contributionCount date } } }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query, variables: { login: user } }),
});
const json = await res.json();
if (!json.data?.user) { console.error(JSON.stringify(json)); process.exit(1); }
const u = json.data.user;
const cc = u.contributionsCollection;

const stars = u.repositories.nodes.reduce((a, r) => a + r.stargazerCount, 0);
const langs = {};
for (const r of u.repositories.nodes) for (const e of r.languages.edges) langs[e.node.name] = (langs[e.node.name] || 0) + e.size;
const total = Object.values(langs).reduce((a, b) => a + b, 0) || 1;
const top = Object.entries(langs).sort((a, b) => b[1] - a[1]).slice(0, 5);

const PINKS = ['#FF69B4', '#DA70D6', '#FFB3D9', '#FF8FC7', '#B04BA8'];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const style = `
    .t{font:700 18px 'Segoe UI','Inter',sans-serif;fill:#FF69B4}
    .k{font:500 14px 'Segoe UI','Inter',sans-serif;fill:#E9D5E5}
    .v{font:700 14px 'Fira Code',Consolas,monospace;fill:#FFFFFF}
    .s{font:500 12px 'Fira Code',Consolas,monospace;fill:#C9A3C4}
    .in{animation:in .6s ease-out both}
    @keyframes in{from{opacity:0;transform:translateX(-6px)}to{opacity:1;transform:none}}
    .grow{animation:grow 1.2s ease-out both;transform-box:fill-box;transform-origin:left}
    @keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
    .hb{animation:hb 1.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
    @keyframes hb{0%,100%{transform:scale(1)}20%{transform:scale(1.3)}40%{transform:scale(1)}}
    .draw{stroke-dasharray:2000;stroke-dashoffset:2000;animation:draw 2.4s ease-out forwards}
    @keyframes draw{to{stroke-dashoffset:0}}
    .fade{animation:fade 1.5s ease-out .8s both}
    @keyframes fade{from{opacity:0}to{opacity:1}}
    @media (prefers-reduced-motion:reduce){*{animation:none!important;stroke-dashoffset:0!important}}`;
const heart = (x, y, fill, cls = '') => `<g transform="translate(${x} ${y})"><path class="${cls}" fill="${fill}" d="M0,-3 C-3,-9 -11,-5 -6.5,1.5 L0,8 L6.5,1.5 C11,-5 3,-9 0,-3Z"/></g>`;

// ---------- stats card (stats left, languages right) ----------
const rows = [
  ['💗', 'Contributions (last year)', cc.contributionCalendar.totalContributions],
  ['🌸', 'Commits', cc.totalCommitContributions],
  ['🎀', 'Pull requests', cc.totalPullRequestContributions],
  ['🧸', 'Issues', cc.totalIssueContributions],
  ['⭐', 'Stars earned', stars],
  ['📚', 'Public repos', u.repositories.totalCount],
];
let left = rows.map(([e, k, v], i) => `<g class="in" style="animation-delay:${(0.15 * i).toFixed(2)}s"><text class="k" x="28" y="${78 + i * 30}">${e}  ${k}</text><text class="v" x="350" y="${78 + i * 30}" text-anchor="end">${v}</text></g>`).join('');

let right = '';
if (top.length) {
  let x = 400;
  right += `<clipPath id="bar"><rect x="400" y="68" width="372" height="10" rx="5"/></clipPath><g clip-path="url(#bar)" class="grow">`;
  top.forEach(([n, s], i) => { const w = (s / total) * 372; right += `<rect x="${x.toFixed(1)}" y="68" width="${w.toFixed(1)}" height="10" fill="${PINKS[i]}"/>`; x += w; });
  right += `</g>`;
  top.forEach(([n, s], i) => {
    right += `<g class="in" style="animation-delay:${(0.2 + 0.15 * i).toFixed(2)}s"><circle cx="410" cy="${106 + i * 28}" r="6" fill="${PINKS[i]}"/><text class="k" x="426" y="${111 + i * 28}">${esc(n)}</text><text class="s" x="772" y="${111 + i * 28}" text-anchor="end">${((s / total) * 100).toFixed(1)}%</text></g>`;
  });
} else {
  right += `<text class="s" x="400" y="110">languages show up once public repos have code ♡</text>`;
}

writeFileSync('dist/stats.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 260" width="800" height="260">
  <style>${style}</style>
  <rect x=".75" y=".75" width="798.5" height="258.5" rx="16" fill="#0E0A12" stroke="#FF69B4" stroke-opacity=".45" stroke-width="1.5"/>
  <text class="t" x="28" y="40">himani's github stats</text>${heart(232, 34, '#FF69B4', 'hb')}
  <text class="t" x="400" y="40">top languages</text>
  <line x1="375" y1="60" x2="375" y2="236" stroke="#2A1A2E" stroke-width="1.5"/>
  ${left}
  ${right}
</svg>
`);

// ---------- activity graph (last 31 days) ----------
const days = cc.contributionCalendar.weeks.flatMap(w => w.contributionDays).slice(-31);
const W = 1000, H = 300, PL = 50, PR = 24, PT = 60, PB = 46;
const max = Math.max(4, ...days.map(d => d.contributionCount));
const X = i => PL + (i * (W - PL - PR)) / (days.length - 1);
const Y = v => PT + (1 - v / max) * (H - PT - PB);
let line = '';
days.forEach((d, i) => {
  const x = X(i), y = Y(d.contributionCount);
  if (i === 0) line += `M${x.toFixed(1)} ${y.toFixed(1)}`;
  else { const px = X(i - 1), py = Y(days[i - 1].contributionCount), mx = (px + x) / 2; line += ` C${mx.toFixed(1)} ${py.toFixed(1)} ${mx.toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; }
});
const area = `${line} L${X(days.length - 1).toFixed(1)} ${H - PB} L${PL} ${H - PB} Z`;
let grid = '';
for (let g = 0; g <= 4; g++) {
  const v = Math.round((max * g) / 4), y = Y(v);
  grid += `<line x1="${PL}" y1="${y.toFixed(1)}" x2="${W - PR}" y2="${y.toFixed(1)}" stroke="#2A1A2E"/><text class="s" x="${PL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${v}</text>`;
}
let labels = '', points = '';
days.forEach((d, i) => {
  if (i % 5 === 0 || i === days.length - 1) labels += `<text class="s" x="${X(i).toFixed(1)}" y="${H - PB + 22}" text-anchor="middle">${d.date.slice(5).replace('-', '/')}</text>`;
  if (d.contributionCount > 0) points += `<circle class="fade" cx="${X(i).toFixed(1)}" cy="${Y(d.contributionCount).toFixed(1)}" r="4" fill="#DA70D6" stroke="#0E0A12" stroke-width="1.5"/>`;
});

writeFileSync('dist/activity.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF69B4" stop-opacity=".45"/><stop offset="1" stop-color="#FF69B4" stop-opacity="0"/></linearGradient></defs>
  <style>${style}</style>
  <rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="16" fill="#0E0A12" stroke="#FF69B4" stroke-opacity=".45" stroke-width="1.5"/>
  <text class="t" x="${PL}" y="36">contributions · last 31 days</text>${heart(PL + 262, 30, '#FF69B4', 'hb')}
  ${grid}
  <path class="fade" d="${area}" fill="url(#a)"/>
  <path class="draw" d="${line}" fill="none" stroke="#FF69B4" stroke-width="3" stroke-linecap="round"/>
  ${points}
  ${labels}
</svg>
`);
console.log('stats ok', top.map(t => t[0]).join(', '));
