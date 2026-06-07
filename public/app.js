// ============================================================
//  RT-710MBN Trainer — клиентская логика
//  1) Логика рации (режимы, частота, меню, SCAN/HAIL) — имитация
//  2) Настройка частоты — РЕАЛЬНО влияет на радиосеть
//  3) Голосовая связь WebRTC mesh — РЕАЛЬНО
//  Управление через Pointer Events (мышь + палец единым кодом)
// ============================================================

// ---------- СОСТОЯНИЕ РАЦИИ ----------
const state = {
  power: false,
  mode: 'CLR',          // CLR | SEC | AJ
  bank: 1,              // группа каналов 0-9 (первая цифра)
  ch: 2,                // последняя цифра канала 0-9
  freqHz: 146000000,    // текущая частота в Гц
  vol: 70,
  scan: false,
  hail: false,
  lite: true,
  inMenu: false,
  msg: '',
  editFreq: false,
  editDigits: null,     // массив цифр при вводе частоты
  editPos: 0,
};

const MIN_HZ = 30000000;       // 30 МГц
const MAX_HZ = 511993750;      // 511.99375 МГц
const STEP_HZ = 6250;          // шаг 6.25 кГц

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const lcd = $('lcd'), lcdMode=$('lcdMode'), lcdCh=$('lcdCh'),
      lcdFreq=$('lcdFreq'), lcdMsg=$('lcdMsg'), lcdBars=$('lcdBars');
const ledCLR=$('ledCLR'), ledSEC=$('ledSEC'), ledAJ=$('ledAJ');

// ---------- ДИСПЛЕЙ ----------
function fmtFreq(hz){
  // 146.000.00  (МГц.кГц.десятки Гц)
  const mhz = Math.floor(hz/1000000);
  const khz = Math.floor((hz%1000000)/1000);
  const rest= Math.floor((hz%1000)/10);
  return `${mhz}.${String(khz).padStart(3,'0')}.${String(rest).padStart(2,'0')}`;
}
function render(){
  if(!state.power){
    lcd.classList.add('off');
    lcdMode.textContent=''; lcdCh.textContent='';
    lcdFreq.textContent='OFF'; lcdMsg.textContent='';
    ledCLR.className=ledSEC.className=ledAJ.className='led';
    setBars(0);
    return;
  }
  lcd.classList.remove('off');
  lcdMode.textContent = state.mode + (state.mode==='AJ'?'-N':'');
  lcdCh.textContent = `${state.bank}${state.ch}`;

  if(state.editFreq){
    lcdFreq.textContent = state.editDigits.join('').replace(/(\d{3})(\d{3})(\d{2})/,'$1.$2.$3');
  } else {
    lcdFreq.textContent = fmtFreq(state.freqHz);
  }

  // индикаторы режима (подсветка соответствующего)
  ledCLR.className='led green'+(state.mode==='CLR'&&state.lite?' on':'');
  ledSEC.className='led amber'+(state.mode==='SEC'&&state.lite?' on':'');
  ledAJ.className ='led red'  +(state.mode==='AJ' &&state.lite?' on':'');
  ledCLR.classList.toggle('on', state.mode==='CLR');
  ledSEC.classList.toggle('on', state.mode==='SEC');
  ledAJ.classList.toggle('on',  state.mode==='AJ');

  let msg = state.msg;
  if(state.scan) msg = 'SCAN '+msg;
  if(state.hail) msg = 'HAIL '+msg;
  lcdMsg.textContent = msg.trim();
}
function setBars(n){
  lcdBars.innerHTML='';
  for(let i=0;i<5;i++){const b=document.createElement('i');if(i<n)b.className='on';lcdBars.appendChild(b);}
}
function flash(text,ms=2500){
  state.msg=text; render();
  clearTimeout(flash._t);
  flash._t=setTimeout(()=>{state.msg='';render();},ms);
}

// ---------- ИЗМЕНЕНИЕ ЧАСТОТЫ (реально влияет на сеть) ----------
function startFreqEdit(){
  if(!state.power)return;
  state.editFreq=true; state.editPos=0;
  // 8 цифр: МГцМГцМГц кГцкГцкГц десГцдесГц -> используем 8-значный ввод
  const f=String(Math.floor(state.freqHz/10)).padStart(8,'0');
  state.editDigits=f.split('');
  flash('ВВОД ЧАСТОТЫ',4000); render();
}
function freqDigit(delta){
  let d=parseInt(state.editDigits[state.editPos],10);
  d=(d+delta+10)%10;
  state.editDigits[state.editPos]=String(d);
  render();
}
function freqNext(){ state.editPos=(state.editPos+1)%8; }
function commitFreq(){
  let hz=parseInt(state.editDigits.join(''),10)*10;
  // округлить к шагу 6.25 кГц и зажать в диапазон
  hz=Math.round(hz/STEP_HZ)*STEP_HZ;
  hz=Math.max(MIN_HZ,Math.min(MAX_HZ,hz));
  state.freqHz=hz; state.editFreq=false; state.editDigits=null;
  flash('ЧАСТОТА OK');
  joinNet(); // <- РЕАЛЬНО: переход в новую радиосеть
}

