/* Country code dropdown for every phone field (vanilla JS, no build step). Added to every page by server.js.
   The form's own input stays in place (hidden) and always holds the full number, e.g. "+971 501234567", so each form
   keeps validating and submitting exactly as before. A dropdown and a number box are shown in its place. */
(function () {
  if (window.__gpcPhone) return;
  window.__gpcPhone = true;

  var DEFAULT_ISO = 'AE';
  // ISO code | dial code | name. The first ten are listed on top.
  var DATA = 'AE|971|United Arab Emirates;SA|966|Saudi Arabia;QA|974|Qatar;KW|965|Kuwait;OM|968|Oman;BH|973|Bahrain;IN|91|India;PK|92|Pakistan;GB|44|United Kingdom;US|1|United States;' +
    'AF|93|Afghanistan;AL|355|Albania;DZ|213|Algeria;AD|376|Andorra;AO|244|Angola;AR|54|Argentina;AM|374|Armenia;AU|61|Australia;AT|43|Austria;AZ|994|Azerbaijan;BD|880|Bangladesh;BY|375|Belarus;BE|32|Belgium;BZ|501|Belize;BJ|229|Benin;BT|975|Bhutan;BO|591|Bolivia;BA|387|Bosnia and Herzegovina;BW|267|Botswana;BR|55|Brazil;BN|673|Brunei;BG|359|Bulgaria;BF|226|Burkina Faso;BI|257|Burundi;KH|855|Cambodia;CM|237|Cameroon;CA|1|Canada;CV|238|Cape Verde;TD|235|Chad;CL|56|Chile;CN|86|China;CO|57|Colombia;KM|269|Comoros;CG|242|Congo;CD|243|Congo (DRC);CR|506|Costa Rica;CI|225|Côte d’Ivoire;HR|385|Croatia;CU|53|Cuba;CY|357|Cyprus;CZ|420|Czechia;DK|45|Denmark;DJ|253|Djibouti;EC|593|Ecuador;EG|20|Egypt;SV|503|El Salvador;GQ|240|Equatorial Guinea;ER|291|Eritrea;EE|372|Estonia;SZ|268|Eswatini;ET|251|Ethiopia;FJ|679|Fiji;FI|358|Finland;FR|33|France;GA|241|Gabon;GM|220|Gambia;GE|995|Georgia;DE|49|Germany;GH|233|Ghana;GR|30|Greece;GT|502|Guatemala;GN|224|Guinea;GY|592|Guyana;HT|509|Haiti;HN|504|Honduras;HK|852|Hong Kong;HU|36|Hungary;IS|354|Iceland;ID|62|Indonesia;IR|98|Iran;IQ|964|Iraq;IE|353|Ireland;IL|972|Israel;IT|39|Italy;JP|81|Japan;JO|962|Jordan;KZ|7|Kazakhstan;KE|254|Kenya;KG|996|Kyrgyzstan;LA|856|Laos;LV|371|Latvia;LB|961|Lebanon;LS|266|Lesotho;LR|231|Liberia;LY|218|Libya;LI|423|Liechtenstein;LT|370|Lithuania;LU|352|Luxembourg;MO|853|Macau;MG|261|Madagascar;MW|265|Malawi;MY|60|Malaysia;MV|960|Maldives;ML|223|Mali;MT|356|Malta;MR|222|Mauritania;MU|230|Mauritius;MX|52|Mexico;MD|373|Moldova;MC|377|Monaco;MN|976|Mongolia;ME|382|Montenegro;MA|212|Morocco;MZ|258|Mozambique;MM|95|Myanmar;NA|264|Namibia;NP|977|Nepal;NL|31|Netherlands;NZ|64|New Zealand;NI|505|Nicaragua;NE|227|Niger;NG|234|Nigeria;MK|389|North Macedonia;NO|47|Norway;PS|970|Palestine;PA|507|Panama;PG|675|Papua New Guinea;PY|595|Paraguay;PE|51|Peru;PH|63|Philippines;PL|48|Poland;PT|351|Portugal;RO|40|Romania;RU|7|Russia;RW|250|Rwanda;SN|221|Senegal;RS|381|Serbia;SC|248|Seychelles;SL|232|Sierra Leone;SG|65|Singapore;SK|421|Slovakia;SI|386|Slovenia;SO|252|Somalia;ZA|27|South Africa;KR|82|South Korea;SS|211|South Sudan;ES|34|Spain;LK|94|Sri Lanka;SD|249|Sudan;SR|597|Suriname;SE|46|Sweden;CH|41|Switzerland;SY|963|Syria;TW|886|Taiwan;TJ|992|Tajikistan;TZ|255|Tanzania;TH|66|Thailand;TG|228|Togo;TN|216|Tunisia;TR|90|Turkey;TM|993|Turkmenistan;UG|256|Uganda;UA|380|Ukraine;UY|598|Uruguay;UZ|998|Uzbekistan;VE|58|Venezuela;VN|84|Vietnam;YE|967|Yemen;ZM|260|Zambia;ZW|263|Zimbabwe';
  var LIST = DATA.split(';').map(function (r) { var p = r.split('|'); return { iso: p[0], code: p[1], name: p[2] }; });
  var byIso = {};
  LIST.forEach(function (c) { byIso[c.iso] = c; });

  var CSS = '.gpc-ph{display:flex;gap:8px;align-items:stretch;width:100%;min-width:0}' +
    '.gpc-ph-cc{position:relative;flex:none;display:flex;align-items:center;gap:6px;padding:0 10px;white-space:nowrap;font-weight:600;cursor:pointer}' +
    '.gpc-ph-cc:after{content:"";width:6px;height:6px;margin-top:-3px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);opacity:.55}' +
    '.gpc-ph-cc select{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:16px;border:0}' +
    '.gpc-ph-cc option{color:#0a2540;background:#fff}' +
    '.gpc-ph-cc:focus-within{outline:2px solid #1691bd;outline-offset:1px}' +
    '.gpc-ph input.gpc-ph-num{flex:1 1 0%;width:0!important;min-width:0!important;max-width:none;margin:0}';

  var setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  var live = [];

  /* "+44 7700 900123" -> {iso:'GB', local:'7700 900123'} */
  function split(full, currentIso) {
    var v = String(full || '').trim().replace(/^00/, '+');
    if (v.charAt(0) !== '+') return { iso: currentIso, local: v };
    var digits = v.slice(1).replace(/\D/g, ''), best = null;
    LIST.forEach(function (c) { if (digits.indexOf(c.code) === 0 && (!best || c.code.length > best.code.length)) best = c; });
    if (!best) return { iso: currentIso, local: v };
    if (byIso[currentIso] && byIso[currentIso].code === best.code) best = byIso[currentIso];
    var rest = v.slice(1), left = best.code.length, i = 0;
    while (left && i < rest.length) { if (/\d/.test(rest.charAt(i))) left--; i++; }
    return { iso: best.iso, local: rest.slice(i).replace(/^[\s\-()]+/, '') };
  }

  /* the value the form receives. Too short a number is passed on without the code, so the form's own check rejects it. */
  function compose(iso, local) {
    var v = String(local || '').trim();
    if (/^(\+|00)/.test(v)) return v;
    if (iso !== 'IT') v = v.replace(/^0+/, '');
    var n = v.replace(/\D/g, '').length;
    if (!n) return '';
    return n < 6 ? v : '+' + byIso[iso].code + ' ' + v;
  }

  function enhance(orig) {
    if (orig.__gpcPh || !orig.parentNode) return;
    orig.__gpcPh = true;
    var look = window.getComputedStyle(orig);
    var box = { border: look.border || (look.borderTopWidth + ' ' + look.borderTopStyle + ' ' + look.borderTopColor), radius: look.borderRadius, bg: look.backgroundColor, color: look.color, size: look.fontSize };
    var start = split(orig.value, DEFAULT_ISO);

    var wrap = document.createElement('div');
    wrap.className = 'gpc-ph';

    var cc = document.createElement('span');
    cc.className = 'gpc-ph-cc';
    cc.style.border = box.border;
    cc.style.borderRadius = box.radius;
    cc.style.background = box.bg;
    cc.style.color = box.color;
    cc.style.fontSize = box.size;
    var shown = document.createElement('span');
    var sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Country code');
    sel.setAttribute('autocomplete', 'tel-country-code');
    LIST.forEach(function (c, i) {
      if (i === 10) { var line = document.createElement('option'); line.disabled = true; line.textContent = '──────────'; sel.appendChild(line); }
      var o = document.createElement('option');
      o.value = c.iso;
      o.textContent = c.name + ' (+' + c.code + ')';
      sel.appendChild(o);
    });
    cc.appendChild(shown);
    cc.appendChild(sel);

    var num = document.createElement('input');
    num.type = 'tel';
    num.size = 1; // let the box shrink inside narrow columns
    num.className = (orig.className ? orig.className + ' ' : '') + 'gpc-ph-num';
    num.setAttribute('inputmode', 'tel');
    num.setAttribute('autocomplete', 'tel-national');
    var label = orig.id && document.querySelector('label[for="' + orig.id + '"]');
    if (!label && orig.previousElementSibling && orig.previousElementSibling.tagName === 'LABEL') label = orig.previousElementSibling;
    num.setAttribute('aria-label', label ? label.textContent.replace('*', '').trim() : 'Phone number');
    var hint = orig.getAttribute('placeholder') || '';
    num.placeholder = /^\+/.test(hint) ? '50 000 0000' : hint;
    if (orig.required) { num.required = true; orig.required = false; }

    function showCode() { shown.textContent = sel.value + ' +' + byIso[sel.value].code; }
    function push() {
      var full = compose(sel.value, num.value);
      state.last = full;
      if (orig.value === full) return;
      setValue.call(orig, full);
      orig.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function pull() {
      var p = split(orig.value, sel.value);
      sel.value = p.iso;
      num.value = p.local;
      state.last = orig.value;
      showCode();
    }
    var state = { orig: orig, wrap: wrap, last: orig.value, pull: pull };

    sel.value = start.iso;
    num.value = start.local;
    showCode();
    sel.addEventListener('change', function () { showCode(); push(); num.focus(); });
    num.addEventListener('input', push);
    // a pasted or auto-filled "+44 ..." moves the code into the dropdown
    num.addEventListener('change', function () { if (/^(\+|00)/.test(num.value.trim())) { push(); pull(); } });
    if (label) label.addEventListener('click', function (e) { e.preventDefault(); num.focus(); });

    wrap.appendChild(cc);
    wrap.appendChild(num);
    orig.style.display = 'none';
    orig.parentNode.style.minWidth = '0';
    orig.parentNode.insertBefore(wrap, orig.nextSibling);
    live.push(state);
  }

  function scan() {
    if (!document.getElementById('gpc-ph-css')) {
      var st = document.createElement('style');
      st.id = 'gpc-ph-css';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    live = live.filter(function (s) {
      if (s.orig.isConnected && s.wrap.isConnected) return true;
      if (s.wrap.isConnected) s.wrap.remove();
      s.orig.__gpcPh = false;
      if (s.orig.isConnected) s.orig.style.display = '';
      return false;
    });
    Array.prototype.forEach.call(document.querySelectorAll('input[type="tel"]:not(.gpc-ph-num)'), enhance);
  }

  function start() {
    scan();
    var queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      setTimeout(function () { queued = false; scan(); }, 30);
    }).observe(document.documentElement, { childList: true, subtree: true });
    // follow changes the page makes to the field itself (for example clearing the form)
    setInterval(function () { live.forEach(function (s) { if (s.orig.value !== s.last) s.pull(); }); }, 500);
  }
  // after load, so the first client render is not disturbed
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();
