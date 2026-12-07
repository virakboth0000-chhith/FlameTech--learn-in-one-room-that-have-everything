/* FlameTech - Mini Cinder (v2)
   ---------------------------------------------------------------------------
   ONE shared widget for every FlameTech page.

   - Inside the React shell it lives in the shell itself (index.html loads this
     file), so it survives page changes and keeps the chat open.
   - On a page opened on its own (e.g. /Flametech.html) ft-taskbar-add.js loads
     this file, so the same widget shows up there too.
   - Pages that sit inside the shell's iframe only get the little "spawn"
     button next to the AI composer; they never build a second copy.

   The UI is drawn inside a Shadow DOM so no page CSS can break it.
   Public API: window.FTMiniCinder  (isSpawned / setSpawned / open / close ...)
   --------------------------------------------------------------------------- */
(function () {
  'use strict';
  if (window.__ftMiniCinderLoaded) return;
  window.__ftMiniCinderLoaded = true;

  var KEY_ACTIVE = 'ft-mini-cinder-active';
  var KEY_POS = 'ft-mini-cinder-position';
  var KEY_HIST = 'ft-mini-cinder-history';

  var isTop = (function () { try { return window.top === window; } catch (e) { return false; } })();

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* A user refresh starts with Mini Cinder tucked away (as before). Moving
     between pages is a normal navigation, so it keeps following you. */
  if (isTop) {
    try {
      var nav = performance.getEntriesByType('navigation')[0];
      if (nav && nav.type === 'reload') {
        lsDel(KEY_ACTIVE);
        try { sessionStorage.removeItem(KEY_ACTIVE); } catch (e) { /* ignore */ }
      }
    } catch (e) { /* ignore */ }
  }

  function getApi() {
    if (isTop) return window.FTMiniCinder || null;
    try { return window.top.FTMiniCinder || null; } catch (e) { return null; }
  }

  /* -------------------------------------------------------------------------
     Icons + robot face
     ------------------------------------------------------------------------- */
  var ICONS = {
    plus: '<path d="M5 12h14M12 5v14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    up: '<path d="m5 12 7-7 7 7M12 19V5"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.5" fill="currentColor" stroke="none"/>',
    copy: '<rect width="13" height="13" x="9" y="9" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    retry: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    ext: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    max: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    min: '<path d="m14 10 7-7M20 10h-6V4M3 21l7-7M4 14h6v6"/>',
    bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/>',
    code: '<path d="m18 16 4-4-4-4M6 8l-4 4 4 4M14.5 4l-5 16"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>'
  };
  function ic(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
  }
  function bot(live) {
    return '<svg class="bot' + (live ? ' live' : '') + '" data-state="idle" viewBox="0 0 96 96" aria-hidden="true">' +
      '<rect class="b-shell" x="7" y="8" width="82" height="80" rx="20"/>' +
      '<rect class="b-frame" x="15" y="20" width="66" height="52" rx="14"/>' +
      '<rect class="b-screen" x="22" y="27" width="52" height="38" rx="10"/>' +
      '<g class="e e-idle"><path d="M30 43q7-10 14 0m8 0q7-10 14 0"/></g>' +
      '<g class="e e-think"><circle cx="35" cy="46" r="3.4"/><circle cx="48" cy="46" r="3.4"/><circle cx="61" cy="46" r="3.4"/></g>' +
      '<g class="e e-err"><path d="m31 38 10 10m0-10L31 48m24-10 10 10m0-10L55 48"/></g>' +
      '</svg>';
  }
  /* same face with inline colours, for the spawn button that lives in page DOM */
  var BOT_STATIC = '<svg viewBox="0 0 96 96" aria-hidden="true"><rect x="7" y="8" width="82" height="80" rx="20" fill="#effffb"/><rect x="15" y="20" width="66" height="52" rx="14" fill="#073b36"/><rect x="22" y="27" width="52" height="38" rx="10" fill="#041b20"/><path d="M30 43q7-10 14 0m8 0q7-10 14 0" fill="none" stroke="#05d9a1" stroke-width="4" stroke-linecap="round"/></svg>';

  /* -------------------------------------------------------------------------
     Tiny, safe Markdown renderer (everything is escaped first)
     ------------------------------------------------------------------------- */
  function inline(s) {
    s = esc(s);
    var codes = [];
    s = s.replace(/`([^`\n]+)`/g, function (_, c) { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*(?!\s)([^*\n]*[^*\s])\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return s.replace(/\u0000(\d+)\u0000/g, function (_, i) { return '<code>' + codes[i] + '</code>'; });
  }

  function codeBlock(lang, body) {
    var label = esc((lang || 'code').slice(0, 20));
    return '<div class="code"><div class="code-h"><span>' + label + '</span>' +
      '<button type="button" class="cp" data-copy-code aria-label="Copy code">' + ic('copy') + '<span>Copy</span></button></div>' +
      '<pre><code>' + esc(body.replace(/\n$/, '')) + '</code></pre></div>';
  }

  function splitRow(line) {
    return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
  }

  function textBlock(t) {
    var lines = t.replace(/\r/g, '').split('\n');
    var html = '', para = [], list = null, quote = [], i = 0;
    function flushP() {
      if (para.length) { html += '<p>' + inline(para.join('\n')).replace(/\n/g, '<br>') + '</p>'; para = []; }
    }
    function flushList() { if (list) { html += '</' + list + '>'; list = null; } }
    function flushQ() {
      if (quote.length) { html += '<blockquote>' + inline(quote.join('\n')).replace(/\n/g, '<br>') + '</blockquote>'; quote = []; }
    }
    function flushAll() { flushP(); flushList(); flushQ(); }

    while (i < lines.length) {
      var line = lines[i], m;
      if (!line.trim()) { flushAll(); i++; continue; }

      if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
        flushAll();
        var head = splitRow(line);
        html += '<div class="tbl"><table><thead><tr>' + head.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') + '</tr></thead><tbody>';
        i += 2;
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
          html += '<tr>' + splitRow(lines[i]).map(function (c) { return '<td>' + inline(c) + '</td>'; }).join('') + '</tr>';
          i++;
        }
        html += '</tbody></table></div>';
        continue;
      }
      if ((m = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/))) { flushAll(); html += '<h4>' + inline(m[2]) + '</h4>'; i++; continue; }
      if (/^\s*([-*_])\1{2,}\s*$/.test(line)) { flushAll(); html += '<hr>'; i++; continue; }
      if ((m = line.match(/^\s*>\s?(.*)$/))) { flushP(); flushList(); quote.push(m[1]); i++; continue; }
      if ((m = line.match(/^\s*[-*+]\s+(.*)$/))) {
        flushP(); flushQ();
        if (list !== 'ul') { flushList(); html += '<ul>'; list = 'ul'; }
        html += '<li>' + inline(m[1]) + '</li>'; i++; continue;
      }
      if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)$/))) {
        flushP(); flushQ();
        if (list !== 'ol') { flushList(); html += '<ol>'; list = 'ol'; }
        html += '<li>' + inline(m[2]) + '</li>'; i++; continue;
      }
      flushList(); flushQ();
      para.push(line); i++;
    }
    flushAll();
    return html;
  }

  function md(src) {
    var out = [], re = /```([\w+#.-]*)[^\S\n]*\n?([\s\S]*?)(```|$)/g, last = 0, m;
    while ((m = re.exec(src)) !== null) {
      if (m.index > last) out.push(textBlock(src.slice(last, m.index)));
      out.push(codeBlock(m[1], m[2]));
      last = re.lastIndex;
      if (m[3] === '') break; /* unclosed fence while text is still revealing */
    }
    if (last < src.length) out.push(textBlock(src.slice(last)));
    return out.join('');
  }

  function extractReply(data) {
    if (!data) return '';
    if (typeof data.reply === 'string') return data.reply;
    var c = data.content;
    if (typeof c === 'string') return c;
    if (Array.isArray(c)) {
      return c.map(function (b) { return typeof b === 'string' ? b : (b && b.text) || ''; }).join('');
    }
    if (data.message) {
      if (typeof data.message === 'string') return data.message;
      if (data.message.content) return data.message.content;
    }
    if (data.choices && data.choices[0] && data.choices[0].message) return data.choices[0].message.content || '';
    return '';
  }

  /* -------------------------------------------------------------------------
     Styles
     ------------------------------------------------------------------------- */
  var CSS = [
    ':host{all:initial}',
    '*,*::before,*::after{box-sizing:border-box}',
    '[hidden]{display:none!important}',
    '.layer{--font:"Inter","Segoe UI",system-ui,-apple-system,Roboto,"Noto Sans Khmer","Khmer UI","Leelawadee UI",sans-serif;',
    '--mono:ui-monospace,"JetBrains Mono","Cascadia Code","Fira Code",Consolas,monospace;',
    '--acc:#10e0a8;--acc2:#22d3ee;--ucol:#03251d;--ring:#0b1220;',
    '--bg:rgba(9,14,26,.9);--bg2:rgba(255,255,255,.045);--bg3:rgba(255,255,255,.085);--line:rgba(148,163,184,.17);',
    '--tx:#e7eef9;--mu:#8fa0b8;--focus:rgba(16,224,168,.22);--link:#5eead4;',
    '--shadow:0 34px 80px -14px rgba(0,0,0,.72),0 12px 28px -10px rgba(0,0,0,.5);',
    'font-family:var(--font);color:var(--tx);font-size:14px;line-height:1.55;-webkit-font-smoothing:antialiased}',
    '.layer[data-theme=light]{--acc:#0b8a6c;--acc2:#2563eb;--ucol:#fff;--ring:#fff;--bg:rgba(255,255,255,.93);--bg2:rgba(15,23,42,.045);--bg3:rgba(15,23,42,.085);',
    '--line:rgba(15,23,42,.12);--tx:#132036;--mu:#5d6c82;--focus:rgba(11,138,108,.2);--link:#1d4ed8;',
    '--shadow:0 30px 70px -18px rgba(15,23,42,.3),0 10px 24px -10px rgba(15,23,42,.16)}',

    /* robot face */
    '.bot{display:block;width:100%;height:100%;overflow:visible}',
    '.b-shell{fill:#effffb}.b-frame{fill:#073b36}.b-screen{fill:#041b20}',
    '.e path{fill:none;stroke:#05d9a1;stroke-width:4;stroke-linecap:round}.e circle{fill:#05d9a1}',
    '.e-think,.e-err{display:none}',
    '.bot[data-state=thinking] .e-idle,.bot[data-state=error] .e-idle{display:none}',
    '.bot[data-state=thinking] .e-think{display:inline}.bot[data-state=error] .e-err{display:inline}',
    '.bot[data-state=error] .e path{stroke:#ff5668}',
    '.bot[data-state=idle] .e-idle{transform-box:fill-box;transform-origin:center;animation:blink 4.6s infinite}',
    '.e-think circle{animation:hop 1s ease-in-out infinite}.e-think circle:nth-child(2){animation-delay:.15s}.e-think circle:nth-child(3){animation-delay:.3s}',
    '@keyframes blink{0%,92%,100%{transform:scaleY(1)}95.5%{transform:scaleY(.1)}}',
    '@keyframes hop{0%,100%{transform:translateY(0);opacity:.45}50%{transform:translateY(-5px);opacity:1}}',

    /* launcher */
    '.launcher{position:fixed;left:0;bottom:22px;width:60px;height:60px;padding:0;border:0;border-radius:20px;',
    'background:linear-gradient(145deg,#12332f,#06161a);color:#fff;cursor:grab;display:grid;place-items:center;pointer-events:auto;isolation:isolate;touch-action:none;',
    'box-shadow:0 14px 30px -8px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.14),0 0 0 1px rgba(16,224,168,.42);',
    'transition:transform .22s cubic-bezier(.2,.9,.3,1.3),box-shadow .22s;-webkit-tap-highlight-color:transparent}',
    '.launcher::before{content:"";position:absolute;inset:-6px;border-radius:26px;z-index:-1;',
    'background:conic-gradient(from 210deg,#10e0a8,#22d3ee,#8b5cf6,#10e0a8);filter:blur(13px);opacity:.5;animation:breathe 3.4s ease-in-out infinite}',
    '@keyframes breathe{0%,100%{opacity:.34;transform:scale(.96)}50%{opacity:.7;transform:scale(1.04)}}',
    '.launcher:hover{transform:translateY(-3px) scale(1.05)}.launcher:active{transform:scale(.95)}',
    '.launcher.dragging{cursor:grabbing;transition:none;transform:scale(1.08)}',
    '.launcher:focus-visible,.ib:focus-visible,.chip:focus-visible,.send:focus-visible,.cp:focus-visible,.act:focus-visible,.retry:focus-visible{outline:2px solid var(--acc);outline-offset:2px}',
    '.launcher .bot{width:40px;height:40px}',
    '.launcher .badge{position:absolute;top:-4px;right:-4px;width:15px;height:15px;border-radius:50%;background:#ff4d8d;box-shadow:0 0 0 3px var(--ring);display:none}',
    '.launcher.unread .badge{display:block;animation:ping 1.6s ease-out infinite}',
    '@keyframes ping{0%{box-shadow:0 0 0 3px var(--ring),0 0 0 3px rgba(255,77,141,.6)}100%{box-shadow:0 0 0 3px var(--ring),0 0 0 12px rgba(255,77,141,0)}}',
    '.tip{position:absolute;top:50%;padding:6px 11px;border-radius:10px;font:600 12px var(--mono);white-space:nowrap;color:var(--tx);background:var(--bg);',
    'border:1px solid var(--line);box-shadow:0 8px 24px -8px rgba(0,0,0,.45);opacity:0;pointer-events:none;transform:translateY(-50%) translateX(var(--tx0,6px));transition:opacity .16s,transform .16s;',
    'backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}',
    '.launcher.on-right .tip{right:calc(100% + 12px);--tx0:6px}.launcher.on-left .tip{left:calc(100% + 12px);--tx0:-6px}',
    '.launcher:hover .tip{opacity:1;transform:translateY(-50%)}.launcher.dragging .tip,.launcher.open .tip{display:none}',
    '.launcher.open{box-shadow:0 14px 30px -8px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.14),0 0 0 2px rgba(16,224,168,.85)}',
    '.settling .launcher{transition:left .3s cubic-bezier(.2,.8,.2,1),bottom .3s cubic-bezier(.2,.8,.2,1),transform .22s,box-shadow .22s}',
    '.settling .panel{transition:left .3s cubic-bezier(.2,.8,.2,1),bottom .3s cubic-bezier(.2,.8,.2,1),top .3s cubic-bezier(.2,.8,.2,1)}',

    /* panel */
    '.panel{position:fixed;display:flex;flex-direction:column;width:400px;max-width:calc(100vw - 24px);border-radius:22px;background:var(--bg);',
    'backdrop-filter:blur(26px) saturate(1.5);-webkit-backdrop-filter:blur(26px) saturate(1.5);box-shadow:var(--shadow);overflow:hidden;isolation:isolate;pointer-events:auto;',
    'transform-origin:var(--ox,100%) var(--oy,100%)}',
    '.panel::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1px;z-index:5;pointer-events:none;',
    'background:linear-gradient(150deg,rgba(16,224,168,.6),rgba(148,163,184,.14) 34%,rgba(148,163,184,.08) 66%,rgba(34,211,238,.5));',
    '-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}',
    '.panel::after{content:"";position:absolute;left:-15%;top:-70px;width:130%;height:230px;z-index:-1;pointer-events:none;filter:blur(10px);',
    'background:radial-gradient(55% 60% at 22% 45%,rgba(16,224,168,.3),transparent 72%),radial-gradient(48% 60% at 82% 35%,rgba(34,211,238,.24),transparent 72%)}',
    '.layer[data-theme=light] .panel::after{opacity:.55}',
    '.panel.in{animation:pop .26s cubic-bezier(.2,.9,.25,1.08) both}.panel.out{animation:popout .16s ease-in both}',
    '@keyframes pop{from{opacity:0;transform:translateY(14px) scale(.94)}to{opacity:1;transform:none}}',
    '@keyframes popout{to{opacity:0;transform:translateY(10px) scale(.96)}}',
    '.panel.sheet{left:8px!important;right:8px!important;top:auto!important;bottom:8px!important;width:auto;max-width:none;height:min(86dvh,720px)!important;border-radius:22px;--ox:50%;--oy:100%}',

    /* header */
    '.head{display:flex;align-items:center;gap:11px;padding:14px 10px 12px 16px;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;border-bottom:1px solid var(--line)}',
    '.head.dragging{cursor:grabbing}',
    '.avatar{position:relative;width:40px;height:40px;flex:none;border-radius:13px;background:linear-gradient(145deg,#12332f,#06161a);display:grid;place-items:center;',
    'box-shadow:0 0 0 1px rgba(16,224,168,.4),0 8px 18px -6px rgba(16,224,168,.45)}',
    '.avatar .bot{width:30px;height:30px}',
    '.status{position:absolute;right:-3px;bottom:-3px;width:12px;height:12px;border-radius:50%;background:var(--acc);box-shadow:0 0 0 3px var(--ring)}',
    '.ttl{display:flex;flex-direction:column;min-width:0;flex:1}',
    '.ttl b{font:700 15px/1.25 var(--mono);letter-spacing:.01em}',
    '.ttl span{font-size:11.5px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.ttl em{font-style:normal;color:var(--tx);opacity:.85}',
    '.acts{display:flex;gap:1px;flex:none}',
    '.ib{width:32px;height:32px;display:grid;place-items:center;padding:0;border:0;background:transparent;color:var(--mu);border-radius:10px;cursor:pointer;transition:background .15s,color .15s}',
    '.ib:hover{background:var(--bg3);color:var(--tx)}.ib svg{width:17px;height:17px}',

    /* body */
    '.scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:16px 14px 6px;scrollbar-width:thin;scrollbar-color:var(--bg3) transparent}',
    '.hero{display:flex;flex-direction:column;align-items:center;text-align:center;padding:14px 4px 10px}',
    '.hero .big{width:78px;height:78px;border-radius:25px;display:grid;place-items:center;background:linear-gradient(145deg,#12332f,#06161a);',
    'box-shadow:0 0 0 1px rgba(16,224,168,.45),0 18px 40px -12px rgba(16,224,168,.55);animation:float 3.6s ease-in-out infinite}',
    '.hero .big .bot{width:56px;height:56px}',
    '@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}',
    '.hero h3{margin:16px 0 4px;font:700 19px var(--mono);letter-spacing:.01em}',
    '.hero h3 i{font-style:normal;background:linear-gradient(135deg,var(--acc),var(--acc2));-webkit-background-clip:text;background-clip:text;color:transparent}',
    '.hero p{margin:0 0 18px;color:var(--mu);font-size:13px;max-width:290px}',
    '.chips{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%}',
    '.chip{display:flex;align-items:center;gap:9px;text-align:left;padding:11px 12px;border-radius:14px;border:1px solid var(--line);background:var(--bg2);color:var(--tx);',
    'font:500 12.5px/1.3 var(--font);cursor:pointer;transition:transform .15s,border-color .15s,background .15s}',
    '.chip:hover{transform:translateY(-2px);border-color:var(--acc);background:var(--bg3)}',
    '.chip svg{width:16px;height:16px;color:var(--acc);flex:none}',

    /* messages */
    '.msgs{display:flex;flex-direction:column;gap:14px;padding-bottom:8px}',
    '.m{display:flex;gap:9px;max-width:100%;animation:rise .28s ease both}',
    '@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
    '.m.u{justify-content:flex-end}',
    '.av{width:26px;height:26px;flex:none;border-radius:9px;margin-top:2px;display:grid;place-items:center;background:linear-gradient(145deg,#12332f,#06161a);box-shadow:0 0 0 1px rgba(16,224,168,.32)}',
    '.av .bot{width:19px;height:19px}',
    '.bub{min-width:0;max-width:calc(100% - 36px)}',
    '.m.u .bub{max-width:86%;padding:9px 13px;border-radius:17px 17px 5px 17px;background:linear-gradient(135deg,var(--acc),var(--acc2));color:var(--ucol);',
    'white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 10px 22px -12px var(--acc);font-weight:500}',
    '.md{padding:10px 13px;border-radius:5px 17px 17px 17px;background:var(--bg2);border:1px solid var(--line);overflow-wrap:anywhere}',
    '.md>:first-child{margin-top:0!important}.md>:last-child{margin-bottom:0!important}',
    '.md p{margin:0 0 .65em}.md ul,.md ol{margin:.2em 0 .65em;padding-left:1.35em}.md li{margin:.18em 0}',
    '.md h4{margin:.8em 0 .35em;font:700 13.5px var(--mono)}.md hr{border:0;border-top:1px solid var(--line);margin:.8em 0}',
    '.md a{color:var(--link);text-decoration:underline;text-underline-offset:2px}',
    '.md code{font:12px var(--mono);padding:1px 6px;border-radius:6px;background:var(--bg3)}',
    '.md blockquote{margin:.4em 0 .65em;padding:2px 0 2px 11px;border-left:3px solid var(--acc);color:var(--mu)}',
    '.md strong{font-weight:650}',
    '.tbl{overflow-x:auto;margin:.4em 0 .65em}.tbl table{border-collapse:collapse;font-size:12.5px;min-width:100%}',
    '.tbl th,.tbl td{padding:5px 9px;border:1px solid var(--line);text-align:left}.tbl th{background:var(--bg3);font-weight:650}',
    '.code{margin:.5em 0 .65em;border-radius:12px;overflow:hidden;background:#050912;border:1px solid rgba(148,163,184,.18)}',
    '.code-h{display:flex;justify-content:space-between;align-items:center;padding:5px 6px 5px 12px;font:600 10.5px var(--mono);text-transform:uppercase;letter-spacing:.09em;color:#8fa0b8;',
    'background:rgba(255,255,255,.045);border-bottom:1px solid rgba(148,163,184,.14)}',
    '.cp{display:inline-flex;align-items:center;gap:5px;padding:4px 8px;border:0;border-radius:8px;background:transparent;color:#8fa0b8;font:600 10.5px var(--mono);letter-spacing:.05em;text-transform:uppercase;cursor:pointer}',
    '.cp:hover{background:rgba(255,255,255,.09);color:#e7eef9}.cp svg{width:13px;height:13px}.cp.done{color:#10e0a8}',
    '.code pre{margin:0;padding:11px 13px;overflow-x:auto;font:12px/1.6 var(--mono);color:#d7e3f4;scrollbar-width:thin}',
    '.md .code pre code{background:none;padding:0;font-size:inherit;color:inherit}',
    '.mact{display:flex;gap:2px;margin:4px 0 0 2px;opacity:0;transition:opacity .15s}',
    '.m:hover .mact,.m:focus-within .mact,.m.last .mact{opacity:1}',
    '@media (hover:none){.mact{opacity:1}}',
    '.act{width:26px;height:26px;display:grid;place-items:center;padding:0;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer}',
    '.act:hover{background:var(--bg3);color:var(--tx)}.act svg{width:14px;height:14px}.act.done{color:var(--acc)}',
    '.dots{display:inline-flex;gap:5px;padding:13px 15px;border-radius:5px 17px 17px 17px;background:var(--bg2);border:1px solid var(--line)}',
    '.dots i{width:6px;height:6px;border-radius:50%;background:var(--acc);animation:hop 1s ease-in-out infinite}',
    '.dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}',
    '.m.err .md{border-color:rgba(255,86,104,.45);background:rgba(255,86,104,.09)}',
    '.m.err small{display:block;margin-top:4px;color:var(--mu);font-size:11.5px}',
    '.retry{display:inline-flex;align-items:center;gap:6px;margin-top:9px;padding:6px 11px;border-radius:10px;border:1px solid var(--line);background:var(--bg2);color:var(--tx);font:600 12px var(--font);cursor:pointer}',
    '.retry:hover{background:var(--bg3);border-color:var(--acc)}.retry svg{width:13px;height:13px}',

    /* composer */
    '.composer{padding:10px 14px 12px;border-top:1px solid var(--line)}',
    '.field{display:flex;align-items:flex-end;gap:8px;padding:6px 6px 6px 14px;border-radius:18px;border:1px solid var(--line);background:var(--bg2);transition:border-color .15s,box-shadow .15s}',
    '.field:focus-within{border-color:var(--acc);box-shadow:0 0 0 3px var(--focus)}',
    'textarea{flex:1;min-width:0;resize:none;border:0;outline:0;background:transparent;color:var(--tx);font:14px/1.5 var(--font);padding:7px 0;max-height:120px;scrollbar-width:thin}',
    'textarea::placeholder{color:var(--mu)}',
    '.send{width:34px;height:34px;flex:none;display:grid;place-items:center;padding:0;border:0;border-radius:12px;background:linear-gradient(135deg,var(--acc),var(--acc2));color:var(--ucol);cursor:pointer;transition:transform .15s,filter .15s,opacity .15s}',
    '.send:hover{transform:translateY(-1px);filter:brightness(1.08)}.send:disabled{opacity:.3;cursor:not-allowed;transform:none;filter:none}.send svg{width:17px;height:17px}',
    '.hint{margin:7px 0 0;text-align:center;color:var(--mu);font-size:10.5px}',

    '@media (max-width:520px){textarea{font-size:16px}.chips{grid-template-columns:1fr}}',
    '@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}'
  ].join('');

  var CHIPS = [
    { icon: 'bulb', label: 'Explain this page', send: function (page) { return 'In 3-4 short sentences, explain what the "' + page + '" page of FlameTech is for and how I can get the most out of it.'; } },
    { icon: 'help', label: 'Quiz me', send: function () { return 'Quiz me on web development basics. Ask exactly one question and wait for my answer.'; } },
    { icon: 'code', label: 'Explain some code', fill: 'Explain this code step by step:\n```\n', fillEnd: '\n```' },
    { icon: 'zap', label: 'Quick coding tip', send: function () { return 'Give me one practical coding tip I can use today, with a tiny example.'; } }
  ];

  /* -------------------------------------------------------------------------
     The widget
     ------------------------------------------------------------------------- */
  function createWidget() {
    var SIZE = 60, MARGIN = 22, GAP = 12, EDGE = 12;
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var host = document.createElement('div');
    host.id = 'ft-mini-cinder-host';
    host.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483000;display:none';
    var shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML =
      '<style>' + CSS + '</style>' +
      '<div class="layer" data-theme="dark">' +
        '<section class="panel" id="panel" role="dialog" aria-label="Mini Cinder chat" hidden>' +
          '<header class="head" id="head">' +
            '<div class="avatar">' + bot(true) + '<i class="status"></i></div>' +
            '<div class="ttl"><b>Cinder</b><span>Mini assistant &middot; <em id="pg">FlameTech</em></span></div>' +
            '<div class="acts">' +
              '<button type="button" class="ib" data-act="new" title="New chat" aria-label="New chat">' + ic('plus') + '</button>' +
              '<button type="button" class="ib" data-act="full" title="Open the full Cinder chat" aria-label="Open the full Cinder chat">' + ic('ext') + '</button>' +
              '<button type="button" class="ib" data-act="size" title="Expand" aria-label="Expand">' + ic('max') + '</button>' +
              '<button type="button" class="ib" data-act="close" title="Close" aria-label="Close Mini Cinder">' + ic('x') + '</button>' +
            '</div>' +
          '</header>' +
          '<div class="scroll" id="scroll">' +
            '<div class="hero" id="hero">' +
              '<div class="big">' + bot(true) + '</div>' +
              '<h3>Hi, I’m <i>Cinder</i></h3>' +
              '<p>Your FlameTech study buddy. Ask me about code, concepts, or this page.</p>' +
              '<div class="chips" id="chips"></div>' +
            '</div>' +
            '<div class="msgs" id="msgs" role="log" aria-live="polite"></div>' +
          '</div>' +
          '<form class="composer" id="form" autocomplete="off">' +
            '<div class="field">' +
              '<textarea id="ta" rows="1" maxlength="4000" placeholder="Message Cinder…" aria-label="Message Cinder"></textarea>' +
              '<button type="submit" class="send" id="send" aria-label="Send message" disabled>' + ic('up') + '</button>' +
            '</div>' +
            '<p class="hint">Enter to send &middot; Shift+Enter for a new line &middot; Cinder can make mistakes.</p>' +
          '</form>' +
        '</section>' +
        '<button type="button" class="launcher on-right" id="launcher" aria-label="Open Mini Cinder" aria-expanded="false" aria-controls="panel">' +
          bot(true) + '<i class="badge"></i><span class="tip">Ask Cinder</span>' +
        '</button>' +
      '</div>';
    document.documentElement.appendChild(host);

    function $(sel) { return shadow.querySelector(sel); }
    var layer = $('.layer'), panel = $('#panel'), head = $('#head'), launcher = $('#launcher');
    var scroller = $('#scroll'), hero = $('#hero'), msgs = $('#msgs'), form = $('#form'), ta = $('#ta'), sendBtn = $('#send');
    var pgEl = $('#pg'), chipsEl = $('#chips'), fullBtn = $('[data-act=full]'), sizeBtn = $('[data-act=size]');

    /* ---- state ---- */
    var state = {
      spawned: lsGet(KEY_ACTIVE) === 'true',
      open: false, expanded: false, side: 'right', bottom: MARGIN,
      liveX: null, liveB: null, lockAbove: null,
      busy: false, history: [], ctrl: null, stopped: false, finish: null
    };
    var listeners = [];
    var lastTitle = '', syncTimer = null, settleTimer = null, justDragged = false;

    try {
      var savedPos = JSON.parse(lsGet(KEY_POS) || 'null');
      if (savedPos) {
        if (savedPos.side === 'left' || savedPos.side === 'right') {
          state.side = savedPos.side;
          if (isFinite(savedPos.bottom)) state.bottom = savedPos.bottom;
        } else if (isFinite(savedPos.x) && isFinite(savedPos.y)) { /* old format: top-left pixel position */
          state.side = savedPos.x + SIZE / 2 > innerWidth / 2 ? 'right' : 'left';
          state.bottom = innerHeight - savedPos.y - SIZE;
        }
      }
    } catch (e) { /* ignore */ }
    try {
      var h = JSON.parse(lsGet(KEY_HIST) || '[]');
      if (Array.isArray(h)) {
        state.history = h.filter(function (x) { return x && (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string'; }).slice(-40);
      }
    } catch (e) { /* ignore */ }

    function saveHistory() {
      lsSet(KEY_HIST, JSON.stringify(state.history.slice(-40).map(function (x) { return { role: x.role, content: x.content.slice(0, 8000) }; })));
    }
    function savePos() { lsSet(KEY_POS, JSON.stringify({ side: state.side, bottom: Math.round(state.bottom) })); }
    function emit() {
      var detail = { spawned: state.spawned, open: state.open };
      listeners.slice().forEach(function (fn) { try { fn(detail); } catch (e) { /* ignore */ } });
      try { window.dispatchEvent(new CustomEvent('ft-mini-cinder-change', { detail: detail })); } catch (e) { /* ignore */ }
    }

    /* ---- page awareness (title + theme of whatever page is showing) ---- */
    function pageInfo() {
      var d = document;
      try {
        var fr = document.querySelector('iframe.legacy-frame');
        if (fr && fr.contentDocument && fr.contentDocument.body) d = fr.contentDocument;
      } catch (e) { /* ignore */ }
      var t = (d.title || '').replace(/^FlameTech\s*[|—–-]\s*/i, '').replace(/\s*[|—–-]\s*FlameTech$/i, '').replace(/\s+/g, ' ').trim() || 'FlameTech';
      return { title: t, doc: d };
    }
    function onAiPage() {
      var p = location.pathname.replace(/\/+$/, '').toLowerCase();
      return p === '/ai' || /\/ai\.html$/.test(p);
    }
    function sync() {
      var info = pageInfo(), light = false;
      try {
        light = !!((info.doc.body && info.doc.body.classList.contains('light-mode')) ||
                   (info.doc.documentElement && info.doc.documentElement.classList.contains('light-mode')));
      } catch (e) { /* ignore */ }
      layer.setAttribute('data-theme', light ? 'light' : 'dark');
      if (info.title !== lastTitle) { lastTitle = info.title; pgEl.textContent = info.title; }
      fullBtn.hidden = onAiPage();
    }
    function pageTitle() { sync(); return lastTitle || 'FlameTech'; }

    /* ---- robot state ---- */
    function setBot(s) {
      shadow.querySelectorAll('.bot.live').forEach(function (el) { el.setAttribute('data-state', s); });
    }

    /* ---- layout: dock (launcher) + panel ---- */
    function layout() {
      var vw = innerWidth, vh = innerHeight, narrow = vw <= 520;
      var rightEdge = vw - SIZE - MARGIN;
      var left = state.liveX != null ? state.liveX : (state.side === 'right' ? rightEdge : MARGIN);
      left = clamp(left, 4, Math.max(4, vw - SIZE - 4));
      var bottom = state.liveB != null ? state.liveB : state.bottom;
      bottom = clamp(bottom, 8, Math.max(8, vh - SIZE - 8));

      var above = state.lockAbove != null ? state.lockAbove : (vh - bottom - SIZE / 2) > vh / 2;
      var minH = Math.min(300, Math.round(vh * 0.45));
      if (state.open && !narrow) {
        if (above) bottom = Math.min(bottom, vh - SIZE - GAP - EDGE - minH);
        else bottom = Math.max(bottom, minH + GAP + EDGE);
        bottom = Math.max(8, bottom);
      }
      launcher.style.left = left + 'px';
      launcher.style.bottom = bottom + 'px';
      var centreRight = left + SIZE / 2 > vw / 2;
      launcher.classList.toggle('on-right', centreRight);
      launcher.classList.toggle('on-left', !centreRight);
      launcher.classList.toggle('open', state.open);
      launcher.hidden = state.open && narrow;

      if (!state.open) return;
      panel.classList.toggle('sheet', narrow);
      if (narrow) { panel.style.cssText = ''; return; }

      var W = Math.min(state.expanded ? 580 : 400, vw - 2 * EDGE);
      var pref = state.expanded ? 820 : 620;
      var launcherTop = vh - bottom - SIZE;
      var rightAligned = state.side === 'right';
      var pl = clamp(rightAligned ? left + SIZE - W : left, EDGE, Math.max(EDGE, vw - W - EDGE));
      var H;
      if (above) {
        var pb = bottom + SIZE + GAP;
        H = Math.min(pref, vh - pb - EDGE);
        panel.style.top = 'auto'; panel.style.bottom = pb + 'px';
      } else {
        var pt = launcherTop + SIZE + GAP;
        H = Math.min(pref, vh - pt - EDGE);
        panel.style.bottom = 'auto'; panel.style.top = pt + 'px';
      }
      panel.style.left = pl + 'px';
      panel.style.width = W + 'px';
      panel.style.height = Math.max(minH, H) + 'px';
      panel.style.right = 'auto';
      panel.style.setProperty('--ox', rightAligned ? '100%' : '0%');
      panel.style.setProperty('--oy', above ? '100%' : '0%');
    }
    function settle() {
      layer.classList.add('settling');
      clearTimeout(settleTimer);
      settleTimer = setTimeout(function () { layer.classList.remove('settling'); }, 340);
    }

    /* ---- dragging (launcher and panel header both move the dock) ---- */
    function attachDrag(el, cls, opts) {
      var d = null;
      el.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 || (opts.ignoreButtons && e.target.closest('button'))) return;
        var r = launcher.getBoundingClientRect();
        d = { x: e.clientX, y: e.clientY, left: r.left, bottom: innerHeight - r.bottom, moved: false, id: e.pointerId };
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      });
      el.addEventListener('pointermove', function (e) {
        if (!d) return;
        var dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.moved && Math.abs(dx) + Math.abs(dy) > 5) {
          d.moved = true;
          el.classList.add(cls);
          if (opts.markLauncher) launcher.classList.add('dragging');
          state.lockAbove = (innerHeight - d.bottom - SIZE / 2) > innerHeight / 2;
          layer.classList.remove('settling');
        }
        if (d.moved) {
          state.liveX = d.left + dx;
          state.liveB = d.bottom - dy;
          layout();
        }
      });
      function end() {
        if (!d) return;
        var moved = d.moved;
        d = null;
        el.classList.remove(cls);
        launcher.classList.remove('dragging');
        if (!moved) return;
        justDragged = true;
        setTimeout(function () { justDragged = false; }, 0);
        var r = launcher.getBoundingClientRect();
        state.side = r.left + SIZE / 2 > innerWidth / 2 ? 'right' : 'left';
        state.bottom = clamp(innerHeight - r.bottom, 8, Math.max(8, innerHeight - SIZE - 8));
        state.liveX = null; state.liveB = null; state.lockAbove = null;
        settle(); layout(); savePos();
      }
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    }
    attachDrag(launcher, 'dragging', { markLauncher: true });
    attachDrag(head, 'dragging', { ignoreButtons: true });

    /* ---- messages ---- */
    function nearBottom() { return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 90; }
    function toBottom(force) { if (force || nearBottom()) scroller.scrollTop = scroller.scrollHeight; }
    function updateHero() { hero.hidden = state.history.length > 0 || state.busy; }
    function clearLast() {
      msgs.querySelectorAll('.m.last').forEach(function (n) { n.classList.remove('last'); });
    }
    function addUser(text) {
      var el = document.createElement('div');
      el.className = 'm u';
      el.innerHTML = '<div class="bub">' + esc(text) + '</div>';
      msgs.appendChild(el);
    }
    function actionsHtml(withRetry) {
      return '<div class="mact"><button type="button" class="act" data-a="copy" title="Copy reply" aria-label="Copy reply">' + ic('copy') + '</button>' +
        (withRetry ? '<button type="button" class="act" data-a="retry" title="Regenerate" aria-label="Regenerate reply">' + ic('retry') + '</button>' : '') + '</div>';
    }
    function addAssistant(text, animate, isLast) {
      var el = document.createElement('div');
      el.className = 'm a' + (isLast ? ' last' : '');
      el.innerHTML = '<div class="av">' + bot(false) + '</div><div class="bub"><div class="md"></div>' + actionsHtml(isLast) + '</div>';
      msgs.appendChild(el);
      var body = el.querySelector('.md');
      if (!animate || reduceMotion) { body.innerHTML = md(text); return { el: el, finish: null }; }
      var n = 0, step = Math.max(4, Math.ceil(text.length / 48)), cancelled = false, raf = 0;
      function done() { state.finish = null; setBusy(false); setBot('idle'); toBottom(true); }
      function tick() {
        if (cancelled) return;
        n = Math.min(text.length, n + step);
        body.innerHTML = md(text.slice(0, n));
        toBottom(false);
        if (n < text.length) raf = requestAnimationFrame(tick); else done();
      }
      state.finish = function () {
        cancelled = true; cancelAnimationFrame(raf);
        body.innerHTML = md(text); done();
      };
      raf = requestAnimationFrame(tick);
      return { el: el, finish: state.finish };
    }
    function showTyping() {
      var el = document.createElement('div');
      el.className = 'm a typing'; el.id = 'typing';
      el.innerHTML = '<div class="av">' + bot(false) + '</div><div class="bub"><span class="dots"><i></i><i></i><i></i></span></div>';
      msgs.appendChild(el);
    }
    function hideTyping() { var t = msgs.querySelector('#typing'); if (t) t.remove(); }
    function showError(message, detail) {
      var el = document.createElement('div');
      el.className = 'm a err';
      el.innerHTML = '<div class="av">' + bot(false) + '</div><div class="bub"><div class="md"><p>' + esc(message) + '</p>' +
        (detail ? '<small>' + esc(detail) + '</small>' : '') +
        '<button type="button" class="retry" data-a="retry-error">' + ic('retry') + 'Try again</button></div></div>';
      msgs.appendChild(el);
    }
    function renderAll() {
      msgs.innerHTML = '';
      var lastAi = -1;
      state.history.forEach(function (m, i) { if (m.role === 'assistant') lastAi = i; });
      state.history.forEach(function (m, i) {
        if (m.role === 'user') addUser(m.content);
        else addAssistant(m.content, false, i === lastAi && i === state.history.length - 1);
      });
      updateHero();
      toBottom(true);
    }

    function setBusy(b) {
      state.busy = b;
      var stop = b;
      sendBtn.innerHTML = ic(stop ? 'stop' : 'up');
      sendBtn.setAttribute('aria-label', stop ? 'Stop' : 'Send message');
      sendBtn.setAttribute('data-mode', stop ? 'stop' : 'send');
      sendBtn.disabled = !stop && !ta.value.trim();
      updateHero();
    }

    /* ---- talking to Cinder ---- */
    function systemPrompt() {
      var page = pageTitle().replace(/["\n\r]/g, ' ').slice(0, 80);
      return 'You are Cinder (Mini), the compact in-page assistant of FlameTech, an AI study assistant for a university student learning to code ' +
        '(web development, databases, object-oriented design, C++ and Java). The student is currently viewing the "' + page + '" page. ' +
        'Reply in the language the student writes in (English or Khmer), but keep code and technical terms in English. ' +
        'Be concise: short paragraphs, under 150 words unless the student asks for more. Use Markdown and put all code in fenced code blocks with a language tag.';
    }
    function payload() {
      var arr = state.history.slice(-12).map(function (m) { return { role: m.role, content: m.content }; });
      while (arr.length && arr[0].role !== 'user') arr.shift();
      return arr;
    }
    function errorText(data, status) {
      var e = data && data.error;
      if (e && typeof e === 'object') e = e.message || JSON.stringify(e);
      return e ? String(e).slice(0, 200) : 'Server replied with status ' + status + '.';
    }

    async function request() {
      setBusy(true); setBot('thinking'); showTyping(); updateHero(); toBottom(true);
      var ctrl = new AbortController();
      state.ctrl = ctrl; state.stopped = false;
      var timeout = setTimeout(function () { ctrl.abort(); }, 90000);
      try {
        var res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: payload(), system: systemPrompt() }),
          signal: ctrl.signal
        });
        var data = null;
        try { data = await res.json(); } catch (e) { /* not json */ }
        if (!res.ok) throw Object.assign(new Error('Cinder could not answer.'), { detail: errorText(data, res.status) });
        var text = String(extractReply(data) || '').trim();
        if (!text) throw Object.assign(new Error('Cinder sent an empty reply.'), { detail: 'Try rephrasing your question.' });
        clearTimeout(timeout);
        hideTyping();
        state.history.push({ role: 'assistant', content: text });
        saveHistory();
        clearLast();
        var shown = addAssistant(text, true, true);
        if (!shown.finish) { setBusy(false); setBot('idle'); } /* no reveal animation: already complete */
        if (!state.open) { launcher.classList.add('unread'); }
        toBottom(true);
      } catch (err) {
        clearTimeout(timeout);
        hideTyping();
        setBot('error');
        if (state.stopped) {
          /* user pressed stop: take the question back so they can edit it */
          var last = state.history[state.history.length - 1];
          if (last && last.role === 'user') {
            state.history.pop(); saveHistory();
            var userRows = msgs.querySelectorAll('.m.u');
            if (userRows.length) userRows[userRows.length - 1].remove();
            ta.value = last.content; autosize();
          }
          setBot('idle'); setBusy(false);
        } else if (err && err.name === 'AbortError') {
          showError('Cinder took too long to answer.', 'Check your connection and try again.');
          setBusy(false);
        } else if (err && err.detail) {
          showError(err.message, err.detail); setBusy(false);
        } else {
          showError('Couldn’t reach Cinder.', 'Make sure the Cinder server is running (npm run dev), then try again.');
          setBusy(false);
        }
        if (!state.stopped) setTimeout(function () { if (!state.busy) setBot('idle'); }, 1400);
        toBottom(true);
      } finally {
        state.ctrl = null;
      }
    }

    function submit(text) {
      text = String(text || '').trim();
      if (!text || state.busy) return;
      state.history.push({ role: 'user', content: text });
      saveHistory();
      clearLast();
      addUser(text);
      ta.value = ''; autosize();
      request();
    }

    function stopOrFinish() {
      if (state.finish) { state.finish(); return; }
      if (state.ctrl) { state.stopped = true; state.ctrl.abort(); }
    }

    function newChat() {
      stopOrFinish();
      state.history = []; saveHistory();
      msgs.innerHTML = ''; updateHero(); setBot('idle');
      ta.focus({ preventScroll: true });
    }

    function copyText(text, btn) {
      function ok() {
        if (!btn) return;
        btn.classList.add('done');
        var old = btn.innerHTML;
        btn.innerHTML = ic('check') + (btn.classList.contains('cp') ? '<span>Copied</span>' : '');
        setTimeout(function () { btn.classList.remove('done'); btn.innerHTML = old; }, 1300);
      }
      function fallback() {
        var t = document.createElement('textarea');
        t.value = text; t.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
        document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); ok(); } catch (e) { /* ignore */ }
        t.remove();
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fallback); else fallback();
    }

    /* ---- wiring ---- */
    function autosize() {
      ta.style.height = 'auto';
      ta.style.height = Math.min(ta.scrollHeight, 120) + 'px';
      if (!state.busy) sendBtn.disabled = !ta.value.trim();
    }
    ta.addEventListener('input', autosize);
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        if (!state.busy) submit(ta.value);
      }
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (state.busy) stopOrFinish(); else submit(ta.value);
    });

    msgs.addEventListener('click', function (e) {
      var codeBtn = e.target.closest('[data-copy-code]');
      if (codeBtn) {
        var code = codeBtn.closest('.code').querySelector('code');
        copyText(code ? code.textContent : '', codeBtn);
        return;
      }
      var act = e.target.closest('[data-a]');
      if (!act || state.busy) return;
      var a = act.getAttribute('data-a');
      if (a === 'copy') {
        var row = act.closest('.m'), md0 = row.querySelector('.md');
        var idx = Array.prototype.indexOf.call(msgs.children, row);
        var m = state.history[idx];
        copyText(m && m.role === 'assistant' ? m.content : md0.textContent, act);
      } else if (a === 'retry') {
        var li = state.history.length - 1;
        if (li >= 0 && state.history[li].role === 'assistant') {
          state.history.pop(); saveHistory();
          var rows = msgs.querySelectorAll('.m.a');
          if (rows.length) rows[rows.length - 1].remove();
          request();
        }
      } else if (a === 'retry-error') {
        var errRow = act.closest('.m'); if (errRow) errRow.remove();
        if (state.history.length && state.history[state.history.length - 1].role === 'user') request();
      }
    });

    CHIPS.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip';
      b.innerHTML = ic(c.icon) + '<span>' + esc(c.label) + '</span>';
      b.addEventListener('click', function () {
        if (c.send) { submit(c.send(pageTitle())); return; }
        ta.value = c.fill + (c.fillEnd || '');
        autosize(); ta.focus({ preventScroll: true });
        var pos = c.fill.length; ta.setSelectionRange(pos, pos);
      });
      chipsEl.appendChild(b);
    });

    head.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'close') api.close();
      else if (act === 'new') newChat();
      else if (act === 'size') {
        state.expanded = !state.expanded;
        sizeBtn.innerHTML = ic(state.expanded ? 'min' : 'max');
        sizeBtn.title = state.expanded ? 'Shrink' : 'Expand';
        sizeBtn.setAttribute('aria-label', sizeBtn.title);
        layout(); toBottom(true);
      } else if (act === 'full') {
        api.close();
        if (typeof window.__ftNavigate === 'function') window.__ftNavigate('/ai'); else location.href = '/AI.html';
      }
    });

    launcher.addEventListener('click', function () {
      if (justDragged) return;
      api.toggle();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.open) api.close();
    });
    shadow.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.open) { e.stopPropagation(); api.close(); launcher.focus({ preventScroll: true }); }
    });
    window.addEventListener('resize', layout);

    /* ---- public API ---- */
    function applySpawned(animate) {
      host.style.display = state.spawned ? 'block' : 'none';
      clearInterval(syncTimer);
      if (state.spawned) {
        sync(); layout();
        syncTimer = setInterval(sync, 700);
        if (animate && launcher.animate && !reduceMotion) {
          launcher.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.15)', opacity: 1, offset: .65 }, { transform: 'scale(1)', opacity: 1 }],
            { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1)' });
        }
      }
    }

    var api = {
      version: 2,
      isSpawned: function () { return state.spawned; },
      isOpen: function () { return state.open; },
      setSpawned: function (v) {
        v = !!v;
        if (v === state.spawned) return;
        state.spawned = v;
        lsSet(KEY_ACTIVE, String(v));
        if (!v && state.open) { state.open = false; panel.hidden = true; launcher.setAttribute('aria-expanded', 'false'); }
        applySpawned(v);
        emit();
      },
      toggleSpawned: function () { api.setSpawned(!state.spawned); },
      open: function () {
        if (!state.spawned) api.setSpawned(true);
        if (state.open) return;
        state.open = true;
        launcher.classList.remove('unread');
        launcher.setAttribute('aria-expanded', 'true');
        panel.hidden = false;
        sync(); layout();
        panel.classList.remove('out'); panel.classList.add('in');
        if (!msgs.children.length && state.history.length) renderAll(); else updateHero();
        toBottom(true);
        setTimeout(function () { try { ta.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 60);
        emit();
      },
      close: function () {
        if (!state.open) return;
        state.open = false;
        launcher.setAttribute('aria-expanded', 'false');
        panel.classList.remove('in'); panel.classList.add('out');
        var p = panel;
        setTimeout(function () { if (!state.open) { p.hidden = true; p.classList.remove('out'); } }, reduceMotion ? 0 : 160);
        layout();
        emit();
      },
      toggle: function () { if (state.open) api.close(); else api.open(); },
      onChange: function (fn) {
        listeners.push(fn);
        return function () { var i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
      }
    };

    renderAll();
    setBusy(false);
    setBot('idle');
    applySpawned(false);
    window.FTMiniCinder = api;
  }

  /* -------------------------------------------------------------------------
     The little "spawn / recall" button beside the AI composer
     (lives in the page DOM, talks to the one shared widget)
     ------------------------------------------------------------------------- */
  function installSpawnButton() {
    var composer = document.querySelector('.composer-inner');
    var send = document.querySelector('.composer-send');
    if (!composer || !send || document.querySelector('.ft-mini-cinder-spawn')) return true;
    var api = getApi();
    if (!api) return false;

    if (!document.getElementById('ft-mini-cinder-spawn-style')) {
      var st = document.createElement('style');
      st.id = 'ft-mini-cinder-spawn-style';
      st.textContent =
        '.ft-mini-cinder-row{width:min(100%,772px);margin:0 auto;display:flex;align-items:center;gap:24px}' +
        '.ft-mini-cinder-row>.composer-inner{flex:1;min-width:0;max-width:none;margin:0}' +
        '.ft-mini-cinder-spawn{position:relative;width:42px;height:42px;flex:0 0 42px;display:grid;place-items:center;padding:0;border:1px solid rgba(5,217,232,.22);border-radius:12px;background:#0c1826;color:#05d9a1;cursor:pointer;box-shadow:0 5px 14px #0003;transition:transform .18s,border-color .18s,box-shadow .18s}' +
        '.ft-mini-cinder-spawn:hover{transform:translateY(-2px);border-color:#05d9a1}' +
        '.ft-mini-cinder-spawn svg{width:28px;height:28px}' +
        '.ft-mini-cinder-spawn[aria-pressed="true"]{border-color:#05d9a1;box-shadow:0 0 0 2px rgba(5,217,161,.28),0 5px 14px #0003}' +
        'body.light-mode .ft-mini-cinder-spawn{background:#fff;border-color:rgba(95,143,63,.28)}' +
        '@media(max-width:600px){.ft-mini-cinder-row{gap:10px}.ft-mini-cinder-spawn{width:38px;height:38px;flex-basis:38px}}';
      document.head.appendChild(st);
    }

    var row = document.createElement('div');
    row.className = 'ft-mini-cinder-row';
    composer.parentNode.insertBefore(row, composer);
    row.appendChild(composer);

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ft-mini-cinder-spawn';
    btn.innerHTML = BOT_STATIC;
    row.appendChild(btn);

    function refresh() {
      var a = getApi(), on = !!(a && a.isSpawned());
      btn.setAttribute('aria-pressed', String(on));
      btn.title = on ? 'Recall Mini Cinder' : 'Spawn Mini Cinder';
      btn.setAttribute('aria-label', btn.title);
    }
    btn.addEventListener('click', function () {
      var a = getApi();
      if (a) a.setSpawned(!a.isSpawned());
      refresh();
    });
    refresh();
    var unsub = api.onChange(refresh);
    window.addEventListener('pagehide', function () { try { unsub(); } catch (e) { /* ignore */ } });
    return true;
  }

  function startSpawnButton() {
    var tries = 0;
    (function attempt() {
      if (installSpawnButton() || ++tries > 20) return;
      setTimeout(attempt, 250);
    }());
  }

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true }); else fn();
  }

  if (isTop) ready(createWidget);
  ready(startSpawnButton);
}());
