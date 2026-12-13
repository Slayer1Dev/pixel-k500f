// Transporte WebHID. O receptor SONIX também é usado por outros modelos.
// Ele só é selecionado explicitamente e precisa responder à consulta de bateria.
(function (root) {
  'use strict';
  const profiles = {
    k500: { vendorId: 0x258a, productId: 0x010c, usagePage: 0xff00 },
    usb: { vendorId: 0x0c45, productId: 0x8006, usagePage: 0xff13, usage: 1 },
    radio: { vendorId: 0x0c45, productId: 0xfefe, usagePage: 0xff60, usage: 0x61 },
  };
  function identify(d) {
    return Object.keys(profiles).find(id => {
      const p = profiles[id];
      if (d.vendorId !== p.vendorId || d.productId !== p.productId) return false;
      if (id === 'usb' && d.productName !== 'X85') return false;
      if (id === 'radio' && d.productName !== '2.4G Dongle') return false;
      return d.collections.some(c => {
        if (c.usagePage !== p.usagePage || (p.usage && p.usage !== c.usage)) return false;
        const report = (list, size) => list?.some(r => r.reportId === (id === 'k500' ? 6 : 0) &&
          r.items.reduce((n, item) => n + item.reportCount * item.reportSize, 0) === size * 8);
        if (id === 'radio') return report(c.outputReports, 32) && report(c.inputReports, 32);
        if (id === 'k500') return c.featureReports?.some(r => r.reportId === 6);
        return report(c.featureReports, 64);
      });
    });
  }

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const rgb = (hex, scale) => [1,3,5].map(i => Math.round(parseInt(hex.slice(i, i+2), 16) * scale));

  // A tabela de tempo real é compacta. A tabela de perfil é indexada pelo próprio LED.
  function table(colors, map, brightness, saved) {
    const data = new Uint8Array(saved ? 576 : 512);
    colors.forEach((hex, i) => {
      const led = map[i];
      if (!Number.isInteger(led) || led < 1 || led >= 128) return;
      data.set([led, ...rgb(hex, brightness)], 4 * (saved ? led : i));
    });
    if (saved) data.set([0xaa,0x55], 574);
    return data;
  }

  // Serviço de iluminação em tempo real do X85, sem o comando de salvar (04 F0).
  async function usbFrame(device, colors, map, brightness) {
    const data = table(colors, map, brightness, false);
    async function command(op, count) {
      const header = new Uint8Array(64);
      header.set([4, op]);
      header[8] = count;
      await device.sendFeatureReport(0, header);
      await sleep(2);
      const reply = await device.receiveFeatureReport(0);
      const pos = reply.byteLength === 65 ? 1 : 0;
      if (reply.getUint8(pos) !== 4 || reply.getUint8(pos+1) !== op || reply.getUint8(pos+3) === 255)
        throw new Error('O X85 recusou o quadro USB.');
    }
    await command(0x20, 8);
    for (let offset = 0; offset < data.length; offset += 64) {
      await device.sendFeatureReport(0, data.subarray(offset, offset+64));
      await sleep(2);
    }
    await command(2, 0);
  }

  const checksum = data => data.slice(0,31).reduce((n, v) => n + v, 0) & 255;
  function packet(values) {
    const data = new Uint8Array(32);
    data.set(values);
    data[31] = checksum(data);
    return data;
  }

  // Um pedido por vez. Um receptor conectado não garante que o teclado esteja acordado.
  async function exchange(device, data, timeout = 550) {
    let receive, timer;
    try {
      const reply = new Promise(resolve => {
        receive = e => {
          if (e.reportId !== 0 || e.data.byteLength !== 32) return;
          const bytes = new Uint8Array(e.data.buffer, e.data.byteOffset, 32);
          if (bytes[0] !== data[0] || bytes[1] !== data[1] || bytes[2] !== data[2]) return;
          if (checksum(bytes) === bytes[31]) resolve(bytes);
        };
        device.addEventListener('inputreport', receive);
        timer = setTimeout(() => resolve(null), timeout);
      });
      await device.sendReport(0, data);
      const ack = await reply;
      if (!ack) throw new Error('Sem resposta do X85. Acorde o teclado em 2,4 GHz.');
      return ack;
    } finally {
      clearTimeout(timer);
      device.removeEventListener('inputreport', receive);
    }
  }

  async function battery(device) {
    const ack = await exchange(device, packet([0x20,1]));
    if (ack[2] !== 0 || ack[3] > 100) throw new Error('Resposta de bateria inválida.');
    return ack[3];
  }

  // No rádio o canal de música transporta alturas de 0 a 6, sem RGB individual.
  function bars(keys, colors, brightness, levels, choice) {
    const heights = Array(21).fill(0);
    if (levels) {
      levels.forEach((v,i) => { heights[1 + 2*i] = Math.round(v * 6 * brightness); });
    } else {
      keys.forEach((k,i) => {
        const col = Math.min(14, Math.floor(k.x + k.w / 2));
        const [r,g,b] = rgb(colors[i], brightness);
        const light = choice === 'rgb' ? (r + g + b) / 2 : Math.max(r,g,b);
        heights[col] = Math.max(heights[col], Math.round(light / 255 * 6));
      });
    }
    const palette = choice === 'rgb' ? 3 : 5 + nearestColor(choice);
    return packet([0x0b,28,0,palette,0,0,...heights.map(n => Math.min(6,n))]);
  }
  function nearestColor(choice) {
    const target = rgb(choice,1);
    const distances = ['#ffffff','#ff0000','#ff8000','#ffff00','#00ff00','#00ffff','#0000ff','#9000ff']
      .map(hex => rgb(hex,1).reduce((s,c,i) => s + (c-target[i])**2,0));
    return distances.indexOf(Math.min(...distances));
  }

  const presets = ['Desligado','Estático','Acender ao toque','Apagar ao toque','Cintilar','Queda',
    'Colorido','Respirar','Espectro','Expansão','Rolagem','Arco-íris','Giro','Explosão','Disparo',
    'Ondulação','Fluxo','Pulsar','Inclinação','Varredura'];
  // Exclusivo do botão Gravar. Nunca chamar dentro do loop de animação.
  function radioProfile(preset, choice, brightness, speed, colors, map) {
    const custom = preset === 'picture';
    if (!custom && (!Number.isInteger(preset) || !presets[preset])) throw new Error('Efeito inválido.');
    const color = custom || choice === 'rgb' ? [0,0,0] : rgb(choice,1);
    const reports = [packet([5,16,0,custom ? 0x80 : preset,...color,0,0,0,0,
      Number(!custom && choice === 'rgb'),Math.max(1,Math.round(brightness*5)),custom ? 0 : Math.round(speed/3),
      0,0,0,0xaa,0x55])];
    if (custom) {
      const data = table(colors, map, 1, true);
      for (let i = 0; i < 576; i += 28) {
        const part = data.subarray(i,i+28);
        reports.push(packet([0x14,part.length,i/28,...part]));
      }
    }
    return reports;
  }

  const api = { profiles, identify, usbFrame, battery, exchange, bars, radioProfile, presets };
  if (typeof module !== 'undefined') module.exports = api; else root.PixelHID = api;
})(this);
