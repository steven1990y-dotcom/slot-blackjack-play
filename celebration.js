// One bounded, frame-rate-independent celebration per newly won round.
let timer,layer,frame,accent;
export function clearCelebration(){
 clearTimeout(timer);cancelAnimationFrame(frame);accent?.cancel();accent=null;layer?.remove();layer=null;
}
export function celebrateWin(delay=0){
 clearCelebration();
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 timer=setTimeout(()=>{
  const felt=document.querySelector('#felt');
  if(document.hidden||!felt||felt.dataset.outcome!=='win'||document.querySelector('#play-view')?.hidden||document.querySelector('dialog[open]'))return;
  const width=felt.clientWidth,height=felt.clientHeight;
  layer=document.createElement('canvas');layer.className='win-celebration';layer.setAttribute('aria-hidden','true');felt.append(layer);
  const context=layer.getContext('2d');if(!context){clearCelebration();return;}
  const dpr=Math.min(devicePixelRatio||1,2);layer.width=Math.round(width*dpr);layer.height=Math.round(height*dpr);context.scale(dpr,dpr);
  const colors=['#f8e6ac','#e8c77a','#d4af37','#fff7de','#bb8736','#dfb666'];
  const count=width<600?88:140;
  const particles=Array.from({length:count},(_,i)=>{
   const side=i%2===0?1:-1;
   return {x:side===1?width*.04:width*.96,y:height*.79,
    vx:side*(width*(.16+Math.random()*.5)),vy:-height*(.85+Math.random()*.6),
    age:0,delay:i<count*.72?Math.random()*.13:.22+Math.random()*.14,
    size:3+Math.random()*3,shape:i%6,rotation:Math.random()*6.28,
    drag:1.1+Math.random()*.7,fall:110+Math.random()*70,sway:8+Math.random()*12,
    spin:(Math.random()-.5)*12,phase:Math.random()*6.28,color:colors[i%colors.length]};
  });
  const amount=felt.querySelector('.result-amount');
  accent=amount?.animate([{transform:'scale(.92)',filter:'brightness(1)'},{offset:.24,transform:'scale(1.14)',filter:'brightness(1.55)'},{transform:'scale(1)',filter:'brightness(1)'}],{duration:680,easing:'cubic-bezier(.16,1,.3,1)'});
  let start,last;
  function draw(now){
   if(!layer)return;
   if(document.hidden||document.querySelector('#play-view')?.hidden||felt.dataset.outcome!=='win'||document.querySelector('dialog[open]')){clearCelebration();return;}
   start??=now;last??=now;const elapsed=(now-start)/1000,dt=Math.min((now-last)/1000,.04);last=now;
   context.clearRect(0,0,width,height);
   for(const p of particles){
    if(elapsed<p.delay)continue;
    p.age+=dt;p.vx*=Math.exp(-p.drag*dt);
    // Gravity slows the launch, then air resistance caps each strip's falling speed.
    p.vy=Math.min(p.fall,p.vy+height*1.2*dt);
    p.x+=p.vx*dt;p.y+=p.vy*dt;p.rotation+=p.spin*Math.exp(-p.age*1.3)*dt;
    const flutter=Math.sin(p.age*2.8+p.phase),alpha=Math.min(1,p.age*12)*Math.max(0,Math.min(1,(3.2-elapsed)/.65));
    context.save();context.globalAlpha=alpha;context.translate(p.x+flutter*p.sway,p.y);context.rotate(p.rotation+flutter*.28);context.scale(.2+.8*Math.abs(Math.cos(p.age*3+p.phase)),1);context.fillStyle=p.color;
    if(p.shape===0){context.beginPath();context.arc(0,0,p.size*.58,0,Math.PI*2);context.fill();}
    else if(p.shape<=2){
     // Curved paper ribbon with a narrow, changing silhouette as it tumbles.
     const bend=flutter*p.size*1.4,length=p.size*5;
     context.beginPath();context.moveTo(-p.size*.3,-length*.5);
     context.bezierCurveTo(bend-p.size*.3,-length*.15,-bend-p.size*.3,length*.15,-p.size*.3,length*.5);
     context.lineTo(p.size*.3,length*.5);
     context.bezierCurveTo(-bend+p.size*.3,length*.15,bend+p.size*.3,-length*.15,p.size*.3,-length*.5);context.closePath();context.fill();
    }
    else{context.fillRect(-p.size*.5,-p.size*.8,p.size,p.size*1.6);}
    context.restore();
   }
   if(elapsed>=3.2){clearCelebration();return;}
   frame=requestAnimationFrame(draw);
  }
  frame=requestAnimationFrame(draw);
 },delay);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearCelebration();});
window.addEventListener('hashchange',clearCelebration);
window.addEventListener('resize',clearCelebration);
