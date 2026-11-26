// SHA-256 fallback for local HTTP previews where Web Crypto is unavailable.
const primes=[];
for(let n=2;primes.length<64;n++)if(!primes.some(p=>p*p<=n&&n%p===0))primes.push(n);
const fraction=x=>(x-Math.floor(x))*4294967296>>>0;
const initial=primes.slice(0,8).map(p=>fraction(Math.sqrt(p)));
const constants=primes.map(p=>fraction(Math.cbrt(p)));
const rotate=(x,n)=>(x>>>n)|(x<<(32-n));
function sha256Fallback(input){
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
async function sha256Hex(input){if(globalThis.crypto?.subtle){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',input));return [...bytes].map(x=>x.toString(16).padStart(2,'0')).join('');}return sha256Fallback(input);}

const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join(''); const wrap=b=>{b.toString=()=>hex(b);return b;}; const randomBytes=n=>wrap(crypto.getRandomValues(new Uint8Array(n))); const Buffer={from:s=>new TextEncoder().encode(s),concat:arr=>{const b=new Uint8Array(arr.reduce((n,x)=>n+x.length,0));let o=0;for(const x of arr){b.set(x,o);o+=x.length;}return b;}}; const hash=bytes=>wrap(Uint8Array.from(sha256Fallback(bytes).match(/../g),x=>parseInt(x,16))); const sha256=hash;
const E=(()=>{// The rules engine and card stream of programs/bj_v3/src/engine, ported for the client: with
// the VRF output and its own secret the browser deals the same cards the program will, before
// the reveal lands. tests/tests/sdk.rs checks it against the program's engine hand by hand.


const RULE = { Classic: 0, Charlie: 1 };
const ACTION = { HIT: 0, STAND: 1, DOUBLE: 2, SPLIT: 3 };
const PHASE = { IDLE: 0, AWAIT_RANDOM: 1, PLAYER_TURN: 2, SETTLED: 3 };
const PENDING = { NONE: 0, DEAL: 1, HIT: 2, STAND: 3, DOUBLE: 4, SPLIT: 5 };
const MAX_HANDS = 4, MAX_CARDS = 21, CHARLIE_CARDS = 5;

const cat = parts => { const o = new Uint8Array(parts.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of parts) { o.set(x, p); p += x.length; } return o; };
const le32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0, true); return b; };
const bytes = a => (a instanceof Uint8Array ? a : Uint8Array.from(a));

/* Card stream: block_k = sha256(seed ‖ seq_le32 ‖ k_le32), four u64 LE words per block; a word
   below LIMIT is the card `w % 52`, any other is skipped (rejection sampling). */
const LIMIT = 2n ** 64n - (2n ** 64n) % 52n;
function cardStream(seed, seq) {
  const s = bytes(seed), q = le32(seq);
  let k = 0, word = 4, block = null;
  return () => {
    for (;;) {
      if (word === 4) { block = sha256(cat([s, q, le32(k++)])); word = 0; }
      const w = new DataView(block.buffer, block.byteOffset + 8 * word++, 8).getBigUint64(0, true);
      if (w < LIMIT) return Number(w % 52n);
    }
  };
}

const cardValue = c => { const r = c % 13; return r === 0 ? 1 : r >= 9 ? 10 : r + 1; };
function total(cards) {
  let sum = 0, ace = false;
  for (const c of cards) { const v = cardValue(c); sum += v; ace ||= v === 1; }
  return ace && sum + 10 <= 21 ? { total: sum + 10, soft: true } : { total: sum, soft: false };
}
const completesNatural = (up, hole) => { const a = cardValue(up), b = cardValue(hole); return (a === 1 && b === 10) || (a === 10 && b === 1); };
const busted = h => total(h.cards).total > 21;
const isNatural = h => h.cards.length === 2 && !h.fromSplit && total(h.cards).total === 21;
const isCharlie = (hand, h) => hand.rule === RULE.Charlie && h.cards.length >= CHARLIE_CARDS && !busted(h);
const tooMany = () => { throw new Error('too many cards'); };
const push = (cards, c) => { if (cards.length >= MAX_CARDS) tooMany(); cards.push(c); };

/** Deep copy of a decoded hand (`decodeSeat(...).hand`), so the engine never edits the caller's. */
function cloneHand(h) {
  return { ...h, hands: h.hands.map(x => ({ ...x, cards: x.cards.slice() })), dealer: h.dealer.slice() };
}
const wager = h => h.hands.slice(0, h.numHands).reduce((s, x) => s + x.stake, 0n);
const activeHand = h => h.hands[h.active];
function canDouble(h) {
  if (h.phase !== PHASE.PLAYER_TURN || h.rule !== RULE.Classic) return false;
  const a = activeHand(h); return a.cards.length === 2 && !a.splitAces;
}
function canSplit(h) {
  if (h.phase !== PHASE.PLAYER_TURN || h.rule !== RULE.Classic) return false;
  const a = activeHand(h);
  return a.cards.length === 2 && !a.splitAces && h.numHands < MAX_HANDS && cardValue(a.cards[0]) === cardValue(a.cards[1]);
}
function isLegal(h, action) {
  if (h.phase !== PHASE.PLAYER_TURN) return false;
  return action === ACTION.DOUBLE ? canDouble(h) : action === ACTION.SPLIT ? canSplit(h) : action === ACTION.HIT || action === ACTION.STAND;
}

/** The hand after the player's decision, waiting for randomness, and the extra stake it locks. */
function beginAction(hand, action) {
  if (!isLegal(hand, action)) throw new Error('illegal action');
  const h = cloneHand(hand), idx = h.active;
  const extra = action === ACTION.DOUBLE || action === ACTION.SPLIT ? h.hands[idx].stake : 0n;
  if (action === ACTION.DOUBLE) { h.hands[idx].stake += extra; h.hands[idx].doubled = true; }
  if (action === ACTION.SPLIT) {
    const o = h.hands[idx], aces = cardValue(o.cards[0]) === 1;
    const half = c => ({ cards: [c], stake: o.stake, doubled: false, done: false, fromSplit: true, splitAces: aces });
    h.hands.splice(idx, 1, half(o.cards[0]), half(o.cards[1]));
    h.hands.length = MAX_HANDS;
    h.numHands += 1;
  }
  h.pending = [PENDING.HIT, PENDING.STAND, PENDING.DOUBLE, PENDING.SPLIT][action];
  h.phase = PHASE.AWAIT_RANDOM;
  return { hand: h, extra };
}

function settle(h) {
  let payout = 0n;
  const dt = total(h.dealer).total;
  for (const x of h.hands.slice(0, h.numHands)) {
    const s = x.stake;
    if (h.dealerBj) payout += isNatural(x) ? s : 0n;
    else if (isNatural(x)) payout += s + s * 3n / 2n;
    else if (busted(x)) payout += 0n;
    else if (isCharlie(h, x)) payout += 2n * s;
    else { const pt = total(x.cards).total; payout += dt > 21 || pt > dt ? 2n * s : pt === dt ? s : 0n; }
    x.done = true;
  }
  h.payout = payout;
  h.phase = PHASE.SETTLED;
  h.pending = PENDING.NONE;
}
function dealerAndSettle(h, next) {
  if (h.hands.slice(0, h.numHands).some(x => !busted(x) && !isCharlie(h, x))) {
    const up = h.dealer[0];
    let hole;
    do { hole = next(); } while (h.peekedNoBj && completesNatural(up, hole));
    push(h.dealer, hole);
    while (total(h.dealer).total < 17) push(h.dealer, next());   // S17
  }
  settle(h);
}
function advance(h, next) {
  for (;;) {
    if (h.active >= h.numHands) return dealerAndSettle(h, next);
    const x = h.hands[h.active];
    if (x.cards.length < 2) { push(x.cards, next()); if (x.splitAces) x.done = true; }
    if (!x.done && (total(x.cards).total >= 21 || (h.rule === RULE.Charlie && x.cards.length >= CHARLIE_CARDS))) x.done = true;
    if (!x.done) { h.phase = PHASE.PLAYER_TURN; return; }
    h.active += 1;
  }
}

/** `Hand::resolve`: consume one card stream for the pending step. Returns a new hand. */
function resolve(hand, next) {
  if (hand.phase !== PHASE.AWAIT_RANDOM || hand.pending === PENDING.NONE) throw new Error('wrong phase');
  const h = cloneHand(hand), pending = h.pending;
  h.pending = PENDING.NONE;
  if (pending === PENDING.DEAL) {
    const p1 = next(), up = next(), p2 = next();
    push(h.hands[0].cards, p1); push(h.hands[0].cards, p2); push(h.dealer, up);
    const v = cardValue(up);
    if (v === 1 || v === 10) {
      const hole = next();
      if (completesNatural(up, hole)) { push(h.dealer, hole); h.dealerBj = true; settle(h); return h; }
      h.peekedNoBj = true;
    }
    if (isNatural(h.hands[0])) { settle(h); return h; }
  } else if (pending === PENDING.HIT) push(h.hands[h.active].cards, next());
  else if (pending === PENDING.STAND) h.hands[h.active].done = true;
  else if (pending === PENDING.DOUBLE) { push(h.hands[h.active].cards, next()); h.hands[h.active].done = true; }
  advance(h, next);
  return h;
}

/** A fresh hand as `place_bet` writes it. */
function newHand(rule, bet) {
  const sub = stake => ({ cards: [], stake, doubled: false, done: false, fromSplit: false, splitAces: false });
  return { rule, phase: PHASE.AWAIT_RANDOM, pending: PENDING.DEAL, baseBet: BigInt(bet), numHands: 1, active: 0, hands: [sub(BigInt(bet)), sub(0n), sub(0n), sub(0n)], dealer: [], peekedNoBj: false, dealerBj: false, payout: 0n };
}

return {RULE,PHASE,cardStream,newHand,resolve,wager,isLegal,beginAction,activeHand};})();
const createPool=()=>({assets:100000000n,totalShares:100000000n,epoch:1,navs:[1],accounts:[]});
function makeVault(pool=createPool()){
 const v={shares:0n,deposit:0n,redeem:0n,records:[]};
 Object.defineProperty(v,'pool',{value:pool});
 for(const k of ['assets','totalShares','epoch','navs'])Object.defineProperty(v,k,{enumerable:true,get:()=>pool[k],set:x=>pool[k]=x});
 return v;
}
function liquidity(g){const p=g.vault.pool;const reserved=p.accounts.reduce((n,a)=>n+(a.reserved||0n),0n),pending=p.accounts.reduce((n,a)=>n+a.vault.redeem*p.assets/p.totalShares,0n),pendingDeposits=p.accounts.reduce((n,a)=>n+a.vault.deposit,0n);return {reserved,pendingWithdrawals:pending,pendingDeposits,available:p.assets>reserved+pending?p.assets-reserved-pending:0n,activeHands:p.accounts.filter(a=>a.hand?.phase===2).length};}
const limits=g=>({maxBet:g.vault.assets/400n,maxWin:g.vault.assets/50n});
function record(g,type,value){g.vault.records.unshift({type,value,epoch:g.vault.epoch,time:new Date().toISOString()});g.vault.records=g.vault.records.slice(0,30);}
function vaultOp(g,op,amount){
 const v=g.vault,p=v.pool;
 if(op==='deposit'||op==='redeem'){
  if(!Number.isSafeInteger(amount)||amount<=0)throw new Error('请输入大于 0 的金额，最多三位小数');
  const a=BigInt(amount);
  if(op==='deposit'){if(a>g.balance)throw new Error('可用 SOL 不足');g.balance-=a;v.deposit+=a;}
  else {if(a>v.shares-v.redeem)throw new Error('可赎回份额不足');v.redeem+=a;}
  record(g,op==='deposit'?'申请存入':'申请赎回',a);
 }else if(op==='cancelDeposit'){g.balance+=v.deposit;record(g,'撤回存入',v.deposit);v.deposit=0n;}
 else if(op==='cancelRedeem'){record(g,'撤回赎回',v.redeem);v.redeem=0n;}
 else if(op==='settle'){
  if(liquidity(g).activeHands)throw new Error('共享金库仍有进行中的牌局，完成后才能按期末净值结算');
  const assets=p.assets,shares=p.totalShares,totalRedeem=p.accounts.reduce((n,a)=>n+a.vault.redeem,0n),cap=shares/5n;
  const fills=p.accounts.map(a=>{const w=a.vault;const burn=totalRedeem>cap?w.redeem*cap/totalRedeem:w.redeem;const minted=w.deposit*shares/assets;if(w.deposit&&minted===0n)throw new Error('存入金额不足以兑换最小份额，请增加金额或撤回');return {a,burn,minted,payout:burn*assets/shares};});
  for(const {a,burn,minted,payout} of fills){const w=a.vault;p.assets+=w.deposit-payout;p.totalShares+=minted-burn;w.shares+=minted-burn;a.balance+=payout;w.redeem-=burn;w.deposit=0n;if(minted)record(a,'份额到账',minted);if(burn)record(a,'赎回到账',payout);}
  record(g,'本期已结算',0n);p.epoch++;p.navs.push(Number(p.assets)/Number(p.totalShares));p.navs=p.navs.slice(-20);
 }else throw new Error('未知金库操作');
}
const vaultSnapshot=g=>({...g.vault,...limits(g),...liquidity(g),nav:Number(g.vault.assets)/Number(g.vault.totalShares),position:g.vault.shares*g.vault.assets/g.vault.totalShares});





const START_BALANCE = 1000000n;
function createGame(pool) { const g={ vault:makeVault(pool),reserved:0n,lastAction:0,rescue:false,balance: START_BALANCE, hand: null, history: [], steps: [], round: 0 };g.vault.pool.accounts.push(g);return g; }
function resolve(g) {
  const secret = randomBytes(32), randomness = randomBytes(32), seq = g.steps.length + 1;
  const commit = hash(Buffer.concat([Buffer.from('bjv3-commit'), secret]));
  const seed = hash(Buffer.concat([randomness, secret]));
  g.hand = E.resolve(g.hand, E.cardStream(seed, seq));
  g.steps.push({ seq, commit: commit.toString('hex'), randomness: randomness.toString('hex'), secret: secret.toString('hex'), seed: seed.toString('hex') });
  if (g.hand.phase === E.PHASE.SETTLED) {
    g.reserved=0n;
    g.balance += g.hand.payout;
    g.vault.assets += E.wager(g.hand)-g.hand.payout;
    g.history.unshift({ round: g.round, time: new Date().toISOString(), stake: E.wager(g.hand), payout: g.hand.payout, net: g.hand.payout - E.wager(g.hand), hand: g.hand, steps: g.steps });
    g.history = g.history.slice(0, 30);
  }
}
function deal(g, amount) {
  if (g.hand && g.hand.phase !== E.PHASE.SETTLED) throw new Error('请先完成当前牌局');
  if (!Number.isSafeInteger(amount) || amount < 10 || amount % 10 !== 0 || BigInt(amount) > limits(g).maxBet) throw new Error(`下注范围为 0.01–${Number(limits(g).maxBet)/1000} 模拟 SOL`);
  const stake = BigInt(amount);
  if (stake > g.balance) throw new Error('演示余额不足，请领取模拟 SOL');
  if(stake*8n>liquidity(g).available)throw new Error('金库可用赔付不足，请降低下注或等待资金释放');
  g.reserved=stake*8n;
  g.lastAction=Date.now();g.rescue=false;g.roundMaxWin=limits(g).maxWin;
  g.balance -= stake; g.round++; g.steps = [];
  g.hand = E.newHand(E.RULE.Classic, stake); resolve(g);
}
function act(g, action) {
  if(g.lastAction && Date.now()-g.lastAction>=3600000)g.rescue=true;
  if(g.rescue && action>1)throw new Error('代打只允许要牌或停牌');
  if (!g.hand || !Number.isInteger(action) || !E.isLegal(g.hand, action)) throw new Error('当前不能执行此操作');
  const { hand, extra } = E.beginAction(g.hand, action);
  if (extra > g.balance) throw new Error('余额不足，不能加倍或分牌');
  g.lastAction=Date.now();
  g.balance -= extra; g.hand = hand; resolve(g);
}
function topup(g) {
  if (g.hand && g.hand.phase !== E.PHASE.SETTLED) throw new Error('请在本局结束后领取');
  g.balance = START_BALANCE;
}
function snapshot(g) {
  const h = g.hand, turn = h?.phase === E.PHASE.PLAYER_TURN;
  return { ...g, vault:vaultSnapshot(g), legal: [0,1,2,3].map(a => !!turn && (!g.rescue||a<2) && E.isLegal(h,a) && (a < 2 || E.activeHand(h).stake <= g.balance)) };
}

function expireDemo(g){if(g.hand?.phase!==2)throw new Error("请先开始牌局");g.lastAction=Date.now()-3600001;g.rescue=true;}
// Demo clock advance: all unfinished hands reach the one-hour rescue threshold.
function rescuePool(g){
 for(const account of g.vault.pool.accounts){
  if(account.hand?.phase!==2)continue;
  expireDemo(account);
  while(account.hand.phase===2)act(account,1);
 }
}

const encode=value=>JSON.stringify(value,(_,v)=>typeof v==='bigint'?{$bigint:String(v)}:v);
const decode=value=>JSON.parse(value,(_,v)=>v&&typeof v==='object'&&Object.keys(v).length===1&&'$bigint'in v?BigInt(v.$bigint):v);
function unpack(data){const saved=decode(data),pool=createPool();Object.assign(pool,saved.pool);const games=new Map();for(const [id,raw] of saved.games){const g=createGame(pool);const v=raw.vault;Object.assign(g,{...raw,vault:g.vault});for(const key of ['shares','deposit','redeem','records'])g.vault[key]=v[key];games.set(id,g);}return {pool,games};}
function pack(pool,games){return encode({pool:{assets:pool.assets,totalShares:pool.totalShares,epoch:pool.epoch,navs:pool.navs},games:[...games].map(([id,g])=>[id,{...g,vault:{shares:g.vault.shares,deposit:g.vault.deposit,redeem:g.vault.redeem,records:g.vault.records}}])});}


const KEY='slot-blackjack-pages-v1';
export async function browserApi(path,input={}) {
 const run=()=>{
  const stored=localStorage.getItem(KEY);
  const {pool,games}=stored?unpack(stored):{pool:createPool(),games:new Map()};
  let g=games.get('local');if(!g){g=createGame(pool);games.set('local',g);}
  if(path==='deal')deal(g,input.amount);else if(path==='act')act(g,input.action);else if(path==='vault')vaultOp(g,input.op,input.amount);else if(path==='topup')topup(g);else if(path==='expire')expireDemo(g);else if(path==='rescue-pool')rescuePool(g);else if(path!=='state')throw new Error('未知操作');
  localStorage.setItem(KEY,pack(pool,games));
  return JSON.parse(JSON.stringify(snapshot(g),(_,v)=>typeof v==='bigint'?Number(v):v));
 };
 return navigator.locks?navigator.locks.request(KEY,run):run();
}
