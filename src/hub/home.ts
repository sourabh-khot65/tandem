import { STYLES } from './dashboard-styles.js';
import { FAVICON, LOGO } from './dashboard.js';

// Master board: every workspace on this machine, in the dashboard's shell (sidebar, top bar, tokens). The live
// workspace is one solid block with its task count set large; ended ones are a plain list, newest first.
// Same authoring rule as the dashboard files: this CSS and script live in template literals, so no backticks or
// dollar-brace inside them, and a backslash meant for the browser is doubled.
const HOME_STYLES = `.hm-live{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:32px;overflow:hidden;min-height:320px;margin-bottom:44px;padding:28px 32px 32px;border-radius:var(--r);background:var(--accent);color:var(--accent-ink);transition:transform var(--t2) var(--e)}
.hm-live:hover{transform:translateY(-2px)}
.hm-live:focus-visible{border-radius:var(--r);outline-color:var(--ink);outline-offset:3px}
.hm-b{display:flex;flex-direction:column;min-width:0}
.hm-state{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:600}
.hm-state i{--c:var(--accent-ink);width:8px;height:8px;border-radius:50%;background:var(--c);animation:pulse 2s var(--e) infinite}
.hm-state span{font-weight:400;opacity:.8}
.hm-name{display:block;margin:auto 0 12px;padding-top:32px;font-size:clamp(48px,8vw,112px);font-weight:700;letter-spacing:-.055em;line-height:.92;overflow-wrap:anywhere}
.hm-name.long{font-size:clamp(28px,4vw,52px);letter-spacing:-.035em;line-height:1.05}
.hm-id{font-family:var(--mono);font-size:12px;opacity:.8;overflow-wrap:anywhere}
.hm-facts{display:flex;flex-wrap:wrap;gap:2px 24px;margin-top:20px;font-size:15px;font-weight:500}
.hm-facts b{font-weight:700}
.hm-open{position:absolute;top:26px;right:32px;display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600}
.hm-open .ic{transition:transform var(--t2) var(--e)}
.hm-live:hover .hm-open .ic{transform:translateX(4px)}
/* The task count bleeds off the bottom edge on purpose; overflow on the block crops it */
.hm-big{align-self:end;margin-bottom:calc(-32px - .08em);font-size:clamp(150px,21vw,300px);font-weight:700;letter-spacing:-.07em;line-height:.8;font-variant-numeric:tabular-nums;white-space:nowrap}
.hm-big.long{font-size:clamp(84px,11vw,170px)}
.hm-big i{font-style:normal;opacity:.4}
.hm-big small{display:block;margin:0 4px 14px 0;font-size:13px;font-weight:600;letter-spacing:0;line-height:1.3;text-align:right}
.hm-none{margin-bottom:44px}
.hm-none h2{font-size:clamp(32px,5vw,56px);font-weight:700;letter-spacing:-.045em;line-height:1}
.hm-none p{margin-top:12px;color:var(--dim)}
.hm-off{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin-bottom:28px;padding:12px 16px;border-left:3px solid var(--red);background:color-mix(in srgb,var(--red) var(--tint),transparent);font-size:13px}
.hm-off code,.hm-none code{font-family:var(--mono);font-size:12px}
.hm-h{margin-bottom:8px;font-size:13px;font-weight:600;color:var(--dim)}
.hm-list{border-top:1px solid var(--line)}
.hm-row{display:grid;grid-template-columns:minmax(0,1fr) 150px 210px 64px 96px 72px;align-items:center;gap:16px;min-height:52px;padding:0 12px;border-bottom:1px solid var(--line-2);font-size:13px;color:var(--dim);transition:background var(--t1) var(--e)}
.hm-row:hover{background:var(--hover)}
.hm-row:focus-visible{outline-offset:-2px}
.hm-f{display:contents}
.hm-n{display:flex;align-items:baseline;gap:12px;min-width:0}
.hm-n b{font-size:15px;font-weight:600;letter-spacing:-.015em;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hm-n small{flex-shrink:0;font-family:var(--mono);font-size:11px;color:var(--faint)}
.hm-row .bar{--c:var(--mint);margin-right:10px}
.hm-u{color:color-mix(in srgb,var(--red) var(--tk),var(--ink));font-weight:500}
.hm-row time{text-align:right;font-family:var(--mono);font-size:12px;color:var(--faint);white-space:nowrap}
.hm-note{margin-top:16px;padding:0 12px;color:var(--faint);font-size:12px}
.top .field{width:260px}
@media(max-width:1100px){.hm-row{grid-template-columns:minmax(0,1fr) 150px 190px 64px 72px}.hm-row .stack{display:none}}
@media(max-width:820px){
  .top .field{flex:1 1 120px;width:auto;min-width:0}
  .hm-live{grid-template-columns:minmax(0,1fr);min-height:0;margin-bottom:32px;padding:20px 20px 24px}
  .hm-open{top:18px;right:20px}
  .hm-name{margin-top:0}
  .hm-big{justify-self:start;margin:36px 0 -24px;font-size:150px}
  .hm-big.long{font-size:88px}
  .hm-big small{text-align:left;margin-left:2px}
  .hm-row{grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;padding:12px 4px}
  .hm-row time{grid-area:1/2}
  .hm-f{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px;grid-area:2/1/3/3}
  .hm-f>span:empty{display:none}
  .hm-row .stack{display:flex}
  .hm-note{padding:0 4px}
}
@media(max-width:560px){.top-t{display:none}.hm-n small{display:none}}
`;

