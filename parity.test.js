const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('./core.js');
const X = K.X85;
const Radio = require('./radio.js');
const HID = require('./hid.js');

// As legendas Ins/Home e Del/End mudam, mas os LEDs ocupam a mesma posição.
const common = X.KEYS.flatMap(x => {
  const k = K.KEYS.find(k=>k.row===x.row && k.x===x.x && k.w===x.w);
  return k ? [[k.id,x.id]] : [];
});
const byPath = K.KEYS.map(k=>[k.id,X.KEYS.find(x=>x.path===k.path).id]);
function compare(a,b,pairs=common) {
  for (const [k,x] of pairs) assert.equal(b[x],a[k],X.KEYS[x].code);
}
const samples = ['rgb','#ffffff','#ff0000','#187bc2'];
const times = Array.from({length:151},(_,i)=>i*0.04);

for (const name of Object.keys(K.EFFECTS)) {
  test('K500F e X85 · '+K.EFFECTS[name].name,()=>{
    assert.equal(common.length,78);
    for (const t of times) for (const color of samples) {
      const a = K.effectFrame(name,t,color), b = X.effectFrame(name,t,color);
      compare(a,b,name==='snake'?byPath:common);
    }
  });
}

test('Cobrinha vai e volta pelas seis fileiras e passa uma vez por cada tecla',()=>{
  const path = [];
  for(let row=0;row<6;row++){
    const ids = X.KEYS.filter(k=>k.row===row).map(k=>k.id);
    path.push(...(row%2 ? ids.reverse() : ids));
  }
  assert.equal(new Set(path).size,81);
  for(let i=0;i<162;i++){
    const t=(i+0.1)/14;
    const f=X.effectFrame('snake',t,'#ffffff');
    assert.equal(f.indexOf('#ffffff'),path[i%81]);
    assert.equal(f.filter(c=>c!=='#000000').length,10);
    const bars=Radio.render(X.KEYS,f,'snake',t,'#ffffff',1,[]);
    assert.equal(bars.preview[path[i%81]],'#ffffff');
  }
});

test('Cometas preserva cabeças e caudas de cada fileira e se apaga sem sinal',()=>{
  const active = new Set();
  const dark = X.KEYS.map(()=>'#000000');
  for (const t of times) {
    const f=X.effectFrame('comets',t,'rgb');
    X.KEYS.forEach(k=>{if(f[k.id]!==dark[k.id])active.add(k.row);});
    const radio=Radio.render(X.KEYS,dark,'comets',t,'rgb',1,[]);
    assert.ok(radio.heights.every(x=>!x));
  }
  assert.equal(active.size,6);
});

for (const mode of Object.keys(K.REACTIVE)) {
  test('Ao toque · '+K.REACTIVE[mode],()=>{
    for (const t of times.slice(0,45)) for(const color of samples) {
      const frame = layout => layout.reactiveFrame(mode,['KeyW','KeyJ'].map(code=>({
        key:layout.KEYS.find(k=>k.code===code).id,t:0,
      })),t,color);
      compare(frame(K),frame(X));
    }
  });
}

test('Letreiro, soletrar e equalizador ocupam as posições correspondentes',()=>{
  for(const color of samples) for(let i=0;i<64;i++){
    const text='Pixel 123';
    const cols=K.textColumns(text);
    compare(K.marqueeFrame(cols,i,color,'#000000'),X.marqueeFrame(cols,i,color,'#000000'));
    compare(K.spellFrame(K.spellKeys(text),i,color),X.spellFrame(X.spellKeys(text),i,color));
    const levels=Array.from({length:7},(_,j)=> (i+j)%6/5);
    compare(K.musicFrame(levels,color),X.musicFrame(levels,color));
  }
});

test('O protocolo USB do X85 transporta todas as cores dos 81 LEDs sem usar barras',async()=>{
  const reports=[];
  const fake={
    sendFeatureReport(id,bytes){assert.equal(id,0);reports.push(bytes);},
    receiveFeatureReport(){return new DataView(reports.at(-1).buffer);},
  };
  for(const mode of Object.keys(X.EFFECTS)){
    reports.length=0;
    const colors=X.effectFrame(mode,0.76,'rgb');
    await HID.usbFrame(fake,colors,X.DEFAULT_MAP,0.7);
    assert.equal(reports.length,10);
    const bytes=Buffer.concat(reports.slice(1,-1));
    const decoded=new Map();
    for(let i=0;i<512;i+=4) if(bytes[i]) decoded.set(bytes[i],bytes.subarray(i+1,i+4));
    assert.equal(decoded.size,81);
    X.DEFAULT_MAP.forEach((led,i)=>{
      const source=Buffer.from(colors[i].slice(1),'hex');
      assert.deepEqual(decoded.get(led),source.map(c=>Math.round(c*0.7)),mode);
    });
  }
});
