const upper=['⚀ Aces','⚁ Deuces','⚂ Threes','⚃ Fours','⚄ Fives','⚅ Sixes'];const lower=['▦ 초이스','▦ 포카인드','▦ 풀하우스','▰ 스몰 스트레이트','▰ 라지 스트레이트','✣ 야추'];

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const num=v=>v===''||v==null?0:Number(v)||0;

// Nintendo Switch Clubhouse Games: 51 Worldwide Classics — Yacht Dice scoring validation.
const possiblePoker=new Set();for(let a=1;a<=6;a++)for(let b=1;b<=6;b++)for(let c=1;c<=6;c++)for(let d=1;d<=6;d++)for(let e=1;e<=6;e++){let dice=[a,b,c,d,e],freq={};for(const v of dice)freq[v]=(freq[v]||0)+1;if(Math.max(...Object.values(freq))>=4)possiblePoker.add(a+b+c+d+e)}
const possibleFullHouse=new Set();for(let triple=1;triple<=6;triple++)for(let pair=1;pair<=6;pair++)if(triple!==pair)possibleFullHouse.add(triple*3+pair*2);for(let face=1;face<=6;face++)possibleFullHouse.add(face*5);

export function validateScore(id,raw){
 if(raw==='')return null;
 const value=String(raw);
 const n=Number(value);
 if(id.startsWith('r')){
  const min=-100,max=300;
  if(!/^(0|-?[1-9][0-9]*)$/.test(value)||n<min||n>max){
   return `로컬룰 점수는 ${min}~${max} 사이의 정수만 입력할 수 있습니다.`;
  }
  return null;
 }
 if(!/^(0|[1-9][0-9]*)$/.test(value))return '앞에 0을 붙이거나 음수·소수는 입력할 수 없습니다.';
 if(!Number.isSafeInteger(n))return '정수만 입력할 수 있습니다.';
 if(n===0)return null;
 if(/^u[0-5]$/.test(id)){
  const face=Number(id[1])+1;
  return n>face*5||n%face!==0?`${face}번 항목은 0~${face*5}점 사이의 ${face}의 배수만 가능합니다.`:null;
 }
 if(id==='l0')return n>=5&&n<=30?null:'초이스는 0점 또는 5~30점만 가능합니다.';
 if(id==='l1')return possiblePoker.has(n)?null:'포카인드는 같은 숫자 4개 이상일 때의 주사위 5개 합계여야 합니다.';
 if(id==='l2')return possibleFullHouse.has(n)?null:'풀하우스는 3개+2개 또는 같은 눈 5개의 주사위 합계여야 합니다.';
 const fixed={'l3':15,'l4':30,'l5':50};
 if(id in fixed&&n!==fixed[id])return `이 항목은 0점 또는 ${fixed[id]}점만 가능합니다.`;
 return null;
}

export function isEmptySlot(name){return /^플레이어 [1-5]$/.test(String(name||''))}

const pinnedBoard=document.getElementById('board');
let pinnedHead=null;
let pinnedHeaderFrame=null;
let pinnedHeaderOffset=0;
let pinnedBoardTop=0;
let pinnedMaxOffset=0;
let pinnedMetricsDirty=true;
let pinnedTotal=null;
let pinnedTotalBottom=0;
let pinnedTotalMin=0;
let pinnedTotalOffset=0;

function SchedulePinnedHeader(){
 if(pinnedHeaderFrame===null)pinnedHeaderFrame=requestAnimationFrame(UpdatePinnedHeader);
}

function InvalidatePinnedHeader(){
 pinnedMetricsDirty=true;
 SchedulePinnedHeader();
}

