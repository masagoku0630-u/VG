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

  async function dispatch(battle, rule, events, hooks){
    const {state}=battle;
    const {skillEvent, entryAbilities, riddenAbilities, effectDamage}=hooks;
    const opposingSide = rule.side === 'player' ? 'opponent' : 'player';
    if(state.result || battle.checkDamageLimit(rule.side) || battle.checkDamageLimit(opposingSide))return;
    for(const damage of events.damage){
      await effectDamage(damage);
      if(state.result)return;
    }
    if(events.ride){
      const ride=events.ride,enterFrom=ride.method||ride.from||'drop';
      await riddenAbilities(ride.side);
      await entryAbilities('vanguard');
      await skillEvent('enter',{side:ride.side,slot:'vanguard',rideFrom:ride.id,enterFrom});
      await skillEvent('vanguardEntered',{side:ride.side,rideFrom:ride.id,enterFrom});
    }
    for(const entry of events.entries){
      if(state[entry.side].field[entry.slot]!==entry.id)continue;
      if(!entry.suppressAuto){
        await entryAbilities(entry.slot);
        await skillEvent('enter',entry);
      }
      if(entry.replacedId)await skillEvent('replaced',{...entry,enteredId:entry.id});
      await skillEvent('unitEntered',{side:entry.side,enteredId:entry.id,enteredSlot:entry.slot});
    }
    for(const event of events.powers)if(state[event.side].field[event.slot]===event.id)await skillEvent('powerRaised',event);
    for(const event of events.selections)if(state[event.side].field[event.slot]===event.id)await skillEvent(event.event||'algrSelected',event);
    for(const orderUse of events.orders)await skillEvent('orderUsed',{side:rule.side,orderUse});
    for(const transition of events.transitions){
      if(transition.stand){
        await skillEvent('unitStood',{side:transition.side,transition});
        continue;
      }
      const pile=state[transition.side][transition.to];
      if(!Array.isArray(pile))continue;
      const index=pile[transition.index]===transition.id?transition.index:pile.lastIndexOf(transition.id);
      if(index>=0&&transition.to==='drop')await skillEvent('retired',{side:transition.side,transition:{...transition,index}});
      if(index>=0&&transition.to==='soul')await skillEvent('soulPlaced',{side:transition.side,transition:{...transition,index}});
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
      const index=drop[discard.index]===discard.id?discard.index:drop.lastIndexOf(discard.id);
      if(index>=0)await skillEvent(discard.from==='deck'?'deckDiscard':'handDiscard',{side,discard:{id:discard.id,index},slot:'drop:'+index});
      const currentDrop=state[side].drop;
      const remaining=currentDrop[index]===discard.id?index:currentDrop.lastIndexOf(discard.id);
      if(remaining>=0&&discard.from!=='deck'&&side===state.turn)await skillEvent('otherDiscard',{side,discard:{id:discard.id,index:remaining}});
    }
  }

  async function resolve(battle,event,ctx,choose,execute,include=()=>true){
    if(!battle.skills||battle.state.abilities===false)return;
    const seen=new Set();
    while(!battle.state.result){
      const candidates=battle.skills.available(event,ctx).filter(r=>include(r)&&!seen.has(r.slot+'|'+r.kind+'|'+r.text));
      if(!candidates.length)break;
      const rule=await choose(candidates,event,ctx);
      if(!rule)break;
      const changed=await execute(rule);
      if(!changed||['handDiscard','deckDiscard','retired','soulPlaced','bound','gaugePlaced'].includes(event)||!['drop','damage','soul','gauge'].includes(rule.sourceZone))seen.add(rule.slot+'|'+rule.kind+'|'+rule.text);
    }
    if(event==='battleEnd')battle.state[ctx.side].rasPending=false;
  }
  return {consume,dispatch,resolve};
})();
if(typeof module!=='undefined')module.exports=MissionSkillEvents;
