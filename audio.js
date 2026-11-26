// Locally synthesized, short, low-volume cues; no audio downloads or autoplay.
let context,master,muted=false;
const timers=new Set(),cheerSources=new Set();
try{muted=localStorage.getItem('slot-muted')==='true';}catch{}
export function isMuted(){return muted;}
export function unlockAudio(){
 if(muted)return;
 try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;if(!context){context=new Audio();master=context.createGain();master.gain.value=.18;master.connect(context.destination);}if(context.state!=='running')context.resume().catch(()=>{});}catch{}
}
export function toggleAudio(){muted=!muted;try{localStorage.setItem('slot-muted',String(muted));}catch{}if(master)master.gain.setValueAtTime(muted?0:.18,context.currentTime);if(muted){timers.forEach(clearTimeout);timers.clear();stopCheer();}else unlockAudio();return muted;}
function tone(hz,start,duration,volume=.2){const osc=context.createOscillator(),gain=context.createGain();osc.type='sine';osc.frequency.value=hz;gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(volume,start+.008);gain.gain.exponentialRampToValueAtTime(.001,start+duration);osc.connect(gain);gain.connect(master);osc.start(start);osc.stop(start+duration+.01);osc.onended=()=>{osc.disconnect();gain.disconnect();};}
function cardSound(at){const length=Math.floor(context.sampleRate*.065),buffer=context.createBuffer(1,length,context.sampleRate),data=buffer.getChannelData(0);for(let i=0;i<length;i++)data[i]=(Math.random()*2-1)*Math.pow(1-i/length,2);const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();source.buffer=buffer;filter.type='bandpass';filter.frequency.value=1800;gain.gain.value=.35;source.connect(filter);filter.connect(gain);gain.connect(master);source.start(at);source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};tone(310,at,.055,.08);}
export function playSound(type,delay=0){if(muted||!context)return;const timer=setTimeout(()=>{timers.delete(timer);if(muted||context.state!=='running'||document.hidden)return;const now=context.currentTime+.01;if(type==='win'){cheer(now);[523.25,659.25,783.99].forEach((hz,i)=>tone(hz,now+i*.09,.32,.17));}else{const count=type==='deal'?4:1;for(let i=0;i<count;i++)cardSound(now+i*.11);}},delay);timers.add(timer);}

// A compact synthesized crowd cheer: rising vowel voices with scattered handclaps.
function stopCheer(){for(const source of cheerSources){try{source.stop();}catch{}}cheerSources.clear();}
function track(source,nodes){cheerSources.add(source);source.onended=()=>{cheerSources.delete(source);source.disconnect();nodes.forEach(n=>n.disconnect());};}
function cheer(at){
 stopCheer();
 for(let i=0;i<5;i++){
  const start=at+i*.045,duration=1.25+Math.random()*.2,osc=context.createOscillator(),filter=context.createBiquadFilter(),gain=context.createGain();
  osc.type='sawtooth';const pitch=145+i*33;osc.frequency.setValueAtTime(pitch,start);osc.frequency.exponentialRampToValueAtTime(pitch*1.48,start+.25);osc.frequency.exponentialRampToValueAtTime(pitch*1.15,start+duration);
  filter.type='bandpass';filter.Q.value=1.8;filter.frequency.setValueAtTime(550+i*70,start);filter.frequency.linearRampToValueAtTime(1050+i*60,start+.3);filter.frequency.linearRampToValueAtTime(650+i*50,start+duration);
  gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(.075,start+.14);gain.gain.setValueAtTime(.06,start+.5);gain.gain.exponentialRampToValueAtTime(.001,start+duration);
  osc.connect(filter);filter.connect(gain);gain.connect(master);track(osc,[filter,gain]);osc.start(start);osc.stop(start+duration+.02);
 }
 const buffer=context.createBuffer(1,Math.floor(context.sampleRate*.09),context.sampleRate),data=buffer.getChannelData(0);
 for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*Math.exp(-i/data.length*6);
 for(let i=0;i<20;i++){
  const start=at+.1+i*.075+Math.random()*.04,source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
  source.buffer=buffer;source.playbackRate.value=.8+Math.random()*.5;filter.type='highpass';filter.frequency.value=900;
  gain.gain.value=(.16+Math.random()*.16)*(1-i/26);source.connect(filter);filter.connect(gain);gain.connect(master);track(source,[filter,gain]);source.start(start);
 }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopCheer();timers.forEach(clearTimeout);timers.clear();}});
