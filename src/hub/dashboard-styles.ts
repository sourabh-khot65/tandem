// Styles for the hub dashboard page, inlined into the HTML by dashboard.ts.
// Design: tinted ink neutrals with a two-colour signature (iris + mint). The signature gradient (--sig) is
// reserved for the logo mark, the progress ring, the active nav indicator and the hero accent.
export const STYLES = `*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
[hidden]{display:none!important}

:root{
  --bg:#0b0d12;--surface:#11141b;--raised:#161a23;--hover:#1b2030;--line:#232838;--line-2:#1a1e2a;
  --ink:#e8eaf0;--dim:#a3a9b8;--faint:#838ba1;
  --accent:#7c8cff;--accent-ink:#0b0d12;--mint:#4fd1a5;--green:var(--mint);
  --amber:#f2b354;--red:#f0616d;--blue:#5aa9ff;--purple:#b18cff;--teal:#3fc9c9;
  --p0:#7c8cff;--p1:#4fd1a5;--p2:#f2b354;--p3:#b18cff;--p4:#f0616d;--p5:#3fc9c9;--p6:#5aa9ff;--p7:#f29a6b;
  /* --tk: how much of a status colour goes into coloured text (the rest is ink), so it stays readable */
  --tk:100%;--tint:14%;--glow:9%;
  --hi:inset 0 1px 0 rgba(255,255,255,.045);
  --pop:0 24px 64px rgba(0,0,0,.6),0 2px 10px rgba(0,0,0,.4);
  --scrim:rgba(4,6,10,.62);
  --sig:linear-gradient(135deg,var(--accent),var(--mint));
  --sans:"Inter Variable",Inter,"SF Pro Text",system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;
  --mono:"JetBrains Mono","SF Mono",ui-monospace,"Cascadia Mono",Menlo,Consolas,monospace;
  --r:12px;--r-s:8px;
  --e:cubic-bezier(.2,.8,.2,1);--t1:120ms;--t2:200ms;--t3:320ms;
  color-scheme:dark;
}
@media(prefers-color-scheme:light){:root:not([data-theme="dark"]){
  --bg:#f7f7f5;--surface:#ffffff;--raised:#ffffff;--hover:#f0f0ec;--line:#e4e3de;--line-2:#eeede9;
  --ink:#16181d;--dim:#4d5361;--faint:#656b7a;
  --accent:#4a56e2;--accent-ink:#ffffff;--mint:#0e9f6e;
  --amber:#b4690e;--red:#d23f4b;--blue:#2f6fde;--purple:#7d4fd6;--teal:#0d8a8a;
  --p0:#4a56e2;--p1:#0e9f6e;--p2:#b4690e;--p3:#7d4fd6;--p4:#d23f4b;--p5:#0d8a8a;--p6:#2f6fde;--p7:#c2541b;
  --tk:68%;--tint:10%;--glow:7%;
  --hi:0 0 0 0 transparent;
  --pop:0 24px 64px rgba(22,24,29,.16),0 2px 10px rgba(22,24,29,.08);
  --scrim:rgba(22,24,29,.32);
  color-scheme:light;
}}
:root[data-theme="light"]{
  --bg:#f7f7f5;--surface:#ffffff;--raised:#ffffff;--hover:#f0f0ec;--line:#e4e3de;--line-2:#eeede9;
  --ink:#16181d;--dim:#4d5361;--faint:#656b7a;
  --accent:#4a56e2;--accent-ink:#ffffff;--mint:#0e9f6e;
  --amber:#b4690e;--red:#d23f4b;--blue:#2f6fde;--purple:#7d4fd6;--teal:#0d8a8a;
  --p0:#4a56e2;--p1:#0e9f6e;--p2:#b4690e;--p3:#7d4fd6;--p4:#d23f4b;--p5:#0d8a8a;--p6:#2f6fde;--p7:#c2541b;
  --tk:68%;--tint:10%;--glow:7%;
  --hi:0 0 0 0 transparent;
  --pop:0 24px 64px rgba(22,24,29,.16),0 2px 10px rgba(22,24,29,.08);
  --scrim:rgba(22,24,29,.32);
  color-scheme:light;
}

html{font-size:14px;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility}
body{font-family:var(--sans);font-size:14px;color:var(--ink);background:var(--bg);line-height:1.5;height:100vh;overflow:hidden}
button,input{font:inherit;color:inherit}
button{cursor:pointer}
a{color:inherit;text-decoration:none}
code,.mono,time,kbd{font-family:var(--mono);font-variant-numeric:tabular-nums}
code,.mono{font-size:12px}
::selection{background:color-mix(in srgb,var(--accent) 32%,transparent)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:var(--r-s)}
.ic{flex-shrink:0;display:block}
.flex1{flex:1}
.dim{color:var(--faint)}
/* Micro-label: section headers, column heads, meta */
.micro,.side-h,.card-h,.sec-h,.dt th,.dr-sec h3,.sr-grp,.stat-l,.k-hdr,.tl-g,.lane-k{font-family:var(--mono);font-size:11px;font-weight:500;text-transform:uppercase;letter-spacing:.08em;color:var(--faint);line-height:1.45}
kbd{font-size:11px;line-height:16px;border:1px solid var(--line);border-radius:4px;padding:0 5px;background:var(--raised);color:var(--faint)}

::-webkit-scrollbar{width:10px;height:10px}
::-webkit-scrollbar-thumb{background:var(--line);border:3px solid transparent;background-clip:content-box;border-radius:8px}
.defs{position:absolute;width:0;height:0}

/* ── Shell ── */
.app{display:flex;height:100vh}
.side{width:248px;flex-shrink:0;background:var(--surface);border-right:1px solid var(--line);display:flex;flex-direction:column;overflow-y:auto}
.main{flex:1;min-width:0;display:flex;flex-direction:column}

/* ── Sidebar ── */
.ws{display:flex;align-items:center;gap:12px;padding:16px 16px 12px}
.ws-logo{width:32px;height:32px;display:grid;flex-shrink:0}
.ws-name{font-weight:600;letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3}
.ws-sub{font-family:var(--mono);font-size:11px;color:var(--faint);line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ws-t{min-width:0}
.back{display:block;padding:12px 16px 0;font-size:12px;font-weight:500;color:var(--faint);transition:color var(--t1) var(--e)}
.back:hover{color:var(--ink)}

.nav{display:flex;flex-direction:column;gap:2px;padding:4px 8px 12px}
.nav-btn{position:relative;display:flex;align-items:center;gap:12px;height:32px;padding:0 12px;border:none;background:none;border-radius:var(--r-s);color:var(--dim);text-align:left;font-size:13px;font-weight:500;white-space:nowrap;transition:background var(--t1) var(--e),color var(--t1) var(--e)}
.nav-btn .ic{color:var(--faint);transition:color var(--t1) var(--e)}
.nav-btn:hover{background:var(--hover);color:var(--ink)}
.nav-btn.active{background:var(--hover);color:var(--ink)}
.nav-btn.active .ic{color:var(--ink)}
.nav-btn::before{content:'';position:absolute;left:-8px;top:8px;bottom:8px;width:3px;border-radius:0 3px 3px 0;background:var(--sig);transform:scaleY(0);transition:transform var(--t2) var(--e)}
.nav-btn.active::before{transform:scaleY(1)}
.nav-ct{margin-left:auto;font-family:var(--mono);font-size:11px;color:var(--faint);font-variant-numeric:tabular-nums}
.nav-btn.new .nav-ct{color:color-mix(in srgb,var(--accent) var(--tk),var(--ink));font-weight:600}
.nav-btn.new .nav-ct::before{content:'';display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--accent);margin-right:6px;vertical-align:1px}

.side-h{display:flex;justify-content:space-between;padding:16px 20px 8px;border-top:1px solid var(--line-2)}
.members{padding:0 8px 12px}
.member{display:flex;align-items:center;gap:12px;width:100%;padding:6px 12px;border:none;background:none;text-align:left;border-radius:var(--r-s);cursor:pointer;transition:background var(--t1) var(--e),opacity var(--t1) var(--e)}
.member:hover{background:var(--hover)}
.member.focused{background:color-mix(in srgb,var(--accent) 12%,transparent)}
.member.dimmed{opacity:.5}
.m-t{min-width:0;line-height:1.35;display:block}
.m-name{display:block;font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m-sub{display:block;font-size:12px;color:var(--faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.side-empty{padding:6px 12px;color:var(--faint);font-size:12px}

.side-foot{margin-top:auto;padding:12px 20px;border-top:1px solid var(--line-2);display:flex;align-items:center;gap:16px;font-size:12px;color:var(--faint)}
.side-foot a{display:flex;align-items:center;gap:6px;transition:color var(--t1) var(--e)}
.side-foot a:hover,.foot-btn:hover{color:var(--ink)}
.foot-btn{border:none;background:none;color:inherit;font-size:inherit;padding:0;display:flex;align-items:center;gap:6px}

/* ── Avatars ── */
.av{--c:var(--dim);position:relative;display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;flex-shrink:0;font-family:var(--mono);font-size:10px;font-weight:600;letter-spacing:.02em;color:color-mix(in srgb,var(--c) var(--tk),var(--ink));background:color-mix(in srgb,var(--c) 16%,var(--surface));border:1px solid color-mix(in srgb,var(--c) 34%,transparent)}
.av.xs{width:20px;height:20px;font-size:8px}
.av.md{width:36px;height:36px;font-size:12px}
.av.lg{width:44px;height:44px;font-size:14px}
.av.on::after{content:'';position:absolute;right:-2px;bottom:-2px;width:10px;height:10px;border-radius:50%;background:var(--mint);border:2px solid var(--surface)}
.stack{display:flex}
.stack .av{margin-left:-6px;box-shadow:0 0 0 2px var(--bg)}
.stack .av:first-child{margin-left:0}
.who{display:inline-flex;align-items:center;gap:8px;vertical-align:middle;white-space:nowrap;min-width:0}
.pn{cursor:pointer}
.who.pn:hover span:last-child{text-decoration:underline}
button.who{border:none;background:none;padding:0;font-size:inherit}

/* ── Header ── */
.top{display:flex;align-items:center;gap:12px;padding:0 32px;height:64px;border-bottom:1px solid var(--line);flex-shrink:0;background:var(--bg)}
.top h1{font-size:16px;font-weight:600;letter-spacing:-.02em;line-height:1.3}
.top p{font-size:12px;color:var(--faint);line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top-t{min-width:0}
.btn{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 12px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);font-size:13px;font-weight:500;white-space:nowrap;box-shadow:var(--hi);transition:background var(--t1) var(--e),border-color var(--t1) var(--e),transform var(--t1) var(--e)}
.btn:hover{background:var(--hover);border-color:color-mix(in srgb,var(--faint) 45%,var(--line))}
.btn:active{transform:translateY(1px)}
.btn .ic{color:var(--faint)}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink);box-shadow:none}
.btn.primary:hover{background:color-mix(in srgb,var(--accent) 88%,var(--ink));border-color:transparent}
.btn code{color:var(--dim);letter-spacing:.08em}
.btn.icon{width:32px;padding:0;justify-content:center;color:var(--dim)}
.search-btn{color:var(--faint);font-weight:400;min-width:220px}
.search-btn kbd{margin-left:auto}
.conn{display:flex;align-items:center;gap:8px;height:32px;padding:0 12px;border-radius:99px;font-family:var(--mono);font-size:11px;font-weight:500;text-transform:uppercase;letter-spacing:.08em;--c:var(--mint);color:color-mix(in srgb,var(--c) var(--tk),var(--ink));background:color-mix(in srgb,var(--c) var(--tint),transparent)}
.conn.warn{--c:var(--amber)}
.conn.err{--c:var(--red)}
.conn-dot{width:7px;height:7px;border-radius:50%;background:var(--c);animation:pulse 2s var(--e) infinite}
.conn.ended{--c:var(--dim);white-space:nowrap}
.conn.err .conn-dot,.conn.ended .conn-dot{animation:none}
@keyframes pulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--c) 55%,transparent)}70%,100%{box-shadow:0 0 0 7px transparent}}

/* ── Content ── */
.content{flex:1;overflow-y:auto;padding:28px 32px 56px;background:radial-gradient(1000px 340px at 16% -140px,color-mix(in srgb,var(--accent) var(--glow),transparent),transparent 70%),radial-gradient(720px 280px at 88% -160px,color-mix(in srgb,var(--mint) calc(var(--glow) * .6),transparent),transparent 70%)}
.panel{display:none;max-width:1280px;margin:0 auto}
.panel.active{display:block;animation:rise var(--t3) var(--e)}
@keyframes rise{from{opacity:0;transform:translateY(4px)}}
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--hi)}
.lift{transition:transform var(--t2) var(--e),border-color var(--t2) var(--e)}
.lift:hover{transform:translateY(-1px);border-color:color-mix(in srgb,var(--accent) 60%,var(--line))}
.card-h{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-bottom:1px solid var(--line-2)}
.card-h .more{margin-left:auto;font-family:var(--sans);font-size:12px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--dim);background:none;border:none;transition:color var(--t1) var(--e)}
.card-h .more:hover{color:var(--ink)}
.card-ct{font-family:var(--mono);font-size:11px;font-weight:500;color:var(--dim);font-variant-numeric:tabular-nums;background:var(--hover);border-radius:99px;padding:0 7px;letter-spacing:0}
.sec-h{display:flex;align-items:center;gap:8px;margin-bottom:12px}
.sec{margin-bottom:24px}
.sec:last-child{margin-bottom:0}
.cols .sec{margin-bottom:16px}
.cols .sec:last-child{margin-bottom:0}

.focus-bar{display:flex;align-items:center;gap:12px;padding:8px 32px;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--accent) 8%,transparent);font-size:13px;color:var(--dim);flex-shrink:0}
.focus-bar b{color:var(--ink);font-weight:600}
.focus-bar button{margin-left:auto;background:none;border:none;color:var(--dim);font-weight:500}
.focus-bar button:hover{color:var(--ink)}

/* ── Badges, bars ── */
.bdg{--c:var(--dim);display:inline-flex;align-items:center;gap:6px;height:20px;padding:0 8px;border-radius:99px;font-size:12px;font-weight:500;white-space:nowrap;color:color-mix(in srgb,var(--c) var(--tk),var(--ink));background:color-mix(in srgb,var(--c) var(--tint),transparent)}
.bdg::before{content:'';width:6px;height:6px;border-radius:50%;background:var(--c)}
.bdg.plain::before{display:none}
.bar{display:inline-block;width:64px;height:6px;border-radius:99px;background:var(--line);overflow:hidden;vertical-align:middle}
.bar i{display:block;height:100%;border-radius:99px;background:var(--c,var(--accent))}
.chip{display:inline-block;font-family:var(--mono);font-size:11px;line-height:18px;padding:0 7px;border:1px solid var(--line);border-radius:6px;background:var(--raised);color:var(--dim);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:middle}
.note{display:flex;align-items:center;gap:8px;color:var(--faint);font-size:12px;margin-bottom:12px}

/* ── Overview ── */
.hero{display:flex;align-items:flex-end;gap:16px;margin-bottom:24px}
.hero-t{min-width:0}
.eyebrow{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.eyebrow::before{content:'';width:24px;height:3px;border-radius:3px;background:var(--sig)}
.hero h2{font-size:28px;font-weight:600;letter-spacing:-.03em;line-height:1.15;overflow-wrap:anywhere}
.hero p{color:var(--dim);font-size:13px;margin-top:8px;display:flex;flex-wrap:wrap;gap:4px 16px}
.hero p span{display:inline-flex;align-items:center;gap:6px}
.hero p .ic{color:var(--faint)}
.spark-w{text-align:right;flex-shrink:0}
.spark-w small{display:block;margin-top:6px}
.spark{display:inline-flex;align-items:flex-end;gap:3px;height:32px}
.spark i{width:4px;border-radius:2px;background:var(--accent);min-height:2px}
.spark i.z{background:var(--line)}

.banner{display:flex;align-items:center;gap:16px;padding:16px;margin-bottom:24px;border-color:color-mix(in srgb,var(--accent) 40%,var(--line))}
.banner-ic{width:36px;height:36px;border-radius:var(--r-s);display:grid;place-items:center;color:color-mix(in srgb,var(--accent) var(--tk),var(--ink));background:color-mix(in srgb,var(--accent) var(--tint),transparent);flex-shrink:0}
.banner-t{min-width:0}
.banner b{display:block;font-weight:600;letter-spacing:-.01em}
.banner-t span{color:var(--dim);font-size:13px}
.banner code{background:var(--hover);border:1px solid var(--line);padding:1px 6px;border-radius:4px;color:var(--ink);overflow-wrap:anywhere}

.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-bottom:24px}
.stat{display:block;text-align:left;padding:16px;min-width:0}
.stat-l{display:flex;align-items:center;gap:8px}
.stat-v{font-family:var(--mono);font-size:30px;font-weight:600;line-height:1.2;margin-top:12px;font-variant-numeric:tabular-nums;letter-spacing:-.05em}
.stat-v small{font-size:14px;font-weight:500;color:var(--faint);letter-spacing:-.02em}
.stat-s{font-size:12px;color:var(--dim);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cols{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:16px;align-items:start;margin-bottom:24px}
.cols.even{align-items:stretch}
.cols.even>.card{margin:0;display:flex;flex-direction:column}

/* Team lanes */
.lanes{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr));gap:16px}
.lane{display:flex;flex-direction:column;gap:12px;padding:16px;text-align:left;min-width:0;width:100%}
.lane-h{display:flex;align-items:center;gap:12px;min-width:0}
.lane-h .m-name{font-size:14px;font-weight:600;letter-spacing:-.01em}
.lane-h .m-sub{font-family:var(--mono);font-size:11px}
.lane-a{margin-left:auto;font-family:var(--mono);font-size:11px;color:var(--faint);white-space:nowrap;padding-left:8px}
.lane-b{display:grid;grid-template-columns:48px minmax(0,1fr);gap:8px 12px;align-items:center;padding-top:12px;border-top:1px solid var(--line-2)}
.lane-v{display:flex;align-items:center;gap:6px;min-width:0;min-height:20px;font-size:13px;overflow:hidden}
.lane-v .t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.lane-v .chip{flex-shrink:0}.lane-v .chip:last-of-type{flex-shrink:1;min-width:0}
.lane-v .mono{color:var(--dim);white-space:nowrap}
.lane-v.none{color:var(--faint);font-size:12px}
.sdot{width:8px;height:8px;border-radius:50%;background:var(--c);flex-shrink:0}

/* Task progress */
.prog{display:flex;align-items:center;gap:24px;padding:20px;flex:1}
.ring{position:relative;width:104px;height:104px;flex-shrink:0}
.ring svg{display:block;transform:rotate(-90deg)}
.ring-bg{stroke:var(--line)}
.ring-fg{stroke:url(#sigR);stroke-linecap:round}
.intro .ring-fg{animation:ring .9s var(--e)}
@keyframes ring{from{stroke-dashoffset:264}}
.ring-c{position:absolute;inset:0;display:grid;place-content:center;text-align:center}
.ring-c b{font-family:var(--mono);font-size:20px;font-weight:600;letter-spacing:-.04em;line-height:1.2}
.ring-c>span{font-family:var(--mono);font-size:11px;color:var(--faint);text-transform:uppercase;letter-spacing:.08em}
.prog-b{flex:1;min-width:0}
.prog-b>b{display:block;font-size:16px;font-weight:600;letter-spacing:-.02em}
.prog-b>span{display:block;font-size:13px;color:var(--dim)}
.sbar{display:flex;gap:2px;height:8px;margin:16px 0 12px}
.sbar i{flex:var(--n) 1 0;min-width:6px;background:var(--c);border-radius:2px}
.sbar i:first-child{border-radius:99px 2px 2px 99px}
.sbar i:last-child{border-radius:2px 99px 99px 2px}
.sbar i:only-child{border-radius:99px}
.lgd{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12px;color:var(--dim)}
.lgd span{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.lgd b{font-family:var(--mono);font-weight:500;color:var(--ink)}

.att{display:flex;align-items:center;gap:12px;padding:10px 16px;border:none;border-bottom:1px solid var(--line-2);width:100%;text-align:left;background:none;transition:background var(--t1) var(--e)}
.att:last-child{border-bottom:none;border-radius:0 0 var(--r) var(--r)}
.att:hover{background:var(--hover)}
.att-t{min-width:0;flex:1}
.att-t b{font-size:13px;font-weight:500;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.att-t span{font-size:12px;color:var(--dim);display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.att>.ic{color:var(--faint)}
.tool-row{display:flex;align-items:center;gap:12px;padding:10px 16px;border-bottom:1px solid var(--line-2);min-width:0}
.tool-row:last-child{border-bottom:none}
.tool-row .chip{color:var(--ink)}

/* ── Activity timeline ── */
.toolbar{display:flex;align-items:center;gap:12px;margin-bottom:16px;flex-wrap:wrap}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.fchip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;border-radius:99px;border:1px solid var(--line);background:var(--surface);color:var(--dim);font-size:12px;font-weight:500;white-space:nowrap;transition:background var(--t1) var(--e),color var(--t1) var(--e),border-color var(--t1) var(--e)}
.fchip:hover{color:var(--ink);border-color:color-mix(in srgb,var(--faint) 45%,var(--line))}
.fchip i{font-family:var(--mono);font-style:normal;font-size:11px}
.fchip[aria-pressed="true"]{background:var(--ink);border-color:var(--ink);color:var(--bg)}
.field{display:flex;align-items:center;gap:8px;height:32px;padding:0 12px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--faint);width:240px;font-size:13px;transition:border-color var(--t1) var(--e),box-shadow var(--t1) var(--e)}
.field:focus-within{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 18%,transparent)}
.field input{flex:1;min-width:0;background:none;border:none;outline:none;color:var(--ink)}
.field input::placeholder{color:var(--faint)}
.tl{padding:4px 16px 8px}
.tl-g{display:flex;align-items:center;gap:12px;padding:16px 0 8px}
.tl-g::after{content:'';flex:1;height:1px;background:var(--line-2)}
.tl-g b{font-weight:500;color:var(--dim)}
.ev{position:relative;display:flex;align-items:center;gap:12px;padding:8px;margin:0 -8px;border-radius:var(--r-s)}
.ev::before{content:'';position:absolute;left:21.5px;top:0;bottom:0;width:1px;background:color-mix(in srgb,var(--faint) 30%,var(--line))}
.ev.f::before{top:50%}
.ev.l::before{bottom:50%}
.ev.f.l::before{display:none}
.ev>.av,.ev>.ev-ic{position:relative;box-shadow:0 0 0 2px var(--surface)}
.ev-ic{--c:var(--dim);width:28px;height:28px;border-radius:50%;display:grid;place-items:center;flex-shrink:0;color:color-mix(in srgb,var(--c) var(--tk),var(--ink));background:color-mix(in srgb,var(--c) var(--tint),var(--surface))}
.ev-b{min-width:0;flex:1;font-size:13px;overflow-wrap:anywhere}
.ev-who{font-weight:600}
.ev-who.pn{border:none;background:none;padding:0;font-size:inherit}
.ev-who.pn:hover{text-decoration:underline}
.ev-what{color:var(--dim)}
.ev-what .hl{color:var(--ink);font-family:var(--mono);font-size:12px}
.ev-c{--c:var(--dim);color:color-mix(in srgb,var(--c) var(--tk),var(--ink));flex-shrink:0}
.ev-t{font-size:11px;color:var(--faint);white-space:nowrap;flex-shrink:0;min-width:56px;text-align:right}
.ev.new,.hit{animation:wash 1.2s var(--e)}
@keyframes wash{from{background-color:color-mix(in srgb,var(--accent) 22%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--accent) 70%,transparent)}}

/* ── Kanban ── */
.kanban{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;align-items:start}
.k-col{background:color-mix(in srgb,var(--surface) 55%,var(--bg));border:1px solid var(--line-2);border-radius:var(--r);padding:8px;display:flex;flex-direction:column;gap:8px;min-height:140px;min-width:0}
.k-hdr{display:flex;align-items:center;gap:8px;padding:8px 8px 4px}
.k-dot{width:8px;height:8px;border-radius:50%;background:var(--c)}
.k-cnt{margin-left:auto;color:var(--dim)}
.k-empty{font-size:12px;color:var(--faint);padding:20px 4px;text-align:center}
.t-card{padding:12px;cursor:pointer;min-width:0}
.t-card.done .t-title{color:var(--dim)}
.t-title{font-size:13px;font-weight:500;line-height:1.45;overflow-wrap:anywhere}
.t-deps{font-size:12px;margin-top:6px;color:var(--faint)}
.t-deps .dep-done{color:color-mix(in srgb,var(--mint) var(--tk),var(--ink))}
.t-deps .dep-open{color:color-mix(in srgb,var(--amber) var(--tk),var(--ink))}
.t-meta{display:flex;align-items:center;gap:8px;margin-top:12px;flex-wrap:wrap}
.t-id{font-family:var(--mono);font-size:11px;color:var(--faint);font-variant-numeric:tabular-nums;white-space:nowrap}
.t-meta .who{margin-left:auto;font-size:12px;color:var(--dim)}
.t-res{font-size:12px;color:var(--dim);margin-top:12px;padding-top:8px;border-top:1px solid var(--line-2);overflow-wrap:anywhere}

/* ── Tables ── */
.tbl{overflow-x:auto}
.dt{width:100%;border-collapse:collapse;font-size:13px}
.dt th{text-align:left;padding:12px 16px;border-bottom:1px solid var(--line);white-space:nowrap}
.dt td{padding:12px 16px;border-bottom:1px solid var(--line-2);vertical-align:middle}
.dt tbody tr{transition:background var(--t1) var(--e)}
.dt tbody tr:last-child td{border-bottom:none}
.dt tbody tr:hover{background:var(--hover)}
.dt td.wrap{overflow-wrap:anywhere;min-width:220px}
.dt td.num,.dt td time{font-family:var(--mono);font-size:12px;white-space:nowrap}
.path{font-family:var(--mono);font-size:12px;word-break:break-all}
.var-val{font-family:var(--mono);font-size:12px;color:var(--dim);max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;vertical-align:bottom}
.caret{display:inline-block;width:13px;height:13px;color:var(--faint);margin-right:8px;transition:transform var(--t2) var(--e);vertical-align:middle}
.expanded .caret{transform:rotate(90deg)}
.expandable,.spec-row{cursor:pointer}
.dt tbody tr.detail,.dt tbody tr.detail:hover{background:color-mix(in srgb,var(--surface) 55%,var(--bg))}
.fd-box{font-size:13px;line-height:1.6}
.fd-meta{color:var(--faint);font-family:var(--mono);font-size:11px}
.fd-pat{color:var(--dim);font-family:var(--mono);font-size:12px}
.spec-pre{font-family:var(--mono);font-size:12px;color:var(--dim);white-space:pre-wrap;word-break:break-word;max-height:300px;overflow:auto;line-height:1.6}
.rv{--c:var(--amber);display:inline-flex;align-items:center;gap:4px;margin-right:12px;font-size:12px;white-space:nowrap;color:color-mix(in srgb,var(--c) var(--tk),var(--ink))}
.rv.ok{--c:var(--mint)}
.cons{color:var(--faint);font-size:12px;margin-top:4px;display:flex;align-items:center;gap:8px}
.sum-row{display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap}

/* ── Empty ── */
.empty{display:flex;flex-direction:column;align-items:center;gap:4px;padding:64px 24px;text-align:center}
.empty.sm{padding:28px 20px;flex:1;justify-content:center}
.empty-ic{width:44px;height:44px;border-radius:var(--r);display:grid;place-items:center;color:var(--dim);background:var(--raised);border:1px solid var(--line);box-shadow:var(--hi);margin-bottom:12px}
.empty.sm .empty-ic{width:36px;height:36px;border-radius:10px;margin-bottom:8px}
.empty-t{font-weight:600;letter-spacing:-.01em}
.empty-h{color:var(--dim);font-size:13px;max-width:440px}
.empty-cmd{display:inline-flex;align-items:center;gap:8px;margin-top:12px;padding:6px 12px;border:1px dashed var(--line);border-radius:var(--r-s);background:var(--bg);font-family:var(--mono);font-size:12px;color:var(--ink);max-width:100%;overflow-wrap:anywhere;text-align:left}
.empty-cmd::before{content:'>';color:var(--accent);font-weight:600}

/* ── Side panel ── */
.drawer-ov{position:fixed;inset:0;background:var(--scrim);z-index:80;animation:fadeIn var(--t2) var(--e)}
@keyframes fadeIn{from{opacity:0}}
.drawer{position:fixed;top:0;right:0;bottom:0;width:min(440px,100vw);background:var(--surface);border-left:1px solid var(--line);box-shadow:var(--pop);z-index:81;overflow-y:auto;animation:slide var(--t3) var(--e)}
@keyframes slide{from{transform:translateX(40px);opacity:0}}
.dr-h{display:flex;align-items:center;gap:12px;padding:24px 24px 20px}
.dr-sec{padding:16px 24px;border-top:1px solid var(--line-2)}
.dr-sec h3{margin-bottom:8px}
.dr-item{display:flex;gap:8px;align-items:baseline;padding:4px 0;font-size:13px;overflow-wrap:anywhere}
.dr-item .dim{font-family:var(--mono);font-size:11px;white-space:nowrap;margin-left:auto;padding-left:8px}
.dr-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.dr-title{font-weight:600;font-size:16px;letter-spacing:-.02em;line-height:1.35;overflow-wrap:anywhere}
.dr-h .m-sub{white-space:normal}
.dr-ic{width:40px;height:40px;border-radius:10px;background:var(--raised);border:1px solid var(--line);display:grid;place-items:center;color:var(--dim);flex-shrink:0}
.dr-text{font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dim)}
button.dr-item{width:calc(100% + 16px);border:none;background:none;text-align:left;border-radius:var(--r-s);padding:6px 8px;margin:0 -8px;color:inherit;transition:background var(--t1) var(--e)}
button.dr-item:hover{background:var(--hover)}
button.dr-item .bdg{margin-left:auto}
.dr-copy{display:flex;align-items:center;gap:8px;padding:8px 8px 8px 12px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--bg)}
.dr-copy code{flex:1;min-width:0;word-break:break-all}
.keys{display:grid;grid-template-columns:auto 1fr;gap:12px 16px;align-items:center;font-size:13px}

/* ── Search palette ── */
.search-ov{position:fixed;inset:0;background:var(--scrim);z-index:90;display:flex;align-items:flex-start;justify-content:center;padding-top:12vh;animation:fadeIn var(--t2) var(--e)}
.search-box{width:min(640px,92vw);background:var(--surface);border:1px solid var(--line);border-radius:14px;box-shadow:var(--pop);overflow:hidden;animation:scaleIn var(--t2) var(--e)}
@keyframes scaleIn{from{opacity:0;transform:scale(.97) translateY(-6px)}}
.search-line{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid var(--line);color:var(--faint)}
.search-line input{flex:1;min-width:0;background:none;border:none;outline:none;color:var(--ink);font-size:16px;letter-spacing:-.01em}
.search-line input::placeholder{color:var(--faint)}
.search-ct{font-family:var(--mono);font-size:11px;white-space:nowrap}
.search-res{max-height:52vh;overflow-y:auto;padding:8px}
.sr-grp{padding:12px 8px 4px}
.sr-item{display:flex;align-items:center;gap:12px;padding:8px;border-radius:var(--r-s);cursor:pointer;font-size:13px}
.sr-item.sel,.sr-item:hover{background:var(--hover)}
.sr-item .ic{color:var(--faint)}
.sr-item.sel .ic{color:var(--accent)}
.sr-p{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sr-s{color:var(--faint);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-left:auto;max-width:38%;flex-shrink:0}
.sr-hint{padding:8px 16px;border-top:1px solid var(--line-2);color:var(--faint);font-size:12px}

/* ── Toasts ── */
.toast-area{position:fixed;bottom:20px;right:20px;z-index:100;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.toast{--c:var(--accent);position:relative;overflow:hidden;display:flex;align-items:flex-start;gap:12px;width:340px;max-width:calc(100vw - 40px);padding:12px 16px 14px 12px;background:var(--raised);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--pop);pointer-events:auto;text-align:left;font-size:13px;animation:tIn var(--t3) var(--e);transition:opacity var(--t2) var(--e),transform var(--t2) var(--e),border-color var(--t1) var(--e)}
button.toast:hover{border-color:color-mix(in srgb,var(--c) 55%,var(--line))}
.toast::after{content:'';position:absolute;left:0;bottom:0;height:2px;width:100%;background:var(--c);opacity:.7;transform-origin:left;animation:tBar 5s linear forwards}
.toast:hover::after{animation-play-state:paused}
.toast-ic{width:28px;height:28px;border-radius:var(--r-s);display:grid;place-items:center;flex-shrink:0;color:color-mix(in srgb,var(--c) var(--tk),var(--ink));background:color-mix(in srgb,var(--c) var(--tint),transparent)}
.toast-x{min-width:0;flex:1;align-self:center}
.toast-x b{display:block;font-weight:600;line-height:1.4;overflow-wrap:anywhere}
.toast-x span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12px;color:var(--dim);overflow-wrap:anywhere}
.toast.ok{--c:var(--mint)}
.toast.info{--c:var(--blue)}
.toast.warn{--c:var(--amber)}
.toast.err{--c:var(--red)}
.toast.out{opacity:0;transform:translateX(12px)}
@keyframes tIn{from{opacity:0;transform:translateY(12px) scale(.98)}}
@keyframes tBar{to{transform:scaleX(0)}}

@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}.toast::after{display:none}}

/* ── Narrow screens ── */
@media(max-width:1180px){.search-btn{min-width:0}.search-btn kbd{display:none}}
@media(max-width:1100px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.cols{grid-template-columns:minmax(0,1fr)}.kanban{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:820px){
  body{overflow:auto;height:auto}
  .app{flex-direction:column;height:auto;min-height:100vh}
  .side{width:100%;border-right:none;border-bottom:1px solid var(--line);overflow:visible}
  .side-h,.members,.side-foot{display:none}
  .ws{padding:12px 16px 4px}
  .nav{flex-direction:row;overflow-x:auto;padding:4px 12px 8px;scrollbar-width:none}
  .nav::-webkit-scrollbar{display:none}
  .nav-btn{gap:8px;flex-shrink:0}
  .nav-btn::before{left:12px;right:12px;top:auto;bottom:-8px;width:auto;height:3px;border-radius:3px 3px 0 0;transform:scaleX(0)}
  .nav-btn.active::before{transform:scaleX(1)}
  .nav-ct{margin-left:4px}
  .top{padding:8px 16px;height:auto;min-height:56px;gap:8px}
  .top p,.top>.flex1,.stack,.top .lbl,#joinCode code{display:none}
  .top-t{flex:1 1 auto}
  .content{padding:20px 16px 40px;overflow:visible}
  .focus-bar{padding:8px 16px}
  .field{width:100%}
  .toast-area{left:16px;right:16px;bottom:16px;align-items:flex-end}
}
@media(max-width:560px){
  .spark-w{display:none}.kanban{grid-template-columns:minmax(0,1fr)}.banner{flex-wrap:wrap}
  .hero h2{font-size:24px}.stat-v{font-size:28px}.stats{gap:12px}
  .prog{flex-direction:column;align-items:flex-start}
  .conn{padding:0 10px}.conn:not(.ended) span:last-child{display:none}
}
`;
