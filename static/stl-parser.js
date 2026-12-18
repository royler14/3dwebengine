/* Streaming STL import, shared by the worker and the no-worker fallback. */
(()=>{
'use strict';
const BLOCK_TRIANGLES=16384, DEFAULT_COLOR=[148,168,224];

async function parse(source,{signal,onProgress=()=>{},maxGeometryBytes=512*1024*1024,maxFileBytes=4*1024*1024*1024}={}){
  let reader,total=0,received=0,lastProgress=0;
  if(source.buffer instanceof ArrayBuffer){
    total=source.buffer.byteLength;
    let consumed=false;
    reader={async read(){if(consumed)return{done:true};consumed=true;return{value:new Uint8Array(source.buffer),done:false}},async cancel(){}};
  }else{
    const response=await fetch(source.url,{signal});
    if(!response.ok)throw new Error(`HTTP ${response.status}: ${source.name||'STL'}`);
    total=Number(response.headers.get('Content-Length'))||Number(source.size)||0;
    if(total>maxFileBytes){await response.body?.cancel();throw new Error('STL: файл превышает бюджет загрузки');}
    if(!response.body)throw new Error('Браузер не поддерживает потоковую загрузку STL');
    reader=response.body.getReader();
  }
  let pending=new Uint8Array(0),offset=0;
  const check=()=>{if(signal?.aborted)throw new DOMException('Просмотр отменён','AbortError')};
  async function read(size){
    check();
    const bytes=new Uint8Array(size);let written=0;
    while(written<size){
      if(offset===pending.length){
        const next=await reader.read();check();
        if(next.done)break;
        pending=next.value;offset=0;received+=pending.length;
        if(received>maxFileBytes)throw new Error('STL: файл превышает бюджет загрузки');
      }
      const take=Math.min(size-written,pending.length-offset);
      bytes.set(pending.subarray(offset,offset+take),written);written+=take;offset+=take;
    }
    return bytes.subarray(0,written);
  }
  const report=(count,expected=0)=>{
    const now=Date.now();if(now-lastProgress<100&&count!==expected)return;lastProgress=now;
    onProgress(expected?`Читаю STL: ${Math.floor(count/expected*100)}% · ${count.toLocaleString('ru-RU')} / ${expected.toLocaleString('ru-RU')} треугольников`:`Читаю STL: ${count.toLocaleString('ru-RU')} треугольников`);
  };
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  let positions,normals,colors=null,count=0,capacity=0;
  function checkBudget(triangles,withColors=false,multiplier=1){
    if(triangles*9*(withColors?6:5)*multiplier>maxGeometryBytes)
      throw new Error(`STL: для ${triangles.toLocaleString('ru-RU')} треугольников нужно больше памяти, чем доступно для просмотра на этом устройстве`);
  }
  function allocate(triangles){
    checkBudget(triangles);capacity=triangles;
    positions=new Float32Array(triangles*9);normals=new Int8Array(triangles*9);
  }
  function addTriangle(vertices,nx,ny,nz,color=null){
    const base=count*9;
    for(let i=0;i<9;i++){
      const v=vertices[i];if(!Number.isFinite(v)||Math.abs(v)>3.402823466e38)throw new Error(`STL: неверная координата в треугольнике ${count+1}`);
      positions[base+i]=v;const axis=i%3;
      if(v<min[axis])min[axis]=v;if(v>max[axis])max[axis]=v;
    }
    let length=Math.hypot(nx,ny,nz);
    if(!Number.isFinite(length)||length<1e-12){
      const ux=vertices[3]-vertices[0],uy=vertices[4]-vertices[1],uz=vertices[5]-vertices[2];
      const vx=vertices[6]-vertices[0],vy=vertices[7]-vertices[1],vz=vertices[8]-vertices[2];
      nx=uy*vz-uz*vy;ny=uz*vx-ux*vz;nz=ux*vy-uy*vx;length=Math.hypot(nx,ny,nz);
    }
    if(!length){nx=0;ny=0;nz=1;length=1;}
    nx=Math.round(nx/length*127);ny=Math.round(ny/length*127);nz=Math.round(nz/length*127);
    for(let i=0;i<9;i+=3){normals[base+i]=nx;normals[base+i+1]=ny;normals[base+i+2]=nz;}
    if(color&&!colors){
      checkBudget(capacity,true);colors=new Uint8Array(capacity*9);
      for(let i=0;i<base;i+=3)colors.set(DEFAULT_COLOR,i);
    }
    if(colors)for(let i=0;i<9;i+=3)colors.set(color||DEFAULT_COLOR,base+i);
    count++;
  }
  try{
    const header=await read(84),view=new DataView(header.buffer,header.byteOffset,header.byteLength);
    const declared=header.length===84?view.getUint32(80,true):0,expectedBytes=84+declared*50;
    const startsSolid=/^\s*solid(?:\s|$)/i.test(new TextDecoder().decode(header));
    // A binary STL may also start with "solid". Prefer its exact length when known.
    const binary=header.length===84&&(!startsSolid||(declared>0&&total===expectedBytes)||header.includes(0));
    if(binary){
      if(!declared)throw new Error('STL: нет треугольников');
      if(total&&expectedBytes>total)throw new Error('STL: файл обрезан — размер не соответствует числу треугольников');
      if(expectedBytes>maxFileBytes)throw new Error('STL: файл превышает бюджет загрузки');
      allocate(declared);
      let magics=null;
      for(let i=0;i<=70;i++)if(header[i]===67&&header[i+1]===79&&header[i+2]===76&&header[i+3]===79&&header[i+4]===82&&header[i+5]===61){magics=[header[i+6],header[i+7],header[i+8]];break;}
      const vertices=new Float64Array(9);
      while(count<declared){
        const triangles=Math.min(BLOCK_TRIANGLES,declared-count),bytes=await read(triangles*50);
        if(bytes.length!==triangles*50)throw new Error('STL: файл обрезан при чтении треугольников');
        const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        for(let o=0;o<bytes.length;o+=50){
          for(let j=0;j<9;j++)vertices[j]=dv.getFloat32(o+12+j*4,true);
          const attr=dv.getUint16(o+48,true);let color=null;
          if(magics)color=attr&0x8000?magics:[Math.round((attr&31)*255/31),Math.round(((attr>>5)&31)*255/31),Math.round(((attr>>10)&31)*255/31)];
          else if(attr&0x8000)color=[Math.round(((attr>>10)&31)*255/31),Math.round(((attr>>5)&31)*255/31),Math.round((attr&31)*255/31)];
          addTriangle(vertices,dv.getFloat32(o,true),dv.getFloat32(o+4,true),dv.getFloat32(o+8,true),color);
        }
        report(count,declared);
      }
    }else{
      // Keep only a small text window and typed geometry blocks for ASCII STL.
      const chunks=[],decoder=new TextDecoder(),vertices=new Float64Array(9);
      let line='',vertexCount=0,nx=0,ny=0,nz=0,allCount=0,facet=false;
      allocate(Math.min(BLOCK_TRIANGLES,Math.floor(maxGeometryBytes/90)));
      if(!capacity)throw new Error('STL: недостаточно памяти для геометрии');
      function consumeLine(raw){
        const text=raw.trim();if(!text)return;
        const parts=text.split(/\s+/),key=parts[0].toLowerCase();
        if(key==='facet'){
          if(facet)throw new Error('STL: незавершённая грань');
          facet=true;vertexCount=0;nx=+parts[2];ny=+parts[3];nz=+parts[4];
        }else if(key==='vertex'){
          if(!facet||vertexCount>=3||parts.length!==4)throw new Error('STL: неверная ASCII грань');
          vertices.set([+parts[1],+parts[2],+parts[3]],vertexCount++*3);
        }else if(key==='endfacet'){
          if(!facet||vertexCount!==3)throw new Error('STL: неполная ASCII грань');
          if(count===capacity){chunks.push({positions,normals});allocate(capacity);count=0;}
          checkBudget(allCount+1,false,2);addTriangle(vertices,nx,ny,nz);allCount++;facet=false;
        }
      }
      function consume(text,final=false){
        line+=text;let start=0,match;const newline=/[\r\n]/g;
        while((match=newline.exec(line))!==null){consumeLine(line.slice(start,match.index));start=match.index+1;}
        line=line.slice(start);if(line.length>65536)throw new Error('STL: слишком длинная строка ASCII');
        if(final&&line){consumeLine(line);line='';}
      }
      consume(decoder.decode(header,{stream:true}));
      while(true){const bytes=await read(256*1024);if(!bytes.length)break;consume(decoder.decode(bytes,{stream:true}));report(allCount);}
      consume(decoder.decode(),true);
      if(facet)throw new Error('STL: файл обрезан внутри ASCII грани');
      if(!allCount)throw new Error('STL: не нашёл треугольную геометрию');
      chunks.push({positions:positions.subarray(0,count*9),normals:normals.subarray(0,count*9)});
      allocate(allCount);let dest=0;
      for(let i=0;i<chunks.length;i++){const chunk=chunks[i];positions.set(chunk.positions,dest);normals.set(chunk.normals,dest);dest+=chunk.positions.length;chunks[i]=null;}
      count=allCount;
    }
    onProgress('Подготавливаю модель к показу…');
    const dimensions=max.map((v,i)=>v-min[i]),span=Math.max(...dimensions)||1,scale=1.75/span,center=min.map((v,i)=>v/2+max[i]/2);
    for(let i=0;i<positions.length;i+=3){positions[i]=(positions[i]-center[0])*scale;positions[i+1]=(positions[i+1]-center[1])*scale;positions[i+2]=(positions[i+2]-center[2])*scale;}
    return{positions,normals,colors,hasColors:!!colors,normalized:true,dimensions,triangles:count,bytesRead:received,engine:'STL streaming worker'};
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock?.();}
}
globalThis.WebEngineSTL={parse};
})();
