'use strict';
const assert=require('node:assert/strict');
const fixture=require('./stl-fixtures.cjs');
require('../static/stl-parser.js');
(async()=>{
  const triangles=6_291_456,bytes=84+triangles*50;
  globalThis.fetch=async()=>new Response(fixture.stream(triangles),{headers:{'Content-Length':String(bytes)}});
  const start=performance.now();
  const g=await WebEngineSTL.parse({url:'/generated-300MiB.stl'});
  assert.equal(g.triangles,triangles);assert.equal(g.bytesRead,bytes);assert.equal(g.colors,null);
  assert.equal(g.positions.byteLength+g.normals.byteLength,triangles*45);
  assert.deepEqual(g.dimensions,[2,3,1]);
  console.log(JSON.stringify({fileMiB:bytes/1024/1024,triangles,geometryMiB:(g.positions.byteLength+g.normals.byteLength)/1024/1024,seconds:+((performance.now()-start)/1000).toFixed(2),rssMiB:Math.round(process.memoryUsage().rss/1024/1024)}));
})().catch(e=>{console.error(e);process.exitCode=1;});
