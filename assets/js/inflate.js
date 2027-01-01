/* Gunzip for browsers without DecompressionStream (Safari before 16.4). Loaded only when needed. */
window.RangerbookInflate = input => {
  'use strict';
  let at=10;
  const flags=input[3];
  if(input[0]!==31 || input[1]!==139 || input[2]!==8) throw new Error('Not gzip data');
  if(flags&4) at+=2+input[at]+input[at+1]*256;
  for(const flag of [8,16]) if(flags&flag) {while(input[at]) at++;at++;}
  if(flags&2) at+=2;
  // The last four bytes hold the original length.
  const end=input.length-4,length=(input[end]|input[end+1]<<8|input[end+2]<<16|input[end+3]<<24)>>>0;
  const output=new Uint8Array(length);
  let out=0,hold=0,have=0;
  const bits=count=>{
    while(have<count) {hold|=input[at++]<<have;have+=8;}
    const value=hold&((1<<count)-1);hold>>>=count;have-=count;return value;
  };
  // Canonical Huffman code: how many codes of each length, and the symbols in order.
  const table=lengths=>{
    const count=new Uint16Array(16),offset=new Uint16Array(16),symbols=new Uint16Array(lengths.length);
    for(const size of lengths) count[size]++;
    count[0]=0;
    for(let i=1;i<16;i++) offset[i]=offset[i-1]+count[i-1];
    lengths.forEach((size,symbol)=>{if(size) symbols[offset[size]++]=symbol;});
    return {count,symbols};
  };
  const symbol=({count,symbols})=>{
    let code=0,first=0,index=0;
    for(let size=1;size<16;size++) {
      code|=bits(1);
      const amount=count[size];
      if(code-amount<first) return symbols[index+code-first];
      index+=amount;first=(first+amount)<<1;code<<=1;
    }
    throw new Error('Damaged gzip data');
  };
  const lengthBase=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
  const lengthBits=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  const distanceBase=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  const distanceBits=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  const order=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
  for(let last=0;!last;) {
    last=bits(1);
    const type=bits(2);
    if(type===0) {
      hold=have=0;
      const size=input[at]|input[at+1]<<8;at+=4;
      output.set(input.subarray(at,at+size),out);at+=size;out+=size;
      continue;
    }
    if(type===3) throw new Error('Damaged gzip data');
    let literals,distances;
    if(type===1) {
      literals=table(Array.from({length:288},(_,i)=>i<144?8:i<256?9:i<280?7:8));distances=table(Array(30).fill(5));
    } else {
      const literalCount=bits(5)+257,distanceCount=bits(5)+1,codeCount=bits(4)+4,sizes=Array(19).fill(0),lengths=[];
      for(let i=0;i<codeCount;i++) sizes[order[i]]=bits(3);
      const codes=table(sizes);
      while(lengths.length<literalCount+distanceCount) {
        const value=symbol(codes);
        if(value<16) {lengths.push(value);continue;}
        const previous=value===16?lengths[lengths.length-1]:0,times=value===16?3+bits(2):value===17?3+bits(3):11+bits(7);
        for(let i=0;i<times;i++) lengths.push(previous);
      }
      literals=table(lengths.slice(0,literalCount));distances=table(lengths.slice(literalCount));
    }
    for(;;) {
      const value=symbol(literals);
      if(value===256) break;
      if(value<256) {output[out++]=value;continue;}
      const size=lengthBase[value-257]+bits(lengthBits[value-257]),code=symbol(distances);
      const distance=distanceBase[code]+bits(distanceBits[code]);
      for(let i=0;i<size;i++,out++) output[out]=output[out-distance];
    }
  }
  if(out!==length) throw new Error('Damaged gzip data');
  return output.buffer;
};
