/* コンパイル済み命令の実行。渡されたドラフトだけを変更し、成功時に呼び出し元が確定する。 */
const MissionTextRuntime=(()=>{
 const rear=['frontLeft','frontRight','backLeft','backCenter','backRight'];
 async function execute(rule,ctx){
  const {own,enemy,side,state,cards,pick,option,retire,entries,motions}=ctx;
  const card=id=>cards.get(id)||{},pendingTurns=[];
  let moved=0;
  const add=(slot,values)=>{own.skillModifiers??={};(own.skillModifiers[slot]??=[]).push({...values,owner:side});};
  const condition=c=>!c || (c.kind==='gauge'?(own.gauge||[]).length>=c.min:c.kind==='enemyGrade'?ctx.grade(enemy,'vanguard')>=c.min:c.kind==='targetV'?rule.targetSlot==='vanguard':false);
  async function steps(list){
   for(const s of list){
    if(s.op==='if'){
     if(condition(s.condition)){
      if(s.steps[0]?.op==='cost'){const yes=await pick('条件を満たしています。追加コストを支払いますか？',[{label:'支払う',action:true},{label:'支払わない',action:false}],true);if(!yes?.action)continue;}
      if(!await steps(s.steps))return false;
     }continue;
    }
    if(s.op==='ifMoved'){if(moved&&!await steps(s.steps))return false;continue;}
    if(s.op==='cost'){
     if(s.zone==='energy'){
      if((own.energy||0)<s.count)return false;
      own.energy-=s.count;
     }else if(s.zone==='damage'){
      if(own.damage.length-own.damageDown.size<s.count)return false;
      for(let i=0;i<s.count;i++){const x=await pick('裏向きにするダメージ '+(i+1)+'/'+s.count,own.damage.map((id,index)=>option(id,index,'damage')).filter(o=>!own.damageDown.has(o.index)));if(!x)return false;own.damageDown.add(x.index);}
     }else{
      if(own[s.zone].length<s.count)return false;
      for(let i=0;i<s.count;i++){const x=await pick('ドロップに置くカード '+(i+1)+'/'+s.count,own[s.zone].map((id,index)=>option(id,index,s.zone)));if(!x)return false;motions.push({side,id:x.id,from:s.zone,index:x.index,to:'drop'});own.drop.push(...own[s.zone].splice(x.index,1));}
     }continue;
    }
    if(s.op==='externalCall'){
     const norm=value=>String(value||'').normalize('NFKC').replace(/\s/g,'');
     const ids=card(rule.id).relatedCards?.externalCards||[];
     const eligible=[...cards].filter(([id,c])=>norm(c.name)===norm(s.name)&&c.cardType==='トークン');
     const configured=eligible.filter(([id])=>ids.includes(id));
     const choices=(configured.length?configured:eligible).map(([id])=>option(id,null,'external'));
     if(!choices.length)return false;
     const selected=choices.length===1?choices[0]:await pick('使用する外部カードのイラスト',choices);
     if(!selected)return false;
     const used=new Set();
     for(let i=0;i<s.count;i++){
      const dest=await pick('外部カードをコールするサークル '+(i+1)+'/'+s.count,rear.filter(slot=>!own.locked.has(slot)&&!used.has(slot)).map(slot=>({slot,side,label:slot})),s.optional);
      if(!dest){if(s.optional)break;return false;}used.add(dest.slot);
      retire(own,[dest.slot]);ctx.resetSlot(own,dest.slot);own.field[dest.slot]=selected.id;own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];
      motions.push({side,id:selected.id,from:'external',to:dest.slot,summon:true});entries.push({side,slot:dest.slot,id:selected.id});
     }continue;
    }
    if(s.op==='call'){
     const source={ドロップ:'drop',手札:'hand',山札:'deck'}[s.source],grades=new Set(),selected=[];let total=0;
     // 選択を先に完了する。コール先から退却したカードを同じ選択の候補に混ぜない。
     const pool=own[source].map((id,index)=>option(id,index,source));
     for(let i=0;i<s.count;i++){
      const opts=pool.filter(o=>!selected.includes(o)&&/ユニット/.test(card(o.id).cardType||'')&&(s.maxGrade==null||Number(card(o.id).grade)<=s.maxGrade)&&(!s.distinctGrade||!grades.has(Number(card(o.id).grade)))&&(!s.totalDamage||total+Number(card(o.id).grade)<=own.damage.length));
      const x=await pick('コールするユニット '+(i+1)+'/'+s.count,opts,s.optional);if(!x){if(s.optional)break;return false;}
      selected.push(x);grades.add(Number(card(x.id).grade));total+=Number(card(x.id).grade);
     }
     const destinations=new Set();
     for(const x of selected){
      const dest=await pick('コールするサークル',rear.filter(slot=>!own.locked.has(slot)&&!destinations.has(slot)).map(slot=>({slot,side,label:slot})));if(!dest)return false;destinations.add(dest.slot);
      retire(own,[dest.slot]);ctx.resetSlot(own,dest.slot);own.field[dest.slot]=x.id;own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];
      motions.push({side,id:x.id,from:source,index:x.index,to:dest.slot,summon:true});entries.push({side,slot:dest.slot,id:x.id});
     }
     for(const x of [...selected].sort((a,b)=>b.index-a.index))own[source].splice(x.index,1);
     if(source==='deck')motions.push({side,shuffle:true});
     if(source==='deck')for(let i=own.deck.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[own.deck[i],own.deck[j]]=[own.deck[j],own.deck[i]];}
     continue;
    }
    if(s.op==='rearAttack'||s.op==='removeRear'){
     const who=s.op==='rearAttack'?own:enemy,chosen=new Set();
     for(let i=0;i<s.count;i++){
      const opts=rear.filter(slot=>who.field[slot]&&!who.locked.has(slot)&&!chosen.has(slot)&&(!s.backOnly||slot.startsWith('back'))).map(slot=>option(who.field[slot],null,'field',{side:who===own?side:(side==='player'?'opponent':'player'),slot}));
      const x=await pick('対象のユニット '+(i+1)+'/'+s.count,opts,s.optional);if(!x){if(s.optional)break;return false;}chosen.add(x.slot);
      if(s.op==='rearAttack')add(x.slot,{rearAttack:true,duration:s.duration});else retire(who,[x.slot],s.to);
     }continue;
    }
    if(s.op==='rowPower'){for(const slot of rear.filter(slot=>slot.startsWith(s.row)&&own.field[slot]&&!own.locked.has(slot)))add(slot,{power:s.amount,duration:s.duration});continue;}
    if(s.op==='stats'){add(rule.slot,{...s});continue;}
    if(s.op==='gauge'){
     own.gauge??=[];moved=0;
     for(let i=0;i<s.count;i++){
      const opts=[...rear.filter(slot=>own.field[slot]&&!own.locked.has(slot)).map(slot=>option(own.field[slot],null,'field',{slot})),...own.hand.map((id,index)=>option(id,index,'hand'))];
      const x=await pick('時刻印ゲージに置くカード',opts);if(!x)return false;
      if(x.zone==='hand')own.hand.splice(x.index,1);else {ctx.resetSlot(own,x.slot);delete own.field[x.slot];delete own.turnPower[x.slot];delete own.critical[x.slot];own.rested.delete(x.slot);}
      motions.push({side,id:x.id,from:x.slot||x.zone,index:x.index,to:'gauge'});own.gauge.push(x.id);moved++;
     }continue;
    }
    if(s.op==='extraTurn'){for(let i=0;i<s.count;i++)pendingTurns.push({side,sourceId:rule.id,slot:rule.slot,drive:0,skip:[]});continue;}
    if(s.op==='extraOptions'){if(!pendingTurns.length)return false;for(const t of pendingTurns){t.drive=s.drive;t.skip=s.skip;}continue;}
    if(s.op==='draw'||s.op==='sc'){if(own.deck.length<s.count)return false;const drawn=own.deck.splice(0,s.count);for(const id of drawn)motions.push({side,id,from:'deck',to:s.op==='draw'?'hand':'soul'});own[s.op==='draw'?'hand':'soul'].push(...drawn);continue;}
    if(s.op==='cc'){
     if(own.damageDown.size<s.count)return false;
     for(let i=0;i<s.count;i++){const x=await pick('表向きにするダメージ',own.damage.map((id,index)=>option(id,index,'damage')).filter(o=>own.damageDown.has(o.index)));if(!x)return false;own.damageDown.delete(x.index);}continue;
    }
    return false;
   }return true;
  }
  return await steps(rule.program.steps)?{pendingTurns}:null;
 }
 return {execute};
})();
if(typeof module!=='undefined')module.exports=MissionTextRuntime;
