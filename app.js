import {browserApi} from './browser-game.js';
import {celebrateWin,clearCelebration} from './celebration.js';
import {sha256Hex} from './hash.js';
import {isMuted,unlockAudio,toggleAudio,playSound} from './audio.js';
import {renderVault} from './vault.js';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
let state=null,busy=false,selectedTab='history',selectedRound=null,toastTimer,lastActiveHand=null,lastVisual=null,motionBusy=false,motionTimer,lastMotionDuration=0;
const format=n=>(Number(n)/1000).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:3});
const signed=n=>(n>0?'+':n<0?'−':'')+format(Math.abs(n));
const suits=['spade','heart','diamond','club'], suitNames=['黑桃','红桃','方片','梅花'], ranks=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const icon=name=>`<svg class="icon"><use href="#${name}"/></svg>`;
const total=cards=>{let n=0,ace=false;for(const c of cards){const r=c%13;n+=r===0?1:Math.min(r+1,10);ace ||= r===0;}return n+(ace&&n+10<=21?10:0);};
const inPlay=()=>state?.hand?.phase===2;
function toast(text){$('#toast').textContent=text;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2800);}
function card(c,i=0,placeholder=false){
  const back=c==null,suit=back?'spade':suits[Math.floor(c/13)],rank=back?'':ranks[c%13];
  const svg=`<svg><use href="#${suit}"/></svg>`;
  return `<div class="card ${placeholder?'placeholder':back?'back':''} ${!back&&[1,2].includes(Math.floor(c/13))?'red':''}" style="--delay:${i*60}ms;--tilt:${i===0?-3:i===1?3:0}deg" role="img" aria-label="${placeholder?'等待发牌':back?'庄家底牌':suitNames[Math.floor(c/13)]+rank}">${back?'':`<div class="corner">${rank}${svg}</div><div class="corner bottom">${rank}${svg}</div>`}<svg class="suit"><use href="#${suit}"/></svg></div>`;
}
function setHTML(el,html){if(el.innerHTML!==html)el.innerHTML=html;}
async function api(path,body){return browserApi(path,body);}
async function perform(path,body){
  if(busy||motionBusy)return;clearCelebration();unlockAudio();let successful=false;busy=true;$('#error').textContent='';renderControls();
  try{state=await api(path,body);successful=true;if(path==='topup')toast('余额已恢复为 1,000 SOL');}
  catch(e){$('#error').textContent=e.message;toast(e.message);}
  finally{busy=false;render();if(successful){if(path==='deal')playSound('deal');else if(path==='act'&&[0,2,3].includes(body.action))playSound('hit');if(['deal','act'].includes(path)&&state.hand?.phase===3){const stake=state.hand.hands.slice(0,state.hand.numHands).reduce((sum,h)=>sum+h.stake,0);if(state.hand.payout>stake){const delay=Math.max(0,lastMotionDuration-360);playSound('win',delay);celebrateWin(delay);}}}}
}
function betUnits(){const text=$('#bet').value.trim();return /^\d+(\.\d{1,2})?$/.test(text)?Math.round(Number(text)*1000):NaN;}
function updateBet(){const n=betUnits();$$('[data-bet]').forEach(b=>b.classList.toggle('selected',Number(b.dataset.bet)*1000===n));}
function renderControls(){
  const playing=inPlay(),locked=busy||motionBusy;document.body.classList.toggle('playing',playing);$('#deal').disabled=locked||!state||playing;
  $('#deal span').textContent=busy?'处理中…':playing?'牌局进行中':state?.hand?'再来一手':'发牌';
  $$('[data-action]').forEach(b=>b.disabled=locked||!state?.legal[Number(b.dataset.action)]);
  $$('[data-bet],[data-mult],#bet,#max-bet').forEach(b=>b.disabled=busy||playing||!state);
  $('#refill').disabled=busy||playing||!state;
  $('#play-status').textContent=motionBusy?'发牌中…':busy?'正在处理本地牌局…':playing?`${state.rescue?'代打模式 · 仅要牌 / 停牌':'轮到你了'}${state.hand.numHands>1?' · 第 '+(state.hand.active+1)+' 手':''}`:state?.hand?'本局已结算，可以继续发牌':'等待发牌';
  updateBet();
}
function render(){
  renderControls();if(!state)return;
  renderVault(state,perform,busy);
  $('#table-vault').textContent=format(state.vault.assets);
  $('#table-maxwin').textContent=format(inPlay()?state.roundMaxWin:state.vault.maxWin);
  $('#bet-help').textContent=`单注 0.01–${format(state.vault.maxBet)} SOL`;
  const h=state.hand,playing=inPlay(),settled=h?.phase===3,stake=h?h.hands.slice(0,h.numHands).reduce((n,x)=>n+x.stake,0):0,net=settled?h.payout-stake:0;
  $('#balance').textContent=$('#top-balance').textContent=format(state.balance);
  $('#stake').textContent=format(stake);$('#net').textContent=signed(net);$('#net').className=net<0?'negative':net>0?'positive':'';
  $('#round').textContent='ROUND #'+String(state.round).padStart(4,'0');
  $('#played').textContent=state.history.length;$('#history-count').textContent=state.history.length;
  $('#winrate').textContent=state.history.length?Math.round(state.history.filter(x=>x.net>0).length/state.history.length*100)+'%':'—';
  const dealer=h?h.dealer.map((c,i)=>card(c,i)).join('')+(playing?card(null,1):''):card(null,0,true)+card(null,1,true);
  setHTML($('#dealer-cards'),dealer);$('#dealer-total').textContent=h?total(h.dealer)+(playing?' + ?':''):'—';
  const hands=h?h.hands.slice(0,h.numHands):[];
  $('#player-hands').className='player-zone'+(hands.length>1?' multi':'');$('#player-hands').dataset.count=hands.length;
  setHTML($('#player-hands'),hands.length?hands.map((x,i)=>`<div class="player-hand ${playing&&h.active===i?'active':''}"><div class="card-row ${x.cards.length>4?'long-hand':''}">${x.cards.map((c,j)=>card(c,j)).join('')}</div><div class="hand-label">${hands.length>1?'手牌 '+(i+1):'你的手牌'} <span class="total">${total(x.cards)>21?'爆牌':total(x.cards)}</span><span class="hand-stake">${format(x.stake)}</span></div></div>`).join(''):`<div class="player-hand"><div class="card-row">${card(null,0,true)+card(null,1,true)}</div><div class="hand-label">你的手牌 <span class="total">—</span></div></div>`);
  const activeKey=playing?`${state.round}:${h.active}`:null;
  if(activeKey!==lastActiveHand&&hands.length>1&&matchMedia('(max-width:760px)').matches){
    requestAnimationFrame(()=>{const rail=$('#player-hands'),active=rail.querySelector('.active');if(active)rail.scrollTo({left:rail.scrollLeft+active.getBoundingClientRect().left-rail.getBoundingClientRect().left-3,behavior:'instant'});});
  }
  lastActiveHand=activeKey;
  const outcome=settled?(net>0?'win':net<0?'loss':'push'):'';
  const natural=settled&&h.numHands===1&&h.hands[0].cards.length===2&&total(h.hands[0].cards)===21;
  $('#felt').dataset.outcome=outcome;
  $('#result').className='result'+(settled?' settled '+outcome:'');
  setHTML($('#result'),settled?`<span class="result-title">${net>0?(natural?'BLACKJACK!':'你赢了'):net<0?'本局未获胜':'平局'}</span><strong class="result-amount">${signed(net)} <small>SOL</small></strong><span class="result-detail">${net===0?'下注已退回':`本局净${net>0?'赢':'亏'} · 共返还 ${format(h.payout)} SOL`}</span>`:!h?'选择下注金额，开始你的第一手':`轮到你了${h.numHands>1?' · 第 '+(h.active+1)+' 手':''}`);
  animateTable(h,settled);
  renderDetails();
}
function animateTable(h,settled){
 lastMotionDuration=0;
 const current={round:state.round,phase:h?.phase,dealer:h?[...h.dealer]:[],hands:h?h.hands.slice(0,h.numHands).map(x=>[...x.cards]):[]};
 const previous=lastVisual;lastVisual=current;
 if(!previous||!h||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const fresh=previous.round!==current.round,split=previous.hands.length!==current.hands.length;
 const arrivals=[];
 $$('#dealer-cards .card').forEach((el,i)=>{if(fresh||(i>=previous.dealer.length&&i<current.dealer.length))arrivals.push({el,order:fresh?i*2+1:i,flip:!fresh&&i===1&&previous.phase===2&&settled});});
 $$('#player-hands .player-hand').forEach((hand,i)=>hand.querySelectorAll('.card').forEach((el,j)=>{if(fresh||(split?!previous.hands.some(cards=>cards.length===current.hands[i].length&&cards.every((c,k)=>c===current.hands[i][k])):j>=(previous.hands[i]?.length||0)))arrivals.push({el,order:fresh?j*2:i+j,flip:false});}));
 let duration=0;
 for(const {el,order,flip} of arrivals){const tilt=el.style.getPropertyValue('--tilt')||'0deg',delay=order*110;duration=Math.max(duration,delay+440);el.animate(flip?[{transform:`perspective(600px) rotateY(90deg) rotate(${tilt})`,filter:'brightness(.5)'},{transform:`perspective(600px) rotateY(0deg) rotate(${tilt})`,filter:'brightness(1)'}]:[{transform:'translate(62px,-75px) rotate(16deg) scale(.86)',opacity:0,filter:'brightness(.65)'},{offset:.8,transform:`translate(-2px,3px) rotate(${tilt}) scale(1.015)`,opacity:1,filter:'brightness(1)'},{transform:`rotate(${tilt})`,opacity:1,filter:'brightness(1)'}],{duration:440,delay,easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards'});}
 if(settled&&(fresh||previous.phase!==3)){$('#result').animate([{opacity:0,transform:'translateY(10px) scale(.94)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:360,delay:duration,easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards'});duration+=360;}
 lastMotionDuration=duration;
 if(duration){motionBusy=true;renderControls();clearTimeout(motionTimer);motionTimer=setTimeout(()=>{motionBusy=false;renderControls();},duration);}
}
function showTab(name,scroll=true){
 const fair=name==='fair';history.replaceState(null,'','#/'+(['funds','rules','fair'].includes(name)?name:'play'));
 document.body.classList.remove('vault-page');document.body.classList.toggle('fair-page',fair);$('#vault-view').hidden=true;$('#fair-view').hidden=!fair;$('#play-view').hidden=fair;
 selectedTab=name;renderDetails();$$('[data-route]').forEach(a=>a.classList.toggle('active',a.dataset.route===(fair?'fair':'play')));
 if(fair)window.scrollTo(0,0);else if(scroll)$('#details').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
}
function renderDetails(){
  $$('[data-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===selectedTab)));
  const el=selectedTab==='fair'?$('#fair-view'):$('#detail-content');if(!state){el.innerHTML='<div class="empty"><p>正在加载本地牌局…</p></div>';return;}
  if(selectedTab==='history'){
    el.innerHTML=state.history.length?`<table class="history-table"><thead><tr><th>牌局</th><th class="desktop-only">时间</th><th>下注</th><th>净赢</th><th>结果</th><th></th></tr></thead><tbody>${state.history.map(r=>`<tr><td>#${String(r.round).padStart(4,'0')}</td><td class="desktop-only">${new Date(r.time).toLocaleTimeString('zh-CN',{hour12:false})}</td><td>${format(r.stake)}</td><td class="${r.net>0?'positive':r.net<0?'negative':''}">${signed(r.net)}</td><td>${r.net>0?'赢':r.net<0?'输':'平局'}</td><td><button data-proof="${r.round}">查看记录</button></td></tr>`).join('')}</tbody></table>`:`<div class="empty">${icon('history')}<p>还没有完成的牌局<br><small>发出第一手牌，你的记录会显示在这里。</small></p></div>`;
    $$('[data-proof]').forEach(b=>b.onclick=()=>{selectedRound=Number(b.dataset.proof);showTab('fair');});
  }else if(selectedTab==='rules'){
    el.innerHTML=`<div class="rules-content rules-guide"><h3>玩法与规则</h3><p class="rules-intro">比庄家更接近 21 点，且不超过 21 点。每手独立比较、分别结算。</p>
<details open><summary>基础玩法与点数</summary><div class="rule-body"><p><b>点数：</b>2–10 按牌面计算，J、Q、K 为 10 点；A 可算 1 或 11 点，自动选择不爆牌的最大点数。</p><ol><li>选择下注金额并发牌，你和庄家各获得两张牌，庄家一张底牌暂不展示。</li><li><b>要牌：</b>再拿一张，可继续要牌；超过 21 点立即爆牌，该手输掉下注。</li><li><b>停牌：</b>保留当前点数，结束该手操作。分牌时依次操作各手。</li><li>玩家操作结束后庄家补牌，再比较点数。</li></ol><p><b>庄家规则：</b>不足 17 点必须要牌，17 点及以上停牌，包括软 17（A 按 11 点计算，例如 A + 6）。庄家先检查底牌是否构成黑杰克；若是，直接结算。</p><p>每张牌独立抽取，相当于无限副牌；不提供投降、保险或边注。</p></div></details>
<details><summary>输赢与赔付 · 黑杰克 3:2</summary><div class="rule-body"><p><b>黑杰克：</b>未分牌的起手两张为 A + 10／J／Q／K。胜过普通 21 点；获胜按 3:2 赔付，即净赢下注的 1.5 倍，另退本金。</p><div class="rule-example">下注 0.01 SOL → 净赢 0.015 SOL<br><strong>共返还 0.025 SOL（含本金）</strong></div><p><b>普通获胜：</b>你未爆牌，且庄家爆牌或你的点数更高，赔 1:1。例如下注 0.01 SOL，净赢 0.01 SOL，共返还 0.02 SOL。</p><p><b>平局：</b>点数相同或双方都是黑杰克，退回该手下注，净赢为 0。<br><b>失败：</b>你先爆牌，或庄家点数更高，输掉该手下注；即使庄家随后爆牌，也不退还已经爆牌的下注。</p><p>要牌后或分牌后得到 21 点均为普通 21 点，不享受 3:2。分牌后的各手结果合计为本局净赢；加倍后按加倍后的下注结算。</p></div></details>
<details><summary>2× 加倍与分牌条件</summary><div class="rule-body"><p><b>加倍：</b>轮到你操作、当前手只有两张牌且余额足够时，可追加与本手相同的下注。只补一张牌，随后自动停牌。例：下注 0.01 SOL，加倍后为 0.02 SOL。已经要过牌不能加倍；分牌后的两张牌可加倍，分 A 除外。</p><p><b>分牌：</b>当前手的两张牌点数相同、余额足够追加同额下注，且总手数少于 4 手时可分。10、J、Q、K 均算 10 点，可互相配对。两张牌拆成两手，分别补牌、操作和结算，最多 4 手。</p><p><b>分 A 特例：</b>A 只能分一次，每手只补一张，随后自动停牌，不能再加倍或继续分 A。</p><p>按钮变灰表示当前条件不满足；代打模式只允许要牌或停牌。</p></div></details>
<details><summary>庄家优势与金库收益</summary><div class="rule-body"><p><b>理论庄家优势约 0.512%</b>：按本规则及基本策略，以初始下注为基准计算的长期统计值，不是每局固定抽水。</p><p>金库收益来自牌局盈亏，实际运营还需扣除相关费用。短期结果可能偏离理论值，金库可能亏损，不保证收益。</p></div></details>
<details><summary>下注限额与金库赔付</summary><div class="rule-body"><p>最低下注 <b>0.01 SOL</b>，以 0.01 SOL 为步长；单注上限为开局金库总资产的 <b>0.25%</b>。当前单注上限为 <b>${format(state.vault.maxBet)} SOL</b>，同时受账户余额和金库可用赔付资金限制。</p><p><b>最高可赢：</b>整局净赢上限，不含退回本金。按最多 4 手、每手加倍计算，对应开局金库资产的 <b>2%</b>。按当前金库计算为 <b>${format(state.vault.maxWin)} SOL</b>；进行中的牌局以牌桌显示的开局限额为准。</p><p>最高可赢不是额外大奖，也不保证每次获胜都能拿到。实际净赢由下注、加倍、分牌和各手结果决定。开局会预留赔付资金，结算后释放占用。金库份额和按期结算见金库页面的“资金说明”。</p></div></details>
<details><summary>异常退出、恢复与超时代打</summary><div class="rule-body"><p><b>退出与恢复：</b>关闭页面或断网不会直接判输或退款。原浏览器的网站数据保留时，重新打开页面可继续牌局；结束前赔付资金保持占用。</p><p><b>超时代打：</b>超过 1 小时无操作后，再次操作进入代打模式，只能要牌或停牌，按实际结果结算。当前演示需手动触发，不会后台自动完成。</p><p>下方按钮可将当前牌局切换到超时代打。无法恢复的牌局，可在金库使用“模拟超时并结清占用”结清全池未结束牌局。</p><button id="expire-demo" ${!inPlay()||state.rescue?'disabled':''}>${state.rescue?'已进入代打模式':'模拟 1 小时无操作'}</button></div></details>
<details><summary>快捷操作与版本说明</summary><div class="rule-body"><p>电脑快捷键：H 要牌、S 停牌、D 加倍、P 分牌、Enter 发牌。手机直接点击操作按钮；牌桌右上角可切换音效。</p><p>当前为本地交互演示，SOL 为演示记账单位，不发生链上转账；清除网站数据会重置牌局和余额。随机数与牌局记录可在“公平验证”查看。</p></div></details></div>`;
  if($('#expire-demo'))$('#expire-demo').onclick=()=>perform('expire',{});
  }else if(selectedTab==='funds'){
    el.innerHTML=`<div class="funds-content"><h3>我的资金</h3><div class="funds-number">${format(state.balance)} <small>SOL</small></div><p>这是当前浏览器的本地演示账户。点击下方按钮可将可用余额恢复至 1,000 SOL，牌局记录保留。数据保存在此浏览器，清除网站数据后重置。</p><button id="funds-refill" ${inPlay()||busy?'disabled':''}>恢复至 1,000 SOL</button></div>`;$('#funds-refill').onclick=()=>perform('topup',{});
  }else{
    const record=selectedRound?state.history.find(x=>x.round===selectedRound):null;
    const steps=record?.steps||state.steps,round=record?.round||state.round;
    el.innerHTML=`<header class="fair-heading"><h1>公平验证</h1><p>选择一局，核对每一步的承诺与发牌种子，了解牌是怎么产生的。</p></header><div class="fair-layout"><section class="fair-card"><h2>验证一手牌</h2><p>选择最近的牌局，或输入当前浏览器的牌局序号。</p><div class="fair-rounds">${[...new Set([state.round,...state.history.map(x=>x.round)])].filter(Boolean).slice(0,6).map(n=>`<button data-fair-round="${n}" aria-pressed="${n===round}">#${String(n).padStart(4,'0')}${n===state.round&&inPlay()?' · 进行中':''}</button>`).join('')||'<span>打完第一手后，这里会显示你的牌局。</span>'}</div><form id="fair-form"><label class="fair-input-label" for="fair-round">牌局序号</label><div class="fair-search"><input id="fair-round" inputmode="numeric" placeholder="例如 0001" autocomplete="off"><button type="submit">查找</button></div><p id="fair-search-error" role="alert"></p></form><div class="fair-status"><strong>${round?'牌局 #'+String(round).padStart(4,'0'):'还没有可核对的牌局'}</strong><p>${steps.length?`已记录 ${steps.length} 个步骤${round===state.round&&inPlay()?' · 牌局尚未结束':''}。核对承诺及发牌种子的 SHA-256 是否一致。`:'回到牌桌开始一局后，再来查看验证记录。'}</p>${steps.length?'<button class="verify-button" id="verify-proof">核对本局记录</button>':'<a href="#/play">前往牌桌 →</a>'}<p id="verify-result" role="status"></p></div><details class="fair-values"><summary>每一步的数值 <span>${steps.length} 步</span></summary>${steps.map(s=>`<details class="proof-step"><summary>步骤 ${s.seq}</summary><dl><dt>承诺 · Commitment</dt><dd><code>${s.commit}</code></dd><dt>随机输入 · Randomness</dt><dd><code>${s.randomness}</code></dd><dt>种子 · Secret</dt><dd><code>${s.secret}</code></dd><dt>发牌种子 · Card seed</dt><dd><code>${s.seed}</code></dd></dl></details>`).join('')||'<p>暂无步骤记录。</p>'}</details></section><section class="fair-card fair-algorithm"><h2>算法说明</h2><h3>随机数从哪来</h3><ol class="fair-flow"><li><b>先生成种子的承诺</b><p>浏览器生成随机种子，并计算它的 SHA-256 指纹，用于之后核对。</p></li><li><b>再组合另一个随机输入</b><p>原项目使用 MagicBlock VRF；当前演示的两个随机输入均由浏览器生成。</p></li><li><b>按固定算法依次取牌</b><p>随机输入与种子合成发牌种子，再结合步骤序号生成牌流。</p></li></ol><h3>这次核对能证明什么</h3><p>核对在浏览器内完成，可确认记录中的承诺和发牌种子与公式一致。</p><p>它不验证链上交易、VRF 证明、逐张牌或派彩，也不能证明浏览器代码未被修改或随机输入未被挑选。当前记录不是链上公平性证明。</p><details class="fair-technical"><summary>技术细节</summary><dl><dt>种子承诺</dt><dd><code>SHA-256("bjv3-commit" ∥ secret)</code></dd><dt>发牌种子</dt><dd><code>SHA-256(randomness ∥ secret)</code></dd></dl><p>∥ 表示字节拼接。牌流使用发牌种子、步骤序号与块序号生成；当前核对按钮只检查上述两个哈希。</p></details><h3>源码与运行环境</h3><p>浏览器 · 未连接 Solana。记录保存在此浏览器，刷新或关闭后可恢复；不同设备不共享金库。</p><a href="https://github.com/bcqame/blackjack-on-chain" target="_blank" rel="noreferrer">查看原项目源码 ↗</a><p class="fair-source-note">演示复用原项目牌流算法，不展示链上程序 ID 或部署哈希，避免与实际部署混淆。</p></section></div>`;
    $$('[data-fair-round]').forEach(b=>b.onclick=()=>{selectedRound=Number(b.dataset.fairRound);renderDetails();});
    $('#fair-form').onsubmit=e=>{e.preventDefault();const raw=$('#fair-round').value.trim().replace(/^#/,'');const n=Number(raw);if(!/^\d+$/.test(raw)||!n||(n!==state.round&&!state.history.some(x=>x.round===n))){$('#fair-search-error').textContent='未找到此牌局，请选择上方记录或检查序号。';return;}selectedRound=n;renderDetails();};
    if($('#verify-proof'))$('#verify-proof').onclick=async()=>{
      const button=$('#verify-proof');button.disabled=true;
      try{const bytes=h=>Uint8Array.from(h.match(/../g).map(b=>parseInt(b,16))),hex=b=>[...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,'0')).join(''),cat=(...parts)=>new Uint8Array(parts.flatMap(x=>[...x]));
        for(const s of steps){const commit=await sha256Hex(cat(new TextEncoder().encode('bjv3-commit'),bytes(s.secret)));const seed=await sha256Hex(cat(bytes(s.randomness),bytes(s.secret)));if(commit!==s.commit||seed!==s.seed)throw new Error('记录不匹配');}
        $('#verify-result').textContent=`校验通过：${steps.length} 个步骤的承诺与种子均匹配。`;$('#verify-result').className='positive';
      }catch(e){$('#verify-result').textContent='校验失败：'+e.message;}finally{button.disabled=false;}
    };
  }
}
$('#bet').addEventListener('input',()=>{$('#error').textContent='';updateBet();});
$$('[data-bet]').forEach(b=>b.onclick=()=>{$('#bet').value=b.dataset.bet;updateBet();});
const betCap=()=>Math.floor(Math.min(state.vault.maxBet,state.balance)/10)*10;
$$('[data-mult]').forEach(b=>b.onclick=()=>{const n=betUnits(),value=Math.floor((Number.isFinite(n)?n*Number(b.dataset.mult):100)/10)*10;$('#bet').value=(Math.min(betCap(),Math.max(10,value))/1000).toFixed(2);updateBet();});
$('#max-bet').onclick=()=>{$('#bet').value=(betCap()/1000).toFixed(2);updateBet();};
$('#deal').onclick=()=>{const amount=betUnits();if(!Number.isSafeInteger(amount)||amount<10||amount>state.vault.maxBet){$('#error').textContent=`请输入 0.01–${format(state.vault.maxBet)} 之间的金额，最多两位小数`;return;}selectedRound=null;perform('deal',{amount});};
$$('[data-action]').forEach(b=>b.onclick=()=>perform('act',{action:Number(b.dataset.action)}));
$('#refill').onclick=()=>perform('topup',{});$('#balance-button').onclick=()=>showTab('funds');
$('#history-toggle').onclick=()=>showTab('history');$('#verify-latest').onclick=()=>{selectedRound=null;showTab('fair');};
$$('[data-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.tab,false));
function route(){const r=location.hash.slice(2);document.body.classList.toggle('fair-page',r==='fair');$('#fair-view').hidden=r!=='fair';const vault=r==='vault';document.body.classList.toggle('vault-page',vault);$('#vault-view').hidden=!vault;$('#play-view').hidden=vault;if(vault){$$('[data-route]').forEach(a=>a.classList.toggle('active',a.dataset.route==='vault'));window.scrollTo(0,0);return;}if(r==='rules'){showTab('rules');return;}if(['fair','funds'].includes(r))showTab(r);else{selectedTab='history';renderDetails();$$('[data-route]').forEach(a=>a.classList.toggle('active',a.dataset.route==='play'));window.scrollTo({top:0,behavior:'smooth'});}}
window.addEventListener('hashchange',route);
document.addEventListener('keydown',e=>{if(document.body.classList.contains('vault-page')||document.body.classList.contains('fair-page'))return;if(e.ctrlKey||e.metaKey||e.altKey||e.repeat||['INPUT','TEXTAREA','BUTTON','A','SUMMARY'].includes(e.target.tagName))return;const key=e.key.toLowerCase(),map={h:0,s:1,d:2,p:3};if(key==='enter'&&!$('#deal').disabled){e.preventDefault();$('#deal').click();}else if(key in map){const b=$(`[data-action="${map[key]}"]`);if(!b.disabled){e.preventDefault();b.click();}}});
renderControls();renderDetails();
try{state=await api('state');render();if(location.hash&&location.hash!=='#/play')route();}catch(e){$('#error').textContent='无法读取演示数据，请允许此网站使用浏览器存储后刷新。';$('#detail-content').innerHTML='<div class="empty"><p>浏览器存储不可用</p></div>';}

function updateSoundButton(){const button=$('#sound-toggle'),muted=isMuted();button.setAttribute('aria-pressed',String(muted));button.setAttribute('aria-label',muted?'开启音效':'静音');button.title=muted?'开启音效':'静音';button.querySelector('use').setAttribute('href',muted?'#sound-off':'#sound-on');button.querySelector('span').textContent=muted?'静音':'音效';}
$('#sound-toggle').onclick=()=>{toggleAudio();updateSoundButton();};updateSoundButton();