function UpdatePinnedHeader(){
 pinnedHeaderFrame=null;
 const scrollY=window.scrollY;
 if(pinnedMetricsDirty){
  const tableHead=pinnedBoard.tHead;
  if(!tableHead)return;
  if(tableHead!==pinnedHead)pinnedHeaderOffset=0;
  pinnedHead=tableHead;
  const bounds=pinnedBoard.getBoundingClientRect();
  pinnedBoardTop=bounds.top+scrollY;
  pinnedMaxOffset=Math.max(0,bounds.height-tableHead.offsetHeight);
  const totalRow=pinnedBoard.querySelector('tr.total');
  if(totalRow!==pinnedTotal)pinnedTotalOffset=0;
  pinnedTotal=totalRow;
  if(totalRow){
   // 현재 적용된 이동량을 빼서 표 안의 원래 위치를 구한다.
   const rowTop=totalRow.getBoundingClientRect().top-bounds.top-pinnedTotalOffset;
   pinnedTotalBottom=pinnedBoardTop+rowTop+totalRow.offsetHeight;
   pinnedTotalMin=-Math.max(0,rowTop-tableHead.offsetHeight);
  }
  pinnedMetricsDirty=false;
 }

 const offset=Math.min(pinnedMaxOffset,Math.max(0,scrollY-pinnedBoardTop));
 if(offset!==pinnedHeaderOffset){
  pinnedHeaderOffset=offset;
  pinnedHead.style.transform=offset===0?'':'translate3d(0,'+offset+'px,0)';
 }
 // 총점 줄: 표 아래쪽이 화면 밖에 있으면 화면 하단에 붙여 둔다.
 if(pinnedTotal){
  const lift=Math.max(pinnedTotalMin,Math.min(0,scrollY+window.innerHeight-pinnedTotalBottom));
  if(lift!==pinnedTotalOffset){
   pinnedTotalOffset=lift;
   pinnedTotal.style.transform=lift===0?'':'translate3d(0,'+lift+'px,0)';
   pinnedTotal.classList.toggle('floating',lift<0);
  }
 }
}

window.addEventListener('scroll',SchedulePinnedHeader,{passive:true});
window.addEventListener('resize',InvalidatePinnedHeader);
const pinnedLayoutObserver=new ResizeObserver(InvalidatePinnedHeader);
pinnedLayoutObserver.observe(pinnedBoard);
pinnedLayoutObserver.observe(pinnedBoard.closest('.wrap'));

export function syncUI(state){
 for(const input of pinnedBoard.querySelectorAll('input')){
  if(input===document.activeElement)continue;
  const {score,p,player,rule}=input.dataset;
  let value;
  if(score!==undefined)value=state.scores[p+':'+score]??'';
  else if(player!==undefined)value=state.players[Number(player)];
  else value=state.rules[Number(rule)]??'';
  if(input.value!==String(value))input.value=value;
 }
 refreshTotals(state);
}

export function renderBotCells(state){
 for(const cell of pinnedBoard.querySelectorAll('[data-bot]')){
  cell.textContent=state.botScores?.[cell.dataset.bot]??'';
 }
}

function sum(state,p,ids){return ids.reduce((a,id)=>a+num(p===-1?state.botScores?.[id]:state.scores[p+':'+id]),0)}

