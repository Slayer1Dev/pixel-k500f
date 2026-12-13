const test = require('node:test');
const assert = require('node:assert');
const K = require('./core.js');

test('o layout tem as 81 teclas do B81', () => {
  assert.strictEqual(K.KEYS.length, 81);
});

test('o mapa padrão não repete LED e cabe no pacote', () => {
  assert.strictEqual(new Set(K.DEFAULT_MAP).size, 81);
  assert.ok(K.DEFAULT_MAP.every(led => led >= 0 && led < K.LED_COUNT));
});

test('calibração pela metade não apaga o resto do teclado', () => {
  const partial = K.KEYS.map((k, i) => (k.col < 4 ? K.DEFAULT_MAP[i] : -1));
  assert.deepStrictEqual(K.completeMap(partial), K.DEFAULT_MAP);
  // LED já usado em outra tecla não é repetido.
  const moved = K.KEYS.map((k, i) => (i === 0 ? K.DEFAULT_MAP[1] : -1));
  assert.strictEqual(K.completeMap(moved)[1], -1);
});

test('o pacote usa só o comando de cor direta', () => {
  const data = K.buildReport(['#ff8000'], [2]);
  assert.strictEqual(data.length, 519);
  assert.deepStrictEqual([...data.slice(0, 7)], [0x08, 0, 0, 0x01, 0, 0x7a, 0x01]);
  assert.deepStrictEqual([...data.slice(13, 16)], [255, 128, 0]);
});

test('LED fora da faixa é ignorado', () => {
  const data = K.buildReport(['#ffffff', '#ffffff'], [-1, 126]);
  assert.ok(data.slice(7).every(v => v === 0));
});

test('letreiro começa apagado, acende o texto e volta ao começo', () => {
  const cols = K.textColumns('é');
  assert.deepStrictEqual(cols, K.textColumns('E'));
  const lit = step => K.marqueeFrame(cols, step, '#ffffff', '#000000').filter(c => c === '#ffffff').length;
  assert.strictEqual(lit(0), 0);
  assert.strictEqual(lit(15), 10); // 3+1+2+1+3 pontos do E
  assert.strictEqual(lit(cols.length + 15), 0);
});

test('todos os efeitos prontos devolvem 81 cores válidas e se mexem', () => {
  for (const name of Object.keys(K.EFFECTS).filter(n => n !== 'static')) {
    const frames = [0, 0.3, 1.1, 2.7, 9.9].map(t => K.effectFrame(name, t, '#00e5ff'));
    for (const f of frames) {
      assert.strictEqual(f.length, 81, name);
      assert.ok(f.every(c => /^#[0-9a-f]{6}$/.test(c)), name);
    }
    assert.ok(new Set(frames.map(f => f.join())).size > 1, name);
  }
});

test('soletrar usa as teclas certas, com acento, cedilha e espaço', () => {
  const labels = K.spellKeys('Ação 1').map(i => K.KEYS[i].label);
  assert.deepStrictEqual(labels, ['A', 'C', 'A', 'O', 'Espaço', '1']);
  const first = K.spellFrame(K.spellKeys('oi'), 0, '#ffffff');
  assert.strictEqual(first.filter(c => c !== '#000000').length, 1);
  assert.ok(K.spellFrame([], 5, '#ffffff').every(c => c === '#000000'));
});

test('efeitos de toque acendem na hora e terminam', () => {
  const lit = (name, now) => K.reactiveFrame(name, [{ key: 40, t: 0 }], now, '#ffffff').filter(c => c !== '#000000').length;
  for (const name of ['type', 'ripple', 'cross', 'heat']) {
    assert.ok(lit(name, 0.05) >= 1, name);
    assert.strictEqual(lit(name, 30), 0, name);
  }
  assert.strictEqual(lit('shadow', 0), 80);
  assert.strictEqual(lit('shadow', 30), 81);
});

test('equalizador: silêncio apaga, volume máximo acende tudo', () => {
  assert.ok(K.musicFrame(Array(7).fill(0), 'rgb').every(c => c === '#000000'));
  assert.ok(K.musicFrame(Array(7).fill(1), 'rgb').filter(c => c !== '#000000').length === 35);
});

// Cor sólida vermelha: nenhuma tecla pode ter verde ou azul. RGB: precisa aparecer mais de um matiz.
const onlyRed = f => f.every(c => c.slice(3) === '0000');
const colorful = fs => new Set(fs.flat().filter(c => c !== '#000000').map(c => [c.slice(1, 3), c.slice(3, 5), c.slice(5)].map(v => parseInt(v, 16) > 0 ? 1 : 0).join(''))).size > 1;
// A tecla 3 é apertada várias vezes para o modo Calor ter duas temperaturas.
const press = [{ key: 3, t: 0 }, { key: 3, t: 0 }, { key: 3, t: 0 }, { key: 20, t: 0 }, { key: 60, t: 0 }];
const times = [0, 0.1, 0.4, 0.9, 1.7, 3.1, 5.3, 8.8, 13];
const modes = {
  ...Object.fromEntries(Object.keys(K.EFFECTS).map(n => [n, c => times.map(t => K.effectFrame(n, t, c))])),
  ...Object.fromEntries(Object.keys(K.REACTIVE).map(n => [n, c => [0, 0.1, 0.3].map(t => K.reactiveFrame(n, press, t, c))])),
  music: c => [K.musicFrame(Array(7).fill(1), c)],
  text: c => times.map((t, i) => K.marqueeFrame(K.textColumns('PIXEL'), 15 + i, c, '#000000')),
  spell: c => times.map((t, i) => K.spellFrame(K.spellKeys('PIXEL'), i * 2, c)),
  paint: c => [K.KEYS.map((k, i) => K.keyColor(c, i))],
};
for (const [name, frames] of Object.entries(modes)) {
  test('cor sólida e RGB: ' + name, () => {
    const solid = frames('#ff0000');
    assert.ok(solid.every(onlyRed), 'vazou outra cor');
    assert.ok(solid.flat().some(c => c !== '#000000'), 'não acendeu');
    assert.ok(colorful(frames('rgb')), 'RGB ficou de uma cor só');
  });
}

test('equalizador: as colunas não encostam nem dividem tecla', () => {
  assert.strictEqual(new Set(K.BAR_KEYS.flat()).size, 35);
  for (let bar = 1; bar < 7; bar++) for (let row = 0; row < 5; row++) {
    const [a, b] = [K.KEYS[K.BAR_KEYS[bar - 1][row]], K.KEYS[K.BAR_KEYS[bar][row]]];
    assert.ok(b.x + b.w / 2 - (a.x + a.w / 2) >= 1.4, `fileira ${row}, barras ${bar - 1} e ${bar}`);
  }
});

test('equalizador: se mexe com som alto ou baixo, cai aos poucos e apaga no silêncio', () => {
  for (const base of [-20, -55]) {
    let state = K.equalize(Array(7).fill(base), null, 5);
    const high = state.levels[0];
    state = K.equalize(Array(7).fill(base - 14), state, 5);
    for (let i = 0; i < 6; i++) state = K.equalize(Array(7).fill(base - 14), state, 5);
    assert.ok(high - state.levels[0] > 0.3, `mexeu pouco em ${base}: ${high} -> ${state.levels[0]}`);
  }
  let state = K.equalize(Array(7).fill(-20), null, 5);
  state = K.equalize(Array(7).fill(-Infinity), state, 5);
  assert.ok(state.levels[0] > 0.5);
  for (let i = 0; i < 10; i++) state = K.equalize(Array(7).fill(-Infinity), state, 5);
  assert.strictEqual(state.levels[0], 0);
});
