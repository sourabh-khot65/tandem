// Styles for the hub dashboard page, inlined into the HTML by dashboard.ts.
export const STYLES = `*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
[hidden]{display:none!important}

:root{
  --bg:#0b0b0d;--surface:#121215;--hover:#1c1c21;--line:#27272d;--line-2:#1d1d22;
  --ink:#ececef;--dim:#a1a1ab;--faint:#7c7c88;
  --accent:#3ecf8e;--accent-ink:#04130c;
  --green:#3ecf8e;--amber:#f5a524;--red:#f2555a;--blue:#5b9dff;--purple:#a78bfa;--teal:#2dd4bf;
  --p0:#5b9dff;--p1:#3ecf8e;--p2:#f5a524;--p3:#a78bfa;--p4:#f2555a;--p5:#2dd4bf;--p6:#facc15;--p7:#fb923c;
  --shadow:0 1px 2px rgba(0,0,0,.4);--pop:0 16px 48px rgba(0,0,0,.5);
  --sans:Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',sans-serif;
  --mono:ui-monospace,'SF Mono','JetBrains Mono','Cascadia Mono',Menlo,Consolas,monospace;
  --r:10px;--r-s:6px;
}
@media(prefers-color-scheme:light){:root:not([data-theme="dark"]){
  --bg:#f6f6f7;--surface:#fff;--hover:#f1f1f3;--line:#e3e3e8;--line-2:#ededf0;
  --ink:#18181b;--dim:#52525b;--faint:#71717a;
  --accent:#0f9d64;--accent-ink:#fff;
  --green:#0f9d64;--amber:#b45309;--red:#d92d38;--blue:#2563eb;--purple:#7c3aed;--teal:#0d9488;
  --p0:#2563eb;--p1:#0f9d64;--p2:#b45309;--p3:#7c3aed;--p4:#d92d38;--p5:#0d9488;--p6:#a16207;--p7:#c2410c;
  --shadow:0 1px 2px rgba(24,24,27,.06);--pop:0 16px 48px rgba(24,24,27,.16);
}}
:root[data-theme="light"]{
  --bg:#f6f6f7;--surface:#fff;--hover:#f1f1f3;--line:#e3e3e8;--line-2:#ededf0;
  --ink:#18181b;--dim:#52525b;--faint:#71717a;
  --accent:#0f9d64;--accent-ink:#fff;
  --green:#0f9d64;--amber:#b45309;--red:#d92d38;--blue:#2563eb;--purple:#7c3aed;--teal:#0d9488;
  --p0:#2563eb;--p1:#0f9d64;--p2:#b45309;--p3:#7c3aed;--p4:#d92d38;--p5:#0d9488;--p6:#a16207;--p7:#c2410c;
  --shadow:0 1px 2px rgba(24,24,27,.06);--pop:0 16px 48px rgba(24,24,27,.16);
}

html{font-size:14px;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
body{font-family:var(--sans);color:var(--ink);background:var(--bg);line-height:1.5;height:100vh;overflow:hidden}
button,input{font:inherit;color:inherit}
button{cursor:pointer}
a{color:inherit;text-decoration:none}
code,.mono{font-family:var(--mono);font-size:.86em}
::selection{background:color-mix(in srgb,var(--accent) 35%,transparent)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:var(--r-s)}
.ic{flex-shrink:0;display:block}
.flex1{flex:1}
.dim{color:var(--faint)}

::-webkit-scrollbar{width:10px;height:10px}
::-webkit-scrollbar-thumb{background:var(--line);border:3px solid transparent;background-clip:content-box;border-radius:8px}

/* ── Shell ── */
.app{display:flex;height:100vh}
.side{width:256px;flex-shrink:0;background:var(--surface);border-right:1px solid var(--line);display:flex;flex-direction:column;overflow-y:auto}
.main{flex:1;min-width:0;display:flex;flex-direction:column}

/* ── Sidebar ── */
.ws{display:flex;align-items:center;gap:10px;padding:16px 16px 14px}
.ws-logo{width:32px;height:32px;border-radius:8px;background:var(--bg);border:1px solid var(--line);display:grid;place-items:center;flex-shrink:0}
.ws-name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.25}
.ws-sub{font-size:.82rem;color:var(--faint);line-height:1.25}
.ws-t{min-width:0}

.nav{display:flex;flex-direction:column;gap:1px;padding:4px 8px 12px}
.nav-btn{display:flex;align-items:center;gap:10px;padding:6px 10px;border:none;background:none;border-radius:var(--r-s);color:var(--dim);text-align:left;font-weight:500;white-space:nowrap}
.nav-btn:hover{background:var(--hover);color:var(--ink)}
.nav-btn.active{background:var(--hover);color:var(--ink)}
.nav-btn.active .ic{color:var(--accent)}
.nav-ct{margin-left:auto;font-size:.8rem;color:var(--faint);font-variant-numeric:tabular-nums;font-weight:400}

.side-h{display:flex;justify-content:space-between;padding:12px 18px 6px;font-size:.78rem;font-weight:600;color:var(--faint);border-top:1px solid var(--line-2)}
.members{padding:0 8px 12px}
.member{display:flex;align-items:center;gap:10px;padding:6px 10px;border-radius:var(--r-s);cursor:pointer}
.member:hover{background:var(--hover)}
.member.focused{background:color-mix(in srgb,var(--accent) 12%,transparent)}
.member.dimmed{opacity:.5}
.m-t{min-width:0;line-height:1.3}
.m-name{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m-sub{font-size:.8rem;color:var(--faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.side-empty{padding:6px 10px;color:var(--faint);font-size:.86rem}

.side-foot{margin-top:auto;padding:12px 18px;border-top:1px solid var(--line-2);display:flex;align-items:center;gap:14px;font-size:.82rem;color:var(--faint)}
.side-foot a{display:flex;align-items:center;gap:6px}
.side-foot a:hover,.foot-btn:hover{color:var(--ink)}
.foot-btn{border:none;background:none;color:inherit;font-size:inherit;padding:0;display:flex;align-items:center;gap:6px}
.foot-btn kbd,.keys kbd{font-family:var(--sans);font-size:.76rem;border:1px solid var(--line);border-radius:4px;padding:0 5px}
.nav-btn.new .nav-ct{color:var(--accent);font-weight:600}
.nav-btn.new .nav-ct::before{content:'';display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--accent);margin-right:6px;vertical-align:middle}

/* ── Avatars ── */
.av{--c:var(--dim);position:relative;display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;flex-shrink:0;font-size:.72rem;font-weight:600;letter-spacing:.02em;color:var(--c);background:color-mix(in srgb,var(--c) 16%,var(--surface));border:1px solid color-mix(in srgb,var(--c) 32%,transparent)}
.av.xs{width:20px;height:20px;font-size:.6rem}
.av.on::after{content:'';position:absolute;right:-2px;bottom:-2px;width:9px;height:9px;border-radius:50%;background:var(--green);border:2px solid var(--surface)}
.stack{display:flex}
.stack .av{margin-left:-4px;box-shadow:0 0 0 2px var(--bg)}
.stack .av:first-child{margin-left:0}
.who{display:inline-flex;align-items:center;gap:7px;vertical-align:middle;white-space:nowrap}
.pn{cursor:pointer}
.who.pn:hover span:last-child{text-decoration:underline}

/* ── Header ── */
.top{display:flex;align-items:center;gap:12px;padding:0 24px;height:60px;border-bottom:1px solid var(--line);flex-shrink:0}
.top h1{font-size:1.08rem;font-weight:600;line-height:1.25}
.top p{font-size:.84rem;color:var(--faint);line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top-t{min-width:0}
.btn{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 12px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);font-weight:500;white-space:nowrap;box-shadow:var(--shadow)}
.btn:hover{background:var(--hover)}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.btn.primary:hover{filter:brightness(1.07)}
.btn code{color:var(--dim);letter-spacing:.06em}
.btn.icon{width:32px;padding:0;justify-content:center;color:var(--dim)}
.search-btn{color:var(--faint);font-weight:400;min-width:200px}
.search-btn kbd{margin-left:auto;font-family:var(--sans);font-size:.76rem;border:1px solid var(--line);border-radius:4px;padding:0 5px;color:var(--faint)}
.conn{display:flex;align-items:center;gap:7px;height:32px;padding:0 11px;border-radius:99px;font-size:.84rem;font-weight:500;color:var(--green);background:color-mix(in srgb,currentColor 12%,transparent)}
.conn.warn{color:var(--amber)}
.conn.err{color:var(--red)}
.conn-dot{width:7px;height:7px;border-radius:50%;background:currentColor;animation:pulse 2.4s ease infinite}
.conn.err .conn-dot{animation:none}
@keyframes pulse{50%{opacity:.35}}

/* ── Content ── */
.content{flex:1;overflow-y:auto;padding:24px;background:radial-gradient(900px 280px at 18% -150px,color-mix(in srgb,var(--accent) 10%,transparent),transparent)}
.panel{display:none;max-width:1240px;margin:0 auto}
.panel.active{display:block;animation:fade .18s ease}
@keyframes fade{from{opacity:0;transform:translateY(3px)}}
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--shadow)}
.card-h{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--line-2);font-weight:600}
.card-h .more{margin-left:auto;font-weight:500;font-size:.86rem;color:var(--dim);background:none;border:none}
.card-h .more:hover{color:var(--ink)}
.card-ct{font-weight:400;color:var(--faint);font-variant-numeric:tabular-nums}
.sec-h{display:flex;align-items:center;gap:8px;font-weight:600;margin-bottom:10px}
.sec + .sec{margin-top:20px}

.focus-bar{display:flex;align-items:center;gap:10px;padding:8px 24px;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--accent) 8%,transparent);font-size:.88rem;color:var(--dim);flex-shrink:0}
.focus-bar button{margin-left:auto;background:none;border:none;color:var(--dim);font-weight:500}
.focus-bar button:hover{color:var(--ink)}

/* ── Badges, bars ── */
.bdg{--c:var(--dim);display:inline-flex;align-items:center;gap:5px;padding:1px 8px;border-radius:99px;font-size:.78rem;font-weight:500;white-space:nowrap;color:var(--c);background:color-mix(in srgb,var(--c) 13%,transparent)}
.bdg::before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor}
.bdg.plain::before{display:none}
.bar{display:inline-block;width:64px;height:6px;border-radius:99px;background:var(--line);overflow:hidden;vertical-align:middle}
.bar i{display:block;height:100%;border-radius:99px;background:var(--c,var(--accent))}

/* ── Overview ── */
.banner{display:flex;align-items:center;gap:14px;padding:14px 16px;margin-bottom:20px;border-color:color-mix(in srgb,var(--accent) 35%,var(--line))}
.banner-ic{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;color:var(--accent);background:color-mix(in srgb,var(--accent) 13%,transparent);flex-shrink:0}
.banner b{display:block;font-weight:600}
.banner span{color:var(--dim);font-size:.9rem}
.banner code{background:var(--hover);border:1px solid var(--line);padding:1px 6px;border-radius:4px;color:var(--ink)}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:20px}
.stat{display:block;text-align:left;padding:16px;transition:border-color .15s,transform .15s}
.stat:hover{transform:translateY(-1px)}
.stat:hover{border-color:var(--faint)}
.stat-l{display:flex;align-items:center;gap:8px;color:var(--dim);font-size:.88rem;font-weight:500}
.stat-v{font-size:1.9rem;font-weight:600;line-height:1.2;margin-top:8px;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.stat-v small{font-size:1rem;font-weight:500;color:var(--faint);letter-spacing:0}
.stat-s{font-size:.84rem;color:var(--faint);margin-top:2px}
.cols{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:16px;align-items:start}
.team-row{display:flex;align-items:center;gap:12px;padding:10px 16px;border-bottom:1px solid var(--line-2);cursor:pointer}
.team-row:last-child{border-bottom:none}
.team-row:hover{background:var(--hover)}
.team-meta{margin-left:auto;display:flex;gap:6px;flex-shrink:0}
.prog{padding:14px 16px}
.prog .bar{width:100%;height:8px;margin:8px 0 0}
.prog-l{display:flex;justify-content:space-between;font-size:.88rem;color:var(--dim)}
.prog-l b{color:var(--ink);font-weight:600}

.hero{display:flex;align-items:flex-end;gap:16px;margin-bottom:20px}
.hero h2{font-size:1.65rem;font-weight:650;letter-spacing:-.02em;line-height:1.2;word-break:break-word}
.hero p{color:var(--dim);margin-top:4px;display:flex;flex-wrap:wrap;gap:4px 14px}
.hero p span{display:inline-flex;align-items:center;gap:6px}
.spark-w{text-align:right;flex-shrink:0}
.spark-w small{display:block;font-size:.78rem;color:var(--faint);margin-top:4px}
.spark{display:inline-flex;align-items:flex-end;gap:2px;height:30px}
.spark i{width:4px;border-radius:2px;background:var(--accent);min-height:2px}
.spark i.z{background:var(--line)}
.att{display:flex;align-items:center;gap:12px;padding:10px 16px;border:none;border-bottom:1px solid var(--line-2);width:100%;text-align:left;background:none}
.att:last-child{border-bottom:none;border-radius:0 0 var(--r) var(--r)}
.att:hover{background:var(--hover)}
.att-t{min-width:0;flex:1}
.att-t b{font-weight:500;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.att-t span{font-size:.84rem;color:var(--faint)}
.att>.ic{color:var(--faint)}
.tool-row{display:flex;align-items:center;gap:10px;padding:9px 16px;border-bottom:1px solid var(--line-2)}
.tool-row:last-child{border-bottom:none}
.chip{display:inline-block;font-family:var(--mono);font-size:.8rem;padding:1px 8px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--hover);color:var(--ink);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:middle}
.note{display:flex;align-items:center;gap:8px;color:var(--faint);font-size:.86rem;margin-bottom:12px}

/* ── Member drawer ── */
.drawer-ov{position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:80}
.drawer{position:fixed;top:0;right:0;bottom:0;width:min(400px,100vw);background:var(--surface);border-left:1px solid var(--line);box-shadow:var(--pop);z-index:81;overflow-y:auto;animation:slide .2s ease}
@keyframes slide{from{transform:translateX(24px);opacity:0}}
.av.lg{width:44px;height:44px;font-size:1rem}
.dr-h{display:flex;align-items:center;gap:12px;padding:20px}
.dr-sec{padding:14px 20px;border-top:1px solid var(--line-2)}
.dr-sec h3{font-size:.78rem;font-weight:600;color:var(--faint);margin-bottom:8px}
.dr-item{display:flex;gap:8px;align-items:baseline;padding:3px 0;font-size:.92rem;word-break:break-word}
.dr-item .dim{font-size:.82rem;white-space:nowrap;margin-left:auto;padding-left:8px}
.dr-chips{display:flex;flex-wrap:wrap;gap:6px}
.dr-title{font-weight:600;font-size:1.1rem;line-height:1.35;word-break:break-word}
.dr-ic{width:40px;height:40px;border-radius:var(--r-s);background:var(--hover);display:grid;place-items:center;color:var(--accent);flex-shrink:0}
.dr-text{font-size:.92rem;white-space:pre-wrap;word-break:break-word}
button.dr-item{width:100%;border:none;background:none;text-align:left;border-radius:var(--r-s);padding:5px 6px;margin:0 -6px;color:inherit}
button.dr-item:hover{background:var(--hover)}
button.dr-item .bdg{margin-left:auto}
.dr-copy{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--bg)}
.dr-copy code{font-family:var(--mono);font-size:.9rem;flex:1;min-width:0;word-break:break-all}
.keys{display:grid;grid-template-columns:auto 1fr;gap:10px 16px;align-items:center;font-size:.92rem}

/* ── Activity ── */
.toolbar{display:flex;align-items:center;gap:12px;margin-bottom:12px}
.field{display:flex;align-items:center;gap:8px;height:32px;padding:0 10px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--faint);width:260px}
.field:focus-within{border-color:var(--accent)}
.field input{flex:1;min-width:0;background:none;border:none;outline:none;color:var(--ink)}
.field input::placeholder{color:var(--faint)}
.ev{display:flex;align-items:center;gap:12px;padding:9px 16px;border-bottom:1px solid var(--line-2)}
.ev:last-child{border-bottom:none}
.ev.new{animation:rowIn 1.6s ease}
@keyframes rowIn{from{background:color-mix(in srgb,var(--accent) 14%,transparent)}}
.ev-ic{--c:var(--dim);width:26px;height:26px;border-radius:50%;display:grid;place-items:center;flex-shrink:0;color:var(--c);background:color-mix(in srgb,var(--c) 13%,transparent)}
.ev-b{min-width:0;flex:1;word-break:break-word}
.ev-who{font-weight:600}
.ev-what{color:var(--dim)}
.ev-what .hl{color:var(--ink);font-family:var(--mono);font-size:.86em}
.ev-t{font-size:.82rem;color:var(--faint);white-space:nowrap;flex-shrink:0}

/* ── Kanban ── */
.kanban{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;align-items:start}
.k-col{background:color-mix(in srgb,var(--surface) 60%,var(--bg));border:1px solid var(--line-2);border-radius:var(--r);padding:10px;display:flex;flex-direction:column;gap:8px;min-height:140px}
.k-hdr{display:flex;align-items:center;gap:8px;padding:2px 4px 4px;font-weight:600;font-size:.9rem}
.k-dot{width:8px;height:8px;border-radius:50%;background:var(--c)}
.k-cnt{font-weight:400;color:var(--faint);font-variant-numeric:tabular-nums}
.k-empty{font-size:.86rem;color:var(--faint);padding:14px 4px;text-align:center}
.t-card{padding:11px 12px;cursor:pointer;transition:border-color .15s}
.t-card:hover{border-color:var(--faint)}
.t-card.done .t-title{color:var(--dim);text-decoration:line-through}
.t-title{font-weight:500;line-height:1.4;word-break:break-word}
.t-desc{font-size:.88rem;color:var(--dim);margin-top:6px;word-break:break-word}
.t-deps{font-size:.8rem;margin-top:6px;color:var(--faint)}
.t-deps .dep-done{color:var(--green)}
.t-deps .dep-open{color:var(--amber)}
.t-meta{display:flex;align-items:center;gap:8px;margin-top:10px;flex-wrap:wrap}
.t-id{font-family:var(--mono);font-size:.78rem;color:var(--faint)}
.t-meta .who{margin-left:auto;font-size:.84rem;color:var(--dim)}
.t-res{font-size:.84rem;color:var(--dim);margin-top:8px;padding-top:8px;border-top:1px solid var(--line-2);word-break:break-word}

/* ── Tables ── */
.tbl{overflow-x:auto}
.dt{width:100%;border-collapse:collapse}
.dt th{text-align:left;padding:9px 16px;color:var(--faint);font-weight:500;font-size:.82rem;border-bottom:1px solid var(--line);white-space:nowrap;background:color-mix(in srgb,var(--surface) 60%,var(--bg))}
.dt th:first-child{border-top-left-radius:var(--r)}
.dt th:last-child{border-top-right-radius:var(--r)}
.dt td{padding:10px 16px;border-bottom:1px solid var(--line-2);vertical-align:middle}
.dt tbody tr:last-child td{border-bottom:none}
.dt tbody tr:hover{background:var(--hover)}
.dt td.wrap{word-break:break-word;min-width:220px}
.path{font-family:var(--mono);font-size:.86rem;word-break:break-all}
.var-val{font-family:var(--mono);font-size:.86rem;color:var(--dim);max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;vertical-align:bottom}
.caret{display:inline-block;color:var(--faint);margin-right:8px;transition:transform .15s;vertical-align:middle}
.expanded .caret{transform:rotate(90deg)}
.expandable,.spec-row{cursor:pointer}
.dt tbody tr.detail,.dt tbody tr.detail:hover{background:color-mix(in srgb,var(--surface) 60%,var(--bg))}
.fd-box{font-size:.9rem;line-height:1.6}
.fd-meta{color:var(--faint);font-size:.84rem}
.fd-pat{color:var(--dim);font-family:var(--mono);font-size:.84rem}
.spec-pre{font-family:var(--mono);font-size:.84rem;color:var(--dim);white-space:pre-wrap;word-break:break-word;max-height:300px;overflow:auto;line-height:1.55}
.rv{display:inline-flex;align-items:center;gap:4px;margin-right:10px;font-size:.84rem;white-space:nowrap}
.rv.ok{color:var(--green)}
.rv.chg{color:var(--amber)}
.cons{color:var(--faint);font-size:.8rem;margin-top:4px;display:flex;align-items:center;gap:8px}
.sum-row{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap}
.hit{animation:rowIn 1.6s ease}

/* ── Empty ── */
.empty{display:flex;flex-direction:column;align-items:center;gap:6px;padding:56px 20px;text-align:center}
.empty.sm{padding:28px 20px}
.empty-ic{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;color:var(--faint);background:var(--hover);margin-bottom:6px}
.empty-t{font-weight:600}
.empty-h{color:var(--faint);font-size:.9rem;max-width:420px}
.empty-h code{background:var(--hover);border:1px solid var(--line);padding:0 5px;border-radius:4px;color:var(--dim)}

/* ── Search palette ── */
.search-ov{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:90;display:flex;align-items:flex-start;justify-content:center;padding-top:12vh}
.search-box{width:min(640px,92vw);background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--pop);overflow:hidden}
.search-line{display:flex;align-items:center;gap:10px;padding:13px 16px;border-bottom:1px solid var(--line);color:var(--faint)}
.search-line input{flex:1;background:none;border:none;outline:none;color:var(--ink);font-size:1.02rem}
.search-line input::placeholder{color:var(--faint)}
.search-ct{font-size:.8rem;white-space:nowrap}
.search-res{max-height:52vh;overflow-y:auto;padding:6px}
.sr-grp{padding:8px 10px 4px;font-size:.78rem;font-weight:600;color:var(--faint);text-transform:capitalize}
.sr-item{display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:var(--r-s);cursor:pointer}
.sr-item.sel,.sr-item:hover{background:var(--hover)}
.sr-item .ic{color:var(--faint)}
.sr-p{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sr-s{color:var(--faint);font-size:.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-left:auto;max-width:38%;flex-shrink:0}
.sr-hint{padding:8px 16px;border-top:1px solid var(--line-2);color:var(--faint);font-size:.8rem}

/* ── Toast ── */
.toast-area{position:fixed;bottom:20px;right:20px;z-index:100;display:flex;flex-direction:column-reverse;gap:8px;pointer-events:none}
.toast{--c:var(--accent);display:flex;align-items:center;gap:10px;padding:10px 14px;background:var(--surface);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--pop);pointer-events:auto;animation:tIn .2s ease;max-width:360px;font-size:.92rem}
.toast .ic{color:var(--c)}
.toast.info{--c:var(--blue)}
.toast.warn{--c:var(--amber)}
.toast.out{opacity:0;transition:opacity .15s}
@keyframes tIn{from{opacity:0;transform:translateY(8px)}}

@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}

/* ── Narrow screens ── */
@media(max-width:1100px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.cols{grid-template-columns:minmax(0,1fr)}.kanban{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:820px){
  body{overflow:auto;height:auto}
  .app{flex-direction:column;height:auto;min-height:100vh}
  .side{width:100%;border-right:none;border-bottom:1px solid var(--line);overflow:visible}
  .side-h,.members,.side-foot{display:none}
  .ws{padding:12px 16px 6px}
  .nav{flex-direction:row;overflow-x:auto;padding:4px 12px 10px}
  .nav-ct{margin-left:6px}
  .top{padding:10px 16px;height:auto;min-height:56px;flex-wrap:wrap;row-gap:8px}
  .top p,.top>.flex1,.stack,.top .lbl,.search-btn kbd,#joinCode code{display:none}
  .top-t{flex:1 0 auto}
  .top{gap:6px}
  .search-btn{min-width:0}
  .content{padding:16px;overflow:visible}
  .field{width:100%}
}
@media(max-width:560px){.spark-w{display:none}.kanban{grid-template-columns:1fr}.banner{flex-wrap:wrap}.stat-v{font-size:1.6rem}}
`;
