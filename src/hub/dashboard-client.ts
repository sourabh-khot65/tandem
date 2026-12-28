// Browser script for the hub dashboard page, inlined into the HTML by dashboard.ts.
// It lives in a template literal, so every backslash meant for the browser is doubled.
export const CLIENT_SCRIPT = `(function(){
  let state={workspace:null,peers:[],tasks:[],locks:[],claims:[],findings:[],specs:[],vars:[],activity:[],messages:[]};
  let ws=null,reconnectDelay=1000,lostTimer=null;
  let expandedSpecs={},expandedFindings={},actFilter='',peerFocus=null,drawerFor=null,hiddenNew=0;
  const baseTitle=document.title;
  // What each member's agent announced: {cwd, tools}. Shown so people know whose agent can run what.
  const caps=new Map();

  const $=id=>document.getElementById(id);
  const esc=s=>{const d=document.createElement('div');d.textContent=s;return d.innerHTML.replace(/"/g,'&quot;')};

  // Icons: 24px grid, drawn with strokes
  const I={
    download:'<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    x:'<path d="M6 6l12 12M18 6 6 18"/>',
    plug:'<path d="M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0zM12 17v4"/>',
    clock:'<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
    overview:'<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    activity:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    tasks:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
    locks:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    findings:'<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
    specs:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
    vars:'<path d="M8 4c-2 0-3 1-3 3v2c0 1.5-1 3-2 3 1 0 2 1.5 2 3v2c0 2 1 3 3 3M16 4c2 0 3 1 3 3v2c0 1.5 1 3 2 3-1 0-2 1.5-2 3v2c0 2-1 3-3 3"/>',
    messages:'<path d="M4 5h16v11H9l-5 4z"/>',
    search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.5 3.2-5.5 6.5-5.5s5.9 2 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.700.8 2.700 2.500 3 5.200"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    minus:'<path d="M5 12h14"/>',
    check:'<path d="m5 12.500 4.500 4.500L19 7"/>',
    edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    caret:'<path d="m9 6 6 6-6 6"/>',
    dot:'<circle cx="12" cy="12" r="2.500"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/>',
    moon:'<path d="M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z"/>'
  };
  function ic(k,s){
    s=s||16;
    return '<svg class="ic" viewBox="0 0 24 24" width="'+s+'" height="'+s+'" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(I[k]||I.dot)+'</svg>';
  }

  const TABS=[
    {id:'overview',label:'Overview',sub:'What the workspace is doing right now'},
    {id:'activity',label:'Activity',sub:'Everything members and their agents have done'},
    {id:'tasks',label:'Tasks',sub:'The shared board agents claim work from'},
    {id:'locks',label:'Files',sub:'File locks and owned areas of the codebase'},
    {id:'findings',label:'Findings',sub:'Issues reported by agents, most severe first'},
    {id:'specs',label:'Specs',sub:'Interface contracts proposed and reviewed by members'},
    {id:'vars',label:'Variables',sub:'Key\\u2013value pairs shared with every member'},
    {id:'messages',label:'Messages',sub:'Recent messages between members'}
  ];
  $('nav').innerHTML=TABS.map((t,i)=>'<button class="nav-btn'+(i?'':' active')+'" data-tab="'+t.id+'" role="tab" aria-selected="'+(!i)+'">'+
    ic(t.id)+'<span>'+t.label+'</span>'+(i?'<span class="nav-ct" id="nc-'+t.id+'">0</span>':'')+'</button>').join('');
  $('searchIc').innerHTML=ic('search',18);$('searchBtnIc').innerHTML=ic('search');$('filterIc').innerHTML=ic('search',15);
  $('pgSub').textContent=TABS[0].sub;$('exportIc').innerHTML=ic('download');

  const peerColors=['var(--p0)','var(--p1)','var(--p2)','var(--p3)','var(--p4)','var(--p5)','var(--p6)','var(--p7)'];
  function colorFor(n){let h=0;for(let i=0;i<n.length;i++)h=((h<<5)-h+n.charCodeAt(i))|0;return peerColors[Math.abs(h)%peerColors.length]}
  function initials(n){
    const caps=n.match(/[A-Z]/g);
    return (caps&&caps.length>1?caps[0]+caps[1]:n.slice(0,2)).toUpperCase();
  }
  function av(n,cls){
    return '<span class="av'+(cls?' '+cls:'')+'" style="--c:'+colorFor(n)+'" title="'+esc(n)+'">'+esc(initials(n))+'</span>';
  }
  function who(n){
    return '<span class="who pn" data-n="'+esc(n)+'" title="View '+esc(n)+'">'+av(n,'xs')+'<span>'+esc(n)+'</span></span>';
  }
  function bdg(text,color,plain){
    return '<span class="bdg'+(plain?' plain':'')+'" style="--c:'+color+'">'+esc(text)+'</span>';
  }

  // Theme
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

  // Invite
  function copyInvite(text){
    if(!text||!navigator.clipboard)return;
    navigator.clipboard.writeText(text).then(()=>toast('Copied to clipboard','ok'));
  }
  $('joinCode').onclick=()=>openDrawer('','invite');

  // Navigation
  function switchTab(name){
    const t=TABS.find(x=>x.id===name);
    if(!t)return;
    document.querySelectorAll('.nav-btn').forEach(b=>{
      const on=b.dataset.tab===name;
      b.classList.toggle('active',on);
      b.setAttribute('aria-selected',String(on));
    });
    document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id==='panel'+name.charAt(0).toUpperCase()+name.slice(1)));
    $('pgTitle').textContent=t.label;$('pgSub').textContent=t.sub;
    $('content').scrollTop=0;
    history.replaceState(null,'','#'+name);
    markRead(name);
  }
  document.addEventListener('click',e=>{
    const g=e.target.closest('[data-tab],[data-goto]');
    if(g){switchTab(g.dataset.tab||g.dataset.goto);return}
    const c=e.target.closest('[data-copy]');
    if(c){copyInvite(c.getAttribute('data-copy'));return}
    if(e.target.closest('[data-close]')||e.target.id==='drawerOv'){closeDrawer();return}
    const f=e.target.closest('[data-focus]');
    if(f){toggleFocus(f.getAttribute('data-focus'));closeDrawer();return}
    const p=e.target.closest('.pn');
    if(p&&p.getAttribute('data-n')){openDrawer(p.getAttribute('data-n'));return}
    const k=e.target.closest('[data-task]');
    if(k){openDrawer(k.getAttribute('data-task'),'task');return}
    if(e.target.closest('[data-keys]'))openDrawer('','keys');
  });
  document.addEventListener('keydown',e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openSearch();return}
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.target&&(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'))return;
    if(e.key==='/'){e.preventDefault();openSearch();return}
    if(e.key==='Escape'&&drawerFor){closeDrawer();return}
    if(e.key==='?'){openDrawer('','keys');return}
    if(e.key==='Escape'&&peerFocus){toggleFocus(peerFocus);return}
    const i=parseInt(e.key,10)-1;
    if(i>=0&&i<TABS.length)switchTab(TABS[i].id);
  });
  $('searchBtn').onclick=()=>openSearch();
  $('actFilterIn').addEventListener('input',e=>{actFilter=e.target.value.trim().toLowerCase();renderActivity()});
  $('actFilterIn').addEventListener('keydown',e=>{if(e.key==='Escape'){e.target.value='';actFilter='';renderActivity();e.target.blur()}});

  // Toast
  function toast(text,kind){
    const icons={ok:'check',info:'users',warn:'findings'};
    const c=$('toasts'),t=document.createElement('div');
    t.className='toast'+(kind?' '+kind:'');
    t.innerHTML=ic(icons[kind]||'dot');
    const tx=document.createElement('span');tx.textContent=text;
    t.appendChild(tx);c.appendChild(t);
    setTimeout(()=>{t.classList.add('out');setTimeout(()=>t.remove(),160)},2800);
  }

  // E2E decryption: peer messages are AES-256-GCM encrypted with a key
  // HKDF-derived from the workspace token. This page authenticates with that
  // same token (URL param), so it can decrypt client-side — the hub itself
  // never sees plaintext. Mirrors encryptMessage() in src/shared/crypto.ts.
  const wsToken=new URLSearchParams(location.search).get('token');
  let encKeyP=null;
  function encKey(){
    if(!encKeyP){
      const te=new TextEncoder();
      encKeyP=crypto.subtle.importKey('raw',te.encode(wsToken),'HKDF',false,['deriveKey'])
        .then(km=>crypto.subtle.deriveKey(
          {name:'HKDF',hash:'SHA-256',salt:te.encode('intandem-e2e-v2'),info:te.encode('intandem-enc')},
          km,{name:'AES-GCM',length:256},false,['decrypt']));
    }
    return encKeyP;
  }
  function b64u(s){
    s=s.replace(/-/g,'+').replace(/_/g,'/');
    while(s.length%4)s+='=';
    const bin=atob(s),a=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);
    return a;
  }
  const CIPHER_RE=/^[A-Za-z0-9_-]{14,}\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]{14,}$/;
  async function decryptContent(c){
    try{
      if(!wsToken||!crypto.subtle)return null;
      const p=c.split('.');
      if(p.length!==3)return null;
      const iv=b64u(p[0]),ct=b64u(p[1]),tag=b64u(p[2]);
      const data=new Uint8Array(ct.length+tag.length);
      data.set(ct);data.set(tag,ct.length);
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},await encKey(),data);
      return new TextDecoder().decode(plain);
    }catch{return null}
  }
  async function decryptPending(){
    let changed=false;
    for(const m of state.messages){
      if(m._dec)continue;
      m._dec=true;
      if(typeof m.content==='string'&&CIPHER_RE.test(m.content)){
        const plain=await decryptContent(m.content);
        m.content=plain!==null?plain:'[encrypted \\u2014 cannot decrypt]';
        changed=true;
      }
    }
    if(changed)renderMessages();
  }

  function fmtTime(ts){return new Date(ts).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'})}
  function dur(ms){
    const s=Math.max(0,Math.floor(ms/1000));
    if(s<60)return s+'s';
    if(s<3600)return Math.floor(s/60)+'m';
    return Math.floor(s/3600)+'h '+Math.floor((s%3600)/60)+'m';
  }
  function ago(ts){
    const ms=Date.now()-ts;
    return ms<10000?'just now':dur(ms)+' ago';
  }
  function bar(frac,color){
    const w=Math.max(0,Math.min(100,Math.round(frac*100)));
    return '<span class="bar"'+(color?' style="--c:'+color+'"':'')+'><i style="width:'+w+'%"></i></span>';
  }
  function emptyHtml(icon,title,hint){
    return '<div class="card empty"><div class="empty-ic">'+ic(icon,20)+'</div><div class="empty-t">'+title+'</div>'+
      (hint?'<div class="empty-h">'+hint+'</div>':'')+'</div>';
  }
  function setNum(id,v){$(id).textContent=String(v)}

  // Member filter: V() returns state narrowed to the selected member
  function V(){
    if(!peerFocus)return state;
    const f=peerFocus;
    return {
      workspace:state.workspace,peers:state.peers,
      tasks:state.tasks.filter(t=>t.assignee===f||t.createdBy===f),
      locks:state.locks.filter(l=>l.lockedBy===f),
      claims:state.claims.filter(c=>c.owner===f),
      findings:state.findings.filter(x=>x.reportedBy===f),
      specs:state.specs.filter(s=>s.proposedBy===f||(s.reviews||[]).some(r=>r.reviewer===f)),
      vars:state.vars.filter(x=>x.setBy===f),
      messages:state.messages.filter(m=>m.from===f||m.to===f),
      activity:state.activity.filter(a=>a.actor===f)
    };
  }
  function emptyFor(icon,what){
    return emptyHtml(icon,'Nothing from '+esc(peerFocus),what+'. Press Esc to show everyone.');
  }
  function updateFocusBar(){
    const b=$('focusBar');
    if(!peerFocus){b.hidden=true;return}
    b.hidden=false;
    b.innerHTML=av(peerFocus,'xs')+'<span>Showing only <b>'+esc(peerFocus)+'</b></span><button data-focus="'+esc(peerFocus)+'">Show everyone</button>';
  }
  function toggleFocus(n){
    peerFocus=peerFocus===n?null:n;
    updateFocusBar();
    renderAll();
  }

  function memberSub(p){
    if(p.workingOn)return esc(p.workingOn);
    const t=state.tasks.find(x=>x.assignee===p.username&&x.status==='in_progress')||state.tasks.find(x=>x.assignee===p.username&&x.status==='claimed');
    return t?'Working on '+esc(t.title):'Online for '+dur(Date.now()-p.connectedAt);
  }

  // Render: Members
  function renderPeers(){
    const list=$('peerList');
    if(!state.peers.length){
      list.innerHTML='<div class="side-empty">No one is connected yet</div>';
    }else{
      list.innerHTML=state.peers.map(p=>{
        const cls='member pn'+(peerFocus?(p.username===peerFocus?' focused':' dimmed'):'');
        return '<div class="'+cls+'" data-n="'+esc(p.username)+'" title="View '+esc(p.username)+'">'+av(p.username,'on')+
          '<div class="m-t"><div class="m-name">'+esc(p.username)+'</div><div class="m-sub">'+memberSub(p)+'</div></div></div>';
      }).join('');
    }
    const max=(state.workspace&&state.workspace.maxPeers)||5;
    $('peerLbl').textContent=state.peers.length+'/'+max;
    $('avStack').innerHTML=state.peers.slice(0,4).map(p=>av(p.username)).join('')+
      (state.peers.length>4?'<span class="av">+'+(state.peers.length-4)+'</span>':'');
  }

  // Render: sidebar counts and the overview, which both summarise everything else
  function renderStats(){
    const v=V();
    setNum('nc-activity',v.activity.length);
    setNum('nc-tasks',v.tasks.filter(t=>t.status!=='done').length);
    setNum('nc-locks',v.locks.length+v.claims.length);
    setNum('nc-findings',v.findings.length);setNum('nc-specs',v.specs.length);
    setNum('nc-vars',v.vars.length);setNum('nc-messages',v.messages.length);
    renderOverview();
  }

  // Render: Overview
  function startedAt(){
    const ts=state.activity.map(a=>a.timestamp).concat(state.peers.map(p=>p.connectedAt));
    return ts.length?Math.min.apply(null,ts):Date.now();
  }
  // Things a person should look at: work that is stuck or that nobody owns
  function attention(v){
    const a=[];
    v.findings.filter(f=>(f.severity==='critical'||f.severity==='high')&&!f.taskId).forEach(f=>
      a.push({ic:'findings',c:'var(--red)',t:f.summary,s:'A '+f.severity+' finding with no task linked to it',tab:'findings'}));
    v.tasks.filter(t=>t.status==='blocked').forEach(t=>
      a.push({ic:'tasks',c:'var(--amber)',t:t.title,s:'Blocked'+(t.dependsOn&&t.dependsOn.length?', waits on '+t.dependsOn.join(', '):''),tab:'tasks'}));
    v.tasks.filter(t=>t.status==='open'&&!t.assignee&&(t.priority==='critical'||t.priority==='high')).forEach(t=>
      a.push({ic:'tasks',c:'var(--amber)',t:t.title,s:'A '+t.priority+' priority task nobody has claimed',tab:'tasks'}));
    v.specs.filter(s=>s.status==='proposed').forEach(s=>{
      const voted=(s.reviews||[]).map(r=>r.reviewer);
      const wait=state.peers.map(p=>p.username).filter(n=>n!==s.proposedBy&&voted.indexOf(n)<0);
      if(wait.length)a.push({ic:'specs',c:'var(--purple)',t:s.name,s:'Waiting for a review from '+wait.join(', '),tab:'specs'});
    });
    return a;
  }
  function sparkline(){
    const N=30,now=Date.now(),b=new Array(N).fill(0);
    state.activity.forEach(a=>{const i=N-1-Math.floor((now-a.timestamp)/60000);if(i>=0&&i<N)b[i]++});
    const max=Math.max.apply(null,b)||1;
    return '<div class="spark-w"><span class="spark" aria-hidden="true">'+b.map(n=>'<i'+(n?' style="height:'+Math.round(6+24*n/max)+'px"':' class="z"')+'></i>').join('')+
      '</span><small>Activity, last 30 minutes</small></div>';
  }
  function toolsCard(){
    const by=new Map();
    state.peers.forEach(p=>((caps.get(p.username)||{}).tools||[]).slice(0,30).forEach(t=>{
      if(!by.has(t))by.set(t,[]);
      by.get(t).push(p.username);
    }));
    const names=[...by.keys()].sort();
    let h='<div class="card sec"><div class="card-h">'+ic('plug')+'Tools in this room <span class="card-ct">'+names.length+'</span></div>';
    if(!names.length)return h+'<div class="empty sm"><div class="empty-h">Each member\\u2019s agent announces the MCP servers it can use. Ask a teammate\\u2019s agent to run a tool you do not have access to.</div></div></div>';
    return h+names.map(t=>'<div class="tool-row"><span class="chip">'+esc(t)+'</span><span class="flex1"></span><span class="stack">'+by.get(t).map(n=>av(n,'xs')).join('')+'</span></div>').join('')+'</div>';
  }
  function renderOverview(){
    const v=V();
    const max=(state.workspace&&state.workspace.maxPeers)||5;
    const code=state.workspace&&state.workspace.inviteCode;
    const active=v.tasks.filter(t=>t.status!=='done').length,done=v.tasks.length-active;
    const inProg=v.tasks.filter(t=>t.status==='in_progress'||t.status==='claimed').length;
    const urgent=v.findings.filter(f=>f.severity==='critical'||f.severity==='high').length;
    function stat(tab,icon,label,val,sub){
      return '<button class="card stat" data-goto="'+tab+'"><div class="stat-l">'+ic(icon)+label+'</div>'+
        '<div class="stat-v">'+val+'</div><div class="stat-s">'+sub+'</div></button>';
    }
    let h='<div class="hero"><div><h2>'+esc((state.workspace&&state.workspace.name)||$('wsName').textContent)+'</h2>'+
      '<p><span>'+ic('clock',14)+'Running for '+dur(Date.now()-startedAt())+'</span>'+
      '<span>'+ic('locks',14)+'Messages are end-to-end encrypted</span></p></div><span class="flex1"></span>'+sparkline()+'</div>';
    if(code&&state.peers.length<2){
      const phrase='Join intandem workspace: '+code;
      h+='<div class="card banner"><div class="banner-ic">'+ic('users',18)+'</div>'+
        '<div><b>Invite a teammate</b><span>They type <code>'+esc(phrase)+'</code> in their own Claude Code session.</span></div>'+
        '<span class="flex1"></span><button class="btn primary" data-copy="'+esc(phrase)+'">Copy invite</button></div>';
    }
    h+='<div class="stats">'+
      stat('activity','users','Members online',state.peers.length+'<small> / '+max+'</small>',v.activity.length+(v.activity.length===1?' event':' events')+' so far')+
      stat('tasks','tasks','Open tasks',active,inProg+' being worked on \\u00B7 '+done+' done')+
      stat('findings','findings','Findings',v.findings.length,urgent?urgent+' critical or high':'None critical or high')+
      stat('locks','locks','Files locked',v.locks.length,v.claims.length+' owned '+(v.claims.length===1?'area':'areas'))+
      '</div>';

    h+='<div class="cols"><div>';
    const att=attention(v);
    if(att.length){
      h+='<div class="card sec"><div class="card-h">Needs attention <span class="card-ct">'+att.length+'</span></div>'+
        att.slice(0,6).map(x=>'<button class="att" data-goto="'+x.tab+'"><span class="ev-ic" style="--c:'+x.c+'">'+ic(x.ic,14)+'</span>'+
          '<span class="att-t"><b>'+esc(x.t)+'</b><span>'+esc(x.s)+'</span></span>'+ic('caret',14)+'</button>').join('')+'</div>';
    }
    const recent=v.activity.slice(-7).reverse();
    h+='<div class="card sec"><div class="card-h">Recent activity<button class="more" data-goto="activity">View all</button></div>'+
      (recent.length?recent.map(e=>actRow(e,'')).join('')
        :'<div class="empty sm"><div class="empty-ic">'+ic('activity',20)+'</div><div class="empty-t">No activity yet</div><div class="empty-h">Joins, tasks, locks and findings show up here as they happen.</div></div>')+
      '</div></div><div>';

    h+='<div class="card sec"><div class="card-h">Team <span class="card-ct">'+state.peers.length+'</span></div>';
    if(!state.peers.length){
      h+='<div class="empty sm"><div class="empty-t">No one is connected</div></div>';
    }else{
      h+=state.peers.map(p=>{
        const n=p.username;
        const nt=state.tasks.filter(t=>t.assignee===n&&t.status!=='done').length;
        const nl=state.locks.filter(l=>l.lockedBy===n).length;
        return '<div class="team-row pn" data-n="'+esc(n)+'">'+av(n,'on')+
          '<div class="m-t"><div class="m-name">'+esc(n)+'</div><div class="m-sub">'+memberSub(p)+'</div></div>'+
          '<div class="team-meta">'+(nt?bdg(nt+(nt===1?' task':' tasks'),'var(--amber)',true):'')+(nl?bdg(nl+(nl===1?' lock':' locks'),'var(--blue)',true):'')+'</div></div>';
      }).join('');
    }
    h+='</div>'+toolsCard();
    if(v.tasks.length){
      h+='<div class="card sec prog"><div class="prog-l"><b>Task progress</b><span>'+done+' of '+v.tasks.length+' done</span></div>'+
        bar(done/v.tasks.length)+'</div>';
    }
    $('panelOverview').innerHTML=h+'</div></div>';
  }

  // Render: Activity
  function catFor(a){
    if(a.indexOf('joined')>=0)return['plus','var(--green)'];
    if(a.indexOf('left')>=0)return['minus','var(--faint)'];
    if(a.indexOf('finding')>=0)return['findings','var(--red)'];
    if(a.indexOf('spec')>=0)return['specs','var(--purple)'];
    if(a.indexOf('lock')>=0)return['locks','var(--blue)'];
    if(a.indexOf('task')>=0)return['tasks','var(--amber)'];
    if(a.indexOf('variable')>=0||a.indexOf('var')===0)return['vars','var(--teal)'];
    return['dot','var(--dim)'];
  }
  function actRow(e,cls){
    const sys=e.actor==='system';
    const cat=catFor(e.action);
    const txt=e.action+(e.detail?' '+e.detail:'');
    const hi=esc(txt).replace(/\\[([^\\]]+)\\]/g,'<span class="hl">$1</span>');
    const name=sys?'<span class="ev-who">System</span>':'<span class="ev-who pn" data-n="'+esc(e.actor)+'">'+esc(e.actor)+'</span>';
    return '<div class="ev'+cls+'"><span class="ev-ic" style="--c:'+cat[1]+'">'+ic(cat[0],14)+'</span>'+
      '<div class="ev-b">'+name+' <span class="ev-what">'+hi+'</span></div>'+
      '<time class="ev-t" title="'+fmtTime(e.timestamp)+'">'+ago(e.timestamp)+'</time></div>';
  }
  function renderActivity(highlightLast){
    const all=V().activity;
    const rows=all.filter(e=>!actFilter||(e.actor+' '+e.action+' '+(e.detail||'')).toLowerCase().indexOf(actFilter)>=0);
    const total=state.activity.length;
    $('feedCt').textContent=(actFilter||peerFocus?rows.length+' of ':'')+total+(total===1?' event':' events');
    const feed=$('activityFeed');
    if(!total){
      feed.innerHTML=emptyHtml('activity','No activity yet','Joins, tasks, locks, specs and findings show up here as they happen.');
    }else if(!rows.length){
      feed.innerHTML=peerFocus&&!actFilter?emptyFor('activity','They have not done anything yet')
        :emptyHtml('search','No matches','Nothing matches \\u201C'+esc(actFilter)+'\\u201D. Press Esc to clear the filter.');
    }else{
      const last=state.activity[total-1];
      feed.innerHTML='<div class="card">'+rows.slice().reverse().map(e=>actRow(e,highlightLast&&e===last?' new':'')).join('')+'</div>';
    }
  }

  // Render: Tasks
  const priColor={critical:'var(--red)',high:'var(--amber)',medium:'var(--blue)',low:'var(--dim)'};
  function renderTasks(){
    const bk={open:[],blocked:[],claimed:[],in_progress:[],done:[]};
    for(const t of V().tasks)(bk[t.status]||bk.open).push(t);

    function depsLine(t){
      if(!t.dependsOn||!t.dependsOn.length)return '';
      const parts=t.dependsOn.map(id=>{
        const d=state.tasks.find(x=>x.id===id);
        return '<span class="mono '+(d&&d.status==='done'?'dep-done':'dep-open')+'">'+esc(id)+'</span>';
      }).join(' ');
      return '<div class="t-deps">Waits on '+parts+'</div>';
    }
    function card(t){
      let h='<div class="card t-card '+esc(t.status)+'" data-tid="'+esc(t.id)+'" data-task="'+esc(t.id)+'" tabindex="0" role="button">';
      h+='<div class="t-title">'+esc(t.title)+'</div>';
      h+=depsLine(t);
      h+='<div class="t-meta"><span class="t-id">'+esc(t.id)+'</span>';
      if(t.status==='blocked')h+=bdg('blocked','var(--red)');
      if(t.priority)h+=bdg(t.priority,priColor[t.priority]||'var(--dim)',true);
      if(t.assignee)h+=who(t.assignee);
      h+='</div>';
      if(t.result&&t.status==='done')h+='<div class="t-res">'+esc(t.result.length>100?t.result.slice(0,100)+'\\u2026':t.result)+'</div>';
      return h+'</div>';
    }
    function col(id,items,color,label){
      $(id).innerHTML='<div class="k-hdr"><span class="k-dot" style="--c:'+color+'"></span>'+label+
        '<span class="k-cnt">'+items.length+'</span></div>'+(items.map(card).join('')||'<div class="k-empty">No tasks</div>');
    }
    col('colOpen',[...bk.open,...bk.blocked],'var(--faint)','Open');
    col('colClaimed',bk.claimed,'var(--blue)','Claimed');
    col('colProgress',bk.in_progress,'var(--amber)','In progress');
    col('colDone',bk.done,'var(--green)','Done');
  }
  document.querySelector('.kanban').addEventListener('keydown',e=>{
    if(e.key==='Enter'&&e.target.getAttribute('data-task'))openDrawer(e.target.getAttribute('data-task'),'task');
  });

  function table(head,rows){
    return '<div class="card tbl"><table class="dt"><thead><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
  }
  function secHead(label,n){return '<div class="sec-h">'+label+' <span class="card-ct">'+n+'</span></div>'}

  // Render: Files (locks and owned areas)
  function renderLocks(){
    const v=V(),locks=v.locks,claims=v.claims;
    if(!locks.length&&!claims.length){
      $('panelLocks').innerHTML=peerFocus&&(state.locks.length||state.claims.length)?emptyFor('locks','They hold no locks or owned areas')
        :emptyHtml('locks','No files are locked','Agents lock a file before editing it (for 5 minutes) and claim whole areas with <code>intandem_claim_ownership</code>.');
      return;
    }
    let h='';
    if(locks.length){
      h+='<div class="sec">'+secHead('Active locks',locks.length)+
        table(['File','Held by','Task','Expires in'],locks.map(l=>{
          const rem=Math.max(0,l.expiresAt-Date.now());
          const total=Math.max(1,l.expiresAt-l.lockedAt);
          const low=rem<60000;
          return '<tr><td><span class="path">'+esc(l.filePath)+'</span></td><td>'+who(l.lockedBy)+'</td>'+
            '<td class="dim mono">'+(l.taskId?esc(l.taskId):'\\u2014')+'</td>'+
            '<td style="white-space:nowrap">'+bar(rem/total,low?'var(--red)':'var(--green)')+' <span style="color:var('+(low?'--red':'--dim')+')">'+dur(rem)+'</span></td></tr>';
        }).join(''))+'</div>';
    }
    if(claims.length){
      h+='<div class="sec">'+secHead('Owned areas',claims.length)+
        table(['Pattern','Owner','Note','Since'],claims.map(c=>
          '<tr><td><span class="path">'+esc(c.pattern)+'</span></td><td>'+who(c.owner)+'</td>'+
          '<td class="dim wrap">'+(c.note?esc(c.note):'\\u2014')+'</td>'+
          '<td class="dim" style="white-space:nowrap">'+ago(c.createdAt)+'</td></tr>').join(''))+'</div>';
    }
    $('panelLocks').innerHTML=h;
  }

  // Render: Findings
  const sevOrder={critical:0,high:1,medium:2,low:3,info:4};
  const sevColor={critical:'var(--red)',high:'var(--amber)',medium:'var(--blue)',low:'var(--dim)',info:'var(--dim)'};
  function renderFindings(){
    const findings=V().findings;
    if(!findings.length){
      $('panelFindings').innerHTML=peerFocus&&state.findings.length?emptyFor('findings','They have not reported any findings')
        :emptyHtml('findings','No findings reported','Findings sent with <code>intandem_report</code> land here, most severe first.');
      return;
    }
    const sorted=[...findings].sort((a,b)=>(sevOrder[a.severity]??5)-(sevOrder[b.severity]??5));
    const counts={};
    for(const f of findings)counts[f.severity]=(counts[f.severity]||0)+1;
    const h='<div class="sum-row">'+Object.keys(sevOrder).filter(k=>counts[k]).map(k=>bdg(counts[k]+' '+k,sevColor[k])).join('')+'</div>';
    let rows='';
    for(const f of sorted){
      const extra=!!(f.recommendation||(f.patterns&&f.patterns.length)||f.count!=null||f.category||f.taskId);
      const exp=extra&&expandedFindings[f.id];
      rows+='<tr class="fd-row'+(extra?' expandable':'')+(exp?' expanded':'')+'" data-fid="'+esc(f.id)+'">'+
        '<td style="white-space:nowrap">'+(extra?'<span class="caret">'+ic('caret',13)+'</span>':'')+bdg(f.severity,sevColor[f.severity]||'var(--dim)')+'</td>'+
        '<td class="dim">'+esc(f.service)+'</td><td class="wrap">'+esc(f.summary)+'</td><td>'+who(f.reportedBy)+'</td></tr>';
      if(exp){
        let d='';
        const meta=[];
        if(f.category)meta.push('Category: '+esc(f.category));
        if(f.count!=null)meta.push('Count: '+esc(String(f.count)));
        if(f.taskId)meta.push('Task: '+esc(f.taskId));
        if(meta.length)d+='<div class="fd-meta">'+meta.join(' \\u00B7 ')+'</div>';
        if(f.recommendation)d+='<div>'+esc(f.recommendation)+'</div>';
        if(f.patterns&&f.patterns.length)d+=f.patterns.map(p=>'<div class="fd-pat">'+esc(p.pattern)+(p.count?' \\u00D7'+esc(String(p.count)):'')+'</div>').join('');
        rows+='<tr class="detail"><td colspan="4"><div class="fd-box">'+d+'</div></td></tr>';
      }
    }
    $('panelFindings').innerHTML=h+table(['Severity','Service','Summary','Reported by'],rows);
  }
  $('panelFindings').addEventListener('click',e=>{
    if(e.target.closest('.pn'))return;
    const r=e.target.closest('.fd-row.expandable');
    if(!r)return;
    const id=r.getAttribute('data-fid');
    expandedFindings[id]=!expandedFindings[id];
    renderFindings();
  });

  // Render: Variables
  function renderVars(){
    const vars=V().vars;
    if(!vars.length){
      $('panelVars').innerHTML=peerFocus&&state.vars.length?emptyFor('vars','They have not set any variables')
        :emptyHtml('vars','No shared variables','Values set with <code>intandem_set_var</code> are visible to every member.');
      return;
    }
    $('panelVars').innerHTML=table(['Key','Value','Set by'],vars.map(v=>
      '<tr><td><span class="path">'+esc(v.key)+'</span></td><td><span class="var-val" title="'+esc(v.value)+'">'+esc(v.value)+'</span></td>'+
      '<td>'+who(v.setBy)+'</td></tr>').join(''));
  }

  // Render: Messages
  const msgColor={finding:'var(--red)',task:'var(--amber)',handoff:'var(--purple)',question:'var(--blue)'};
  function renderMessages(){
    const messages=V().messages;
    if(!messages.length){
      $('panelMessages').innerHTML=peerFocus&&state.messages.length?emptyFor('messages','No messages to or from them')
        :emptyHtml('messages','No messages yet','Questions, status updates and handoffs between members appear here.');
      return;
    }
    $('panelMessages').innerHTML='<div class="note">'+ic('locks',14)+'Messages are end-to-end encrypted. The hub relays them and cannot read them.</div>'+table(['From','Type','Message','When'],messages.slice().reverse().map(m=>{
      const from=who(m.from)+(m.to?' <span class="dim">\\u2192</span> '+who(m.to):'');
      return '<tr><td style="white-space:nowrap">'+from+'</td><td>'+bdg(m.type,msgColor[m.type]||'var(--dim)',true)+'</td>'+
        '<td class="wrap" style="color:var(--dim)">'+esc(m.content.length>180?m.content.slice(0,180)+'\\u2026':m.content)+'</td>'+
        '<td class="dim" style="white-space:nowrap" title="'+fmtTime(m.timestamp)+'">'+ago(m.timestamp)+'</td></tr>';
    }).join(''));
  }

  // Render: Specs
  const specColor={proposed:'var(--amber)',approved:'var(--green)',withdrawn:'var(--dim)'};
  function renderSpecs(){
    const specs=V().specs;
    if(!specs.length){
      $('panelSpecs').innerHTML=peerFocus&&state.specs.length?emptyFor('specs','They have not proposed or reviewed any specs')
        :emptyHtml('specs','No specs proposed','Interface contracts proposed with <code>intandem_propose_spec</code> are reviewed here. A spec is approved once every other member approves it.');
      return;
    }
    let rows='';
    specs.forEach(s=>{
      const reviews=s.reviews&&s.reviews.length
        ?s.reviews.map(r=>'<span class="rv '+(r.vote==='approve'?'ok':'chg')+'">'+ic(r.vote==='approve'?'check':'edit',13)+esc(r.reviewer)+'</span>').join('')
        :'<span class="dim">\\u2014</span>';
      let cons='';
      if(s.status==='proposed'){
        const req=state.peers.filter(p=>p.username!==s.proposedBy).length;
        const ap=(s.reviews||[]).filter(r=>r.vote==='approve').length;
        cons=req>0?'<div class="cons">'+bar(ap/req)+ap+' of '+req+' approved</div>':'<div class="cons">Waiting for reviewers</div>';
      }
      const exp=expandedSpecs[s.id];
      rows+='<tr class="spec-row'+(exp?' expanded':'')+'" data-sid="'+esc(s.id)+'">'+
        '<td><span class="caret">'+ic('caret',13)+'</span><b>'+esc(s.name)+'</b> <span class="dim mono">'+esc(s.id)+' \\u00B7 v'+esc(String(s.version))+'</span></td>'+
        '<td>'+bdg(s.status,specColor[s.status]||'var(--dim)')+'</td>'+
        '<td>'+bdg(s.specType,'var(--purple)',true)+'</td>'+
        '<td>'+who(s.proposedBy)+'</td>'+
        '<td>'+reviews+cons+'</td></tr>';
      if(exp)rows+='<tr class="detail"><td colspan="5"><pre class="spec-pre">'+esc(s.content)+'</pre></td></tr>';
    });
    $('panelSpecs').innerHTML=table(['Spec','Status','Type','Proposed by','Reviews'],rows);
  }
  $('panelSpecs').addEventListener('click',e=>{
    if(e.target.closest('.pn'))return;
    const r=e.target.closest('.spec-row');
    if(!r)return;
    const id=r.getAttribute('data-sid');
    expandedSpecs[id]=!expandedSpecs[id];
    renderSpecs();
  });

  function renderAll(){
    renderPeers();renderStats();renderActivity();renderTasks();
    renderLocks();renderFindings();renderSpecs();renderVars();renderMessages();
    const code=state.workspace&&state.workspace.inviteCode;
    if(code){$('codeText').textContent=code;$('joinCode').hidden=false}
    if(drawerFor)renderDrawer();
  }

  // Side panel: one sheet shared by member, task, invite and shortcut views
  const statusColor={open:'var(--dim)',blocked:'var(--red)',claimed:'var(--blue)',in_progress:'var(--amber)',done:'var(--green)'};
  function openDrawer(id,type){drawerFor={type:type||'member',id};renderDrawer()}
  function closeDrawer(){drawerFor=null;$('drawer').hidden=true;$('drawerOv').hidden=true}
  function sec(title,body){return '<div class="dr-sec"><h3>'+title+'</h3>'+body+'</div>'}
  function none(t){return '<div class="dim">'+t+'</div>'}
  function sheetHead(lead,title,sub){
    return '<div class="dr-h">'+lead+'<div class="m-t"><div class="dr-title">'+title+'</div><div class="m-sub">'+sub+'</div></div>'+
      '<span class="flex1"></span><button class="btn icon" data-close aria-label="Close">'+ic('x')+'</button></div>';
  }
  function taskLink(t){
    return '<button class="dr-item" data-task="'+esc(t.id)+'"><span class="t-id">'+esc(t.id)+'</span><span>'+esc(t.title)+'</span>'+
      bdg(t.status.replace('_',' '),statusColor[t.status]||'var(--dim)',true)+'</button>';
  }
  function actLines(list){
    return list.map(a=>'<div class="dr-item"><span>'+esc(a.action+(a.detail?' '+a.detail:''))+'</span><span class="dim">'+ago(a.timestamp)+'</span></div>').join('')||none('Nothing yet');
  }
  function findLines(list){
    return list.map(f=>'<div class="dr-item">'+bdg(f.severity,sevColor[f.severity]||'var(--dim)')+'<span>'+esc(f.summary)+'</span></div>').join('');
  }
  function memberSheet(n){
    const p=state.peers.find(x=>x.username===n),c=caps.get(n)||{};
    const tasks=state.tasks.filter(t=>t.assignee===n&&t.status!=='done');
    const locks=state.locks.filter(l=>l.lockedBy===n);
    const finds=state.findings.filter(f=>f.reportedBy===n);
    let h=sheetHead(av(n,'lg'+(p?' on':'')),esc(n),p?'Online for '+dur(Date.now()-p.connectedAt):'Not connected');
    h+='<div class="dr-sec"><button class="btn" data-focus="'+esc(n)+'">'+(peerFocus===n?'Show everyone again':'Show only their items')+'</button></div>';
    h+=sec('Tools their agent can use',c.tools&&c.tools.length
      ?'<div class="dr-chips">'+c.tools.slice(0,30).map(t=>'<span class="chip">'+esc(t)+'</span>').join('')+'</div>':none('None announced'));
    if(c.cwd)h+=sec('Working directory','<span class="path">'+esc(c.cwd)+'</span>');
    h+=sec('Tasks ('+tasks.length+')',tasks.map(taskLink).join('')||none('No open tasks'));
    h+=sec('Files locked ('+locks.length+')',locks.map(l=>'<div class="dr-item"><span class="path">'+esc(l.filePath)+'</span></div>').join('')||none('No locks'));
    h+=sec('Findings ('+finds.length+')',findLines(finds)||none('No findings'));
    return h+sec('Recent activity',actLines(state.activity.filter(a=>a.actor===n).slice(-6).reverse()));
  }
  function taskSheet(id){
    const t=state.tasks.find(x=>x.id===id);
    if(!t)return '';
    const waits=(t.dependsOn||[]).map(d=>state.tasks.find(x=>x.id===d)).filter(Boolean);
    const blocks=state.tasks.filter(x=>(x.dependsOn||[]).includes(t.id));
    const finds=state.findings.filter(f=>f.taskId===t.id);
    const tag='['+t.id+']';
    let h=sheetHead('<span class="dr-ic">'+ic('tasks',18)+'</span>',esc(t.title),'<span class="mono">'+esc(t.id)+'</span> \\u00b7 created by '+esc(t.createdBy||'unknown')+(t.createdAt?' '+ago(t.createdAt):''));
    h+='<div class="dr-sec"><div class="dr-chips">'+bdg(t.status.replace('_',' '),statusColor[t.status]||'var(--dim)')+
      (t.priority?bdg(t.priority,priColor[t.priority]||'var(--dim)',true):'')+(t.assignee?who(t.assignee):'<span class="dim">Nobody has claimed this</span>')+'</div></div>';
    if(t.description)h+=sec('Description','<div class="dr-text">'+esc(t.description)+'</div>');
    if(t.result)h+=sec('Result','<div class="dr-text">'+esc(t.result)+'</div>');
    if(waits.length)h+=sec('Waits on',waits.map(taskLink).join(''));
    if(blocks.length)h+=sec('Blocks',blocks.map(taskLink).join(''));
    if(finds.length)h+=sec('Findings linked to this task',findLines(finds));
    return h+sec('History',actLines(state.activity.filter(a=>(a.detail||'').includes(tag)).slice(-8).reverse()));
  }
  function inviteSheet(){
    const w=state.workspace||{},code=w.inviteCode;
    if(!code)return '';
    const line='Join intandem workspace: '+code,left=(w.maxPeers||0)-state.peers.length;
    const copy=t=>'<div class="dr-copy"><code>'+esc(t)+'</code><button class="btn" data-copy="'+esc(t)+'">Copy</button></div>';
    return sheetHead('<span class="dr-ic">'+ic('users',18)+'</span>','Invite a teammate',left>0?left+' of '+w.maxPeers+' seats free':'This workspace is full')+
      sec('Ask them to paste this into Claude Code',copy(line))+sec('Or share only the join code',copy(code))+
      sec('Before you share','<div class="dim">Anyone with the code can join and read what the workspace shares, so send it privately. InTandem has to be installed in their Claude Code first.</div>');
  }
  function keysSheet(){
    const rows=[['/','Search everything'],['Ctrl K','Search everything'],['1 \\u2013 '+TABS.length,'Switch page'],['Enter','Open the selected task'],['Esc','Close this panel, then clear the member filter'],['?','Show this list']];
    return sheetHead('<span class="dr-ic">'+ic('search',18)+'</span>','Keyboard shortcuts','Work without the mouse')+
      '<div class="dr-sec"><div class="keys">'+rows.map(r=>'<span><kbd>'+r[0]+'</kbd></span><span>'+r[1]+'</span>').join('')+'</div></div>';
  }
  function renderDrawer(){
    const d=drawerFor,sheets={member:memberSheet,task:taskSheet,invite:inviteSheet,keys:keysSheet};
    const h=sheets[d.type](d.id);
    if(!h){closeDrawer();return}
    $('drawer').innerHTML=h;$('drawer').hidden=false;$('drawerOv').hidden=false;
  }

  // New since you looked: a dot on the page's nav item, and a count in the tab title while the tab is in the background
  function navBtn(tab){return document.querySelector('.nav-btn[data-tab="'+tab+'"]')}
  function markRead(tab){const b=navBtn(tab);if(b)b.classList.remove('new')}
  function bump(tab){
    const b=navBtn(tab);
    if(b&&(document.hidden||!b.classList.contains('active')))b.classList.add('new');
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)return;
    hiddenNew=0;document.title=baseTitle;
    const on=document.querySelector('.nav-btn.active');
    if(on)on.classList.remove('new');
  });
  function upsert(list,key,item){
    const i=list.findIndex(x=>x[key]===item[key]);
    if(i>=0)list[i]=item;else list.push(item);
  }

  // Report: everything the workspace found and did, as Markdown, for a write-up or a ticket.
  // Variable values are left out because they can hold secrets.
  function reportMd(){
    const w=state.workspace||{},L=[];
    const one=x=>String(x==null?'':x).replace(/\\s+/g,' ').trim();
    L.push('# '+one(w.name||'Workspace')+': workspace report','');
    L.push('Generated '+new Date().toLocaleString()+'. Running for '+dur(Date.now()-startedAt())+'. Members online: '+(state.peers.map(p=>p.username).join(', ')||'none')+'.','');
    const fs=[...state.findings].sort((a,b)=>(sevOrder[a.severity]??5)-(sevOrder[b.severity]??5));
    L.push('## Findings ('+fs.length+')','');
    fs.forEach(f=>{
      L.push('- **'+f.severity+'**, '+one(f.service)+': '+one(f.summary)+' (reported by '+f.reportedBy+')');
      if(f.recommendation)L.push('  - Recommendation: '+one(f.recommendation));
    });
    if(!fs.length)L.push('None.');
    const dn=state.tasks.filter(t=>t.status==='done').length;
    L.push('','## Tasks ('+dn+' of '+state.tasks.length+' done)','');
    state.tasks.forEach(t=>L.push('- ['+(t.status==='done'?'x':' ')+'] '+t.id+' '+one(t.title)+' ('+(t.assignee||'unassigned')+', '+t.status.replace('_',' ')+')'+(t.result?': '+one(t.result):'')));
    if(!state.tasks.length)L.push('None.');
    if(state.specs.length){
      L.push('','## Specs','');
      state.specs.forEach(sp=>L.push('- '+sp.id+' '+one(sp.name)+' v'+sp.version+': '+sp.status+', proposed by '+sp.proposedBy));
    }
    if(state.claims.length){
      L.push('','## Owned areas','');
      state.claims.forEach(c=>L.push('- '+one(c.pattern)+': '+c.owner+(c.note?' ('+one(c.note)+')':'')));
    }
    if(state.messages.length){
      L.push('','## Messages','');
      state.messages.forEach(m=>L.push('- '+fmtTime(m.timestamp)+' '+m.from+(m.to?' to '+m.to:'')+' ('+m.type+'): '+one(m.content)));
    }
    L.push('','## Timeline','');
    state.activity.forEach(a=>L.push('- '+fmtTime(a.timestamp)+' '+a.actor+' '+one(a.action+(a.detail?' '+a.detail:''))));
    if(!state.activity.length)L.push('Nothing recorded.');
    return L.join('\\n')+'\\n';
  }
  $('exportBtn').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([reportMd()],{type:'text/markdown'}));
    a.download=((state.workspace&&state.workspace.name)||'workspace').replace(/[^A-Za-z0-9_-]+/g,'-')+'-report.md';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    toast('Report downloaded','ok');
  };

  // Connection
  function setConn(mode){
    const c=$('conn');
    if(mode==='connected'){c.className='conn';$('connText').textContent='Live'}
    else if(mode==='reconnecting'){c.className='conn warn';$('connText').textContent='Reconnecting'}
    else{c.className='conn err';$('connText').textContent='Offline'}
  }

  function connect(){
    const token=new URLSearchParams(location.search).get('token');
    if(!token)return;
    const proto=location.protocol==='https:'?'wss:':'ws:';
    ws=new WebSocket(proto+'//'+location.host);

    ws.onopen=()=>{
      reconnectDelay=1000;
      if(lostTimer){clearTimeout(lostTimer);lostTimer=null}
      setConn('connected');
      ws.send(JSON.stringify({kind:'auth',token,username:'__dashboard__',sessionId:'__dashboard__'}));
    };
    ws.onmessage=evt=>{let msg;try{msg=JSON.parse(evt.data)}catch{return}handleMessage(msg)};
    ws.onclose=()=>{
      setConn('reconnecting');
      if(!lostTimer)lostTimer=setTimeout(()=>setConn('lost'),30000);
      setTimeout(()=>{reconnectDelay=Math.min(reconnectDelay*2,30000);connect()},reconnectDelay);
    };
    ws.onerror=()=>{};
  }

  function handleMessage(msg){
    switch(msg.kind){
      case 'dashboard_sync':
        state.workspace=msg.workspace;state.peers=msg.peers;state.tasks=msg.tasks;
        state.locks=msg.locks;state.findings=msg.findings;state.vars=msg.vars;
        state.activity=msg.activity;state.messages=msg.messages;state.specs=msg.specs||[];
        state.claims=msg.claims||[];
        msg.peers.forEach(p=>{if(p.tools||p.cwd)caps.set(p.username,{cwd:p.cwd,tools:p.tools})});
        $('wsName').textContent=msg.workspace.name;
        renderAll();
        decryptPending();
        break;
      case 'peer_joined':{
        if(!state.peers.find(p=>p.username===msg.username))
          state.peers.push({username:msg.username,connectedAt:Date.now(),lastActiveAt:Date.now()});
        renderPeers();renderStats();
        toast(msg.username+' joined','ok');
        break;
      }
      case 'peer_left':{
        state.peers=state.peers.filter(p=>p.username!==msg.username);
        renderPeers();renderStats();
        toast(msg.username+' left','info');
        break;
      }
      case 'capabilities':
        caps.set(msg.username,{cwd:msg.cwd,tools:Array.isArray(msg.tools)?msg.tools:[]});
        renderOverview();
        break;
      case 'board_update':{
        upsert(state.tasks,'id',msg.task);bump('tasks');
        renderTasks();renderStats();break;
      }
      case 'board':state.tasks=msg.tasks;renderTasks();renderStats();break;
      case 'lock_update':
        if(msg.event==='acquired'){state.locks=state.locks.filter(l=>l.filePath!==msg.lock.filePath);state.locks.push(msg.lock)}
        else state.locks=state.locks.filter(l=>l.filePath!==msg.lock.filePath);
        bump('locks');renderLocks();renderStats();break;
      case 'own_update':
        if(msg.event==='claimed'){state.claims=state.claims.filter(c=>c.pattern!==msg.claim.pattern);state.claims.push(msg.claim)}
        else state.claims=state.claims.filter(c=>c.pattern!==msg.claim.pattern);
        bump('locks');renderLocks();renderStats();
        toast('Area '+msg.event+': '+msg.claim.pattern.slice(0,40));break;
      case 'finding_broadcast':
        state.findings.push(msg.finding);bump('findings');renderFindings();renderStats();
        toast('New finding: '+msg.finding.summary.slice(0,40),'warn');break;
      case 'spec_broadcast':{
        upsert(state.specs,'id',msg.spec);bump('specs');
        renderSpecs();renderStats();
        toast('Spec '+msg.event+': '+msg.spec.name.slice(0,30));break;
      }
      case 'var_set':{
        upsert(state.vars,'key',{key:msg.key,value:msg.value,setBy:msg.setBy});bump('vars');
        renderVars();renderStats();break;
      }
      case 'activity_entry':
        state.activity.push(msg.entry);
        if(document.hidden){hiddenNew++;document.title='('+hiddenNew+') '+baseTitle}
        if(state.activity.length>200)state.activity=state.activity.slice(-100);
        renderActivity(true);renderStats();
        break;
      case 'message':
        if(msg.payload){
          state.messages.push(msg.payload);bump('messages');
          if(state.messages.length>100)state.messages=state.messages.slice(-50);
          renderMessages();renderStats();
          decryptPending();
        }
        break;
    }
    if(drawerFor&&msg.kind!=='dashboard_sync')renderDrawer();
  }

  // Search
  const searchOv=$('searchOv'),searchIn=$('searchIn'),searchRes=$('searchRes');
  let sItems=[],sSel=0;
  function searchIndex(){
    const it=[];
    state.tasks.forEach(t=>it.push({g:'tasks',tab:'tasks',p:t.id+' '+t.title,s:t.assignee||t.status,
      hay:(t.id+' '+t.title+' '+(t.description||'')+' '+(t.assignee||'')+' '+t.status).toLowerCase(),
      at:['data-tid',t.id],ex:()=>openDrawer(t.id,'task')}));
    state.findings.forEach(f=>it.push({g:'findings',tab:'findings',p:f.summary,s:f.severity+' \\u00B7 '+f.service,
      hay:(f.summary+' '+f.service+' '+f.severity+' '+(f.recommendation||'')+' '+(f.category||'')+' '+f.reportedBy).toLowerCase(),
      at:['data-fid',f.id],ex:()=>{expandedFindings[f.id]=true;renderFindings()}}));
    state.specs.forEach(sp=>it.push({g:'specs',tab:'specs',p:sp.id+' '+sp.name,s:sp.status,
      hay:(sp.id+' '+sp.name+' '+sp.content+' '+sp.proposedBy+' '+sp.status+' '+sp.specType).toLowerCase(),
      at:['data-sid',sp.id],ex:()=>{expandedSpecs[sp.id]=true;renderSpecs()}}));
    state.locks.forEach(l=>it.push({g:'locks',tab:'locks',p:l.filePath,s:l.lockedBy,
      hay:(l.filePath+' '+l.lockedBy+' '+(l.taskId||'')).toLowerCase()}));
    state.claims.forEach(c=>it.push({g:'owned areas',tab:'locks',p:c.pattern,s:c.owner,
      hay:(c.pattern+' '+c.owner+' '+(c.note||'')).toLowerCase()}));
    state.vars.forEach(v=>it.push({g:'variables',tab:'vars',p:v.key,s:String(v.value).slice(0,40),
      hay:(v.key+' '+v.value+' '+v.setBy).toLowerCase()}));
    state.messages.forEach(m=>it.push({g:'messages',tab:'messages',p:m.content.slice(0,80),s:m.from+(m.to?' \\u2192 '+m.to:''),
      hay:(m.type+' '+m.from+' '+(m.to||'')+' '+m.content).toLowerCase()}));
    state.activity.forEach(a=>it.push({g:'activity',tab:'activity',p:a.action+(a.detail?' '+a.detail:''),s:a.actor,
      hay:(a.actor+' '+a.action+' '+(a.detail||'')).toLowerCase(),act:true}));
    return it;
  }
  function renderSearch(q){
    q=q.trim().toLowerCase();
    const per={},out=[];
    for(const it of searchIndex()){
      if(q&&it.hay.indexOf(q)<0)continue;
      per[it.g]=per[it.g]||0;
      if(per[it.g]>=6)continue;
      per[it.g]++;out.push(it);
    }
    sItems=out;sSel=0;
    $('searchCt').textContent=out.length+(out.length===1?' result':' results');
    if(!out.length){searchRes.innerHTML='<div class="sr-grp">'+(q?'No results':'Nothing in this workspace yet')+'</div>';return}
    let h='',lastG='';
    out.forEach((it,i)=>{
      if(it.g!==lastG){h+='<div class="sr-grp">'+it.g+'</div>';lastG=it.g}
      h+='<div class="sr-item'+(i===sSel?' sel':'')+'" data-i="'+i+'">'+ic(it.tab)+'<span class="sr-p">'+esc(it.p)+'</span><span class="sr-s">'+esc(it.s||'')+'</span></div>';
    });
    searchRes.innerHTML=h;
  }
  function moveSel(d){
    if(!sItems.length)return;
    sSel=(sSel+d+sItems.length)%sItems.length;
    searchRes.querySelectorAll('.sr-item').forEach(el=>{
      const on=parseInt(el.getAttribute('data-i'),10)===sSel;
      el.classList.toggle('sel',on);
      if(on)el.scrollIntoView({block:'nearest'});
    });
  }
  function openSearch(){searchOv.hidden=false;searchIn.value='';renderSearch('');searchIn.focus()}
  function closeSearch(){searchOv.hidden=true;searchIn.blur()}
  function sJump(i){
    const it=sItems[i];
    if(!it)return;
    const q=searchIn.value.trim();
    closeSearch();
    switchTab(it.tab);
    if(it.act){actFilter=q.toLowerCase();$('actFilterIn').value=q;renderActivity();return}
    if(it.ex)it.ex();
    if(it.at)requestAnimationFrame(()=>{
      const el=[...document.querySelectorAll('['+it.at[0]+']')].find(x=>x.getAttribute(it.at[0])===it.at[1]);
      if(el){el.scrollIntoView({block:'center'});el.classList.remove('hit');void el.offsetWidth;el.classList.add('hit')}
    });
  }
  searchIn.addEventListener('input',()=>renderSearch(searchIn.value));
  searchIn.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'){e.preventDefault();moveSel(1)}
    else if(e.key==='ArrowUp'){e.preventDefault();moveSel(-1)}
    else if(e.key==='Enter')sJump(sSel);
    else if(e.key==='Escape')closeSearch();
    e.stopPropagation();
  });
  searchRes.addEventListener('click',e=>{
    const r=e.target.closest('.sr-item');
    if(r)sJump(parseInt(r.getAttribute('data-i'),10));
  });
  searchOv.addEventListener('click',e=>{if(e.target===searchOv)closeSearch()});

  // Dev hook: lets tests and previews inject messages without a live hub
  window.__tandem={handleMessage,setConn,switchTab,openSearch,toggleFocus,openDrawer,reportMd};

  renderAll();
  if(TABS.some(t=>t.id===location.hash.slice(1)))switchTab(location.hash.slice(1));
  // Keeps "5m ago", lock countdowns and online times current
  setInterval(()=>{renderPeers();renderLocks();renderOverview();renderActivity()},20000);
  connect();
})();
`;
