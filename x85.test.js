const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('./core.js');
const X = K.X85;
const H = require('./hid.js');
const colors = X.KEYS.map(k => ['KeyW','KeyA','KeyS','KeyD'].includes(k.code) ? '#ff0000' : '#0000ff');
const checksum = bytes => bytes.slice(0,-1).reduce((a,b) => a+b,0) & 255;

test('X85 tem mapa próprio e teclas de navegação do driver', () => {
  assert.equal(X.KEYS.length, 81);
  assert.equal(new Set(X.DEFAULT_MAP).size, 81);
  assert.ok(X.DEFAULT_MAP.every(i => i > 0 && i < 128));
  const map = Object.fromEntries(X.KEYS.map(k => [k.code,X.DEFAULT_MAP[k.id]]));
  assert.deepEqual([map.Delete,map.Home,map.End,map.PageUp,map.PageDown], [119,117,120,118,121]);
  assert.deepEqual([map.KeyW,map.KeyA,map.KeyS,map.KeyD,map.Space,map.ArrowUp],[39,56,57,58,94,101]);
  assert.deepEqual(X.completeMap(Array(81).fill(-1)), X.DEFAULT_MAP);
  assert.equal(K.KEYS[13].code, 'Backquote');
  assert.equal(X.KEYS[13].code, 'Delete');
  for (const mode of Object.keys(X.EFFECTS)) assert.equal(X.effectFrame(mode, 1, 'rgb').length, 81);
  assert.equal(new Set(X.BAR_KEYS.flat()).size, 35);
});

test('somente o canal correto do receptor e a revisão USB do X85', () => {
  const report = size => [{reportId:0,items:[{reportCount:size,reportSize:8}]}];
  const radio = {...H.profiles.radio,productName:'2.4G Dongle',collections:[
    {usagePage:0xff60,usage:97,inputReports:report(32),outputReports:report(32)}]};
  assert.equal(H.identify(radio),'radio');
  assert.equal(H.identify({...radio, productName:'X66 2.4G'}),undefined);
  radio.collections[0].usagePage = 0xff59;
  assert.equal(H.identify(radio),undefined);
  const usb = {...H.profiles.usb, productName:'X85',collections:[
    {usagePage:0xff13,usage:1,featureReports:report(64)}]};
  assert.equal(H.identify(usb),'usb');
  assert.equal(H.identify({...usb,productName:'Outro'}),undefined);
  usb.collections[0].featureReports = report(32);
  assert.equal(H.identify(usb),undefined);
  assert.equal(H.identify({...H.profiles.k500,collections:[{usagePage:0xff00,featureReports:[{reportId:6}]}]}),'k500');
});

test('USB envia oito páginas de RGB direto entre dois comandos, sem salvar',async()=>{
  const sent = [];
  await H.usbFrame({
    sendFeatureReport(id, data) { assert.equal(id,0); sent.push(data); },
    receiveFeatureReport() {return new DataView(sent.at(-1).buffer);},
  },colors,X.DEFAULT_MAP,0.5);
  assert.equal(sent.length,10);
  assert.ok(sent.every(p=>p.length===64));
  assert.deepEqual([...sent[0].slice(0,9)],[4,32,0,0,0,0,0,0,8]);
  assert.deepEqual([...sent[1].slice(0,8)],[0,0,0,0,1,0,0,128]);
  assert.deepEqual([...sent[9].slice(0,2)],[4,2]);
});

test('USB interrompe o envio se o teclado recusar o cabeçalho',async()=>{
  let count = 0;
  await assert.rejects(H.usbFrame({
    sendFeatureReport(){ count++; },
    receiveFeatureReport(){ return new DataView(Uint8Array.of(4,32,0,255).buffer); },
  },colors,X.DEFAULT_MAP,1),/recusou/);
  assert.equal(count,1);
});

const R = require('./radio.js');
const live = (mode, t, choice='rgb', height=1, levels=[]) =>
  R.render(X.KEYS,X.effectFrame(mode in X.EFFECTS ? mode : 'static',t,choice),mode,t,choice,height,levels);

test('2,4 GHz separa as 7 barras e confere a soma, inclusive em silêncio',()=>{
  const p = H.bars(live('music',0,'rgb',1,[1,0.5,1,1,1,1,1]));
  assert.equal(p.length,32);
  assert.deepEqual([...p.slice(0,21)],[11,28,0,5,0,0,0,0,6,0,3,0,6,0,6,0,6,0,6,0,6]);
  assert.equal(p[31],checksum(p));
  assert.ok(H.bars(live('music',0)).slice(6,31).every(x=>x===0));
});