const HOME_SCRIPT = `(function(){
  const $=id=>document.getElementById(id);
  const esc=s=>{const d=document.createElement('div');d.textContent=String(s);return d.innerHTML.replace(/"/g,'&quot;')};
  const token=new URLSearchParams(location.search).get('token')||'';
  const I={
    all:'<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    live:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    ended:'<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
    search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.500-3.500"/>',
    arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/>',
    moon:'<path d="M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z"/>'
  };
  function ic(k,s){
    s=s||16;
    return '<svg class="ic" viewBox="0 0 24 24" width="'+s+'" height="'+s+'" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+I[k]+'</svg>';
  }
  $('filterIc').innerHTML=ic('search',15);

  // Theme: the same stored choice as the dashboard
  let theme=localStorage.getItem('intandem-theme');
  if(theme)document.documentElement.setAttribute('data-theme',theme);
  const isDark=()=>theme?theme==='dark':matchMedia('(prefers-color-scheme:dark)').matches;
  function updateThemeIcon(){$('themeBtn').innerHTML=ic(isDark()?'sun':'moon')}
  updateThemeIcon();
  $('themeBtn').onclick=()=>{
    theme=isDark()?'light':'dark';
    document.documentElement.setAttribute('data-theme',theme);
    localStorage.setItem('intandem-theme',theme);
    updateThemeIcon();
  };

  // Lets the live dashboard link back here. Kept in this tab only: the dashboard page itself is also opened by
  // peers, so it never carries this token.
  try{sessionStorage.setItem('intandem-home','/home?token='+encodeURIComponent(token))}catch(e){}

  const colors=['var(--p0)','var(--p1)','var(--p2)','var(--p3)','var(--p4)','var(--p5)','var(--p6)','var(--p7)'];
  function colorFor(n){let h=0;for(let i=0;i<n.length;i++)h=((h<<5)-h+n.charCodeAt(i))|0;return colors[Math.abs(h)%colors.length]}
  function initials(n){
    const caps=n.match(/[A-Z]/g);
    return (caps&&caps.length>1?caps[0]+caps[1]:n.slice(0,2)).toUpperCase();
  }
  function av(n,cls){
    return '<span class="av'+(cls?' '+cls:'')+'" style="--c:'+colorFor(n)+'" title="'+esc(n)+'">'+esc(initials(n))+'</span>';
  }
  function stack(w,max){
    const p=(w.people||[]).slice(0,max),more=Math.max(0,w.counts.members-p.length);
    return '<span class="stack">'+p.map(n=>av(n,'xs')).join('')+(more&&p.length?'<span class="av xs">+'+more+'</span>':'')+'</span>';
  }
  function dur(ms){
    const s=Math.max(0,Math.floor(ms/1000));
    if(s<60)return s+'s';
    if(s<3600)return Math.floor(s/60)+'m';
    if(s<86400)return Math.floor(s/3600)+'h';
    return Math.floor(s/86400)+'d';
  }
  function ago(ts){const ms=Date.now()-ts;return ms<60000?'just now':dur(ms)+' ago'}
  function pl(n,one,many){return n+' '+(n===1?one:many)}
  function bar(done,total){
    return '<span class="bar" aria-hidden="true"><i style="width:'+(total?Math.round(done/total*100):0)+'%"></i></span>';
  }
  // Only our own paths or an http(s) address ever become a link
  function href(u){return /^(\\/|https?:\\/\\/)/.test(u||'')?esc(u):'#'}
  function recHref(w){return '/dashboard?token='+encodeURIComponent(token)+'&amp;ws='+encodeURIComponent(w.id)}
  function findings(c){
    if(!c.findings)return '';
    const n=pl(c.findings,'finding','findings');
    if(!c.urgent)return n;
    return n+', <b class="hm-u">'+(c.urgent<c.findings?c.urgent+' ':c.urgent>1?'all ':'')+'critical or high</b>';
  }
  // Zero counts are left out everywhere: a row or block only says what the workspace has
  function liveCard(w){
    const c=w.counts,p=w.people||[],n=c.tasksDone+'/'+c.tasks;
    const who=p.slice(0,4).map(esc).join(', ')+(p.length>4?' and '+(p.length-4)+' more':'');
    const facts=[w.online!=null?pl(w.online,'person','people')+' online':c.members?pl(c.members,'member','members'):'',
      who?'with '+who:'',findings(c),c.specs?pl(c.specs,'spec','specs'):''].filter(Boolean);
    return '<a class="hm-live" href="'+href(w.url)+'" aria-label="Open '+esc(w.name)+', live workspace">'+
      '<span class="hm-b"><span class="hm-state"><i></i>Live'+(w.createdAt?'<span>started '+ago(w.createdAt)+'</span>':'')+'</span>'+
      '<span class="hm-name'+(w.name.length>14?' long':'')+'">'+esc(w.name)+'</span>'+
      (w.name===w.id?'':'<span class="hm-id">'+esc(w.id)+'</span>')+
      (facts.length?'<span class="hm-facts">'+facts.map(f=>'<span>'+f+'</span>').join('')+'</span>':'')+'</span>'+
      (c.tasks?'<span class="hm-big'+(n.length>3?' long':'')+'" role="img" aria-label="'+c.tasksDone+' of '+c.tasks+' tasks done"><small>tasks done</small>'+c.tasksDone+'<i>/'+c.tasks+'</i></span>':'')+
      '<span class="hm-open">Open'+ic('arrow',18)+'</span></a>';
  }
  function row(w){
    const c=w.counts;
    return '<a class="hm-row" href="'+recHref(w)+'" aria-label="Open the record of '+esc(w.name)+'">'+
      '<span class="hm-n"><b>'+esc(w.name)+'</b>'+(w.name===w.id?'':'<small>'+esc(w.id)+'</small>')+'</span>'+
      '<span class="hm-f"><span>'+(c.tasks?bar(c.tasksDone,c.tasks)+c.tasksDone+' of '+c.tasks+' done':'')+'</span>'+
      '<span>'+findings(c)+'</span><span>'+(c.specs?pl(c.specs,'spec','specs'):'')+'</span>'+
      '<span>'+(c.members?stack(w,4):'')+'</span></span>'+
      '<time title="'+esc(new Date(w.lastActiveAt).toLocaleString())+'">'+ago(w.lastActiveAt)+'</time></a>';
  }

  let data=null,failed=false,filter='',view='all',last='';
  const START='<p>To start one, tell Claude: <code>Create an intandem workspace called &lt;name&gt;</code></p>';
  function render(){
    if(!data&&!failed)return;
    const all=(data&&data.workspaces)||[],hidden=(data&&data.hidden)||0;
    const live=all.filter(w=>w.live),ended=all.filter(w=>!w.live);

    const nav=[['all','All',all.length],['live','Live',live.length],['ended','Ended',ended.length]];
    $('nav').innerHTML=nav.map(x=>'<button class="nav-btn'+(view===x[0]?' active':'')+'" data-view="'+x[0]+'" role="tab" aria-selected="'+(view===x[0])+'">'+
      ic(x[0])+'<span>'+x[1]+'</span><span class="nav-ct">'+x[2]+'</span></button>').join('');

    const match=w=>!filter||(w.name+' '+w.id).toLowerCase().indexOf(filter)>=0;
    const L=view==='ended'?[]:live.filter(match),E=view==='live'?[]:ended.filter(match);
    let h=failed?'<div class="hm-off" role="status"><b>Not connected</b><span>The hub or viewer behind this page has stopped. Run <code>intandem hub dashboard</code></span></div>':'';
    if(data&&filter&&!L.length&&!E.length)h+='<div class="hm-none"><h2>No match</h2><p>No workspace here has \u201C'+esc(filter)+'\u201D in its name or id.</p></div>';
    else if(data){
      h+=L.map(liveCard).join('');
      if(!filter&&!live.length&&view!=='ended')h+='<div class="hm-none"><h2>'+(all.length?'Nothing live':'No workspaces yet')+'</h2>'+START+'</div>';
      if(E.length)h+='<h2 class="hm-h">Ended</h2><div class="hm-list">'+E.map(row).join('')+'</div>';
      else if(view==='ended')h+='<div class="hm-none"><h2>None ended</h2><p>A workspace is listed here after it ends, if it had tasks, findings or specs.</p></div>';
      if(hidden&&view!=='live')h+='<div class="hm-note">'+hidden+(hidden===1?' older or empty workspace is':' older or empty workspaces are')+' not shown.</div>';
    }
    // Unchanged list: leave the DOM alone so hover and keyboard focus survive the refresh
    if(h===last)return;
    last=h;
    $('hmBody').innerHTML=h;
  }
  function load(){
    fetch('/api/workspaces?token='+encodeURIComponent(token))
      .then(r=>{if(!r.ok)throw new Error('http');return r.json()})
      .then(d=>{data=d;failed=false;render()})
      .catch(()=>{failed=true;render()});
  }
  $('nav').addEventListener('click',e=>{
    const b=e.target.closest('[data-view]');
    if(b){view=b.getAttribute('data-view');render()}
  });
  $('hmFilter').addEventListener('input',e=>{filter=e.target.value.trim().toLowerCase();render()});
  $('hmFilter').addEventListener('keydown',e=>{if(e.key==='Escape'){e.target.value='';filter='';render()}});
  document.addEventListener('keydown',e=>{
    if(e.key==='/'&&e.target.tagName!=='INPUT'&&!e.metaKey&&!e.ctrlKey){e.preventDefault();$('hmFilter').focus()}
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()});
  setInterval(()=>{if(!document.hidden)load()},10000);
  load();
})();
`;

