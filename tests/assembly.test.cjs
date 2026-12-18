'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
require('../static/stl-parser.js');
const root=path.join(__dirname,'..');
const messages=[];
const ctx=vm.createContext({ArrayBuffer,Float32Array,Int8Array,Uint8Array,TextDecoder,TextEncoder,
  DataView,console,WebEngineSTL,Set,Map,atob,importScripts(){},postMessage:m=>messages.push(m)});
ctx.self=ctx;
vm.runInContext(fs.readFileSync(path.join(root,'static/model-worker.js'),'utf8'),ctx);
async function parse(name,text,splitLimit){
  messages.length=0;
  await ctx.onmessage({data:{type:'parse',files:[{name,buffer:new TextEncoder().encode(text).buffer}],splitLimit}});
  const m=messages.at(-1);
  assert.equal(m.type,'done',m.message);
  return m;
}
test('example matches sidecar exactly and covers every triangle',async()=>{
  const m=await parse('bearing.obj',fs.readFileSync(path.join(root,'examples/bearing.obj'),'utf8'));
  const keys=Object.keys(JSON.parse(fs.readFileSync(path.join(root,'examples/bearing.json'))));
  assert.deepEqual(Array.from(m.parts,p=>p.id),keys);
  assert.equal(keys.length,14);
  assert.equal(m.parts.reduce((n,p)=>n+p.count,0),3*m.triangles);
});
test('OBJ groups under one object, duplicate IDs and negative indices',async()=>{
  const m=await parse('parts.obj','o Base\nv 0 0 0\nv 1 0 0\nv 0 1 0\ng Bolt\nf 1 2 3\ng Bolt\nf -3 -2 -1');
  assert.deepEqual(Array.from(m.parts,p=>p.id),['Bolt','Bolt#2']);
  assert.equal(m.parts[1].group,'Base');
  assert.equal(m.parts[1].first,3);
});
test('all glTF instances and primitives, hierarchy, TRS, matrix and extras',async()=>{
  const raw=Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,0]).buffer);
  const prim={attributes:{POSITION:0}};
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{name:'Frame',translation:[1,0,0],children:[1,2]},
      {mesh:0,name:'Pin',translation:[2,0,0],scale:[2,1,1],extras:{partNumber:'A1'}},
      {mesh:0,name:'Pin',matrix:[1,0,0,0,0,1,0,0,0,0,1,0,3,4,0,1]}],
    meshes:[{primitives:[prim,prim]}],buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+raw.toString('base64')}],
    bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}]};
  const m=await parse('parts.gltf',JSON.stringify(doc)),p=new Float32Array(m.positions);
  assert.equal(m.triangles,4);
  assert.equal(m.parts[1].id,'Pin#2');
  assert.equal(m.parts[0].metadata.partNumber,'A1');
  assert.equal(m.parts[0].group,'Frame');
  assert.deepEqual([p[0],p[3],p[18],p[19]],[3,5,4,4]);
});
test('disconnected STL, shared vertex and split budget',async()=>{
  function face(x){return 'facet normal 0 0 1\nouter loop\nvertex '+x+' 0 0\nvertex '+(x+1)+' 0 0\nvertex '+x+' 1 0\nendloop\nendfacet\n'}
  const src='solid demo\n'+face(0)+face(5)+face(1)+'endsolid demo\n';
  const m=await parse('parts.stl',src);
  assert.deepEqual(Array.from(m.parts,p=>p.count),[6,3]);
  const pos=new Float32Array(m.positions);
  assert.ok(pos[9]<pos[18]);
  assert.match((await parse('parts.stl',src,2)).notice,/skipped/);
  assert.equal((await parse('parts.stl',src,0)).parts,undefined);
});
test('Assimp and OCCT adapters retain mesh boundaries without vendor binaries',()=>{
  const vertices=[0,0,0,1,0,0,0,1,0];
  const mesh={vertices,faces:[[0,1,2]]};
  const assimp=ctx.sceneGeometry({meshes:[mesh],rootnode:{children:[{name:'a',meshes:[0]},{name:'b',meshes:[0]}]}});
  assert.deepEqual(Array.from(assimp.parts,p=>p.id),['a','b']);
  const obj={name:'Plate',attributes:{position:{array:vertices}}};
  assert.equal(ctx.occtMeshToGeometry({success:true,meshes:[obj,obj]}).parts[1].id,'Plate#2');
});
