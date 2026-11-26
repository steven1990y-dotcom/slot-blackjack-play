// SHA-256 fallback for local HTTP previews where Web Crypto is unavailable.
const primes=[];
for(let n=2;primes.length<64;n++)if(!primes.some(p=>p*p<=n&&n%p===0))primes.push(n);
const fraction=x=>(x-Math.floor(x))*4294967296>>>0;
const initial=primes.slice(0,8).map(p=>fraction(Math.sqrt(p)));
const constants=primes.map(p=>fraction(Math.cbrt(p)));
const rotate=(x,n)=>(x>>>n)|(x<<(32-n));
export function sha256Fallback(input){
 const length=input.length,buffer=new Uint8Array(Math.ceil((length+9)/64)*64);buffer.set(input);buffer[length]=128;
 const view=new DataView(buffer.buffer);view.setUint32(buffer.length-8,Math.floor(length/536870912));view.setUint32(buffer.length-4,(length*8)>>>0);
 const hash=[...initial],w=new Uint32Array(64);
 for(let offset=0;offset<buffer.length;offset+=64){
  for(let i=0;i<16;i++)w[i]=view.getUint32(offset+i*4);
  for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=(w[i-16]+(rotate(x,7)^rotate(x,18)^(x>>>3))+w[i-7]+(rotate(y,17)^rotate(y,19)^(y>>>10)))>>>0;}
  let [a,b,c,d,e,f,g,h]=hash;
  for(let i=0;i<64;i++){const t1=(h+(rotate(e,6)^rotate(e,11)^rotate(e,25))+((e&f)^(~e&g))+constants[i]+w[i])>>>0,t2=((rotate(a,2)^rotate(a,13)^rotate(a,22))+((a&b)^(a&c)^(b&c)))>>>0;h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}
  [a,b,c,d,e,f,g,h].forEach((x,i)=>hash[i]=(hash[i]+x)>>>0);
 }
 return hash.map(x=>x.toString(16).padStart(8,'0')).join('');
}
export async function sha256Hex(input){if(globalThis.crypto?.subtle){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',input));return [...bytes].map(x=>x.toString(16).padStart(2,'0')).join('');}return sha256Fallback(input);}
