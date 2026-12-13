(function () {
  'use strict';
  const { KEYS, DEFAULT_MAP, completeMap, LED_COUNT, VENDOR_ID, PRODUCT_ID, REPORT_ID, EFFECTS, REACTIVE,
    buildReport, textColumns, marqueeFrame, effectFrame, reactiveFrame, equalize, musicFrame, keyColor, BAND_EDGES, spellKeys, spellFrame } = window.K500;
  const $ = id => document.getElementById(id);
  const blank = () => KEYS.map(() => '#000000');

  const store = {
    get(name, fallback) { try { return JSON.parse(localStorage.getItem(name)) ?? fallback; } catch { return fallback; } },
    set(name, value) { localStorage.setItem(name, JSON.stringify(value)); },
  };
  const validFrames = f => Array.isArray(f) && f.length > 0 &&
    f.every(q => Array.isArray(q) && q.length === KEYS.length && q.every(c => /^#[0-9a-f]{6}$/i.test(c)));
  const validMap = m => Array.isArray(m) && m.length === KEYS.length && m.every(Number.isInteger);

  let frames = store.get('k500.frames', null);
  if (!validFrames(frames)) frames = [blank()];
  let map = store.get('k500.map', null);
  map = completeMap(validMap(map) ? map : DEFAULT_MAP);

  let current = 0, mode = 'rainbow', device = null, wanted = false, paused = false;
  let painting = false, step = 0, lastStep = 0, modeStart = 0, calibrating = -1, presses = [], audio = null;
  let choice = 'rgb'; // 'rgb' ou uma cor sólida '#rrggbb'

  // ---------- teclado na tela ----------
  const els = KEYS.map(k => {
    const el = document.createElement('button');
    el.className = 'key';
    el.textContent = k.label;
    el.style.left = `calc(${k.x} * var(--u))`;
    el.style.top = `calc(${k.row} * var(--u))`;
    el.style.width = `calc(${k.w} * var(--u) - 5px)`;
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (calibrating >= 0) return assign(k.id);
      if (mode === 'paint' || mode === 'anim') { painting = true; return paint(k.id); }
      if (REACTIVE[mode]) press(k.id);
    });
    el.addEventListener('pointerenter', () => { if (painting && calibrating < 0) paint(k.id); });
    $('keyboard').appendChild(el);
    return el;
  });
  addEventListener('pointerup', () => { painting = false; });

  function paint(id) {
    frames[current][id] = $('eraser').checked ? '#000000' : keyColor(choice, id);
    store.set('k500.frames', frames);
  }
  function press(key) { presses.push({ key, t: performance.now() / 1000 }); }

  // ---------- quadros ----------
  function frameNow(now) {
    const speed = Number($('speed').value);
    const color = choice;
    const seconds = now / 1000;
    if (mode === 'paint') return frames[current];
    if (EFFECTS[mode]) return effectFrame(mode, (seconds - modeStart) * speed / 6, color);
    if (REACTIVE[mode]) {
      presses = presses.filter(p => seconds - p.t < 20);
      return reactiveFrame(mode, presses, seconds, color);
    }
    if (mode === 'music') return musicFrame(levels(), color);
    if (now - lastStep >= 1000 / speed) { step++; lastStep = now; }
    if (mode === 'anim') return painting ? frames[current] : frames[step % frames.length];
    if (mode === 'spell') return spellFrame(spellKeys($('text').value), step, color);
    return marqueeFrame(textColumns($('text').value), step, color, '#000000');
  }

  function show(colors) {
    colors.forEach((hex, i) => {
      const lit = hex !== '#000000';
      els[i].style.background = lit ? hex : '';
      els[i].style.setProperty('--glow', hex + '80');
      els[i].classList.toggle('lit', lit);
    });
  }

  // ---------- música: áudio que está tocando no PC ----------
  async function startMusic() {
    if (audio) return;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      stream.getVideoTracks().forEach(t => t.stop());
      if (!stream.getAudioTracks().length) throw new Error('marque "compartilhar áudio" na janela que abre');
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.3;
      context.createMediaStreamSource(stream).connect(analyser);
      audio = { stream, context, analyser, data: new Float32Array(analyser.frequencyBinCount), state: null };
      await context.resume();
      // Se o Windows trocar a saída de som, a captura termina: recomeça na próxima volta.
      stream.getAudioTracks()[0].onended = () => { stopMusic(); if (mode === 'music') startMusic(); };
    } catch (err) {
      status(`Sem acesso ao som: ${err.message}`);
    }
  }
  function stopMusic() {
    if (!audio) return;
    audio.stream.getTracks().forEach(t => t.stop());
    audio.context.close();
    audio = null;
  }
  function levels() {
    if (!audio) return [];
    audio.analyser.getFloatFrequencyData(audio.data);
    const hz = audio.context.sampleRate / audio.analyser.fftSize;
    const dbs = BAND_EDGES.slice(1).map((end, i) => {
      const from = Math.max(1, Math.floor(BAND_EDGES[i] / hz));
      return audio.data.slice(from, Math.max(from + 1, Math.floor(end / hz))).reduce((a, b) => Math.max(a, b), -Infinity);
    });
    audio.state = equalize(dbs, audio.state, Number($('sensitivity').value));
    return audio.state.levels;
  }

  // ---------- envio ----------
  // Um envio por vez: o próximo só sai depois que o anterior terminou.
  async function loop() {
    const colors = frameNow(performance.now());
    if (calibrating < 0) show(colors);
    if (device && !paused) {
      try {
        const report = calibrating >= 0
          ? buildReport(['#ffffff'], [calibrating])
          : buildReport(colors, map, Number($('brightness').value) / 100);
        await device.sendFeatureReport(REPORT_ID, report);
      } catch {
        await drop();
        status('O teclado parou de responder. Tentando de novo…');
      }
    }
    ticker.next();
  }

  // Relógio num Worker: o navegador não o freia quando a janela está escondida.
  const ticker = (() => {
    try {
      const worker = new Worker(URL.createObjectURL(new Blob(['onmessage = () => setTimeout(() => postMessage(0), 40)'])));
      worker.onmessage = () => loop();
      return { next: () => worker.postMessage(0) };
    } catch {
      return { next: () => setTimeout(loop, 40) };
    }
  })();

  // ---------- conexão ----------
  const status = text => { $('status').textContent = text; };
  const isLightChannel = d => d.vendorId === VENDOR_ID && d.productId === PRODUCT_ID &&
    d.collections.some(c => c.usagePage === 0xff00 && c.featureReports.some(r => r.reportId === REPORT_ID));

  function connected(on) {
    $('device').classList.toggle('on', on);
    $('deviceText').textContent = on ? 'K500F conectado' : 'Desconectado';
    $('connect').textContent = on ? 'Desconectar' : 'Conectar';
  }

  async function connect(ask = true) {
    if (device) return;
    if (!navigator.hid) return status('Este navegador não fala com USB. Use o Chrome ou o Edge.');
    try {
      let found = (await navigator.hid.getDevices()).find(isLightChannel);
      if (!found && ask) {
        found = (await navigator.hid.requestDevice({ filters: [{ vendorId: VENDOR_ID, productId: PRODUCT_ID }] })).find(isLightChannel);
      }
      if (!found) { if (ask) status('Não achei o canal de luz do teclado.'); return; }
      if (!found.opened) await found.open();
      device = found;
      wanted = true;
      connected(true);
      status('');
    } catch (err) {
      status(`Não conectou: ${err.message}`);
    }
  }

  async function drop() {
    const old = device;
    device = null;
    connected(false);
    if (old) await old.close().catch(() => {});
  }
  // Se o cabo sair ou o PC dormir, volta sozinho.
  setInterval(() => { if (wanted && !device) connect(false); }, 2000);

  // ---------- calibração ----------
  const calibrationStatus = () => status(`Calibrando ${calibrating + 1} de ${LED_COUNT}: clique na tela na tecla que acendeu.`);
  function startCalibration() {
    if (!device) return status('Conecte o teclado antes de calibrar.');
    calibrating = 0;
    map = KEYS.map(() => -1);
    show(blank());
    $('skip').hidden = $('stop').hidden = $('cancel').hidden = false;
    calibrationStatus();
  }
  function assign(id) {
    map[id] = calibrating;
    els[id].style.background = '#2e7d32';
    next();
  }
  function next() {
    calibrating++;
    if (calibrating >= LED_COUNT || map.every(led => led >= 0)) return endCalibration();
    calibrationStatus();
  }
  const savedMap = () => { const m = store.get('k500.map', null); return completeMap(validMap(m) ? m : DEFAULT_MAP); };
  // "Restaurar teclas" só aparece quando existe uma calibração salva.
  const showReset = () => { $('reset').hidden = localStorage.getItem('k500.map') === null; };
  function resetMap() {
    if (calibrating >= 0) closeCalibration();
    localStorage.removeItem('k500.map');
    map = DEFAULT_MAP.slice();
    showReset();
    status('Mapa de teclas original restaurado.');
  }
  function closeCalibration() {
    calibrating = -1;
    $('skip').hidden = $('stop').hidden = $('cancel').hidden = true;
  }
  function cancelCalibration() {
    closeCalibration();
    map = savedMap();
    status('Calibração cancelada.');
  }
  function endCalibration() {
    closeCalibration();
    const missing = map.filter(led => led < 0).length;
    if (missing < KEYS.length) {
      store.set('k500.map', map);
      map = completeMap(map);
      status(`Calibração salva. Teclas não calibradas (${missing}) seguem o mapa original.`);
    } else {
      map = savedMap();
      status('Calibração cancelada.');
    }
    showReset();
  }

  // ---------- modos ----------
  const GROUPS = [
    ['Criar', [['paint', 'Desenhar'], ['anim', 'Animação'], ['text', 'Letreiro'], ['spell', 'Soletrar']]],
    ['Ao toque', Object.entries(REACTIVE)],
    ['Música', [['music', 'Equalizador']]],
    ...['Cores', 'Movimento', 'Natureza'].map(g => [g, Object.entries(EFFECTS).filter(([, e]) => e.group === g).map(([id, e]) => [id, e.name])]),
  ];
  const HINTS = {
    paint: 'Clique ou arraste sobre as teclas para pintar.',
    anim: 'Pinte um quadro, crie outro e veja os dois se alternarem.',
    text: 'O texto passa rolando pelas teclas.',
    spell: 'Acende uma tecla por letra e pisca a palavra no final.',
    music: 'Segue o som que está tocando no computador.',
    ...Object.fromEntries(Object.keys(REACTIVE).map(id => [id, 'Funciona com a janela do Pixel em foco (ou clicando nas teclas da tela).'])),
  };
  const names = Object.fromEntries(GROUPS.flatMap(g => g[1]));
  const buttons = [];
  GROUPS.forEach(([title, items]) => {
    const heading = document.createElement('h3');
    heading.textContent = title;
    $('modes').appendChild(heading);
    items.forEach(([id, name]) => {
      const button = document.createElement('button');
      button.dataset.mode = id;
      button.textContent = name;
      button.onclick = () => setMode(id);
      $('modes').appendChild(button);
      buttons.push(button);
    });
  });

  function setMode(id) {
    mode = names[id] ? id : 'rainbow';
    step = 0;
    presses = [];
    modeStart = performance.now() / 1000;
    if (mode === 'music') startMusic(); else stopMusic();
    document.body.dataset.mode = mode;
    $('title').textContent = names[mode];
    $('hint').textContent = HINTS[mode] || '';
    buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
    savePrefs();
  }

  // ---------- controles ----------
  const prefs = ['color', 'brightness', 'speed', 'sensitivity', 'text'];
  function savePrefs() {
    store.set('k500.prefs', { mode, choice, ...Object.fromEntries(prefs.map(id => [id, $(id).value])) });
  }
  const saved = store.get('k500.prefs', {});
  prefs.forEach(id => {
    if (typeof saved[id] === 'string') $(id).value = saved[id];
    $(id).addEventListener('input', () => { if (id === 'text') step = 0; if (id === 'brightness') turnKnob(); savePrefs(); });
  });

  const swatches = ['rgb', '#00c2ff', '#8b5cf6', '#ff3d8b', '#ff3b30', '#ffb020', '#30d158', '#ffffff'].map(value => {
    const swatch = document.createElement('button');
    swatch.dataset.value = value;
    if (value !== 'rgb') swatch.style.background = value;
    swatch.title = value === 'rgb' ? 'RGB (colorido)' : 'Cor sólida ' + value;
    swatch.setAttribute('aria-label', swatch.title);
    swatch.onclick = () => choose(value);
    $('swatches').appendChild(swatch);
    return swatch;
  });
  function choose(value) {
    choice = value;
    swatches.forEach(b => b.setAttribute('aria-pressed', b.dataset.value === value));
    $('color').classList.toggle('active', value !== 'rgb' && !swatches.some(b => b.dataset.value === value));
    savePrefs();
  }
  // Clicar no seletor já troca para a cor dele, mesmo sem mudar o valor.
  ['click', 'input'].forEach(type => $('color').addEventListener(type, () => choose($('color').value)));

  // A rodinha da tela controla o brilho: rolar ou arrastar para cima e para baixo.
  function turnKnob() { $('knob').style.setProperty('--turn', `${(Number($('brightness').value) - 55) * 3}deg`); }
  function nudge(delta) {
    $('brightness').value = Number($('brightness').value) + delta;
    turnKnob();
    savePrefs();
  }
  $('knob').addEventListener('wheel', e => { e.preventDefault(); nudge(e.deltaY < 0 ? 5 : -5); }, { passive: false });
  $('knob').addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nudge(e.key === 'ArrowUp' ? 5 : -5); }
  });
  $('knob').addEventListener('pointerdown', e => {
    let y = e.clientY;
    $('knob').setPointerCapture(e.pointerId);
    $('knob').onpointermove = m => { if (Math.abs(y - m.clientY) >= 3) { nudge(y - m.clientY); y = m.clientY; } };
    $('knob').onpointerup = () => { $('knob').onpointermove = null; };
  });

  const frameLabel = () => { $('frameLabel').textContent = `Quadro ${current + 1} de ${frames.length}`; };
  const setFrame = i => { current = (i + frames.length) % frames.length; frameLabel(); };
  const saveFrames = () => store.set('k500.frames', frames);
  // Na animação, trocar de quadro leva para o Desenhar, para ver o quadro parado.
  const edit = action => () => { action(); if (mode === 'anim') setMode('paint'); };

  $('connect').onclick = () => {
    if (device) { wanted = false; drop(); } else connect();
  };
  $('calibrate').onclick = startCalibration;
  $('skip').onclick = next;
  $('stop').onclick = endCalibration;
  $('cancel').onclick = cancelCalibration;
  $('reset').onclick = resetMap;
  addEventListener('keydown', e => { if (e.key === 'Escape' && calibrating >= 0) cancelCalibration(); });
  $('clear').onclick = () => { frames[current] = blank(); saveFrames(); };
  $('fill').onclick = () => { frames[current] = KEYS.map((k, i) => keyColor(choice, i)); saveFrames(); };
  $('prev').onclick = edit(() => setFrame(current - 1));
  $('next').onclick = edit(() => setFrame(current + 1));
  $('add').onclick = edit(() => { frames.splice(current + 1, 0, frames[current].slice()); setFrame(current + 1); saveFrames(); });
  $('remove').onclick = () => { if (frames.length > 1) { frames.splice(current, 1); setFrame(current % frames.length); saveFrames(); } };

  $('export').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ frames, map })], { type: 'application/json' }));
    a.download = 'pixel-desenho.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('import').onchange = async e => {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      if (!validFrames(data.frames)) throw new Error('formato');
      frames = data.frames;
      if (validMap(data.map)) { map = completeMap(data.map); store.set('k500.map', map); showReset(); }
      setFrame(0);
      saveFrames();
    } catch { status('Arquivo inválido.'); }
    e.target.value = '';
  };

  addEventListener('keydown', e => {
    if (!REACTIVE[mode] || e.target.type === 'text') return;
    const key = KEYS.find(k => k.code === e.code);
    if (!key) return;
    e.preventDefault();
    if (!e.repeat) press(key.id);
  });

  // Usado pelo programa de bandeja (main.js).
  window.pixel = {
    autoConnect: () => { if (mode === 'music') startMusic(); return connect(true); },
    togglePause: () => { paused = !paused; status(paused ? 'Luzes pausadas.' : ''); return paused; },
    setMode,
  };

  setMode(saved.mode);
  choose(/^(rgb|#[0-9a-f]{6})$/i.test(saved.choice) ? saved.choice : 'rgb');
  turnKnob();
  showReset();
  frameLabel();
  connect(false);
  loop();
})();
