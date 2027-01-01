export function initRuleRoulette(getRules,warn){
 const rouletteButton=document.getElementById('spinRuleRoulette');
 const roulettePanel=document.getElementById('ruleRoulette');
 const rouletteHeading=document.getElementById('ruleRouletteHeading');
 const rouletteValues=document.getElementById('ruleRouletteValues');
 const rouletteLabels=rouletteValues.querySelectorAll('strong span');
 const rouletteStatus=document.getElementById('ruleRouletteStatus');
 const rouletteClose=document.getElementById('closeRuleRoulette');
 rouletteButton.addEventListener('click',SpinRuleRoulette);
 roulettePanel.addEventListener('cancel',event=>event.preventDefault());
 roulettePanel.addEventListener('close',()=>{
  rouletteButton.disabled=false;
  rouletteButton.focus();
 });

 function SpinRuleRoulette(){
  if(roulettePanel.open)return;
  const options=new Set(Array.from(getRules(),(rule,index)=>String(rule??'').trim()||`로컬룰 ${index+1}`));
  options.add('꽝');
  options.add('원하는 거 하나 고르기!');
  const pool=Array.from(options);
  const resultCount=rouletteLabels.length;
  if(pool.length<resultCount){
   warn('서로 다른 룰렛 후보가 3개 이상 필요합니다.');
   return;
  }

  ShuffleRouletteOptions();
  const winners=pool.slice(0,resultCount);
  roulettePanel.classList.remove('is-decided');
  rouletteClose.hidden=true;
  rouletteButton.disabled=true;
  rouletteHeading.textContent='두구두구…';
  rouletteStatus.textContent='';
  roulettePanel.showModal();

  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   ShowResult();
   return;
  }

  const previewCount=pool.length*3;
  let shown=0;
  ShowPreview();

  function ShuffleRouletteOptions(){
   for(let index=0;index<resultCount;index++){
    const other=index+Math.floor(Math.random()*(pool.length-index));
    const option=pool[index];
    pool[index]=pool[other];
    pool[other]=option;
   }
  }

  function ShowLabels(labels){
   for(let index=0;index<resultCount;index++){
    rouletteLabels[index].textContent=labels[index];
   }
  }

  function ShowPreview(){
   ShuffleRouletteOptions();
   ShowLabels(pool);
   shown++;
   const progress=shown/previewCount;
   window.setTimeout(shown===previewCount?ShowResult:ShowPreview,45+390*progress**3);
  }

  function ShowResult(){
   rouletteHeading.textContent='🎉 빰! 결과 발표';
   ShowLabels(winners);
   rouletteStatus.textContent='룰렛 결과: '+winners.join(', ');
   roulettePanel.classList.add('is-decided');
   rouletteClose.hidden=false;
  }
 }
}
