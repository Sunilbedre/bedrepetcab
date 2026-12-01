/* Animated pet "back to top" button (vanilla JS, no build step). Added to every page by server.js.
   The page re-renders on the client, so the button is put back whenever it disappears. */
(function () {
  if (window.__gpcTop) return;
  window.__gpcTop = true;

  var CSS = [
    '.gpc-top{position:fixed;right:20px;bottom:24px;z-index:39;width:64px;height:64px;padding:0;border:3px solid #fff;border-radius:50%;background:linear-gradient(160deg,#35b6e0,#10719a);box-shadow:0 10px 26px rgba(10,37,64,.28);cursor:pointer;opacity:0;visibility:hidden;transform:translateY(24px) scale(.6);transition:opacity .3s,transform .35s cubic-bezier(.34,1.56,.64,1),visibility .3s}',
    '.gpc-top.on{opacity:1;visibility:visible;transform:none}',
    '.gpc-top:focus-visible{outline:3px solid #f2b13c;outline-offset:3px}',
    '.gpc-top svg{display:block;width:100%;height:100%;overflow:visible;animation:gpcTopBob 2.4s ease-in-out infinite}',
    '.gpc-top .ear-l,.gpc-top .ear-r{transform-box:fill-box;transform-origin:50% 12%;animation:gpcTopEarL 3.2s ease-in-out infinite}',
    '.gpc-top .ear-r{animation-name:gpcTopEarR}',
    '.gpc-top .eye{transform-box:fill-box;transform-origin:center;animation:gpcTopBlink 4s infinite}',
    '.gpc-top .tongue{transform-box:fill-box;transform-origin:50% 0;animation:gpcTopPant .7s ease-in-out infinite}',
    '.gpc-top .tip{position:absolute;right:74px;top:50%;transform:translate(6px,-50%);white-space:nowrap;background:#0a2540;color:#fff;font:700 12px/1 system-ui,sans-serif;padding:8px 10px;border-radius:999px;opacity:0;pointer-events:none;transition:opacity .2s,transform .2s}',
    '.gpc-top:hover .tip,.gpc-top:focus-visible .tip{opacity:1;transform:translate(0,-50%)}',
    '.gpc-top:hover svg{animation:gpcTopWiggle .6s ease-in-out infinite}',
    '.gpc-top .arrow{position:absolute;left:50%;top:-13px;width:24px;height:24px;margin-left:-12px;border-radius:50%;background:#a86d14;border:2px solid #fff;animation:gpcTopArrow 1.4s ease-in-out infinite}',
    '.gpc-top .arrow:after{content:"";position:absolute;left:7px;top:8px;width:6px;height:6px;border-left:2px solid #fff;border-top:2px solid #fff;transform:rotate(45deg)}',
    '.gpc-top.jump{animation:gpcTopJump .8s cubic-bezier(.3,.7,.4,1)}',
    '.gpc-paw{position:fixed;z-index:38;width:22px;height:22px;pointer-events:none;fill:#1691bd;opacity:0;animation:gpcPaw .9s ease-out forwards}',
    '@keyframes gpcTopBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}',
    '@keyframes gpcTopWiggle{0%,100%{transform:rotate(0)}25%{transform:rotate(-9deg)}75%{transform:rotate(9deg)}}',
    '@keyframes gpcTopEarL{0%,70%,100%{transform:rotate(0)}78%{transform:rotate(18deg)}86%{transform:rotate(-4deg)}}',
    '@keyframes gpcTopEarR{0%,70%,100%{transform:rotate(0)}78%{transform:rotate(-18deg)}86%{transform:rotate(4deg)}}',
    '@keyframes gpcTopBlink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}',
    '@keyframes gpcTopPant{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.65)}}',
    '@keyframes gpcTopArrow{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}',
    '@keyframes gpcTopJump{0%{translate:0 0}20%{translate:0 8px;scale:1.08 .9}55%{translate:0 -70px;scale:.95 1.08}100%{translate:0 0;scale:1 1}}',
    '@keyframes gpcPaw{0%{opacity:0;transform:translateY(10px) scale(.5)}30%{opacity:.85}100%{opacity:0;transform:translateY(-26px) scale(1)}}',
    '@media (max-width:1023px){.gpc-top{right:14px;bottom:calc(92px + env(safe-area-inset-bottom,0px));width:54px;height:54px}.gpc-top .tip{display:none}}',
    '@media (prefers-reduced-motion:reduce){.gpc-top,.gpc-top *{animation:none!important;transition:none}}',
    '@media print{.gpc-top{display:none}}'
  ].join('');

  var DOG = '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
    '<ellipse class="ear-l" cx="16" cy="28" rx="7.5" ry="14" fill="#8a5a2b"/>' +
    '<ellipse class="ear-r" cx="48" cy="28" rx="7.5" ry="14" fill="#8a5a2b"/>' +
    '<circle cx="32" cy="33" r="18" fill="#e9b266"/>' +
    '<ellipse cx="32" cy="41" rx="11" ry="9" fill="#fdf0da"/>' +
    '<g fill="#26180c"><circle class="eye" cx="25" cy="29" r="2.8"/><circle class="eye" cx="39" cy="29" r="2.8"/><ellipse cx="32" cy="37" rx="4" ry="3"/></g>' +
    '<g fill="#fff"><circle cx="26" cy="28" r=".9"/><circle cx="40" cy="28" r=".9"/></g>' +
    '<path class="tongue" d="M28.5 43.5h7v3.5a3.5 3.5 0 0 1-7 0z" fill="#f0708a"/>' +
    '<path d="M32 40v3M26.5 42.5q2.8 3 5.5.5q2.7 2.500 5.5-.5" fill="none" stroke="#26180c" stroke-width="1.4" stroke-linecap="round"/>' +
    '</svg><span class="arrow" aria-hidden="true"></span><span class="tip" aria-hidden="true">Back to top</span>';

  var PAW = '<svg class="gpc-paw" viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="16.500" rx="6" ry="5"/><circle cx="4.500" cy="10.500" r="2.500"/><circle cx="9" cy="5.500" r="2.500"/><circle cx="15" cy="5.500" r="2.500"/><circle cx="19.500" cy="10.500" r="2.500"/></svg>';

  var btn, calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  function update() { if (btn) btn.classList.toggle('on', (window.pageYOffset || document.documentElement.scrollTop) > 500); }

  function paws() {
    var r = btn.getBoundingClientRect();
    [0, 1, 2, 3].forEach(function (i) {
      setTimeout(function () {
        var box = document.createElement('div');
        box.innerHTML = PAW;
        var p = box.firstChild;
        p.style.left = (r.left + r.width / 2 - 11 + (i % 2 ? 14 : -14)) + 'px';
        p.style.top = (r.top - 24 - i * 30) + 'px';
        document.body.appendChild(p);
        setTimeout(function () { p.remove(); }, 1000);
      }, i * 110);
    });
  }

  function go() {
    var still = calm && calm.matches;
    if (!still) {
      btn.classList.remove('jump');
      void btn.offsetWidth; // restart the jump
      btn.classList.add('jump');
      paws();
    }
    var from = window.pageYOffset;
    window.scrollTo({ top: 0, behavior: still ? 'instant' : 'smooth' });
    // if the smooth scroll never started (some in-app browsers), jump there
    setTimeout(function () { if (from > 0 && window.pageYOffset === from) window.scrollTo({ top: 0, behavior: 'instant' }); }, 1200);
  }

  function mount() {
    if (!document.body) return;
    if (!document.getElementById('gpc-top-css')) {
      var st = document.createElement('style');
      st.id = 'gpc-top-css';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    if (btn && btn.isConnected) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gpc-top';
    btn.setAttribute('aria-label', 'Back to top');
    btn.innerHTML = DOG;
    btn.addEventListener('click', go);
    btn.addEventListener('animationend', function (e) { if (e.target === btn) btn.classList.remove('jump'); });
    document.body.appendChild(btn);
    update();
  }

  function start() {
    mount();
    window.addEventListener('scroll', update, { passive: true });
    // put it back if the page re-renders
    new MutationObserver(function () { if (!btn || !btn.isConnected || !document.getElementById('gpc-top-css')) mount(); })
      .observe(document.documentElement, { childList: true, subtree: true });
  }
  // wait until the page has finished loading so the first client render is not disturbed
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();
