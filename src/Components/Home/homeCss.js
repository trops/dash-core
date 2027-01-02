/**
 * The dashboard screen's look (John, 2026-12-21; the Claude desktop app is
 * the bar): neutral surfaces, one typeface, text first, hairlines instead of
 * boxes, colour only for what needs you. Status colours and focus rings
 * still come from the theme.
 */
const H = '[data-design="aurora"] .dash-home';
const LIGHT = '[data-design="aurora"][data-mode="light"] .dash-home';
const R = `${H} [data-testid="planner-rail"]`;
const ink = (pct) => `color-mix(in srgb,var(--ink) ${pct}%,transparent)`;
const sans =
  '"Inter Variable",Inter,-apple-system,BlinkMacSystemFont,sans-serif';

/**
 * Dashboard settings › General › Space between widgets: on, or edge to edge
 * (square corners, a thin line between cells). A widget that draws its own
 * card follows it with --widget-background, --widget-border, --widget-radius
 * and --widget-cover (a solid match for its background).
 */
const EDGE = `${H}[data-widget-spacing="off"]`;
const SPACED = `${H}[data-widget-spacing="on"]`;
/** The dashboard's setting, for the screen's data-widget-spacing. */
export const spacingOf = (workspace) =>
  workspace && workspace.widgetSpacing === false ? "off" : "on";
/** What fills a cell: a widget's own panel, or the message in its place. */
const CARDS =
  '.dr-panel,[data-testid="widget-connections"],[data-testid="widget-paused"],[data-testid="provider-needs-setup"]';

