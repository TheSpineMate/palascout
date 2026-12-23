/* Dedicated Interactive 3D & Sizing Guides Studio (loaded ONLY on /guides/* pages) */
(function () {
  'use strict';

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function cmToFtIn(cm) {
    var totalIn = Math.round(cm / 2.54);
    var ft = Math.floor(totalIn / 12);
    var inch = totalIn % 12;
    return ft + "'" + inch + '"';
  }

  function kgToLb(kg) {
    return Math.round(kg * 2.20462);
  }

  function metersHtml(items) {
    return '<div class="gl-meters">' + items.map(function (m) {
      var pct = clamp(Math.round(m.val), 4, 100);
      return '<div><div class="gl-meter-head"><span>' + esc(m.label) + '</span><span>' + esc(m.text || (pct + '/100')) + '</span></div>' +
        '<div class="gl-meter-track"><div class="gl-meter-fill" style="width:' + pct + '%"></div></div></div>';
    }).join('') + '</div>';
  }

  function pillsHtml(group, options, activeVal) {
    return '<div class="gl-pills" data-pill-group="' + esc(group) + '">' + options.map(function (o) {
      var on = String(o.v) === String(activeVal) ? ' is-active' : '';
      return '<button type="button" class="gl-pill' + on + '" data-val="' + esc(o.v) + '">' + esc(o.l) + '</button>';
    }).join('') + '</div>';
  }

  function renderShell(el, cfg) {
    el.innerHTML =
      '<div class="gl-lab">' +
        '<div class="gl-head">' +
          '<div class="gl-head-left">' +
            '<span class="gl-badge">3D Interactive Lab</span>' +
            '<h3 class="gl-title">' + esc(cfg.title) + '</h3>' +
          '</div>' +
          '<div class="gl-head-actions">' +
            '<button type="button" class="gl-mini-btn is-on" data-gl-orbit>Auto 3D</button>' +
            '<button type="button" class="gl-mini-btn" data-gl-reset>Reset</button>' +
          '</div>' +
        '</div>' +
        '<div class="gl-body">' +
          '<div class="gl-stage-col">' +
            '<div class="gl-stage-grid"></div>' +
            '<div class="gl-viewport" data-gl-viewport>' +
              '<div class="gl-card3d is-orbit" data-gl-card3d>' +
                '<div class="gl-layer-shadow"></div>' +
                '<div class="gl-layer-art" data-gl-art></div>' +
                '<div class="gl-layer-pins" data-gl-pins></div>' +
              '</div>' +
            '</div>' +
            '<div class="gl-stage-foot">' +
              '<span class="gl-stage-hint">Drag or move pointer to tilt in 3D</span>' +
              '<span data-gl-stage-tag>' + esc(cfg.stageTag || 'Live spec preview') + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="gl-controls-col" data-gl-controls></div>' +
        '</div>' +
      '</div>';

    var vp = el.querySelector('[data-gl-viewport]');
    var card = el.querySelector('[data-gl-card3d]');
    var orbitBtn = el.querySelector('[data-gl-orbit]');
    var resetBtn = el.querySelector('[data-gl-reset]');
    var rotY = -12;
    var rotX = 8;
    var dragging = false;
    var startX = 0;
    var startY = 0;

    function applyRot() {
      card.style.transform = 'rotateY(' + rotY.toFixed(1) + 'deg) rotateX(' + rotX.toFixed(1) + 'deg)';
    }
    function stopOrbit() {
      if (card.classList.contains('is-orbit')) {
        card.classList.remove('is-orbit');
        orbitBtn.classList.remove('is-on');
      }
    }

    vp.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.closest && e.target.closest('[data-field-pos]')) return;
      stopOrbit();
      dragging = true;
      card.classList.add('is-dragging');
      startX = e.clientX;
      startY = e.clientY;
      try { vp.setPointerCapture(e.pointerId); } catch (_) {}
    });
    vp.addEventListener('pointermove', function (e) {
      if (dragging) {
        rotY = clamp(rotY + (e.clientX - startX) * 0.45, -42, 42);
        rotX = clamp(rotX - (e.clientY - startY) * 0.35, -26, 26);
        startX = e.clientX;
        startY = e.clientY;
        applyRot();
      } else if (!card.classList.contains('is-orbit') && e.pointerType === 'mouse') {
        var r = vp.getBoundingClientRect();
        var nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        var ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
        rotY = clamp(nx * 22, -26, 26);
        rotX = clamp(-ny * 14, -18, 18);
        applyRot();
      }
    });
    vp.addEventListener('pointerup', function () {
      dragging = false;
      card.classList.remove('is-dragging');
    });
    vp.addEventListener('pointercancel', function () {
      dragging = false;
      card.classList.remove('is-dragging');
    });

    orbitBtn.addEventListener('click', function () {
      var on = !card.classList.contains('is-orbit');
      card.classList.toggle('is-orbit', on);
      orbitBtn.classList.toggle('is-on', on);
      if (on) card.style.transform = '';
    });
    resetBtn.addEventListener('click', function () {
      stopOrbit();
      rotY = 0;
      rotX = 0;
      applyRot();
    });

    return {
      art: el.querySelector('[data-gl-art]'),
      pins: el.querySelector('[data-gl-pins]'),
      controls: el.querySelector('[data-gl-controls]'),
      stageTag: el.querySelector('[data-gl-stage-tag]')
    };
  }

  function bindPills(root, state, onChange) {
    root.querySelectorAll('[data-pill-group]').forEach(function (grp) {
      var key = grp.getAttribute('data-pill-group');
      grp.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-val]');
        if (!btn) return;
        state[key] = btn.getAttribute('data-val');
        grp.querySelectorAll('.gl-pill').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        onChange();
      });
    });
  }

  // =========================================================================
  // 1. PADEL LABS (PalaScout)
  // =========================================================================
  function initPadelRacket3d(el) {
    var ui = renderShell(el, { title: '3D Padel Racket Shape, Sweet-Spot & Carbon Studio', stageTag: 'Interactive Balance & Sweet-Spot' });
    var state = { shape: 'teardrop', face: '12k', core: 'medium' };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>1. Head Shape</span><span class="gl-ctrl-val" data-out="shape"></span></div>' +
        pillsHtml('shape', [{ v: 'round', l: 'Round (Control)' }, { v: 'teardrop', l: 'Teardrop (Hybrid)' }, { v: 'diamond', l: 'Diamond (Power)' }], state.shape) + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>2. Face Material</span><span class="gl-ctrl-val" data-out="face"></span></div>' +
        pillsHtml('face', [{ v: 'fiberglass', l: 'Fiberglass' }, { v: '3k', l: '3K Carbon' }, { v: '12k', l: '12K Carbon' }, { v: '18k', l: '18K Alum' }], state.face) + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>3. EVA Core Density</span><span class="gl-ctrl-val" data-out="core"></span></div>' +
        pillsHtml('core', [{ v: 'soft', l: 'Soft Comfort' }, { v: 'medium', l: 'Multi-EVA' }, { v: 'hard', l: 'Hard HRD' }], state.core) + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    var shapes = {
      round: { name: 'Round Control Pala', bal: 25.5, path: 'M150,24 C205,24 230,66 230,108 C230,152 198,184 150,188 C102,184 70,152 70,108 C70,66 95,24 150,24 Z', sy: 108, rx: 46, ry: 44, pwr: 64, ctl: 94, sw: 95, href: '/control-rackets/', cta: 'Compare Control Rackets' },
      teardrop: { name: 'Teardrop Hybrid Pala', bal: 26.2, path: 'M150,20 C206,20 232,60 225,108 C219,149 188,182 150,188 C112,182 81,149 75,108 C68,60 94,20 150,20 Z', sy: 92, rx: 38, ry: 38, pwr: 82, ctl: 82, sw: 80, href: '/hybrid-rackets/', cta: 'Compare Hybrid Rackets' },
      diamond: { name: 'Diamond Power Pala', bal: 26.9, path: 'M150,18 C212,18 236,52 224,102 C214,144 182,182 150,188 C118,182 86,144 76,102 C64,52 88,18 150,18 Z', sy: 74, rx: 28, ry: 27, pwr: 96, ctl: 66, sw: 62, href: '/power-rackets/', cta: 'Compare Power Rackets' }
    };
    var faces = {
      fiberglass: { lbl: 'Fiberglass (Elastic)', pwr: -8, ctl: 8, comf: 18, note: 'Highest trampoline rebound on slow defensive lobs and easiest on the arm.' },
      '3k': { lbl: '3K Carbon (Balanced)', pwr: 2, ctl: 5, comf: 8, note: 'Crisp all-court weave blending lively volley touch with manageable stiffness.' },
      '12k': { lbl: '12K Carbon (Dry & Direct)', pwr: 9, ctl: 2, comf: -6, note: 'Tight direct hit for aggressive volleys and clean energy transfer on smashes.' },
      '18k': { lbl: '18K Alum Carbon (Tour)', pwr: 8, ctl: 4, comf: 2, note: 'Tour-level aluminized carbon with stable rebound across cold and hot courts.' }
    };
    var cores = {
      soft: { lbl: 'Soft EVA', pwr: -6, ctl: 7, comf: 22 },
      medium: { lbl: 'Multi-EVA', pwr: 3, ctl: 4, comf: 8 },
      hard: { lbl: 'Hard HRD', pwr: 11, ctl: -4, comf: -16 }
    };

    function update() {
      var sh = shapes[state.shape];
      var fc = faces[state.face];
      var cr = cores[state.core];
      var power = clamp(sh.pwr + fc.pwr + cr.pwr, 40, 100);
      var control = clamp(sh.ctl + fc.ctl + cr.ctl, 45, 100);
      var sweet = clamp(sh.sw + (state.core === 'soft' ? 6 : state.core === 'hard' ? -6 : 0), 45, 100);
      var elbow = clamp(72 + fc.comf + cr.comf + (state.shape === 'round' ? 10 : state.shape === 'diamond' ? -14 : 0), 30, 99);

      ui.controls.querySelector('[data-out="shape"]').textContent = sh.bal.toFixed(1) + ' cm balance';
      ui.controls.querySelector('[data-out="face"]').textContent = fc.lbl;
      ui.controls.querySelector('[data-out="core"]').textContent = cr.lbl;

      var holes = '';
      for (var r = 0; r < 5; r++) {
        for (var c = -2; c <= 2; c++) {
          var hx = 150 + c * 22;
          var hy = 52 + r * 24;
          if (Math.abs(c) === 2 && (r === 0 || r === 4)) continue;
          holes += '<circle cx="' + hx + '" cy="' + hy + '" r="3.4" fill="#0f172a" opacity="0.88"/>';
        }
      }
      var balY = state.shape === 'diamond' ? 98 : state.shape === 'teardrop' ? 116 : 134;
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 280" role="img" aria-label="3D Padel racket shape and sweet spot preview">' +
          '<defs>' +
            '<linearGradient id="palaFrame" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#334155"/><stop offset="50%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/></linearGradient>' +
            '<radialGradient id="sweetGlow" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fb923c" stop-opacity="0.92"/><stop offset="60%" stop-color="#ea580c" stop-opacity="0.45"/><stop offset="100%" stop-color="#ea580c" stop-opacity="0"/></radialGradient>' +
          '</defs>' +
          '<path d="' + sh.path + '" fill="url(#palaFrame)" stroke="#ea580c" stroke-width="5.5"/>' +
          '<ellipse cx="150" cy="' + sh.sy + '" rx="' + sh.rx + '" ry="' + sh.ry + '" fill="url(#sweetGlow)"/>' +
          holes +
          '<path d="M132,184 L141,210 L159,210 L168,184 Z" fill="#1e293b" stroke="#64748b" stroke-width="2"/>' +
          '<polygon points="150,190 142,205 158,205" fill="#0f172a"/>' +
          '<rect x="141" y="210" width="18" height="58" rx="4" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>' +
          '<path d="M141,222 L159,226 M141,234 L159,238 M141,246 L159,250 M141,258 L159,262" stroke="#cbd5e1" stroke-width="2"/>' +
          '<line x1="60" y1="' + balY + '" x2="240" y2="' + balY + '" stroke="#38bdf8" stroke-width="1.6" stroke-dasharray="5 4"/>' +
          '<circle cx="150" cy="' + balY + '" r="4.5" fill="#38bdf8"/>' +
        '</svg>';
      ui.pins.innerHTML =
        '<div class="gl-pin" style="top:12px;right:8px">Sweet Spot: <b>' + (state.shape === 'diamond' ? 'High Compact' : state.shape === 'teardrop' ? 'Upper-Mid' : 'Wide Center') + '</b></div>' +
        '<div class="gl-pin" style="bottom:36px;left:8px">Balance: <b>' + sh.bal.toFixed(1) + ' cm</b></div>';

      var tagCls = elbow >= 70 ? '' : elbow >= 52 ? ' is-warn' : ' is-danger';
      var tagTxt = elbow >= 70 ? 'Arm-Friendly Setup' : elbow >= 52 ? 'Intermediate / Club Load' : 'Pro Stiff (Demanding)';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Your Match Profile</div><div class="gl-rec-main">' + esc(sh.name) + '</div></div>' +
        '<span class="gl-rec-tag' + tagCls + '">' + esc(tagTxt) + '</span></div>' +
        '<p class="gl-rec-note">' + esc(fc.note) + '</p>' +
        metersHtml([
          { label: 'Smash Power', val: power },
          { label: 'Defensive Control', val: control },
          { label: 'Sweet Spot Forgiveness', val: sweet },
          { label: 'Elbow Comfort', val: elbow }
        ]) +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + sh.href + '">' + esc(sh.cta) + ' -></a>' +
        '<a class="gl-cta-sec" href="/deals/">See Padel Deals</a></div>';
    }
    bindPills(ui.controls, state, update);
    update();
  }

  function initPadelWeightElbow(el) {
    var ui = renderShell(el, { title: 'Match-Ready Weight & Tennis-Elbow Torque Calculator', stageTag: 'Bare vs. Court-Ready Mass' });
    var state = { bare: 362, grips: 1, protector: '0', shape: 'teardrop', temp: 18 };
    ui.controls.innerHTML =
      '<div class="gl-grid-2">' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Bare Factory Weight</span><span class="gl-ctrl-val" data-out="bare">362g</span></div>' +
          '<input class="gl-range" type="range" min="340" max="378" step="1" value="362" data-in="bare"></div>' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Court Temp</span><span class="gl-ctrl-val" data-out="temp">18 C</span></div>' +
          '<input class="gl-range" type="range" min="5" max="32" step="1" value="18" data-in="temp"></div>' +
      '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Overgrips Wrapped (+6g each)</span></div>' +
        pillsHtml('grips', [{ v: '0', l: '0 (Factory)' }, { v: '1', l: '1 Overgrip (+6g)' }, { v: '2', l: '2 Overgrips (+12g)' }], '1') + '</div>' +
      '<div class="gl-grid-2">' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Head Bumper Protector</span></div>' +
          pillsHtml('protector', [{ v: '0', l: 'None' }, { v: '1', l: 'Top Protector (+8g)' }], '0') + '</div>' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Racket Shape</span></div>' +
          pillsHtml('shape', [{ v: 'round', l: 'Round' }, { v: 'teardrop', l: 'Teardrop' }, { v: 'diamond', l: 'Diamond' }], 'teardrop') + '</div>' +
      '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    function update() {
      var grips = Number(state.grips);
      var prot = state.protector === '1' ? 8 : 0;
      var totalG = Number(state.bare) + grips * 6 + prot;
      var baseBal = state.shape === 'diamond' ? 26.8 : state.shape === 'teardrop' ? 26.2 : 25.5;
      var realBal = baseBal - grips * 0.22 + (prot ? 0.55 : 0);
      var coldPenalty = state.temp < 14 ? (14 - state.temp) * 2.2 : 0;
      var strain = clamp(Math.round((totalG - 335) * 1.45 + (realBal - 25.2) * 18 + coldPenalty), 15, 99);
      var safe = 100 - strain;

      ui.controls.querySelector('[data-out="bare"]').textContent = state.bare + 'g';
      ui.controls.querySelector('[data-out="temp"]').textContent = state.temp + ' C';

      var gaugeAngle = -90 + (strain / 100) * 180;
      var gaugeColor = strain < 48 ? '#10b981' : strain < 70 ? '#f59e0b' : '#f43f5e';
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 240" role="img" aria-label="3D Elbow torque gauge and match-ready racket weight">' +
          '<path d="M48,175 A102,102 0 0,1 252,175" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="18" stroke-linecap="round"/>' +
          '<path d="M48,175 A102,102 0 0,1 120,78" fill="none" stroke="#10b981" stroke-width="18" stroke-linecap="round"/>' +
          '<path d="M124,77 A102,102 0 0,1 196,84" fill="none" stroke="#f59e0b" stroke-width="18"/>' +
          '<path d="M200,87 A102,102 0 0,1 252,175" fill="none" stroke="#f43f5e" stroke-width="18" stroke-linecap="round"/>' +
          '<g transform="translate(150,175) rotate(' + gaugeAngle.toFixed(1) + ')">' +
            '<polygon points="-5,0 0,-86 5,0" fill="#f8fafc"/>' +
            '<circle cx="0" cy="0" r="10" fill="' + gaugeColor + '" stroke="#ffffff" stroke-width="3"/>' +
          '</g>' +
          '<text x="150" y="214" text-anchor="middle" fill="#ffffff" font-size="22" font-weight="800">' + totalG + 'g on court</text>' +
          '<text x="150" y="233" text-anchor="middle" fill="#94a3b8" font-size="12" font-weight="600">Effective balance: ' + realBal.toFixed(1) + ' cm</text>' +
        '</svg>';
      ui.pins.innerHTML =
        '<div class="gl-pin" style="top:14px;left:10px">Added Mass: <b>+' + (totalG - Number(state.bare)) + 'g</b></div>' +
        '<div class="gl-pin" style="top:14px;right:10px">Elbow Safety: <b>' + safe + '/100</b></div>';

      var status = strain < 48 ? ['Low Elbow Stress', '', '/control-rackets/', 'Browse Control Palas']
        : strain < 70 ? ['Moderate Club Torque', ' is-warn', '/hybrid-rackets/', 'Browse Hybrid Palas']
        : ['High Forearm Load', ' is-danger', '/light-rackets/', 'Switch to Light (<355g) Palas'];
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Match-Ready Total Weight</div><div class="gl-rec-main">' + totalG + 'g · ' + realBal.toFixed(1) + ' cm</div></div>' +
        '<span class="gl-rec-tag' + status[1] + '">' + esc(status[0]) + '</span></div>' +
        '<p class="gl-rec-note">' + (prot ? 'Removing the adhesive head protector immediately drops 8g from the tip and lowers balance by ~0.55 cm.' : 'Good call keeping the top bumper off; your balance stays quick on net volleys.') + (state.temp < 14 ? ' Cold air under 14 C stiffens EVA foam, so prioritize Soft or Multi-EVA cores.' : '') + '</p>' +
        metersHtml([{ label: 'Elbow Comfort Index', val: safe }, { label: 'Swing Maneuverability', val: clamp(100 - (totalG - 340) * 1.5, 35, 98) }]) +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + status[2] + '">' + esc(status[3]) + ' -></a></div>';
    }
    ui.controls.querySelectorAll('[data-in]').forEach(function (inp) {
      inp.addEventListener('input', function () { state[inp.getAttribute('data-in')] = Number(inp.value); update(); });
    });
    bindPills(ui.controls, state, update);
    update();
  }

  function initPadelSole3d(el) {
    var ui = renderShell(el, { title: '3D Outsole Tread Comparator & EU / US / UK Converter', stageTag: 'Outsole Grip Geometry' });
    var state = { sole: 'mondo', eu: 42 };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Court Surface &amp; Outsole</span></div>' +
        pillsHtml('sole', [{ v: 'clay', l: 'Clay Herringbone (Sandy)' }, { v: 'mondo', l: 'Mondo WPT (Indoor)' }, { v: 'vibram', l: 'Vibram Hybrid (Mixed)' }], state.sole) + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Your Foot Size (EU)</span><span class="gl-ctrl-val" data-out="size">EU 42</span></div>' +
        '<input class="gl-range" type="range" min="36" max="47" step="0.5" value="42" data-in="eu"></div>' +
      '<div class="gl-result" data-out="result"></div>';

    var soles = {
      clay: { name: 'Clay Herringbone (Espiga)', grip: 96, pivot: 68, dur: 84, href: '/padel-shoes/clay-sole/', note: 'Deep continuous zig-zag chevrons channel loose silica sand cleanly out from under the foot.' },
      mondo: { name: 'Mondo / WPT Padel Outsole', grip: 86, pivot: 96, dur: 86, href: '/padel-shoes/mondo-turf/', note: 'Shallow micro-studs plus a forefoot 360-degree pivot disc stop knees from locking on curly indoor turf.' },
      vibram: { name: 'Hybrid Vibram Compound', grip: 91, pivot: 88, dur: 96, href: '/padel-shoes/vibram/', note: 'Dual-zone high-density Vibram rubber built for players alternating between sandy outdoor and fast indoor courts.' }
    };
    function update() {
      var s = soles[state.sole];
      var eu = Number(state.eu);
      var usM = (eu - 33.5).toFixed(1).replace(/\.0$/, '');
      var uk = (eu - 34.5).toFixed(1).replace(/\.0$/, '');
      ui.controls.querySelector('[data-out="size"]').textContent = 'EU ' + eu + ' / US ' + usM + ' / UK ' + uk;

      var tread = '';
      if (state.sole === 'clay') {
        for (var y = 42; y <= 205; y += 16) {
          tread += '<polyline points="116,' + y + ' 134,' + (y - 7) + ' 150,' + y + ' 166,' + (y - 7) + ' 184,' + y + '" fill="none" stroke="#fb923c" stroke-width="3.2" stroke-linecap="round"/>';
        }
      } else if (state.sole === 'mondo') {
        tread += '<circle cx="150" cy="84" r="24" fill="none" stroke="#38bdf8" stroke-width="3"/><circle cx="150" cy="84" r="12" fill="none" stroke="#38bdf8" stroke-width="2.5"/>';
        for (var my = 122; my <= 206; my += 15) {
          for (var mx = 122; mx <= 178; mx += 14) {
            tread += '<circle cx="' + mx + '" cy="' + my + '" r="3" fill="#fb923c"/>';
          }
        }
      } else {
        tread += '<circle cx="150" cy="82" r="20" fill="none" stroke="#facc15" stroke-width="3"/>';
        for (var vy = 114; vy <= 204; vy += 18) {
          tread += '<polyline points="118,' + vy + ' 136,' + (vy - 6) + ' 150,' + vy + ' 164,' + (vy - 6) + ' 182,' + vy + '" fill="none" stroke="#facc15" stroke-width="3"/>';
        }
      }
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 250" role="img" aria-label="3D Padel shoe outsole tread pattern">' +
          '<path d="M114,58 C114,24 186,24 186,58 L192,126 C192,150 182,174 182,196 C182,226 118,226 118,196 C118,174 108,150 108,126 Z" fill="#1e293b" stroke="#94a3b8" stroke-width="4"/>' +
          tread +
        '</svg>';
      ui.pins.innerHTML =
        '<div class="gl-pin" style="top:14px;right:8px">Size: <b>EU ' + eu + '</b> (US ' + usM + ')</div>' +
        '<div class="gl-pin" style="bottom:20px;left:8px">Toe Clearance: <b>+4 to 5 mm</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Recommended Outsole &amp; Size</div><div class="gl-rec-main">' + esc(s.name) + '</div></div>' +
        '<span class="gl-rec-tag">EU ' + eu + ' · US ' + usM + ' · UK ' + uk + '</span></div>' +
        '<p class="gl-rec-note">' + esc(s.note) + '</p>' +
        metersHtml([{ label: 'Sand Bite Grip', val: s.grip }, { label: '360 Pivot Release', val: s.pivot }, { label: 'Rubber Durability', val: s.dur }, { label: 'Lateral Stability', val: 92 }]) +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + s.href + '">Compare ' + esc(s.name.split(' ')[0]) + ' Shoes -></a><a class="gl-cta-sec" href="/padel-shoes/">All Padel Shoes</a></div>';
    }
    ui.controls.querySelector('[data-in="eu"]').addEventListener('input', function (e) { state.eu = Number(e.target.value); update(); });
    bindPills(ui.controls, state, update);
    update();
  }

  // =========================================================================
  // 2. BJJ / GRAPPLING LABS (GrappleScout)
  // =========================================================================
  function initBjjGiSizer(el) {
    var ui = renderShell(el, { title: 'Interactive BJJ Gi Size & Shrinkage 3D Simulator', stageTag: 'IBJJF 5 cm Cuff Gauge' });
    var state = { cut: 'men', cm: 177, kg: 78, wash: 'cold' };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Cut</span></div>' +
        pillsHtml('cut', [{ v: 'men', l: 'Adult (A0-A6)' }, { v: 'women', l: 'Women (F1-F4)' }, { v: 'kids', l: 'Kids (M0-M4)' }], 'men') + '</div>' +
      '<div class="gl-grid-2">' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Height</span><span class="gl-ctrl-val" data-out="cm">177 cm</span></div>' +
          '<input class="gl-range" type="range" min="110" max="204" step="1" value="177" data-in="cm"></div>' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Weight</span><span class="gl-ctrl-val" data-out="kg">78 kg</span></div>' +
          '<input class="gl-range" type="range" min="20" max="135" step="1" value="78" data-in="kg"></div>' +
      '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Washing Routine</span></div>' +
        pillsHtml('wash', [{ v: 'cold', l: 'Cold Wash + Hang Dry (0-1% shrink)' }, { v: 'hot', l: 'Warm/Dryer (+4% shrink)' }], 'cold') + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    function update() {
      var cm = Number(state.cm);
      var kg = Number(state.kg);
      var shrinkBias = state.wash === 'hot' ? 4 : 0;
      var effCm = cm + shrinkBias;
      var effKg = kg + (state.wash === 'hot' ? 3 : 0);
      var size = 'A2';
      var baseSlug = '/gis/size-a2/';
      var subNote = 'Standard adult athletic fit.';

      if (state.cut === 'kids') {
        if (effCm < 120) size = 'M0';
        else if (effCm < 130) size = 'M1';
        else if (effCm < 142) size = 'M2';
        else if (effCm < 152) size = 'M3';
        else size = 'M4';
        baseSlug = '/gis/kids/';
        subNote = 'Kids cut (M0-M4) with extra growth allowance at sleeve and ankle cuffs.';
      } else if (state.cut === 'women') {
        if (effCm < 158 && effKg < 55) size = 'F1';
        else if (effCm < 166 && effKg < 64) size = 'F2';
        else if (effCm < 174 && effKg < 75) size = 'F3';
        else size = 'F4';
        baseSlug = '/gis/women/';
        subNote = 'Tailored narrower shoulders and tapered waist/hip ratio compared to standard A-sizes.';
      } else {
        var idxH = effCm < 162 ? 0 : effCm < 172 ? 1 : effCm < 181 ? 2 : effCm < 189 ? 3 : effCm < 195 ? 4 : effCm < 200 ? 5 : 6;
        var idxW = effKg < 58 ? 0 : effKg < 70 ? 1 : effKg < 84 ? 2 : effKg < 98 ? 3 : effKg < 113 ? 4 : effKg < 126 ? 5 : 6;
        var base = Math.max(0, Math.min(6, Math.round((idxH + idxW) / 2)));
        var suffix = '';
        if (idxH - idxW >= 1 && base >= 1 && base <= 3) { suffix = 'L'; subNote = 'Long cut gives +3 to 4 cm extra sleeve & pant length without baggy torso.'; }
        else if (idxW - idxH >= 1 && base >= 1 && base <= 3) { suffix = 'H'; subNote = 'Heavy cut gives extra chest and thigh room without tripping over long cuffs.'; }
        size = 'A' + base + suffix;
        var aNum = clamp(base, 1, 4);
        baseSlug = '/gis/size-a' + aNum + '/';
      }

      ui.controls.querySelector('[data-out="cm"]').textContent = cm + ' cm (' + cmToFtIn(cm) + ')';
      ui.controls.querySelector('[data-out="kg"]').textContent = kg + ' kg (' + kgToLb(kg) + ' lb)';

      var cuffGap = state.wash === 'hot' ? 4.4 : 2.6;
      var sleeveW = state.wash === 'hot' ? 18 : 24;
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 250" role="img" aria-label="3D BJJ Gi jacket sizing silhouette">' +
          '<path d="M112,38 L78,52 L34,110 L58,128 L94,88 L94,208 L206,208 L206,88 L242,128 L266,110 L222,52 L188,38 L150,94 Z" fill="#f8fafc" stroke="#38bdf8" stroke-width="3.5" stroke-linejoin="round"/>' +
          '<path d="M112,38 L150,94 L188,38" fill="none" stroke="#1d5bd8" stroke-width="5"/>' +
          '<line x1="150" y1="94" x2="124" y2="208" stroke="#94a3b8" stroke-width="3"/>' +
          '<rect x="92" y="138" width="116" height="16" rx="3" fill="#0f1b33"/>' +
          '<rect x="164" y="138" width="22" height="16" fill="#e11d48"/>' +
          '<line x1="32" y1="122" x2="' + (32 + sleeveW) + '" y2="140" stroke="#10b981" stroke-width="3.5" stroke-dasharray="4 3"/>' +
          '<text x="150" y="185" text-anchor="middle" fill="#0f1b33" font-size="22" font-weight="800">' + esc(size) + '</text>' +
        '</svg>';
      ui.pins.innerHTML =
        '<div class="gl-pin" style="top:12px;left:10px">IBJJF Sleeve Gap: <b>' + cuffGap.toFixed(1) + ' cm</b> (&le;5 cm)</div>' +
        '<div class="gl-pin" style="bottom:16px;right:10px">Shrinkage: <b>' + (state.wash === 'hot' ? '~4% factored in' : 'Minimal') + '</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Recommended Gi Size</div><div class="gl-rec-main">Size ' + esc(size) + '</div></div>' +
        '<span class="gl-rec-tag">IBJJF Legal Fit</span></div>' +
        '<p class="gl-rec-note">' + esc(subNote) + (state.wash === 'hot' ? ' Because hot washing shrinks cotton 3-5%, we already sized up slightly to protect your sleeve length.' : '') + '</p>' +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + baseSlug + '">Compare Size ' + esc(size.replace(/[LH]$/, '')) + ' Gis in Stock -></a><a class="gl-cta-sec" href="/gis/">All BJJ Gis</a></div>';
    }
    ui.controls.querySelectorAll('[data-in]').forEach(function (inp) {
      inp.addEventListener('input', function () { state[inp.getAttribute('data-in')] = Number(inp.value); update(); });
    });
    bindPills(ui.controls, state, update);
    update();
  }

  function initBjjWeaveLab(el) {
    var ui = renderShell(el, { title: '3D Gi Weave & GSM Fabric Inspector', stageTag: 'Fabric Density & IBJJF Rules' });
    var state = { weave: 'pearl450', color: 'white' };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Weave &amp; Fabric Weight (GSM)</span></div>' +
        pillsHtml('weave', [
          { v: 'pearl350', l: '350g Ultralight Pearl' },
          { v: 'pearl450', l: '450g Daily Pearl' },
          { v: 'gold550', l: '550g Heavy Gold' },
          { v: 'ripstop', l: 'Ripstop Travel' }
        ], 'pearl450') + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Gi Color (IBJJF Legal Check)</span></div>' +
        pillsHtml('color', [{ v: 'white', l: 'White' }, { v: 'blue', l: 'Royal Blue' }, { v: 'black', l: 'Black' }, { v: 'navy', l: 'Navy / Green' }], 'white') + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    var weaves = {
      pearl350: { title: '350 gsm Ultralight Pearl', gsm: 350, w: 94, dur: 74, grip: 68, dry: 94, href: '/gis/lightweight/', note: 'Best for hot summer mats, travel bags, and cutting 0.5 kg at tournament weigh-ins.' },
      pearl450: { title: '450 gsm All-Round Pearl', gsm: 450, w: 78, dur: 90, grip: 82, dry: 78, href: '/gis/pearl-weave/', note: 'The gold-standard daily driver: balances comfort, grip resistance, and 3+ year durability.' },
      gold550: { title: '550 gsm Heavy Gold Weave', gsm: 550, w: 54, dur: 98, grip: 96, dry: 52, href: '/gis/gold-weave/', note: 'Thick, armor-like jacket that punishes opponents fingers when breaking collar grips.' },
      ripstop: { title: 'Ripstop Crosshatch', gsm: 300, w: 98, dur: 82, grip: 62, dry: 98, href: '/gis/ripstop-weave/', note: 'Zero-bulk tear-resistant weave ideal for travel and humid gyms (check comp rules before tournaments).' }
    };
    var swatch = { white: '#f8fafc', blue: '#1d5bd8', black: '#1e293b', navy: '#1e3a5f' };

    function update() {
      var w = weaves[state.weave];
      var legal = state.color !== 'navy' && state.weave !== 'ripstop';
      var lines = '';
      var step = state.weave === 'gold550' ? 14 : state.weave === 'pearl450' ? 18 : 22;
      for (var i = 35; i <= 265; i += step) {
        lines += '<line x1="' + i + '" y1="35" x2="' + i + '" y2="215" stroke="rgba(255,255,255,0.22)" stroke-width="' + (state.weave === 'gold550' ? 4 : 2) + '"/>';
      }
      for (var j = 35; j <= 215; j += step) {
        lines += '<line x1="35" y1="' + j + '" x2="265" y2="' + j + '" stroke="rgba(56,189,248,0.28)" stroke-width="' + (state.weave === 'gold550' ? 4 : 2) + '"/>';
      }
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 250" role="img" aria-label="3D BJJ Gi fabric weave close-up">' +
          '<rect x="35" y="35" width="230" height="180" rx="22" fill="' + swatch[state.color] + '" stroke="#38bdf8" stroke-width="3.5"/>' +
          lines +
          '<rect x="82" y="96" width="136" height="58" rx="12" fill="rgba(15,23,42,0.88)"/>' +
          '<text x="150" y="124" text-anchor="middle" fill="#ffffff" font-size="20" font-weight="800">' + w.gsm + ' GSM</text>' +
          '<text x="150" y="143" text-anchor="middle" fill="#38bdf8" font-size="11" font-weight="700">' + (legal ? 'IBJJF COMPLIANT' : 'TRAINING ONLY') + '</text>' +
        '</svg>';
      ui.pins.innerHTML = '<div class="gl-pin" style="top:12px;right:10px">Weave: <b>' + w.gsm + ' g/m2</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Fabric Performance</div><div class="gl-rec-main">' + esc(w.title) + '</div></div>' +
        '<span class="gl-rec-tag' + (legal ? '' : ' is-warn') + '">' + (legal ? 'IBJJF Legal Color & Weave' : 'Training Only (Not IBJJF)') + '</span></div>' +
        '<p class="gl-rec-note">' + esc(w.note) + '</p>' +
        metersHtml([{ label: 'Lightweight Feel', val: w.w }, { label: 'Durability', val: w.dur }, { label: 'Grip Resistance', val: w.grip }, { label: 'Fast Drying', val: w.dry }]) +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + w.href + '">Compare Matching Gis -></a><a class="gl-cta-sec" href="/gis/ibjjf-approved/">IBJJF Approved Gis</a></div>';
    }
    bindPills(ui.controls, state, update);
    update();
  }

  function initBjjNogiKit(el) {
    var ui = renderShell(el, { title: 'Interactive No-Gi Compression Fit & Ranked Kit Builder', stageTag: 'IBJJF No-Gi Kit Preview' });
    var state = { kg: 78, sleeve: 'long', shorts: 'hybrid', rank: 'blue' };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Your Weight</span><span class="gl-ctrl-val" data-out="kg">78 kg</span></div>' +
        '<input class="gl-range" type="range" min="48" max="125" step="1" value="78" data-in="kg"></div>' +
      '<div class="gl-grid-2">' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Rash Guard Sleeve</span></div>' +
          pillsHtml('sleeve', [{ v: 'long', l: 'Long Sleeve' }, { v: 'short', l: 'Short Sleeve' }], 'long') + '</div>' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Shorts Style</span></div>' +
          pillsHtml('shorts', [{ v: 'standard', l: 'Standard' }, { v: 'hybrid', l: 'Hybrid (Lined)' }, { v: 'comp', l: 'Vale Tudo' }], 'hybrid') + '</div>' +
      '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>IBJJF Belt Rank Color</span></div>' +
        pillsHtml('rank', [{ v: 'white', l: 'White' }, { v: 'blue', l: 'Blue' }, { v: 'purple', l: 'Purple' }, { v: 'brown', l: 'Brown' }, { v: 'black', l: 'Black' }], 'blue') + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    var ranks = { white: '#f8fafc', blue: '#2563eb', purple: '#7c3aed', brown: '#78350f', black: '#0f172a' };
    function update() {
      var kg = Number(state.kg);
      var sz = kg < 60 ? 'XS / S' : kg < 72 ? 'S / M' : kg < 84 ? 'M / L' : kg < 96 ? 'L / XL' : 'XL / XXL';
      ui.controls.querySelector('[data-out="kg"]').textContent = kg + ' kg (' + kgToLb(kg) + ' lb)';
      var rc = ranks[state.rank];
      var slvPath = state.sleeve === 'long'
        ? 'M95,46 L42,102 L58,118 L98,78 L98,142 L202,142 L202,78 L242,118 L258,102 L205,46 Z'
        : 'M95,46 L64,74 L78,92 L98,78 L98,142 L202,142 L202,78 L222,92 L236,74 L205,46 Z';
      var shH = state.shorts === 'comp' ? 196 : 216;
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 250" role="img" aria-label="3D No-Gi rash guard and shorts kit preview">' +
          '<path d="' + slvPath + '" fill="#1e293b" stroke="' + rc + '" stroke-width="5" stroke-linejoin="round"/>' +
          '<rect x="98" y="88" width="104" height="14" fill="' + rc + '"/>' +
          '<path d="M104,150 L196,150 L204,' + shH + ' L156,' + shH + ' L150,180 L144,' + shH + ' L96,' + shH + ' Z" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>' +
        '</svg>';
      ui.pins.innerHTML = '<div class="gl-pin" style="top:12px;right:10px">Compression Size: <b>' + esc(sz) + '</b></div>';
      var sHref = state.shorts === 'hybrid' ? '/shorts/hybrid/' : state.shorts === 'comp' ? '/shorts/compression/' : '/shorts/';
      var rHref = state.sleeve === 'long' ? '/rash-guards/long-sleeve/' : '/rash-guards/short-sleeve/';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Recommended No-Gi Kit</div><div class="gl-rec-main">Size ' + esc(sz) + ' · ' + esc(state.sleeve === 'long' ? 'Long Sleeve' : 'Short Sleeve') + '</div></div>' +
        '<span class="gl-rec-tag">Pocket-Free IBJJF Ready</span></div>' +
        '<p class="gl-rec-note">Go snug on rash guards so grips cannot catch loose fabric; pair with pocket-free shorts and spats if training on rough mats.</p>' +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + rHref + '">Compare Rash Guards -></a><a class="gl-cta-sec" href="' + sHref + '">Compare Shorts</a><a class="gl-cta-sec" href="/rash-guards/ranked/">Ranked Gear</a></div>';
    }
    ui.controls.querySelector('[data-in="kg"]').addEventListener('input', function (e) { state.kg = Number(e.target.value); update(); });
    bindPills(ui.controls, state, update);
    update();
  }

  // =========================================================================
  // 3. STRIKING LABS (StrikingScout)
  // =========================================================================
  function initStrikingOzCalc(el) {
    var ui = renderShell(el, { title: 'Interactive Glove Oz & Padding Depth 3D Selector', stageTag: 'Knuckle Foam Cross-Section' });
    var state = { kg: 76, use: 'sparring' };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Your Body Weight</span><span class="gl-ctrl-val" data-out="kg">76 kg</span></div>' +
        '<input class="gl-range" type="range" min="45" max="125" step="1" value="76" data-in="kg"></div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Primary Training Session</span></div>' +
        pillsHtml('use', [
          { v: 'pads', l: 'Thai Pads / Speed' },
          { v: 'bag', l: 'Heavy Bag' },
          { v: 'all', l: 'All-Round Class' },
          { v: 'sparring', l: 'Live Sparring' },
          { v: 'mma', l: 'MMA Spar / Fight' }
        ], 'sparring') + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    function update() {
      var kg = Number(state.kg);
      ui.controls.querySelector('[data-out="kg"]').textContent = kg + ' kg (' + kgToLb(kg) + ' lb)';
      var oz = '16 oz';
      var href = '/sparring-gloves/';
      var prot = 92;
      var spd = 68;
      var foamPx = 28;
      var note = 'Universal gym requirement for partner sparring. Keep a second lighter pair for heavy bags so foam stays plush.';
      if (state.use === 'mma') {
        oz = '7 oz Spar / 4 oz Fight';
        href = '/mma-gloves/';
        prot = 56;
        spd = 98;
        foamPx = 14;
        note = 'Use puffy 7 oz MMA sparring gloves for live rounds with takedowns; save 4 oz gloves for mitts and bouts.';
      } else if (state.use === 'pads') {
        oz = kg < 70 ? '10 oz' : '12 oz';
        href = '/bag-gloves/';
        prot = 66;
        spd = 95;
        foamPx = 18;
        note = 'Crisp knuckle feedback and fast snap on Thai pads and focus mitts without shoulder fatigue.';
      } else if (state.use === 'bag') {
        oz = kg < 65 ? '12 oz' : kg < 88 ? '14 oz' : '16 oz';
        href = '/bag-gloves/';
        prot = 80;
        spd = 82;
        foamPx = 22;
        note = 'Dense bag foam protects your metacarpals on heavy leather/sand bags without ruining your sparring pair.';
      } else if (state.use === 'all') {
        oz = kg < 64 ? '12 oz' : kg < 80 ? '14 oz' : '16 oz';
        href = '/boxing-gloves/';
        prot = 84;
        spd = 78;
        foamPx = 24;
        note = 'Best single-pair compromise for partner drills, pads, and light technical rounds with 180-inch wraps.';
      } else {
        oz = kg < 62 ? '14 oz' : kg > 95 ? '18 oz' : '16 oz';
        href = '/sparring-gloves/';
        prot = kg > 95 ? 99 : 94;
        spd = kg > 95 ? 58 : 68;
        foamPx = kg > 95 ? 34 : 28;
      }

      ui.art.innerHTML =
        '<svg viewBox="0 0 300 250" role="img" aria-label="3D Boxing glove padding profile">' +
          '<rect x="104" y="156" width="92" height="66" rx="14" fill="#1e293b" stroke="#94a3b8" stroke-width="3"/>' +
          '<rect x="100" y="176" width="100" height="22" rx="6" fill="#0f172a" stroke="#e11d48" stroke-width="2.5"/>' +
          '<path d="M84,116 C84,48 112,26 154,26 C198,26 224,52 224,104 C224,142 204,162 184,162 L114,162 C92,162 84,142 84,116 Z" fill="#be123c" stroke="#fda4af" stroke-width="3"/>' +
          '<path d="M94,' + (58 + foamPx) + ' C108,34 196,34 212,' + (58 + foamPx) + ' C196,' + (48 + foamPx * 0.4) + ' 112,' + (48 + foamPx * 0.4) + ' 94,' + (58 + foamPx) + ' Z" fill="#fb7185" opacity="0.65"/>' +
          '<path d="M74,104 C74,84 96,80 104,96 L104,140 C92,144 74,132 74,104 Z" fill="#9f1239" stroke="#fda4af" stroke-width="2.5"/>' +
          '<text x="154" y="120" text-anchor="middle" fill="#ffffff" font-size="24" font-weight="800">' + esc(oz.split(' ')[0] + ' ' + (oz.split(' ')[1] || '')) + '</text>' +
        '</svg>';
      ui.pins.innerHTML =
        '<div class="gl-pin" style="top:14px;right:10px">Knuckle Foam: <b>' + foamPx + ' mm zone</b></div>' +
        '<div class="gl-pin" style="bottom:18px;left:10px">Fit With: <b>180" Wraps</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Recommended Glove Weight</div><div class="gl-rec-main">' + esc(oz) + '</div></div>' +
        '<span class="gl-rec-tag">Coach Approved</span></div>' +
        '<p class="gl-rec-note">' + esc(note) + '</p>' +
        metersHtml([{ label: 'Knuckle & Partner Protection', val: prot }, { label: 'Hand Speed & Snap', val: spd }]) +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + href + '">Compare ' + esc(oz.split(' / ')[0]) + ' Gloves -></a><a class="gl-cta-sec" href="/muay-thai-gloves/">Muay Thai Cut</a></div>';
    }
    ui.controls.querySelector('[data-in="kg"]').addEventListener('input', function (e) { state.kg = Number(e.target.value); update(); });
    bindPills(ui.controls, state, update);
    update();
  }

  function initStrikingCut3d(el) {
    var ui = renderShell(el, { title: '3D Boxing vs. Muay Thai Cuff & Foam Anatomy', stageTag: 'Interactive Cuff & Clinch Hinge' });
    var state = { cut: 'thai' };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Compare Glove Cut</span></div>' +
        pillsHtml('cut', [{ v: 'boxing', l: 'Pure Boxing Cut' }, { v: 'thai', l: 'Muay Thai Cut' }, { v: 'hybrid', l: 'Mexican-Thai Hybrid' }], 'thai') + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    var cuts = {
      boxing: { name: 'Pure Boxing Cut', cuffH: 88, wrist: 96, clinch: 48, kick: 62, href: '/boxing-gloves/', note: 'Longer, rigid cuff locks your forearm straight on heavy hooks and overhands; front-loaded knuckle foam.' },
      thai: { name: 'Traditional Muay Thai Cut', cuffH: 56, wrist: 74, clinch: 96, kick: 95, href: '/muay-thai-gloves/', note: 'Shorter hinged cuff lets you bend your wrist to catch body kicks and control the plum clinch, with extra outer-hand padding.' },
      hybrid: { name: 'Mexican-Thai Hybrid Cut', cuffH: 72, wrist: 88, clinch: 82, kick: 84, href: '/sparring-gloves/', note: 'Splits the difference for kickboxers and MMA strikers wanting locked wrists without losing clinch grip.' }
    };
    function update() {
      var c = cuts[state.cut];
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 250" role="img" aria-label="3D Boxing vs Muay Thai glove cuff comparison">' +
          '<rect x="106" y="140" width="88" height="' + c.cuffH + '" rx="12" fill="#1e293b" stroke="#38bdf8" stroke-width="3.5"/>' +
          '<path d="M90,104 C90,46 116,28 150,28 C192,28 214,50 214,100 C214,132 198,146 184,146 L116,146 C98,146 90,130 90,104 Z" fill="#e11d48" stroke="#fecdd3" stroke-width="3"/>' +
          (state.cut === 'thai' ? '<path d="M204,54 C220,74 220,114 202,134" fill="none" stroke="#facc15" stroke-width="7" stroke-linecap="round"/>' : '') +
          '<line x1="88" y1="142" x2="212" y2="142" stroke="#38bdf8" stroke-width="2" stroke-dasharray="4 4"/>' +
        '</svg>';
      ui.pins.innerHTML =
        '<div class="gl-pin" style="bottom:14px;right:8px">Cuff Length: <b>' + (state.cut === 'boxing' ? 'Long Locked' : state.cut === 'thai' ? 'Short Hinged' : 'Mid Hybrid') + '</b></div>' +
        '<div class="gl-pin" style="top:14px;left:8px">Kick Shield: <b>' + c.kick + '/100</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Anatomy Verdict</div><div class="gl-rec-main">' + esc(c.name) + '</div></div>' +
        '<span class="gl-rec-tag">Live Spec Match</span></div>' +
        '<p class="gl-rec-note">' + esc(c.note) + '</p>' +
        metersHtml([{ label: 'Wrist Splint Lock', val: c.wrist }, { label: 'Clinch & Catch Mobility', val: c.clinch }, { label: 'Shin/Kick Blocking', val: c.kick }, { label: 'Punch Alignment', val: state.cut === 'boxing' ? 96 : 84 }]) +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + c.href + '">Compare ' + esc(c.name.split(' ')[0]) + ' Gloves -></a></div>';
    }
    bindPills(ui.controls, state, update);
    update();
  }

  function initStrikingDurability(el) {
    var ui = renderShell(el, { title: 'Glove Shell Lifespan & Closure Lab', stageTag: 'Projected Gym Lifespan' });
    var state = { shell: 'leather', closure: 'velcro', sessions: 4 };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Outer Shell Material</span></div>' +
        pillsHtml('shell', [{ v: 'leather', l: 'Real Cowhide Leather' }, { v: 'micro', l: 'Pro Microfiber' }, { v: 'pu', l: 'Budget PU' }], 'leather') + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Wrist Closure</span></div>' +
        pillsHtml('closure', [{ v: 'velcro', l: 'Velcro Strap' }, { v: 'lace', l: 'Lace-Up' }], 'velcro') + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Gym Sessions / Week</span><span class="gl-ctrl-val" data-out="sess">4x / week</span></div>' +
        '<input class="gl-range" type="range" min="1" max="7" step="1" value="4" data-in="sessions"></div>' +
      '<div class="gl-result" data-out="result"></div>';

    function update() {
      var sess = Number(state.sessions);
      var baseMonths = state.shell === 'leather' ? 42 : state.shell === 'micro' ? 34 : 11;
      var months = Math.max(4, Math.round(baseMonths * (3 / Math.max(1.5, sess))));
      ui.controls.querySelector('[data-out="sess"]').textContent = sess + 'x / week';
      var fillCol = state.shell === 'leather' ? '#7c2d12' : state.shell === 'micro' ? '#1e293b' : '#475569';
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 230" role="img" aria-label="3D Glove material swatch and lifespan estimate">' +
          '<rect x="44" y="34" width="212" height="162" rx="22" fill="' + fillCol + '" stroke="#fb7185" stroke-width="3.5"/>' +
          '<text x="150" y="106" text-anchor="middle" fill="#ffffff" font-size="34" font-weight="800">~' + months + ' mos</text>' +
          '<text x="150" y="134" text-anchor="middle" fill="#fda4af" font-size="13" font-weight="700">' + (state.shell === 'leather' ? 'FULL-GRAIN COWHIDE' : state.shell === 'micro' ? 'PRO MICROFIBER' : 'SYNTHETIC PU') + '</text>' +
          '<text x="150" y="158" text-anchor="middle" fill="#cbd5e1" font-size="11">' + (state.closure === 'velcro' ? '3-sec Solo On/Off Strap' : 'Pro Custom Lace Lockdown') + '</text>' +
        '</svg>';
      ui.pins.innerHTML = '<div class="gl-pin" style="top:12px;right:10px">Drying Speed: <b>' + (state.shell === 'micro' ? 'Fast' : state.shell === 'leather' ? 'Medium (air out)' : 'Slow') + '</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Estimated Lifespan</div><div class="gl-rec-main">~' + months + ' Months at ' + sess + 'x/wk</div></div>' +
        '<span class="gl-rec-tag' + (state.shell === 'pu' ? ' is-warn' : '') + '">' + (state.shell === 'leather' ? 'Best Long-Term Value' : state.shell === 'micro' ? 'Fastest Dry & Zero Break-In' : 'Beginner Only') + '</span></div>' +
        '<p class="gl-rec-note">' + (state.closure === 'lace' ? 'Lace-ups give unbeatable wrist support; add a pair of $15 lace-to-velcro converters if you train solo.' : 'Velcro straps let you swap between pads, bag, and clinch drills in 3 seconds.') + '</p>' +
        '<div class="gl-cta-row"><a class="gl-cta" href="/boxing-gloves/">Compare Leather &amp; Microfiber Gloves -></a></div>';
    }
    ui.controls.querySelector('[data-in="sessions"]').addEventListener('input', function (e) { state.sessions = Number(e.target.value); update(); });
    bindPills(ui.controls, state, update);
    update();
  }

  // =========================================================================
  // 4. HOCKEY LABS (TwigScout)
  // =========================================================================
  function initHockeyStick3d(el) {
    var ui = renderShell(el, { title: '3D Hockey Stick Flex, Cut-Length & Curve Simulator', stageTag: 'Live Carbon Shaft Bend' });
    var state = { lb: 175, cut: 2, kick: 'low', curve: 'p92' };
    ui.controls.innerHTML =
      '<div class="gl-grid-2">' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Player Weight</span><span class="gl-ctrl-val" data-out="lb">175 lbs</span></div>' +
          '<input class="gl-range" type="range" min="70" max="240" step="5" value="175" data-in="lb"></div>' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Inches Cut Off Shaft</span><span class="gl-ctrl-val" data-out="cut">2"</span></div>' +
          '<input class="gl-range" type="range" min="0" max="5" step="0.5" value="2" data-in="cut"></div>' +
      '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Kick Point</span></div>' +
        pillsHtml('kick', [{ v: 'low', l: 'Low Kick (Quick Snap)' }, { v: 'hybrid', l: 'Hybrid (All-Round)' }, { v: 'mid', l: 'Mid Kick (Heavy Blast)' }], 'low') + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Blade Pattern</span></div>' +
        pillsHtml('curve', [{ v: 'p92', l: 'P92 / P29' }, { v: 'p28', l: 'P28 Toe' }, { v: 'p88', l: 'P88 Mid' }, { v: 'p90tm', l: 'P90TM Max' }], 'p92') + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    var curves = {
      p92: { lbl: 'P92 / P29 (Mid-Toe Open)', href: '/hockey-sticks/p92-p29-curve/', bend: 14, note: 'Best all-around curve: easy roof shots, clean passes, forgiving backhands.' },
      p28: { lbl: 'P28 (Aggressive Toe Hook)', href: '/hockey-sticks/p28-curve/', bend: 26, note: 'Snipers who shoot off the front toe pocket for instant drag-and-release elevation.' },
      p88: { lbl: 'P88 (Closed Mid Curve)', href: '/hockey-sticks/p88-curve/', bend: 7, note: 'Flat saucer passes, accurate low point shots, and rock-solid backhands.' },
      p90tm: { lbl: 'P90TM (Max-Height Hybrid)', href: '/hockey-sticks/', bend: 18, note: 'Extra blade height for faceoffs and net-front deflections with mild toe twist.' }
    };

    function update() {
      var lb = Number(state.lb);
      var cut = Number(state.cut);
      var targetPlayFlex = Math.round(lb * 0.45 / 5) * 5;
      var buyFlex = Math.max(30, Math.round((targetPlayFlex - cut * 3.5) / 5) * 5);
      var realCutFlex = Math.round(buyFlex + cut * 3.5);
      var div = buyFlex < 55 ? 'Junior' : buyFlex < 70 ? 'Intermediate' : 'Senior';
      var divHref = div === 'Junior' ? '/hockey-sticks/junior/' : div === 'Intermediate' ? '/hockey-sticks/intermediate/' : '/hockey-sticks/senior/';
      var cv = curves[state.curve];

      ui.controls.querySelector('[data-out="lb"]').textContent = lb + ' lbs (' + Math.round(lb / 2.205) + ' kg)';
      ui.controls.querySelector('[data-out="cut"]').textContent = cut + '" (+' + Math.round(cut * 3.5) + ' flex)';

      var kx = state.kick === 'low' ? 188 : state.kick === 'hybrid' ? 148 : 112;
      var ky = state.kick === 'low' ? 136 : state.kick === 'hybrid' ? 124 : 116;
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 230" role="img" aria-label="3D Hockey stick kick point and blade curve diagram">' +
          '<path d="M24,78 Q' + kx + ',' + ky + ' 228,154 L268,' + (152 - cv.bend) + '" fill="none" stroke="#38bdf8" stroke-width="10" stroke-linecap="round"/>' +
          '<path d="M226,154 L272,' + (152 - cv.bend) + ' L274,' + (168 - cv.bend) + ' L222,168 Z" fill="#0284c7" stroke="#e0f2fe" stroke-width="2"/>' +
          '<circle cx="' + kx + '" cy="' + ky + '" r="16" fill="#0284c7" opacity="0.35"/>' +
          '<circle cx="' + kx + '" cy="' + ky + '" r="7" fill="#38bdf8" stroke="#ffffff" stroke-width="2"/>' +
          (cut > 0 ? '<line x1="' + (24 + cut * 9) + '" y1="54" x2="' + (24 + cut * 9) + '" y2="104" stroke="#f43f5e" stroke-width="2.5" stroke-dasharray="4 3"/>' : '') +
        '</svg>';
      ui.pins.innerHTML =
        '<div class="gl-pin" style="top:12px;left:10px">Buy Uncut: <b>' + buyFlex + ' Flex</b></div>' +
        '<div class="gl-pin" style="bottom:16px;right:10px">After ' + cut + '" Cut: <b>~' + realCutFlex + ' Flex</b></div>';

      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Recommended Stick Spec</div><div class="gl-rec-main">' + div + ' ' + buyFlex + ' Flex · ' + esc(state.curve.toUpperCase()) + '</div></div>' +
        '<span class="gl-rec-tag">Plays Like ~' + realCutFlex + ' Flex</span></div>' +
        '<p class="gl-rec-note">' + esc(cv.note) + (cut >= 3 ? ' Tip: cutting ' + cut + '" stiffens a Senior shaft dramatically; consider an Intermediate shaft out of the rack.' : '') + '</p>' +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + divHref + '">Compare ' + div + ' Sticks -></a><a class="gl-cta-sec" href="' + cv.href + '">' + esc(state.curve.toUpperCase()) + ' Curve</a><a class="gl-cta-sec" href="/hockey-sticks/' + state.kick + '-kick/">' + esc(state.kick.toUpperCase()) + ' Kick</a></div>';
    }
    ui.controls.querySelectorAll('[data-in]').forEach(function (inp) {
      inp.addEventListener('input', function () { state[inp.getAttribute('data-in')] = Number(inp.value); update(); });
    });
    bindPills(ui.controls, state, update);
    update();
  }

  function initHockeySkateFit(el) {
    var ui = renderShell(el, { title: 'Shoe-to-Skate Size & Bauer Fit 1/2/3 vs. CCM Converter', stageTag: '3D Boot Volume Profile' });
    var state = { shoe: 10, gender: 'men', volume: 'regular' };
    ui.controls.innerHTML =
      '<div class="gl-grid-2">' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>US Sneaker Size</span><span class="gl-ctrl-val" data-out="shoe">US 10</span></div>' +
          '<input class="gl-range" type="range" min="4" max="14" step="0.5" value="10" data-in="shoe"></div>' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Shoe Scale</span></div>' +
          pillsHtml('gender', [{ v: 'men', l: 'US Men (-1.5)' }, { v: 'women', l: 'US Women (-2.5)' }], 'men') + '</div>' +
      '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Foot Width &amp; Instep Volume</span></div>' +
        pillsHtml('volume', [{ v: 'narrow', l: 'Low / Narrow' }, { v: 'regular', l: 'Medium / Regular' }, { v: 'wide', l: 'High / Wide (EE)' }], 'regular') + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    var vols = {
      narrow: { bauer: 'Fit 1', ccm: 'Tapered', href: '/hockey-skates/fit-1/', w: 58, note: 'Snug low-volume heel lock for narrow feet without lace pinching.' },
      regular: { bauer: 'Fit 2', ccm: 'Regular (D)', href: '/hockey-skates/fit-2/', w: 74, note: 'Matches ~65% of skaters; pencil test clears 3rd & 4th eyelets cleanly.' },
      wide: { bauer: 'Fit 3', ccm: 'Wide (EE / 2E)', href: '/hockey-skates/fit-3/', w: 92, note: 'Deep instep and broad forefoot to eliminate lace bite and arch cramping.' }
    };
    function update() {
      var skate = Math.max(1, Number(state.shoe) - (state.gender === 'women' ? 2.5 : 1.5));
      var v = vols[state.volume];
      var holderMm = skate < 4 ? 238 : skate < 5.5 ? 246 : skate < 7 ? 254 : skate < 8 ? 263 : skate < 9.5 ? 272 : skate < 11 ? 280 : 288;
      var div = skate < 4 ? 'Junior' : skate < 7 ? 'Intermediate' : 'Senior';
      ui.controls.querySelector('[data-out="shoe"]').textContent = 'US ' + state.shoe;
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 235" role="img" aria-label="3D Hockey skate boot and runner profile">' +
          '<path d="M84,48 L142,48 L156,120 L226,136 C242,140 244,162 226,166 L82,166 Z" fill="#0f172a" stroke="#38bdf8" stroke-width="3.5" stroke-linejoin="round"/>' +
          '<path d="M94,166 L104,196 L216,196 L224,166 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2.5"/>' +
          '<path d="M86,202 Q158,214 234,200" fill="none" stroke="#e2e8f0" stroke-width="5" stroke-linecap="round"/>' +
          '<rect x="116" y="76" width="' + (v.w * 0.45).toFixed(0) + '" height="40" rx="8" fill="#0284c7" opacity="0.55"/>' +
          '<text x="155" y="150" text-anchor="middle" fill="#ffffff" font-size="18" font-weight="800">Size ' + skate + ' · ' + v.bauer + '</text>' +
        '</svg>';
      ui.pins.innerHTML =
        '<div class="gl-pin" style="top:12px;right:10px">Steel Holder: <b>' + holderMm + ' mm</b></div>' +
        '<div class="gl-pin" style="bottom:12px;left:10px">Division: <b>' + div + '</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Exact Skate Fit</div><div class="gl-rec-main">Size ' + skate + ' · Bauer ' + v.bauer + ' / CCM ' + v.ccm + '</div></div>' +
        '<span class="gl-rec-tag">' + holderMm + ' mm Runner</span></div>' +
        '<p class="gl-rec-note">' + esc(v.note) + ' Remember to pull laces outward (never upward) when heat-molding.</p>' +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + v.href + '">Compare ' + v.bauer + ' Skates -></a><a class="gl-cta-sec" href="/hockey-skates/">All Hockey Skates</a></div>';
    }
    ui.controls.querySelector('[data-in="shoe"]').addEventListener('input', function (e) { state.shoe = Number(e.target.value); update(); });
    bindPills(ui.controls, state, update);
    update();
  }

  function initHockeyBlade3d(el) {
    var ui = renderShell(el, { title: '3D Ice Blade Rocker & Outdoor Warmth Comparator', stageTag: 'Blade Contact & Insulation' });
    var state = { style: 'hockey', temp: -6 };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Skate Category</span></div>' +
        pillsHtml('style', [{ v: 'hockey', l: 'Hockey Skate' }, { v: 'figure', l: 'Figure Skate' }, { v: 'pond', l: 'Recreational / Pond' }], 'hockey') + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Rink / Pond Air Temp</span><span class="gl-ctrl-val" data-out="temp">-6 C</span></div>' +
        '<input class="gl-range" type="range" min="-20" max="10" step="1" value="-6" data-in="temp"></div>' +
      '<div class="gl-result" data-out="result"></div>';

    var styles = {
      hockey: { name: 'Rockered Hockey Runner (9-10 ft)', turn: 96, stab: 68, warm: 42, href: '/hockey-skates/', note: 'Curved front & heel rocker for explosive crossovers and hockey stops; thin composite liner gets cold outdoors.' },
      figure: { name: 'Flat Figure Blade (7-8 ft + Toe Pick)', turn: 76, stab: 94, warm: 66, href: '/ice-skates/', note: 'Extended rear tail makes standing balance effortless; front toe pick is for jumps and spins, never pushing.' },
      pond: { name: 'Insulated Recreational / Pond Boot', turn: 78, stab: 86, warm: 96, href: '/ice-skates/', note: 'Fleece / Thinsulate lining keeps toes warm for 2+ hours on frozen lakes and backyard rinks.' }
    };
    function update() {
      var s = styles[state.style];
      var coldWarn = state.style === 'hockey' && state.temp <= -8;
      ui.controls.querySelector('[data-out="temp"]').textContent = state.temp + ' C (' + Math.round(state.temp * 1.8 + 32) + ' F)';
      var bladePath = state.style === 'figure'
        ? 'M52,158 L244,158 L256,144 M242,158 L248,149 L253,156'
        : state.style === 'hockey'
          ? 'M64,144 Q150,174 236,144'
          : 'M58,150 Q150,166 242,150';
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 220" role="img" aria-label="3D Ice skate blade curvature comparison">' +
          '<line x1="20" y1="168" x2="280" y2="168" stroke="#38bdf8" stroke-width="2" stroke-dasharray="6 4"/>' +
          '<path d="' + bladePath + '" fill="none" stroke="#f8fafc" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<text x="150" y="96" text-anchor="middle" fill="#ffffff" font-size="18" font-weight="800">' + esc(s.name.split(' (')[0]) + '</text>' +
          '<text x="150" y="120" text-anchor="middle" fill="#38bdf8" font-size="12" font-weight="700">' + (state.style === 'figure' ? 'Front Toe Pick + Extended Tail' : state.style === 'hockey' ? 'Zero Toe Pick · Tight Rocker' : 'Warm Insulated Comfort Liner') + '</text>' +
        '</svg>';
      ui.pins.innerHTML = '<div class="gl-pin" style="top:12px;right:10px">Warmth at ' + state.temp + ' C: <b>' + s.warm + '/100</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Ice Profile</div><div class="gl-rec-main">' + esc(s.name) + '</div></div>' +
        '<span class="gl-rec-tag' + (coldWarn ? ' is-warn' : '') + '">' + (coldWarn ? 'Chilly Outdoors: Consider Pond Boot' : 'Ideal Match') + '</span></div>' +
        '<p class="gl-rec-note">' + esc(s.note) + '</p>' +
        metersHtml([{ label: 'Agility & Crossovers', val: s.turn }, { label: 'Fore-Aft Stability', val: s.stab }, { label: 'Sub-Zero Warmth', val: s.warm }, { label: 'Beginner Ease', val: state.style === 'hockey' ? 68 : 92 }]) +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + s.href + '">Compare Matching Skates -></a></div>';
    }
    ui.controls.querySelector('[data-in="temp"]').addEventListener('input', function (e) { state.temp = Number(e.target.value); update(); });
    bindPills(ui.controls, state, update);
    update();
  }

  // =========================================================================
  // 5. PICKLEBALL LABS (DinkProScout)
  // =========================================================================
  function initPickleballCore3d(el) {
    var ui = renderShell(el, { title: '3D Honeycomb Core Thickness Lab (13mm vs. 16mm vs. 20mm)', stageTag: 'Interactive Core Cutaway' });
    var state = { mm: '16', build: 'thermo' };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Core Thickness</span></div>' +
        pillsHtml('mm', [{ v: '13', l: '13mm Thin Power' }, { v: '14', l: '14mm Fast Pop' }, { v: '16', l: '16mm All-Court' }, { v: '20', l: '20mm Plush Reset' }], '16') + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Construction</span></div>' +
        pillsHtml('build', [{ v: 'thermo', l: 'Gen 2/3 Thermoformed' }, { v: 'classic', l: 'Classic Cold-Pressed' }], 'thermo') + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    var cores = {
      '13': { title: '13mm Thin Power Core', pop: 95, dwell: 54, twist: 64, spd: 96, h: 40, href: '/power-paddles/14mm/', note: 'Fastest hand speed in firefights and instant rebound pop; demands clean center contact.' },
      '14': { title: '14mm Aggressive Counter Core', pop: 88, dwell: 66, twist: 74, spd: 90, h: 48, href: '/power-paddles/14mm/', note: 'Crisp counters and snappy backhand flicks while remaining stable with 3g perimeter tape.' },
      '16': { title: '16mm Tour All-Court Standard', pop: 76, dwell: 86, twist: 90, spd: 78, h: 64, href: '/hybrid-paddles/16mm/', note: 'Preferred by 75% of 3.5-5.0+ players: calms kitchen drops while keeping strong baseline drives.' },
      '20': { title: '20mm Maximum Plush Control', pop: 58, dwell: 98, twist: 97, spd: 66, h: 86, href: '/control-paddles/', note: 'Absorbs 55 mph drives like a pillow for effortless kitchen resets and maximum elbow protection.' }
    };
    function update() {
      var c = cores[state.mm];
      var th = state.build === 'thermo';
      var pop = clamp(c.pop + (th ? 7 : -6), 40, 100);
      var dwell = clamp(c.dwell + (th ? -4 : 6), 45, 100);
      var twist = clamp(c.twist + (th ? 8 : -4), 50, 100);
      var topY = 125 - c.h / 2;
      var cells = '';
      for (var cx = 56; cx <= 236; cx += 22) {
        cells += '<line x1="' + cx + '" y1="' + topY + '" x2="' + cx + '" y2="' + (topY + c.h) + '" stroke="#a3e635" stroke-width="2" opacity="0.65"/>';
      }
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 240" role="img" aria-label="3D Pickleball honeycomb core thickness cutaway">' +
          '<rect x="38" y="' + (topY - 12) + '" width="224" height="12" rx="4" fill="#334155" stroke="#94a3b8" stroke-width="1.5"/>' +
          '<rect x="44" y="' + topY + '" width="212" height="' + c.h + '" fill="#1e293b" stroke="' + (th ? '#10b981' : '#64748b') + '" stroke-width="' + (th ? 5 : 2) + '"/>' +
          cells +
          '<rect x="38" y="' + (topY + c.h) + '" width="224" height="12" rx="4" fill="#334155" stroke="#94a3b8" stroke-width="1.5"/>' +
          '<text x="150" y="42" text-anchor="middle" fill="#ffffff" font-size="22" font-weight="800">' + state.mm + ' mm Core</text>' +
          '<text x="150" y="218" text-anchor="middle" fill="#a3e635" font-size="12" font-weight="700">' + (th ? 'FOAM-INJECTED PERIMETER WALL' : 'CLASSIC SOFT-FEEL EDGE') + '</text>' +
        '</svg>';
      ui.pins.innerHTML = '<div class="gl-pin" style="bottom:16px;right:10px">Depth: <b>' + state.mm + ' mm</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Core Physics Verdict</div><div class="gl-rec-main">' + esc(c.title) + '</div></div>' +
        '<span class="gl-rec-tag">' + (th ? 'Thermoformed' : 'Cold-Pressed') + '</span></div>' +
        '<p class="gl-rec-note">' + esc(c.note) + '</p>' +
        metersHtml([{ label: 'Rebound Pop', val: pop }, { label: 'Reset Dwell Time', val: dwell }, { label: 'Off-Center Twist Stability', val: twist }, { label: 'Kitchen Hand Speed', val: c.spd }]) +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + c.href + '">Compare ' + state.mm + 'mm Paddles -></a></div>';
    }
    bindPills(ui.controls, state, update);
    update();
  }

  function initPickleballShape3d(el) {
    var ui = renderShell(el, { title: '3D 24-Inch Geometry & Surface Weave Simulator', stageTag: 'USAP 24" Budget Visualizer' });
    var state = { shape: 'hybrid', face: 't700' };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Paddle Geometry</span></div>' +
        pillsHtml('shape', [{ v: 'elongated', l: 'Elongated 16.5" x 7.5"' }, { v: 'hybrid', l: 'Hybrid 16.2" x 7.7"' }, { v: 'widebody', l: 'Widebody 16" x 8"' }], 'hybrid') + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Surface Weave</span></div>' +
        pillsHtml('face', [{ v: 't700', l: 'Raw T700 Carbon' }, { v: 'kevlar', l: 'DuPont Kevlar' }, { v: 'ti', l: 'Titanium Weave' }], 't700') + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    var shapes = {
      elongated: { name: 'Elongated 16.5" Reach', sw: '119-123', w: 108, h: 162, handle: 62, reach: 96, spd: 72, sweet: 74, href: '/raw-carbon-paddles/elongated/' },
      hybrid: { name: 'Aero Hybrid 16.2"', sw: '113-117', w: 118, h: 150, handle: 56, reach: 86, spd: 86, sweet: 86, href: '/hybrid-paddles/' },
      widebody: { name: 'Widebody 16.0" x 8.0"', sw: '108-112', w: 132, h: 136, handle: 50, reach: 74, spd: 96, sweet: 97, href: '/control-paddles/widebody/' }
    };
    var faces = {
      t700: { lbl: 'Raw Toray T700 Carbon', spin: 94, plush: 76, note: 'Crisp, direct, predictable launch angle for sharp topspin drives and rolls.' },
      kevlar: { lbl: '100% DuPont Kevlar', spin: 93, plush: 94, note: 'Dampens high-frequency sting and pockets the ball slightly longer on cross-court dinks.' },
      ti: { lbl: 'Titanium / PET Carbon', spin: 91, plush: 88, note: 'Lively elastic dwell bridging crisp T700 carbon and ultra-plush Kevlar.' }
    };
    function update() {
      var sh = shapes[state.shape];
      var fc = faces[state.face];
      var x = 150 - sh.w / 2;
      var y = 24;
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 265" role="img" aria-label="3D Pickleball paddle shape and sweet spot preview">' +
          '<rect x="' + x + '" y="' + y + '" width="' + sh.w + '" height="' + sh.h + '" rx="' + (state.shape === 'hybrid' ? 28 : 18) + '" fill="#1e293b" stroke="#10b981" stroke-width="4"/>' +
          '<ellipse cx="150" cy="' + (y + sh.h * 0.46) + '" rx="' + (sh.w * 0.34) + '" ry="' + (sh.h * 0.28) + '" fill="#10b981" opacity="0.32"/>' +
          '<rect x="139" y="' + (y + sh.h) + '" width="22" height="' + sh.handle + '" rx="5" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>' +
          '<text x="150" y="' + (y + sh.h * 0.5) + '" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="800">' + esc(state.face.toUpperCase()) + '</text>' +
        '</svg>';
      ui.pins.innerHTML =
        '<div class="gl-pin" style="top:12px;right:8px">Swing Weight: <b>' + sh.sw + '</b></div>' +
        '<div class="gl-pin" style="bottom:14px;left:8px">2H Backhand: <b>' + (state.shape === 'widebody' ? 'Tight' : 'Roomy') + '</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Court Geometry</div><div class="gl-rec-main">' + esc(sh.name) + ' · ' + esc(fc.lbl) + '</div></div>' +
        '<span class="gl-rec-tag">SW ' + sh.sw + '</span></div>' +
        '<p class="gl-rec-note">' + esc(fc.note) + '</p>' +
        metersHtml([{ label: 'Reach & Plow-Through', val: sh.reach }, { label: 'Hand Speed', val: sh.spd }, { label: 'Sweet-Spot Width', val: sh.sweet }, { label: 'Spin RPM Bite', val: fc.spin }]) +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + sh.href + '">Compare ' + esc(state.shape) + ' Paddles -></a><a class="gl-cta-sec" href="/raw-carbon-paddles/kevlar/">Kevlar Paddles</a></div>';
    }
    bindPills(ui.controls, state, update);
    update();
  }

  function initPickleballShoeFit(el) {
    var ui = renderShell(el, { title: '3D Lateral Roll Stability & Wide-Fit (2E / 4E) Finder', stageTag: 'Anti-Roll Outrigger View' });
    var state = { width: 'regular', us: 10 };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Forefoot Width</span></div>' +
        pillsHtml('width', [{ v: 'snug', l: 'Narrow / Snug' }, { v: 'regular', l: 'Regular (D / B)' }, { v: 'wide', l: 'Wide (2E / 4E)' }], 'regular') + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>US Men Size</span><span class="gl-ctrl-val" data-out="us">US 10</span></div>' +
        '<input class="gl-range" type="range" min="6" max="14" step="0.5" value="10" data-in="us"></div>' +
      '<div class="gl-result" data-out="result"></div>';

    var widths = {
      snug: { name: 'Snug Lockdown Court Fit', href: '/pickleball-shoes/', recs: 'Babolat Jet Mach 3, ASICS Solution Speed FF, Selkirk CourtStrike Pro' },
      regular: { name: 'Natural Forefoot Court Fit', href: '/pickleball-shoes/', recs: 'K-Swiss Hypercourt Express 2, Diadem Court Burst, Acacia DinkShot' },
      wide: { name: 'True Wide 2E / 4E Toe Box', href: '/pickleball-shoes/wide-fit/', recs: 'Tyrol Drive V, Skechers Viper Court Pro Wide, K-Swiss 2E, NB 996 2E/4E' }
    };
    function update() {
      var w = widths[state.width];
      var eu = Math.round((Number(state.us) + 33.5) * 2) / 2;
      var uk = Number(state.us) - 1;
      ui.controls.querySelector('[data-out="us"]').textContent = 'US ' + state.us + ' / EU ' + eu + ' / UK ' + uk;
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 220" role="img" aria-label="3D Court shoe lateral outrigger vs running shoe">' +
          '<rect x="34" y="130" width="96" height="44" rx="14" fill="#475569" stroke="#f43f5e" stroke-width="2.5"/>' +
          '<text x="82" y="118" text-anchor="middle" fill="#fda4af" font-size="11" font-weight="700">Running (High Roll)</text>' +
          '<path d="M160,152 L254,152 L274,174 L148,174 Z" fill="#047857" stroke="#34d399" stroke-width="3"/>' +
          '<rect x="166" y="128" width="84" height="24" rx="8" fill="#1e293b" stroke="#34d399" stroke-width="2.5"/>' +
          '<text x="210" y="118" text-anchor="middle" fill="#6ee7b7" font-size="11" font-weight="700">Court Outrigger (Safe)</text>' +
          '<line x1="20" y1="176" x2="280" y2="176" stroke="#94a3b8" stroke-width="2"/>' +
        '</svg>';
      ui.pins.innerHTML = '<div class="gl-pin" style="top:12px;right:10px">Size: <b>US ' + state.us + ' · EU ' + eu + '</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Recommended Fit Family</div><div class="gl-rec-main">' + esc(w.name) + '</div></div>' +
        '<span class="gl-rec-tag">Hard-Court Rubber</span></div>' +
        '<p class="gl-rec-note">Known models: ' + esc(w.recs) + '.</p>' +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + w.href + '">Compare Matching Court Shoes -></a></div>';
    }
    ui.controls.querySelector('[data-in="us"]').addEventListener('input', function (e) { state.us = Number(e.target.value); update(); });
    bindPills(ui.controls, state, update);
    update();
  }

  // =========================================================================
  // 6. BASEBALL & SOFTBALL LABS (DingerScout)
  // =========================================================================
  function initBaseballRules3d(el) {
    var ui = renderShell(el, { title: 'Interactive League Certification & 3D Barrel Lab', stageTag: 'Legal Stamp & Barrel Diameter' });
    var state = { league: 'bbcor', piece: 'hybrid' };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Your League / Division</span></div>' +
        pillsHtml('league', [
          { v: 'usa', l: 'Little League / Cal Ripken' },
          { v: 'usssa', l: 'Travel Ball (USSSA / PG)' },
          { v: 'bbcor', l: 'High School / College' },
          { v: 'fastpitch', l: 'Fastpitch Softball' }
        ], 'bbcor') + '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Construction Feel</span></div>' +
        pillsHtml('piece', [{ v: 'alloy', l: '1-Piece Alloy' }, { v: 'hybrid', l: '2-Piece Hybrid' }, { v: 'comp', l: '2-Piece Composite' }], 'hybrid') + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    var leagues = {
      usa: { stamp: 'USA Baseball Stamp', diam: '2 5/8"', bH: 34, drop: '-11 to -5', href: '/usa-bats/', warn: 'USSSA 1.15 BPF bats are strictly BANNED in Little League.' },
      usssa: { stamp: 'USSSA 1.15 BPF', diam: '2 3/4" Big Barrel', bH: 42, drop: '-10, -8, -5', href: '/usssa-bats/', warn: 'Hottest travel-ball trampoline; not legal in Little League or NFHS HS.' },
      bbcor: { stamp: 'BBCOR .50 (-3)', diam: '2 5/8"', bH: 34, drop: 'Mandatory -3', href: '/bbcor-bats/', warn: 'Required for all NFHS Varsity/JV, NCAA, and most 14U leagues.' },
      fastpitch: { stamp: 'Dual USA/ASA + USSSA FP', diam: '2 1/4" Fastpitch', bH: 26, drop: '-11 to -8', href: '/fastpitch-bats/', warn: 'Engineered for 11" and 12" softballs; look for dual stamps for tournaments.' }
    };
    function update() {
      var lg = leagues[state.league];
      var sting = state.piece === 'alloy' ? 58 : state.piece === 'hybrid' ? 86 : 95;
      var pop = state.league === 'usssa' ? 96 : state.league === 'fastpitch' ? 92 : 80;
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 220" role="img" aria-label="3D Baseball bat barrel diameter and certification">' +
          '<rect x="24" y="102" width="10" height="16" rx="4" fill="#cbd5e1"/>' +
          '<rect x="34" y="106" width="84" height="8" fill="' + (state.piece === 'alloy' ? '#94a3b8' : '#38bdf8') + '"/>' +
          '<path d="M118,106 L156,' + (110 - lg.bH / 2) + ' L274,' + (110 - lg.bH / 2) + ' A6,6 0 0,1 280,' + (110 - lg.bH / 2 + 6) + ' L280,' + (110 + lg.bH / 2 - 6) + ' A6,6 0 0,1 274,' + (110 + lg.bH / 2) + ' L156,' + (110 + lg.bH / 2) + ' L118,114 Z" fill="#1d4ed8" stroke="#93c5fd" stroke-width="3"/>' +
          '<rect x="176" y="' + (110 - lg.bH / 2 + 4) + '" width="78" height="' + (lg.bH - 8) + '" rx="6" fill="#38bdf8" opacity="0.35"/>' +
          '<text x="215" y="114" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="800">' + esc(lg.diam.split(' ')[0]) + ' BARREL</text>' +
        '</svg>';
      ui.pins.innerHTML =
        '<div class="gl-pin" style="top:12px;left:10px">Legal Stamp: <b>' + esc(lg.stamp) + '</b></div>' +
        '<div class="gl-pin" style="bottom:14px;right:10px">Drop Range: <b>' + esc(lg.drop) + '</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Mandatory Certification</div><div class="gl-rec-main">' + esc(lg.stamp) + '</div></div>' +
        '<span class="gl-rec-tag">' + esc(lg.diam) + '</span></div>' +
        '<p class="gl-rec-note">' + esc(lg.warn) + '</p>' +
        metersHtml([{ label: 'Barrel Trampoline', val: pop }, { label: 'Cold-Weather Sting Relief', val: sting }]) +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + lg.href + '">Compare Certified ' + esc(lg.stamp.split(' ')[0]) + ' Bats -></a></div>';
    }
    bindPills(ui.controls, state, update);
    update();
  }

  function initBaseballBatSizer(el) {
    var ui = renderShell(el, { title: 'Interactive Baseball & Fastpitch Bat Length & Drop Calculator', stageTag: 'Length & Ounce Drop Math' });
    var state = { sport: 'baseball', age: 14, htIn: 67, lb: 135 };
    ui.controls.innerHTML =
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Sport</span></div>' +
        pillsHtml('sport', [{ v: 'baseball', l: 'Baseball' }, { v: 'fastpitch', l: 'Fastpitch Softball' }], 'baseball') + '</div>' +
      '<div class="gl-grid-2">' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Player Age</span><span class="gl-ctrl-val" data-out="age">14 yrs</span></div>' +
          '<input class="gl-range" type="range" min="7" max="19" step="1" value="14" data-in="age"></div>' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Height</span><span class="gl-ctrl-val" data-out="ht">5\'7"</span></div>' +
          '<input class="gl-range" type="range" min="48" max="76" step="1" value="67" data-in="htIn"></div>' +
      '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Weight</span><span class="gl-ctrl-val" data-out="lb">135 lbs</span></div>' +
        '<input class="gl-range" type="range" min="50" max="225" step="5" value="135" data-in="lb"></div>' +
      '<div class="gl-result" data-out="result"></div>';

    function update() {
      var age = Number(state.age);
      var ht = Number(state.htIn);
      var lb = Number(state.lb);
      var len = ht < 52 ? 27 : ht < 56 ? 28 : ht < 60 ? 29 : ht < 63 ? 30 : ht < 66 ? 31 : ht < 70 ? 32 : ht < 74 ? 33 : 34;
      var drop = -3;
      var href = '/bbcor-bats/';
      if (state.sport === 'fastpitch') {
        drop = age <= 10 ? -11 : age <= 14 ? -10 : lb >= 150 ? -9 : -10;
        len = clamp(len, 28, 34);
        href = '/fastpitch-bats/';
      } else {
        if (age <= 10) { drop = -10; href = '/usa-bats/'; }
        else if (age <= 12) { drop = lb >= 105 ? -8 : -10; href = '/usssa-bats/'; }
        else if (age === 13) { drop = -5; href = '/usssa-bats/'; }
        else { drop = -3; len = clamp(len, 31, 34); href = '/bbcor-bats/'; }
      }
      var oz = len + drop;
      ui.controls.querySelector('[data-out="age"]').textContent = age + ' yrs';
      ui.controls.querySelector('[data-out="ht"]').textContent = Math.floor(ht / 12) + "'" + (ht % 12) + '"';
      ui.controls.querySelector('[data-out="lb"]').textContent = lb + ' lbs';

      var barW = 140 + (len - 27) * 14;
      ui.art.innerHTML =
        '<svg viewBox="0 0 300 220" role="img" aria-label="3D Bat length and drop weight visualization">' +
          '<line x1="30" y1="158" x2="' + (30 + barW) + '" y2="158" stroke="#38bdf8" stroke-width="2.5"/>' +
          '<rect x="30" y="96" width="' + barW + '" height="24" rx="12" fill="#1d4ed8" stroke="#93c5fd" stroke-width="3"/>' +
          '<text x="' + (30 + barW / 2) + '" y="113" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="800">' + len + '" / ' + oz + ' oz (' + drop + ')</text>' +
          '<text x="150" y="182" text-anchor="middle" fill="#cbd5e1" font-size="12" font-weight="700">Bat Speed First: Never Size Up Too Early</text>' +
        '</svg>';
      ui.pins.innerHTML = '<div class="gl-pin" style="top:12px;right:10px">Spec: <b>' + len + '" / ' + oz + ' oz</b></div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">Recommended Bat Size</div><div class="gl-rec-main">' + len + ' inch · ' + oz + ' oz (Drop ' + drop + ')</div></div>' +
        '<span class="gl-rec-tag">' + (state.sport === 'fastpitch' ? 'Fastpitch' : drop === -3 ? 'BBCOR -3' : 'Youth / Travel') + '</span></div>' +
        '<p class="gl-rec-note">Hold the bat out straight by the knob with one arm for 30 seconds: if the barrel drops early, step down 1 inch or 1 ounce for faster swing speed.</p>' +
        '<div class="gl-cta-row"><a class="gl-cta" href="' + href + '">Compare ' + len + '" (' + drop + ') Bats -></a></div>';
    }
    ui.controls.querySelectorAll('[data-in]').forEach(function (inp) {
      inp.addEventListener('input', function () { state[inp.getAttribute('data-in')] = Number(inp.value); update(); });
    });
    bindPills(ui.controls, state, update);
    update();
  }

  function initBaseballGloveDiamond(el) {
    var ui = renderShell(el, { title: 'Interactive Baseball Diamond Position & RHT / LHT Glove Finder', stageTag: 'Click Any Field Position' });
    var state = { pos: 'ss', sport: 'baseball', hand: 'rht' };
    ui.controls.innerHTML =
      '<div class="gl-grid-2">' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Sport</span></div>' +
          pillsHtml('sport', [{ v: 'baseball', l: 'Baseball' }, { v: 'fastpitch', l: 'Fastpitch' }], 'baseball') + '</div>' +
        '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Throwing Hand</span></div>' +
          pillsHtml('hand', [{ v: 'rht', l: 'Right Throw (RHT)' }, { v: 'lht', l: 'Left Throw (LHT)' }], 'rht') + '</div>' +
      '</div>' +
      '<div class="gl-ctrl-group"><div class="gl-ctrl-label"><span>Field Position</span></div>' +
        pillsHtml('pos', [{ v: 'ss', l: '2B / SS' }, { v: '3b', l: '3B' }, { v: 'p', l: 'Pitcher' }, { v: 'of', l: 'Outfield' }, { v: '1b', l: '1st Base' }, { v: 'c', l: 'Catcher' }], 'ss') + '</div>' +
      '<div class="gl-result" data-out="result"></div>';

    var positions = {
      ss: { name: 'Middle Infield (2B / SS)', bb: '11.25" - 11.5"', fp: '11.5" - 12.0"', web: 'I-Web or H-Web (shallow pocket for instant double-play transfers)', x: 118, y: 112 },
      '3b': { name: 'Third Base (Hot Corner)', bb: '11.75" - 12.0"', fp: '12.0" - 12.25"', web: 'H-Web or Modified Trapeze (deeper pocket for hard line drives)', x: 88, y: 146 },
      p: { name: 'Pitcher', bb: '11.75" - 12.0"', fp: '12.0" - 12.5"', web: '2-Piece Closed or Basket Web (conceals pitch grip from hitters)', x: 150, y: 148 },
      of: { name: 'Outfield', bb: '12.5" - 12.75"', fp: '12.5" - 13.0"', web: 'Pro H-Web or Six-Finger Trapeze (maximum reach & deep pocket)', x: 150, y: 54 },
      '1b': { name: 'First Base Mitt', bb: '12.25" - 13.0" Mitt', fp: '12.5" - 13.0" Mitt', web: 'Single-Post Double-Bar First Base Mitt (scoops dirt throws)', x: 212, y: 146 },
      c: { name: "Catcher's Mitt", bb: '32.5" - 34" Circumference', fp: '33" - 34" Circumference', web: '1-Piece or 2-Piece Closed Catcher Mitt (extra heel padding)', x: 150, y: 204 }
    };

    function update() {
      var p = positions[state.pos];
      var sz = state.sport === 'fastpitch' ? p.fp : p.bb;
      var handHelp = state.hand === 'rht'
        ? 'RHT = Throw Right, Glove on LEFT Hand'
        : 'LHT = Throw Left, Glove on RIGHT Hand';
      var dots = Object.keys(positions).map(function (k) {
        var it = positions[k];
        var on = k === state.pos;
        return '<g class="gl-field-btn" data-field-pos="' + k + '">' +
          '<circle cx="' + it.x + '" cy="' + it.y + '" r="' + (on ? 15 : 11) + '" fill="' + (on ? '#f59e0b' : '#1d4ed8') + '" stroke="#ffffff" stroke-width="2.5"/>' +
          '<text x="' + it.x + '" y="' + (it.y + 4) + '" text-anchor="middle" fill="#ffffff" font-size="9" font-weight="800">' + k.toUpperCase() + '</text></g>';
      }).join('');

      ui.art.innerHTML =
        '<svg viewBox="0 0 300 230" role="img" aria-label="Interactive baseball diamond field position selector">' +
          '<path d="M150,214 L34,98 A164,164 0 0,1 266,98 Z" fill="#065f46" stroke="#34d399" stroke-width="2.5"/>' +
          '<polygon points="150,196 96,142 150,88 204,142" fill="#92400e" stroke="#fde68a" stroke-width="2"/>' +
          '<polygon points="150,186 106,142 150,98 194,142" fill="#047857"/>' +
          dots +
        '</svg>';
      ui.art.querySelectorAll('[data-field-pos]').forEach(function (g) {
        g.addEventListener('click', function () {
          state.pos = g.getAttribute('data-field-pos');
          ui.controls.querySelectorAll('[data-pill-group="pos"] .gl-pill').forEach(function (b) {
            b.classList.toggle('is-active', b.getAttribute('data-val') === state.pos);
          });
          update();
        });
      });
      ui.pins.innerHTML = '<div class="gl-pin" style="top:10px;right:8px">' + esc(handHelp) + '</div>';
      ui.controls.querySelector('[data-out="result"]').innerHTML =
        '<div class="gl-result-top"><div><div class="gl-rec-kicker">' + esc(p.name) + '</div><div class="gl-rec-main">' + esc(sz) + ' (' + state.hand.toUpperCase() + ')</div></div>' +
        '<span class="gl-rec-tag">' + esc(handHelp.split('=')[1].trim()) + '</span></div>' +
        '<p class="gl-rec-note">Best Web: ' + esc(p.web) + '.</p>' +
        '<div class="gl-cta-row"><a class="gl-cta" href="/fielding-gloves/">Compare ' + state.hand.toUpperCase() + ' Fielding Gloves -></a></div>';
    }
    bindPills(ui.controls, state, update);
    update();
  }

  var LABS = {
    'padel-racket-3d': initPadelRacket3d,
    'padel-weight-elbow': initPadelWeightElbow,
    'padel-sole-3d': initPadelSole3d,
    'bjj-gi-sizer': initBjjGiSizer,
    'bjj-weave-lab': initBjjWeaveLab,
    'bjj-nogi-kit': initBjjNogiKit,
    'striking-oz-calc': initStrikingOzCalc,
    'striking-cut-3d': initStrikingCut3d,
    'striking-durability-lab': initStrikingDurability,
    'hockey-stick-3d': initHockeyStick3d,
    'hockey-skate-fit': initHockeySkateFit,
    'hockey-blade-3d': initHockeyBlade3d,
    'pickleball-core-3d': initPickleballCore3d,
    'pickleball-shape-3d': initPickleballShape3d,
    'pickleball-shoe-fit': initPickleballShoeFit,
    'baseball-rules-3d': initBaseballRules3d,
    'baseball-bat-sizer': initBaseballBatSizer,
    'baseball-glove-diamond': initBaseballGloveDiamond
  };

  function boot() {
    document.querySelectorAll('[data-guide-lab]').forEach(function (el) {
      var id = el.getAttribute('data-guide-lab');
      if (LABS[id]) LABS[id](el);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
