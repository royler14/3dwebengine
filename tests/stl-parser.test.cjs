'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const fixture=require('./stl-fixtures.cjs');
require('../static/stl-parser.js');
const parse=globalThis.WebEngineSTL.parse;

test('binary solid header: full geometry, compact normals, dimensions, no default color buffer',async()=>{
  const g=await parse(fixture.source(fixture.binary(3,{solid:true})));
  assert.equal(g.triangles,3);assert.equal(g.positions.length,27);assert.equal(g.normals.byteLength,27);
  assert.equal(g.colors,null);assert.deepEqual(g.dimensions,[2,3,1]);assert.equal(g.normalized,true);
  assert.ok(Math.abs(g.positions[0]+2/3*1.75/2)<1e-6);
  assert.ok(g.normals[2]>100);assert.ok(g.normals[1]<0);
});
test('stream boundaries may split the header, floats and triangle records',async()=>{
  for(const chunkSize of [1,17,49,83,127]){
    const fetch=globalThis.fetch;globalThis.fetch=async()=>new Response(fixture.stream(4,{chunkSize}),{headers:{'Content-Length':'284'}});
    try{const g=await parse({url:'/test.stl'});assert.equal(g.triangles,4);assert.deepEqual(g.dimensions,[2,3,1]);}finally{globalThis.fetch=fetch;}
  }
});
test('colored binary STL: VisCAM face color and Magics default color',async()=>{
  const visc=await parse(fixture.source(fixture.binary(1,{attribute:0xfc00})));
  assert.deepEqual([...visc.colors.slice(0,3)],[255,0,0]);
  const bytes=fixture.binary(1,{attribute:0x8000});bytes.write('COLOR=',0);Buffer.from([11,22,33,255]).copy(bytes,6);
  const magics=await parse(fixture.source(bytes));assert.deepEqual([...magics.colors.slice(0,3)],[11,22,33]);
});
test('malformed and over-budget STL fail before expanding geometry',async()=>{
  await assert.rejects(parse(fixture.source(fixture.binary(2)),{maxGeometryBytes:89}),/памяти/);
  const short=fixture.binary(1).subarray(0,120);await assert.rejects(parse(fixture.source(short)),/обрезан/);
  await assert.rejects(parse(fixture.source(fixture.binary(1,{vertices:[NaN,0,0,1,0,0,0,1,0]}))),/координата/);
  await assert.rejects(parse(fixture.source(fixture.header(0))),/нет треугольников/);
});
const ascii='solid example\nfacet normal 0 0 0\nouter loop\nvertex 0 0 0\nvertex 2 0 0\nvertex 0 3 1\nendloop\nendfacet\nendsolid example';
test('ASCII STL across chunks preserves triangles and rejects incomplete facets',async()=>{
  const bytes=Buffer.from(ascii),fetch=globalThis.fetch;
  globalThis.fetch=async()=>new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=11)c.enqueue(bytes.subarray(i,i+11));c.close();}}));
  try{const g=await parse({url:'/ascii.stl'});assert.equal(g.triangles,1);assert.deepEqual(g.dimensions,[2,3,1]);}finally{globalThis.fetch=fetch;}
  await assert.rejects(parse(fixture.source(Buffer.from(ascii.replace('endfacet','')))),/обрезан/);
  assert.equal((await parse(fixture.source(Buffer.from(ascii.replaceAll('\n','\r'))))).triangles,1);
});
test('ASCII geometry crossing a typed block preserves all triangles',async()=>{
  const facet=ascii.slice(ascii.indexOf('facet'),ascii.indexOf('endsolid'));
  const g=await parse(fixture.source(Buffer.from(`solid big\n${facet.repeat(16385)}endsolid big`)));
  assert.equal(g.triangles,16385);assert.equal(g.positions.length,16385*9);
  assert.deepEqual([...g.positions.slice(0,9)],[...g.positions.slice(-9)]);
});
test('abort cancels the source stream',async()=>{
  const abort=new AbortController(),fetch=globalThis.fetch;let cancelled=false;
  globalThis.fetch=async()=>new Response(new ReadableStream({pull(c){c.enqueue(fixture.header(1));abort.abort();},cancel(){cancelled=true;}}));
  try{await assert.rejects(parse({url:'/cancel.stl'},{signal:abort.signal}),{name:'AbortError'});assert.equal(cancelled,true);}finally{globalThis.fetch=fetch;}
});
test('STL worker bypasses Assimp and transfers compact geometry; OBJ fallback still works',async()=>{
  const messages=[],imports=[];
  const context=vm.createContext({ArrayBuffer,Float32Array,Int8Array,Uint8Array,TextDecoder,TextEncoder,DataView,console,WebEngineSTL,Set,Map});
  context.self=context;context.postMessage=(m,transfers)=>messages.push({m,transfers});
  context.importScripts=url=>{imports.push(url);if(url.includes('assimpjs'))throw Error('Unavailable in test');};
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../static/model-worker.js'),'utf8'),context);
  await context.onmessage({data:{type:'parse',files:[fixture.source(fixture.binary(2))]}});
  const done=messages.find(x=>x.m.type==='done');assert.ok(done);assert.equal(done.m.triangles,2);assert.equal(done.m.normalType,'int8');assert.equal(done.m.normalized,true);
  assert.equal(done.transfers.length,2);assert.equal(imports.some(x=>x.includes('assimpjs')),false);
  messages.length=0;
  await context.onmessage({data:{type:'parse',files:[{...fixture.source(Buffer.from('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3')),name:'test.obj'}]}});
  assert.equal(messages.find(x=>x.m.type==='done')?.m.triangles,1);
});