test('X85 usa IDs de paleta do driver em vez do índice do botão',()=>{
  const codes = {'#ffffff':6,'#ff0000':7,'#ff8000':8,'#ffff00':9,'#0000ff':10,'#00ff00':11};
  for (const [color,code] of Object.entries(codes)) {
    for (const id of Object.keys(X.EFFECTS)) {
      const radio = live(id,1.17,color);
      assert.deepEqual([...H.bars(radio).slice(3,6)],[code,0,0]);
      assert.ok(radio.preview.every(c=>c==='#000000'||c===color));
    }
  }
  assert.equal(R.nearest('#ff3b30')[2],7);
  assert.equal(R.nearest('#30d158')[2],11);
});

test('Fogo colorido usa chamas quentes, sem arco-íris por fileira',()=>{
  const frames = Array.from({length:90},(_,i)=>live('fire',i/18));
  assert.ok(frames.every(f=>f.preview.every(c=>['#ff8000','#240000'].includes(c))));
  assert.ok(frames.every((f,i)=>f.heights.join()===live('fire',i/18,'#ffffff').heights.join()));
  assert.ok(frames.every(f=>f.foreground===8 && f.background===7 && f.backlight===14));
  assert.ok(new Set(frames.map(f=>f.heights.join(''))).size > 75);
  const changes = frames.slice(1).flatMap((f,i)=>f.heights.map((v,j)=>Math.abs(v-frames[i].heights[j])));
  assert.ok(changes.reduce((a,b)=>a+b)/changes.length < 1);
});

test('a prévia segue o mapa físico, inclusive teclas largas e setas',()=>{
  const frame = live('music',1,'#ff0000',1,[0,0,1,0,0,0,0]);
  const lit = X.KEYS.filter(k=>frame.preview[k.id]==='#ff0000').map(k=>k.code);
  assert.deepEqual(lit,['F5','Digit6','KeyY','KeyH','KeyB','Space']);
});

test('as animações por rádio variam no tempo, sem mensagens de gravação',()=>{
  for (const id of Object.keys(X.EFFECTS)) {
    const seen = new Set();
    for(let i=0;i<70;i++){
      const packet = H.bars(live(id,i/12));
      assert.equal(packet[0],11);
      assert.ok(packet.slice(6,27).every(x=>x<=6));
      assert.equal(packet[31],checksum(packet));
      seen.add(packet.slice(6,21).join(''));
    }
    if(id!=='static') assert.ok(seen.size>=5,id);
  }
});

test('gravação explícita do desenho usa 22 pacotes, com WASD em vermelho',()=>{
  const packets = H.radioProfile('picture','rgb',1,6,colors,X.DEFAULT_MAP);
  assert.equal(packets.length,22);
  assert.equal(packets[0][3],128);
  const bytes = [];
  packets.forEach((p,i)=>{
    assert.equal(p[31],checksum(p));
    if (!i) return;
    assert.deepEqual([...p.slice(0,3)],[20,i===21?16:28,i-1]);
    bytes.push(...p.slice(3,3+p[1]));
  });
  assert.deepEqual(bytes.slice(574),[170,85]);
  for (const i of X.DEFAULT_MAP) assert.deepEqual(bytes.slice(i*4,i*4+4),
    [39,56,57,58].includes(i)?[i,255,0,0]:[i,0,0,255]);
});

test('efeitos internos só permitem os modos conhecidos',()=>{
  for(let id=0;id<20;id++){
    const [p] = H.radioProfile(id,'#ff0000',1,15);
    assert.deepEqual([...p.slice(0,7)],[5,16,0,id,255,0,0]);
    assert.deepEqual([...p.slice(11,14)],[0,5,5]);
    assert.equal(p[31],checksum(p));
  }
  assert.throws(()=>H.radioProfile(20,'rgb',1,6));
});

test('2,4 GHz ignora resposta atrasada de outra página e remove o listener',async()=>{
  let receive;
  const device = {
    addEventListener(name,fn){ receive = fn; },
    removeEventListener(name,fn){ assert.equal(fn,receive); receive=null; },
    sendReport(id,p) {
      assert.equal(id,0);
      const prev = p.slice();
      prev[2]--; prev[31] = checksum(prev);
      for (const data of [prev,p]) receive({reportId:0,data:new DataView(data.buffer)});
    },
  };
  const p = H.radioProfile('picture','rgb',1,6,colors,X.DEFAULT_MAP)[3];
  assert.equal((await H.exchange(device,p))[2],2);
  assert.equal(receive,null);
  device.sendReport=()=>{};
  await assert.rejects(H.exchange(device,p,10),/Sem resposta/);
  assert.equal(receive,null);
});
