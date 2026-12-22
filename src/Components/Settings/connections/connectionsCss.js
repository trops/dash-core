/** Settings › Connections' own look. Text and surfaces mix from the theme's
 * text colour, so it works on every theme, light or dark. */
const mix = (pct) => `color-mix(in srgb,currentColor ${pct}%,transparent)`;
export const CSS = `
.bot-face{display:inline-grid;place-items:center;flex:none;border-radius:99px;background:${mix(12)};font-weight:600;letter-spacing:-.01em}
.cx{position:relative;flex:1;min-height:0;overflow:auto;container-type:inline-size;padding:40px 48px 56px;font-size:14px;line-height:1.45;scrollbar-width:thin;scrollbar-color:${mix(20)} transparent}
.cx button{cursor:pointer}.cx :focus-visible,.cxo :focus-visible{outline:2px solid #8b8cff;outline-offset:3px}
.cx h2,.cx h3,.cx b,.cxd h2{font-family:"Inter Variable",Inter,sans-serif}
.cx-top{display:flex;align-items:flex-end;gap:32px;margin-bottom:34px}.cx-top h2{font-weight:600;font-size:26px;line-height:1.2;letter-spacing:-.02em}.cx-top p{opacity:.65;font-size:15px;margin-top:4px}
.cx-find{margin-left:auto;width:300px;height:46px;border-radius:14px;background:${mix(8)};padding:0 16px;display:flex;align-items:center;gap:10px}.cx-find svg{opacity:.55;flex:none}.cx-find input{flex:1;min-width:0;background:none;border:0;outline:0;color:inherit;font-size:14px;box-shadow:none;padding:0}.cx .cx-find input:focus-visible{outline:0}.cx-find:focus-within{box-shadow:0 0 0 2px #8f8f8a}
.cx h3{font-weight:600;font-size:15px;letter-spacing:-.01em}
.cx-mine{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:16px 0 44px}
.cx-card{border-radius:12px;padding:20px;text-align:left;background:${mix(5)};transition:background .15s}.cx-card:hover{background:${mix(9)}}
.cx-r{display:flex;align-items:center;gap:14px;min-width:0}.cx-r>span:last-child{min-width:0}.cx-card b{display:block;font-weight:600;font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cx-dim{opacity:.65;font-size:13px}
.cx-f{display:flex;align-items:center;margin-top:22px;font-size:13px;gap:8px;height:28px}
.cx-dot{width:8px;height:8px;border-radius:9px;background:#3ddc97;box-shadow:none;flex:none}.cx-dot.warning{background:#ffb545;box-shadow:none}.cx-dot.error{background:#ff5d5d;box-shadow:none}.cx-dot.muted{background:${mix(40)};box-shadow:none}
.cx-av{margin-left:auto;display:flex}.cx-av>span{margin-left:-6px}.cx-fix{margin-left:auto;background:#ffb545;color:#1b1200;font-weight:650;border-radius:9px;padding:5px 12px}
.cx-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:18px}.cx-bar h3{margin-right:16px}.cx-bar button{padding:7px 14px;border-radius:99px;opacity:.65;font-weight:500}.cx-bar button:hover{opacity:1}.cx-bar button[aria-pressed=true]{background:#f2f3f7;color:#0b0c12;opacity:1}
.cx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(206px,1fr));gap:12px}
.cx-t{position:relative;border-radius:12px;padding:18px;text-align:left;background:${mix(4)};transition:.18s;min-height:148px;display:flex;flex-direction:column}
.cx-t:hover{background:${mix(9)}}
.cx-t b{font-weight:600;font-size:16px;margin-top:16px}.cx-t em{position:absolute;right:16px;top:18px;font-style:normal;font-weight:600;font-size:13px;opacity:0;transform:translateX(-4px);transition:.18s}.cx-t:hover em,.cx-t:focus-visible em{opacity:1;transform:none}
.cx-ic{width:48px;height:48px;border-radius:13px;display:grid;place-items:center;flex:none;background:var(--i);color:var(--g);box-shadow:inset 0 1px 0 #ffffff40,0 4px 12px #0005;font:600 22px "Inter Variable",Inter,sans-serif}.cx-ic svg{width:54%;height:54%;fill:var(--g)}
.cx-else{margin-top:34px;display:flex;flex-wrap:wrap;gap:20px}.cx-else span{opacity:.6}.cx-else button{font-weight:550;text-decoration:underline;text-decoration-color:${mix(25)};text-underline-offset:5px}
.cx-none{grid-column:1/-1;padding:50px 0;opacity:.65;font-size:16px}
@container (max-width:820px){.cx-mine{grid-template-columns:repeat(2,minmax(0,1fr))}.cx-top{flex-wrap:wrap}.cx-find{margin-left:0;width:100%}}
.cxo{position:fixed;inset:0;background:#07080cd9;display:grid;place-items:center;z-index:60;color:#f2f3f7;font-size:14px;line-height:1.45}
.cxd{width:880px;max-width:calc(100% - 60px);max-height:calc(100% - 60px);border-radius:16px;overflow:hidden;display:grid;grid-template-columns:1fr 1fr;background:#232322;box-shadow:0 50px 140px #000;animation:cxup .25s cubic-bezier(.2,.9,.3,1)}@keyframes cxup{from{opacity:0;transform:translateY(18px) scale(.985)}}
.cx-L{padding:40px;background:#2b2b29;display:flex;flex-direction:column}.cx-L .cx-ic{width:76px;height:76px;border-radius:21px;font-size:34px}.cx-L h2{font-weight:600;font-size:32px;line-height:1.1;letter-spacing:-.02em;margin:26px 0 24px}
.cx-L li{list-style:none;padding:9px 0;font-size:15px;display:flex;gap:12px}.cx-L li:before{content:"";width:7px;height:7px;margin-top:8px;border-radius:9px;background:#fff;flex:none}.cx-L p{margin-top:auto;padding-top:26px;color:#ffffffb8;font-size:13px}
.cx-R{padding:40px;display:flex;flex-direction:column;min-height:430px;overflow:auto}.cx-R label{font-weight:600;font-size:15px;display:block}.cx-key{display:flex}.cx-key button{margin-left:auto;color:#d8d6cf;font-weight:550;text-decoration:underline;text-underline-offset:3px}
.cx-R input{height:52px;border-radius:14px;background:#1b1b1a;color:#f2f3f7;border:0;padding:0 16px;margin:10px 0 22px;width:100%;box-shadow:inset 0 0 0 1px #ffffff1f}.cx-R input:focus{outline:0;box-shadow:inset 0 0 0 2px #8f8f8a}
.cx-go{height:52px;border-radius:14px;background:#f2f3f7;color:#0b0c12;font-weight:650;font-size:15px;margin-top:auto;flex:none}.cx-go:hover{background:#fff}.cx-go:disabled{opacity:.35;cursor:default}.cx-x{height:44px;color:#a5a39c;margin-top:6px;flex:none}
.cx-err{background:#ff5d5d26;color:#ffb3b3;border-radius:12px;padding:11px 14px;margin-bottom:16px}
.cx-R h2{font-weight:600;font-size:26px;margin-bottom:6px}.cx-pick{display:flex;gap:8px;flex-wrap:wrap;margin:22px 0 26px}.cx-pick button{display:flex;align-items:center;gap:9px;padding:8px 14px 8px 8px;border-radius:13px;background:#343432;font-weight:550}.cx-pick button[aria-pressed=true]{background:#f2f3f7;color:#1b1b1a}.cx-pick button:disabled{opacity:.4;cursor:default}
@media(prefers-reduced-motion:reduce){.cx *,.cxd{animation:none!important;transition:none!important}}
`;
