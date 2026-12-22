/* ==========================================================================
   APEX // 26 — Interactive 3D Folding iPhone Duo & 60fps Suzuka Engine
   ========================================================================== */

(() => {
  const canvas = document.getElementById('hero-track-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const rig = document.getElementById('duo-rig');
  const leafLeft = document.getElementById('duo-leaf-left');
  const leafRight = document.getElementById('duo-leaf-right');
  const stageEl = document.getElementById('duo-stage');
  const hingeSlider = document.getElementById('hinge-slider');
  const hingeReadout = document.getElementById('hinge-readout');
  const postureStatus = document.getElementById('posture-status');
  const towerEl = document.getElementById('hero-tower');
  const speedEl = document.getElementById('hero-speed');
  const gearEl = document.getElementById('hero-gear');
  const aeroEl = document.getElementById('hero-aero');
  const drvEl = document.getElementById('hero-drv');
  const lapEl = document.getElementById('hero-lap');
  const rpmEl = document.getElementById('hero-rpm');

  // Build 12 RPM shift LEDs
  for (let i = 0; i < 12; i++) {
    const led = document.createElement('span');
    led.className = 'rpm-led';
    rpmEl.appendChild(led);
  }

  // Fictional Demo Grid (trademark-safe marketing preview)
  const drivers = [
    { code: 'VAL', color: '#00D2BE', tyre: 'S', dist: 42.72, speed: 0.0565, boost: 0 },
    { code: 'KAI', color: '#3671C6', tyre: 'M', dist: 42.698, speed: 0.0567, boost: 0 },
    { code: 'REN', color: '#00D2BE', tyre: 'M', dist: 42.655, speed: 0.0558, boost: 0 },
    { code: 'SOL', color: '#FF8000', tyre: 'S', dist: 42.625, speed: 0.0561, boost: 0 },
    { code: 'MAR', color: '#E80020', tyre: 'M', dist: 42.58, speed: 0.0557, boost: 0 },
    { code: 'TAK', color: '#E80020', tyre: 'H', dist: 42.545, speed: 0.0554, boost: 0 },
    { code: 'ZAN', color: '#FF8000', tyre: 'M', dist: 42.495, speed: 0.0552, boost: 0 },
    { code: 'COR', color: '#F50537', tyre: 'H', dist: 42.42, speed: 0.0545, boost: 0 }
  ];

  let focusedCode = 'VAL';
  let currentPosture = 'unfolded';
  let hingeAngle = 176;
  let tiltX = 5;
  let tiltY = -6;
  let targetTiltX = 5;
  let targetTiltY = -6;

  // Suzuka closed Catmull-Rom spline
  const rawPts = [
    [0.72, 0.78], [0.88, 0.62], [0.86, 0.44], [0.74, 0.48],
    [0.70, 0.34], [0.60, 0.38], [0.50, 0.24], [0.44, 0.38],
    [0.32, 0.44], [0.37, 0.56], [0.20, 0.56], [0.12, 0.36],
    [0.24, 0.20], [0.42, 0.16], [0.58, 0.16], [0.64, 0.58],
    [0.56, 0.72], [0.62, 0.84]
  ];

  const trackSamples = [];
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return [
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
    ];
  }

  (() => {
    const pts = [];
    const n = rawPts.length;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 18; j++) {
        pts.push(catmull(rawPts[(i - 1 + n) % n], rawPts[i], rawPts[(i + 1) % n], rawPts[(i + 2) % n], j / 18));
      }
    }
    const m = pts.length;
    for (let i = 0; i < m; i++) {
      const prev = pts[(i - 2 + m) % m];
      const cur = pts[i];
      const next = pts[(i + 2) % m];
      const a1 = Math.atan2(cur[1] - prev[1], cur[0] - prev[0]);
      const a2 = Math.atan2(next[1] - cur[1], next[0] - cur[0]);
      let da = Math.abs(a2 - a1);
      if (da > Math.PI) da = Math.PI * 2 - da;
      const frac = i / m;
      trackSamples.push({
        x: cur[0],
        y: cur[1],
        heading: Math.atan2(next[1] - prev[1], next[0] - prev[0]),
        curv: Math.min(1, da * 2.7),
        sector: frac < 0.34 ? 1 : (frac < 0.68 ? 2 : 3)
      });
    }
  })();

  const SIM_LAP_SECONDS = (() => {
    const inv = trackSamples.reduce((acc, s) => acc + 1 / Math.max(0.25, 1 - s.curv * 0.54), 0);
    return (inv / trackSamples.length) / 0.056;
  })();

  function sampleTrack(dist) {
    const f = dist - Math.floor(dist);
    const norm = f < 0 ? f + 1 : f;
    const idxF = norm * trackSamples.length;
    const i0 = Math.floor(idxF) % trackSamples.length;
    const i1 = (i0 + 1) % trackSamples.length;
    const t = idxF - Math.floor(idxF);
    const a = trackSamples[i0], b = trackSamples[i1];
    let dh = b.heading - a.heading;
    if (dh > Math.PI) dh -= Math.PI * 2;
    if (dh < -Math.PI) dh += Math.PI * 2;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      heading: a.heading + dh * t,
      curv: a.curv + (b.curv - a.curv) * t
    };
  }

  // 3D Hinge & Posture Transform Controller
  function apply3DTransform() {
    const foldRad = (180 - hingeAngle) * 0.5;
    if (currentPosture === 'tabletop') {
      rig.style.transform = `rotateX(${26 + tiltX * 0.5}deg) rotateY(${tiltY * 0.8}deg) rotateZ(-4deg) scale(0.94)`;
      leafLeft.style.transform = `rotateY(${Math.min(48, foldRad + 16)}deg)`;
      leafRight.style.transform = `rotateY(${-Math.min(48, foldRad + 16)}deg)`;
    } else if (currentPosture === 'tent') {
      rig.style.transform = `rotateX(${14 + tiltX * 0.45}deg) rotateY(${-14 + tiltY * 0.65}deg) scale(0.95)`;
      leafLeft.style.transform = `rotateY(-26deg)`;
      leafRight.style.transform = `rotateY(26deg)`;
    } else {
      rig.style.transform = `rotateX(${tiltX}deg) rotateY(${tiltY}deg)`;
      leafLeft.style.transform = `rotateY(${foldRad}deg)`;
      leafRight.style.transform = `rotateY(${-foldRad}deg)`;
    }
  }

  function setPosture(mode) {
    currentPosture = mode;
    document.querySelectorAll('.posture-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.posture === mode);
    });
    if (mode === 'unfolded') {
      hingeAngle = 178;
      postureStatus.textContent = 'ArrangementView(.split) · 7.6" Inner Display';
    } else if (mode === 'book') {
      hingeAngle = 132;
      postureStatus.textContent = 'reservedRegions(.division) · Book Pose Fold';
    } else if (mode === 'tabletop') {
      hingeAngle = 98;
      postureStatus.textContent = 'onHingeChange · 90° Tabletop Hardware Deck';
    } else if (mode === 'tent') {
      hingeAngle = 115;
      postureStatus.textContent = 'Tent Pose · Hands-Free Desk Scoreboard';
    }
    hingeSlider.value = hingeAngle;
    hingeReadout.textContent = `${hingeAngle}°`;
    apply3DTransform();
  }

  document.querySelectorAll('.posture-btn').forEach(btn => {
    btn.addEventListener('click', () => setPosture(btn.dataset.posture));
  });

  hingeSlider.addEventListener('input', e => {
    hingeAngle = Number(e.target.value);
    hingeReadout.textContent = `${hingeAngle}°`;
    if (hingeAngle < 112) currentPosture = 'tabletop';
    else if (hingeAngle < 156) currentPosture = 'book';
    else currentPosture = 'unfolded';
    document.querySelectorAll('.posture-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.posture === currentPosture);
    });
    postureStatus.textContent = `Live Hinge · ${hingeAngle}° (${currentPosture.toUpperCase()})`;
    apply3DTransform();
  });

  // Smooth interactive 3D cursor tilt on the stage
  stageEl.addEventListener('pointermove', e => {
    const r = stageEl.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    targetTiltY = nx * 16;
    targetTiltX = -ny * 12;
  });

  stageEl.addEventListener('pointerleave', () => {
    targetTiltX = 5;
    targetTiltY = -6;
  });

  // Overtake Boost trigger button
  const boostBtn = document.getElementById('hero-boost-btn');
  if (boostBtn) {
    boostBtn.addEventListener('click', () => {
      const sorted = [...drivers].sort((a, b) => b.dist - a.dist);
      sorted[1].dist = sorted[0].dist - 0.012;
      sorted[1].boost = 3.2;
      focusedCode = sorted[1].code;
      renderTower();
    });
  }

  function tyreColor(t) {
    if (t === 'S') return '#ef4444';
    if (t === 'M') return '#f59e0b';
    return '#e2e8f0';
  }

  function renderTower() {
    const sorted = [...drivers].sort((a, b) => b.dist - a.dist);
    const lap = Math.min(53, Math.floor(sorted[0].dist));
    lapEl.textContent = `LAP ${lap}/53`;

    towerEl.innerHTML = sorted.map((d, i) => {
      const gap = i === 0 ? 'LEAD' : `+${Math.max(0, (sorted[i - 1].dist - d.dist) * SIM_LAP_SECONDS).toFixed(2)}`;
      const isFoc = d.code === focusedCode;
      return `
        <button class="tower-row ${isFoc ? 'focused' : ''}" data-code="${d.code}">
          <span style="color:${i === 0 ? '#ff5500' : '#7c8494'};font-weight:800">${i + 1}</span>
          <span class="drv-cell">
            <span class="team-bar" style="background:${d.color}"></span>
            <span>${d.code}</span>
          </span>
          <span style="text-align:right;color:${i === 0 ? '#10b981' : (d.boost > 0 ? '#22d3ee' : '#b2b8c5')}">${gap}</span>
          <span class="tyre-dot" style="color:${tyreColor(d.tyre)}">${d.tyre}</span>
        </button>
      `;
    }).join('');

    towerEl.querySelectorAll('.tower-row').forEach(row => {
      row.addEventListener('click', () => {
        focusedCode = row.dataset.code;
        renderTower();
      });
    });
  }

  function drawCanvas(now) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = rect.width, h = rect.height;
    const padX = Math.max(18, w * 0.08);
    const padY = Math.max(20, h * 0.12);
    const mx = x => padX + x * (w - padX * 2);
    const my = y => padY + y * (h - padY * 2);

    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, w, h);

    // Asphalt ribbon
    ctx.beginPath();
    trackSamples.forEach((p, i) => {
      const x = mx(p.x), y = my(p.y);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 12;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#181c26';
    ctx.lineWidth = 7.5;
    ctx.stroke();

    // Sector racing line
    const colors = { 1: 'rgba(34,211,238,0.75)', 2: 'rgba(255,85,0,0.75)', 3: 'rgba(16,185,129,0.75)' };
    for (let s = 1; s <= 3; s++) {
      ctx.beginPath();
      let started = false;
      trackSamples.forEach(p => {
        if (p.sector === s) {
          const x = mx(p.x), y = my(p.y);
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
      });
      ctx.strokeStyle = colors[s];
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Cars
    const order = [...drivers].sort((a, b) => (a.code === focusedCode ? 1 : (b.code === focusedCode ? -1 : 0)));
    ctx.font = 'bold 11px JetBrains Mono, monospace';
    order.forEach(d => {
      const pt = sampleTrack(d.dist);
      const ahead = sampleTrack(d.dist + 0.022);
      const braking = ahead.curv > pt.curv + 0.08 && ahead.curv > 0.22;
      const cx = mx(pt.x), cy = my(pt.y);
      const isFoc = d.code === focusedCode;

      // Wake trail
      ctx.beginPath();
      for (let t = 0; t < 6; t++) {
        const tp = sampleTrack(d.dist - t * 0.0045);
        t === 0 ? ctx.moveTo(mx(tp.x), my(tp.y)) : ctx.lineTo(mx(tp.x), my(tp.y));
      }
      ctx.strokeStyle = d.boost > 0 ? '#22d3ee' : (braking ? '#ef4444' : (isFoc ? d.color : 'rgba(255,255,255,0.2)'));
      ctx.lineWidth = isFoc || d.boost > 0 ? 2.6 : 1.4;
      ctx.stroke();

      if (isFoc) {
        ctx.beginPath();
        ctx.arc(cx, cy, 13 + Math.sin(now * 0.007) * 2, 0, Math.PI * 2);
        ctx.strokeStyle = d.color;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(pt.heading);
      const sc = isFoc ? 1.15 : 0.85;
      ctx.scale(sc, sc);
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.moveTo(8.5, 0); ctx.lineTo(2, -2.1); ctx.lineTo(-2, -3.3);
      ctx.lineTo(-6.2, -2.4); ctx.lineTo(-6.2, 2.4); ctx.lineTo(-2, 3.3); ctx.lineTo(2, 2.1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f4f5f7';
      ctx.fillRect(6, -4.1, 1.7, 8.2);
      if (braking) {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-8.4, -1.2, 1.8, 2.4);
      }
      ctx.restore();

      if (isFoc) {
        const speed = Math.max(78, Math.min(348, Math.round(334 - pt.curv * 218 + (d.boost > 0 ? 18 : 0))));
        const gear = speed < 95 ? 2 : speed < 135 ? 3 : speed < 175 ? 4 : speed < 215 ? 5 : speed < 255 ? 6 : speed < 292 ? 7 : 8;
        drvEl.textContent = d.code;
        speedEl.textContent = `${speed} km/h`;
        gearEl.textContent = `G${gear}`;
        aeroEl.textContent = d.boost > 0 ? 'OVERTAKE' : (pt.curv < 0.14 && !braking ? 'X-MODE' : 'Z-MODE');
        const lit = Math.round(((speed - 75) / 270) * 12);
        Array.from(rpmEl.children).forEach((led, idx) => {
          led.style.background = idx < lit
            ? (idx < 4 ? '#10b981' : idx < 8 ? '#ef4444' : '#22d3ee')
            : 'rgba(255,255,255,0.1)';
        });
      }
    });
  }

  let lastTs = 0;
  let tickCount = 0;
  function loop(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    tickCount++;

    // Smooth 3D tilt damping
    tiltX += (targetTiltX - tiltX) * 0.08;
    tiltY += (targetTiltY - tiltY) * 0.08;
    apply3DTransform();

    drivers.forEach((d, idx) => {
      const pt = sampleTrack(d.dist);
      const cf = 1 - pt.curv * 0.54;
      const bf = d.boost > 0 ? 1.18 : 1;
      if (d.boost > 0) d.boost = Math.max(0, d.boost - dt);
      const wave = 1 + Math.sin(ts * 0.0007 + idx * 1.7) * 0.025;
      d.dist += d.speed * cf * bf * wave * dt;
    });

    const leadLap = Math.max(...drivers.map(d => Math.floor(d.dist)));
    if (leadLap > 53) {
      const shift = leadLap - 42;
      drivers.forEach(d => { d.dist -= shift; });
    }

    drawCanvas(ts);
    if (tickCount % 14 === 0) renderTower();
    requestAnimationFrame(loop);
  }

  setPosture('unfolded');
  renderTower();
  requestAnimationFrame(loop);
})();

/* ==========================================================================
   Full-Resolution Screenshot Lightbox
   ========================================================================== */
(() => {
  const cards = Array.from(document.querySelectorAll('.shot-card'));
  const modal = document.getElementById('shot-lightbox');
  if (!cards.length || !modal) return;

  const imgEl = document.getElementById('lb-img');
  const tagEl = document.getElementById('lb-tag');
  const titleEl = document.getElementById('lb-title');
  const descEl = document.getElementById('lb-desc');
  const countEl = document.getElementById('lb-count');
  const prevBtn = document.getElementById('lb-prev');
  const nextBtn = document.getElementById('lb-next');
  const closeBtn = document.getElementById('lb-close');

  const items = cards.map(card => ({
    src: card.querySelector('img').getAttribute('src'),
    alt: card.querySelector('img').getAttribute('alt'),
    tag: card.querySelector('.shot-tag').textContent.trim(),
    title: card.querySelector('h3').textContent.trim(),
    desc: card.querySelector('p').textContent.trim()
  }));

  let index = 0;

  function render() {
    const item = items[index];
    imgEl.src = item.src;
    imgEl.alt = item.alt;
    tagEl.textContent = item.tag;
    titleEl.textContent = item.title;
    descEl.textContent = item.desc;
    countEl.textContent = `${index + 1} / ${items.length}`;
  }

  function openAt(i) {
    index = (i + items.length) % items.length;
    render();
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    closeBtn.focus();
  }

  function close() {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  cards.forEach((card, i) => {
    card.addEventListener('click', () => openAt(i));
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openAt(i);
      }
    });
  });

  prevBtn.addEventListener('click', () => openAt(index - 1));
  nextBtn.addEventListener('click', () => openAt(index + 1));
  closeBtn.addEventListener('click', close);
  modal.addEventListener('click', e => {
    if (e.target === modal) close();
  });

  document.addEventListener('keydown', e => {
    if (!modal.classList.contains('open')) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') openAt(index - 1);
    else if (e.key === 'ArrowRight') openAt(index + 1);
  });
})();

