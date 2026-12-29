import { CLIENT_SCRIPT } from './dashboard-client.js';
import { STYLES } from './dashboard-styles.js';

// One mark everywhere: assets/logo.svg, the favicon and the sidebar tile share this shape.
const MARK =
  "<rect x='.5' y='.5' width='31' height='31' rx='8' fill='#0b0d12' stroke='#232838'/><g fill='none' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round'><path d='M9 13.5l5.5 5.5L9 24.5' stroke='#4fd1a5'/><path d='M17.5 7.5L23 13l-5.5 5.5' stroke='#7c8cff'/></g>";
export const FAVICON =
  "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'>" +
  MARK.replace(/#/g, '%23') +
  '</svg>';
export const LOGO = '<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">' + MARK + '</svg>';

export function getDashboardHtml(workspaceName: string): string {
  const escaped = workspaceName
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped} — InTandem</title>
<link rel="icon" href="${FAVICON}">
<style>
${STYLES}</style>
</head>
<body>
<svg class="defs" aria-hidden="true"><defs><linearGradient id="sig" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--accent)"/><stop offset="1" style="stop-color:var(--mint)"/></linearGradient><linearGradient id="sigR" x1="1" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--accent)"/><stop offset="1" style="stop-color:var(--mint)"/></linearGradient></defs></svg>

<div class="toast-area" id="toasts" role="status" aria-live="polite"></div>

<div class="drawer-ov" id="drawerOv" hidden></div>
<aside class="drawer" id="drawer" role="dialog" aria-label="Details" hidden></aside>

<div class="search-ov" id="searchOv" hidden>
  <div class="search-box" role="dialog" aria-label="Search">
    <div class="search-line"><span id="searchIc"></span><input id="searchIn" placeholder="Search tasks, findings, specs, messages, variables, activity" spellcheck="false" aria-label="Search the workspace"><span class="search-ct" id="searchCt"></span></div>
    <div class="search-res" id="searchRes"></div>
    <div class="sr-hint">&#x2191;&#x2193; to move &#xB7; Enter to open &#xB7; Esc to close</div>
  </div>
</div>

<div class="app">
  <aside class="side">
    <a class="back" id="homeLink" hidden>&#x2190; Workspaces</a>
    <div class="ws">
      <span class="ws-logo">${LOGO}</span>
      <div class="ws-t"><div class="ws-name" id="wsName">${escaped}</div><div class="ws-sub">InTandem workspace</div></div>
    </div>
    <nav class="nav" id="nav" role="tablist" aria-label="Sections"></nav>
    <div class="side-h"><span>Members</span><span id="peerLbl">0/5</span></div>
    <div class="members" id="peerList"></div>
    <div class="side-foot">
      <a href="https://github.com/sourabh-khot65/tandem" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>GitHub</a>
      <a href="https://www.npmjs.com/package/intandem" target="_blank" rel="noopener noreferrer">npm</a>
      <span class="flex1"></span>
      <button class="foot-btn" data-keys title="Keyboard shortcuts" aria-label="Keyboard shortcuts"><kbd>?</kbd></button>
      <span title="Open source, MIT licensed">MIT</span>
    </div>
  </aside>

  <div class="main">
    <header class="top">
      <div class="top-t"><h1 id="pgTitle">Overview</h1><p id="pgSub"></p></div>
      <span class="flex1"></span>
      <button class="btn search-btn" id="searchBtn" aria-label="Search"><span id="searchBtnIc"></span><span class="lbl">Search</span><kbd>/</kbd></button>
      <div class="stack" id="avStack" aria-label="Members online"></div>
      <button class="btn" id="joinCode" hidden title="Copy the invite code">Invite <code id="codeText"></code></button>
      <button class="btn" id="exportBtn" title="Download a Markdown report of this workspace"><span id="exportIc"></span><span class="lbl">Export</span></button>
      <div class="conn warn" id="conn"><span class="conn-dot"></span><span id="connText">Connecting</span></div>
      <button class="btn icon" id="themeBtn" aria-label="Switch theme"></button>
    </header>

    <div class="focus-bar" id="focusBar" hidden></div>

    <main class="content" id="content">
      <section class="panel active" id="panelOverview" role="tabpanel"></section>
      <section class="panel" id="panelActivity" role="tabpanel">
        <div class="toolbar">
          <div class="chips" id="actChips" role="group" aria-label="Filter activity by type"></div>
          <span class="flex1"></span>
          <span class="micro" id="feedCt">0 events</span>
          <label class="field"><span id="filterIc"></span><input id="actFilterIn" placeholder="Filter activity" spellcheck="false" aria-label="Filter activity"></label>
        </div>
        <div id="activityFeed"></div>
      </section>
      <section class="panel" id="panelTasks" role="tabpanel">
        <div id="tasksEmpty" hidden></div>
        <div class="kanban" id="kanban">
          <div class="k-col" id="colOpen"></div>
          <div class="k-col" id="colClaimed"></div>
          <div class="k-col" id="colProgress"></div>
          <div class="k-col" id="colDone"></div>
        </div>
      </section>
      <section class="panel" id="panelLocks" role="tabpanel"></section>
      <section class="panel" id="panelFindings" role="tabpanel"></section>
      <section class="panel" id="panelSpecs" role="tabpanel"></section>
      <section class="panel" id="panelVars" role="tabpanel"></section>
      <section class="panel" id="panelMessages" role="tabpanel"></section>
    </main>
  </div>
</div>

<script>
${CLIENT_SCRIPT}</script>
</body>
</html>`;
}
