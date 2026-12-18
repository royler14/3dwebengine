'use strict';
const HEADER_BYTES=84,TRIANGLE_BYTES=50;
function header(count,solid=false){const b=Buffer.alloc(HEADER_BYTES);b.write(solid?'solid binary STL':'3D Web Engine generated test model');b.writeUInt32LE(count,80);return b;}
function triangle({normal=[0,0,0],vertices=[0,0,0,2,0,0,0,3,1],attribute=0}={}){
  const b=Buffer.alloc(TRIANGLE_BYTES);[...normal,...vertices].forEach((v,i)=>b.writeFloatLE(v,i*4));b.writeUInt16LE(attribute,48);return b;
}
function binary(count=1,options={}){return Buffer.concat([header(count,options.solid),...Array.from({length:count},()=>triangle(options))]);}
function source(bytes){return{buffer:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),name:'test.stl'};}
// Generate a large file on demand. The fixture itself never occupies 300 MB.
function stream(count,{chunkSize=819200,solid=true}={}){
  if(count>1_000_000){
    let sentHeader=false,index=0;const columns=2048,rows=Math.ceil(count/2/columns);
    return new ReadableStream({pull(controller){
      if(!sentHeader){sentHeader=true;controller.enqueue(header(count,solid));return;}
      if(index===count){controller.close();return;}
      const batch=Math.min(16384,count-index),bytes=Buffer.alloc(batch*50);
      for(let t=0;t<batch;t++,index++){
        const cell=Math.floor(index/2),x=cell%columns,y=Math.floor(cell/columns);
        const corners=index%2?[[x+1,y],[x+1,y+1],[x,y+1]]:[[x,y],[x+1,y],[x,y+1]];
        for(let v=0;v<3;v++){const o=t*50+12+v*12;bytes.writeFloatLE(corners[v][0]*2/columns,o);bytes.writeFloatLE(corners[v][1]*3/rows,o+4);bytes.writeFloatLE(corners[v][1]/rows,o+8);}
      }
      controller.enqueue(bytes);
    }});
  }
  const h=header(count,solid),tri=triangle(),total=84+count*50;let offset=0;
  const pattern=Buffer.alloc(Math.ceil(chunkSize/50)*50+50);for(let i=0;i<pattern.length;i+=50)tri.copy(pattern,i);
  return new ReadableStream({pull(controller){
    if(offset===total){controller.close();return;}
    const size=Math.min(chunkSize,total-offset),chunk=new Uint8Array(size);let written=0;
    if(offset<84){written=Math.min(size,84-offset);chunk.set(h.subarray(offset,offset+written));}
    if(written<size){const phase=(offset+written-84)%50;chunk.set(pattern.subarray(phase,phase+size-written),written);}
    offset+=size;controller.enqueue(chunk);
  }});
}
module.exports={header,triangle,binary,source,stream};
