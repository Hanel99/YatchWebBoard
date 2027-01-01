import { makeBotScores, botTotal } from './bot.js';
import { initRuleRoulette } from './roulette.js';
import { isEmptySlot, refreshTotals, renderBoard, renderBotCells, syncUI, validateScore } from './scoreboard.js';

const KEY='yacht-score-v1';let role='none',displayName='',mySlot=-1;let state;try{state=JSON.parse(localStorage.getItem(KEY))}catch{}if(!state||!Array.isArray(state.players))state={players:['플레이어 1','플레이어 2'],rules:['','','','',''],scores:{}};state.players=state.players.slice(0,5);while(state.players.length<2)state.players.push('플레이어 '+(state.players.length+1));state.rules=(state.rules||[]).slice(0,5);state.botEnabled=state.botEnabled!==false;state.scores=state.scores||{};
const undoStack=[];function updateUndoButton(){document.getElementById("undo").disabled=!undoStack.length||role==='watch'||role==='none'}let toastTimer;function warn(msg){const el=document.getElementById('toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3300)}
state.botScores=state.botScores||{};let remote=null, remoteReady=false, remoteUnsub=null, db=null, auth=null, firebase=null, remoteQueue=Promise.resolve();
function HasSession(current,session=activeSession,admin=false){
 if(!session||!serverConnected||!remoteReady||session.version!==connectionVersion||activeSession!==session)return false;
 const entry=current?.activeSessions?.[session.token];
 if(session.role==='admin'&&(!auth?.currentUser||entry?.uid!==auth.currentUser.uid))return false;
 return entry?.nameKey===session.nameKey&&entry.role===session.role&&(!admin||entry.role==='admin');
}
function CanMutateScore(current,session,index,expectedName){
 if(!HasSession(current,session)||current.players?.[index]!==expectedName)return false;
 return session.role==='admin'||(session.participating&&NameKey(expectedName)===session.nameKey);
}
function QueueMutation(mutator,admin=false){
 const session=activeSession;
 const operation=remoteQueue.then(async()=>{
  if(!remoteReady||!serverConnected)throw Error('연결 후 다시 시도해 주세요.');
  let authorized=false;
  const result=await firebase.runTransaction(firebase.ref(db,'rooms/'+remote+'/data'),current=>{
   authorized=HasSession(current,session,admin);
   if(!authorized)return;
   return mutator(current,session);
  },{applyLocally:false});
  if(!result.committed)throw Error(authorized?'참가자나 점수가 변경되었습니다. 최신 화면에서 다시 시도해 주세요.':'접속이 해제되었습니다. 다시 입장해 주세요.');
  return result;
 });
 remoteQueue=operation.catch(()=>{});
 return operation;
}
function save(path,value){
 if(role!=='admin')return;
 if(!remote){localStorage.setItem(KEY,JSON.stringify(state));return}
 const match=/^(players|rules)\/([0-4])$/.exec(path||'');if(!match)return;
 document.getElementById('status').textContent='동기화 중';
 QueueMutation(current=>{
  const kind=match[1],index=Number(match[2]);
  if(!Array.isArray(current[kind])||index>=current[kind].length)return;
  if(kind==='players'&&current.players[index]!==value){
   const previousKey=NameKey(current.players[index]),key=NameKey(value);
   if(Object.values(current.activeSessions||{}).some(entry=>entry.nameKey===previousKey||entry.nameKey===key))return;
   if(current.players.some((name,i)=>i!==index&&!isEmptySlot(name)&&NameKey(name)===key))return;
  }
  current[kind][index]=value;return current;
 },true).catch(async err=>{
  warn('저장 실패: '+err.message);
  try{const snapshot=await firebase.get(firebase.ref(db,'rooms/'+remote+'/data'));if(snapshot.exists())switchState(snapshot.val())}catch{}
 });
}
// Only modify the relevant subtree. Never overwrite the whole shared board.
async function mutateStructure(kind,delta){if(role!=='admin'){warn('관리자만 변경할 수 있습니다.');return}
 if(!remote){const arr=kind==='players'?state.players:state.rules;const min=kind==='players'?2:0,max=5;if(delta>0&&arr.length<max)arr.push(kind==='players'?'플레이어 '+(arr.length+1):'');if(delta<0&&arr.length>min){const removed=arr.length-1;arr.pop();for(const key of Object.keys(state.scores)){if(kind==='players'&&key.startsWith(removed+':'))delete state.scores[key];if(kind==='rules'&&key.endsWith(':r'+removed))delete state.scores[key]}}localStorage.setItem(KEY,JSON.stringify(state));render();return}
 if(!remoteReady){warn('연결 후 다시 시도해주세요.');return}
 try{
  const result=await QueueMutation(current=>{
   // Firebase는 빈 배열을 저장하지 않으므로 로컬룰 0개는 rules 값이 없는 상태로 온다.
   if(current&&current.rules==null)current.rules=[];
   if(!current||!Array.isArray(current.players)||!Array.isArray(current.rules))return;
   const arr=kind==='players'?current.players:current.rules;
   if(delta>0){if(arr.length>=5)return;arr.push(kind==='players'?'플레이어 '+(arr.length+1):'')}
   else{if(arr.length<=(kind==='players'?2:0))return;const removed=arr.length-1;arr.pop();current.scores=current.scores||{};for(const key of Object.keys(current.scores)){if(kind==='players'&&key.startsWith(removed+':'))delete current.scores[key];if(kind==='rules'&&key.endsWith(':r'+removed))delete current.scores[key]}}
   return current;
  },true);
  if(!result.committed)warn('변경할 수 없습니다. 최신 점수판을 확인해주세요.');
 }catch(err){warn('인원/규칙 변경 실패: '+err.message)}
}
function removeParticipantFromData(current,index,expectedName){
 if(!current||!Array.isArray(current.players)||current.players[index]!==expectedName||isEmptySlot(expectedName))return;
 const oldPlayers=current.players,active=[];
 for(let i=0;i<oldPlayers.length;i++)if(i!==index&&!isEmptySlot(oldPlayers[i]))active.push({name:oldPlayers[i],index:i});
 const nextPlayers=Array.from({length:oldPlayers.length},(_,i)=>active[i]?.name||'플레이어 '+(i+1));
 const nextScores={};for(let i=0;i<active.length;i++)for(const [key,value] of Object.entries(current.scores||{})){
   if(key.startsWith(active[i].index+':'))nextScores[i+key.slice(String(active[i].index).length)]=value;
 }
 current.players=nextPlayers;current.scores=nextScores;for(const [token,entry] of Object.entries(current.activeSessions||{})){if(entry.nameKey===NameKey(expectedName))delete current.activeSessions[token]}return current;
}
async function removeParticipant(index){
 if(role!=='admin')return;const name=state.players[index];if(isEmptySlot(name)){warn('빈 참가자 칸입니다.');return}
 if(!confirm(`${name} 참가자를 삭제할까요? 해당 점수도 삭제되고 나머지 참가자는 앞으로 이동합니다.`))return;
 try{
  if(remote){
   const result=await QueueMutation(current=>removeParticipantFromData(current,index,name),true);
   if(!result.committed){warn('다른 사람이 참가자 정보를 변경했습니다. 다시 확인해주세요.');return}
  }else{const next=removeParticipantFromData(structuredClone(state),index,name);if(!next)return;state=next;localStorage.setItem(KEY,JSON.stringify(state));render()}
  undoStack.length=0;updateUndoButton();warn(name+' 참가자를 삭제했습니다.');
 }catch(err){warn('참가자 삭제 실패: '+err.message)}
}
async function saveScoreForParticipant(index,id,value,expectedName){
 if(!canEditScore(index)){warn('편집 권한이 없습니다. 다시 입장해 주세요.');return}
 if(!remote){save('scores/'+index+':'+id,value);return}
 try{
  await QueueMutation((current,session)=>{
   if(!CanMutateScore(current,session,index,expectedName)||validateScore(id,value))return;
   current.scores=current.scores||{};
   if(value==='')delete current.scores[index+':'+id];else current.scores[index+':'+id]=value;
   return current;
  });
 }catch(err){warn('점수 저장 실패: '+err.message)}
}
async function resetScores(){
 if(role!=='admin')return;
 if(!confirm('새 게임을 시작할까요? 모든 점수와 참가자 배정을 초기화합니다. 로컬룰 이름은 유지됩니다. 다른 접속자는 다시 입장해야 합니다.'))return;
 try{
  await QueueMutation((current,session)=>{
   current.scores={};current.botScores={};current.players=current.players.map((_,i)=>'플레이어 '+(i+1));
   current.activeSessions={[session.token]:current.activeSessions[session.token]};return current;
  },true);
  undoStack.length=0;updateUndoButton();warn('새 게임을 시작했습니다.');
 }catch(err){warn('초기화 실패: '+err.message)}
}
async function ResetSessions(){
 if(role!=='admin')return;
 if(!confirm('내 접속을 제외한 모든 접속을 해제할까요? 이름과 점수는 보존됩니다. 다른 사람은 다시 입장해야 합니다.'))return;
 try{
  await QueueMutation((current,session)=>{
   current.activeSessions={[session.token]:current.activeSessions[session.token]};return current;
  },true);
  undoStack.length=0;updateUndoButton();warn('점수를 보존하고 다른 접속을 모두 해제했습니다.');
 }catch(err){warn('접속 초기화 실패: '+err.message)}
}
document.getElementById('resetSessions').onclick=ResetSessions;

function render(){
 renderBoard(state);
 applyPermissions();
}

function switchState(next){next.botEnabled=next.botEnabled!==false;if(!Array.isArray(next.rules))next.rules=[];const previousNames=state?.players?.join('\u0000');const countChanged=!state||state.players.length!==next.players.length||state.rules.length!==next.rules.length||state.botEnabled!==next.botEnabled;state=next;if(activeSession&&!HasSession(state)){revokeSession('관리자가 접속을 해제했습니다. 다시 입장해 주세요.');return}if(previousNames!==state.players.join('\u0000')){undoStack.length=0;render()}state.botScores=state.botScores||{};state.botEnabled=state.botEnabled!==false;if(role==='player'||role==='admin'){mySlot=activeSession?.participating?state.players.findIndex(n=>NameKey(n)===NameKey(displayName)):-1;if(mySlot<0&&role==='player'){role='watch';warn('참가자 슬롯이 없어 관전 모드로 변경되었습니다.')}}if(countChanged)render();else{syncUI(state);renderBotCells(state)}applyPermissions()}
function canEditScore(p){return HasSession(state)&&(role==='admin'||(role==='player'&&p===mySlot))}
function applyPermissions(){
 const admin=role==='admin'&&HasSession(state);document.getElementById('toggleBot').textContent=state.botEnabled?'🤖 봇 끄기':'🤖 봇 켜기';document.getElementById('toggleBot').disabled=!admin;document.getElementById('rerollBot').hidden=!state.botEnabled;document.getElementById('spinRuleRoulette').hidden=state.rules.length===0;document.getElementById('managePlayers').hidden=!admin;document.getElementById('resetSessions').hidden=!admin;document.getElementById('roleTag').textContent=role==='admin'?(mySlot>=0?'관리자 · 게임 참가':'관리자 · 관리 전용') :role==='player'?`${displayName} · 참가자`:role==='watch'?`${displayName||'손님'} · 관전`:'입장 대기';
 for(const id of ['reset','rerollBot','resetSessions'])document.getElementById(id).disabled=!admin;for(const [kind,ids] of [['players',['minusPlayer','plusPlayer']],['rules',['minusRule','plusRule']]]){document.getElementById(ids[0]).disabled=!admin||(kind==='players'?state[kind].length<=2:state[kind].length===0);document.getElementById(ids[1]).disabled=!admin||state[kind].length>=5;}
 document.querySelectorAll('[data-score]').forEach(t=>t.disabled=!canEditScore(Number(t.dataset.p)));
 document.querySelectorAll('[data-player],[data-rule]').forEach(t=>t.disabled=!admin);
 updateUndoButton();
}
let activeSession=null,connectionVersion=0,serverConnected=false,exiting=false;
function NameKey(name){return String(name||'').trim().normalize('NFC').toLowerCase()}
async function releaseAdminProof(session){
 const proof=session?.adminProof;
 if(!proof)return;
 proof.stopWatching?.();
 await firebase.set(proof.target,null);
 await proof.disconnect.cancel();
}
async function ReleaseSession(session=activeSession){
 if(!session)return;
 await firebase.set(session.target,null);
 if(activeSession===session)activeSession=null;
 try{await session.disconnect.cancel()}
 finally{await releaseAdminProof(session)}
}
function revokeSession(message){
 const session=activeSession;
 activeSession=null;
 if(!exiting)ReleaseSession(session).catch(()=>{});
 ShowLogin();
 if(message&&!exiting)warn(message);
}
async function joinWithName(name,{participating=true,recover=false,pin}={}){
 if(!remoteReady||!serverConnected)throw Error('서버 연결을 기다려 주세요.');
 if(isEmptySlot(name))throw Error('플레이어 1~5는 빈 칸 표시용 이름입니다. 다른 이름을 입력해 주세요.');
 const admin=pin!==undefined;
 if((!participating||recover)&&!admin)throw Error('관리자 비밀번호를 입력해 주세요.');
 const version=connectionVersion,key=participating?NameKey(name):'',token=crypto.randomUUID();
 const target=firebase.ref(db,'rooms/'+remote+'/data');
 const sessionTarget=firebase.ref(db,'rooms/'+remote+'/data/activeSessions/'+token);
 const session={token,nameKey:key,role:admin?'admin':'player',participating,version,target:sessionTarget,disconnect:firebase.onDisconnect(sessionTarget)};
 const uid=auth.currentUser?.uid;
 let sessionReserved=false;
 let assigned=-1,reason='점수판 정보를 불러오지 못했습니다. 다시 연결한 뒤 참가해 주세요.';
 try{
  if(admin){
   if(!uid)throw Error('Firebase 인증을 기다려 주세요.');
   const proofTarget=firebase.ref(db,'admins/'+uid+'/'+token);
   session.adminProof={target:proofTarget,disconnect:firebase.onDisconnect(proofTarget)};
   await session.adminProof.disconnect.remove();
   try{await firebase.set(proofTarget,pin)}
   catch(err){
    if(String(err.code).toLowerCase()==='permission_denied')throw Error('관리자 비밀번호가 일치하지 않거나 Firebase 설정이 적용되지 않았습니다.');
    throw err;
   }
   if(recover&&!confirm('모든 기존 접속을 해제하고 관리자로 접속할까요? 이름·점수·로컬룰은 보존됩니다. 다른 사람은 다시 입장해야 합니다.')){
    await releaseAdminProof(session);
    return false;
   }
  }
  // 서버에 연결 종료 정리를 먼저 예약한 뒤 이름과 참가 슬롯을 함께 확보한다.
  await session.disconnect.remove();
  sessionReserved=true;
  const result=await firebase.runTransaction(target,current=>{
   assigned=-1;
   reason='점수판 정보를 불러오지 못했습니다. 다시 연결한 뒤 참가해 주세요.';
   if(version!==connectionVersion||!serverConnected)return;
   if(!current||!Array.isArray(current.players))return;
   if(!recover){
    const sessions=Object.values(current.activeSessions||{});
    if(admin&&sessions.some(entry=>entry.role==='admin')){
     reason='이미 관리자 접속이 있습니다. 필요하면 관리자 비상 복구를 이용하세요.';return;
    }
    if(participating&&sessions.some(entry=>entry.nameKey===key)){
     reason='이미 사용중인 이름입니다.';return;
    }
   }
   let index=-1;
   if(participating){
    index=current.players.findIndex(n=>NameKey(n)===key);
    if(index<0)index=current.players.findIndex(isEmptySlot);
    if(index<0){
     reason=current.players.length<5
      ?'참가 칸이 찼습니다. 기존 이름으로 다시 참가하거나 관리자에게 인원 추가를 요청하세요.'
      :'참가 칸 5개가 찼습니다. 기존 이름으로 다시 참가하거나 관리자에게 자리를 비워 달라고 요청하세요.';
     return;
    }
    current.players[index]=name;
   }
   current.activeSessions=recover?{}:(current.activeSessions||{});
   current.activeSessions[token]=admin?{nameKey:key,role:session.role,uid}:{nameKey:key,role:session.role};
   assigned=index;return current;
  },{applyLocally:false});
  if(!result.committed)throw Error(version!==connectionVersion?'연결이 끊어졌습니다. 다시 참가해 주세요.':reason);
  if(version!==connectionVersion||!serverConnected)throw Error('연결이 끊어졌습니다. 다시 참가해 주세요.');
  activeSession=session;mySlot=assigned;
  if(!HasSession(state,session)){activeSession=null;throw Error('접속 정보가 변경되었습니다. 다시 입장해 주세요.');}
  if(session.adminProof){
   function onRevoked(){
    if(activeSession!==session)return;
    revokeSession('관리자 인증이 해제되었습니다. 다시 입장해 주세요.');
   }
   session.adminProof.stopWatching=firebase.onValue(session.adminProof.target,snapshot=>{
    if(!snapshot.exists())onRevoked();
   },onRevoked);
  }
  return true;
 }catch(err){
  // 자기 연결의 고유 경로만 제거하므로 다른 참가자의 이름 잠금을 건드리지 않는다.
  try{if(sessionReserved)await ReleaseSession(session);else await releaseAdminProof(session)}catch{}
  throw err;
 }
}
async function enterAs(mode){
 const enteredName=document.getElementById('loginName').value.trim();
 const participating=mode==='join'||mode==='adminJoin';
 const admin=mode==='manage'||mode==='adminJoin'||mode==='recover';
 const name=participating?enteredName:admin?'관리자':'손님';
 if(!name){warn('이름을 입력해 주세요.');return}
 const pinInput=document.getElementById('adminPin');
 const pin=admin?pinInput.value:undefined;
 if(admin&&!pin){warn('관리자 비밀번호를 입력해 주세요.');pinInput.focus();return}
 const buttons=['joinGame','watchGame','adminAccess','adminJoin','recoverAccess'].map(id=>document.getElementById(id));buttons.forEach(b=>b.disabled=true);
 try{
  if(!remoteReady)throw Error(roomStatus==='empty'?'빈 방 초기화를 먼저 눌러 주세요.':'Firebase 연결을 기다려 주세요.');
  if(admin)pinInput.value='';
  if(mode==='watch'){role='watch';mySlot=-1}
  else{
   if(!await joinWithName(name,{participating,recover:mode==='recover',pin}))return;
   if(!HasSession(state))throw Error('접속이 해제되었습니다. 다시 입장해 주세요.');
   role=admin?'admin':'player';
  }
  displayName=name;
  undoStack.length=0;
  sessionStorage.setItem('yacht-session',JSON.stringify({name:enteredName,mode}));
  document.getElementById('loginOverlay').hidden=true;render();warn(role==='admin'?(mySlot>=0?'관리자 참가 완료 · 모든 칸 편집 가능':'관리자 접속 완료 · 참가 칸 없이 관리 가능'):role==='watch'?'관전 모드로 접속했습니다.':`${name} 참가 완료`);
 }catch(e){try{await ReleaseSession()}catch{}role='none';mySlot=-1;warn(e.message)}finally{buttons.forEach(b=>b.disabled=false)}
}
document.getElementById('joinGame').onclick=()=>enterAs('join');
document.getElementById('watchGame').onclick=()=>enterAs('watch');
document.getElementById('adminAccess').onclick=()=>enterAs('manage');
document.getElementById('adminJoin').onclick=()=>enterAs('adminJoin');
document.getElementById('recoverAccess').onclick=()=>enterAs('recover');
document.getElementById('managePlayers').onclick=()=>{if(role!=='admin')return;const names=state.players.map((n,i)=>`${i+1}. ${n}`).join('\n');const answer=prompt('삭제할 참가자 번호를 입력하세요.\n'+names);if(answer===null)return;const n=Number(answer);if(!Number.isInteger(n)||n<1||n>state.players.length){warn('올바른 참가자 번호를 입력해주세요.');return}removeParticipant(n-1)};
function ShowLogin(){role='none';mySlot=-1;undoStack.length=0;sessionStorage.removeItem('yacht-session');document.getElementById('leaveOverlay').hidden=true;document.getElementById('loginOverlay').hidden=false;render()}
async function exitToLogin(){
 if(exiting)return;exiting=true;
 const buttons=['leaveKeep','leaveDelete','leaveCancel'].map(id=>document.getElementById(id));
 buttons.forEach(button=>button.disabled=true);
 try{await remoteQueue;await ReleaseSession();ShowLogin()}
 catch(err){warn('나가기 실패: '+err.message+' 다시 시도해 주세요.')}
 finally{exiting=false;buttons.forEach(button=>button.disabled=false)}
}
document.getElementById('leaveGame').onclick=()=>{document.getElementById('leaveOverlay').hidden=false};
document.getElementById('leaveCancel').onclick=()=>{document.getElementById('leaveOverlay').hidden=true};
document.getElementById('leaveKeep').onclick=exitToLogin;
document.getElementById('leaveDelete').onclick=async()=>{
 const button=document.getElementById('leaveDelete');button.disabled=true;
 try{
  const name=displayName;
  // 관전 중에는 참가 기록을 삭제하지 않는다. 관리자 관전은 기존 참가 기록을 임의로 삭제하지 않는다.
  if(mySlot<0||!['player','admin'].includes(role)){warn('현재 게임 참가 상태가 아니어서 삭제할 기록이 없습니다.');await exitToLogin();return}
  if(!confirm(name+'의 참가 기록과 점수를 완전히 삭제할까요?'))return;
  const index=mySlot;
  if(remote){
   if(!remoteReady)throw Error('Firebase 연결을 기다려 주세요.');
   const result=await QueueMutation((current,session)=>CanMutateScore(current,session,index,name)?removeParticipantFromData(current,index,name):undefined);
   if(!result.committed)throw Error('참가자 정보가 변경되었습니다. 새로고침 후 다시 시도해주세요.');
  }else{
   const next=removeParticipantFromData(structuredClone(state),index,name);
   if(!next)throw Error('삭제할 참가자 정보를 찾지 못했습니다.');
   state=next;localStorage.setItem(KEY,JSON.stringify(state));
  }
  undoStack.length=0;await exitToLogin();warn('참가 기록과 점수를 삭제했습니다.');
 }catch(err){warn('기록 삭제 실패: '+err.message)}finally{button.disabled=false}
};
async function rerollBot(){if(role!=='admin'){warn('관리자만 봇을 리롤할 수 있습니다.');return}const button=document.getElementById('rerollBot');button.disabled=true;try{if(remote&&!remoteReady)throw Error('Firebase 연결 후 시도해주세요.');const scores=makeBotScores();if(remote){await QueueMutation(current=>{current.botScores=scores;return current},true)}else{state.botScores=scores;localStorage.setItem(KEY,JSON.stringify(state));render()}warn('봇 점수가 새로 생성되었습니다. 총 '+botTotal(scores)+'점')}catch(err){warn('봇 리롤 실패: '+err.message)}finally{applyPermissions()}}
document.getElementById('rerollBot').onclick=rerollBot;document.getElementById('toggleBot').onclick=async()=>{if(role!=='admin')return;const enabled=!state.botEnabled;try{if(remote){await QueueMutation(current=>{current.botEnabled=enabled;return current},true)}else{state.botEnabled=enabled;localStorage.setItem(KEY,JSON.stringify(state));render()}}catch(error){warn('봇 표시 변경 실패: '+error.message)}};
document.getElementById('board').addEventListener('change',e=>{const t=e.target;if(t.dataset.score===undefined)return;if(!canEditScore(Number(t.dataset.p))){warn('자신의 점수만 수정할 수 있습니다.');syncUI(state);return}if(t.value!==''&&/^0[0-9]+$/.test(t.value))t.value=String(Number(t.value));const id=t.dataset.score,old=state.scores[t.dataset.p+':'+id]??'',msg=validateScore(id,t.value);if(msg){t.value=old;t.classList.remove('invalid');warn(msg);refreshTotals(state)}else{t.classList.remove('invalid');state.scores[t.dataset.p+':'+id]=t.value;if(String(old)!==String(t.value)){undoStack.push({p:t.dataset.p,id,old:String(old),next:String(t.value)});if(undoStack.length>30)undoStack.shift();updateUndoButton()}refreshTotals(state);saveScoreForParticipant(Number(t.dataset.p),id,t.value,state.players[Number(t.dataset.p)])}});document.getElementById('board').addEventListener('input',e=>{let t=e.target;if(t.dataset.score!==undefined){if(!canEditScore(Number(t.dataset.p))){syncUI(state);return}const msg=validateScore(t.dataset.score,t.value);t.classList.toggle('invalid',!!msg);return}else if(t.dataset.player!==undefined&&role==='admin'){const index=Number(t.dataset.player),previous=state.players[index],key=NameKey(t.value);if(t.value!==previous&&(Object.values(state.activeSessions||{}).some(entry=>entry.nameKey===NameKey(previous)||entry.nameKey===key)||state.players.some((name,i)=>i!==index&&!isEmptySlot(name)&&NameKey(name)===key))){t.value=previous;warn('접속 중인 참가자의 이름은 변경할 수 없으며, 같은 이름을 중복 등록할 수 없습니다.');return}state.players[index]=t.value;}else if(t.dataset.rule!==undefined&&role==='admin')state.rules[+t.dataset.rule]=t.value;if(t.dataset.player!==undefined&&role==='admin')save('players/'+t.dataset.player,t.value);else if(t.dataset.rule!==undefined&&role==='admin')save('rules/'+t.dataset.rule,t.value)});document.getElementById('plusPlayer').onclick=()=>mutateStructure('players',1);document.getElementById('minusPlayer').onclick=()=>mutateStructure('players',-1);document.getElementById('plusRule').onclick=()=>mutateStructure('rules',1);document.getElementById('minusRule').onclick=()=>mutateStructure('rules',-1);document.getElementById('undo').onclick=async()=>{if(role==='watch'||role==='none')return;if(!undoStack.length)return;const item=undoStack[undoStack.length-1],key=item.p+':'+item.id;if(!canEditScore(Number(item.p))){undoStack.length=0;updateUndoButton();return}const button=document.getElementById('undo');button.disabled=true;try{if(remote){const expectedName=state.players[Number(item.p)];const result=await QueueMutation((current,session)=>{if(!CanMutateScore(current,session,Number(item.p),expectedName)||String(current.scores?.[key]??'')!==item.next)return;current.scores=current.scores||{};if(item.old==='')delete current.scores[key];else current.scores[key]=item.old;return current});if(!result.committed){warn('다른 사람이 이 점수를 수정했으므로 실행 취소하지 않았습니다.');undoStack.pop();return}}else{if(String(state.scores[key]??'')!==item.next){warn('점수가 변경되어 실행 취소할 수 없습니다.');undoStack.pop();return}state.scores[key]=item.old;save()}undoStack.pop();if(!remote){syncUI(state)}warn('마지막 점수 변경을 취소했습니다.')}catch(err){warn('실행 취소 실패: '+err.message)}finally{updateUndoButton()}};document.getElementById('reset').onclick=resetScores;render();
initRuleRoulette(()=>state.rules,warn);

const $=id=>document.getElementById(id);
const roomCode='MAIN';
const roomPath='rooms/'+roomCode+'/data';
let roomStatus='loading',initializingRoom=false;

function roomMessage(message){$('roomStatus').textContent=message}

function updateRoomAvailability(){
 remoteReady=serverConnected&&roomStatus==='ready';
 $('roomSetup').hidden=roomStatus!=='empty';
 $('initializeRoom').disabled=!serverConnected||roomStatus!=='empty'||initializingRoom;
}

async function initializeEmptyRoom(){
 if(!serverConnected||roomStatus!=='empty'||initializingRoom)return;
 initializingRoom=true;
 updateRoomAvailability();
 try{
  const response=await fetch(new URL('../yacht-init.json',import.meta.url));
  if(!response.ok)throw Error('기본 데이터 파일을 불러오지 못했습니다.');
  const template=await response.json();
  const data=template.rooms?.[roomCode]?.data;
  if(!Array.isArray(data?.players)||!Array.isArray(data.rules))throw Error('기본 데이터 형식이 올바르지 않습니다.');
  if(!serverConnected)throw Error('연결이 끊어졌습니다. 다시 시도해 주세요.');
  const result=await firebase.runTransaction(firebase.ref(db,roomPath),current=>current===null?data:undefined,{applyLocally:false});
  warn(result.committed?'빈 점수판을 만들었습니다. 이제 게임에 참가할 수 있습니다.':'점수판 데이터가 이미 있습니다.');
 }catch(err){
  warn('빈 방 초기화 실패: '+err.message);
 }finally{
  initializingRoom=false;
  updateRoomAvailability();
 }
}

async function enterSharedBoard(){
 if(!db){roomMessage('Firebase 설정이 필요합니다. README.md를 확인하세요.');return}
 const retryButton=$('retryConnect');
 if(retryButton.disabled)return;
 retryButton.disabled=true;
 if(remoteUnsub)remoteUnsub();
 roomStatus='loading';
 updateRoomAvailability();
 try{
  roomMessage('공용 점수판 연결 중…');
  await firebase.signInAnonymously(auth);
  remote=roomCode;
  remoteUnsub=firebase.onValue(firebase.ref(db,roomPath),snapshot=>{
   const data=snapshot.val();
   if(data===null){
    roomStatus='empty';
    updateRoomAvailability();
    if(role!=='none')revokeSession();
    $('status').textContent='빈 점수판';
    roomMessage('점수판 데이터가 비어 있습니다.');
    return;
   }
   if(!data||!Array.isArray(data.players)||(data.rules!=null&&!Array.isArray(data.rules))){
    roomStatus='invalid';updateRoomAvailability();roomMessage('데이터 오류 · 다시 연결을 눌러주세요');return;
   }
   data.rules??=[];
   roomStatus='ready';
   updateRoomAvailability();
   data.scores=data.scores||{};switchState(data);
   $('status').textContent='실시간 동기화됨';roomMessage('● 연결됨 · 모든 접속자와 공유 중');
  },err=>{roomStatus='error';updateRoomAvailability();roomMessage('동기화 오류: '+err.message)});
 }catch(err){roomStatus='error';updateRoomAvailability();roomMessage('연결 실패: '+err.message)}
 finally{retryButton.disabled=false;}
}
$('initializeRoom').onclick=initializeEmptyRoom;
$('retryConnect').onclick=()=>enterSharedBoard();
async function init(){const cfg=window.YACHT_FIREBASE_CONFIG;if(!cfg||!cfg.apiKey||!cfg.databaseURL||cfg.apiKey==='YOUR_API_KEY'){roomMessage('Firebase 설정이 필요합니다 (README 참조)');return}try{const [app,authMod,dbMod]=await Promise.all([import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js'),import('https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js'),import('https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js')]);const appInstance=app.initializeApp(cfg);db=dbMod.getDatabase(appInstance);auth=authMod.getAuth(appInstance);firebase={ref:dbMod.ref,get:dbMod.get,set:dbMod.set,update:dbMod.update,onValue:dbMod.onValue,runTransaction:dbMod.runTransaction,signInAnonymously:authMod.signInAnonymously,onDisconnect:dbMod.onDisconnect};
firebase.onValue(firebase.ref(db,'.info/connected'),snapshot=>{
 serverConnected=snapshot.val()===true;
 updateRoomAvailability();
 if(!serverConnected){
  connectionVersion++;
  activeSession?.adminProof?.stopWatching?.();
  activeSession=null;
  if(role==='player'||role==='admin'){ShowLogin();warn('연결이 끊어져 참가가 해제되었습니다. 다시 참가해 주세요.');}
  roomMessage('연결이 끊어졌습니다. 재연결을 기다려 주세요.');
 }
});
await enterSharedBoard();const saved=sessionStorage.getItem('yacht-session');if(saved){try{const info=JSON.parse(saved);document.getElementById('loginName').value=info.name||''}catch{}}}catch(err){roomMessage('Firebase 연결 오류: '+err.message)}}init();
