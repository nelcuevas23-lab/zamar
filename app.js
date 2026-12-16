{
const $=i=>document.getElementById(i);
const el=(t,p={},...k)=>{const n=document.createElement(t);for(const[a,v]of Object.entries(p)){if(a==='c')n.style.setProperty('--c',v);else if(a in n&&a!=='style'&&a!=='list')n[a]=v;else n.setAttribute(a,v)}n.append(...k.filter(x=>x!=null));return n};
const uid=()=>Math.random().toString(36).slice(2,11),clone=o=>JSON.parse(JSON.stringify(o)),nap=()=>new Promise(r=>setTimeout(r));
const ls={get(k,d){try{const v=localStorage.getItem('pistas-'+k);return v==null?d:JSON.parse(v)}catch{return d}},set(k,v){try{localStorage.setItem('pistas-'+k,JSON.stringify(v))}catch{}}};
const V=Object.assign({q:'todo',full:true,n:'abc',fs:22},ls.get('ver',{}));
const ME=ls.get('me',null)||uid();ls.set('me',ME);
const P=Object.assign({jump:'bar',set:null,groups:false,pad:.5,master:.9},ls.get('p',{})),keep=()=>ls.set('p',P);
const say=(t,ms=6000)=>{$('say').textContent=t;$('say').hidden=!t;clearTimeout(say.t);if(ms)say.t=setTimeout(()=>$('say').hidden=true,ms)};
const norm=s=>(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const mmss=s=>{s=Math.max(0,s);return Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')};
const SR=44100,CH=176400;

/* ---------- almacenamiento local ---------- */
let dbp=null;const ram=new Map();let noDisk=false;
const idb=()=>dbp||(dbp=new Promise((ok,no)=>{const q=indexedDB.open('pistas',1);q.onupgradeneeded=()=>{for(const n of['pcm','info','meta'])q.result.createObjectStore(n)};q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)}));
async function tx(st,mode,fn){const d=await idb();return new Promise((ok,no)=>{const t=d.transaction(st,mode),q=fn(t.objectStore(st));t.oncomplete=()=>ok(q?.result);t.onerror=t.onabort=()=>no(t.error||Error('idb'))})}
const get=async(st,k)=>noDisk?ram.get(st+k):tx(st,'readonly',o=>o.get(k));
const put=async(st,k,v)=>noDisk?void ram.set(st+k,v):tx(st,'readwrite',o=>o.put(v,k));
const HAS=new Set(),INF=new Map();
async function saveAudio(key,chs,n){
  const ev=new Float32Array(Math.ceil(n/441));
  for(let i=0;i<ev.length;i++){let a=0,m=Math.min(n,(i+1)*441);for(let j=i*441;j<m;j++){const v=chs[0][j];a+=v*v}ev[i]=Math.sqrt(a/441)}
  for(let i=0;i*CH<n;i++){const L=Math.min(CH,n-i*CH),o=new Int16Array(L*chs.length);chs.forEach((c,q)=>{for(let j=0;j<L;j++){const v=c[i*CH+j];o[q*L+j]=v>=1?32767:v<=-1?-32768:v*32767}});await put('pcm',key+'|'+i,o)}
  const inf={n,ch:chs.length,ev};await put('info',key,inf);INF.set(key,inf);HAS.add(key);
}
async function dropAudio(key){HAS.delete(key);INF.delete(key);for(const k of cache.keys())if(k.startsWith(key+'|'))cache.delete(k);if(noDisk){for(const k of ram.keys())if(k.startsWith('pcm'+key+'|')||k==='info'+key)ram.delete(k);return}
  try{await tx('pcm','readwrite',o=>o.delete(IDBKeyRange.bound(key+'|',key+'|￿')));await tx('info','readwrite',o=>o.delete(key))}catch{}}
const info=async k=>{if(INF.has(k))return INF.get(k);if(!HAS.has(k))return null;const v=await get('info',k);if(v)INF.set(k,v);return v};
const cache=new Map();
async function chunk(key,i){const k=key+'|'+i;let v=cache.get(k);if(v){cache.delete(k);cache.set(k,v);return v}v=await get('pcm',k);if(v){cache.set(k,v);while(cache.size>90)cache.delete(cache.keys().next().value)}return v}
async function slice(key,s,n){ /* n cuadros desde s, por canal */
  const f=await info(key);if(!f)return null;const out=Array.from({length:f.ch},()=>new Float32Array(n));
  for(let p=s;p<s+n&&p<f.n;){const i=Math.floor(p/CH),b=await chunk(key,i);if(!b)break;const L=b.length/f.ch,o=p-i*CH,m=Math.min(L-o,s+n-p);if(m<=0)break;
    for(let c=0;c<f.ch;c++){const d=out[c],q=p-s,z=c*L+o;for(let j=0;j<m;j++)d[q+j]=b[z+j]/32768}p+=m}
  return out}
const usage=async()=>{try{const e=await navigator.storage.estimate();if(e.usage>1e6)$('sto').textContent=`Audio en este dispositivo: ${(e.usage/1e9).toFixed(1)} de ${(e.quota/1e9).toFixed(0)} GB`}catch{}};

/* ---------- datos ---------- */
const S=new Map(),L=new Map(),COL={songs:S,sets:L};let db=null,room=null,live=null,cur=null,item=null,tab='play',list='set',edSet=false;
const alive=m=>[...m].filter(([,d])=>!d.del);
const Q={};
async function push(path,d){const q=Q[path]||(Q[path]={});q.n=d;if(q.r)return;q.r=1;try{while(q.n){const x=q.n;q.n=null;await db.doc(path).set(x)}}catch(e){if(!push.w){push.w=1;say(e?.code==='invalid_argument'?'Solo el director puede compartir cambios. Los tuyos quedan en este dispositivo.':'No se pudo compartir el cambio. Quedó guardado en este dispositivo.')}}finally{q.r=0}}
function save(kind,id){const d=COL[kind].get(id);if(kind==='sets'&&d.demo&&d.items.some(x=>S.has(x.song)&&!S.get(x.song).demo))delete d.demo;d.u=Date.now();put('meta',kind+'/'+id,clone(d)).catch(()=>{});if(db&&!d.demo)push(kind+'/'+id,clone(d))}
let st=0;const saveSoon=id=>{clearTimeout(st);st=setTimeout(()=>save('songs',id),400)};

const GR=[['Clic','#8d9aa0',/cli[ck]|metro|^ct\b/],['Guía','#b98a2f',/gu[ií]a|guide|cue|count/],['Batería','#c4412a',/bater|drum|kick|snare|bombo|redob|hat|\btom|overhead|cymbal|\bkit\b/],['Percusión','#b0602a',/perc|shaker|loop|conga|pander|tambou|cajon|clap/],['Bajo','#2f7fc4',/bajo|bass|\bsub\b/],['Guitarras','#2c8f5d',/guit|gtr|\beg\b|\bag\b|\bac\b|acous|acust|elec/],['Teclas','#8a52c2',/tecl|key|piano|synth|sint|organ|pad|string|cuerda|rhodes|\bep\b|arp/],['Voces','#c43f86',/vo[cxz]|coro|bgv|choir|lead|soprano|alto|tenor/],['Otros','#5f7f86',/./]];
const gcol=g=>(GR.find(x=>x[0]===g)||GR.at(-1))[1],guess=n=>{n=norm(n).replace(/[_\-.\d]+/g,' ');return GR.find(x=>x[2].test(n))[0]};
const pitched=g=>!['Clic','Guía','Batería','Percusión'].includes(g);
const PAL=['#2d6fb5','#b5402c','#7d4bb0','#1f8260','#a5680f','#b03a78','#4b6b73','#6a7a1c'];
const sc=n=>{const t=norm(n);return/^parte ([a-z])/.test(t)?PAL[(t.charCodeAt(6)-97)%8]:/^pre/.test(t)?'#7d4bb0':/coro|chorus|estrib/.test(t)?'#b5402c':/verso|verse|estrofa/.test(t)?'#2d6fb5':/puente|bridge/.test(t)?'#1f8260':/intro/.test(t)?'#a5680f':/final|outro|tag/.test(t)?'#4b6b73':'#b03a78'};

/* música */
const SH='C C# D D# E F F# G G# A A# B'.split(' '),FL='C Db D Eb E F Gb G Ab A Bb B'.split(' '),MAJ='C Db D Eb E F F# G Ab A Bb B'.split(' '),MIN='Cm C#m Dm Ebm Em Fm F#m Gm G#m Am Bbm Bm'.split(' '),FK=new Set('F Bb Eb Ab Db Gb Dm Gm Cm Fm Bbm Ebm'.split(' '));
const ix=n=>(({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[n[0]]+(n[1]==='#'?1:n[1]==='b'?-1:0)+12)%12;
const kAt=(k,d)=>k?(/m$/.test(k)?MIN:MAJ)[(ix(k)+d+24)%12]:'';
const trCh=(c,d,k)=>d?c.replace(/(^|\/)([A-G][#b]?)/g,(m,a,n)=>a+(FK.has(k)?FL:SH)[(ix(n)+d+24)%12]):c;
const curK=s=>kAt(s.key,s.tr||0),curB=s=>s.bpm?Math.round(s.bpm*(s.sp||1)*10)/10:'';
const beats=s=>{if(s.beats?.length)return s.beats;if(!s.bpm)return[];const p=60/s.bpm,o=[];let t=s.b0||0;while(t>=p)t-=p;for(;t<s.dur;t+=p)o.push(t);return o};
const bars=s=>{const b=beats(s),n=s.sig||4;let d=s.db0||0;if(!s.beats?.length&&s.bpm)d=Math.floor((s.b0||0)/(60/s.bpm)+1e-6);return b.filter((_,i)=>((i-d)%n+n)%n===0)};
const snap=(s,t)=>{const b=bars(s);if(!b.length)return t;return b.reduce((a,c)=>Math.abs(c-t)<Math.abs(a-t)?c:a)};
const srt=s=>(s.secs||[]).sort((a,b)=>a.t-b.t);
const secEnd=(s,i)=>s.secs[i+1]?.t??s.dur;
const vk=(s,t)=>{const p=pitched(t.g)?s.tr||0:0,r=s.sp||1;return t.id+(p||r!==1?'@'+p+'_'+r:'')};
const srcs=id=>{const s=S.get(id);return!s?[]:s.med?[...new Set(s.med.map(m=>m.song))].filter(x=>S.has(x)&&!S.get(x).del):[id]};
const miss=id=>srcs(id).flatMap(i=>S.get(i).tracks.filter(t=>!HAS.has(t.id)).map(t=>[i,t]));
const unprep=id=>srcs(id).filter(i=>S.get(i).tracks.some(t=>HAS.has(t.id)&&!HAS.has(vk(S.get(i),t))));
function segsOf(id){
  const s=S.get(id);if(!s)return[];
  const one=(sid,x)=>{const q=S.get(sid);if(!q||q.del)return null;const i=q.secs.findIndex(z=>z.id===x);if(i<0)return null;const k=SR/(q.sp||1);return{sid,sec:x,n:q.secs[i].n,x:q.secs[i].x||'',s:Math.round(q.secs[i].t*k),e:Math.round(secEnd(q,i)*k),c:sc(q.secs[i].n)}};
  return(s.med?s.med.map(m=>one(m.song,m.sec)):(s.arr||srt(s).map(x=>x.id)).map(x=>one(id,x))).filter(x=>x&&x.e>x.s);
}

/* ---------- motor ---------- */
let ctx=null,mrg,mas,lim,NO=2;const ST=new Map();
const E={id:null,segs:[],tk:[],ai:0,pos:0,hor:0,sp:[],src:new Set(),gen:0,on:false,loop:null,q:null,qT:0,at:{ai:0,f:0}};
function audio(){
  if(ctx){if(ctx.state!=='running')ctx.resume();return}
  try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
  ctx=new(window.AudioContext||webkitAudioContext)({sampleRate:SR,latencyHint:'playback'});
  const D=ctx.destination;NO=Math.max(2,Math.min(16,D.maxChannelCount||2));try{D.channelCount=NO;D.channelInterpretation='discrete'}catch{NO=2}
  mrg=ctx.createChannelMerger(NO);mas=ctx.createGain();mas.channelCount=NO;mas.channelCountMode='explicit';mas.channelInterpretation='discrete';mas.gain.value=P.master;const pre=ctx.createGain(),ws=ctx.createWaveShaper(),post=ctx.createGain();for(const n of[pre,ws,post]){n.channelCount=NO;n.channelCountMode='explicit';n.channelInterpretation='discrete'}
  /* limitador suave: lineal hasta 0.8, nunca pasa de 1 */
  ws.curve=Float32Array.from({length:4097},(_,i)=>{const x=(i/2048-1)*4,y=Math.abs(x);return y<=.8?x:Math.sign(x)*(.8+.19*Math.tanh((y-.8)/.19))});pre.gain.value=.25;mrg.connect(mas);mas.connect(pre);pre.connect(ws);ws.connect(post);post.connect(D);lim=post;ctx.resume();
}
function wire(node,o){ /* o: LR o número de salida */
  node.disconnect();const g=ctx.createGain();g.channelCountMode='explicit';
  if(!o||o==='LR'||+o>NO){g.channelCount=2;const sp=ctx.createChannelSplitter(2);node.connect(g);g.connect(sp);sp.connect(mrg,0,0);sp.connect(mrg,1,1)}
  else{g.channelCount=1;node.connect(g);g.connect(mrg,0,+o-1)}
}
const gen=(sid)=>({id:'gen-'+sid,n:'Clic generado',g:'Clic',gen:true,...(S.get(sid).clk||{v:.6,m:true,o:'LR'})});
const tracksOf=id=>srcs(id).flatMap(i=>{const s=S.get(i),a=s.tracks.map(t=>({sid:i,t}));if(!s.tracks.some(t=>t.g==='Clic')&&beats(s).length)a.push({sid:i,t:gen(i)});return a});
function levels(){
  if(!ctx||!cur)return;const T=tracksOf(cur),so=T.some(x=>x.t.s);
  for(const{sid,t}of T){const n=ST.get(t.id);if(!n)continue;const g=S.get(sid).gm?.[t.g]||{v:1};const v=t.m||g.m||(so&&!t.s)?0:(t.v??.8)*(g.v??1);n.g.gain.setTargetAtTime(v*v*1.3,ctx.currentTime,.012);if(n.o!==t.o){n.o=t.o;wire(n.g,t.o)}}
}
function strips(){for(const{t}of E.tk)if(!ST.has(t.id)){const g=ctx.createGain();g.gain.value=0;wire(g,t.o);ST.set(t.id,{g,o:t.o})}levels()}
function clickSlice(sid,s,n){
  const q=S.get(sid),k=SR/(q.sp||1),B=beats(q),D=new Set(bars(q)),o=new Float32Array(n),len=1500;
  for(const b of B){const f=Math.round(b*k);if(f+len<s||f>s+n)continue;const h=D.has(b)?1760:1175;for(let j=0;j<len;j++){const z=f+j-s;if(z>=0&&z<n)o[z]+=.8*Math.sin(2*Math.PI*h*j/SR)*Math.exp(-j/260)}}
  return[o]}
const load=(x,s,n)=>x.t.gen?clickSlice(x.sid,s,n):slice(vk(S.get(x.sid),x.t),s,n);
const nxt=ai=>E.loop===ai?ai:ai+1;
const contig=(a,b)=>a&&b&&a.sid===b.sid&&a.e===b.s;
let busy=false;
async function fill(){
  if(busy||!E.on)return;busy=true;const g=E.gen;
  try{while(E.on&&g===E.gen&&!E.done&&E.hor<(ctx.currentTime+7)*SR){
    const sg=E.segs[E.ai];if(!sg){E.done=true;break}
    const s=E.pos,e=Math.min(sg.e,(Math.floor(s/CH)+1)*CH),n=e-s,T=E.tk.filter(x=>x.sid===sg.sid);
    const D=await Promise.all(T.map(x=>Promise.resolve(load(x,s,n)).catch(()=>null)));if(g!==E.gen||!E.on)break;
    const lo=Math.ceil((ctx.currentTime+.03)*SR);if(E.hor<lo)E.hor=lo;
    const N=E.segs[nxt(E.ai)],fo=e===sg.e&&!contig(sg,N),F=Math.min(220,n>>1);
    D.forEach((d,i)=>{if(!d)return;const b=ctx.createBuffer(d.length,n,SR);d.forEach((c,q)=>{if(E.cut)for(let j=0;j<F;j++)c[j]*=j/F;if(fo)for(let j=0;j<F;j++)c[n-1-j]*=j/F;b.copyToChannel(c,q)});
      const a=ctx.createBufferSource(),gn=ctx.createGain(),o={a,gn,at:E.hor,end:E.hor+n};a.buffer=b;a.connect(gn);gn.connect(ST.get(T[i].t.id).g);a.start(E.hor/SR);a.onended=()=>{E.src.delete(o);gn.disconnect()};E.src.add(o)});
    E.sp.push({at:E.hor,end:E.hor+n,s,ai:E.ai});if(E.sp.length>60)E.sp.shift();
    E.hor+=n;E.cut=false;
    if(e===sg.e){const a=nxt(E.ai);if(a>=E.segs.length){E.done=true}else{E.cut=!contig(sg,E.segs[a]);E.ai=a;E.pos=E.segs[a].s}}else E.pos=e;
  }}finally{busy=false;if(E.on&&g!==E.gen)fill()}
}
function cancel(T){ /* corta lo programado desde el cuadro T */
  const t=T/SR;for(const o of E.src){if(o.at>=T){try{o.a.stop()}catch{}}else if(o.end>T){o.gn.gain.setValueAtTime(1,t);o.gn.gain.linearRampToValueAtTime(0,t+.006);try{o.a.stop(t+.01)}catch{}}}
  E.sp=E.sp.filter(x=>x.at<T);for(const x of E.sp)x.end=Math.min(x.end,T);
}
function where(T){if(!E.on)return E.at;const t=T??(ctx.currentTime-(ctx.outputLatency||0))*SR;let r=E.sp[0];for(const x of E.sp)if(x.at<=t)r=x;if(!r)return E.at;return{ai:r.ai,f:r.s+Math.max(0,Math.min(t,r.end)-r.at),at:r.at,s:r.s}}
function replan(T,ai,pos){E.gen++;cancel(T);E.hor=T;E.done=ai>=E.segs.length;E.ai=ai;E.pos=pos;E.cut=true;fill()}
const warm=ai=>{const sg=E.segs[ai];return Promise.all(E.tk.filter(x=>x.sid===sg.sid&&!x.t.gen).map(x=>chunk(vk(S.get(x.sid),x.t),Math.floor(sg.s/CH)).catch(()=>{})))};
async function start(){
  if(!E.segs.length)return;audio();if(miss(cur).length===tracksOf(cur).filter(x=>!x.t.gen).length)return say('Falta el audio de esta canción en este dispositivo.');
  if(unprep(cur).length)return say('Primero prepara el tono y el tempo: toca “Preparar”.');
  E.tk=tracksOf(cur);strips();const a=E.at,g=++E.gen;for(const x of E.tk)if(!x.t.gen)await info(vk(S.get(x.sid),x.t));await warm(a.ai);if(g!==E.gen)return;
  E.sp=[];E.on=true;E.done=false;E.q=null;E.ai=a.ai;E.pos=Math.round(Math.min(a.f,E.segs[a.ai].e-1));E.hor=Math.ceil((ctx.currentTime+.12)*SR);E.cut=true;fill();wake();ui();cast(true);
}
function pause(){if(!E.on){E.gen++;return}const w=where();E.at={ai:w.ai,f:w.f};E.gen++;cancel(Math.ceil((ctx.currentTime+.01)*SR));E.on=false;E.q=null;ui();cast(true)}
function home(){const on=E.on;if(on)pause();E.at={ai:0,f:E.segs[0]?.s||0};E.loop=null;ui();cast(true)}
const segEndT=w=>w.at+(E.segs[w.ai].e-w.s);
async function jump(ai){
  if(!E.segs[ai])return;
  if(!E.on){E.at={ai,f:E.segs[ai].s};E.loop=null;ui();cast(true);return}
  const now=()=>Math.ceil((ctx.currentTime+.05)*SR);
  if(E.q===ai&&E.qT>now()){const T=E.qT,w=where(T-1),sg=E.segs[w.ai];E.q=null;if(w.f+2>=sg.e){const n=nxt(w.ai);replan(T,n,E.segs[n]?.s||0)}else replan(T,w.ai,Math.round(w.f+1));return ui()}
  const old=E.q!=null&&E.qT>now()?E.qT:Infinity;await warm(ai);if(!E.on)return;
  const w=where(now()),sg=E.segs[w.ai];let T=now();
  if(P.jump!=='now'){T=segEndT(w);if(P.jump==='bar'){const q=S.get(sg.sid),k=SR/(q.sp||1),b=bars(q).map(x=>Math.round(x*k)).find(x=>x>w.f+SR*.04);if(b&&b<sg.e)T=w.at+(b-w.s)}}
  T=Math.max(now(),Math.min(Math.round(T),old));E.loop=null;E.q=ai;E.qT=T;replan(T,ai,E.segs[ai].s);ui();
}
function loop(){
  if(!E.segs.length)return;const w=where();
  if(E.on){if(E.q!=null){E.loop=E.loop===E.q?null:E.q;const T=E.qT+E.segs[E.q].e-E.segs[E.q].s;if(E.hor>T)replan(T,nxt(E.q),E.segs[nxt(E.q)]?.s||0);return ui()}
    E.loop=E.loop==null?w.ai:null;const T=Math.round(segEndT(w)),n=nxt(w.ai);if(E.hor>T||E.done)replan(T,n,E.segs[n]?.s||0);else if(E.ai!==w.ai){E.ai=n;E.pos=E.segs[n]?.s||0}}
  else E.loop=E.loop==null?w.ai:null;ui()
}
setInterval(()=>{if(!E.on)return;fill();if(E.q!=null&&ctx.currentTime*SR>=E.qT){E.q=null;ui()}if(E.done&&ctx.currentTime*SR>E.hor){E.on=false;E.gen++;home();const s=L.get(P.set);if(item&&s?.auto&&hop(1))start()}},200);
let wl=null;const wake=async()=>{try{if(!wl||wl.released)wl=await navigator.wakeLock.request('screen')}catch{}};

/* pad ambiental en el tono */
let pad=null;
function padOn(k){audio();padOff();const r=ix(k||'C'),g=ctx.createGain(),lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=900;g.gain.value=0;lp.connect(g);wire(g,'LR');const os=[];
  for(const[d,a]of[[-12,.5],[-5,.35],[0,.4],[7,.3],[12,.22],[19,.1]])for(const c of[-6,5]){const o=ctx.createOscillator(),v=ctx.createGain();o.type='sawtooth';o.frequency.value=130.81*2**((r>7?r-12:r)/12+d/12);o.detune.value=c+d/6;v.gain.value=a*.16;o.connect(v);v.connect(lp);o.start();os.push(o)}
  const f=ctx.createOscillator(),fg=ctx.createGain();f.frequency.value=.07;fg.gain.value=320;f.connect(fg);fg.connect(lp.frequency);f.start();os.push(f);g.gain.setTargetAtTime(P.pad**2,ctx.currentTime,1.2);pad={g,os,k}}
function padOff(){if(!pad)return;const p=pad;pad=null;p.g.gain.cancelScheduledValues(ctx.currentTime);p.g.gain.setTargetAtTime(0,ctx.currentTime,1.2);p.os.forEach(o=>o.stop(ctx.currentTime+7));setTimeout(()=>p.g.disconnect(),7500)}

/* ---------- importar ---------- */
async function unzip(f){
  const tail=new DataView(await f.slice(Math.max(0,f.size-66000)).arrayBuffer());let p=tail.byteLength-22;while(p>=0&&tail.getUint32(p,true)!==0x06054b50)p--;if(p<0)throw{msg:'Ese ZIP no se puede leer.'};
  const n=tail.getUint16(p+10,true),sz=tail.getUint32(p+12,true),of=tail.getUint32(p+16,true);if(of===0xffffffff)throw{msg:'Ese ZIP es demasiado grande. Extrae los stems y elígelos juntos.'};
  const d=new DataView(await f.slice(of,of+sz).arrayBuffer()),out=[];let q=0;
  for(let i=0;i<n;i++){const m=d.getUint16(q+10,true),cs=d.getUint32(q+20,true),nl=d.getUint16(q+28,true),xl=d.getUint16(q+30,true),cl=d.getUint16(q+32,true),lo=d.getUint32(q+42,true),name=new TextDecoder().decode(new Uint8Array(d.buffer,q+46,nl));q+=46+nl+xl+cl;
    const base=name.split('/').pop();if(!AUD.test(base)||base.startsWith('.')||/__MACOSX/.test(name))continue;
    out.push({name:base,buf:async()=>{const h=new DataView(await f.slice(lo,lo+30).arrayBuffer()),o=lo+30+h.getUint16(26,true)+h.getUint16(28,true),b=f.slice(o,o+cs);if(m===0)return b.arrayBuffer();if(m!==8||!window.DecompressionStream)throw{msg:'No puedo abrir ese ZIP aquí. Extrae los stems y elígelos juntos.'};return new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()}})}
  return out}
const AUD=/\.(mp3|m4a|wav|aac|aiff?|ogg|flac|mp4)$/i;
async function expand(files){const o=[];for(const f of files){if(/\.zip$/i.test(f.name)||/zip/.test(f.type))o.push(...await unzip(f));else if(AUD.test(f.name)||/^audio/.test(f.type))o.push({name:f.name,buf:()=>f.arrayBuffer()})}return o.sort((a,b)=>a.name.localeCompare(b.name))}
async function decode(buf){
  const b=await new(window.OfflineAudioContext||webkitOfflineAudioContext)(1,1,SR).decodeAudioData(buf);
  const l=b.getChannelData(0);if(b.numberOfChannels<2)return{n:b.length,ch:[l]};const r=b.getChannelData(1);let d=0,e=0;for(let i=0;i<l.length;i+=7){d+=(l[i]-r[i])**2;e+=l[i]**2+r[i]**2}
  return{n:b.length,ch:d<=e*1e-5?[l]:[l,r]}}
const stem=n=>n.replace(/\.[^.]+$/,'').replace(/_+/g,' ').trim();
const quota=e=>e?.name==='QuotaExceededError'?{msg:'No queda espacio en este dispositivo. Borra canciones o usa MP3, o libera memoria.'}:e;
let adding=null; /* null: canción nueva, o {id,mode:'match'|'more'} */
function openAdd(m){adding=m||null;$('aT').textContent=!m?'Añadir canción':m.mode==='match'?'Cargar el audio en este dispositivo':'Añadir pistas';$('aM').hidden=!!m;$('aF').value='';$('aN').textContent='Elegir stems o un ZIP';$('aTi').value=$('aAr').value='';$('aS').textContent=m?.mode==='match'?'Elige los mismos archivos que usaste al crear la canción. Se emparejan por nombre.':'';$('aE').textContent='';$('aP').hidden=true;$('aOk').disabled=false;$('dAdd').showModal()}
$('aF').onchange=()=>{const f=[...$('aF').files];$('aN').textContent=f.length===1?f[0].name:f.length+' archivos';if(!$('aTi').value&&f[0]&&(f.length===1))$('aTi').value=stem(f[0].name)};
let imp=false;$('dAdd').oncancel=e=>{if(imp)e.preventDefault()};$('aX').onclick=()=>{if(!imp)$('dAdd').close()};
$('fAdd').onsubmit=async e=>{
  e.preventDefault();$('aE').textContent='';const F=[...$('aF').files];if(!F.length)return $('aE').textContent='Elige al menos un archivo de audio.';
  if(!adding&&!$('aTi').value.trim())return $('aE').textContent='Escribe el título.';
  imp=true;$('aOk').disabled=true;$('aP').hidden=false;$('aP').value=0;const made=[];
  try{
    navigator.storage?.persist?.().catch(()=>{});
    const A=await expand(F);if(!A.length)throw{msg:'No encontré audio ahí. Usa WAV, MP3, M4A o un ZIP con ellos.'};
    let s=adding&&S.get(adding.id),done=0,bad=[];
    const T=[];
    for(const[i,a]of A.entries()){
      $('aS').textContent=`Importando ${i+1} de ${A.length}: ${a.name}`;$('aP').value=i/A.length;await nap();
      let t=null;if(adding?.mode==='match'){t=s.tracks.find(t=>norm(t.f)===norm(a.name))||s.tracks.find(t=>norm(stem(t.f))===norm(stem(a.name)));if(!t)continue}
      let d;try{d=await decode(await a.buf())}catch(x){if(x?.msg)throw x;bad.push(a.name);continue}
      const id=t?.id||uid();try{if(!t)made.push(id);await saveAudio(id,d.ch,d.n)}catch(x){throw quota(x)}
      done++;if(!t)T.push({id,n:stem(a.name),f:a.name,g:guess(stem(a.name)),v:.8,o:'LR',len:d.n/SR});
    }
    if(!done)throw{msg:adding?.mode==='match'?'Ningún archivo coincide con los nombres originales.':'Este navegador no pudo leer esos archivos.'};
    let id=adding?.id;
    if(!adding){id=uid();const common=T.length>1?T.reduce((p,t)=>{let i=0;while(i<p.length&&p[i]===t.n[i])i++;return p.slice(0,i)},T[0].n):'';if(common.length>3)for(const t of T)if(t.n.length>common.length){t.n=t.n.slice(common.length).replace(/^[\s\-–]+/,'')||t.n;t.g=guess(t.n)}
      S.set(id,{title:$('aTi').value.trim(),artist:$('aAr').value.trim(),key:'',bpm:0,sig:4,tr:0,sp:1,dur:Math.max(...T.map(t=>t.len)),tracks:T.map(({len,...t})=>t),secs:[{id:uid(),t:0,n:'Canción'}]});
      $('aS').textContent='Buscando BPM, compases y secciones…';$('aP').value=1;await nap();try{await analyze(id)}catch{}
      const l=L.get(P.set);save('songs',id);if(l&&!l.del&&list==='set'){l.items.push({id:uid(),song:id});save('sets',P.set)}
    }else{if(adding.mode==='more')s.tracks.push(...T.map(({len,...t})=>t));s.dur=Math.max(s.dur,...T.map(t=>t.len));save('songs',id)}
    imp=false;$('dAdd').close();$('home').hidden=true;open(id,adding?item:L.get(P.set)?.items?.findLast?.(x=>x.song===id)?.id||null);if(!adding)setTab('edit');
    say(bad.length?'No pude leer: '+bad.join(', '):adding?'Audio listo.':'Lista. Revisa los nombres de las secciones.');usage();
  }catch(x){for(const k of made)dropAudio(k);$('aE').textContent=x?.msg||'No se pudo importar. Intenta otra vez.';$('aS').textContent=''}
  imp=false;$('aOk').disabled=false;$('aP').hidden=true;
};

/* ---------- análisis ---------- */
async function mono(key){const f=await info(key),o=new Float32Array(f.n);for(let i=0;i*CH<f.n;i++){const b=await get('pcm',key+'|'+i),m=b.length/f.ch;for(let j=0;j<m;j++)o[i*CH+j]=(f.ch>1?(b[j]+b[m+j])/2:b[j])/32768}return o}
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1]||0;
function clickBeats(x,dur){
  const H=64,M=Math.floor(x.length/H),e=new Float32Array(M);let mx=0;for(let i=0;i<M;i++){let m=0;for(let j=i*H;j<i*H+H;j++){const v=Math.abs(x[j]);if(v>m)m=v}e[i]=m;if(m>mx)mx=m}
  if(mx<.01)return null;const on=[];
  for(let i=1;i<M;i++){if(e[i]<mx*.2||(on.length&&i-on.at(-1).i<62))continue;let p=0;for(let j=Math.max(0,i-28);j<i-1;j++)if(e[j]>p)p=e[j];if(p>e[i]*.5)continue;
    let a=0,z=0;const s=i*H,n=Math.min(700,x.length-s-1);for(let j=0;j<n;j++){a=Math.max(a,Math.abs(x[s+j]));if(x[s+j]>0!==x[s+j+1]>0)z++}on.push({i,t:s/SR,a,z})}
  if(on.length<8)return null;
  let md=med(on.slice(1).map((o,i)=>o.t-on[i].t));const B=[on[0]];
  let loc=md;for(const o of on.slice(1)){const d=o.t-B.at(-1).t;if(d<loc*.6)continue;const k=Math.round(d/loc);const b=B.at(-1).t;if(k>1&&k<64)for(let j=1;j<k;j++)B.push({t:b+d*j/k});B.push(o);if(k===1)loc=loc*.6+d*.4}
  let best={c:.7,n:4,p:0};for(const n of[2,3,4,6,8])for(let p=0;p<n;p++)for(const f of['a','z']){const I=[],O=[];B.forEach((b,i)=>b[f]!=null&&(i%n===p?I:O).push(b[f]));if(!I.length||!O.length)continue;const av=a=>a.reduce((x,y)=>x+y,0)/a.length,all=[...I,...O],m=av(all),sd=Math.sqrt(av(all.map(v=>(v-m)**2)));if(sd<m*.04)continue;const c=Math.abs(av(I)-av(O))/sd*Math.sqrt(I.length/all.length)*(f==='a'?.97:1);if(c>best.c+.02)best={c,n,p}}
  let T=B.map(b=>b.t),{n,p}=best;
  if(60/md>190){const h=p%2;T=T.filter((_,i)=>i%2===h);p=(p-h)/2;n=n>=4?n/2:4;md*=2}
  if(n===2)n=4;while(T[0]-md>-.02){T.unshift(Math.max(0,T[0]-md));p++}while(T.at(-1)+md<dur)T.push(T.at(-1)+md);
  return{beats:T,sig:n,db0:p%n}}
function mixBeats(ev,dur,tone){
  const N=ev.length,o=new Float32Array(N);for(let i=3;i<N;i++)o[i]=Math.max(0,Math.log(ev[i]+.004)-Math.log((ev[i-1]+ev[i-2]+ev[i-3])/3+.004));
  let m=0;for(const v of o)m+=v;m/=N;let sd=0;for(const v of o)sd+=(v-m)**2;sd=Math.sqrt(sd/N)||1;for(let i=0;i<N;i++)o[i]/=sd;
  const ac=l=>{let a=0;for(let i=l;i<N;i++)a+=o[i]*o[i-l];return a/(N-l)};let bl=50,bs=-1;for(let l=30;l<=100;l++){const w=Math.exp(-.5*(Math.log2(l/55)/.75)**2),s=(ac(l)+.5*ac(2*l))*w;if(s>bs){bs=s;bl=l}}
  const C=new Float32Array(N),B=new Int32Array(N).fill(-1);for(let i=0;i<N;i++){let b=0,bj=-1;for(let j=Math.max(0,i-2*bl);j<=i-(bl>>1);j++){const q=Math.log((i-j)/bl),v=C[j]-60*q*q;if(v>b){b=v;bj=j}}C[i]=o[i]+b;B[i]=bj}
  let i=N-1;for(let j=Math.max(0,N-bl);j<N;j++)if(C[j]>C[i])i=j;const T=[];while(i>=0){T.push(i/100);i=B[i]}T.reverse();if(T.length<8)return null;
  let p=0,ps=-1;for(let q=0;q<4;q++){let a=0;for(let j=q;j<T.length;j+=4){const i=Math.round(T[j]*100);if(tone){let u=0,v=0;for(let z=1;z<9;z++){u+=tone[i+z+1]||0;v+=tone[i-z-1]||0}a+=Math.max(0,Math.log((u+.02)/(v+.02)))}else a+=o[i]||0}if(a>ps){ps=a;p=q}}
  const md=med(T.slice(1).map((t,i)=>t-T[i]));while(T[0]-md>-.05){T.unshift(Math.max(0,T[0]-md));p++}while(T.at(-1)+md<dur)T.push(T.at(-1)+md);return{beats:T,sig:4,db0:p%4}}
async function sumEv(s,f){let o=null;for(const t of s.tracks){if(!f(t))continue;const i=await info(t.id);if(!i)continue;o||=new Float32Array(Math.ceil(s.dur*100));for(let j=0;j<o.length&&j<i.ev.length;j++)o[j]+=i.ev[j]**2}if(o)for(let j=0;j<o.length;j++)o[j]=Math.sqrt(o[j]);return o}
async function analyze(id){
  const s=S.get(id);let r=null;const ck=s.tracks.find(t=>t.g==='Clic'&&HAS.has(t.id));
  if(ck)r=clickBeats(await mono(ck.id),s.dur);
  if(!r){const e=await sumEv(s,t=>t.g==='Batería'||t.g==='Percusión')||await sumEv(s,t=>t.g!=='Guía'&&t.g!=='Clic');if(e)r=mixBeats(e,s.dur,await sumEv(s,t=>['Bajo','Teclas','Guitarras'].includes(t.g)))}
  if(r){s.beats=r.beats.map(t=>Math.round(t*1e4)/1e4);s.sig=r.sig;s.db0=r.db0;const d=s.beats.slice(1).map((t,i)=>t-s.beats[i]),m=med(d),ok=d.filter(x=>Math.abs(x-m)<m*.06);let b=60/(ok.reduce((a,x)=>a+x,0)/ok.length);b=Math.abs(b-Math.round(b))<.2?Math.round(b):Math.round(b*10)/10;s.bpm=b;s.vary=ok.length<d.length*.9}
  await nap();try{const k=await findKey(s);if(k&&!s.key)s.key=k}catch{}
  await findSecs(s);s.arr=null}
async function findSecs(s){
  const B=bars(s).filter(t=>t<s.dur-1);if(B.length<8)return;
  const V=B.map(()=>[]);for(const t of s.tracks){if(t.g==='Clic'||t.g==='Guía')continue;const i=await info(t.id);if(!i)continue;let pk=1e-4;const r=B.map((b,q)=>{const z=B[q+1]??s.dur;let a=0,n=0;for(let j=Math.round(b*100)+4;j<z*100-2&&j<i.ev.length;j++){a+=i.ev[j]**2;n++}const v=Math.sqrt(a/(n||1));if(v>pk)pk=v;return v});r.forEach((v,q)=>V[q].push(Math.max(-1.5,Math.log10(v/pk+1e-3)/1.2)))}
  if(!V[0].length)return;const D=V[0].length,mean=(a,b)=>{const o=Array(D).fill(0);a=Math.max(0,a);b=Math.min(V.length,b);for(let i=a;i<b;i++)for(let d=0;d<D;d++)o[d]+=V[i][d]/(b-a);return o},dist=(x,y)=>Math.sqrt(x.reduce((a,v,i)=>a+(v-y[i])**2,0)/Math.sqrt(D));
  const gd=s.tracks.find(t=>t.g==='Guía'&&HAS.has(t.id)),G=gd&&(await info(gd.id)).ev;let gm=0;if(G)for(const v of G)if(v>gm)gm=v;
  const nv=V.map((_,i)=>{if(i<2||i>V.length-2)return 0;let v=dist(mean(i-4,i),mean(i,i+4))+.6*dist(V[i-1],V[i]);
    if(G&&gm>.01){const a=B[i-1],b=B[i];let on=0,n=0,pr=0;for(let j=Math.round(a*100);j<b*100;j++,n++)if(G[j]>gm*.12)on++;const a0=B[i-2]??0;for(let j=Math.round(a0*100);j<a*100;j++)if(G[j]>gm*.12)pr++;if(on/n>.15)v+=.22+(pr/n<.05?.1:0)}return v});
  const m=nv.reduce((a,v)=>a+v,0)/nv.length,sd=Math.sqrt(nv.reduce((a,v)=>a+(v-m)**2,0)/nv.length),cut=[0],C=nv.map((v,i)=>[v,i]).filter(([v])=>v>m+.45*sd&&v>.12).sort((a,b)=>b[0]-a[0]);
  for(const[,i]of C)if(cut.every(c=>Math.abs(c-i)>=(c===0?2:4))&&cut.length<24)cut.push(i);cut.sort((a,b)=>a-b);
  const gp=[];s.secs=cut.map((c,i)=>{const v=mean(c,cut[i+1]??V.length);let g=gp.find(g=>dist(g.v,v)<.2);if(!g&&gp.length<26)gp.push(g={v,n:String.fromCharCode(65+gp.length)});return{id:uid(),t:i?Math.round(B[c]*1e4)/1e4:0,n:'Parte '+(g||gp[0]).n}})}
function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
  for(let l=2;l<=n;l<<=1){const a=-2*Math.PI/l,h=l>>1;for(let k=0;k<h;k++){const c=Math.cos(a*k),q=Math.sin(a*k);for(let i=k;i<n;i+=l){const u=i+h,x=re[u]*c-im[u]*q,y=re[u]*q+im[u]*c;re[u]=re[i]-x;im[u]=im[i]-y;re[i]+=x;im[i]+=y}}}}
async function findKey(s){
  let T=s.tracks.filter(t=>pitched(t.g)&&t.g!=='Voces'&&HAS.has(t.id)).slice(0,6);if(!T.length)T=s.tracks.filter(t=>pitched(t.g)&&HAS.has(t.id)).slice(0,3);if(!T.length)return'';
  const n=Math.floor(s.dur*SR/4),x=new Float32Array(n),sr=SR/4;for(const t of T){const a=await mono(t.id);for(let i=0;i<n&&i*4+3<a.length;i++)x[i]+=(a[i*4]+a[i*4+1]+a[i*4+2]+a[i*4+3])/4;await nap()}
  const N=8192,hop=Math.max(N/2,Math.floor((n-N)/220)),re=new Float64Array(N),im=new Float64Array(N),ch=new Float64Array(12),H=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N));let fr=0;
  for(let p=0;p+N<n;p+=hop){for(let i=0;i<N;i++){re[i]=x[p+i]*H[i];im[i]=0}fft(re,im);const g=k=>Math.hypot(re[k],im[k]);for(let k=Math.floor(60*N/sr);k<1500*N/sr;k++){const a=g(k-1),b=g(k),c=g(k+1);if(b>a&&b>=c&&b>.5){const f=(k+.5*(a-c)/(a-2*b+c||1))*sr/N,q=69+12*Math.log2(f/440),o=Math.round(q);if(Math.abs(q-o)<.35)ch[((o%12)+12)%12]+=Math.sqrt(b)/(1+f/700)}}if(++fr%20===0)await nap()}
  const KM=[5,2,3.5,2,4.5,4,2,4.5,2,3.5,1.5,4],Km=[5,2,3.5,4.5,2,4,2,4.5,3.5,2,1.5,4],cor=(K,t)=>{let a=0,b=0;for(let i=0;i<12;i++){a+=ch[i]/12;b+=K[i]/12}let z=0,u=0,v=0;for(let i=0;i<12;i++){const g=ch[(i+t)%12]-a,h=K[i]-b;z+=g*h;u+=g*g;v+=h*h}return z/Math.sqrt(u*v||1)};
  let r='',bs=.3;for(let t=0;t<12;t++)for(const[K,M]of[[KM,MAJ],[Km,MIN]]){const c=cor(K,t);if(c>bs){bs=c;r=M[t]}}return r}

/* ---------- tono y tempo (WSOLA en un worker) ---------- */
const WK=function(){self.onmessage=e=>{const{ch,p,k,tone}=e.data,al=2**(p/12),st=k*al,L=ch[0].length,M=Math.ceil(L*st),n=Math.round(L*k),W=tone?3072:1024,H=W/2,D=tone?800:220;
  const mix=ch.length>1?ch[0].map((v,i)=>v+ch[1][i]):ch[0],at=(a,i)=>i<0||i>=L?0:a[i],win=Float32Array.from({length:W},(_,i)=>.5-.5*Math.cos(2*Math.PI*(i+.5)/W)),out=ch.map(()=>new Float32Array(M+W));let pr=-H;
  for(let i=0;i*H<M+H;i++){const o=i*H-H,tg=Math.round(o/st);let b=tg;
    if(i&&st!==1){const nat=pr+H,S=(d,q)=>{let c=0,u=1e-9;for(let j=0;j<W;j+=q){const x=at(mix,d+j);c+=x*at(mix,nat+j);u+=x*x}return c/Math.sqrt(u)};let bs=-1e9;const A=tone?12:6,B=tone?12:6;
      for(let d=tg-D;d<=tg+D;d+=A){const v=S(d,B);if(v>bs){bs=v;b=d}}const c0=b;bs=-1e9;for(let d=c0-A;d<=c0+A;d+=2){const v=S(d,8);if(v>bs){bs=v;b=d}}}
    pr=b;ch.forEach((c,q)=>{const z=out[q];for(let j=0;j<W;j++){const y=o+j;if(y>=0&&y<z.length)z[y]+=at(c,b+j)*win[j]}})}
  const R=al===1?out.map(c=>c.slice(0,n)):out.map(c=>{const r=new Float32Array(n);let l1=0;const src=al>1?(()=>{const f=Math.min(1,1.0/al),y=new Float32Array(c.length);for(let i=0;i<c.length;i++){l1+=(c[i]-l1)*Math.min(1,f*1.25);y[i]=l1}return y})():c;
    for(let i=0;i<n;i++){const x=i*al,j=Math.floor(x),t=x-j,a=src[j-1]||0,b=src[j]||0,d=src[j+1]||0,g=src[j+2]||0;r[i]=b+.5*t*(d-a+t*(2*a-5*b+4*d-g+t*(3*(b-d)+g-a)))}return r});
  self.postMessage(R,R.map(r=>r.buffer))}};
function stretch(ch,p,k,tone){return new Promise((ok,no)=>{const u=URL.createObjectURL(new Blob(['('+WK+')()'],{type:'text/javascript'})),w=new Worker(u);w.onmessage=e=>{w.terminate();URL.revokeObjectURL(u);ok(e.data)};w.onerror=()=>{w.terminate();no(Error('worker'))};w.postMessage({ch,p,k,tone},ch.map(c=>c.buffer))})}
async function prepare(id,pg){
  const s=S.get(id),T=s.tracks.filter(t=>HAS.has(t.id)&&!HAS.has(vk(s,t)));let i=0;
  for(const t of T){pg?.(i++/T.length,t.n);const f=await info(t.id),ch=await slice(t.id,0,f.n),r=await stretch(ch,pitched(t.g)?s.tr||0:0,1/(s.sp||1),pitched(t.g));try{await saveAudio(vk(s,t),r,r[0].length)}catch(e){throw quota(e)}}
  for(const t of s.tracks){const now=vk(s,t);for(const k of[...HAS])if(k.startsWith(t.id+'@')&&k!==now)await dropAudio(k)}pg?.(1,'');usage()}

/* ---------- letra con notas ---------- */
const SOL={C:'Do',D:'Re',E:'Mi',F:'Fa',G:'Sol',A:'La',B:'Si'},ABC=Object.fromEntries(Object.entries(SOL).map(([a,b])=>[b,a]));
const RT0='(Sol|Do|Re|Mi|Fa|La|Si|[A-G])([#b♯♭]?)',CHR=new RegExp('^\\(?'+RT0+'((?:maj|min|m|M|dim|aug|sus|add|no|°|º|ø|\\+|-(?=\\d|$)|\\d|[#b](?=\\d)|\\([^()\\s]*\\)|\\/(?=\\d))*)(?:\\/'+RT0+')?\\)?$');
const abc=s=>{const m=CHR.exec(s),f=x=>x==='♯'?'#':x==='♭'?'b':x||'';return m?(ABC[m[1]]||m[1])+f(m[2])+(m[3]||'')+(m[4]?'/'+(ABC[m[4]]||m[4])+f(m[5]):''):null};
const FIL=/^([|\-–—%.:,/\\]+|\(?x\d+\)?|\(?\d+x\)?|N\.?C\.?)$/i;
function chLine(l){const o=[];let n=0;for(const m of l.matchAll(/[^\s|]+/g)){const c=abc(m[0]);if(c){o.push({p:m.index,c});n++}else if(FIL.test(m[0]))o.push({p:m.index,c:m[0],x:1});else{const q=m[0].split(/[-–—]/);if(q.length>1&&q.every(z=>abc(z))){q.forEach((z,i)=>o.push({p:m.index+i,c:abc(z)}));n+=q.length}else return null}}return n?o:null}
const SECR=/^(intro(ducci[oó]n)?|verso|estrofa|pre[\s-]?coro|coro|estribillo|puente|final|outro|interludio|instrumental|tag|verse|pre[\s-]?chorus|chorus|bridge|ending|solo|vamp|coda|espont[aá]neo|canci[oó]n|parte)\b[\s\da-zx().]{0,14}$/i;
const headOf=(l,names)=>{const t=l.trim().replace(/^[[{(]\s*|\s*[\])}:]+$/g,'').trim();if(!t||t.length>34||abc(t))return'';return names.has(norm(t))||SECR.test(t)&&t.split(/\s+/).length<4?t:''};
function parseHoja(txt,names=new Set()){
  const B=[];let b=null;const L=String(txt||'').replace(/\r/g,'').replace(/\t/g,'    ').replace(/ /g,' ').split('\n'),nb=n=>B.push(b={n,l:[]});
  for(let i=0;i<L.length;i++){const l=L[i].trimEnd();if(!l.trim())continue;const hd=headOf(l,names);if(hd){nb(hd);continue}if(!b)nb('');
    if([...l.matchAll(/\[([^\]]+)\]/g)].some(m=>abc(m[1].trim()))){const g=[];let p=0,c='';for(const m of l.matchAll(/\[([^\]]+)\]/g)){const t=l.slice(p,m.index);if(t||c)g.push({c,t});c=abc(m[1].trim())||m[1];p=m.index+m[0].length}g.push({c,t:l.slice(p)});b.l.push({g,only:!g.some(x=>/[^\s|\-–]/.test(x.t))});continue}
    const k=chLine(l);if(!k){b.l.push({g:[{c:'',t:l}]});continue}
    const nx=(L[i+1]||'').trimEnd();if(nx.trim()&&!chLine(nx)&&!headOf(nx,names)&&!/\[/.test(nx)){const c=k.filter(x=>!x.x),pd=nx.padEnd(c.at(-1).p+1),g=[];if(c[0].p)g.push({c:'',t:pd.slice(0,c[0].p)});c.forEach((x,j)=>g.push({c:x.c,t:pd.slice(x.p,c[j+1]?.p??pd.length)}));b.l.push({g});i++}
    else b.l.push({only:true,g:k.map(x=>({c:x.c,t:''}))})}
  return B.filter(x=>x.n||x.l.length)}
const hojaDe=s=>{if(s.hoja!=null)return s.hoja;const v=new Set(),o=[];for(const x of srt(s))if(!v.has(norm(x.n))){v.add(norm(x.n));o.push(x.n+'\n'+(x.x||''))}return o.join('\n\n')};
/* bloque que corresponde a una sección: mismo nombre, o el mismo sin número */
const SIN={chorus:'coro',estribillo:'coro',verse:'verso',estrofa:'verso',bridge:'puente',outro:'final',ending:'final','pre coro':'precoro','pre-coro':'precoro','pre-chorus':'precoro','pre chorus':'precoro'};
const base=n=>{const t=norm(n).replace(/[\s\d().x]+$/,'');return SIN[t]||t};
const blk=(B,n)=>{let i=B.findIndex(b=>norm(b.n)===norm(n));if(i>=0)return i;const num=(/\d+/.exec(n)||[])[0];i=num?B.findIndex(b=>base(b.n)===base(n)&&(/\d+/.exec(b.n)||[])[0]===num):-1;return i>=0?i:B.findIndex(b=>base(b.n)===base(n)&&(!num||!/\d/.test(b.n)))};
const DG=['1','b2','2','b3','3','4','#4','5','b6','6','b7','7'];
function nota(c,tr,key){if(!abc(c))return c;const t=trCh(c,tr,key);if(V.n==='do')return t.replace(/(^|\/)([A-G])/g,(m,a,n)=>a+SOL[n]);if(V.n==='num'&&key){const k=ix(key);return t.replace(/(^|\/)([A-G][#b]?)/g,(m,a,n)=>a+DG[(ix(n)-k+12)%12])}return t}
function lineEl(l,tr,key){
  const has=l.g.some(g=>g.c);if(V.q==='letra'){if(l.only)return null;return el('div',{className:'ln',style:'white-space:pre-wrap'},l.g.map(g=>g.t).join('').replace(/\s{2,}/g,' ').trim())}
  if(V.q==='notas'){if(!has)return null;const d=el('div',{className:'ln only'});for(const g of l.g)if(g.c)d.append(el('span',{className:'sg'},el('i',{},nota(g.c,tr,key))));return d}
  if(!has)return el('div',{className:'ln',style:'white-space:pre-wrap'},l.g.map(g=>g.t).join(''));
  const d=el('div',{className:'ln'+(l.only?' only':'')});let w=null;for(const g of l.g)(l.only?['']:g.t.match(/\S+\s*|\s+/g)||['']).forEach((t,i)=>{if(!w||w.z){w=el('span',{className:'w'});d.append(w)}w.append(el('span',{className:'sg'},el('i',{},i||!g.c?'':nota(g.c,tr,key)),el('u',{},t)));if(l.only||/\s$/.test(t))w.z=true});return d}

/* ---------- interfaz ---------- */
const ico=d=>{const N='http://www.w3.org/2000/svg',s=document.createElementNS(N,'svg'),p=document.createElementNS(N,'path');s.setAttribute('class','i');s.setAttribute('viewBox','0 0 24 24');p.setAttribute('d',d);s.append(p);return s};
const ib=(lab,d,f,dis)=>{const b=el('button',{type:'button','aria-label':lab,title:lab,onclick:f,disabled:!!dis});b.append(ico(d));return b};
const UP='M6 15l6-6 6 6',DN='M6 9l6 6 6-6',XX='M6 6l12 12M18 6L6 18',LF='M15 5l-7 7 7 7',RT='M9 5l7 7-7 7',PL='M12 5v14M5 12h14';
const fdate=d=>{if(!d)return'';const[y,m,a]=d.split('-').map(Number);return new Date(y,m-1,a).toLocaleDateString('es-PR',{weekday:'short',day:'numeric',month:'short'})};
function drawList(){
  const A=alive(L).sort((a,b)=>(b[1].date||'').localeCompare(a[1].date||''));if(!L.has(P.set)||L.get(P.set).del)P.set=A[0]?.[0]||null;
  $('tSet').setAttribute('aria-pressed',list==='set');$('tLib').setAttribute('aria-pressed',list==='lib');$('setBar').hidden=list!=='set';$('libBar').hidden=list!=='lib';
  $('setSel').replaceChildren(...(A.length?A.map(([id,s])=>el('option',{value:id,selected:id===P.set},[s.name,fdate(s.date)].filter(Boolean).join(' · '))):[el('option',{},'Sin repertorios')]));$('setEd').disabled=!P.set;$('setEd').textContent=edSet?'Listo':'Editar';
  const k=[],sub=s=>el('small',{},s.med?'Medley':[s.artist,curK(s),curB(s)&&curB(s)+' BPM'].filter(Boolean).join(' · '));const nm=(id,s)=>el('span',{},s.title,sub(s));
  if(list==='set'){const s=L.get(P.set),I=(s?.items||[]).filter(x=>S.has(x.song)&&!S.get(x.song).del);
    I.forEach((x,i)=>{const li=el('li',{className:item===x.id?'on':''},el('button',{className:'g',onclick:()=>open(x.song,x.id)},nm(x.song,S.get(x.song))));const mv=d=>()=>{s.items=I;const[q]=I.splice(i,1);I.splice(i+d,0,q);save('sets',P.set);drawList()};
      if(edSet)li.append(ib('Subir',UP,mv(-1),!i),ib('Bajar',DN,mv(1),i===I.length-1),ib('Quitar del repertorio',XX,()=>{s.items=I.filter(q=>q!==x);save('sets',P.set);drawList()}));k.push(li)});
    if(edSet&&s)k.push(el('li',{},el('button',{style:'margin:8px;background:var(--up);color:var(--ink);padding:0 13px',onclick:()=>setForm(P.set)},'Nombre, fecha y final')));
    if(!I.length)k.unshift(el('li',{className:'dim',style:'padding:14px'},s?'Repertorio vacío. En Canciones, toca + para añadir aquí.':'Toca + para crear tu primer repertorio.'));
  }else{const q=norm($('q').value),B=alive(S).filter(([,s])=>norm(s.title+' '+s.artist).includes(q)).sort((a,b)=>a[1].title.localeCompare(b[1].title,'es'));
    for(const[id,s]of B)k.push(el('li',{className:!item&&cur===id?'on':''},el('button',{className:'g',onclick:()=>open(id,null)},nm(id,s)),ib('Añadir al repertorio: '+s.title,PL,()=>{if(!P.set)return setForm(null,id);const l=L.get(P.set);l.items.push({id:uid(),song:id});save('sets',P.set);say('Añadida a '+l.name,2500)})));
    if(!B.length)k.push(el('li',{className:'dim',style:'padding:14px'},'No hay canciones con ese nombre.'))}
  $('list').replaceChildren(...k)}
async function open(id,it){
  if(E.on&&id!==cur)pause();document.body.classList.add('st8');const same=cur===id;cur=id;item=it||null;
  await reload(!same);if(pad&&S.get(id))padOn(curK(S.get(id)));drawAll();cast(true)}
async function reload(reset){E.segs=segsOf(cur);E.id=cur;if(reset||!E.segs[E.at.ai]){E.at={ai:0,f:E.segs[0]?.s||0};E.loop=null;E.q=null}for(const i of srcs(cur))for(const t of S.get(i).tracks)await info(t.id)}
function edited(){ /* cambió la estructura: detiene y redibuja */if(E.on)pause();save('songs',cur);reload(false).then(drawAll)}
const hop=d=>{const I=(L.get(P.set)?.items||[]).filter(x=>S.has(x.song)&&!S.get(x.song).del),i=I.findIndex(x=>x.id===item),n=I[i+d];if(i<0||!n)return false;open(n.song,n.id);return true};
function setTab(t){tab=t;drawAll()}
function drawAll(){drawList();drawMain()}
function drawMain(){
  const s=S.get(cur),ok=s&&!s.del;for(const i of['tabs','tl','tr'])$(i).hidden=!ok;$('hello').hidden=!!ok;$('vPlay').hidden=!ok||tab!=='play';$('vMix').hidden=!ok||tab!=='mix';$('tl').classList.toggle('mini',tab==='play');$('tl').hidden=!ok||tab==='mix'||tab==='txt';$('vEdit').hidden=!ok||tab!=='edit';$('vTxt').hidden=!ok||tab!=='txt';
  $('ti').textContent=ok?s.title:'Elige una canción';$('me').textContent=ok?(s.med?srcs(cur).map(i=>S.get(i)).map(q=>`${q.title}: ${[curK(q),curB(q)&&curB(q)+' BPM'].filter(Boolean).join(', ')}`).join(' · '):[s.artist,curK(s),curB(s)&&curB(s)+' BPM',(s.sig||4)+' tiempos',s.vary&&'tempo variable'].filter(Boolean).join(' · ')):'';
  if(!ok){banner();return}
  for(const b of $('tabs').querySelectorAll('[data-t]'))b.setAttribute('aria-pressed',b.dataset.t===tab);$('bKey').hidden=!!s.med;
  timeline();if(tab==='play')pads();if(tab==='mix')mixer();if(tab==='edit')editor();if(tab==='txt')words();banner();ui()}
function banner(){
  const B=$('ban'),sp=B.firstElementChild,b=B.lastElementChild;let t='',l='',f=null;const m=cur&&S.has(cur)?miss(cur):[],u=cur&&S.has(cur)?unprep(cur):[];
  if(m.length){t=`Faltan ${m.length} pistas en este dispositivo`;l='Cargar audio';f=()=>openAdd({id:m[0][0],mode:'match'})}
  else if(u.length){t='Este dispositivo aún no tiene listo ese tono o tempo';l='Preparar';f=async()=>{b.disabled=true;try{for(const i of u)await prepare(i,(p,n)=>sp.textContent=`Preparando ${Math.round(p*100)} %`)}catch(e){say(e?.msg||'No se pudo preparar.')}b.disabled=false;drawMain()}}
  else if(live?.on&&live.by!==ME&&Date.now()-(live.ts||0)<3*36e5){t='En vivo: '+live.title;l='Ver atril';f=()=>stage(true)}
  B.hidden=!t;sp.textContent=t;b.textContent=l;b.onclick=f}
let X=[],TW=0;
function timeline(){
  const G=E.segs,box=$('tl'),tot=G.reduce((a,g)=>a+g.e-g.s,0)/SR;TW=Math.min(9000,Math.max(box.clientWidth||300,tot*(innerWidth<700?7:5),G.length*74));let x=0;
  const raw=G.map(g=>(g.e-g.s)/SR);X=raw.map(d=>{const w=d/tot*TW,r={x,w};x+=w;return r});
  const cv=el('canvas',{'aria-hidden':'true'}),dp=Math.min(2,devicePixelRatio||1,16000/TW),h=tab==='play'?80:innerWidth<700?88:118;cv.width=TW*dp;cv.height=h*dp;const c=cv.getContext('2d');c.scale(dp,dp);
  G.forEach((g,i)=>{const q=S.get(g.sid),sp=q.sp||1,ev=q.tracks.filter(t=>t.g!=='Clic'&&t.g!=='Guía').map(t=>INF.get(t.id)?.ev).filter(Boolean),a=g.s/SR*sp,b=g.e/SR*sp;c.fillStyle=g.c;c.globalAlpha=.28;c.fillRect(X[i].x,0,X[i].w,h);c.globalAlpha=1;
    const k=SR/sp;c.fillStyle='#ffffff26';for(const t of bars(q))if(t>=a-1e-3&&t<b)c.fillRect(X[i].x+(t-a)/(b-a)*X[i].w,0,1,h);
    c.fillStyle='#eefaf6';for(let x=0;x<X[i].w;x+=3){const t0=Math.floor((a+(b-a)*x/X[i].w)*100),t1=Math.max(t0+1,Math.floor((a+(b-a)*(x+3)/X[i].w)*100));let m=0;for(const e of ev){let v=0;for(let j=t0;j<t1;j+=2)if(e[j]>v)v=e[j];m+=v*v}const y=Math.min(1,Math.sqrt(m)*2.2)*(h-12);c.fillRect(X[i].x+x,(h-y)/2,2,Math.max(1,y))}});
  cv.onclick=e=>{const r=cv.getBoundingClientRect(),p=e.clientX-r.left,i=Math.max(0,X.findLastIndex?.(z=>z.x<=p)??0),g=G[i];if(!g)return;if(E.on)return jump(i);E.at={ai:i,f:g.s+(p-X[i].x)/X[i].w*(g.e-g.s)};ui()};
  const T=$('tlin');T.style.width=TW+'px';T.replaceChildren(cv,...G.map((g,i)=>el('button',{className:'s',c:g.c,style:`left:${X[i].x}px;width:${X[i].w}px;--c:${g.c}`,title:g.n,onclick:()=>jump(i)},g.n)),el('div',{id:'ph'}))}
function pads(){$('pads').replaceChildren(...E.segs.map((g,i)=>el('button',{type:'button',c:g.c,onclick:()=>jump(i)},g.n)))}
function ui(){
  const w=where();$('nN').textContent=E.segs[w.ai]?.n||'';$('nX').textContent=E.segs[E.q??nxt(w.ai)]?.n||'Fin';for(const B of[$('tlin').querySelectorAll('.s'),$('pads').children])[...B].forEach((b,i)=>{b.classList.toggle('on',i===w.ai);b.classList.toggle('q',i===E.q);b.classList.toggle('lp',i===E.loop)});
  $('play').setAttribute('aria-label',E.on?'Pausar':'Tocar');$('play').firstElementChild.firstElementChild.setAttribute('d',E.on?'M6 4h4v16H6zM14 4h4v16h-4z':'M7 4l13 8-13 8z');
  $('lp').setAttribute('aria-pressed',E.loop!=null);$('bPad').setAttribute('aria-pressed',!!pad);$('bTx').setAttribute('aria-pressed',!!P.tx);$('bTx').disabled=!db;$('bTx').hidden=!!window.ZAMAR_NUBE&&!window.ZAMAR_NUBE.director;
  for(const b of $('jm').children)b.setAttribute('aria-pressed',b.dataset.j===P.jump);const I=(L.get(P.set)?.items||[]).filter(x=>S.has(x.song)&&!S.get(x.song).del),i=I.findIndex(x=>x.id===item);$('pv').disabled=i<1;$('nx').disabled=i<0||i>=I.length-1}
let mts=[],lastAi=-1,ft=0;
function frame(t){
  requestAnimationFrame(frame);if(t-ft<33)return;ft=t;if(!$('stage').hidden&&rem)drawStage(where());if(!cur||!E.segs.length)return;const w=where(),g=E.segs[w.ai],z=X[w.ai];if(!g||!z)return;
  const px=z.x+(w.f-g.s)/(g.e-g.s)*z.w,ph=$('ph');if(ph)ph.style.transform=`translateX(${px}px)`;
  if(E.on){const b=$('tl');if(b.scrollWidth>b.clientWidth&&(px<b.scrollLeft||px>b.scrollLeft+b.clientWidth*.75))b.scrollLeft=px-b.clientWidth*.25}
  let el0=w.f-g.s,tot=0;E.segs.forEach((q,i)=>{tot+=q.e-q.s;if(i<w.ai)el0+=q.e-q.s});const ck=mmss(el0/SR);if(ck!==frame.c||tot!==frame.o){frame.c=ck;frame.o=tot;$('clock').replaceChildren(ck,el('small',{},'de '+mmss(tot/SR)))}
  if(w.ai!==lastAi){lastAi=w.ai;ui();if(E.on)cast(true)}
  {const lf=String(Math.ceil((g.e-w.f)/SR));if(lf!==frame.l){frame.l=lf;$('nL').textContent=lf}}
  if(tab==='mix')for(const m of mts){let v=0;if(E.on)for(const x of m.t){if(x.sid!==g.sid)continue;const q=ST.get(x.t.id),e=INF.get(x.t.id)?.ev;if(q&&e)v=Math.max(v,(e[Math.floor(w.f/SR*(S.get(x.sid).sp||1)*100)]||0)*q.g.gain.value)}m.v=Math.max(v,(m.v||0)*.8);const y=Math.min(1,Math.sqrt(m.v)*1.7);m.n.style.clipPath=`inset(${100-y*100}% 0 0 0)`}
  if(!$('stage').hidden&&!rem&&!pick)drawStage(w)}
requestAnimationFrame(frame);
function mixer(){
  const s=S.get(cur),T=tracksOf(cur),two=srcs(cur).length>1;mts=[];$('mv').textContent=P.groups?'Ver pistas':'Ver grupos';
  const outs=t=>{const o=el('select',{'aria-label':'Salida de '+t.n},el('option',{value:'LR'},'L+R'),...Array.from({length:Math.max(NO,+t.o||2)},(_,i)=>el('option',{value:String(i+1)},i===0?'Solo L':i===1?'Solo R':'Sal. '+(i+1))));o.value=t.o||'LR';return o};
  const strip=(n,c,v,vals,set,tk,extra)=>{const f=el('input',{type:'range',min:0,max:1,step:.01,value:v,'aria-label':'Volumen de '+n});f.oninput=()=>set({v:+f.value});f.ondblclick=()=>{f.value=.8;set({v:.8})};const i=el('i');if(tk)mts.push({n:i,t:tk});
    const tg=(k,l,a,cl)=>{const b=el('button',{type:'button',className:cl||'','aria-pressed':!!vals[k],'aria-label':a+' '+n},l);b.onclick=()=>{const z=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',z);set({[k]:z})};return b};
    return el('div',{className:'st',c},el('b',{title:n},n),el('div',{className:'fd'},f,tk&&el('div',{className:'mt'},i)),vals&&el('div',{className:'row'},tg('m','M','Silenciar'),'s'in vals?tg('s','S','Solo','so'):null),extra)};
  let k;
  if(P.groups){const gs=GR.map(g=>g[0]).filter(g=>T.some(x=>x.t.g===g));k=gs.map(g=>{const own=srcs(cur),a=S.get(own[0]).gm?.[g]||{};return strip(g,gcol(g),a.v??1,{m:a.m},d=>{for(const i of own){const q=S.get(i);q.gm||={};q.gm[g]={v:1,...q.gm[g],...d};saveSoon(i)}levels()},T.filter(x=>x.t.g===g))})}
  else k=T.map(x=>{const t=x.t,set=d=>{const q=S.get(x.sid);if(t.gen){q.clk={v:.6,m:true,o:'LR',...q.clk,...d};Object.assign(t,d)}else Object.assign(q.tracks.find(z=>z.id===t.id),d);saveSoon(x.sid);levels()};const o=outs(t);o.onchange=()=>set({o:o.value});return strip(t.n+(two?' ('+S.get(x.sid).title+')':''),gcol(t.g),t.v??.8,{m:t.m,s:!!t.s},set,[x],o)});
  k.push(strip('Pad','#a5c8c6',P.pad,null,d=>{P.pad=d.v;keep();if(pad)pad.g.gain.setTargetAtTime(d.v**2,ctx.currentTime,.05)}),strip('General','#eefaf6',P.master,null,d=>{P.master=d.v;keep();if(mas)mas.gain.setTargetAtTime(d.v,ctx.currentTime,.02)}));
  const y=$('mix').scrollLeft;$('mix').replaceChildren(...k);$('mix').scrollLeft=y}

/* orden con chips, para arreglo y medley */
function order(A,name,color,done){const box=el('div',{className:'f'}),ch=el('div',{className:'chips'}),ac=el('div',{className:'row wrap'});let sel=-1;const dr=()=>{ch.replaceChildren(...A.map((x,i)=>el('button',{type:'button',c:color(x),className:i===sel?'sel':'','aria-pressed':false,style:`--c:${color(x)};background:${color(x)};color:#fff`,onclick:()=>{sel=sel===i?-1:i;dr()}},name(x))));const mv=d=>()=>{const[q]=A.splice(sel,1);sel+=d;A.splice(sel,0,q);done();dr()};
    ac.replaceChildren(...(sel<0||!A[sel]?[el('span',{className:'dim'},A.length?'Toca una parte para moverla, repetirla o quitarla.':'Vacío.')]:[ib('Mover antes',LF,mv(-1),!sel),ib('Mover después',RT,mv(1),sel===A.length-1),el('button',{type:'button',onclick:()=>{A.splice(sel+1,0,typeof A[sel]==='object'?{...A[sel]}:A[sel]);done();dr()}},'Repetir'),el('button',{type:'button',onclick:()=>{A.splice(sel,1);sel=-1;done();dr()}},'Quitar')]))};dr();box.append(ch,ac);box.dr=dr;return box}
let taps=[];
function editor(){
  const s=S.get(cur),V=$('vEdit');V.className='pad';
  const del=el('button',{className:'x err'},'Borrar canción');del.onclick=()=>{if(del.dataset.a){const id=cur;if(E.on)pause();s.del=true;for(const t of s.tracks||[]){dropAudio(t.id);for(const k of[...HAS])if(k.startsWith(t.id+'@'))dropAudio(k)}if(s.demo)ls.set('nodemo',1);s.tracks=s.med?s.tracks:[];s.beats=[];save('songs',id);cur=item=null;E.segs=[];document.body.classList.remove('st8');drawAll();usage()}else{del.dataset.a=1;del.textContent='¿Seguro? Toca otra vez';setTimeout(()=>{del.dataset.a='';del.textContent='Borrar canción'},3500)}};
  const fld=(l,v,f,p={})=>{const i=el('input',{value:v??'',...p});i.onchange=()=>f(i.value);return el('label',{},l,i)};
  const gen=el('div',{className:'f'},el('h3',{},'Datos'),fld('Título',s.title,v=>{if(v.trim()){s.title=v.trim();save('songs',cur);drawList();$('ti').textContent=s.title}},{maxLength:120}));
  if(s.med){const M=s.med;V.replaceChildren(el('div',{className:'ed'},gen,el('div',{},el('h3',{},'Orden del medley'),order(M,x=>S.get(x.song)?.secs.find(z=>z.id===x.sec)?.n||'Falta',x=>sc(S.get(x.song)?.secs.find(z=>z.id===x.sec)?.n),()=>{if(E.on)pause();save('songs',cur);reload(false).then(()=>{timeline();pads();ui()})}))),del);return}
  const key=el('select',{},el('option',{value:''},'Sin definir'),...MAJ.concat(MIN).map(k=>el('option',{value:k},k)));key.value=s.key||'';key.onchange=()=>{s.key=key.value;save('songs',cur);drawMain()};
  const sig=el('select',{},...[3,4,6].map(n=>el('option',{value:n},n+' tiempos')));sig.value=s.sig||4;sig.onchange=()=>{s.sig=+sig.value;edited()};
  const setB=b=>{const d=bars(s)[0]||0;s.bpm=b;s.beats=null;s.b0=d;s.vary=false;edited()};
  const tap=el('button',{type:'button'},'Marcar tempo');tap.onclick=()=>{const t=performance.now();if(t-(taps.at(-1)||0)>2000)taps=[];taps.push(t);if(taps.length>3){const b=Math.round(6e4*(taps.length-1)/(t-taps[0]));tap.textContent=b+' BPM';clearTimeout(tap.t);tap.t=setTimeout(()=>setB(b),1500)}else tap.textContent='Sigue… '+taps.length};
  const at=()=>{const w=where();return w.f/SR*(s.sp||1)};
  const an=el('button',{type:'button'},'Analizar otra vez');an.onclick=async()=>{if(!an.dataset.a&&s.secs.some(x=>x.x||!/^Parte|^Canción/.test(x.n))){an.dataset.a=1;an.textContent='Borra tus secciones. ¿Seguro?';setTimeout(()=>{an.dataset.a='';an.textContent='Analizar otra vez'},4000);return}if(E.on)pause();an.disabled=true;an.textContent='Analizando…';await nap();s.key='';try{await analyze(cur);edited()}catch{say('No se pudo analizar.');drawMain()}};
  gen.append(fld('Artista',s.artist,v=>{s.artist=v.trim();save('songs',cur);drawList()},{maxLength:120}),el('div',{className:'g3'},el('label',{},'Tono original',key),fld('BPM',s.bpm||'',v=>{v=parseFloat(v.replace(',','.'));if(v>=30&&v<=260)setB(v)},{inputMode:'decimal'}),el('label',{},'Compás',sig)),el('div',{className:'row wrap'},tap,el('button',{type:'button',onclick:()=>{const t=at(),b=beats(s);if(s.beats?.length){let i=b.reduce((a,c,j)=>Math.abs(c-t)<Math.abs(b[a]-t)?j:a,0);s.db0=i%(s.sig||4)}else s.b0=t;edited()}},'El tiempo 1 va aquí'),an));
  srt(s);const bar=d=>i=>()=>{const x=s.secs[i],b=bars(s),lo=s.secs[i-1].t+.1,hi=secEnd(s,i)-.1;let j=b.length?b.reduce((a,c,q)=>Math.abs(c-x.t)<Math.abs(b[a]-x.t)?q:a,0):0;const t=b.length?b[j+d]:x.t+d;if(t>lo&&t<hi){x.t=t;edited()}};
  const ren=(x,v)=>{v=v.trim();if(!v||v===x.n)return;const o=x.n;if(/^Parte [A-Z]$/.test(o))for(const q of s.secs)if(q.n===o)q.n=v;x.n=v;edited()};
  const secs=el('div',{},el('h3',{},'Secciones'),el('p',{className:'dim'},'Al nombrar una “Parte”, cambian todas las que suenan parecido.'),...s.secs.map((x,i)=>{const n=el('input',{value:x.n,maxLength:30,'aria-label':'Nombre de la sección en '+mmss(x.t),list:'dn'});n.onfocus=()=>n.select();n.onchange=()=>ren(x,n.value);return el('div',{className:'se',c:sc(x.n)},el('i'),n,el('time',{},mmss(x.t)),el('div',{className:'row'},ib('Empezar un compás antes',LF,bar(-1)(i),!i),ib('Empezar un compás después',RT,bar(1)(i),!i),ib('Quitar sección',XX,()=>{s.secs.splice(i,1);if(s.arr)s.arr=s.arr.filter(q=>q!==x.id);edited()},!i)))}),
    el('button',{type:'button',style:'margin-top:8px',onclick:()=>{const t=snap(s,at());if(s.secs.some(x=>Math.abs(x.t-t)<.2))return say('Ya hay una sección ahí. Mueve el cursor en la línea de arriba.');const i=s.secs.findLastIndex(x=>x.t<t),n={id:uid(),t,n:'Coro'};const p=s.secs[i];s.secs.push(n);if(s.arr){const a=[];for(const q of s.arr){a.push(q);if(q===p?.id)a.push(n.id)}s.arr=a}edited()}},'Añadir sección en el cursor'));
  const A=s.arr||s.secs.map(x=>x.id),nm=id=>s.secs.find(x=>x.id===id)?.n||'?';
  const ar=el('div',{className:'f'},el('h3',{},'Arreglo'),order(A,nm,x=>sc(nm(x)),()=>{s.arr=A.length?A:null;if(E.on)pause();save('songs',cur);reload(false).then(()=>{timeline();pads();ui()})}),el('div',{className:'row'},el('button',{type:'button',disabled:!s.arr,onclick:()=>{s.arr=null;edited()}},'Volver al orden original')));
  const tr=el('div',{},el('h3',{},'Pistas'),...s.tracks.map(t=>{const n=el('input',{value:t.n,maxLength:60,'aria-label':'Nombre de pista'}),g=el('select',{'aria-label':'Grupo de '+t.n},...GR.map(q=>el('option',{},q[0])));g.value=t.g;n.onchange=()=>{t.n=n.value.trim()||t.n;save('songs',cur)};g.onchange=()=>{t.g=g.value;edited()};const b=ib('Quitar pista '+t.n,XX,()=>{if(!b.dataset.a){b.dataset.a=1;b.style.background='var(--go)';return setTimeout(()=>{b.dataset.a='';b.style.background=''},3000)}s.tracks=s.tracks.filter(q=>q!==t);dropAudio(t.id);edited()});return el('div',{className:'tk'},n,g,b)}),el('button',{type:'button',style:'margin-top:8px',onclick:()=>openAdd({id:cur,mode:'more'})},'Añadir pistas'));
  V.replaceChildren(el('div',{className:'ed'},secs,el('div',{className:'f'},gen,ar),tr),del)}
function words(){
  const s=S.get(cur),Z=$('vTxt');Z.className='pad';if(s.med){Z.replaceChildren(el('p',{className:'dim'},'El medley usa la letra escrita en cada canción original.'));return}
  const t=el('textarea',{id:'hoja',value:hojaDe(s),spellcheck:false,maxLength:40000,placeholder:'Verso 1\nG        D/F#\nPega aquí la letra'}),inf=el('p',{className:'dim',role:'status'}),names=()=>new Set(s.secs.map(x=>norm(x.n)));
  const chk=()=>{const B=parseHoja(t.value,names()),f=[...new Set(s.secs.map(x=>x.n))].filter(n=>{const i=blk(B,n);return i<0||!B[i].l.length});inf.textContent=f.length?'Todavía sin letra: '+f.join(', ')+'.':'Todas las secciones tienen su letra.'};
  const sv=()=>{if(t.value===hojaDe(s))return;s.hoja=t.value;save('songs',cur);drawStage.k='';cast()};let w=0;t.oninput=()=>{chk();clearTimeout(w);const id=cur;w=setTimeout(()=>{if(cur===id)sv()},900)};t.onchange=()=>{clearTimeout(w);sv()};
  Z.replaceChildren(el('div',{className:'f',style:'max-width:860px'},el('p',{className:'dim'},`Pega la canción completa en el tono original${s.key?' ('+s.key+')':''}. Pon el nombre de cada sección en su propia línea. Las notas pueden ir encima de la letra o entre corchetes: [G]Santo.`),t,inf,el('div',{className:'row'},el('button',{type:'button',className:'go',onclick:()=>{sv();V.q='todo';V.full=true;pick=cur;stage(false)}},'Ver cómo queda'))));chk()}

/* atril y transmisión */
let rem=false,pick=null,hand=0;
function stage(r){rem=r;if(r)pick=null;$('stage').hidden=false;$('sPn').hidden=true;drawStage.k='';sOpts();drawStage(where());wake()}
$('sX').onclick=()=>{$('stage').hidden=true;pick=null};$('bSt').onclick=()=>{pick=null;stage(!E.on&&!!(live?.on&&live.by!==ME))};
function sOpts(){
  for(const b of $('sVw').children)b.setAttribute('aria-pressed',b.dataset.v===V.q);$('sFu').value=V.full?1:0;$('sNt').value=V.n;$('stage').style.setProperty('--fs',V.fs+'px');
  const A=alive(S).filter(([,s])=>!s.med).sort((x,y)=>x[1].title.localeCompare(y[1].title,'es'));$('sSg').replaceChildren(el('option',{value:''},rem?'Seguir al director':'La que suena aquí'),...A.map(([id,s])=>el('option',{value:id},s.title)));$('sSg').value=pick||''}
const setV=d=>{Object.assign(V,d);ls.set('ver',V);hand=0;drawStage.k='';sOpts();drawStage(where())};
for(const b of $('sVw').children)b.onclick=()=>setV({q:b.dataset.v});
$('sOp').onclick=()=>{const p=$('sPn');sOpts();p.hidden=!p.hidden;$('sOp').setAttribute('aria-expanded',!p.hidden)};$('sFu').onchange=e=>setV({full:e.target.value==='1'});$('sNt').onchange=e=>setV({n:e.target.value});$('sA1').onclick=()=>setV({fs:Math.max(14,V.fs-2)});$('sA2').onclick=()=>setV({fs:Math.min(56,V.fs+2)});
$('sSg').onchange=e=>{pick=e.target.value||null;setV(pick&&V.q==='sec'?{q:'todo'}:{});$('sPn').hidden=true};
$('stage').addEventListener('pointerdown',e=>{if(!$('sPn').hidden&&!$('sPn').contains(e.target)&&!$('sOp').contains(e.target))$('sPn').hidden=true});
for(const e of['wheel','touchmove'])$('sTx').addEventListener(e,()=>hand=Date.now(),{passive:true});
function drawStage(w){
  let o;const pk=pick&&S.get(pick);
  if(pk&&!pk.del)o={title:pk.title,key:curK(pk),bpm:curB(pk),n:'',c:'#143a3f',nx:' ',tr:pk.tr||0,h:hojaDe(pk),s:pk,pk:1};
  else if(rem&&!live?.on)o={title:'ZAMAR',n:'Esperando…',c:'#143a3f',nx:' ',tr:0,h:'',wait:1};
  else if(rem){const s=S.get(live.song);o={...live,h:s?hojaDe(s):live.h||live.x||'',s,left:live.play?live.left-(Date.now()-live.rx)/1000:live.left,tr:live.tr||0}}
  else{const g=E.segs[w.ai];if(!g){$('sNow').textContent='Sin canción';$('sTx').replaceChildren();return}const q=S.get(g.sid),n=E.q!=null?E.q:nxt(w.ai);o={title:S.get(cur).title,key:curK(q),bpm:curB(q),n:g.n,c:g.c,nx:E.segs[n]?.n||'',left:(g.e-w.f)/SR,tr:q.tr||0,h:hojaDe(q),s:q}}
  const lf=o.nx===' '?'':String(Math.max(0,Math.ceil(o.left||0)));if($('sLf').textContent!==lf)$('sLf').textContent=lf;
  const full=V.full||o.pk,k1=JSON.stringify([o.title,o.h,o.key,o.tr,V,full?'':o.n]),k=k1+JSON.stringify([o.n,o.nx,o.bpm,o.c]);if(k===drawStage.k)return;const same=k1===drawStage.k1&&drawStage.k;drawStage.k=k;drawStage.k1=k1;
  const G=$('stage'),c=/^#[0-9a-f]{6}$/i.test(o.c)?o.c:'#143a3f';G.style.setProperty('--c',c);G.classList.toggle('sec',V.q==='sec'&&!o.pk);G.classList.toggle('one',!full);$('sHd').hidden=!!o.pk;
  $('sTi').textContent=o.title||'';$('sMe').textContent=[o.key,o.bpm&&o.bpm+' BPM'].filter(Boolean).join(' · ');$('sNow').textContent=o.n||'';$('sNx').textContent=o.nx===' '?'':o.nx?'Sigue: '+o.nx:'Última parte';
  const B=parseHoja(o.h,new Set((o.s?.secs||[]).map(x=>norm(x.n)).concat(norm(o.n||'')))),at=o.n&&!o.wait?blk(B,o.n):-1,T=$('sTx');
  if(!same||!full){const msg=o.wait?'Cuando el director transmita, aquí verás la canción. Abajo puedes escoger qué quieres ver.':B.some(b=>b.l.length)?'':'Esta canción todavía no tiene letra. El director la añade en la pestaña Letra.';
    if(msg)T.replaceChildren(el('p',{className:'dim'},msg));else if(!full&&at<0)T.replaceChildren(el('p',{className:'dim'},'Esta parte no tiene letra escrita.'));
    else T.replaceChildren(...(full?B:[B[at]]).map(b=>{const x=el('section',{c:sc(b.n||'x')},b.n?el('h4',{},b.n):null,...b.l.map(l=>lineEl(l,o.tr,o.key)).filter(Boolean));x.style.setProperty('--c',sc(b.n||'x'));return x}));if(!same)T.scrollTop=0}
  if(full&&at>=0)[...T.querySelectorAll('section')].forEach((x,i)=>{x.classList.toggle('on',i===at);if(i===at&&Date.now()-hand>6000)T.scrollTo({top:x.offsetTop-8,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches||!same?'auto':'smooth'})})}
function cast(){
  if(!P.tx||!db||!cur)return;const w=where(),g=E.segs[w.ai];if(!g)return;const q=S.get(g.sid),n=E.q!=null?E.q:nxt(w.ai);
  live={on:true,by:ME,ts:Date.now(),title:S.get(cur).title,song:g.sid,sec:g.sec,key:curK(q),bpm:curB(q),tr:q.tr||0,n:g.n,c:g.c,h:q.demo?hojaDe(q):'',nx:E.segs[n]?.n||'',left:(g.e-w.f)/SR,play:E.on};
  room?.emit('pos',live).catch(()=>{});push('live/now',live)}
const heard=(d)=>{if(!d||typeof d!=='object'||d.by===ME)return;if(live&&live.by===d.by&&d.ts<=live.ts)return;live={...d,rx:Date.now()};if(live.on&&P.tx){P.tx=false;keep();ui();say('Otra persona empezó a transmitir.')}banner()};
$('bTx').onclick=()=>{P.tx=!P.tx;keep();if(P.tx){cast();say('Transmitiendo. El grupo verá la sección actual en su atril.')}else if(db){live={on:false,by:ME,ts:Date.now()};room?.emit('pos',live).catch(()=>{});push('live/now',live)}ui()};

/* inicio */
function goHome(){const s=L.get(P.set),n=(s?.items||[]).filter(x=>S.has(x.song)&&!S.get(x.song).del).length,c=alive(S).length;$('mSub').textContent=s&&!s.del?[s.name,fdate(s.date),n===1?'1 canción':n+' canciones'].filter(Boolean).join(' · '):'Arma tu primer repertorio';$('mCnt').textContent=c===1?'1 canción':c+' canciones';$('home').hidden=false}
const leave=(l)=>{list=l;edSet=false;$('home').hidden=true;document.body.classList.toggle('st8',innerWidth>=700&&!!cur);drawAll()};
$('goH').onclick=goHome;$('mPlay').onclick=()=>{tab='play';leave('set')};$('mLib').onclick=()=>leave('lib');$('mAdd').onclick=()=>openAdd();$('mSt').onclick=()=>stage(!E.on);$('mHlp').onclick=()=>$('hlp').showModal();$('hOk').onclick=()=>$('hlp').close();
{const I=$('intro'),bye=()=>{I.classList.add('out');setTimeout(()=>I.remove(),500)};I.onclick=bye;let v=false;try{v=!!sessionStorage.getItem('z');sessionStorage.setItem('z',1)}catch{}if(v||location.hash==='#atril')I.remove();else setTimeout(bye,matchMedia('(prefers-reduced-motion:reduce)').matches?900:2300)}

/* diálogos */
$('bKey').onclick=()=>{const s=S.get(cur);$('kE').textContent='';$('kS').replaceChildren(...Array.from({length:12},(_,i)=>i-5).map(d=>el('option',{value:d},(s.key?kAt(s.key,d)+'  ':'')+(d?(d>0?'+':'−')+Math.abs(d)+' semitono'+(Math.abs(d)>1?'s':''):'original'))));$('kS').value=s.tr||0;$('kR').value=Math.round((s.sp||1)*100);$('kR').oninput();$('kP').hidden=true;$('kOk').disabled=false;$('dKey').showModal()};
$('kR').oninput=()=>{const s=S.get(cur),r=+$('kR').value/100;$('kO').textContent=s.bpm?Math.round(s.bpm*r*10)/10+' BPM':$('kR').value+' %'};
let wk=false;$('kX').onclick=()=>{if(!wk)$('dKey').close()};$('dKey').oncancel=e=>{if(wk)e.preventDefault()};
$('fKey').onsubmit=async e=>{e.preventDefault();const s=S.get(cur),o=[s.tr,s.sp],a=where(),pr=E.segs[a.ai]?(a.f-E.segs[a.ai].s)/(E.segs[a.ai].e-E.segs[a.ai].s):0;if(E.on)pause();wk=true;$('kOk').disabled=true;$('kP').hidden=false;s.tr=+$('kS').value;s.sp=+$('kR').value/100;
  try{await prepare(cur,p=>$('kP').value=p);save('songs',cur);await reload(false);const g=E.segs[a.ai];E.at={ai:a.ai,f:g.s+pr*(g.e-g.s)};if(pad)padOn(curK(s));$('dKey').close()}catch(x){[s.tr,s.sp]=o;$('kE').textContent=x?.msg||'No se pudo cambiar el tono en este dispositivo.'}wk=false;$('kOk').disabled=false;$('kP').hidden=true;drawAll()};
let mo=[],mb=null;
function medSide(sel,box){const id=$(sel).value,s=S.get(id);$(box).replaceChildren(...(s?srt(s).map(x=>el('button',{type:'button',c:sc(x.n),onclick:()=>{mo.push({song:id,sec:x.id});mb.dr()}},x.n)):[]));const a=S.get($('mA').value),b=S.get($('mB').value);if(a&&b)$('mH').textContent=[a,b].map(q=>`${q.title}: ${[curK(q)||'sin tono',curB(q)?curB(q)+' BPM':''].filter(Boolean).join(', ')}`).join(' · ')+((curK(a)!==curK(b)||curB(a)!==curB(b))?'. Para una transición limpia, iguala antes el tono y el tempo en cada canción.':'')}
$('med').onclick=()=>{const A=alive(S).filter(([,s])=>!s.med);if(A.length<2)return alertSide('Necesitas al menos dos canciones para un medley.');mo=[];$('mE').textContent='';$('mN').value='';for(const i of['mA','mB'])$(i).replaceChildren(...A.map(([id,s])=>el('option',{value:id},s.title)));$('mB').selectedIndex=1;mb=order(mo,x=>S.get(x.song).secs.find(z=>z.id===x.sec)?.n+' · '+S.get(x.song).title.slice(0,14),x=>sc(S.get(x.song).secs.find(z=>z.id===x.sec)?.n),()=>{});$('mO').replaceChildren(mb);medSide('mA','mAc');medSide('mB','mBc');$('dMed').showModal()};
const alertSide=t=>{$('sto').textContent=t;setTimeout(()=>{$('sto').textContent='';usage()},4000)};
$('mA').onchange=()=>medSide('mA','mAc');$('mB').onchange=()=>medSide('mB','mBc');$('mX').onclick=()=>$('dMed').close();
$('fMed').onsubmit=e=>{e.preventDefault();if(mo.length<2)return $('mE').textContent='Toca al menos dos secciones para armarlo.';const id=uid(),ds=mo.some(x=>S.get(x.song).demo),n=[...new Set(mo.map(x=>S.get(x.song).title))].join(' + ');S.set(id,{title:$('mN').value.trim()||n,artist:'',med:clone(mo),tracks:[],secs:[],...(ds?{demo:true}:{})});save('songs',id);const l=L.get(P.set);let it=null;if(l&&list==='set'){it=uid();l.items.push({id:it,song:id});save('sets',P.set)}$('dMed').close();tab='play';open(id,it)};
let sid=null,sadd=null;function setForm(id,add){sid=id;sadd=add;const s=L.get(id)||{};$('sN').value=s.name||'';$('sD').value=s.date||'';$('sA').value=s.auto?1:0;$('sDel').hidden=!id;$('sDel').textContent='Borrar';$('dSet').showModal()}
$('sC').onclick=()=>$('dSet').close();$('setNew').onclick=()=>setForm(null);$('setEd').onclick=()=>{edSet=!edSet;drawList()};
$('fSet').onsubmit=e=>{e.preventDefault();const id=sid||uid(),s=L.get(id)||{items:[]};Object.assign(s,{name:$('sN').value.trim()||'Repertorio',date:$('sD').value,auto:$('sA').value==='1'});if(sadd)s.items.push({id:uid(),song:sadd});L.set(id,s);P.set=id;keep();save('sets',id);list='set';$('dSet').close();drawAll()};
$('sDel').onclick=()=>{if($('sDel').textContent==='Borrar')return $('sDel').textContent='¿Seguro?';const s=L.get(sid);s.del=true;s.items=[];save('sets',sid);edSet=false;$('dSet').close();drawAll()};

/* controles */
$('add').onclick=()=>openAdd();$('tSet').onclick=()=>{list='set';drawList()};$('tLib').onclick=()=>{list='lib';edSet=false;drawList()};$('q').oninput=drawList;$('setSel').onchange=e=>{P.set=e.target.value;keep();drawAll()};
$('back').onclick=()=>document.body.classList.remove('st8');for(const b of $('tabs').querySelectorAll('[data-t]'))b.onclick=()=>setTab(b.dataset.t);
for(const b of $('jm').children)b.onclick=()=>{P.jump=b.dataset.j;keep();ui()};$('mv').onclick=()=>{P.groups=!P.groups;keep();mixer()};
$('play').onclick=()=>E.on?pause():start();$('sp').onclick=home;$('lp').onclick=loop;$('pv').onclick=()=>hop(-1);$('nx').onclick=()=>hop(1);$('bPad').onclick=()=>{pad?padOff():padOn(curK(S.get(srcs(cur)[0])));ui()};
addEventListener('keydown',e=>{if(e.target.closest('input,select,textarea,dialog')||!cur||!$('home').hidden&&e.key!=='Escape'||e.metaKey||e.ctrlKey||e.altKey)return;const w=where(),b=E.q??w.ai;
  if(e.key===' '){e.preventDefault();E.on?pause():start()}else if(e.key==='ArrowRight'||e.key==='PageDown'){e.preventDefault();jump(b+1)}else if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();jump(Math.max(0,b-1))}else if(/^[1-9]$/.test(e.key))jump(+e.key-1);else if(e.key.toLowerCase()==='l')loop();else if(e.key==='Escape')$('sX').click()});
let rz=0;new ResizeObserver(()=>{clearTimeout(rz);rz=setTimeout(()=>{if(cur&&E.segs.length){timeline();ui()}},150)}).observe($('pane'));
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&E.on){ctx.resume();wake()}});

/* ---------- canciones de muestra, generadas aquí ---------- */
async function demo(id,title,key,bpm,prog,plan,it){
  const bl=60/bpm*4,nb=plan.reduce((a,p)=>a+p[1],0),N=Math.round(nb*bl*SR),R=ix(key),T={Clic:new Float32Array(N),'Batería':new Float32Array(N),Bajo:new Float32Array(N),Piano:new Float32Array(N),Guitarra:new Float32Array(N)},hz=m=>440*2**((m-69)/12);
  const hit=(a,t,len,f)=>{const s=Math.round(t*SR),n=Math.min(len*SR,N-s);for(let j=0;j<n;j++)a[s+j]+=f(j/SR)};let rs=7;const rnd=()=>(rs=(rs*16807)%2147483647)/1073741823-1;
  let b=0;const secs=[],pass={};
  for(const[n,len,lv]of plan){secs.push({id:id+secs.length,t:Math.round(b*bl*1e4)/1e4,n,x:lv>1?`[${prog[0][2]}]Esta es la le[${prog[1][2]}]tra de muestra\n[${prog[2][2]}]con sus notas en[${prog[3][2]}]cima`:prog.map(c=>'['+c[2]+']').join(' ')});
    for(let k=0;k<len;k++,b++){const t=b*bl,q=bl/4,[d,mn]=prog[k%prog.length],r=40+((R+d-4+12)%12),C=[0,mn?3:4,7];
      for(let i=0;i<4;i++){const f=i?1175:1760;hit(T.Clic,t+i*q,.04,x=>.7*Math.sin(6.283*f*x)*Math.exp(-x*140));
        if(lv>1){if(i%2===0||lv>2&&i===3)hit(T['Batería'],t+i*q,.25,x=>.8*Math.sin(6.283*(48*x+6*(1-Math.exp(-x*30))))*Math.exp(-x*14));if(i%2)hit(T['Batería'],t+i*q,.2,x=>(.35*rnd()+.25*Math.sin(6.283*190*x))*Math.exp(-x*20))}
        if(lv>0)for(const h of[0,.5])hit(T['Batería'],t+(i+h)*q,.05,()=>0),hit(T['Batería'],t+(i+h)*q,.05,x=>.09*rnd()*Math.exp(-x*80));
        if(lv>1)for(const h of lv>2?[0,.5]:[0])hit(T.Bajo,t+(i+h)*q,q*(lv>2?.45:.9),x=>{const p=6.283*hz(r-12)*x;return.42*(Math.sin(p)+.4*Math.sin(2*p)+.15*Math.sin(3*p))*Math.min(1,x*200)*Math.exp(-x*2.2)})}
      for(const c of C)hit(T.Piano,t,bl,x=>{const p=6.283*hz(r+12+c)*x;return(lv>2?.15:.1)*(Math.sin(p)+.35*Math.sin(2*p)+.12*Math.sin(3*p))*Math.min(1,x*150)*Math.exp(-x*.9)*Math.min(1,(bl-x)*30)});
      if(lv>1)for(let i=0;i<8;i++)hit(T.Guitarra,t+i*q/2,q,x=>{const p=6.283*hz(r+24+[0,7,12,C[1]+12][i%4])*x;return.13*(Math.sin(p)+.5*Math.sin(2*p)+.3*Math.sin(3*p))*Math.exp(-x*6)});
      if(b%4===3)await nap()}}
  const tracks=[];for(const[n,a]of Object.entries(T)){await saveAudio(id+n,[a],N);tracks.push({id:id+n,n,f:n,g:n==='Piano'?'Teclas':guess(n),v:n==='Clic'?.5:.8,o:'LR'})}
  S.set(id,{title,artist:'Canción de muestra',demo:true,key,bpm,sig:4,tr:0,sp:1,dur:N/SR,db0:0,beats:Array.from({length:nb*4},(_,i)=>Math.round(i*bl/4*1e4)/1e4),tracks,secs,u:1});save('songs',id)}

/* ---------- arranque ---------- */
(async()=>{
  $('list').replaceChildren(el('li',{className:'dim',style:'padding:14px'},'Cargando…'));
  try{await idb();const K=await tx('meta','readonly',o=>o.getAllKeys()),V=await tx('meta','readonly',o=>o.getAll());K.forEach((k,i)=>{const[a,b]=k.split('/');COL[a]?.set(b,V[i])});for(const k of await tx('info','readonly',o=>o.getAllKeys()))HAS.add(k)}catch{noDisk=true;say('Este navegador no deja guardar audio: al cerrar la página habrá que cargarlo otra vez.',9000)}
  const MUS=location.hash==='#atril';if(MUS)stage(true);
  if(!MUS&&!ls.get('nodemo')&&!S.has('demoA')&&!alive(S).length){$('list').firstChild.textContent='Preparando dos canciones de muestra…';
    try{await demo('demoA','Muestra en Re','D',96,[[0,0,'D'],[7,0,'A'],[9,1,'Bm'],[5,0,'G']],[['Intro',2,1],['Verso 1',4,2],['Coro',4,3],['Puente',4,1],['Coro',4,3],['Final',2,0]]);await demo('demoB','Muestra en Sol','G',76,[[0,0,'G'],[5,0,'C'],[9,1,'Em'],[7,0,'D']],[['Intro',2,0],['Verso 1',4,1],['Pre-coro',2,2],['Coro',4,3],['Final',2,0]])}catch{}}
  if(!alive(L).length&&!L.size&&S.has('demoA')){L.set('demoS',{name:'Repertorio de muestra',date:'',demo:true,items:[{id:'i1',song:'demoA'},{id:'i2',song:'demoB'}]});save('sets','demoS')}
  drawAll();usage();goHome();const f=L.get(P.set)?.items?.find(x=>S.has(x.song)&&!S.get(x.song).del);if(f&&!cur){await open(f.song,f.id);if(innerWidth<700)document.body.classList.remove('st8')}
  const use=n=>window.claude?.use?claude.use(n).catch(()=>null):Promise.resolve(null);
  use('room').then(r=>{room=r;r?.on('pos',m=>{if(!m.sameTab)heard(m.data)},()=>room=null)});
  db=await use('db');if(!db)return;ui();
  for(const kind of['songs','sets']){let first=true;db.collection(kind).onSnapshot(q=>{const M=COL[kind],R=new Map(q.docs.map(d=>[d.id,d.data()]));let ch=false;
      for(const[id,d]of R){const l=M.get(id);if(!l||(d.u||0)>(l.u||0)){M.set(id,clone(d));put('meta',kind+'/'+id,clone(d)).catch(()=>{});ch=true;if(d.del&&l)for(const t of l.tracks||[])dropAudio(t.id)}}
      if(first&&!q.metadata.fromCache){first=false;for(const[id,l]of M)if(!l.demo&&(l.u||0)>(R.get(id)?.u||0))push(kind+'/'+id,clone(l))}
      if(ch){drawList();if(!$('stage').hidden){drawStage.k='';if($('sPn').hidden)sOpts()}if(!$('home').hidden)goHome();if(kind==='songs'&&cur&&!E.on&&!document.activeElement?.closest('#vEdit,#vTxt,dialog'))reload(false).then(drawMain)}},()=>say('Se perdió la conexión. Lo que está en este dispositivo sigue funcionando.'))}
  db.doc('live/now').onSnapshot(s=>{if(s.exists)heard(s.data())},()=>{});
})();
}