export function getHomeHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Workspaces · InTandem</title>
<link rel="icon" href="${FAVICON}">
<style>
${STYLES}${HOME_STYLES}</style>
</head>
<body>
<svg class="defs" aria-hidden="true"><defs><linearGradient id="sigR" x1="1" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--accent)"/><stop offset="1" style="stop-color:var(--mint)"/></linearGradient></defs></svg>
<div class="app">
  <aside class="side">
    <div class="ws">
      <span class="ws-logo">${LOGO}</span>
      <div class="ws-t"><div class="ws-name">InTandem</div><div class="ws-sub">On this machine</div></div>
    </div>
    <nav class="nav" id="nav" role="tablist" aria-label="Show"></nav>
    <div class="side-foot">
      <a href="https://github.com/sourabh-khot65/tandem" target="_blank" rel="noopener noreferrer">GitHub</a>
      <a href="https://www.npmjs.com/package/intandem" target="_blank" rel="noopener noreferrer">npm</a>
      <span class="flex1"></span>
      <span title="Open source, MIT licensed">MIT</span>
    </div>
  </aside>
  <div class="main">
    <header class="top">
      <div class="top-t"><h1>Workspaces</h1></div>
      <span class="flex1"></span>
      <label class="field"><span id="filterIc"></span><input id="hmFilter" placeholder="Filter by name" spellcheck="false" aria-label="Filter workspaces by name"></label>
      <button class="btn icon" id="themeBtn" aria-label="Switch theme"></button>
    </header>
    <main class="content"><div class="panel active" id="hmBody"></div></main>
  </div>
</div>
<script>
${HOME_SCRIPT}</script>
</body>
</html>`;
}
