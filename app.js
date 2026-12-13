(function () {
  'use strict';
  const K = window.K500, HID = window.PixelHID, Radio = window.X85Radio;
  const { EFFECTS, REACTIVE, equalize, BAND_EDGES, textColumns } = K;
  let KEYS, DEFAULT_MAP, completeMap, LED_COUNT, marqueeFrame, effectFrame,
    reactiveFrame, musicFrame, keyColor, spellKeys, spellFrame;
  const $ = id => document.getElementById(id);
  const blank = () => KEYS.map(() => '#000000');

  const store = {
    get(name, fallback) { try { return JSON.parse(localStorage.getItem(name)) ?? fallback; } catch { return fallback; } },
    set(name, value) { localStorage.setItem(name, JSON.stringify(value)); },
  };
  const validFrames = f => Array.isArray(f) && f.length > 0 &&
    f.every(q => Array.isArray(q) && q.length === KEYS.length && q.every(c => /^#[0-9a-f]{6}$/i.test(c)));
  const validMap = m => Array.isArray(m) && m.length === KEYS.length &&
    m.every(n => Number.isInteger(n) && n < LED_COUNT && (n === -1 || n >= (model === 'x85' ? 1 : 0)));

  let frames, map, els, model, profile, connecting = false, writing = false, sending = null;
  let bars = [], batteryTime = 0;
  const initial = store.get('pixel.profile', new URLSearchParams(location.search).get('keyboard') || 'k500');
  const field = key => model + '.' + key;

  let current = 0, mode = 'rainbow', device = null, wanted = false, paused = false;
  let painting = false, step = 0, lastStep = 0, modeStart = 0, calibrating = -1, presses = [], audio = null;
  let choice = 'rgb'; // 'rgb' ou uma cor sólida '#rrggbb'

  // ---------- teclado na tela ----------
  function makeKey(k) {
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
  }
  addEventListener('pointerup', () => { painting = false; });

  function paint(id) {
    frames[current][id] = $('eraser').checked ? '#000000' : keyColor(choice, id);
    store.set(field('frames'), frames);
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
    if (mode === 'music') { bars = levels(); return musicFrame(bars, color); }
    const elapsed = Math.floor((now-lastStep)*speed/1000);
    if (elapsed > 0) { step += elapsed; lastStep += elapsed*1000/speed; }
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
      const n = parseInt(hex.slice(1), 16);
      const lightness = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
      els[i].style.color = lit && lightness < 115 ? '#fff' : '';
    });
  }

  // ---------- música: áudio que está tocando no PC ----------
  let startingMusic = false;
  async function startMusic() {
    if (audio || startingMusic) return;
    startingMusic = true;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      if (mode !== 'music') { stream.getTracks().forEach(t => t.stop()); return; }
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
    } finally { startingMusic = false; }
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
  const brightness = () => Number($('brightness').value) / 100;
  const status = text => { $('status').textContent = text; };
  async function checkBattery(d) {
    const percent = await HID.battery(d);
    $('battery').textContent = 'Bateria ' + percent + '%';
    batteryTime = Date.now();
  }

  const liveBars = () => profile === 'radio' && $('output').value === 'bars';
  async function send(d, colors, radio) {
    if (profile === 'radio') {
      if (Date.now() - batteryTime > 60000) await checkBattery(d);
      if (radio && liveBars()) await HID.exchange(d, HID.bars(radio));
      return;
    }
    const args = calibrating >= 0 ? [['#ffffff'], [calibrating], 1] : [colors, map, brightness()];
    if (profile === 'usb') await HID.usbFrame(d, ...args);
    else await d.sendFeatureReport(K.REPORT_ID, K.buildReport(...args));
  }

  async function loop() {
    const now = performance.now();
    const colors = frameNow(now);
    const t = (now/1000 - modeStart) * Number($('speed').value)/6;
    const radio = liveBars() ? Radio.render(KEYS, colors, mode, t, choice, brightness(), bars) : null;
    if (calibrating < 0) show(radio && !$('fullPreview').checked ? radio.preview : colors);
    if (device && !paused && !writing) {
      const currentDevice = device;
      try {
        sending = send(currentDevice, colors, radio);
        await sending;
      } catch (err) {
        if (device === currentDevice) {
          await drop();
          status(err.message + ' Tentando de novo…');
        }
      } finally { sending = null; }
    }
    // Inclua o tempo de envio no período. Oito páginas USB não devem
    // acrescentar mais um quadro inteiro de atraso a cada passo.
    ticker.next(Math.max(0, 40 - (performance.now()-now)));
  }

  // Relógio num Worker: o navegador não o freia quando a janela está escondida.
  const ticker = (() => {
    try {
      const worker = new Worker(URL.createObjectURL(new Blob(['onmessage = e => setTimeout(() => postMessage(0), e.data)'])));
      worker.onmessage = () => loop();
      return { next: delay => worker.postMessage(delay) };
    } catch {
      return { next: delay => setTimeout(loop, delay) };
    }
  })();

  // ---------- conexão ----------
  function connected(on) {
    $('device').classList.toggle('on', on);
    const label = { usb:'X85 · RGB por tecla', radio:'X85 · 2,4 GHz', k500:'K500F conectado' };
    $('deviceText').textContent = on ? label[profile] : 'Desconectado';
    $('connect').textContent = on ? 'Desconectar' : 'Conectar';
    $('apply').disabled = !on || writing;
    if (!on) $('battery').textContent = '';
  }

  function setLayout(id) {
    profile = $('profile').value = id;
    const layout = id === 'k500' ? K : K.X85;
    model = layout.model;
    ({ KEYS, DEFAULT_MAP, completeMap, LED_COUNT, marqueeFrame, effectFrame,
      reactiveFrame, musicFrame, keyColor, spellKeys, spellFrame } = layout);
    frames = store.get(field('frames'), null);
    if (!validFrames(frames)) {
      frames = [model === 'x85' ? KEYS.map(k => ['KeyW','KeyA','KeyS','KeyD'].includes(k.code) ? '#ff0000' : '#0000ff') : blank()];
    }
    map = savedMap();
    current = 0;
    painting = false;
    presses = [];
    els?.forEach(el => el.remove());
    els = KEYS.map(makeKey);
    $('calibrate').hidden = id === 'radio';
    $('wireless').hidden = id !== 'radio';
    document.body.dataset.profile = id;
    showReset();
    frameLabel();
    connected(false);
    loadPrefs();
  }

  async function connect(ask = true, auto = false) {
    if (device || connecting || writing) return;
    if (!navigator.hid) return status('Use Chrome ou Edge para conectar o teclado.');
    connecting = $('profile').disabled = $('connect').disabled = true;
    let found;
    try {
      const devices = await navigator.hid.getDevices();
      // O dongle permanece enumerado mesmo quando o teclado usa o cabo.
      if (auto && profile === 'radio' && devices.some(d => HID.identify(d) === 'usb')) setLayout('usb');
      found = devices.find(d => HID.identify(d) === profile);
      if (!found && auto) {
        found = devices.find(d => ['k500','usb'].includes(HID.identify(d)));
        if (found) setLayout(HID.identify(found));
      }
      if (!found && auto && profile !== 'radio' && store.get('x85.radioPaired',false)) {
        found = devices.find(d => HID.identify(d) === 'radio');
        if (found) setLayout('radio');
      }
      if (!found && ask) {
        const list = await navigator.hid.requestDevice({ filters: [HID.profiles[profile]] });
        found = list.find(d => HID.identify(d) === profile);
      }
      if (!found) {
        if (auto) wanted = true;
        if (devices.some(d => HID.identify(d) === 'radio') && profile !== 'radio')
          status('Usando o Attack Shark sem fio? Escolha X85 · 2,4 GHz no menu à esquerda.');
        else if (ask) status('Teclado não encontrado. Confira o modelo e a conexão no menu à esquerda.');
        return;
      }
      if (!found.opened) await found.open();
      if (profile === 'radio') {
        wanted = true;
        await checkBattery(found);
        store.set('x85.radioPaired',true);
      }
      device = found;
      wanted = true;
      connected(true);
      store.set('pixel.profile', profile);
      status('');
    } catch (err) {
      if (found?.opened) await found.close().catch(() => {});
      status('Não conectou. ' + err.message);
    } finally {
      connecting = $('profile').disabled = $('connect').disabled = false;
    }
  }

  async function drop() {
    const old = device;
    device = null;
    if (calibrating >= 0) cancelCalibration();
    connected(false);
    if (old) {
      await sending?.catch(() => {});
      await old.close().catch(() => {});
    }
  }
  setInterval(() => { if (wanted && !device) connect(false, true); }, 2000);
  navigator.hid?.addEventListener('connect', async e => {
    const id = HID.identify(e.device);
    // O cabo do X85 vence o receptor; qualquer teclado com fio entra se nada estiver ligado.
    const better = id === 'usb' && profile === 'radio';
    if (!['usb','k500'].includes(id) || !wanted || writing || connecting || (device && !better)) return;
    await switchProfile(id,false);
  });
  navigator.hid?.addEventListener('disconnect', e => { if (e.device === device) drop(); });

  // O receptor só recebe um perfil persistente quando o usuário pede.
  HID.presets.forEach((name,i) => $('preset').add(new Option(name, i)));
  $('preset').value = '11';
  function updateOutput() {
    const out = $('output').value;
    $('preset').hidden = out !== 'native';
    $('previewField').hidden = !liveBars();
    if (!liveBars()) $('fullPreview').checked = false;
    $('apply').hidden = out === 'bars';
    $('radioHint').textContent = {
      bars: 'Sem fio, o X85 só aceita barras: os efeitos não ficam iguais aos da tela. Para ficarem iguais, ligue o cabo e ponha o teclado no modo USB (o Pixel troca sozinho).',
      native: 'O X85 executa o efeito escolhido acima. Gravar substitui a iluminação atual do teclado.',
      picture: 'Gravar substitui o desenho do X85 pelas cores do quadro visível. Para animar por tecla, use o cabo.',
    }[out];
    $('strength').textContent = liveBars() ? 'Altura' : 'Brilho';
    $('knob').title = $('knob').ariaLabel = $('strength').textContent;
    refreshSwatches();
  }
  $('output').onchange = () => {
    store.set('x85.output', $('output').value);
    updateOutput();
    status('');
  };
  $('apply').onclick = async () => {
    if (writing || !device || profile !== 'radio' || $('output').value === 'bars') return;
    const d = device;
    const preset = $('output').value === 'picture' ? 'picture' : Number($('preset').value);
    const packets = HID.radioProfile(preset, choice, brightness(), Number($('speed').value),
      frameNow(performance.now()), map);
    const controls = ['profile','apply','output','connect','preset'];
    writing = true;
    controls.forEach(id => $(id).disabled = true);
    status('Enviando ao X85…');
    try {
      await sending;
      for (const report of packets) {
        await HID.exchange(d, report);
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      status('O X85 confirmou o recebimento.');
    } catch (err) {
      status('Envio incompleto. ' + err.message);
    } finally {
      writing = false;
      controls.forEach(id => $(id).disabled = false);
      $('apply').disabled = !device;
    }
  };

  // ---------- calibração ----------
  const calibrationStatus = () => status(`Calibrando ${calibrating + (model === 'x85' ? 0 : 1)} de ${LED_COUNT - (model === 'x85' ? 1 : 0)}: clique na tela na tecla que acendeu.`);
  function startCalibration() {
    if (!device) return status('Conecte o teclado antes de calibrar.');
    calibrating = model === 'x85' ? 1 : 0;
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
  const savedMap = () => { const m = store.get(field('map'), null); return completeMap(validMap(m) ? m : DEFAULT_MAP); };
  // "Restaurar teclas" só aparece quando existe uma calibração salva.
  const showReset = () => { $('reset').hidden = localStorage.getItem(field('map')) === null; };
  function resetMap() {
    if (calibrating >= 0) closeCalibration();
    localStorage.removeItem(field('map'));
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
      store.set(field('map'), map);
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
      button.onclick = () => {
        if (profile === 'radio' && !writing) {
          $('output').value = id === 'paint' || id === 'static' ? 'picture' : 'bars';
          store.set('x85.output', $('output').value);
          status('');
        }
        setMode(id);
      };
      $('modes').appendChild(button);
      buttons.push(button);
    });
  });

  function setMode(id) {
    mode = names[id] ? id : 'rainbow';
    step = 0;
    presses = [];
    lastStep = performance.now();
    modeStart = lastStep / 1000;
    if (mode === 'music') startMusic(); else stopMusic();
    document.body.dataset.mode = mode;
    $('title').textContent = names[mode];
    updateOutput();
    $('hint').textContent = HINTS[mode] || '';
    buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
    savePrefs();
  }

  // ---------- controles ----------
  const prefs = ['color', 'brightness', 'speed', 'sensitivity', 'text'];
  function savePrefs() {
    store.set(field('prefs'), { mode, choice, ...Object.fromEntries(prefs.map(id => [id, $(id).value])) });
  }
  function loadPrefs() {
    const saved = store.get(field('prefs'), {});
    prefs.forEach(id => { $(id).value = typeof saved[id] === 'string' ? saved[id] : $(id).defaultValue; });
    if (profile === 'radio') {
      const output = store.get('x85.output', 'picture');
      $('output').value = ['bars','picture','native'].includes(output) ? output : 'picture';
    }
    setMode(saved.mode || (model === 'x85' ? 'paint' : 'rainbow'));
    choose(/^(rgb|#[0-9a-f]{6})$/i.test(saved.choice) ? saved.choice : 'rgb');
    turnKnob();
  }
  prefs.forEach(id => {
    $(id).addEventListener('input', () => { if (id === 'text') step = 0; if (id === 'brightness') turnKnob(); savePrefs(); });
  });

  const fullPalette = ['rgb', '#00c2ff', '#8b5cf6', '#ff3d8b', '#ff3b30', '#ffb020', '#30d158', '#ffffff']
    .map(value => [value, value === 'rgb' ? 'RGB (colorido)' : 'Cor sólida ' + value]);
  let displayedPalette;
  function refreshSwatches() {
    const palette = liveBars() ? Radio.palette : fullPalette;
    if (palette !== displayedPalette) {
      displayedPalette = palette;
      $('color').hidden = liveBars();
      $('swatches').replaceChildren(...palette.map(([value,label]) => {
        const swatch = document.createElement('button');
        swatch.dataset.value = value;
        if (value !== 'rgb') swatch.style.background = value;
        swatch.title = label;
        swatch.setAttribute('aria-label', label);
        swatch.onclick = () => choose(value);
        return swatch;
      }));
    }
    const selected = liveBars() ? Radio.nearest(choice)[0] : choice;
    for (const b of $('swatches').children) b.setAttribute('aria-pressed', b.dataset.value === selected);
    $('color').classList.toggle('active', !palette.some(([value]) => value === choice));
  }
  function choose(value) {
    choice = value;
    refreshSwatches();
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
  const saveFrames = () => store.set(field('frames'), frames);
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
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ model, frames, map })], { type: 'application/json' }));
    a.download = 'pixel-desenho.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('import').onchange = async e => {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      if ((data.model ?? 'k500') !== model) return status('Este desenho pertence a outro modelo de teclado.');
      if (!validFrames(data.frames)) throw new Error('formato');
      frames = data.frames;
      if (validMap(data.map)) { map = completeMap(data.map); store.set(field('map'), map); showReset(); }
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
    autoConnect: () => { if (mode === 'music') startMusic(); return connect(true, true); },
    togglePause: () => { paused = !paused; status(paused ? 'Luzes pausadas.' : ''); return paused; },
    setMode,
  };

  async function switchProfile(id, ask) {
    wanted = false;
    $('profile').disabled = $('connect').disabled = true;
    await drop();
    setLayout(id);
    await connect(ask);
    if (!device && id === 'usb') wanted = true;
    $('profile').disabled = $('connect').disabled = false;
  }
  $('profile').onchange = () => switchProfile($('profile').value,true);
  setLayout(Object.hasOwn(HID.profiles, initial) ? initial : 'k500');
  if (!navigator.userAgent.includes('Electron/')) connect(false, true);
  loop();
})();