export function renderBoard(state){
 const scoreCols=state.players.length+(state.botEnabled?1:0);
 const separator=`<tr class="section"><td colspan="${scoreCols+1}"></td></tr>`;
 const playerHeaders=state.players.map((name,p)=>`
  <th data-player-column="${p}"><span class="rank-label" hidden></span><input class="name" data-player="${p}" aria-label="플레이어 이름" value="${esc(name)}" disabled></th>
 `).join('');
 const botHeader=state.botEnabled?'<th class="bot-head">🤖 봇</th>':'';
 let markup=`<thead><tr><th>항목</th>${botHeader}${playerHeaders}</tr></thead><tbody>`;

 function addRow(id,label,kind='normal'){
  markup+=`<tr class="${kind}"><td>${label}</td>`;
  const localRule=id.startsWith('r');
  const inputAttributes=localRule?'inputmode="text"':'inputmode="numeric" pattern="[0-9]*"';
  const scoreLabel=localRule?`로컬룰 ${Number(id.slice(1))+1}`:label;
  for(let p=state.botEnabled?-1:0;p<state.players.length;p++){
   if(kind==='total'){
    const rankLabel=p>=0?'<span class="rank-label" hidden></span>':'';
    markup+=`<td data-result="${id}-${p}">${rankLabel}<span class="total-value"></span></td>`;
   }else if(kind==='summary'){
    markup+=`<td data-result="${id}-${p}"></td>`;
   }else if(p===-1){
    markup+=`<td class="bot-cell" data-bot="${id}">${esc(state.botScores?.[id])}</td>`;
   }else{
    const score=state.scores[p+':'+id];
    markup+=`<td><input class="score" type="text" ${inputAttributes} data-score="${id}" data-p="${p}" aria-label="${esc(scoreLabel)} 점수" value="${esc(score)}" disabled></td>`;
   }
  }
  markup+='</tr>';
 }

 upper.forEach((label,i)=>addRow('u'+i,label));
 addRow('upper','상단 합계','summary');
 addRow('bonus','보너스 +35','summary');
 markup+=separator;
 lower.forEach((label,i)=>addRow('l'+i,label));
 if(state.rules.length){
  markup+=separator;
  state.rules.forEach((rule,i)=>{
   const label=`로컬룰 ${i+1}`;
   addRow('r'+i,`<input class="rule-name" data-rule="${i}" placeholder="${label}" aria-label="${label} 이름" value="${esc(rule)}" disabled>`);
  });
 }
 markup+=separator;
 addRow('total','총점','total');
 pinnedBoard.style.setProperty('--cols',scoreCols);
 pinnedBoard.innerHTML=markup+'</tbody>';
 refreshTotals(state);
 InvalidatePinnedHeader();
 document.getElementById('playerCount').textContent=state.players.length+'명';
 document.getElementById('ruleCount').textContent=state.rules.length+'개';
}

export function refreshTotals(state){
 const upperIds=upper.map((_,i)=>'u'+i);
 const otherIds=[...lower.map((_,i)=>'l'+i),...state.rules.map((_,i)=>'r'+i)];
 const scoreIds=[...upperIds,...otherIds];
 const ranked=[];
 for(let p=state.botEnabled?-1:0;p<state.players.length;p++){
  const upperTotal=sum(state,p,upperIds);
  const bonus=upperTotal>=63?35:0;
  const total=upperTotal+bonus+sum(state,p,otherIds);
  for(const [key,value] of [['upper',upperTotal+'/63'],['bonus','+'+bonus]]){
   pinnedBoard.querySelector(`[data-result="${key}-${p}"]`).textContent=value;
  }
  pinnedBoard.querySelector(`[data-result="total-${p}"] .total-value`).textContent=total;
  if(p<0||!state.players[p]?.trim()||isEmptySlot(state.players[p]))continue;
  if(scoreIds.some(id=>{
   const score=state.scores[p+':'+id];
   return score!=null&&score!=='';
  }))ranked.push({p,total});
 }

 ranked.sort((a,b)=>b.total-a.total);
 const ranks=new Map();
 let rank=0;
 for(const [index,entry] of ranked.entries()){
  if(entry.total!==ranked[index-1]?.total)rank=index+1;
  if(rank>5)break;
  ranks.set(entry.p,rank);
 }
 const lastRank=ranks.get(ranked.at(-1)?.p);
 for(const [p] of state.players.entries()){
  const header=pinnedBoard.querySelector(`[data-player-column="${p}"]`);
  const totalCell=pinnedBoard.querySelector(`[data-result="total-${p}"]`);
  const rank=ranks.get(p);
  for(const cell of [header,totalCell]){
   if(rank)cell.dataset.rank=rank;
   else delete cell.dataset.rank;
   cell.classList.toggle('last-place',rank>1&&rank===lastRank);
   const label=cell.querySelector('.rank-label');
   label.textContent=rank?rank+'위':'';
   label.hidden=!rank;
  }
 }
}