// ---------- РЕЖИМЫ ----------
function setMode(m){
  if(!state.power)return;
  state.mode=m; flash(m+' ON'); joinNet();
}

// ---------- SCAN / HAIL (взаимоисключение) ----------
function toggleScan(){
  if(!state.power)return;
  state.scan=!state.scan;
  if(state.scan)state.hail=false;
  flash(state.scan?'SCAN ON':'SCAN OFF');
}
function toggleHail(){
  if(!state.power)return;
  state.hail=!state.hail;
  if(state.hail)state.scan=false;
  flash(state.hail?'HAIL ON':'HAIL OFF');
}

// ---------- ВКЛ/ВЫКЛ + ГРОМКОСТЬ ----------
function togglePower(){
  state.power=!state.power;
  if(state.power){ flash('WAIT',1200); setTimeout(()=>{flash('');joinNet();},1200); }
  else { leaveNet(); }
  render();
}

// ---------- ОБРАБОТКА КНОПОК ----------
// таймаут 6 сек как в книге (сброс сообщения)
let idleTimer=null;
function poke(){ clearTimeout(idleTimer); idleTimer=setTimeout(()=>{state.msg='';state.editFreq=false;render();},6000); }

function onKey(key){
  poke();
  if(!state.power && key!=='POWER'){ return; }
  switch(key){
    case 'LITE': state.lite=!state.lite; flash(state.lite?'LITE ON':'LITE OFF'); break;
    case 'FREQ': state.editFreq?freqNext():startFreqEdit(); break;
    case 'TEST': flash('RX TEST...'); setTimeout(()=>flash('RX TEST GOOD'),1200); break;
    case 'FNC':  state.editFreq=false; state.inMenu=!state.inMenu; flash(state.inMenu?'MENU':''); break;
    case 'CLR':  if(state.editFreq)freqDigit(-1); else setMode('CLR'); break;
    case 'SEC':  if(state.editFreq)freqDigit(+1); else setMode('SEC'); break;
    case 'AJ':   if(state.editFreq)freqNext();    else setMode('AJ'); break;
    case 'ENT':  if(state.editFreq)commitFreq(); else flash('ENT'); break;
  }
  render();
}

// привязка hotspot-ов (pointer events = мышь + палец)
document.querySelectorAll('.hotspot.btn').forEach(el=>{
  const key=el.dataset.key;
  el.addEventListener('pointerdown',e=>{e.preventDefault();el.classList.add('press');onKey(key);});
  el.addEventListener('pointerup',()=>el.classList.remove('press'));
  el.addEventListener('pointerleave',()=>el.classList.remove('press'));
});

// ручки
$('hsPower').addEventListener('pointerdown',e=>{e.preventDefault();togglePower();});
$('hsChannel').addEventListener('pointerdown',e=>{e.preventDefault();
  if(!state.power)return;
  state.ch=(state.ch+1)%10; flash('CH '+state.bank+state.ch); joinNet(); render();
});

// громкость / SQ / scan-hail из нижней панели
$('volRange').addEventListener('input',e=>{state.vol=+e.target.value;applyVolume();});
$('sqBtn').addEventListener('click',()=>{if(state.power)flash('SQ');});

// ============================================================
//  WEBRTC СВЯЗЬ
// ============================================================
let socket=null, localStream=null, myCall='';
const peers={}; // socketId -> { pc, audioEl }
let micEnabled=false;

// конфиг ICE: публичный STUN + TURN-страховка (заменить при необходимости)
const ICE={ iceServers:[
  { urls:'stun:stun.l.google.com:19302' },
  // TURN-страховка под универскую сеть. Проверьте актуальность данных перед запуском!
  { urls:'turn:openrelay.metered.ca:80', username:'openrelayproject', credential:'openrelayproject' },
  { urls:'turn:openrelay.metered.ca:443', username:'openrelayproject', credential:'openrelayproject' },
]};

function roomId(){ return `${state.freqHz}_${state.mode}`; }

async function initMedia(){
  try{
    localStream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    // по умолчанию микрофон выключен (говорим только по PTT)
    localStream.getAudioTracks().forEach(t=>t.enabled=false);
  }catch(e){
    alert('Не удалось получить доступ к микрофону. Разрешите доступ и обновите страницу.\n\n'+e.message);
  }
}

