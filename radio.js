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
  const layout = (typeof module !== 'undefined' ? require('./core.js') : root.K500).X85;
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
  const clamp = x => Math.max(0, Math.min(1, x));

  // O quadro de 81 teclas é sempre produzido pelo mesmo motor do K500F.
  // No rádio, apenas uma altura e uma paleta comum sobrevivem à transmissão.
  function project(keys, frame, mode, levels) {
    const values = Array(15).fill(0);
    if (mode === 'music') {
      levels.forEach((v,i) => { values[2*i+2] = v; });
      return values;
    }
    const counts = Array(15).fill(0);
    for (const k of keys) {
      const i = column(k);
      const [r,g,b] = channels(frame[k.id]);
      const power = Math.max(r,g,b) / 255;
      const reach = (6 - k.row) / 6;
      counts[i]++;
      switch (mode) {
        case 'snake':
        case 'comets':
        case 'sine':
        case 'matrix':
        case 'text':
        case 'spell':
        case 'type':
        case 'heat':
        case 'anim':
        case 'paint':
          // A ponta da barra segue a fileira do ponto de luz. A cauda
          // acompanha o brilho do quadro, sem inventar um segundo trajeto.
          values[i] = Math.max(values[i], reach * power);
          break;
        case 'waterfall':
        case 'windmill':
        case 'vortex':
          values[i] = Math.max(values[i],power*reach);
          break;
        case 'fire':
        case 'cross':
        case 'shadow':
          values[i] += power;
          break;
        default:
          values[i] = Math.max(values[i],power);
      }
    }
    if (['fire','cross','shadow'].includes(mode)) {
      return values.map((sum,i) => sum / Math.max(1,counts[i]));
    }
    return values;
  }

  // Para os efeitos de matiz, a versão monocromática do próprio Pixel
  // preserva o movimento. O RGB puro, por definição, mantém o brilho máximo.
  const monochrome = new Set(['cycle','rainbow','waterfall','neon','vortex','plasma','fire']);
  function render(keys, frame, mode, t, choice, height, levels) {
    const warm = mode === 'fire' && choice === 'rgb';
    const foreground = warm ? 8 : nearest(choice)[2];
    const background = warm ? 7 : 0;
    const backlight = warm ? Math.round(14*height) : 0;
    const source = monochrome.has(mode) && choice === 'rgb'
      ? layout.effectFrame(mode,t,'#ffffff') : frame;
    const values = project(keys,source,mode,levels);
    if (mode === 'fire') {
      // O K500F troca o calor nove vezes por segundo. Misture amostras
      // consecutivas antes de quantizar os seis níveis de altura do receptor.
      const next = project(keys,layout.effectFrame('fire',t+1/9,'#ffffff'),mode);
      const part = t*9 % 1;
      values.forEach((v,i) => {
        const mean = v*(1-part) + next[i]*part;
        values[i] = 0.55 + (mean-0.54)*2.8;
      });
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
