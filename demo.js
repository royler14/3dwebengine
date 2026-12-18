const $ = s => document.querySelector(s);
const canvas = $('canvas'), statusLine = $('output');
let viewer, info, current, generation = 0;
const el=(tag,text='')=>{
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
};
const onInfo=value=>{info=value};
function refresh(){
  const parts=viewer.listParts(), groups=new Map();
  current=parts.find(p=>p.selected);
  $('#stats').textContent=info.triangles.toLocaleString()+' triangles · '+info.engine;
  $('#title').textContent='Components · '+parts.length;
  const query=$('#search').value.toLowerCase();
  for(const p of parts){
    if(![p.id,p.name,p.manufacturer,p.partNumber,p.description,p.group].join(' ').toLowerCase().includes(query)) continue;
    const group=p.group||'Assembly';
    if(!groups.has(group)) groups.set(group,[]);
    groups.get(group).push(p);
  }
  const list=$('#parts'),rows=document.createDocumentFragment();
  function row(items,name,group){
    const line=el('div'),check=el('input'),button=el('button',name);
    const p=items[0], visible=items.filter(i=>i.visible).length;
    line.className='row'+(group?' group':p.selected?' active':'');
    check.type='checkbox';check.checked=visible===items.length;
    check.indeterminate=visible>0&&!check.checked;
    check.setAttribute('aria-label','Visibility of '+name);
    check.onchange=()=>viewer.setVisible(items.map(i=>i.id),check.checked);
    button.title=group?name:p.id;
    button.onclick=()=>group?check.click():viewer.select(p.id);
    line.append(check,button);rows.append(line);
  }
  for(const [name,items] of groups){
    row(items,name+' · '+items.length,true);
    for(const p of items)row([p],p.name,false);
  }
  list.replaceChildren(rows);
  const card=$('#card'),p=current;
  card.replaceChildren();
  $('#actions').hidden=!p;
  if(!p){card.append(el('small','Select a part to inspect its dimensions and metadata.'));return}
  card.append(el('strong',p.name),el('small','ID · '+p.id));
  if(p.partNumber||p.manufacturer)card.append(el('p',[p.manufacturer,p.partNumber].filter(Boolean).join(' / ')));
  if(p.description)card.append(el('p',p.description));
  card.append(el('small',p.dimensions.map(x=>+x.toPrecision(5)).join(' × ')+' · source units'),
    el('small',p.triangles.toLocaleString()+' triangles'));
  if(p.url){
    const a=el('a','Product page ↗');a.href=p.url;a.target='_blank';a.rel='noopener noreferrer';card.append(a);
  }
  $('#isolate').textContent=p.isolated?'Exit solo':'Isolate';
  $('#hide').textContent=p.visible?'Hide':'Show';
}
function busy(value){
  for(const node of document.querySelectorAll('button,select,input'))node.disabled=value;
}
function resetPanel(name){
  $('#filename').textContent=name;
  $('#explode').value=0;
  $('#search').value='';
  statusLine.textContent='';
}
function catalog(data){
  const report=viewer.setMetadata(data);
  statusLine.textContent=report.matched+' metadata matches'+(report.unmatched.length?' · Unknown IDs: '+report.unmatched.join(', '):'');
}
async function load(file,json,sample=false){
  if(!file){if(json)catalog(await json.text());return}
  const metadata=json?JSON.parse(await json.text()):null;
  busy(true);
  try{
    const input=await file.arrayBuffer();
    viewer?.dispose();viewer=null;
    resetPanel(file.name);statusLine.textContent='Loading…';
    viewer=await WebEngine3D.mount(canvas,input,file.name,{onInfo,onChange:refresh,
      splitLimit:Number($('#limit').value),onProgress:text=>statusLine.textContent=text});
    statusLine.textContent='';
    refresh();
    if(metadata!==null)catalog(metadata);
    if(sample){
      viewer.setVisible(['Front','Back'],false);
      viewer.select('Inner');
    }
    refresh();
    if(info.notice)statusLine.textContent+=' · '+info.notice;
  }finally{busy(false)}
}
async function sample(){
  const [obj,json]=await Promise.all(['bearing.obj','bearing.json'].map(async name=>{
    const r=await fetch('examples/'+name);
    if(!r.ok)throw Error('Missing example '+name);
    return new File([await r.blob()],name);
  }));
  await load(obj,json,true);
}
async function attempt(fn){
  if(generation)return;
  generation++;
  try{await fn()}catch(err){
    if(!viewer)show();
    statusLine.textContent=err.message;
  }finally{generation--;busy(false)}
}
$('#sample').onclick=()=>attempt(sample);
$('#open').onclick=()=>$('#model').click();
$('#load').onclick=()=>$('#json').click();
for(const picker of [$('#model'),$('#json')])picker.onchange=()=>{
  const files=[...picker.files];picker.value='';
  attempt(async()=>{
    const models=files.filter(f=>!/\.json$/i.test(f.name)),json=files.filter(f=>/\.json$/i.test(f.name));
    if(models.length>1||json.length>1)throw Error('Choose one model and optionally one JSON file');
    await load(models[0],json[0]);
  });
};
$('#save').onclick=()=>{
  const a=el('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(viewer.exportMetadata(),null,2)],{type:'application/json'}));
  a.download=$('#filename').textContent.replace(/\.[^.]+$/,'')+'.json';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};
$('#search').oninput=refresh;
$('#focus').onclick=()=>viewer.focus(current.id);
$('#hide').onclick=()=>viewer.setVisible(current.id,!current.visible);
$('#isolate').onclick=()=>viewer.isolate(current.isolated?null:current.id);
$('#all').onclick=()=>viewer.showAll();
$('#explode').oninput=e=>viewer.explode(+e.target.value);
$('#reset').onclick=()=>viewer.reset();
for(const [id,view] of [['topView','top'],['front','front'],['right','right']])$('#'+id).onclick=()=>viewer.setView(view);
function show(){
  viewer?.dispose();
  resetPanel('Benchmark ring');
  viewer=WebEngine3D.createRenderer(canvas,ring(+$('#size').value),{onInfo,onChange:refresh},'Demo');
  refresh();
}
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
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
async function benchmark() {
  busy(true);
  try {
    show();busy(true);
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
    statusLine.textContent = $('#stats').textContent+' · '+canvas.width+'×'+canvas.height+' · '+fps.toFixed(1)+' fps · p50 '+times[24].toFixed(1)+' ms · p95 '+times[47].toFixed(1)+' ms';
    return statusLine.textContent;
  } finally { busy(false); }
}
$('#run').onclick=()=>attempt(benchmark);
busy(true);
attempt(sample);