function connectSocket(){
  socket=io(); // тот же origin (Render раздаёт и сайт, и сокет)
  socket.on('peers',list=>{ list.forEach(id=>createPeer(id,true)); });
  socket.on('signal',async({from,data})=>{
    let p=peers[from]; if(!p)p=createPeer(from,false);
    if(data.sdp){
      await p.pc.setRemoteDescription(data.sdp);
      if(data.sdp.type==='offer'){
        const ans=await p.pc.createAnswer();
        await p.pc.setLocalDescription(ans);
        socket.emit('signal',{to:from,data:{sdp:p.pc.localDescription}});
      }
    }else if(data.candidate){
      try{await p.pc.addIceCandidate(data.candidate);}catch(e){}
    }
  });
  socket.on('peer-left',id=>removePeer(id));
}

function createPeer(id,initiator){
  const pc=new RTCPeerConnection(ICE);
  const audioEl=document.createElement('audio');
  audioEl.autoplay=true; audioEl.dataset.peer=id;
  $('audioPool').appendChild(audioEl);
  peers[id]={pc,audioEl};

  localStream?.getTracks().forEach(t=>pc.addTrack(t,localStream));
  pc.onicecandidate=e=>{ if(e.candidate)socket.emit('signal',{to:id,data:{candidate:e.candidate}}); };
  pc.ontrack=e=>{ audioEl.srcObject=e.streams[0]; applyVolume(); };

  if(initiator){
    pc.onnegotiationneeded=async()=>{
      const off=await pc.createOffer();
      await pc.setLocalDescription(off);
      socket.emit('signal',{to:id,data:{sdp:pc.localDescription}});
    };
  }
  updatePeerChips();
  return peers[id];
}
function removePeer(id){
  const p=peers[id]; if(!p)return;
  p.pc.close(); p.audioEl.remove(); delete peers[id]; updatePeerChips();
}

function joinNet(){
  if(!socket||!state.power)return;
  Object.keys(peers).forEach(removePeer); // разорвать старые
  socket.emit('join',roomId());
  $('netInfo').textContent=`СЕТЬ: ${fmtFreq(state.freqHz)} / ${state.mode}`;
}
function leaveNet(){
  if(!socket)return;
  socket.emit('leave');
  Object.keys(peers).forEach(removePeer);
  $('netInfo').textContent='СЕТЬ: —';
}

function applyVolume(){
  const v=state.vol/100;
  Object.values(peers).forEach(p=>{p.audioEl.volume=v;});
}
function updatePeerChips(){
  const box=$('peers'); box.innerHTML='';
  const n=Object.keys(peers).length;
  if(n===0){ box.innerHTML='<span class="peer-chip">в сети только вы</span>'; return; }
  Object.keys(peers).forEach(id=>{
    const c=document.createElement('span');c.className='peer-chip';c.dataset.peer=id;
    c.textContent='участник';box.appendChild(c);
  });
}

// ---------- PTT ----------
const ptt=$('pttBtn');
function pttDown(){ if(!state.power||!localStream)return;
  micEnabled=true; localStream.getAudioTracks().forEach(t=>t.enabled=true);
  ptt.classList.add('active'); setBars(5);
  ledCLR.classList.add('blink');
}
function pttUp(){ if(!localStream)return;
  micEnabled=false; localStream.getAudioTracks().forEach(t=>t.enabled=false);
  ptt.classList.remove('active'); setBars(0);
  ledCLR.classList.remove('blink');
}
ptt.addEventListener('pointerdown',e=>{e.preventDefault();pttDown();});
ptt.addEventListener('pointerup',pttUp);
ptt.addEventListener('pointerleave',pttUp);
ptt.addEventListener('pointercancel',pttUp);
// пробел = PTT на ПК
window.addEventListener('keydown',e=>{if(e.code==='Space'&&!e.repeat){e.preventDefault();pttDown();}});
window.addEventListener('keyup',e=>{if(e.code==='Space'){e.preventDefault();pttUp();}});

// ============================================================
//  ВХОД / 3D ОВЕРЛЕЙ
// ============================================================
$('enterBtn').addEventListener('click',async()=>{
  myCall=($('callsign').value||'Курсант').trim();
  $('myCallsign').textContent=myCall;
  $('login').classList.add('hidden');
  $('app').classList.remove('hidden');
  await initMedia();
  connectSocket();
  state.power=true; render(); flash('WAIT',1200);
  setTimeout(()=>{flash('');joinNet();},1200);
});

$('show3dBtn').addEventListener('click',()=>$('overlay3d').classList.remove('hidden'));
$('close3d').addEventListener('click',()=>$('overlay3d').classList.add('hidden'));

// первичная отрисовка
render(); updatePeerChips();