export const HOME_CSS = `
[data-mode="dark"]{color-scheme:dark}
.dash-own-clear::-webkit-search-cancel-button{display:none}
${H}{--ink:#f3f2ee;--page:var(--chat-stage);--side:color-mix(in srgb,var(--raised) 55%,transparent);background:transparent;color:${ink(92)};font-family:${sans};-webkit-font-smoothing:antialiased}
${LIGHT}{--ink:#1c1b19;}
${H} *{scrollbar-width:thin;scrollbar-color:${ink(20)} transparent}
${H} :is(h1,h2,h3,h4,.dr-heading,.dr-subheading,button,input,textarea){font-family:${sans}!important}
${H} :is(.dr-role-text,.dr-heading,.dr-subheading){color:${ink(94)}!important}${H} .dr-role-muted{color:${ink(58)}!important}
.bot-face{display:inline-grid;place-items:center;flex:none;border-radius:99px;background:${ink(12)};color:${ink(80)};font-weight:600;letter-spacing:-.01em}

.dash-grip{position:absolute;top:0;bottom:0;width:10px;cursor:col-resize;touch-action:none;z-index:5}.dash-grip[data-side="right"]{right:0}.dash-grip[data-side="left"]{left:-5px}
.dash-grip:after{content:"";position:absolute;inset:0 4px;background:transparent;transition:background .15s}.dash-grip:hover:after,.dash-grip:focus-visible:after,.dash-grip:active:after{background:${ink(40)}}

${H} .dr-rail{background:var(--side)!important;border:0!important;border-right:1px solid ${ink(8)}!important;position:relative}
${H} .dr-rail:not(.w-12){width:var(--rail-w,272px)!important;transition:none!important}
${H} .dr-rail .dr-subheading{font-size:16px!important;font-weight:600!important;letter-spacing:-.01em!important}
${H} .dr-rail .dr-btn-icon{background:transparent!important;border:0!important;border-radius:8px!important;color:${ink(70)}!important}${H} .dr-rail .dr-btn-icon:hover{background:${ink(9)}!important}
${H} .dr-rail input{height:36px!important;border:0!important;border-radius:8px!important;background:${ink(6)}!important;font-size:14px!important}
${H} .dr-rail .dr-section-label{font:500 13px/1.4 ${sans}!important;letter-spacing:0!important;text-transform:none!important;color:${ink(50)}!important;padding:18px 10px 6px!important}
${H} .dr-sidebar-item{border-radius:8px!important;padding:7px 10px!important;gap:10px!important;font-size:14px!important;line-height:20px!important;font-weight:400!important;color:${ink(88)}!important;background:transparent!important}
${H} .dr-sidebar-item:hover{background:${ink(6)}!important}
${H} .dr-sidebar-item[data-active="true"]{background:var(--accent-soft)!important;color:${ink(98)}!important}
${H} .dr-sidebar-item .truncate{overflow:visible!important;white-space:normal!important}

${H} .dr-rail.w-12 [data-testid="dash-nav"]>div:first-child{padding:15px 0 0!important}${H} .dr-rail [data-testid="dash-nav"]>div:nth-child(2)>div:first-child{padding-left:10px!important;padding-right:0!important}
${H} .dr-sidebar-footer{padding:8px 12px 12px!important}${H} [data-testid="dash-nav-account-row"] button[aria-label^="Account"]:not([data-icon-only]){padding-left:7px!important;gap:8px!important}${H} [data-testid="dash-nav-account-row"] .dr-chat-avatar{width:22px!important;height:22px!important;background:${ink(14)}!important;color:${ink(80)}!important}
${H} [data-testid="lead-dock"] button{border:0!important;border-radius:9px!important;background:transparent!important;box-shadow:none!important}${H} [data-testid="lead-dock"] button:hover{background:${ink(9)}!important}
${H} .dr-header{padding:14px 28px 2px!important}
${H} .dr-header .dr-subheading{font-size:20px!important;line-height:28px!important;font-weight:600!important;letter-spacing:-.015em!important}
${H} :is(.dr-header,.dash-team-top) button:not(.dr-btn-primary){border:0!important;background:transparent!important;border-radius:8px!important;min-height:32px;color:${ink(75)}!important;font-size:14px!important;font-weight:450!important;box-shadow:none!important}
${H} :is(.dr-header,.dash-team-top) button:not(.dr-btn-primary):hover{background:${ink(8)}!important;color:${ink(96)}!important}

.dash-team{box-sizing:border-box;min-height:39px;padding:0 28px 16px;border-bottom:1px solid ${ink(8)}}
.dash-team-top{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;font-size:14px}

${H} .dr-btn-secondary:not([aria-pressed="true"],.dr-btn-danger){background:${ink(8)}!important;border:0!important;border-radius:8px!important;color:${ink(92)}!important;box-shadow:none!important}${H} .dr-btn-secondary:not([aria-pressed="true"],.dr-btn-danger):hover{background:${ink(14)}!important}
${H} .dr-btn-icon:not(.dr-btn-primary,[aria-pressed="true"],[data-danger="true"]){background:transparent!important;border:0!important;color:${ink(70)}!important}${H} .dr-btn-icon:not([aria-pressed="true"]):hover{background:${ink(9)}!important}
${H} .dr-badge[data-state="neutral"]{background:${ink(8)}!important;color:${ink(62)}!important}
${H} .dr-chat-card,${H} .dr-role-well{background:${ink(5)}!important}
${SPACED} .dr-grid{--widget-background:var(--raised);--widget-cover:var(--raised);--widget-border:1px solid var(--hairline);--widget-radius:var(--r-lg,12px);padding:16px!important}${SPACED} .dr-grid-gap{gap:12px!important}${SPACED} .dr-grid .dr-grid{padding:0!important}
${SPACED} .dr-grid :is(${CARDS}){background:var(--widget-background)!important;border:var(--widget-border)!important;border-radius:var(--widget-radius)!important;box-shadow:none!important;-webkit-backdrop-filter:none;backdrop-filter:none}
${SPACED} .dr-grid .dr-panel{padding:16px!important}${SPACED} .dr-grid [data-testid="widget-stopped"]{background:var(--raised)!important}
${SPACED} .dr-grid .dr-panel .dr-panel{background:transparent!important;border:0!important;border-radius:0!important}
${EDGE} .dr-grid{--widget-background:transparent;--widget-cover:var(--bg);--widget-border:0;--widget-radius:0;gap:0!important;padding:0!important}
${H} .dr-grid [data-testid="widget-frame-edge"]{border-radius:var(--widget-radius)!important}
${EDGE} .dr-grid>[data-cell]{border-right:1px solid ${ink(8)};border-bottom:1px solid ${ink(8)}}
${EDGE} .dr-grid [data-testid="preview-empty-cell"]{margin:12px 16px;width:calc(100% - 32px)!important;height:calc(100% - 24px)!important}
${EDGE} .dr-grid :is([data-testid="widget-paused"],[data-testid="widget-stopped"]).rounded-xl{border:0!important;border-radius:0!important;padding:24px 28px!important}
${EDGE} .dr-grid .dr-panel{background:transparent!important;border:0!important;border-radius:0!important;padding:24px 28px!important;box-shadow:none!important;-webkit-backdrop-filter:none;backdrop-filter:none}
${H} .dr-grid .dr-role-muted.truncate::first-letter{text-transform:uppercase}
${H} .dr-list-row-title{white-space:normal!important;overflow:visible!important}

${R}[data-expanded="false"]{position:relative;border-left:1px solid ${ink(8)}}
${R}>.dr-panel{border:0!important;background:var(--page)!important;box-shadow:none!important;-webkit-backdrop-filter:none;backdrop-filter:none}
${R}[data-expanded="true"]>.dr-panel{border:1px solid ${ink(14)}!important;box-shadow:0 30px 90px #0008!important}
${H} [data-testid="planner-rail-head"]{border:0!important;padding:13px 14px 5px 24px!important}${H} [data-testid="planner-rail-head"] .dr-panel-head-title{font-size:15px!important;font-weight:600!important}
${R} :is(.dr-chat-shell,.dr-chat-stage){background:transparent!important;border-color:${ink(8)}!important}
${R} div:has(>.dr-segmented){padding:1px 13px 9px!important;border-bottom:1px solid ${ink(8)}}
${R} [data-testid="rail-lead-head"]{padding:14px 24px 4px!important}
${R} .dr-segmented{background:transparent!important;border:0!important;padding:0!important;gap:2px!important;justify-content:flex-start!important}
${R} .dr-segment{flex:none!important;border-radius:8px!important;padding:5px 11px!important;font-weight:450!important;color:${ink(58)}!important;background:transparent!important}
${R} .dr-segment-active{background:var(--accent-soft)!important;color:var(--accent-text)!important}
${R} [data-testid="ask-step"]>div:first-child>div{gap:18px!important;padding:18px 24px 28px!important;max-width:760px;margin:0 auto}
${R} .dr-chat-reply{background:transparent!important;border:0!important;padding:0!important;font-size:15px!important;line-height:1.6!important;max-width:none!important;color:${ink(92)}!important}
${R} .dr-chat-row-reply>*{max-width:100%!important}
${R} .dr-chat-you{background:${ink(9)}!important;color:${ink(94)}!important;border:0!important;border-radius:14px!important;padding:11px 16px!important;font-size:15px!important;line-height:1.55!important}
${R} .dr-chat-avatar{background:${ink(12)}!important;color:${ink(80)}!important}
${R} [data-testid="workspace-build-event"]{font-size:14px!important;gap:10px!important}${R} [data-testid="workspace-build-event"] span{font-family:${sans}!important;padding-top:0!important;padding-bottom:0!important;color:${ink(58)}!important}${R} [data-testid="workspace-build-event"] span+span{border:0!important;padding:0!important}
${R} [data-testid="workspace-about"]{border:0!important;padding:0!important}${R} div:has(>[data-testid="workspace-about"]){border:0!important;padding:12px 24px 8px!important}
${R} .dr-section-label{font:600 14px/1.4 ${sans}!important;letter-spacing:0!important;text-transform:none!important;color:${ink(92)}!important}
${R} :is(.dr-card,[data-testid="workspace-build-card"],[data-testid="workspace-plan-card"]>button){background:${ink(4)}!important;border:1px solid ${ink(9)}!important;border-radius:12px!important}
${R} .dr-chat-composer{border:0!important;padding:8px 24px 20px!important;max-width:760px;margin:0 auto}
${H} [data-testid="rail-suggestions"] button{background:transparent!important;border:1px solid ${ink(12)}!important;border-radius:9px!important;padding:6px 11px!important;color:${ink(70)}!important;font-weight:400!important}${H} [data-testid="rail-suggestions"] button:hover{background:${ink(7)}!important;color:${ink(96)}!important}
${R} .dr-chat-composer>div:last-child{background:${ink(7)};border-radius:14px;padding:6px;align-items:flex-end;margin-top:4px;box-shadow:inset 0 0 0 1px ${ink(9)}}${R} .dr-chat-composer>div:last-child:focus-within{box-shadow:inset 0 0 0 1px ${ink(26)}}
${R} .dr-chat-composer textarea{background:transparent!important;border:0!important;box-shadow:none!important;min-height:40px;padding:9px 11px!important;font-size:15px!important}
${R} .dr-chat-composer .dr-btn-primary{border:0!important;border-radius:9px!important;height:38px;box-shadow:none!important}
${H} [data-testid="lead-dock"]{background:var(--side)!important;border-left:1px solid ${ink(8)}!important}${H} [data-testid="lead-dock"] .dr-chat-avatar{background:${ink(12)}!important}

.brief{max-width:760px}.brief h4{font-size:17px;font-weight:600;line-height:1.5;letter-spacing:-.01em;margin:4px 0 20px;color:${ink(96)}}
.brief dl{display:grid;grid-template-columns:minmax(84px,auto) 1fr;gap:9px 24px;font-size:14.5px;line-height:1.55}.brief dt{color:${ink(50)}}.brief dd{overflow-wrap:anywhere;color:${ink(88)}}
.brief h5{font-size:15px;font-weight:600;margin:28px 0 6px;color:${ink(96)}}.brief ol{counter-reset:b}.brief li{counter-increment:b;display:grid;grid-template-columns:20px 1fr;padding:5px 0;font-size:14.5px;line-height:1.6;overflow-wrap:anywhere;color:${ink(88)}}.brief li:before{content:counter(b);color:${ink(45)}}
.brief-chips{display:flex;flex-wrap:wrap;gap:4px 14px}
.brief>button{margin-top:22px;font-size:13.5px;color:${ink(55)}}.brief>button:hover{color:${ink(96)}}

.jobrun{display:flex;flex-direction:column;gap:18px}.jobrun-title{font-size:17px;font-weight:600;line-height:1.5;letter-spacing:-.01em;color:${ink(96)}}
.jobrun-step{display:flex;gap:12px;align-items:flex-start;padding:6px 0}.jobrun-step b{font-size:14.5px;font-weight:500;line-height:28px;display:block}.jobrun-step p{font-size:14px;color:${ink(58)};line-height:1.55;overflow-wrap:anywhere}
.jobrun-act{display:flex;gap:8px}

[data-design="aurora"] [role="dialog"]{--ink:#f3f2ee}[data-design="aurora"][data-mode="light"] [role="dialog"]{--ink:#1c1b19}
[data-design="aurora"] [role="dialog"] :is(.dr-heading,.dr-subheading,h1,h2,h3){font-family:${sans}!important;letter-spacing:-.015em!important}
[data-design="aurora"] [role="dialog"] .dr-section-label{font:600 13px/1.4 ${sans}!important;letter-spacing:0!important;text-transform:none!important}
[data-design="aurora"] [role="dialog"] nav .dr-section-label{font:600 11px/1.4 ${sans}!important;letter-spacing:.07em!important;text-transform:uppercase!important;color:${ink(50)}!important;padding:22px 8px 6px!important}
[data-design="aurora"] :is(.dr-btn-primary,.dr-btn-primary *,.dr-btn-icon-primary){color:var(--on-accent,#fff)!important}
.dr-chat-avatar:has([data-testid="bot-character"],.bot-face){background:transparent!important}
[data-design="aurora"] .dr-chat-you{--ink:#f3f2ee;background:${ink(9)}!important;color:${ink(94)}!important;border:0!important}[data-design="aurora"][data-mode="light"] .dr-chat-you{--ink:#1c1b19}
[data-design="aurora"] .dr-switch[data-checked="true"] .dr-switch-knob{background:var(--on-accent,#fff)!important}
[data-design="aurora"] [role="dialog"] .dr-sidebar-item{border-radius:8px!important}
[data-design="aurora"] [role="dialog"] :is(.dr-sidebar,.dr-chat-shell,nav,aside){background:var(--raised)!important}
[data-design="aurora"] [role="dialog"] input[type="search"],[data-design="aurora"] [role="dialog"] .dr-sidebar input{border-color:transparent!important;background:${ink(6)}!important}
[data-design="aurora"] [role="dialog"] .dr-sidebar-item[data-active="true"]{background:var(--accent-soft)!important;color:var(--ink)!important}
`;
