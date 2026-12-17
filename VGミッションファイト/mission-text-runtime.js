/* コンパイル済み命令の実行。渡されたドラフトだけを変更し、成功時に呼び出し元が確定する。 */
const MissionTextRuntime=(()=>{
 const rear=['frontLeft','frontRight','backLeft','backCenter','backRight'];
 const compiler = typeof MissionTextCompiler !== 'undefined' ? MissionTextCompiler : require('./mission-text-compiler.js');
 const metadata = typeof VGCardMetadata !== 'undefined' ? VGCardMetadata : require('../VGカードリスト/card-metadata.js');
 const placementZones = {deck:'山札',hand:'手札',drop:'ドロップ',soul:'ソウル'};
 const sentinel = card => /(?:^|\n)[ \t]*【永】[ \t]*[:：]?[ \t]*守護者(?:[（(。\s]|$)/u.test(card.effect || '');
 const automaticSteps = new Set(['draw', 'sc', 'stats', 'rowPower', 'extraTurn', 'extraOptions', 'restrictMagicRest',
  'loseOrderSkill', 'retireBothRows', 'atBattleEnd', 'standSelf']);
 function meets(condition, {own, enemy, rule, grade}) {
  if (!condition) return true;
  if (condition.kind === 'gauge') return (own.gauge || []).length >= condition.min;
  if (condition.kind === 'enemyGrade') return grade(enemy, 'vanguard') >= condition.min;
  return condition.kind === 'targetV' && rule.targetSlot === 'vanguard';
 }
 function needsConfirmation(steps, context) {
  return steps.some(step => {
   if (step.op === 'if') return meets(step.condition, context) && needsConfirmation(step.steps, context);
   if (step.op === 'ifMoved') return needsConfirmation(step.steps, context);
   return !automaticSteps.has(step.op);
  });
 }
 function canPayOpeningCosts(steps, who) {
  const available = {energy: who.energy || 0, damage: (who.damage?.length || 0) - (who.damageDown?.size || 0),
   hand: who.hand?.length || 0, soul: who.soul?.length || 0};
  for (const step of steps) {
   if (step.op === 'restOrder') continue;
   // 後続の処理で手札やソウルが増える場合は、解決時の枚数で判定する。
   if (step.op !== 'cost') break;
   available[step.zone] -= step.count;
   if (available[step.zone] < 0) return false;
  }
  return true;
 }
 async function execute(rule,ctx){
  const {own,enemy,side,state,cards,pick,option,retire,stand,entries,motions}=ctx;
  const conditionContext = {own, enemy, rule, grade: ctx.grade};
  const card=id=>cards.get(id)||{},pendingTurns=[],battleEndSteps=[];
  let moved=0;
  const add=(slot,values)=>{own.skillModifiers??={};(own.skillModifiers[slot]??=[]).push({...values,owner:side});};
  function shuffleDeck() {
   for (let i=own.deck.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [own.deck[i],own.deck[j]]=[own.deck[j],own.deck[i]];
   }
   motions.push({side,shuffle:true});
  }
  function draw(count, to='hand') {
   if (own.deck.length < count) return false;
   const drawn = own.deck.splice(0, count);
   own[to].push(...drawn);
   for (const id of drawn) motions.push({side,id,from:'deck',to});
   return true;
  }
  async function placeOrder(step) {
   let sources = step.sources;
   if (sources.includes('deck') && sources.length > 1) {
    const range = await pick('オーダーを探す範囲', [
     {label:'山札も探す',includeDeck:true},
     {label:'山札以外から選ぶ',includeDeck:false}
    ]);
    if (!range) return false;
    if (!range.includeDeck) sources = sources.filter(source => source !== 'deck');
   }
   const pool = sources.flatMap(zone => own[zone].flatMap((id,index) => {
    const found = card(id);
    const eligible = step.magicOnly ? metadata.isMagicOrder(found) : metadata.normalizeOrderSubtype(found).cardType === 'セットオーダー';
    return eligible ? [option(id,index,zone,{label:found.name+'（'+placementZones[zone]+'）'})] : [];
   }));
   const selected = [];
   for (let i=0;i<step.count;i++) {
    const choices = pool.filter(value => !selected.includes(value) &&
      (!step.distinctNames || !selected.some(previous => card(previous.id).name === card(value.id).name)));
    const choice = await pick('オーダーゾーンに置くカード '+(i+1)+'/'+step.count, choices, step.optional);
    if (!choice) {
     if (!step.optional) return false;
     break;
    }
    selected.push(choice);
   }
   for (const choice of [...selected].sort((a,b)=>b.index-a.index)) own[choice.zone].splice(choice.index,1);
   for (const choice of selected) {
    own.order.push({cardId:choice.id,rested:false});
    motions.push({side,id:choice.id,from:choice.zone,index:choice.index,to:'order',orderIndex:own.order.length-1});
   }
   if (sources.includes('deck')) shuffleDeck();
   return !step.drawIfHand || !selected.some(choice=>choice.zone==='hand') || draw(step.drawIfHand);
  }
  async function steps(list){
   for(const s of list){
    if(s.op==='if'){
     if(meets(s.condition, conditionContext)){
      if(s.steps[0]?.op==='cost'){const yes=await pick('条件を満たしています。追加コストを支払いますか？',[{label:'支払う',action:true},{label:'支払わない',action:false}],true);if(!yes?.action)continue;}
      if(!await steps(s.steps))return false;
     }continue;
    }
    if(s.op==='ifMoved'){if(moved&&!await steps(s.steps))return false;continue;}
    if(s.op==='restOrder'){
     if(!ctx.canRestOrder(own,rule.orderIndex))return false;
     own.order[rule.orderIndex].rested=true;
     continue;
    }
    if(s.op==='restrictMagicRest'){own.magicRestRestricted=true;continue;}
    if(s.op==='loseOrderSkill'){(own.order[rule.orderIndex].lostSkills??=new Set()).add(rule.text);continue;}
    if(s.op==='placeOrder'){if(!await placeOrder(s))return false;continue;}
    if(s.op==='searchOrder'){
     for(let i=0;i<s.count;i++){
      const choices=own.deck.map((id,index)=>option(id,index,'deck'))
       .filter(choice=>metadata.normalizeOrderSubtype(card(choice.id)).orderSubtype===s.subtype);
      const selected=await pick('山札から'+s.subtype+'カードを探す',choices,s.optional);
      if(!selected){if(!s.optional)return false;break;}
      own.hand.push(...own.deck.splice(selected.index,1));
      motions.push({side,id:selected.id,from:'deck',to:'hand'});
     }
     shuffleDeck();
     continue;
    }
    if(s.op==='lookTopDiscard'){
     const choices=own.deck.slice(0,s.look).map((id,index)=>option(id,index,'deck'));
     const selected=[];
     while(selected.length<s.count && selected.length<choices.length){
      const opts=choices.filter(choice=>!selected.includes(choice));
      if(s.optional)opts.push({label:'選択を終える（'+selected.length+'枚）',done:true});
      const choice=await pick('山札の上から'+choices.length+'枚：ドロップに置くカード（'+selected.length+'/'+s.count+'枚）',opts,s.optional);
      if(!choice||choice.done){if(!s.optional)return false;break;}
      selected.push(choice);
     }
     if(!s.optional && selected.length<s.count)return false;
     for(const choice of [...selected].sort((a,b)=>b.index-a.index))own.deck.splice(choice.index,1);
     for(const choice of selected){motions.push({side,id:choice.id,from:'deck',to:'drop',pileIndex:own.drop.length});own.drop.push(choice.id);}
     shuffleDeck();
     continue;
    }
    if(s.op==='unitPower'){
     const options=Object.entries(own.field).filter(([slot,id])=>id&&!own.locked.has(slot)&&/ユニット/.test(card(id).cardType||''))
       .map(([slot,id])=>option(id,null,'field',{slot}));
     const chosen=await pick('パワーを上げるユニット',options);
     if(!chosen)return false;
     add(chosen.slot,{power:s.amount,duration:'turn'});
     continue;
    }
    if(s.op==='cost'){
     if(s.retireSelf && (!rear.includes(rule.slot)||own.field[rule.slot]!==rule.id||own.locked.has(rule.slot)))return false;
     if(s.zone==='energy'){
      if((own.energy||0)<s.count)return false;
      own.energy-=s.count;
     }else if(s.zone==='damage'){
      if(own.damage.length-own.damageDown.size<s.count)return false;
      for(let i=0;i<s.count;i++){const x=await pick('裏向きにするダメージ '+(i+1)+'/'+s.count,own.damage.map((id,index)=>option(id,index,'damage')).filter(o=>!own.damageDown.has(o.index)));if(!x)return false;own.damageDown.add(x.index);}
     }else{
      if(own[s.zone].length<s.count)return false;
      for(let i=0;i<s.count;i++){const x=await pick('ドロップに置くカード '+(i+1)+'/'+s.count,own[s.zone].map((id,index)=>option(id,index,s.zone)));if(!x)return false;motions.push({side,id:x.id,from:s.zone,index:x.index,to:'drop',pileIndex:own.drop.length});own.drop.push(...own[s.zone].splice(x.index,1));}
     }
     if(s.retireSelf)retire(own,[rule.slot]);
     continue;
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
      const dest=await pick('外部カードをコールするサークル '+(i+1)+'/'+s.count,rear.filter(slot=>!own.locked.has(slot)&&!used.has(slot)&&compiler.matchesRow(s.row,slot)).map(slot=>({slot,side,label:slot})),s.optional);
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
      const opts=pool.filter(o=>!selected.includes(o)&&/ユニット/.test(card(o.id).cardType||'')&&(!s.normalNonSentinel||(card(o.id).cardType==='ノーマルユニット'&&!sentinel(card(o.id))))&&(s.maxGrade==null||Number(card(o.id).grade)<=s.maxGrade)&&(!s.distinctGrade||!grades.has(Number(card(o.id).grade)))&&(!s.totalDamage||total+Number(card(o.id).grade)<=own.damage.length));
      const x=await pick('コールするユニット '+(i+1)+'/'+s.count,opts,s.optional);if(!x){if(s.optional)break;return false;}
      selected.push(x);grades.add(Number(card(x.id).grade));total+=Number(card(x.id).grade);
     }
     const destinations=new Set();
     for(const x of selected){
      const dest=await pick('コールするサークル',rear.filter(slot=>!own.locked.has(slot)&&!destinations.has(slot)&&compiler.matchesRow(s.row,slot)).map(slot=>({slot,side,label:slot})));if(!dest)return false;destinations.add(dest.slot);
      retire(own,[dest.slot]);ctx.resetSlot(own,dest.slot);own.field[dest.slot]=x.id;own.rested.delete(dest.slot);delete own.turnPower[dest.slot];delete own.critical[dest.slot];
      motions.push({side,id:x.id,from:source,index:x.index,to:dest.slot,summon:true});
      if(!rule.suppressCalledAuto)entries.push({side,slot:dest.slot,id:x.id});
     }
     for(const x of [...selected].sort((a,b)=>b.index-a.index))own[source].splice(x.index,1);
     if(source==='deck')shuffleDeck();
     continue;
    }
    if(s.op==='rearAttack'||s.op==='removeRear'){
     const who=s.op==='rearAttack'?own:enemy,chosen=new Set();
     for(let i=0;i<s.count;i++){
      const opts=rear.filter(slot=>who.field[slot]&&!who.locked.has(slot)&&!chosen.has(slot)&&compiler.matchesRow(s.backOnly?'back':s.row,slot)).map(slot=>option(who.field[slot],null,'field',{side:who===own?side:(side==='player'?'opponent':'player'),slot}));
      const x=await pick('対象のユニット '+(i+1)+'/'+s.count,opts,s.optional);if(!x){if(s.optional)break;return false;}chosen.add(x.slot);
      if(s.op==='rearAttack')add(x.slot,{rearAttack:true,duration:s.duration});else retire(who,[x.slot],s.to);
     }continue;
    }
    if(s.op==='rowPower'){for(const slot of rear.filter(slot=>slot.startsWith(s.row)&&own.field[slot]&&!own.locked.has(slot)))add(slot,{power:s.amount,duration:s.duration});continue;}
    if(s.op==='retireBothRows'){
     const slots = rear.filter(slot=>compiler.matchesRow(s.row,slot));
     const batch = {};
     retire(own,slots,'drop',batch);retire(enemy,slots,'drop',batch);continue;
    }
    if(s.op==='atBattleEnd'){
     if(!rule.battleEndEffects)return false;
     battleEndSteps.push(...s.steps);continue;
    }
    if(s.op==='standSelf'){stand(rule.slot);continue;}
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
    if(s.op==='draw'||s.op==='sc'){if(!draw(s.count,s.op==='draw'?'hand':'soul'))return false;continue;}
    if(s.op==='cc'){
     if(own.damageDown.size<s.count)return false;
     for(let i=0;i<s.count;i++){const x=await pick('表向きにするダメージ',own.damage.map((id,index)=>option(id,index,'damage')).filter(o=>own.damageDown.has(o.index)));if(!x)return false;own.damageDown.delete(x.index);}continue;
    }
    return false;
   }return true;
  }
  return await steps(rule.program.steps)?{pendingTurns,battleEndSteps}:null;
 }
 return {execute, needsConfirmation, canPayOpeningCosts};
})();
if(typeof module!=='undefined')module.exports=MissionTextRuntime;
