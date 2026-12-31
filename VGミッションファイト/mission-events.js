/* 対戦中の能力解決で発生した誘発イベントを、盤面の最新状態で処理する。 */
const MissionSkillEvents = (() => {
  const rear = ['frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
  const queues = {
    entries:'skillEntries', discards:'skillDiscards', transitions:'skillTransitions',
    orders:'skillOrderEvents', powers:'skillPowerEvents', selections:'skillSelectedEvents',
    damage:'skillDamageEvents'
  };
  function consume(state, resolved) {
    const events = {};
    for(const [key, property] of Object.entries(queues)){
      events[key] = resolved ? state[property] || [] : [];
      state[property] = [];
    }
    events.ride = resolved ? state.skillRide : null;
    state.skillRide = null;
    return events;
  }
  async function resolveDressSource(state,side,slot,index,id,skillEvent){
    const owner=state[side],dress=owner.dressUnits?.[slot];
    if(dress?.cards[index]===id&&!owner.locked.has(slot)){
      await skillEvent('dressSource',{side,slot:'dress:'+slot+':'+index});
    }
  }
  async function newDressSources(battle,side,slot,skillEvent){
    const dress=battle.state[side].dressUnits?.[slot];
    if(!dress?.newMaterials)return;
    const materials=dress.newMaterials;
    delete dress.newMaterials;
    for(const item of materials)await resolveDressSource(battle.state,side,slot,item.index,item.id,skillEvent);
  }

  async function unitEntered(battle,entry,skillEvent){
    const {side,slot,id,...details}=entry;
    const context={...details,side,enteredId:id,enteredSlot:slot};
    await skillEvent('unitEntered',context);
    if(slot==='vanguard'){
      await skillEvent('vanguardEntered',context);
    }else if(rear.includes(slot)){
      await newDressSources(battle,side,slot,skillEvent);
      const opposing=side==='player'?'opponent':'player';
      await skillEvent('enemyUnitEntered',{...context,side:opposing});
      if(entry.enterFrom==='prison')await skillEvent('prisonReleased',{...context,side:opposing});
    }
  }

  async function dispatch(battle, rule, events, hooks){
    const {state}=battle;
    if(state.result)return;
    const {skillEvent, entryAbilities, riddenAbilities, effectDamage}=hooks;
    for(const damage of events.damage){
      await effectDamage(damage);
      if(state.result)return;
    }
    if(events.ride){
      const ride=events.ride,enterFrom=ride.method||ride.from||'drop';
      await riddenAbilities(ride.side);
      await entryAbilities('vanguard');
      await skillEvent('enter',{side:ride.side,slot:'vanguard',rideFrom:ride.id,enterFrom});
      await unitEntered(battle,{side:ride.side,slot:'vanguard',id:ride.toId,rideFrom:ride.id,enterFrom},skillEvent);
    }
    for(const entry of events.entries){
      if(state[entry.side].field[entry.slot]!==entry.id)continue;
      if(!entry.suppressAuto){
        await entryAbilities(entry.slot);
        await skillEvent('enter',entry);
      }
      if(entry.replacedId)await skillEvent('replaced',{...entry,enteredId:entry.id});
      await unitEntered(battle,entry,skillEvent);
    }
    for(const event of events.powers)if(state[event.side].field[event.slot]===event.id)await skillEvent('powerRaised',event);
    for(const event of events.selections)if(state[event.side].field[event.slot]===event.id)await skillEvent(event.event||'algrSelected',event);
    for(const orderUse of events.orders)await skillEvent('orderUsed',{side:rule.side,orderUse});
    for(const transition of events.transitions){
      if(transition.stride){
        const {side}=transition;
        await skillEvent('strided',{side});
        await entryAbilities('vanguard');
        await skillEvent('enter',{side,slot:'vanguard',enterFrom:'gDeck'});
        await unitEntered(battle,{side,slot:'vanguard',id:transition.id,enterFrom:'gDeck'},skillEvent);
        continue;
      }
      if(transition.operate){
        const index=transition.orderIndex;
        if(state[transition.side].order[index]?.cardId===transition.id){
          await skillEvent('operate',{side:transition.side,slot:'order:'+index,transition});
        }
        continue;
      }
      if(transition.soulBlastCount){
        await skillEvent('soulBlasted',{side:transition.side,transition:{...transition,count:transition.soulBlastCount}});
      }
      if(transition.dressMaterial&&Number.isInteger(transition.dressIndex)){
        await resolveDressSource(state,transition.side,transition.to,transition.dressIndex,transition.id,skillEvent);
        continue;
      }
      if(transition.to==='arms'){
        await skillEvent('equipped',{side:transition.side,armSide:transition.armSide,equippedId:transition.id});
        continue;
      }
      if(transition.stand){
        await skillEvent('unitStood',{side:transition.side,transition});
        continue;
      }
      if(transition.rearLeavePower?.length)await skillEvent('rearLeft',{side:transition.side,transition});
      if(transition.to==='order'&&state[transition.side].order[transition.orderIndex]?.cardId===transition.id){
        await skillEvent('orderPlaced',{side:transition.side,slot:'order:'+transition.orderIndex});
        continue;
      }
      const pile=state[transition.side][transition.to];
      if(!Array.isArray(pile))continue;
      const index=pile[transition.index]===transition.id?transition.index:pile.lastIndexOf(transition.id);
      if(transition.soulBlast){
        if(index>=0)await skillEvent('soulBlastedCard',{side:transition.side,transition:{...transition,index}});
        continue;
      }
      if(index>=0&&transition.to==='drop')await skillEvent('retired',{side:transition.side,transition:{...transition,index}});
      if(index>=0&&transition.to==='soul')await skillEvent('soulPlaced',{side:transition.side,transition:{...transition,index}});
      if(transition.to==='hand'&&rear.includes(transition.from)){
        if(index>=0)await skillEvent('returnedToHand',{side:transition.side,transition:{...transition,index}});
        await skillEvent('rearReturned',{side:transition.side,transition});
      }
      if(index>=0&&transition.to==='hand'&&transition.from==='deck'&&transition.reveal)await skillEvent('revealedToHand',{side:transition.side,transition:{...transition,index}});
      if(index>=0&&transition.to==='bind'){
        await skillEvent('bound',{side:transition.side,transition:{...transition,index}});
        if(rear.includes(transition.from))await skillEvent('rearBound',{side:transition.side,transition:{...transition,index}});
      }
      if(transition.to==='gauge')await skillEvent('gaugePlaced',{side:transition.side,transition:{...transition,index}});
      if(transition.soulCharge)await skillEvent('soulCharged',{side:transition.side,transition:{...transition,index}});
      if(transition.to==='drop')for(const side of ['player','opponent'])await skillEvent('rearRetired',{side,transition});
    }
    for(const discard of events.discards){
      const side=discard.side||rule.side,drop=state[side].drop;
      let index=drop[discard.index]===discard.id?discard.index:drop.lastIndexOf(discard.id);
      if(index>=0&&discard.strideDiscard){
        await skillEvent('strideDiscard',{side,discard:{id:discard.id,index},slot:'drop:'+index});
        index=drop[index]===discard.id?index:drop.lastIndexOf(discard.id);
      }
      if(index>=0)await skillEvent(discard.from==='deck'?'deckDiscard':discard.from==='order'?'orderDiscard':'handDiscard',{side,discard:{id:discard.id,index},slot:'drop:'+index});
      const currentDrop=state[side].drop;
      const remaining=currentDrop[index]===discard.id?index:currentDrop.lastIndexOf(discard.id);
      if(remaining>=0&&discard.from==='hand'&&side===state.turn)await skillEvent('otherDiscard',{side,discard:{id:discard.id,index:remaining}});
    }
  }

  async function resolve(battle,event,ctx,choose,execute,include=()=>true,resolved){
    if(!battle.skills||battle.state.abilities===false)return;
    const seen=new Set();
    const keyFor=rule=>[rule.slot,rule.id,rule.kind,rule.text].join('|');
    while(!battle.state.result){
      const candidates=battle.skills.available(event,ctx).filter(rule=>{
        const key=keyFor(rule);
        return include(rule)&&!seen.has(key)&&!resolved?.has(key);
      });
      if(!candidates.length)break;
      const rule=await choose(candidates,event,ctx);
      if(!rule)break;
      const changed=await execute(rule);
      const key=keyFor(rule);
      if(changed)resolved?.add(key);
      if(!changed||['handDiscard','deckDiscard','orderDiscard','strideDiscard','retired','soulPlaced','soulBlastedCard','bound','gaugePlaced'].includes(event)||!['drop','damage','soul','gauge'].includes(rule.sourceZone))seen.add(key);
    }
    if(event==='battleEnd')battle.state[ctx.side].rasPending=false;
  }
  return {consume,dispatch,resolve,unitEntered};
})();
if(typeof module!=='undefined')module.exports=MissionSkillEvents;
