/** Settings › Connections' own look. Text and surfaces mix from the theme's
 * text colour, so it works on every theme, light or dark. */
const mix = (pct) => `color-mix(in srgb,currentColor ${pct}%,transparent)`;
export const CSS = `
.bot-face{display:inline-grid;place-items:center;flex:none;border-radius:99px;background:${mix(12)};font-weight:600;letter-spacing:-.01em}
.cx{color:var(--text,inherit);position:relative;flex:1;min-height:0;overflow:auto;container-type:inline-size;padding:40px 48px 56px;font-size:14px;line-height:1.45;scrollbar-width:thin;scrollbar-color:${mix(20)} transparent}
.cx button{cursor:pointer}.cx :focus-visible,.cxo :focus-visible{outline:2px solid var(--focus-ring,currentColor);outline-offset:3px}
.cx h2,.cx h3,.cx b,.cxd h2{font-family:"Inter Variable",Inter,sans-serif}
.cx-top{display:flex;align-items:flex-end;gap:32px;margin-bottom:34px}.cx-top h2{font-weight:600;font-size:26px;line-height:1.2;letter-spacing:-.02em}.cx-top p{opacity:.65;font-size:15px;margin-top:4px}
.cx-own{height:46px;padding:0 18px;border-radius:14px;background:${mix(8)};font-weight:550}.cx-own:hover{background:${mix(13)}}.cx-top .cx-own{margin-left:-20px;flex:none}
.cx-sec{margin:0 0 16px}.cx-grid+.cx-sec{margin-top:40px;margin-bottom:4px}.cx-sub{margin-bottom:16px}.cx-note{margin-top:18px}
.cx-find{margin-left:auto;width:380px;height:46px;border-radius:14px;background:${mix(8)};padding:0 16px;display:flex;align-items:center;gap:10px}.cx-find svg{opacity:.55;flex:none}.cx-find input{flex:1;min-width:0;background:none;border:0;outline:0;color:inherit;font-size:14px;box-shadow:none;padding:0}.cx .cx-find input:focus-visible{outline:0}.cx-find:focus-within{box-shadow:0 0 0 2px #8f8f8a}
.cx h3{font-weight:600;font-size:15px;letter-spacing:-.01em}
.cx-mine{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:16px 0 44px}
.cx-card{border-radius:12px;padding:20px;text-align:left;background:${mix(5)};transition:background .15s}.cx-card:hover{background:${mix(9)}}
.cx-r{display:flex;align-items:center;gap:14px;min-width:0}.cx-r>span:last-child{min-width:0}.cx-card b{display:block;font-weight:600;font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cx-dim{opacity:.65;font-size:13px}
.cx-from{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:16px;min-width:0;font-size:12.5px}.cx-from code{font-family:ui-monospace,Menlo,monospace;opacity:.8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cx-from em{flex:none;font-style:normal;font-size:11.5px;padding:1px 8px;border-radius:99px;background:${mix(10)}}.cx-from em.ok{background:color-mix(in srgb,#3ddc97 22%,transparent)}
.cx-f{display:flex;align-items:center;margin-top:22px;font-size:13px;gap:8px;height:28px}
.cx-dot{width:8px;height:8px;border-radius:9px;background:#3ddc97;box-shadow:none;flex:none}.cx-dot.warning{background:#ffb545;box-shadow:none}.cx-dot.error{background:#ff5d5d;box-shadow:none}.cx-dot.muted{background:${mix(40)};box-shadow:none}
.cx-av{margin-left:auto;display:flex}.cx-av>span{margin-left:-6px}.cx-fix{margin-left:auto;background:#ffb545;color:#1b1200;font-weight:650;border-radius:9px;padding:5px 12px}
.cx-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:18px}.cx-bar h3{margin-right:16px}.cx-bar button{padding:7px 14px;border-radius:99px;opacity:.65;font-weight:500}.cx-bar button:hover{opacity:1}.cx-bar button[aria-pressed=true]{background:var(--accent-fill,#f2f3f7);color:var(--on-accent,#fff);opacity:1}
.cx-ways-on{display:flex;gap:6px;margin-left:auto}.cx-bar .cx-ways-on button{padding:6px 12px;font-size:13px;box-shadow:inset 0 0 0 1px ${mix(16)}}
.cx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(206px,1fr));gap:12px}
.cx-t{position:relative;border-radius:12px;padding:18px;text-align:left;background:${mix(4)};transition:.18s;min-height:148px;display:flex;flex-direction:column}
.cx-t:hover{background:${mix(9)}}
.cx-t b{font-weight:600;font-size:16px;margin-top:16px}.cx-t em{position:absolute;right:16px;top:18px;font-style:normal;font-weight:500;font-size:12px;opacity:.7;max-width:110px;text-align:right}.cx-t em.sign{opacity:1;color:var(--accent-text,var(--accent));font-weight:600;font-size:13px}.cx-t em small{display:block;font-size:11.5px;font-weight:500;color:var(--text,currentColor);opacity:.65;margin-top:3px}.cx-by{opacity:.9;margin-bottom:2px}
.cx-ic{width:48px;height:48px;border-radius:13px;display:grid;place-items:center;flex:none;background:var(--i);color:var(--g);box-shadow:inset 0 1px 0 #ffffff40,0 4px 12px #0005;font:600 22px "Inter Variable",Inter,sans-serif}.cx-ic svg{width:54%;height:54%;fill:var(--g)}
.cx-else{margin-top:34px;display:flex;flex-wrap:wrap;gap:20px}.cx-else span{opacity:.6}.cx-else button{font-weight:550;text-decoration:underline;text-decoration-color:${mix(25)};text-underline-offset:5px}
.cx-none{padding:50px 0 10px;font-size:16px}.cx-none p{opacity:.65;margin-bottom:18px}
@container (max-width:820px){.cx-mine{grid-template-columns:repeat(2,minmax(0,1fr))}.cx-top{flex-wrap:wrap;gap:16px}.cx-find{margin-left:0;flex:1;width:auto}.cx-top .cx-own{margin-left:0}}
.cxo{position:fixed;inset:0;background:#07080cd9;display:grid;place-items:center;z-index:60;color:#f2f3f7;font-size:14px;line-height:1.45}
.cxd{width:880px;max-width:calc(100% - 60px);max-height:calc(100% - 60px);border-radius:16px;overflow:hidden;display:grid;grid-template-columns:1fr 1fr;background:#232322;box-shadow:0 50px 140px #000;animation:cxup .25s cubic-bezier(.2,.9,.3,1)}@keyframes cxup{from{opacity:0;transform:translateY(18px) scale(.985)}}
.cx-L{padding:40px;background:#2b2b29;display:flex;flex-direction:column}.cx-L .cx-ic{width:76px;height:76px;border-radius:21px;font-size:34px}.cx-L h2{font-weight:600;font-size:32px;line-height:1.1;letter-spacing:-.02em;margin:26px 0 24px}
.cx-L li{list-style:none;padding:9px 0;font-size:15px;display:flex;gap:12px}.cx-L li:before{content:"";width:7px;height:7px;margin-top:8px;border-radius:9px;background:#fff;flex:none}.cx-L p{margin-top:auto;padding-top:26px;color:#ffffffb8;font-size:13px}
.cx-R{padding:40px;display:flex;flex-direction:column;min-height:430px;overflow:auto}.cx-R label{font-weight:600;font-size:15px;display:block}.cx-key{display:flex}.cx-key button{margin-left:auto;color:#d8d6cf;font-weight:550;text-decoration:underline;text-underline-offset:3px}
.cx-R input{height:52px;border-radius:14px;background:#1b1b1a;color:#f2f3f7;border:0;padding:0 16px;margin:10px 0 22px;width:100%;box-shadow:inset 0 0 0 1px #ffffff1f}.cx-R input:focus{outline:0;box-shadow:inset 0 0 0 2px #8f8f8a}
.cx-go{height:52px;border-radius:14px;background:var(--accent-fill,#f2f3f7);color:var(--on-accent,#fff);font-weight:650;font-size:15px;margin-top:auto;flex:none}.cx-go:hover{filter:brightness(1.08)}.cx-go:disabled{opacity:.35;cursor:default}.cx-x{height:44px;color:#a5a39c;margin-top:6px;flex:none}
.cx-ways{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:24px}.cx-ways button{border-radius:12px;padding:12px;display:block;text-align:left;box-shadow:inset 0 0 0 1px #ffffff24}.cx-ways b{display:block;font-weight:600;font-size:15px}.cx-ways span{font-size:12px;opacity:.7;letter-spacing:-.01em;white-space:nowrap}.cx-ways button[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--accent,#f2f3f7);background:var(--accent-soft,#ffffff14)}
.cx-wait{display:flex;align-items:center;gap:12px;margin:30px 0;font-size:15px}.cx-wait i{width:18px;height:18px;border-radius:50%;border:2px solid #ffffff30;border-top-color:var(--accent,#fff);animation:cxsp 1s linear infinite}@keyframes cxsp{to{transform:rotate(1turn)}}
.cx-folder{height:52px;width:100%;border-radius:14px;border:1px dashed #ffffff45;padding:0 16px;margin:10px 0 22px;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cx-warn{background:#ffb5451f;color:#ffd79a;border-radius:12px;padding:12px 14px;margin-bottom:18px}.cx-warn button{display:block;margin-top:8px;padding:0;color:inherit;font-weight:600;text-decoration:underline;text-underline-offset:3px}
.cx-err{background:#ff5d5d26;color:#ffb3b3;border-radius:12px;padding:11px 14px;margin-bottom:16px}
.cx-R h2{font-weight:600;font-size:26px;margin-bottom:6px}.cx-pick{display:flex;gap:8px;flex-wrap:wrap;margin:22px 0 26px}.cx-pick button{display:flex;align-items:center;gap:9px;padding:8px 14px 8px 8px;border-radius:13px;background:#343432;font-weight:550}.cx-pick button[aria-pressed=true]{background:var(--accent-fill,#f2f3f7);color:var(--on-accent,#fff)}.cx-pick button:disabled{opacity:.4;cursor:default}
@media(prefers-reduced-motion:reduce){.cx *,.cxd{animation:none!important;transition:none!important}}
`;
