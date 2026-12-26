(function(){
'use strict';
const $=id=>document.getElementById(id);
let client=null,channel=null,localStream=null,uid=null,roomCode=null,voiceRoomId=null,muted=false,recognition=null,lastBotLine='',lastBotName='';
const peers=new Map(),pendingIce=new Map(),spokenSolo=new Set();
const SUPABASE_URL='https://mankbdsgolwabyjlhgbq.supabase.co';
const SUPABASE_KEY='sb_publishable_TyeZfdpFSx0dTmZcZVrGTQ_gaVhF92q';
function setStatus(text){const el=$('mafiaVoiceStatus');if(el)el.textContent=text}
function makeDock(){
 const game=$('gamePanel'),lobby=$('roomPanel');if(!game||!lobby)return;
 const target=game.classList.contains('show')?(game.querySelector('.game-chat')||game):(lobby.classList.contains('show')?lobby:game);
 if($('mafiaVoiceDock')){if($('mafiaVoiceDock').parentElement!==target)target.appendChild($('mafiaVoiceDock'));return}
 const dock=document.createElement('section');dock.id='mafiaVoiceDock';dock.className='mafia-voice-dock';
 dock.innerHTML='<div class="mafia-voice-heading"><strong>🎙️ مجلس الصوت</strong><span id="mafiaVoiceStatus" class="mafia-voice-status">الصوت غير مفعّل — اضغط تفعيل الصوت</span></div><div class="mafia-voice-actions"><button id="mafiaSpeechEnable" type="button">🔊 تفعيل صوت البوتات</button><button id="mafiaVoiceJoin" type="button">🎙️ افتح المايك</button><button id="mafiaVoiceMute" type="button" disabled>كتم</button><button id="mafiaVoiceLeave" type="button" disabled>إنهاء</button><button id="mafiaSpeechInput" type="button">🗣️ احكي للبوتات</button><button id="mafiaReplayBot" type="button" disabled>🔊 إعادة آخر صوت</button></div><div class="mafia-voice-hint" id="mafiaVoiceHint">الصوت المباشر بين اللاعبين يحتاج سماح المايك. صوت البوتات لا يحتاج إذن المايك. اضغط تفعيل الصوت مرة واحدة. المايك فقط إذا بدك اللاعبين يسمعوا صوتك.</div><div id="mafiaVoiceAudios" class="mafia-voice-audio"></div>';
 target.appendChild(dock);
 $('mafiaSpeechEnable').onclick=()=>{enableSpeech();};
 $('mafiaVoiceJoin').onclick=joinVoice;
 $('mafiaVoiceMute').onclick=toggleMute;
 $('mafiaVoiceLeave').onclick=leaveVoice;
 $('mafiaSpeechInput').onclick=toggleRecognition;
 $('mafiaReplayBot').onclick=()=>speakBot(lastBotName,lastBotLine);
}
async function ensureClient(){if(!client){if(!window.supabase?.createClient)throw new Error('تعذر تحميل مكتبة الاتصال');client=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY)}const {data,error}=await client.auth.getSession();if(error)throw error;if(!data.session)throw new Error('سجّل الدخول إلى حساب خدمة أولاً');uid=data.session.user.id;return data.session}
async function sendSignal(to,type,extra){if(!channel)return;await channel.send({type:'broadcast',event:'signal',payload:Object.assign({from:uid,to:to,type:type},extra||{})})}
function createPeer(remote){
 if(peers.has(remote))return peers.get(remote);
 const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}]});
 peers.set(remote,pc);
 if(localStream)localStream.getTracks().forEach(track=>pc.addTrack(track,localStream));
 pc.onicecandidate=e=>{if(e.candidate)sendSignal(remote,'candidate',{candidate:e.candidate}).catch(()=>{})};
 pc.ontrack=e=>{
  let audio=$('mafia-audio-'+remote);
  if(!audio){audio=document.createElement('audio');audio.id='mafia-audio-'+remote;audio.className='mafia-voice-audio';audio.autoplay=true;audio.playsInline=true;$('mafiaVoiceAudios').appendChild(audio)}
  audio.srcObject=e.streams[0];audio.play().catch(()=>setStatus('وصل الصوت — اضغط على الشاشة لتفعيل تشغيله'));
 };
 pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed'||pc.connectionState==='closed'||pc.connectionState==='disconnected'){setStatus('حالة الاتصال: '+pc.connectionState)}else if(pc.connectionState==='connected'){setStatus('الصوت المباشر متصل مع '+peers.size+' لاعب')}}
 return pc;
}
async function flushIce(remote,pc){const list=pendingIce.get(remote)||[];pendingIce.delete(remote);for(const c of list){try{await pc.addIceCandidate(new RTCIceCandidate(c))}catch(e){}}}
async function onSignal(payload){
 if(!payload||payload.from===uid||(payload.to!=='*'&&payload.to!==uid))return;
 const remote=payload.from;
 if(payload.type==='hello'){
  if(String(uid).localeCompare(String(remote))<0){
   const pc=createPeer(remote);if(pc.signalingState==='stable'&&!pc.localDescription){const offer=await pc.createOffer();await pc.setLocalDescription(offer);await sendSignal(remote,'offer',{sdp:pc.localDescription});}
  }else{
   await sendSignal(remote,'hello_ack');
  }
  return;
 }
 if(payload.type==='hello_ack'){
  if(String(uid).localeCompare(String(remote))<0){
   const pc=createPeer(remote);if(pc.signalingState==='stable'&&!pc.localDescription){const offer=await pc.createOffer();await pc.setLocalDescription(offer);await sendSignal(remote,'offer',{sdp:pc.localDescription});}
  }
  return;
 }
 if(payload.type==='bye'){const pc=peers.get(remote);if(pc)pc.close();peers.delete(remote);return}
 const pc=createPeer(remote);
 if(payload.type==='offer'){
  await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));await flushIce(remote,pc);
  const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await sendSignal(remote,'answer',{sdp:pc.localDescription});
 }else if(payload.type==='answer'){
  await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));await flushIce(remote,pc);
 }else if(payload.type==='candidate'){
  if(pc.remoteDescription)try{await pc.addIceCandidate(new RTCIceCandidate(payload.candidate))}catch(e){}
  else{const q=pendingIce.get(remote)||[];q.push(payload.candidate);pendingIce.set(remote,q)}
 }
}
async function joinVoice(){
 const btn=$('mafiaVoiceJoin');if(btn)btn.disabled=true;
 try{
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw new Error('المتصفح لا يدعم الاتصال الصوتي المباشر. افتح اللعبة بمتصفح حديث وعلى HTTPS.');
  await ensureClient();
  roomCode=String($('roomCodeDisplay')?.textContent||'').trim().toUpperCase();
  if(!roomCode||roomCode==='------')throw new Error('ابدأ مباراة الغرفة أولاً حتى يظهر رمزها.');
  const roomLookup=await client.from('mafia_rooms').select('id').eq('code',roomCode).maybeSingle();
  if(roomLookup.error||!roomLookup.data?.id)throw new Error('لم أستطع التحقق من عضويتك في هذه الغرفة الصوتية.');
  voiceRoomId=roomLookup.data.id;
  localStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
  channel=client.channel('mafia-voice-'+voiceRoomId,{config:{broadcast:{self:false}}});
  channel.on('broadcast',{event:'signal'},({payload})=>onSignal(payload).catch(e=>setStatus('مشكلة اتصال: '+e.message)));
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('انتهت مهلة الاتصال بالغرفة الصوتية.')),12000);channel.subscribe(status=>{if(status==='SUBSCRIBED'){clearTimeout(timer);resolve()}else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){clearTimeout(timer);reject(new Error('تعذر فتح قناة الصوت: '+status))}})});
  await channel.send({type:'broadcast',event:'signal',payload:{from:uid,to:'*',type:'hello'}});
  if($('mafiaVoiceJoin'))$('mafiaVoiceJoin').hidden=true;
  if($('mafiaVoiceMute'))$('mafiaVoiceMute').disabled=false;
  if($('mafiaVoiceLeave'))$('mafiaVoiceLeave').disabled=false;
  setStatus('المايك يعمل — نبحث عن اللاعبين الموجودين');
  const hint=$('mafiaVoiceHint');if(hint)hint.textContent='الميكروفون مفتوح. استخدم سماعات لتجنب الصدى. صوت البوتات يعمل بشكل مستقل.';
 }catch(e){const msg=e.name==='NotAllowedError'?'المتصفح منع المايك. اضغط رمز القفل بجانب عنوان الموقع ← أذونات الموقع ← الميكروفون ← سماح، ثم أعد المحاولة.':(e.message||'تعذر تشغيل الصوت');setStatus(msg);if(localStream){localStream.getTracks().forEach(t=>t.stop());localStream=null}if(channel){client.removeChannel(channel);channel=null}}
 finally{if(btn)btn.disabled=false}
}
function toggleMute(){if(!localStream)return;muted=!muted;localStream.getAudioTracks().forEach(t=>t.enabled=!muted);$('mafiaVoiceMute').textContent=muted?'إلغاء الكتم':'كتم';setStatus(muted?'الميكروفون مكتوم':'الميكروفون يعمل')}
async function leaveVoice(){
 try{if(channel&&uid)await channel.send({type:'broadcast',event:'signal',payload:{from:uid,to:'*',type:'bye'}})}catch(e){}
 peers.forEach(pc=>pc.close());peers.clear();pendingIce.clear();
 if(localStream){localStream.getTracks().forEach(t=>t.stop());localStream=null}
 if(channel&&client){await client.removeChannel(channel);channel=null}
 document.querySelectorAll('#mafiaVoiceAudios audio').forEach(a=>{a.pause();a.srcObject=null;a.remove()});
 if($('mafiaVoiceJoin'))$('mafiaVoiceJoin').hidden=false;
 if($('mafiaVoiceMute')){$('mafiaVoiceMute').disabled=true;$('mafiaVoiceMute').textContent='كتم'}
 if($('mafiaVoiceLeave'))$('mafiaVoiceLeave').disabled=true;
 muted=false;setStatus('تم إيقاف المايك والصوت');
}
function toggleRecognition(){
 const API=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!$('gamePanel')?.classList.contains('show')){setStatus('التحدث للبوتات متاح بعد بدء المباراة؛ يمكنك فتح المايك المباشر في الغرفة الآن');return}
 if(!API){setStatus('التعرف الصوتي غير مدعوم في هذا المتصفح؛ استخدم الكتابة أو الصوت المباشر');return}
 if(recognition){recognition.stop();recognition=null;$('mafiaSpeechInput').textContent='🗣️ احكي للبوتات';return}
 recognition=new API();recognition.lang='ar-SY';recognition.interimResults=false;recognition.continuous=false;
 recognition.onstart=()=>{$('mafiaSpeechInput').textContent='⏹ إيقاف الاستماع';setStatus('عم اسمع كلامك — احكي هلأ')};
 recognition.onerror=e=>{setStatus('تعذر فهم الصوت: '+e.error);recognition=null;$('mafiaSpeechInput').textContent='🗣️ احكي للبوتات'};
 recognition.onresult=e=>{const text=String(e.results?.[0]?.[0]?.transcript||'').trim();if(text){const input=$('chatInput');if(input){input.value=text;$('sendMessageBtn')?.click();setStatus('تم إرسال كلامك كنص حتى تفهمه البوتات')}}};
 recognition.onend=()=>{recognition=null;if($('mafiaSpeechInput'))$('mafiaSpeechInput').textContent='🗣️ احكي للبوتات'};
 recognition.start();
}
function personaFor(name){
 const n=String(name||'');
 if(/ليان|تالا|جنى|رؤى|هبة|لمى|رنا|ديما|نور|سندس/i.test(n))return 'female';
 if(/أبو|الحاج|كبير|عمّ|عمو/i.test(n))return 'elder';
 if(/مازن|نديم|سليم/i.test(n))return 'calm';
 if(/بوت\s*\d+/i.test(n)){const k=Number((n.match(/\d+/)||['1'])[0])%5;return ['female','young','calm','elder','rough'][k]}
 const sum=[...n].reduce((a,c)=>a+c.charCodeAt(0),0);return ['young','female','calm','elder','rough'][sum%5];
}
function chooseVoice(persona,voices){
 const ar=voices.filter(v=>String(v.lang||'').toLowerCase().startsWith('ar'));
 if(!ar.length)return null;
 const index=persona==='female'?1:persona==='elder'?Math.min(2,ar.length-1):persona==='calm'?Math.min(1,ar.length-1):0;
 return ar[index]||ar[0];
}
function enableSpeech(){
 if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){setStatus('هذا المتصفح لا يدعم النطق الصوتي.');return}
 try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance('تم تفعيل صوت البوتات. سنسمع الآن حديث اللاعبين.');u.lang='ar';u.volume=1;u.rate=.9;u.onstart=()=>setStatus('صوت البوتات مفعّل وجاهز');u.onerror=()=>setStatus('تعذر تشغيل الصوت؛ تأكد من صوت الجهاز وإعدادات المتصفح');speechSynthesis.speak(u);if(speechSynthesis.paused)speechSynthesis.resume();setStatus('جارٍ تفعيل الصوت…')}catch(e){setStatus('تعذر تفعيل الصوت: '+(e.message||''))}
}
function speakBot(name,text){
 if(!text||!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
 lastBotName=name||'بوت';lastBotLine=text;
 if($('mafiaReplayBot'))$('mafiaReplayBot').disabled=false;
 const persona=personaFor(lastBotName),voices=speechSynthesis.getVoices(),voice=chooseVoice(persona,voices);
 const rate=persona==='elder'?0.78:persona==='calm'?0.84:persona==='female'?0.92:persona==='rough'?0.88:0.9;
 /* تقسيم المرافعات الطويلة إلى مقاطع قصيرة حتى لا يقطعها متصفح الهاتف بعد حدّ طول النطق. */
 const chunks=[];let rest=String(text).trim();
 while(rest.length>190){let cut=Math.max(rest.lastIndexOf('؟',190),rest.lastIndexOf('.',190),rest.lastIndexOf('!',190),rest.lastIndexOf('،',190),rest.lastIndexOf(' ',190));if(cut<90)cut=190;chunks.push(rest.slice(0,cut+1).trim());rest=rest.slice(cut+1).trim();}
 if(rest)chunks.push(rest);
 speechSynthesis.cancel();
 let index=0;
 const speakNext=()=>{
  if(index>=chunks.length){setStatus('صوت البوت جاهز');return;}
  const utter=new SpeechSynthesisUtterance(chunks[index++]);
  utter.lang=voice?.lang||'ar';if(voice)utter.voice=voice;
  utter.pitch=persona==='female'?1.22:persona==='elder'?0.76:persona==='calm'?0.88:persona==='rough'?0.96:1.05;
  utter.rate=rate;utter.volume=1;
  utter.onstart=()=>setStatus('🔊 '+lastBotName+' يتحدث الآن');
  utter.onend=speakNext;utter.onerror=()=>{setStatus('تعذر تشغيل صوت '+lastBotName+'؛ يمكنك الضغط على إعادة آخر صوت');};
  speechSynthesis.speak(utter);if(speechSynthesis.paused)speechSynthesis.resume();
 };
 setStatus('البوت '+lastBotName+' عم يحكي');
 speakNext();
}
function watchBotMessages(){
 const target=$('gameMessage');if(target){const observer=new MutationObserver(()=>{
  const text=String(target.textContent||'').trim();const m=text.match(/^🤖\s*([^:：]+)[:：]\s*([\s\S]+)$/);
  if(m&&text!==lastBotLine){const name=m[1].trim(),line=m[2].trim();if(line&&line!==lastBotLine)speakBot(name,line)}
 });observer.observe(target,{childList:true,characterData:true,subtree:true})}
 const solo=$('soloChat');if(solo){const observer=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{if(node.nodeType!==1||!node.classList.contains('chatmsg'))return;const name=node.querySelector('b')?.textContent?.trim()||'';const line=String(node.textContent||'').replace(name,'').replace(/^\s*[:：]\s*/, '').trim();const key=name+'|'+line;if(name&&name!=='النظام'&&name!==String(localStorage.getItem('mafia_display_name')||'').trim()&&line&&!spokenSolo.has(key)){spokenSolo.add(key);speakBot(name,line)}})));observer.observe(solo,{childList:true})}
}
function init(){
 makeDock();
 const panelObserver=new MutationObserver(()=>makeDock());
 ['gamePanel','roomPanel'].forEach(id=>{const el=$(id);if(el)panelObserver.observe(el,{attributes:true,attributeFilter:['class']})});
 watchBotMessages();
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&recognition){recognition.stop();recognition=null}});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
window.MafiaVoice={join:joinVoice,leave:leaveVoice,speakBot:speakBot,enableSpeech:enableSpeech};
})();

/* Keep voice controls inside the chat dock, never as a third flex column of the game screen */
#gamePanel.show .game-chat .mafia-voice-dock{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:4px!important;margin:5px 0 0!important;padding:6px 7px!important;position:relative!important;z-index:50!important;flex:0 0 auto!important;max-height:105px!important;overflow:auto!important}
#gamePanel.show .game-chat .mafia-voice-heading{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:6px!important;font-size:10px!important}
#gamePanel.show .game-chat .mafia-voice-heading strong{font-size:10px!important}
#gamePanel.show .game-chat .mafia-voice-status{font-size:10px!important;line-height:1.4!important}
#gamePanel.show .game-chat .mafia-voice-actions{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:4px!important}
#gamePanel.show .game-chat .mafia-voice-actions button{display:flex!important;min-height:30px!important;padding:5px 3px!important;font-size:9px!important;white-space:normal!important}
#gamePanel.show .game-chat .mafia-voice-hint{display:none!important}
#gamePanel.show .game-chat .mafia-voice-audio{display:none!important}
#roomPanel .mafia-voice-dock{margin-top:10px!important}
