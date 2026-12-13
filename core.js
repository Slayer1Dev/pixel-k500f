// Os dois layouts compartilham os efeitos. Cada um tem seus próprios índices de LED.
(function (root) {
  'use strict';

  const VENDOR_ID = 0x258a;
  const PRODUCT_ID = 0x010c;
  const REPORT_ID = 6;
  const REPORT_SIZE = 519; // 520 bytes contando o número do relatório
  // colors: uma cor '#rrggbb' por tecla. map: tecla -> número do LED.
  function buildReport(colors, map, brightness = 1) {
    const data = new Uint8Array(REPORT_SIZE);
    // Somente o comando 0x08 (cor direta, na RAM). Nada aqui grava na memória.
    data.set([0x08, 0x00, 0x00, 0x01, 0x00, 0x7a, 0x01]);
    colors.forEach((hex, key) => {
      const led = map[key];
      if (!Number.isInteger(led) || led < 0 || led >= 126) return;
      const n = parseInt(hex.slice(1), 16);
      data.set([n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v * brightness)), 7 + led * 3);
    });
    return data;
  }

  function createLayout(reference) {
    const x85 = !!reference;
    const LED_COUNT = x85 ? 128 : 126;

    // [rótulo, code do navegador, largura, espaço antes]
    const ROWS = [
      [['Esc','Escape'],['F1','F1',1,.5],['F2','F2'],['F3','F3'],['F4','F4'],['F5','F5',1,.25],['F6','F6'],['F7','F7'],['F8','F8'],['F9','F9',1,.25],['F10','F10'],['F11','F11'],['F12','F12']],
      [['`','Backquote'],['1','Digit1'],['2','Digit2'],['3','Digit3'],['4','Digit4'],['5','Digit5'],['6','Digit6'],['7','Digit7'],['8','Digit8'],['9','Digit9'],['0','Digit0'],['-','Minus'],['=','Equal'],['Back','Backspace',2],['Ins','Insert',1,.25]],
      [['Tab','Tab',1.5],['Q','KeyQ'],['W','KeyW'],['E','KeyE'],['R','KeyR'],['T','KeyT'],['Y','KeyY'],['U','KeyU'],['I','KeyI'],['O','KeyO'],['P','KeyP'],['[','BracketLeft'],[']','BracketRight'],['\\','Backslash',1.5],['Del','Delete',1,.25]],
      [['Caps','CapsLock',1.75],['A','KeyA'],['S','KeyS'],['D','KeyD'],['F','KeyF'],['G','KeyG'],['H','KeyH'],['J','KeyJ'],['K','KeyK'],['L','KeyL'],[';','Semicolon'],["'",'Quote'],['Enter','Enter',2.25],['PgUp','PageUp',1,.25]],
      [['Shift','ShiftLeft',2.25],['Z','KeyZ'],['X','KeyX'],['C','KeyC'],['V','KeyV'],['B','KeyB'],['N','KeyN'],['M','KeyM'],[',','Comma'],['.','Period'],['/','Slash'],['Shift','ShiftRight',1.75],['↑','ArrowUp',1,.1],['PgDn','PageDown',1,.15]],
      [['Ctrl','ControlLeft',1.25],['Win','MetaLeft',1.25],['Alt','AltLeft',1.25],['Espaço','Space',6.25],['Alt','AltRight'],['Fn','Fn'],['Ctrl','ControlRight'],['←','ArrowLeft',1,.35],['↓','ArrowDown'],['→','ArrowRight']],
    ];

    if (x85) {
      // Attack Shark X85 SONIX, layouts/rgb-keyboard.xml do fabricante.
      ROWS[0].push(['Del','Delete',1,.125]);
      ROWS[1][14] = ['Home','Home',1,.25];
      ROWS[2][14] = ['End','End',1,.25];
      ROWS[5].splice(4, 3, ['Fn','Fn',1.25], ['Ctrl','ControlRight',1.25]);
      ROWS[5][6][3] = .85;
    }
    const KEYS = [];
    ROWS.forEach((row, r) => {
      let x = 0;
      row.forEach(([label, code, w = 1, gap = 0], c) => {
        x += gap;
        const id = KEYS.length;
        // O Del extra na primeira linha do X85 não deve deslocar o ruído das linhas seguintes.
        const origin = reference?.KEYS.find(k => k.row === r && k.x === x && k.w === w);
        const seed = origin?.id ?? (x85 ? 81 + id : id);
        const path = r % 2 ? id + row.length - 1 - 2*c : id;
        KEYS.push({ id, label, code, row: r, col: c, x, w, seed, path });
        x += w;
      });
    });

    // Palpite inicial: LEDs numerados por coluna, 6 por coluna. A calibração corrige.
    const COLUMNS = [
      [0,1,2,3,4,5,6,7,8,9,10,11,12],
      [0,1,2,3,4,5,6,7,8,9,10,11,12,13,15],
      [0,1,2,3,4,5,6,7,8,9,10,11,12,13,15],
      [0,1,2,3,4,5,6,7,8,9,10,11,13,15],
      [0,1,2,3,4,5,6,7,8,9,10,12,13,15],
      [0,1,2,5,9,10,11,13,14,15],
    ];
    const DEFAULT_MAP = x85 ? [
      1,2,3,4,5,6,7,8,9,10,11,12,13,119,
      19,20,21,22,23,24,25,26,27,28,29,30,31,103,117,
      37,38,39,40,41,42,43,44,45,46,47,48,49,67,120,
      55,56,57,58,59,60,61,62,63,64,65,66,85,118,
      73,74,75,76,77,78,79,80,81,82,83,84,101,121,
      91,92,93,94,96,98,99,100,102,
    ] : KEYS.map(k => COLUMNS[k.row][k.col] * 6 + k.row);

    // Tecla que ficou sem calibrar volta ao mapa original, se o LED dela não estiver em outra tecla.
    function completeMap(map) {
      const used = new Set(map.filter(led => led >= 0));
      return map.map((led, key) => (led >= 0 || used.has(DEFAULT_MAP[key]) ? led : DEFAULT_MAP[key]));
    }


    // Fonte 3x5: cada letra são 5 linhas de 3 bits.
    const FONT = {
      A:'25755',B:'65656',C:'34443',D:'65556',E:'74647',F:'74644',G:'34553',H:'55755',I:'72227',J:'11152',
      K:'55655',L:'44447',M:'57755',N:'65555',O:'25552',P:'65644',Q:'25563',R:'65655',S:'34216',T:'72222',
      U:'55557',V:'55552',W:'55775',X:'55255',Y:'55222',Z:'71247',
      '0':'75557','1':'26227','2':'61247','3':'61216','4':'55711','5':'74616','6':'34757','7':'71222','8':'75757','9':'75716',
      ' ':'00000','!':'22202','?':'61202','.':'00002','-':'00700','<':'05720','+':'02720',':':'02020',
    };

    // Devolve as colunas do texto; cada coluna são 5 valores 0/1 (de cima para baixo).
    function textColumns(text) {
      const clean = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
      const cols = [];
      for (const ch of clean) {
        const glyph = FONT[ch] || FONT['?'];
        for (let bit = 2; bit >= 0; bit--) cols.push([...glyph].map(row => (Number(row) >> bit) & 1));
        cols.push([0, 0, 0, 0, 0]);
      }
      return cols;
    }

    // Quadro do letreiro no passo `step`: o texto entra pela direita e sai pela esquerda.
    function marqueeFrame(cols, step, color, background) {
      const width = 15;
      const total = cols.length + width;
      const offset = (((step % total) + total) % total) - width;
      return KEYS.map(k => {
        const col = k.row < 5 ? cols[offset + k.col] : undefined;
        return col && col[k.row] ? keyColor(color, k.id, step * 8) : background;
      });
    }

    const OFF = '#000000';
    const hex = rgb => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
    const rgbOf = color => { const n = parseInt(color.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
    const scale = (color, k) => hex(rgbOf(color).map(v => v * k));
    // Matiz de 0 a 360, com saturação e brilho no máximo.
    const hue = h => hex([5, 3, 1].map(n => { const k = (n + (((h % 360) + 360) % 360) / 60) % 6; return 255 * (1 - Math.max(0, Math.min(k, 4 - k, 1))); }));
    const noise = n => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };
    const center = k => k.x + k.w / 2;

    const clamp = v => Math.max(0, Math.min(1, v));
    const mod = (v, m) => ((v % m) + m) % m;
    const CX = 8, CY = 2.5; // meio do teclado
    const dist = k => Math.hypot(center(k) - CX, (k.row - CY) * 1.6);
    const angle = k => Math.atan2((k.row - CY) * 2, center(k) - CX);

    // color é '#rrggbb' (cor sólida) ou 'rgb' (cada efeito usa o próprio matiz).
    const tint = (color, h, level = 1) => (level <= 0 ? OFF : scale(color === 'rgb' ? hue(h) : color, clamp(level)));
    // Nos efeitos que são só troca de matiz, a cor sólida vira faixas de claro e escuro.
    const band = (color, h) => tint(color, h, color === 'rgb' ? 1 : 0.55 + 0.45 * Math.cos(h * Math.PI / 90));
    const spread = (k, t) => center(k) * 22 - t * 40;

    // Efeitos prontos. t = tempo em segundos (já com a velocidade). Mesma entrada, mesma saída.
    const fx = (group, name, paint) => ({ group, name, paint });
    const EFFECTS = {
      static: fx('Cores', 'Estático', (t, color) => k => tint(color, center(k) * 22)),
      breathe: fx('Cores', 'Respirar', (t, color) => k => tint(color, spread(k, t), 0.08 + 0.92 * (1 - Math.cos(t * 2)) / 2)),
      cycle: fx('Cores', 'Ciclo de cores', (t, color) => () => band(color, t * 40)),
      rainbow: fx('Cores', 'Arco-íris', (t, color) => k => band(color, center(k) * 22 - t * 90)),
      waterfall: fx('Cores', 'Cascata', (t, color) => k => band(color, k.row * 40 - t * 110)),
      neon: fx('Cores', 'Neon', (t, color) => k => band(color, Math.sin(t + center(k) * 0.3) * 80 + k.row * 25 + t * 20)),

      wave: fx('Movimento', 'Onda', (t, color) => k => tint(color, spread(k, t), 0.08 + 0.92 * Math.max(0, Math.sin(center(k) * 0.6 + k.row * 0.35 - t * 4)) ** 2)),
      sine: fx('Movimento', 'Senoide', (t, color) => k => tint(color, spread(k, t), 1 - Math.abs(k.row - (2.5 + 2.4 * Math.sin(center(k) * 0.55 - t * 3))) * 0.8)),
      scanner: fx('Movimento', 'Varredura', (t, color) => k => {
        const x = Math.abs(mod(t * 9, 32) - 16);
        return tint(color, x * 22, 1 - Math.abs(center(k) - x) / 2.5);
      }),
      windmill: fx('Movimento', 'Cata-vento', (t, color) => k => tint(color, t * 30, Math.cos(angle(k) * 3 - t * 4))),
      vortex: fx('Movimento', 'Redemoinho', (t, color) => k => band(color, angle(k) * 180 / Math.PI + dist(k) * 30 - t * 120)),
      bloom: fx('Movimento', 'Florescer', (t, color) => k => tint(color, dist(k) * 30 - t * 80, 0.15 + 0.85 * clamp(Math.sin(t * 4 - dist(k) * 0.9)))),
      snake: fx('Movimento', 'Cobrinha', (t, color) => k => {
        const index = k.path;
        const behind = mod(Math.floor(t * 14) - index, KEYS.length);
        return behind < 10 ? tint(color, index * 4, 1 - behind / 11) : OFF;
      }),
      comets: fx('Movimento', 'Cometas', (t, color) => k => {
        const head = mod(t * (7 + noise(k.row) * 6) + noise(k.row + 5) * 30, 26);
        const behind = head - center(k);
        return behind >= 0 && behind < 6 ? tint(color, k.row * 60, (1 - behind / 6) ** 2) : OFF;
      }),

      matrix: fx('Natureza', 'Chuva', (t, color) => k => {
        const c = Math.floor(center(k));
        const trail = (t * (3 + noise(c) * 4) + noise(c + 99) * 12) % 12 - k.row;
        return trail >= 0 && trail < 3 ? tint(color, c * 24, 1 - trail / 3) : OFF;
      }),
      drops: fx('Natureza', 'Gotas', (t, color) => k => {
        let level = 0, h = 0;
        for (let i = 0; i < 4; i++) {
          const clock = t * 0.9 + i / 4;
          const seed = Math.floor(clock) * 17 + i * 53;
          const age = clock % 1;
          const d = Math.hypot(center(k) - noise(seed) * 16, k.row - noise(seed + 1) * 5);
          const next = (1 - Math.abs(d - age * 5) / 1.1) * (1 - age) * 1.4;
          if (next > level) { level = next; h = noise(seed + 2) * 360; }
        }
        return tint(color, h, level);
      }),
      fire: fx('Natureza', 'Fogo', (t, color) => k => {
        const heat = clamp((k.row - 1.5) / 4 + noise(k.seed + Math.floor(t * 9) * 131) * 0.6);
        return color === 'rgb' ? hex([255 * Math.min(1, heat * 2), 160 * Math.max(0, heat - 0.45) * 1.8, 0]) : tint(color, 0, heat);
      }),
      stars: fx('Natureza', 'Estrelas', (t, color) => k => {
        const phase = t * 0.7 + noise(k.seed) * 7;
        return noise(k.seed * 7 + Math.floor(phase)) > 0.72 ? tint(color, noise(k.seed + 3) * 360, Math.sin((phase % 1) * Math.PI)) : OFF;
      }),
      aurora: fx('Natureza', 'Aurora', (t, color) => k => {
        const a = Math.sin(center(k) * 0.35 + t) + Math.sin(center(k) * 0.17 - t * 0.7 + k.row * 0.6);
        return tint(color, 170 + a * 55, 0.25 + 0.75 * clamp(0.5 + a / 3 - k.row * 0.04));
      }),
      plasma: fx('Natureza', 'Plasma', (t, color) => k => band(color, 90 * (Math.sin(center(k) * 0.45 + t) + Math.sin(k.row * 0.9 - t * 1.3) + Math.sin(dist(k) * 0.6 + t * 0.8)))),
      confetti: fx('Natureza', 'Confete', (t, color) => k => {
        const clock = t * 2 + noise(k.seed) * 5;
        const seed = k.seed * 31 + Math.floor(clock);
        return noise(seed) > 0.8 ? tint(color, noise(seed + 2) * 360, 1 - (clock % 1)) : OFF;
      }),
      heartbeat: fx('Natureza', 'Batimento', (t, color) => k => {
        const beat = (t * 0.8) % 1;
        const pulse = Math.max(Math.exp(-(((beat - 0.1) * 14) ** 2)), 0.7 * Math.exp(-(((beat - 0.34) * 14) ** 2)));
        return tint(color, dist(k) * 25 - t * 30, 0.05 + 0.95 * clamp(pulse - dist(k) * 0.025));
      }),
    };

    function effectFrame(name, t, color) {
      return KEYS.map(EFFECTS[name].paint(t, color));
    }

    // Efeitos que respondem ao toque. presses: [{ key, t }], em segundos.
    const REACTIVE = {
      type: 'Ao digitar',
      ripple: 'Toque em onda',
      cross: 'Cruz',
      shadow: 'Sombra',
      heat: 'Calor',
    };

    function reactiveFrame(name, presses, now, color) {
      return KEYS.map(k => {
        let level = 0;
        for (const { key, t } of presses) {
          const age = now - t;
          if (age < 0) continue;
          const source = KEYS[key];
          const same = key === k.id;
          if (name === 'ripple' && age < 1.5) {
            const d = Math.hypot(center(k) - center(source), k.row - source.row);
            level = Math.max(level, (1 - Math.abs(d - age * 12) / 1.3) * (1 - age / 1.5));
          } else if (name === 'cross' && age < 0.8) {
            const d = k.row === source.row ? Math.abs(center(k) - center(source))
              : Math.abs(center(k) - center(source)) < 0.8 ? Math.abs(k.row - source.row) * 2 : Infinity;
            if (d < age * 25 + 1) level = Math.max(level, 1 - age / 0.8);
          } else if ((name === 'type' || name === 'shadow') && same && age < 1) {
            level = Math.max(level, 1 - age);
          } else if (name === 'heat' && same && age < 20) {
            level += (1 - age / 20) * 0.2;
          }
        }
        level = clamp(level);
        if (name === 'shadow') return tint(color, center(k) * 22, 1 - level);
        if (name === 'heat') return level > 0 ? tint(color, 220 - level * 220, 0.35 + 0.65 * level) : OFF;
        return tint(color, center(k) * 22, level);
      });
    }

    // 7 bandas de frequência, cada uma numa coluna própria, com uma coluna apagada no meio.
    const BAND_EDGES = [40, 180, 350, 700, 1400, 2800, 5600, 12000];
    const BARS = 7; // a fileira dos F não comporta mais colunas sem encostar
    // Em cada fileira, a tecla mais perto da posição da barra que não encoste na da barra anterior.
    const BAR_KEYS = Array.from({ length: BARS }, () => []);
    for (let row = 0; row < 5; row++) {
      let last = -Infinity;
      for (let bar = 0; bar < BARS; bar++) {
        const target = 0.5 + bar * 13 / 6;
        const key = KEYS.filter(k => k.row === row && center(k) - last >= 1.4)
          .reduce((x, y) => (Math.abs(center(y) - target) < Math.abs(center(x) - target) ? y : x));
        BAR_KEYS[bar][row] = key.id;
        last = center(key);
      }
    }

    // dbs: volume de cada banda em decibéis. Cada banda se compara com o próprio pico recente,
    // então grave e agudo se mexem igual, com o som alto ou baixo. Sobe na hora, cai aos poucos.
    function equalize(dbs, state, sensitivity) {
      const peaks = [], levels = [];
      for (let i = 0; i < BARS; i++) {
        const v = Number.isFinite(dbs[i]) ? dbs[i] : -120;
        peaks[i] = Math.max(v, (state?.peaks[i] ?? v) - 0.25, -65);
        const range = 10 + 2 * sensitivity;
        const target = v < -85 ? 0 : clamp((v - (peaks[i] - range)) / range) ** 1.6;
        levels[i] = Math.max(target, (state?.levels[i] ?? 0) - 0.13);
      }
      return { peaks, levels };
    }

    // levels: um valor de 0 a 1 por barra. A barra sobe da fileira do Shift até a dos F.
    function musicFrame(levels, color) {
      const frame = KEYS.map(() => OFF);
      BAR_KEYS.forEach((column, bar) => column.forEach((key, row) => {
        if (levels[bar] * 5 > 4 - row + 0.3) frame[key] = tint(color, bar * 48);
      }));
      return frame;
    }

    // Cor das teclas acesas por texto e pintura: a sólida, ou um arco-íris pela posição.
    const keyColor = (color, key, shift = 0) => tint(color, center(KEYS[key]) * 22 - shift);

    // Teclas que escrevem a palavra, na ordem. Acento e cedilha caem na letra base.
    function spellKeys(text) {
      const clean = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
      return [...clean].map(ch => KEYS.findIndex(k => k.label === (ch === ' ' ? 'ESPAÇO' : ch) || (ch === ' ' && k.code === 'Space')))
        .filter(i => i >= 0);
    }

    // Cada letra ocupa 3 passos (2 acesa, 1 apagada, para letra repetida piscar); no fim, a palavra toda pisca.
    function spellFrame(keys, step, color) {
      const frame = KEYS.map(() => OFF);
      if (!keys.length) return frame;
      const s = step % (keys.length * 3 + 8);
      if (s < keys.length * 3) {
        const i = Math.floor(s / 3);
        keys.slice(0, i).forEach(k => { frame[k] = scale(keyColor(color, k), 0.18); });
        if (s % 3 < 2) frame[keys[i]] = keyColor(color, keys[i]);
      } else if ((s - keys.length * 3) % 4 < 2) {
        keys.forEach(k => { frame[k] = keyColor(color, k); });
      }
      return frame;
    }

    return { model: x85 ? 'x85' : 'k500', LED_COUNT, KEYS, DEFAULT_MAP, completeMap, EFFECTS, REACTIVE, textColumns, marqueeFrame, effectFrame, reactiveFrame, equalize, musicFrame, keyColor, BAND_EDGES, BAR_KEYS, spellKeys, spellFrame };
  }
  const base = createLayout();
  const api = Object.assign(base, {
    VENDOR_ID, PRODUCT_ID, REPORT_ID, REPORT_SIZE, buildReport, X85: createLayout(base),
  });
  if (typeof module !== 'undefined') module.exports = api; else root.K500 = api;
})(this);
