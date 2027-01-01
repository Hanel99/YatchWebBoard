// Bot: generate a complete 12-turn game. Each turn rolls 5 dice, with at most 2 rerolls.
const botIds=[...Array.from({length:6},(_,i)=>'u'+i),...Array.from({length:6},(_,i)=>'l'+i)];
const roll=()=>1+Math.floor(Math.random()*6);
function scoreHand(d,id){const count=Array.from({length:7},(_,n)=>d.filter(x=>x===n).length);const total=d.reduce((a,b)=>a+b,0);if(id[0]==='u')return count[Number(id[1])+1]*(Number(id[1])+1);switch(id){case'l0':return total;case'l1':return Math.max(...count)>=4?total:0;case'l2':return count.some(c=>c===5)||(count.includes(3)&&count.includes(2))?total:0;case'l3':return [1,2,3].some(n=>[n,n+1,n+2,n+3].every(v=>count[v]))?15:0;case'l4':return [1,2].some(n=>[n,n+1,n+2,n+3,n+4].every(v=>count[v]))?30:0;case'l5':return count.some(c=>c===5)?50:0;}return 0}
// Bot uses one shared set of five dice per turn, up to two rerolls, and one category per turn.
// Heuristics mimic a casual human: favor promising hands, preserve upper bonus opportunities,
// and sacrifice a category when the roll is poor. No score-range rejection sampling.
export function makeBotScores(){
 const scores={},open=new Set(botIds);
 for(let turn=0;turn<12;turn++){
  let dice=Array.from({length:5},roll);
  for(let attempt=0;attempt<2;attempt++){
   const counts=Array.from({length:7},(_,v)=>dice.filter(x=>x===v).length);
   const plans=[];
   for(const id of open){
    let keep=Array(5).fill(false),appeal=0;
    if(id[0]==='u'){
     const face=Number(id[1])+1;
     keep=dice.map(v=>v===face);
     appeal=counts[face]*face+counts[face]*2.4+(face>=4?1.5:0);
    }else if(id==='l0'){
     keep=dice.map(v=>v>=4);
     appeal=dice.reduce((a,v)=>a+v,0)*.42+1;
    }else if(id==='l1'||id==='l5'){
     const face=Array.from({length:6},(_,i)=>i+1).sort((a,b)=>counts[b]-counts[a]||b-a)[0];
     keep=dice.map(v=>v===face);
     appeal=counts[face]*4.6+(id==='l5'?(counts[face]>=4?4:-25):0);
    }else if(id==='l2'){
     const sorted=Array.from({length:6},(_,i)=>i+1).sort((a,b)=>counts[b]-counts[a]||b-a);
     const faces=sorted.slice(0,2);
     const caps={ [faces[0]]:3,[faces[1]]:2};
     keep=dice.map(v=>{if((caps[v]||0)>0){caps[v]--;return true}return false});
     appeal=(Math.min(3,counts[faces[0]])+Math.min(2,counts[faces[1]]))*3.3;
    }else if(id==='l3'||id==='l4'){
     const ranges=id==='l4'?[[1,2,3,4,5],[2,3,4,5,6]]:[[1,2,3,4],[2,3,4,5],[3,4,5,6]];
     ranges.sort((a,b)=>b.filter(v=>counts[v]).length-a.filter(v=>counts[v]).length);
     const seen=new Set();keep=dice.map(v=>{if(ranges[0].includes(v)&&!seen.has(v)){seen.add(v);return true}return false});
     appeal=seen.size*3.8+(id==='l4'?-1:0);
    }
    // Plan variability: the bot isn't a perfect solver, but doesn't pursue random categories.
    plans.push({id,keep,appeal:appeal+(Math.random()-.5)*5});
   }
   plans.sort((a,b)=>b.appeal-a.appeal);
   let chosen=plans[0];
   // Keep a good completed hand rather than risk it on another reroll.
   const bestNow=Math.max(...[...open].map(id=>scoreHand(dice,id)));
   if(bestNow>=30&&Math.random()<.90)break;
   dice=dice.map((v,i)=>chosen.keep[i]?v:roll());
  }
  const top=Array.from({length:6},(_,i)=>scores['u'+i]||0).reduce((a,b)=>a+b,0);
  const upperLeft=[...open].filter(id=>id[0]==='u').length;
  const options=[...open].map(id=>{
   const pts=scoreHand(dice,id);
   // A completed high-value category should be kept, but open categories have opportunity cost.
   const baseline=id==='l5'?0:id==='l4'?3:id==='l3'?5:id==='l2'?9:id==='l1'?12:id==='l0'?19:(Number(id[1])+1)*2.3;
   let utility=pts-baseline;
   if(id[0]==='u'){
    const face=Number(id[1])+1;
    utility+=(pts>=3*face?7:0)+(top>=40&&upperLeft<=3?3:0);
   }
   if(id==='l5'&&pts===50)utility+=18;
   if(id==='l4'&&pts===30)utility+=7;
   if(id==='l3'&&pts===15)utility+=4;
   // Low rolls should usually be sacrificed into the least valuable open category.
   utility+=(Math.random()-.5)*3.5;
   return {id,pts,utility};
  });
  options.sort((a,b)=>b.utility-a.utility);
  const chosen=options[0];scores[chosen.id]=chosen.pts;open.delete(chosen.id);
 }
 return scores;
}
export function botTotal(s){const top=Array.from({length:6},(_,i)=>Number(s['u'+i]||0)).reduce((a,b)=>a+b,0);return top+(top>=63?35:0)+Array.from({length:6},(_,i)=>Number(s['l'+i]||0)).reduce((a,b)=>a+b,0)}
