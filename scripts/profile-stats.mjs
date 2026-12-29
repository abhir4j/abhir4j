// Generate a self-contained GitHub profile card. Requires Node.js 22+.
// Run from the repository root: node scripts/profile-stats.mjs
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const owner = 'abhir4j';
const palette = {
  JavaScript: '#f8cd60', HTML: '#ff784f', Astro: '#c59ef6', CSS: '#6fcff3',
  'C++': '#73daa9', TypeScript: '#769bff', Python: '#99c9ff', C: '#bcbfca',
  Java: '#da9568', Rust: '#f79a76', Go: '#57cfe9', PHP: '#9faffb', Other: '#a3adba'
};
const extensions = {
  js:'JavaScript', jsx:'JavaScript', mjs:'JavaScript', cjs:'JavaScript',
  ts:'TypeScript', tsx:'TypeScript', astro:'Astro', html:'HTML', css:'CSS', scss:'CSS',
  cc:'C++', cpp:'C++', cxx:'C++', hpp:'C++', c:'C', java:'Java', py:'Python',
  php:'PHP', rs:'Rust', go:'Go'
};

async function get(path) {
  const headers = {Accept: 'application/vnd.github+json'};
  if(process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  const response = await fetch('https://api.github.com' + path, {
    headers, signal: AbortSignal.timeout(20000), redirect: 'error'
  });
  if(!response.ok) throw Error('GitHub returned HTTP ' + response.status);
  return response.json();
}

async function snapshot() {
  const repos = [];
  for(let page=1;;page++) {
    const batch = await get('/users/' + owner + '/repos?type=owner&per_page=100&page=' + page);
    repos.push(...batch.filter(r => !r.private && r.owner.login === owner));
    if(batch.length < 100) break;
  }
  if(!repos.some(r=>r.name===owner)) throw Error('Incomplete repository list');
  const result = [];
  for(const r of repos) {
    const row = {name:r.name, stars:r.stargazers_count, files:[]};
    if(!r.fork && r.name!==owner && r.size>0) {
      const tree = await get('/repos/' + owner + '/' + encodeURIComponent(r.name) +
        '/git/trees/' + encodeURIComponent(r.default_branch) + '?recursive=1');
      if(tree.truncated) throw Error('Incomplete source tree');
      row.files=tree.tree.filter(f=>f.type==='blob').map(f=>[f.path,f.size]);
    }
    result.push(row);
  }
  return result;
}

export function summarize(repos) {
  const sizes = new Map();
  let solutions=0, stars=0;
  for(const {name,stars:count,files} of repos) {
    stars+=count;
    if(name===owner) continue;
    for(const [path,bytes] of files) {
      if(/(^|\/)(node_modules|vendor|dist|build|coverage|out|\.next|generated)\/|\.min\.|\.d\.ts$/i.test(path)) continue;
      const ext=path.split('.').pop().toLowerCase();
      if(!Object.hasOwn(extensions,ext) || !Number.isSafeInteger(bytes) || bytes<=0) continue;
      const language=extensions[ext];
      if(['LeetCode','CodeForces-Problemset'].includes(name) && ext==='cpp') solutions++;
      sizes.set(language,(sizes.get(language)||0)+bytes);
    }
  }
  const ranking = [...sizes].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  if(!ranking.length || !Number.isSafeInteger(stars)) throw Error('No usable data');
  if(ranking.length>6) ranking.push(['Other',ranking.splice(5).reduce((s,[,v])=>s+v,0)]);
  return {repos:repos.length, stars, solutions, ranking};
}

export function render(repos) {
  const {stars,solutions,ranking,repos:total}=summarize(repos);
  const sum=ranking.reduce((s,[,n])=>s+n,0);
  const num=n=>n.toLocaleString('en-US');
  const pct=n=>(100*n/sum).toFixed(1)+'%';
  const measures=[[total,'Public repos'],[stars,'Stars earned'],[solutions,'C++ solutions']];
  const metrics=measures.map(([value,label],i)=>
    '<g transform="translate('+(36+141*i)+' 0)"><text y="146" font-size="54" font-weight="700" letter-spacing="-2">'+num(value)+'</text><text y="181" font-size="17" fill="#b9c3cc">'+label+'</text></g>'
  ).join('\n  ');
  let x=508;
  const bars=[], legend=[];
  ranking.forEach(([lang,bytes],i)=>{
    const width=456*bytes/sum, color=palette[lang];
    bars.push('<rect x="'+x.toFixed(2)+'" y="84" width="'+width.toFixed(2)+'" height="17" fill="'+color+'"/>');
    x+=width;
    const left=509+(i%2)*241, baseline=137+Math.floor(i/2)*32;
    legend.push('<g transform="translate('+left+' '+baseline+')" font-size="17"><circle cy="-6" r="5.5" fill="'+color+'"/><text x="17">'+lang+'</text><text x="211" text-anchor="end" fill="#bdc8d3">'+pct(bytes)+'</text></g>');
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="237" viewBox="0 0 1000 237" role="img" aria-labelledby="name desc">
  <title id="name">GitHub stats and top languages for @abhir4j</title>
  <desc id="desc">${total} public repositories, ${stars} stars, ${solutions} C++ solutions. Source bytes by language: ${ranking.map(([lang,v])=>lang+' '+pct(v)).join(', ')}.</desc>
  <defs><clipPath id="bar"><rect x="508" y="84" width="456" height="17" rx="8.5"/></clipPath></defs>
  <rect width="1000" height="237" rx="20" fill="#11151b"/>
  <path d="M462 31V206" stroke="#343a42"/>
  <g font-family="Segoe UI, Helvetica, Arial, sans-serif" fill="#f4f5f6">
  <g font-size="24" font-weight="650" letter-spacing="-.55"><text x="36" y="53">GitHub stats</text><text x="508" y="53">Top languages</text></g>
  <text x="963" y="52" text-anchor="end" font-size="15" fill="#b9c3cc">by source bytes</text>
  <path d="M37 72H87" stroke="#ff8154" stroke-width="3" stroke-linecap="round"/>
  ${metrics}
  <g clip-path="url(#bar)">${bars.join('')}</g>
  ${legend.join('\n  ')}
  </g>
</svg>\n`;
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const svg=render(await snapshot());
  writeFileSync(process.argv[2] || 'assets/github-stats.svg', svg);
}
