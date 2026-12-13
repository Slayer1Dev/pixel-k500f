// X85 sem fio. O receptor desenha uma pilha de até seis LEDs em cada coluna.
// Os códigos são os valores de opção do driver, não a posição na lista de cores.
(function (root) {
  'use strict';
  const palette = [
    ['rgb', 'Colorido', 5], ['#ff0000','Vermelho',7], ['#ff8000','Laranja',8],
    ['#ffff00','Amarelo',9], ['#00ff00','Verde',11], ['#0000ff','Azul',10], ['#ffffff','Branco',6],
  ];
  const colors = Object.fromEntries(palette.map(([hex,,id]) => [id,hex]));
  const channels = hex => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
  const maxChannel = hex => Math.max(...channels(hex));
  function nearest(choice) {
    if (choice === 'rgb') return palette[0];
    const target = channels(choice);
    const distance = ([hex]) => channels(hex).reduce((d,c,i) => d + (c-target[i]) ** 2,0);
    return palette.slice(1).reduce((a,b) => distance(a) < distance(b) ? a : b);
  }

  // row_col no layout oficial. Teclas largas não ocupam duas barras.
  const columns = [
    [0,2,3,4,5,6,7,8,9,10,11,12,13,14],
    [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14],
    [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14],
    [0,1,2,3,4,5,6,7,8,9,10,11,13,14],
    [0,2,3,4,5,6,7,8,9,10,11,12,13,14],
    [0,1,2,6,10,11,12,13,14],
  ];
  const column = k => columns[k.row][k.col];
  const clamp = x => Math.max(0,Math.min(1,x));
  const fract = x => x - Math.floor(x);
  const noise = n => fract(Math.sin(n * 12.9898 + 3.7) * 43758.5453);
  const mix = (a,b,u) => a + (b-a)*u*u*(3-2*u);
  function flicker(x,t) {
    const i = Math.floor(x), j = Math.floor(t)*53;
    const line = n => mix(noise(i+n),noise(i+n+1),fract(x));
    return mix(line(j),line(j+53),fract(t));
  }

  // As línguas de fogo têm base contínua, vizinhos correlacionados e pontas mais rápidas.
  function flames(x,t) {
    const drift = x + 0.8*Math.sin(t*2.2) + 0.35*Math.sin(t*4.7 + x*0.65);
    const base = flicker(drift*0.42, t*2.6);
    const tip = flicker(drift*0.93 + 23, t*6.8);
    return 0.17 + 0.76 * base**1.65 + 0.34 * (tip-0.35);
  }

  // Desenhar em uma dimensão evita que uma tecla clara no fundo achate a animação toda.
  function shape(mode,x,t) {
    const wave = a => 0.5 + 0.5*Math.sin(a);
    const d = Math.abs(x-7);
    switch (mode) {
      case 'fire': return flames(x,t);
      case 'breathe': return wave(2*t - Math.PI/2);
      case 'cycle': return 0.2 + 0.8*wave(1.4*t);
      case 'rainbow': return 0.28 + 0.72*wave(x*0.44 - t*2.5);
      case 'waterfall': return 1 - fract(t*0.55 - 0.04*x);
      case 'neon': return wave(t*3 + 3*Math.sin(x*0.55+t))**2;
      case 'wave': return wave(x*0.7 - 4*t)**2;
      case 'sine': return 0.08 + 0.92*wave(x*0.48 - 3*t);
      case 'scanner': return 1 - Math.abs(x-Math.abs((t*9)%28-14))/2.6;
      case 'windmill': return wave(t*4 + x*0.85 + Math.sin(t)*d)**2;
      case 'vortex': return wave(d*1.2 + t*4 + Math.sin(x*0.45 + t));
      case 'bloom': return wave(d*0.8 - t*3)**2;
      case 'snake': return 1 - fract((t*10-x)/15)*3.2;
      case 'comets': return Math.max(0,1-fract((t*10-x)/22)*4,0.75-fract((t*7+x)/19)*3);
      case 'matrix': return 1 - fract(t*(0.53+noise(x)*0.9)+noise(x+37))*1.4;
      case 'aurora': return 0.42+0.32*Math.sin(x*0.6+t*1.4)+0.25*Math.sin(x*0.24-t*2.3);
      case 'plasma': return wave(3*Math.sin(t+x*0.33)+Math.sin(x*0.75-t*2));
      default: return null;
    }
  }

  function render(keys, frame, mode, t, choice, height, levels) {
    const warm = mode === 'fire' && choice === 'rgb';
    const foreground = warm ? 8 : nearest(choice)[2];
    const background = warm ? 7 : 0;
    const backlight = warm ? Math.round(14*height) : 0;
    const values = Array(15).fill(0);
    if (mode === 'music') {
      levels.forEach((v,i) => { values[2*i+2] = v; });
    } else if (shape(mode,0,t) !== null) {
      for (let i=0; i<15; i++) values[i] = shape(mode,i,t);
    } else {
      keys.forEach(k => {
        const i = column(k);
        const v = maxChannel(frame[k.id])/255;
        values[i] = mode === 'shadow' ? Math.max(values[i],1-v) : Math.max(values[i],v);
      });
      if (mode === 'shadow') values.forEach((v,i) => { values[i] = 1-v; });
    }
    const heights = values.map(v => Math.round(6*clamp(v)*height));
    // O relógio do ciclo RGB fica no teclado. A prévia aproxima a fase.
    const lit = foreground === 5 ? spectrum(t) : colors[foreground];
    const dim = '#'+Math.round(255*backlight/100).toString(16).padStart(2,'0')+'0000';
    const preview = keys.map(k => heights[column(k)] >= 6-k.row ? lit : dim);
    return {foreground,background,backlight,heights,preview};
  }
  function spectrum(t) {
    const parts = [0,4,2].map(offset => Math.round(255*clamp(Math.abs((t+offset)%6-3)-1)));
    return '#' + parts.map(n => n.toString(16).padStart(2,'0')).join('');
  }
  const api = { palette, nearest, render };
  if (typeof module !== 'undefined') module.exports = api; else root.X85Radio = api;
})(this);
