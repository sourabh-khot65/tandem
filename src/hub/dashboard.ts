import { CLIENT_SCRIPT } from './dashboard-client.js';
import { STYLES } from './dashboard-styles.js';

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
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><rect width='24' height='24' rx='6' fill='%230b0b0d'/><circle cx='9.5' cy='12' r='5' fill='none' stroke='%233ecf8e' stroke-width='2.4'/><circle cx='14.5' cy='12' r='5' fill='none' stroke='%235b9dff' stroke-width='2.4'/></svg>">
<style>
${STYLES}</style>
</head>
<body>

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
    <div class="ws">
      <span class="ws-logo"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="9.5" cy="12" r="5" fill="none" stroke="var(--green)" stroke-width="2.2"/><circle cx="14.5" cy="12" r="5" fill="none" stroke="var(--blue)" stroke-width="2.2"/></svg></span>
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
          <label class="field"><span id="filterIc"></span><input id="actFilterIn" placeholder="Filter activity" spellcheck="false" aria-label="Filter activity"></label>
          <span class="flex1"></span>
          <span class="dim" id="feedCt">0 events</span>
        </div>
        <div id="activityFeed"></div>
      </section>
      <section class="panel" id="panelTasks" role="tabpanel">
        <div class="kanban">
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
