export const PAGE_HTML = `<!DOCTYPE html>
<html>
<head>
  __HEAD__
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; color: #1a1a1a; display: flex; flex-direction: column; height: 100vh; transition: opacity 0.2s ease-in-out; overflow-wrap: break-word; }
    button.icon-btn { font: inherit; cursor: pointer; width: 1.6rem; height: 1.6rem; padding: 0; display: inline-flex; align-items: center; justify-content: center; border: 1px solid #ccc; border-radius: 3px; background: #fff; position: relative; }
    button.toggle-btn { font: inherit; font-size: 0.85rem; cursor: pointer; display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.3rem 0.6rem; border: 1px solid #ccc; border-radius: 3px; background: #fff; }
    @media (hover: hover) { button.toggle-btn:hover { background: #f0f0f0; } }
    .toggle-btn-icon { display: inline-flex; width: 14px; height: 14px; flex-shrink: 0; }
    .toggle-btn-icon svg { width: 14px; height: 14px; }
    .view-switch { display: flex; border: 1px solid #ccc; border-radius: 3px; overflow: hidden; }
    .view-switch-option { font: inherit; font-size: 0.85rem; cursor: pointer; padding: 0.3rem 0.6rem; border: none; background: #fff; }
    .view-switch-option + .view-switch-option { border-left: 1px solid #ccc; }
    .view-switch-option.on { background: #eee; }
    @media (hover: hover) { .view-switch-option:not(.on):hover { background: #f0f0f0; } }
    @media (hover: hover) { button.icon-btn:hover { background: #f0f0f0; } }
    button.icon-btn svg { width: 14px; height: 14px; }
    button.icon-btn.pending { border-color: transparent; }
    button.icon-btn.pending::before {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: inherit;
      padding: 1px;
      background: conic-gradient(from var(--ants-angle, 0deg), #ccc, transparent 60%);
      -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      -webkit-mask-composite: xor;
      mask-composite: exclude;
      animation: marching-ants 0.8s linear infinite;
    }
    @property --ants-angle {
      syntax: "<angle>";
      inherits: false;
      initial-value: 0deg;
    }
    @keyframes marching-ants {
      to { --ants-angle: 360deg; }
    }
    #app { display: flex; flex-direction: column; height: 100%; }
    #topbar { display: flex; align-items: center; gap: 0.6rem; padding: 0.6rem 0.8rem; border-bottom: 1px solid #ddd; flex-shrink: 0; }
    #topbar h1 { font-size: 1.1rem; margin: 0 auto 0 0; }
    #topbar { overflow-x: auto; white-space: nowrap; }
    #topbar > * { flex-shrink: 0; }
    #body { display: flex; flex: 1; overflow: hidden; }
    #senders { width: clamp(200px, 33vw, 340px); overflow-y: auto; border-right: 1px solid #ddd; flex-shrink: 0; }
    .sender-pane { display: flex; flex: none; flex-direction: column; }
    .sender-pane #senders { flex: 1; padding-bottom: 0; }
    .sender-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem 0.8rem;
      padding-bottom: max(0.5rem, env(safe-area-inset-bottom, 0px));
      border-right: 1px solid #ddd;
      border-top: 1px solid #ddd;
      font-size: 0.85rem;
    }
    #senders :is(.sender-row, .load-more-btn) { box-sizing: border-box; min-height: 3.375rem; padding: 0.5rem 0.8rem; border-bottom: 1px solid #eee; }
    #senders .sender-row { display: flex; align-items: center; font-size: 0.85rem; cursor: pointer; white-space: nowrap; }
    #senders .sender-row:hover { background: #f5f5f5; }
    #senders .sender-row.selected { background: #e8f0fe; }
    #senders .sender-text { display: flex; flex-direction: column; overflow: hidden; flex: 1; }
    #senders .sender-display-name { overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
    #senders .sender-others-count { font-weight: 400; color: #666; }
    #senders .sender-name { overflow: hidden; text-overflow: ellipsis; }
    #senders .unread-count { color: #666; margin-left: 0.5rem; min-width: 1.2rem; text-align: right; }
    #senders .icon-btn { margin-left: 0.5rem; }
    .archived > *:not(.actions):not(.icon-btn) { opacity: 0.35; }
    #main { flex: 1; overflow-y: auto; }
    body.pwa #topbar { padding-top: calc(0.6rem + env(safe-area-inset-top, 0px) + 2rem); }
    #senders { padding-bottom: env(safe-area-inset-bottom, 0px); }
    #threads .rows { padding-bottom: env(safe-area-inset-bottom, 0px); }
    .load-more-btn { display: block; width: 100%; border: 0; border-radius: 0; background: #fff; font: inherit; text-align: center; cursor: pointer; }
    #senders .sender-name, #threads .date, .load-more-btn { color: #666; font-size: 0.8rem; }
    @media (hover: hover) { .load-more-btn:hover:not(:disabled) { background: #f5f5f5; } }
    .load-more-btn:disabled { cursor: default; color: #999; }
    #threads .header { display: none; }
    #threads { --thread-row-height: 3.375rem; }
    #threads :is(.row:not(.messages-row), .load-more-btn) { box-sizing: border-box; padding: 0.4rem 0.8rem; border-bottom: 1px solid #ddd; }
    #threads .row:not(.messages-row) { min-height: var(--thread-row-height); }
    #threads .load-more-btn { min-height: var(--pager-row-height, var(--thread-row-height)); }
    #threads .row {
      display: grid;
      grid-template-columns: 1fr auto;
      grid-template-areas: "subject subject" "date actions";
      gap: 0.2rem 0.8rem;
      padding: 0.4rem 0.8rem;
      border-bottom: 1px solid #ddd;
      font-size: 0.9rem;
    }
    #threads .cell { text-align: left; }
    #threads .messages-cell {
        display: flex;
        flex-direction: column;
        gap: 0.8rem;
    }
    #threads .row:not(.messages-row) { cursor: pointer; }
    #threads .row:not(.messages-row):hover { background: #f5f5f5; }
    #threads .row:not(.messages-row).open { background: #e8f0fe; }
    #threads .subject { grid-area: subject; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #threads .row.open .subject { overflow: visible; text-overflow: clip; white-space: normal; }
    #threads .date { grid-area: date; align-self: center; }
    #threads .count { display: none; }
    #threads .actions { grid-area: actions; white-space: nowrap; }
    #threads .actions .icon-btn + .icon-btn { margin-left: 0.3rem; }
    #threads .row.hidden-row { display: none; }
    #threads .messages-row { display: block; }
    .messages { overflow-x: auto; font-size: 0.85rem; }
    .messages + .messages { margin-top: 1rem; }
    .message-header { color: #333; font-size: 0.8rem; background: #eee; padding: 0.4rem 0.8rem; margin-bottom: 0.6rem; border-radius: 4px; }
    .message-header-row { display: flex; justify-content: space-between; }
    .message-header-row > * { min-width: 0; }
    .message-header-recipients { margin-top: 0.2rem; color: #666; }
    .message-from-name { font-weight: 600; }
    .message-body { padding: 0 0.8rem; word-wrap: break-word; }
    .message-body a { color: #1a73e8; }
    .message-body ul, .message-body ol { margin: 0; }
    .open-in-gmail { margin: 0 0.8rem; font-size: 0.8rem; color: #1a73e8; }
    @media (min-width: 700px) {
      #threads { --thread-row-height: 2.5rem; }
      #threads .header {
        display: grid;
        grid-template-columns: 1fr 7rem 2.5rem 6.5rem;
        color: #666;
        font-weight: 600;
        padding: 0.4rem 0.8rem;
        border-bottom: 1px solid #ddd;
        font-size: 0.9rem;
      }
      #threads .row {
        grid-template-columns: 1fr 7rem 2.5rem 6.5rem;
        grid-template-areas: "subject date count actions";
        align-items: center;
      }
      #threads .count { display: block; }
    }
  </style>
</head>
<body class="__BODY_CLASS__">
  <div id="app"></div>
  __SCRIPT__
</body>
</html>`;
