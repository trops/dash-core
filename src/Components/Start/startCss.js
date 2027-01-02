/**
 * The first screen's and home screen's look (first-screen PRD; drawings
 * 1-brand-new, 2-ai-connected, 3-home-few, 4-home-many). Colours are the
 * theme's own; --ink is the dashboard screen's text colour (homeCss).
 */
const ink = (pct) => `color-mix(in srgb,var(--ink) ${pct}%,transparent)`;
const S = '[data-design="aurora"] .dash-home .dash-start';

export const START_CSS = `
.dash-start{height:100%;min-height:0;display:flex;flex-direction:column;font-size:14px;line-height:20px}
.ds-scroll{overflow-y:auto;min-height:0}
.ds-col{width:100%;max-width:988px;margin:0 auto;padding:0 24px;box-sizing:border-box}
.ds-first{padding-top:44px;padding-bottom:24px}
.ds-muted{color:${ink(62)};font-size:13px;line-height:18px}
.ds-small{font-size:12px}
.ds-name{font-weight:500}
.ds-part{margin-top:26px}
.ds-three{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.ds-step{display:flex;align-items:center;gap:10px;font-size:15px;font-weight:600}
.ds-num{width:22px;height:22px;border-radius:50%;flex:none;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;background:${ink(10)}}
.ds-num[data-done="true"],.ds-ok{background:var(--green-soft);color:var(--green)}
.ds-title{font-size:24px;line-height:30px;font-weight:600}
.ds-hello{display:flex;align-items:center;gap:18px}.ds-hello p{font-size:15px;line-height:22px;margin-top:4px;color:${ink(75)}}
${S} .dr-card{border-radius:12px!important;box-shadow:none!important;backdrop-filter:none;-webkit-backdrop-filter:none;min-width:0}
${S} .dr-btn-secondary{height:34px;border:1px solid var(--hairline-strong)!important;font-size:13px!important;font-weight:500!important;flex:none}
.ds-idea{display:grid;grid-template-columns:1fr 34px 1fr 34px 1fr;align-items:start;padding:18px 20px}
.ds-idea-pic{height:36px;margin-bottom:8px;display:flex;align-items:center;gap:4px}
.ds-plus{text-align:center;font-size:18px;line-height:36px;color:${ink(62)}}
.ds-app{display:grid;grid-template-columns:20px 20px;grid-auto-rows:13px;gap:3px}.ds-app i{border:1.5px solid ${ink(50)};border-radius:3px}.ds-app i:first-child{grid-row:span 2;border-color:var(--accent)}
.ds-looks{display:flex;align-items:stretch;gap:12px;margin-top:10px}.ds-looks>.dr-card{flex:1}
.ds-line-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px}.ds-acts{display:flex;flex-wrap:wrap;gap:8px}.ds-recent,.ds-ais,.ds-jobs{margin-top:10px}
${S} .dr-segmented{padding:3px!important;border-radius:10px!important;flex:none}${S} .dr-segment{height:44px;padding:0 16px!important;font-size:13px!important}${S} .dr-segment-active,${S} .dr-segment-active:hover:not(:disabled){background:${ink(10)}!important}
.ds-theme{padding:9px 11px}.ds-theme span{display:block;font-size:12px;line-height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ds-theme[data-used="true"] svg{display:inline;color:var(--green)}
.ds-swatch{display:flex;gap:4px;margin-bottom:6px}.ds-swatch i{flex:1;height:12px;border-radius:3px}.ds-swatch i:first-child{flex:2}
.ds-ai{display:flex;align-items:center;gap:12px;padding:12px 14px;min-height:62px;box-sizing:border-box}.ds-ai>div{flex:1;min-width:0}
.ds-ok{height:34px;display:inline-flex;align-items:center;gap:6px;border-radius:8px;padding:0 11px;font-size:13px;font-weight:500;white-space:nowrap}
${S} .dr-card:has(.ds-ok),${S} .dr-card:has([data-used="true"]){border-color:color-mix(in srgb,var(--green) 55%,transparent)!important}
.ds-board{display:flex;flex-direction:column;height:100%}
.ds-pic{height:104px;flex:none;border-bottom:1px solid var(--hairline-strong);padding:10px;box-sizing:border-box}
.ds-words{padding:10px 12px 12px;display:flex;flex-direction:column;flex:1;min-width:0}.ds-words .ds-small{margin-top:auto;padding-top:8px}
.ds-line{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ds-grid{position:relative;height:100%}.ds-grid i{position:absolute;border:1px solid var(--hairline-strong);background:${ink(5)};border-radius:4px;box-sizing:border-box}
.ds-soon{opacity:.62}
.ds-sketch{display:grid;gap:6px;height:100%}.ds-sketch>span{border:1px solid var(--hairline-strong);border-radius:5px;padding:8px;display:flex;flex-direction:column;gap:6px;background:${ink(4)};overflow:hidden}
.ds-sketch b{display:block;height:6px;flex:none;border-radius:3px;background:${ink(28)}}.ds-sketch b:first-child{background:${ink(60)}}
.ds-month{display:grid;grid-template-columns:repeat(7,1fr);gap:3px}.ds-month i{height:9px;border-radius:2px;background:${ink(10)}}.ds-month i[data-on="1"]{background:var(--green);opacity:.65}.ds-month i[data-on="2"]{background:var(--accent)}
.ds-registry{display:flex;flex-direction:column;height:100%;padding:18px 16px 14px;box-sizing:border-box;gap:10px}.ds-registry .dr-btn{margin-top:auto}
.ds-links{display:flex;justify-content:center;gap:22px;margin-top:18px}.ds-links button{text-decoration:underline;text-underline-offset:3px;color:${ink(62)};font-size:13px}.ds-links button:hover{color:${ink(94)}}
.ds-ask{margin-top:18px;border:1px solid var(--hairline-strong);background:${ink(7)};border-radius:14px;padding:12px 14px}
.ds-ask:focus-within{border-color:${ink(40)}}
${S} .ds-ask textarea{background:transparent!important;border:0!important;box-shadow:none!important;outline:none!important;padding:0!important;font-size:15px!important;line-height:22px!important;min-height:30px;resize:none}
.ds-ask-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:4px}.ds-ask-send{margin-left:auto;display:flex;align-items:center;gap:8px}.ds-ask-send>.dr-btn{flex:none}
${S} .ds-ask-row .dr-btn-secondary{height:30px;border:0!important;font-size:12px!important;font-weight:400!important}
@container dash (max-width:760px){.ds-three{grid-template-columns:repeat(2,minmax(0,1fr))}.ds-looks{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}.ds-looks>.dr-segmented{grid-column:1/-1;justify-self:start}}
@container dash (max-width:520px){.ds-looks{grid-template-columns:repeat(2,minmax(0,1fr))}.ds-three{grid-template-columns:minmax(0,1fr)}.ds-idea{grid-template-columns:1fr;gap:12px}.ds-plus{display:none}}
`;
