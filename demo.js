const $ = s => document.querySelector(s);
const canvas = $('canvas'), statusLine = $('output');
let viewer;

// Parametric twisted ring with a fluted cross section.
function ring(k) {
  const N = k * 5, M = 100;
  const positions = new Float32Array(N*M*18);
  const colors = new Float32Array(positions.length);
  let i = 0;
  function vertex(a,b) {
    const u = a * 2*Math.PI/N, v = b * 2*Math.PI/M;
    const wave = Math.cos(7*v + 12*u);
    const r = .305 + .042*wave;
    const x = .72 + r*Math.cos(v);
    positions.set([x*Math.cos(u), x*Math.sin(u), r*Math.sin(v)+.15*Math.sin(3*u)], i);
    colors.set([.19+.13*wave,.68+.19*wave,.75+.1*wave], i);
    i += 3;
  }
  for(let a=0;a<N;a++) for(let b=0;b<M;b++) {
    vertex(a,b); vertex(a+1,b); vertex(a,b+1);
    vertex(a+1,b); vertex(a+1,b+1); vertex(a,b+1);
  }
  return {positions, colors, hasColors:true};
}
function onInfo(info) {
  statusLine.textContent = info.format+' · '+info.triangles.toLocaleString()+' triangles';
}
function show() {
  viewer?.dispose();
  viewer = IdeaTree3D.createRenderer(canvas,ring(+$('select').value),{onInfo},'Demo');
}
function busy(value) {
  for(const el of document.querySelectorAll('button,select,input')) el.disabled=value;
}
$('input').onchange = async e => {
  const file = e.target.files[0];
  if(!file) return;
  busy(true);
  try {
    viewer?.dispose();
    statusLine.textContent='Loading…';
    viewer = await IdeaTree3D.mount(canvas,await file.arrayBuffer(),file.name,{onInfo});
  } catch(err) { show(); statusLine.textContent=err.message; }
  finally { busy(false); e.target.value=''; }
};
$('#reset').onclick = () => viewer.reset();
$('#topView').onclick = () => viewer.setView('top');
$('#front').onclick = () => viewer.setView('front');
$('select').onchange = show;
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
async function benchmark() {
  busy(true);
  try {
    show();
    const gl = canvas.getContext('webgl'), pixel = new Uint8Array(4);
    const times = [];
    for(let i=0;i<55;i++) {
      const t = performance.now();
      viewer.setView(['front','right','top','iso'][i%4]);
      await frame();
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      if(i>=5) times.push(performance.now()-t);
    }
    const fps = 50000/times.reduce((x,y)=>x+y);
    times.sort((a,b)=>a-b);
    statusLine.textContent += ' · '+canvas.width+'×'+canvas.height+' · '+fps.toFixed(1)+' fps · p50 '+times[24].toFixed(1)+' ms · p95 '+times[47].toFixed(1)+' ms';
    return statusLine.textContent;
  } finally { busy(false); }
}
$('#run').onclick = benchmark;
show();
