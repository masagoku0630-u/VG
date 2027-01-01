const assert=require('node:assert/strict'),fs=require('node:fs'),test=require('node:test');
const root=require('node:path').join(__dirname,'..');
const dirs=fs.readdirSync(root);
const path=n=>require('node:path').join(root,dirs.find(x=>fs.existsSync(require('node:path').join(root,x,n))),n);
const raw=JSON.parse(fs.readFileSync(path('cards_data.json'),'utf8')).map(({image,...card})=>card),cards=new Map(raw.map(c=>[c.cardId,c]));
const B=require(path('mission-battle.js')),C=require(path('mission-text-compiler.js'));
const Events=require(path('mission-events.js'));
const blocks=new Map(JSON.parse(fs.readFileSync(path('ability-blocks.json'),'utf8')).map(x=>[x.text,x]));
const id=name=>{const c=raw.find(c=>c.name===name&&c.cardId.startsWith('DZ-'))||raw.find(c=>c.name===name);assert.ok(c,name);return c.cardId};
const I={rez:'DZ-BT01/010',ver:'DZ-BT17/010',flav:'DZ-BT17/011',nil:'DZ-BT02/011',moon:'DZ-BT17/T03',starter:'DZ-BT01/117',crit:'DZ-SD04/014',orca:'DZ-BT14/014',pg:'D-BT06/050',energy:'DZ-SD04/005',ref:'DZ-BT08/012',
 vita:id('奇跡の運命王 レザエル・ヴィータ'),plus:id('プラスパラース・ドラゴン'),seidi:id('槌砕の騎士 セイディ'),aerial:id('エーリアル・セージ'),catels:id('明敏の騎士 カテルス'),varga:id('無双の運命者 ヴァルガ・ドラグレス'),zalva:id('無双の幻真獣 ザルヴァ・ドラグニア'),obo:id('オブドラスグレイブ・ドラゴン'),ras:id('無双の魔刃竜 ヴァルガ・ドラグレス "羅刹"'),shuura:id('ドラグリッター シュウラ'),midhat:id('ドラグリッター ミドハト'),gabu:id('魔王竜 ガブエリウス "幻影"'),hekko:id('赫月光'),pias:id('パイアスブレス・ドラゴン'),blitz:id('人竜の絆'),romia:id('神秘の双子姉妹 ロミア＆ルミア')};
const e=(id,count=1)=>({cardId:id,count}),entries=list=>list.map(id=>e(id));
const focusedCoverage=new Set();
test.after(()=>{
  if(process.env.RECIPE_TEST_COVERAGE_FOCUSED)fs.writeFileSync(process.env.RECIPE_TEST_COVERAGE_FOCUSED,JSON.stringify([...focusedCoverage]));
});
function fixture(p={},q={},phase='battle',cardPool=cards){
 const base={field:{vanguard:I.rez},remainingMain:[e(I.orca,24)],damage:[e(I.crit,4)],soul:[e(I.starter,4)],hand:[],drop:[],order:[],energy:9,generator:[e(I.energy)]};
 const battle=B.start({player:{...base,...p},opponent:{...base,...q}},cardPool,[],blocks);
 Object.assign(battle.state,{phase,turn:'player',turnNumber:3});const {state,skills}=battle;
 const run=skills.run;
 skills.run=async(rule,choose)=>{
   const resolved=await run(rule,choose);
   if(resolved){
     const event=rule.program?.event||rule.event;
     const candidates=C.compile(cards.get(rule.id)?.effect,blocks).filter(program=>program.event===event);
     const text=rule.text||rule.program?.text||rule.effectText||(candidates.length===1?candidates[0].text:null);
     if(text)focusedCoverage.add([rule.id,event,text].join('|'));
   }
   return resolved;
 };
 return {battle,state,skills,p:state.player,q:state.opponent};
}
const first=async(title,opts)=>opts.find(o=>!o.disabled);
async function use(f,event,ctx={},pick=first,op){
 const rules=f.skills.available(event,{side:'player',...ctx});const r=op?rules.find(r=>r.program?.steps.at(-1)?.op===op||r.kind===op):rules[0];
 assert.ok(r,event+' '+op+' '+JSON.stringify(rules.map(r=>r.text)));assert.ok(await f.skills.run(r,pick),event+' '+r.title);return r;
}

async function useCard(f,cardId,event,ctx={},choose=first,op){
  const rules=f.skills.available(event,{side:'player',...ctx});
  const rule=rules.find(rule=>rule.id===cardId&&(!op||rule.kind===op||rule.program?.steps.at(-1)?.op===op));
  assert.ok(rule,cards.get(cardId).name+' '+event+' の発動条件');
  assert.ok(await f.skills.run(rule,choose),cards.get(cardId).name+' '+event+' の処理');
  return rule;
}

function fightEvents(f,choose=first){
  async function execute(rule){
    const resolved=await f.skills.run(rule,choose);
    await Events.dispatch(f.battle,rule,Events.consume(f.state,resolved),{
      skillEvent,entryAbilities:async()=>{},riddenAbilities:side=>skillEvent('ridden',{side,slot:'vanguard'}),
      effectDamage:damage=>f.battle.effectDamage(damage,undefined,{skill:skillEvent})
    });
    return resolved;
  }
  const skillEvent=(event,ctx)=>Events.resolve(f.battle,event,ctx,candidates=>candidates[0],execute);
  return {skill:skillEvent,execute};
}

test('エスペラルイデアはオーバードレス登場でドロップの素材を集め、Vのアタックで素材分強化する',async()=>{
  const esper='DZ-SS22/001', trickstar=id('トリクスタ'), valiente='D-BT01/001';
  const f=fixture({field:{vanguard:esper,frontLeft:trickstar},hand:entries([esper]),drop:entries([valiente,I.orca,trickstar])},{damage:[]},'main');
  const {skill}=fightEvents(f);
  assert.ok(f.battle.call(0,'frontLeft',['frontLeft']));
  await skill('enter',{side:'player',slot:'frontLeft',enterFrom:'overDress'});
  assert.deepEqual([...f.p.dressUnits.frontLeft.cards].sort(),[trickstar,valiente,trickstar].sort());
  assert.deepEqual(f.p.drop,[I.orca]);
  f.state.phase='battle';
  assert.ok(await f.battle.attack('frontLeft',false,'vanguard',[],undefined,{skill}));
  const power=f.battle.power(f.p,'frontLeft');
  assert.ok(await f.battle.attack('vanguard',false,'vanguard',[],undefined,{skill}));
  assert.ok(!f.p.rested.has('frontLeft'));
  assert.equal(f.battle.power(f.p,'frontLeft'),power+15000);
});

test('リヴェルベラのブースト終了時に戻ったルフルは、CB1で1枚引く',async()=>{
  const artisaria='DZ-SS22/356', rufuru='DZ-SS22/367', reverb='DZ-SS22/377', music='DZ-SS22/411';
  const f=fixture({field:{vanguard:artisaria,frontLeft:rufuru,backLeft:reverb},order:entries([music])},{damage:[]});
  const {skill}=fightEvents(f);
  assert.ok(await f.battle.attack('frontLeft',true,'vanguard',[],undefined,{skill}));
  assert.deepEqual(f.p.hand,[rufuru,I.orca]);
  assert.ok(f.p.soul.includes(reverb));
  assert.equal(f.p.damageDown.size,1);
  assert.equal(f.p.field.frontLeft,undefined);
  assert.equal(f.p.field.backLeft,undefined);
});

test('インバルディオの起動で置いたヴォルフロントと、ヘイデイの初回アタックが発動する',async()=>{
  const inbaldio='DZ-SS22/143', wolf='DZ-SS22/163', heyday='DZ-SS22/144', system='DZ-SS22/T05';
  const f=fixture({field:{vanguard:inbaldio,frontLeft:heyday,backLeft:I.starter},order:entries([system]),
    drop:entries([wolf]),gauge:entries([wolf,wolf])},{damage:[]},'main');
  const powerBefore=f.battle.power(f.p,'vanguard');
  const rearPowerBefore=f.battle.power(f.p,'frontLeft');
  const {skill}=fightEvents(f,(title,options,optional)=>optional&&title!=='自己改修ゲージとして置くカード'?null:first(title,options));
  await skill('main',{side:'player',slot:'vanguard'});
  assert.equal(f.p.gauge.length,3);
  assert.equal(f.battle.power(f.p,'vanguard'),powerBefore+10000);
  assert.equal(f.battle.power(f.p,'frontLeft'),rearPowerBefore+10000);
  f.state.phase='battle';
  assert.ok(await f.battle.attack('frontLeft',false,'vanguard',[],undefined,{skill}));
  assert.ok(!f.p.rested.has('frontLeft'));
  assert.equal(f.p.damageDown.size,2);
  assert.ok(await f.battle.attack('frontLeft',false,'vanguard',[],undefined,{skill}));
  assert.ok(f.p.rested.has('frontLeft'));
  assert.equal(f.p.damageDown.size,2);
});

test('スフィルトはレヴォルドレスでVが登場した時にスタンドし、パワーが上がる',async()=>{
  const youth='DZ-SS22/217', gust='DZ-SS22/219', sphilt='DZ-SS22/253';
  const f=fixture({field:{vanguard:youth,backCenter:sphilt},hand:entries([gust])},{damage:[]});
  const {skill}=fightEvents(f);
  const powerBefore=f.battle.power(f.p,'backCenter');
  assert.ok(await f.battle.attack('vanguard',true,'vanguard',[],undefined,{skill}));
  assert.equal(f.p.field.vanguard,gust);
  assert.ok(!f.p.rested.has('backCenter'));
  assert.equal(f.battle.power(f.p,'backCenter'),powerBefore+10000);
});

test('英勇のフォリエはスタンド中だけ前後を入れ替え、クロツァードはスカウトから連続ライドする',async()=>{
  const clotz='DZ-SS22/135', dianoth='DZ-SS22/136', forier='DZ-SS22/167', elcis='DZ-SS22/148', base='DZ-SS22/209';
  const f=fixture({field:{vanguard:clotz,frontLeft:elcis,backLeft:I.starter,backCenter:forier,frontRight:elcis},
    order:entries([base]),drop:entries([dianoth])},{damage:[]},'main');
  const {skill}=fightEvents(f);
  await skill('main',{side:'player',slot:'order:0'});
  assert.equal(f.p.scout[0],dianoth);
  f.state.phase='battle';
  const firstAttack=await f.battle.attack('vanguard',true,'vanguard',[],undefined,{skill});
  assert.ok(firstAttack);
  assert.equal(f.p.field.vanguard,dianoth);
  assert.equal(f.p.field.backLeft,I.starter);
  assert.deepEqual(f.p.scout,[clotz]);
  assert.equal(f.skills.drive(f.p,'vanguard'),1);
  const secondAttack=await f.battle.attack('vanguard',false,'vanguard',[],undefined,{skill});
  assert.equal(secondAttack.checks.filter(check=>check.label==='ドライブチェック').length,1);
  f.state.phase='end';
  await skill('turnEnd',{side:'player'});
  assert.equal(f.p.field.vanguard,clotz);
  assert.ok(f.p.rested.has('vanguard'));
  assert.deepEqual(f.p.scout,[]);

  const swap=fixture({field:{vanguard:dianoth,frontLeft:elcis,backLeft:I.starter,backCenter:forier},damage:[]},{damage:[]});
  const {skill:swapSkill}=fightEvents(swap);
  assert.ok(await swap.battle.attack('vanguard',false,'vanguard',[],undefined,{skill:swapSkill}));
  assert.equal(swap.p.field.frontLeft,I.starter);
  assert.equal(swap.p.field.backLeft,elcis);
  assert.ok(swap.p.rested.has('backCenter'));
  assert.equal(swap.p.soul.length,3);
});

test('バティカルはメインフェイズの相手リアガード退却からコールにつなげる',async()=>{
  const bowal='DZ-SS22/010', batical='DZ-SS22/046', jheva='DZ-SS22/005', trickstar=id('トリクスタ');
  const pra=id('装照竜 グレイルミラ');
  const f=fixture({field:{vanguard:jheva,frontLeft:bowal,frontRight:batical},dressUnits:{frontLeft:{type:'crossOverDress',cards:[trickstar,pra]}},
    remainingMain:[e(I.starter,12)]},{field:{vanguard:I.rez,frontLeft:I.orca},damage:[]},'main');
  const {skill}=fightEvents(f,async(title,options,optional,finish,decision)=>{
    if(decision?.callId)return options.find(option=>option.slot==='backLeft');
    return first(title,options);
  });
  await skill('main',{side:'player',slot:'frontLeft'});
  assert.equal(f.p.soul.length,1);
  assert.equal(f.q.field.frontLeft,undefined);
  assert.equal(f.p.field.backLeft,I.starter);
  assert.deepEqual(f.q.drop,[I.orca]);
});

test('ドラジュエルドのSB4でエンプーサがスタンドし、終了時に退却してソウルから回収する',async()=>{
  const magnus='DZ-SS22/082', empusa='DZ-SS22/087';
  const f=fixture({field:{vanguard:magnus,frontLeft:empusa},soul:entries([I.starter,'DZ-SS22/111',I.orca,I.rez,I.orca]),damage:[]},{damage:[]});
  const {skill}=fightEvents(f);
  assert.ok(await f.battle.attack('frontLeft',false,'vanguard',[],undefined,{skill}));
  assert.ok(f.p.rested.has('frontLeft'));
  assert.ok(await f.battle.attack('vanguard',false,'vanguard',[],undefined,{skill}));
  assert.equal(f.p.soul.length,1);
  assert.ok(!f.p.rested.has('frontLeft'));
  f.state.phase='end';
  const handBefore=f.p.hand.length;
  await skill('turnEnd',{side:'player'});
  assert.equal(f.p.field.frontLeft,undefined);
  assert.ok(f.p.drop.includes(empusa));
  assert.equal(f.p.hand.length,handBefore+1);
  assert.equal(f.p.soul.length,0);
});

test('グレード3を公開したイルティードとジオルドラールは、ガード時にシールドが5000増える',async()=>{
  const alden='DZ-SS22/212', iltide='DZ-SS22/213', magnus='DZ-SS22/082', zord='DZ-SS22/083';
  for(const [guardian,gradeThree] of [[iltide,alden],[zord,magnus]]){
    const f=fixture({field:{vanguard:I.rez}},{field:{vanguard:I.orca},remainingRide:entries([gradeThree]),hand:entries([guardian]),damage:[]});
    const {skill}=fightEvents(f);
    const attack=await f.battle.attack('vanguard',false,'vanguard',[0],undefined,{skill});
    assert.deepEqual(attack.guardians,[guardian]);
    const shield=Number(cards.get(guardian).shield);
    assert.equal(attack.guarded.units.opponent.vanguard,f.battle.power(f.q,'vanguard')+shield+5000);
    assert.deepEqual(f.q.rideDeck,[gradeThree]);
  }
});

test('英勇の基地からガーディアンに出たニーヒアは、SB2で1枚引く',async()=>{
  const niihia='DZ-SS22/149', dianoth='DZ-SS22/136', aegis='DZ-SS22/205', aias='DZ-SS22/209';
  const f=fixture({field:{vanguard:dianoth},order:entries([aias,aegis]),soul:[e(I.starter,3)],drop:entries([niihia]),damage:[]},
    {field:{vanguard:I.rez},damage:[]},'main');
  const {skill}=fightEvents(f);
  await skill('main',{side:'player',slot:'order:0'});
  assert.deepEqual(f.p.scout,[niihia]);
  f.state.phase='battle';
  f.state.turn='opponent';
  const attack=await f.battle.enemyAttack('vanguard',[],'vanguard',undefined,{skill},false);
  assert.deepEqual(attack.guardians,[niihia]);
  assert.deepEqual(f.p.hand,[I.orca]);
  assert.equal(f.p.soul.length,0);
  assert.ok(f.p.drop.includes(niihia));
});

test('スクワーロルのターン1回は、ブースト後に移動した先でも消えない',async()=>{
  const levi='DZ-BT04/013', squirrel='DZ-SS22/301';
  const f=fixture({field:{vanguard:levi,frontLeft:I.orca,frontRight:I.orca,backLeft:squirrel}},{damage:[]});
  f.p.infiniteMarkers={own:{backRight:1},enemy:{}};
  const {skill}=fightEvents(f,(title,options)=>options.find(option=>option.slot==='backRight')||first(title,options));
  assert.ok(await f.battle.attack('frontLeft',true,'vanguard',[],undefined,{skill}));
  assert.equal(f.p.field.backRight,squirrel);
  assert.ok(!f.p.rested.has('backRight'));
  assert.equal(f.p.soul.length,3);
  assert.ok(await f.battle.attack('frontRight',true,'vanguard',[],undefined,{skill}));
  assert.equal(f.p.field.backRight,squirrel);
  assert.ok(f.p.rested.has('backRight'));
  assert.equal(f.p.soul.length,3);
});

test('バウルヴェルリーナは追加コストを払うか選べ、払わなくてもパワーが上がる',async()=>{
  const bowal='DZ-SS22/010', jheva='DZ-SS22/005', trickstar=id('トリクスタ'), pra=id('装照竜 グレイルミラ');
  for(const mode of ['pay','skip','unavailable']){
    const f=fixture({field:{vanguard:jheva,frontLeft:bowal},dressUnits:{frontLeft:{type:'crossOverDress',cards:[trickstar,pra]}},
      damage:mode==='unavailable'?[]:entries([I.orca])},{damage:[]});
    const {skill}=fightEvents(f,(title,options)=>title.includes('追加コスト')&&mode==='skip'?null:first(title,options));
    const result=await f.battle.attack('frontLeft',false,'vanguard',[],undefined,{skill});
    assert.equal(result.declared.units.player.frontLeft,23000);
    assert.equal(result.checks.filter(check=>check.label==='ドライブチェック').length,mode==='pay'?1:0);
    assert.equal(f.p.damageDown.size,mode==='pay'?1:0);
  }
});

test('アルティサリアがコールした夜影兵をブーストしたナビティーは、ソウルに置かれてCC1する',async()=>{
  const artisaria='DZ-SS22/356', navity='DZ-SS22/370', music='DZ-SS22/411', token='DZ-SS22/T02';
  const f=fixture({field:{vanguard:artisaria,backLeft:navity},order:entries([music]),damage:entries([I.orca])},{damage:[]});
  const {skill}=fightEvents(f,(title,options,optional,finish,decision)=>{
    if(decision?.callId===token)return options.find(option=>option.slot==='frontLeft');
    return first(title,options);
  });
  assert.ok(await f.battle.attack('vanguard',false,'vanguard',[],undefined,{skill}));
  assert.equal(f.p.field.frontLeft,token);
  assert.equal(f.p.damageDown.size,1);
  assert.ok(await f.battle.attack('frontLeft',true,'vanguard',[],undefined,{skill}));
  assert.equal(f.p.field.backLeft,undefined);
  assert.ok(f.p.soul.includes(navity));
  assert.equal(f.p.damageDown.size,0);
});

test('MegaЯoManiAで呪縛された夜影兵はその場で消える',async()=>{
  const alt='DZ-SS22/356', mania='DZ-SS22/412', token='DZ-SS22/T02';
  const f=fixture({field:{vanguard:alt},hand:entries([mania])},
    {field:{vanguard:alt,frontLeft:token}},'main');
  const {skill}=fightEvents(f);
  await skill('main',{side:'player',slot:'vanguard'});
  assert.deepEqual(f.p.order.map(entry=>entry.cardId),[mania]);
  assert.equal(f.q.field.frontLeft,undefined);
  assert.ok(!f.q.locked.has('frontLeft'));
  assert.deepEqual(f.q.removed,[]);
  assert.deepEqual(f.q.drop,[]);
});

test('ルミノエルが出した夜影兵はそのターンにアタックできず、ガードの退却コストには使える',async()=>{
  const alt='DZ-SS22/356', lumine='DZ-SS22/361', token='DZ-SS22/T02';
  const f=fixture({field:{vanguard:alt,frontRight:token},hand:entries([lumine,lumine]),damage:[]},
    {field:{vanguard:alt},damage:[]},'main');
  const {skill}=fightEvents(f,(title,options,optional,finish,decision)=>{
    if(decision?.callId===token)return options.find(option=>option.slot==='frontLeft');
    return first(title,options);
  });
  assert.ok(f.battle.call(0,'backCenter'));
  await skill('enter',{side:'player',slot:'backCenter',enterFrom:'hand'});
  assert.equal(f.p.energy,7);
  assert.equal(f.p.field.frontLeft,token);
  f.state.phase='battle';
  assert.ok(!f.battle.attackers(f.p).includes('frontLeft'));
  assert.ok(f.battle.attackers(f.p).includes('frontRight'));

  f.skills.endTurn('player');
  f.battle.standForTurn('opponent');
  f.state.turnNumber++;
  const result=await f.battle.enemyAttack('vanguard',[0],'vanguard',undefined,{skill},false);
  assert.deepEqual(result.guardians,[lumine]);
  assert.equal(result.guarded.units.player.vanguard,38000);
  assert.equal(f.p.field.frontLeft,undefined);
  assert.equal(f.p.field.frontRight,undefined);
});

test('新たな始まりは通常プレイで山札の福音を手札に加える',async()=>{
  const gospel='DZ-SS22/421', beginning='DZ-SS22/422', zephyro='DZ-SS22/414';
  const f=fixture({field:{vanguard:zephyro},hand:entries([beginning]),remainingMain:entries([I.orca,gospel,I.orca]),damage:entries([I.orca])},{},'main');
  const {execute}=fightEvents(f);
  const order=f.skills.normalOrderRule(0);
  assert.ok(order);
  assert.ok(await execute(order));
  assert.deepEqual(f.p.hand,[gospel]);
  assert.deepEqual(f.p.drop,[beginning]);
  assert.equal(f.p.damageDown.size,1);
});

test('リアガードのスタンドからザムーパドルゥとフリフリ・レータスが同じ縦列でスタンドする',async()=>{
  const bav='DZ-SS22/003', yugma='DZ-SS22/024', zamu='DZ-SS22/038';
  const nanacril='DZ-SS22/277', lettuce='DZ-SS22/316', fulars='DZ-SS22/315';
  for(const [vanguard,front,back,otherRear] of [[bav,yugma,zamu,zamu],[nanacril,fulars,lettuce,fulars]]){
    const f=fixture({field:{vanguard,frontLeft:front,backLeft:back,backRight:otherRear},
      fieldConditions:{frontLeft:'rest',backLeft:'rest',backRight:'rest'},damage:entries([I.orca])},{damage:[]});
    const {skill}=fightEvents(f,(title,options)=>options.find(option=>option.slot==='frontLeft')||first(title,options));
    const powerBefore=f.battle.power(f.p,'backLeft');
    assert.ok(await f.battle.attack('vanguard',false,'vanguard',[],undefined,{skill}));
    assert.ok(!f.p.rested.has('frontLeft'));
    assert.ok(!f.p.rested.has('backLeft'));
    assert.ok(f.p.rested.has('backRight'));
    assert.equal(f.battle.power(f.p,'backLeft'),powerBefore+(vanguard===bav?5000:0));
  }
});

test('イルティードはバトル中の同じ縦列のスタンドで起き、ターン終了時にソウルに置かれる',async()=>{
  const alden='DZ-SS22/212', iltide='DZ-SS22/213', ratio='DZ-SS22/221';
  const f=fixture({field:{vanguard:alden,frontLeft:I.orca,backLeft:iltide,frontRight:ratio},
    fieldConditions:{frontLeft:'rest',backLeft:'rest'},hand:entries([I.orca]),damage:entries([I.orca])},{damage:[]});
  const run=f.skills.run;
  const iltideEvents=[];
  f.skills.run=async(rule,choose)=>{
    const resolved=await run(rule,choose);
    if(resolved&&rule.id===iltide)iltideEvents.push(rule.event);
    return resolved;
  };
  const {skill}=fightEvents(f,(title,options,optional,finish,decision)=>{
    if(decision?.callId)return options.find(option=>option.slot==='frontRight');
    return options.find(option=>option.slot==='frontLeft')||first(title,options);
  });
  assert.ok(await f.battle.attack('vanguard',false,'vanguard',[],undefined,{skill}));
  assert.deepEqual(iltideEvents,['unitStood']);
  assert.ok(!f.p.rested.has('backLeft'));
  f.state.phase='end';
  await skill('turnEnd',{side:'player'});
  assert.ok(f.p.soul.includes(iltide));
  assert.equal(f.p.field.backLeft,undefined);
});

test('キルナ・コバルトはメインフェイズに相手リアガードを収容し、パワーが2000上がる',async()=>{
  const kilna='DZ-SS22/169', seraph='DZ-SS22/137', prison='DZ-SS22/207';
  const f=fixture({field:{vanguard:seraph,frontLeft:kilna},order:entries([prison])},
    {field:{vanguard:I.rez,frontLeft:I.orca}},'main');
  const powerBefore=f.battle.power(f.p,'frontLeft');
  await fightEvents(f).skill('main',{side:'player',slot:'frontLeft'});
  assert.equal(f.q.field.frontLeft,undefined);
  assert.deepEqual(f.p.prison.map(entry=>entry.id),[I.orca]);
  assert.equal(f.battle.power(f.p,'frontLeft'),powerBefore+2000);
  assert.equal(f.p.damageDown.size,1);
});

test('A.I.A.S.は基地が4枚ある時に英勇を回収し、次のヴァンガード能力のCBを減らす',async()=>{
  const dianoth='DZ-SS22/136', elcis='DZ-SS22/148', aegis='DZ-SS22/205', aias='DZ-SS22/209';
  const f=fixture({field:{vanguard:dianoth},order:[e(aias),e(aegis,3)],drop:entries([elcis]),damage:[]},{damage:[]},'main');
  const {execute,skill}=fightEvents(f);
  const rule=f.skills.available('main',{side:'player',slot:'order:0'}).find(candidate=>candidate.program.steps.at(-1)?.op==='aiasDiscount');
  assert.ok(rule);
  assert.ok(await execute(rule));
  assert.ok(f.p.soul.includes(aias));
  assert.deepEqual(f.p.hand,[elcis]);
  assert.equal(f.p.order.length,3);
  f.state.phase='battle';
  const result=await f.battle.attack('vanguard',false,'vanguard',[],undefined,{skill});
  assert.equal(result.declared.units.player.vanguard,28000);
  assert.equal(f.q.damage.length,2);
});

test('フリルドロッドはアーシャの下でアタック後に別名リアガードの同名をコールする',async()=>{
  const ahsha='DZ-SS21/001', frilled='DZ-SS21/005', twin='DZ-SS21/007';
  const f=fixture({field:{vanguard:ahsha,frontLeft:frilled,frontRight:twin},remainingMain:[e(twin,8)],damage:entries([I.orca])},{damage:[]});
  const {skill}=fightEvents(f,(title,options,optional,finish,decision)=>{
    if(decision?.callId)return options.find(option=>option.slot==='backRight');
    return first(title,options);
  });
  const power=f.battle.power(f.p,'frontLeft');
  const result=await f.battle.attack('frontLeft',false,'vanguard',[],undefined,{skill});
  assert.equal(result.declared.units.player.frontLeft,power+5000);
  assert.equal(f.p.field.backRight,twin);
  assert.equal(f.p.damageDown.size,1);
});

test('装備後にアタックしたハリバドラ・バラートはそのバトル中だけパワーが5000上がる',async()=>{
  const bav='DZ-SS22/003', hari='DZ-SS22/023', arms='DZ-SS22/070';
  const f=fixture({field:{vanguard:bav,frontLeft:hari},hand:entries([arms])},{damage:[]},'main');
  const {skill,execute}=fightEvents(f);
  assert.ok(await execute(f.skills.normalOrderRule(0)));
  assert.equal(f.p.arms.left.id,arms);
  f.state.phase='battle';
  const baseline=f.battle.power(f.p,'frontLeft');
  const result=await f.battle.attack('frontLeft',false,'vanguard',[],undefined,{skill});
  assert.equal(result.declared.units.player.frontLeft,baseline+5000);
  assert.equal(f.battle.power(f.p,'frontLeft'),baseline);
});

test('アインガルテンはオーダーゾーンからドロップに置かれた時に戻せる',async()=>{
  const eingarten='DZ-SS22/206';
  const f=fixture({drop:entries([eingarten])},{},'main');
  const {skill}=fightEvents(f);
  await Events.dispatch(f.battle,{side:'player'},
    {damage:[],entries:[],powers:[],selections:[],orders:[],transitions:[],discards:[{side:'player',from:'order',id:eingarten,index:0}]},
    {skillEvent:skill});
  assert.deepEqual(f.p.order.map(entry=>entry.cardId),[eingarten]);
  assert.deepEqual(f.p.drop,[]);
});

test('メープルは煌求者のテグリアがいるときだけ同じ縦列のスタンドに反応する',async()=>{
  const maple='DZ-SS22/413', tegrea='fixture:tegrea';
  // 現在のカードリストにテグリアがいないため、条件に使う名前とキーワードをテスト用に用意する。
  const pool=new Map(cards).set(tegrea,{...cards.get(I.rez),name:'テグリア（テスト用）',effect:'【煌求者】'});
  const f=fixture({field:{vanguard:tegrea,frontLeft:I.orca,backLeft:maple},fieldConditions:{backLeft:'rest'}},{},'battle',pool);
  const {skill}=fightEvents(f);
  await skill('unitStood',{side:'player',transition:{side:'opponent',slot:'frontLeft',id:I.orca}});
  assert.ok(f.p.rested.has('backLeft'));
  await skill('unitStood',{side:'player',transition:{side:'player',slot:'frontLeft',id:I.orca}});
  assert.ok(!f.p.rested.has('backLeft'));
  f.state.phase='end';
  await skill('turnEnd',{side:'player'});
  assert.deepEqual(f.p.drop,[maple]);
});

test('超越コストで捨てたウォルブリージアが自動能力で1枚引く',async()=>{
  const ahsha='DZ-SS21/001',arborea='DZ-SS21/018',wolbreesia='D-LBT04/003';
  const f=fixture({field:{vanguard:ahsha},gDeck:entries([arborea]),hand:entries([wolbreesia])},{},'ride');
  f.p.ahshaCrest='DZ-SS21/T01';
  const top=f.p.deck[0];
  const stride=await useCard(f,arborea,'strideStep');
  await Events.dispatch(f.battle,stride,Events.consume(f.state,true),{
    skillEvent:async(event,ctx)=>{
      if(event==='strideDiscard')await useCard(f,wolbreesia,event,ctx);
    },entryAbilities:async()=>{},riddenAbilities:async()=>{},effectDamage:async()=>{}
  });
  assert.deepEqual(f.p.hand,[top]);
  assert.deepEqual(f.p.drop,[wolbreesia]);
});

test('ターヌゥのコール先をキャンセルすると同じ登場で再発動しない',async()=>{
  const tarnu='DZ-BT13/101',magnolia='DZ-SS22/272';
  const f=fixture({field:{vanguard:magnolia},drop:entries([tarnu])},{},'ride');
  let prompts=0;
  await Events.resolve(f.battle,'vanguardEntered',{side:'player'},rules=>rules[0],rule=>f.skills.run(rule,()=>{
    assert.equal(++prompts,1);
    return null;
  }));
  assert.equal(prompts,1);
  assert.deepEqual(f.p.drop,[tarnu]);
});

test('ブラジェドでダメージを回収した後も残りの表裏を維持する',async()=>{
  const alphard='DZ-BT13/001',brajed='DZ-BT13/107';
  const f=fixture({field:{vanguard:brajed},hand:entries([alphard]),damage:[e(I.crit),{...e(I.starter),faceDown:true}]},{},'ride');
  assert.ok(f.battle.ride(0,false));
  await useCard(f,brajed,'ridden',{slot:'vanguard'});
  assert.deepEqual([...f.p.damageDown],[1,2]);
  f.state.phase='end';
  await useCard(f,alphard,'turnEnd',{slot:'vanguard'});
  assert.deepEqual(f.p.hand,[I.crit]);
  assert.deepEqual([...f.p.damageDown],[0,1]);
});

test('メインフェイズ後半の再評価でコールしたリアガードの起動能力を解決する',async()=>{
  const leedy='D-BT02/103';
  const f=fixture({}, {hand:entries([leedy])},'main');
  f.state.turn='opponent';
  const resolved=new Set();
  const main=()=>Events.resolve(f.battle,'main',{side:'opponent'},rules=>rules.find(rule=>rule.id===leedy),
    rule=>f.skills.run(rule,first),undefined,resolved);
  await main();
  assert.equal(f.q.soul.length,4);
  assert.ok(f.battle.call(0,'frontLeft'));
  await main();
  assert.equal(f.q.soul.length,2);
  assert.equal(f.q.driveTriggerPower,5000);
  await main();
  assert.equal(f.q.soul.length,2);
});

test('バヴサーガラの装備からトリクムーンをコールし、ヴェルロードのドレスブーストまで進める',async()=>{
  const bav='DZ-SS22/003',velord='DZ-SS22/030',trickmoon='DZ-SS22/054',left='DZ-SS22/070',right='DZ-SS22/071';
  const f=fixture({field:{vanguard:bav,frontLeft:I.orca},hand:entries([left,velord,right]),drop:entries([trickmoon])},
    {field:{vanguard:I.rez}},'main');
  const choose=async(title,options,optional,_finish,context)=>{
    if(context?.callId===trickmoon)return options.find(option=>option.slot==='backCenter');
    return first(title,options);
  };
  async function execute(rule){
    const changed=await f.skills.run(rule,choose);
    await Events.dispatch(f.battle,rule,Events.consume(f.state,changed),{
      skillEvent,entryAbilities:async()=>{},riddenAbilities:async()=>{},effectDamage:async()=>{}
    });
    return changed;
  }
  function skillEvent(event,ctx){return Events.resolve(f.battle,event,ctx,rules=>rules[0],execute);}
  assert.ok(await execute(f.skills.normalOrderRule(0)));
  assert.equal(f.p.arms.left.id,left);
  assert.equal(f.p.field.backCenter,trickmoon);
  assert.equal(f.p.damageDown.size,0,'中央後列へコールしたトリクムーンのカウンターチャージ');
  const index=f.p.hand.indexOf(velord),dress=f.battle.dressOptions(index,'backCenter')[0];
  assert.ok(dress&&f.battle.call(index,'backCenter',dress.sources));
  await skillEvent('enter',{side:'player',slot:'backCenter',enterFrom:dress.type});
  assert.deepEqual(f.p.dressUnits.backCenter.cards,[trickmoon]);
  assert.equal(f.p.arms.right.id,right);
  f.state.phase='battle';
  const baseline=f.battle.power(f.p,'frontLeft');
  assert.ok(await f.battle.attack('vanguard',true,'vanguard',[],undefined,{skill:skillEvent}));
  assert.equal(f.battle.power(f.p,'frontLeft'),baseline+10000,'ヴェルロードがブーストして装備2枚分のパワーを得る');
});

test('ゼーリストークンはパワー13000で、他のユニットへのアタックに対して退却して守る',async()=>{
  const zeris='DZ-BT14/016',token='D-PR/1673';
  const f=fixture({field:{vanguard:zeris}}, {field:{vanguard:I.rez,frontLeft:I.orca}},'main');
  await useCard(f,zeris,'main',{slot:'vanguard'});
  assert.equal(f.p.field.backCenter,token);
  assert.equal(f.battle.power(f.p,'backCenter'),13000);
  assert.equal(f.skills.drive(f.p,'backCenter'),1);
  assert.ok(f.battle.attackers().includes('backCenter'));
  assert.equal(f.skills.available('turnEnd',{side:'player',slot:'backCenter'}).length,0);
  assert.equal(f.skills.available('attacked',{side:'player',targetSlot:'backCenter'}).length,0);

  Object.assign(f.state,{phase:'battle',turn:'opponent',turnNumber:4});
  f.q.turnPower.frontLeft=18000-Number(cards.get(I.orca).power);
  const originalDamage=f.p.damage.length;
  let guarded=false;
  await f.battle.enemyAttack('frontLeft',[],'vanguard',undefined,{twoPlayers:true,async skill(event,ctx){
    if(event!=='attacked')return;
    const rule=await useCard(f,token,event,ctx);
    assert.equal(rule.optional,true);
    assert.equal(f.p.field.backCenter,undefined);
    assert.equal(f.battle.power(f.p,'vanguard'),23000);
    guarded=true;
  }},false);
  assert.ok(guarded);
  assert.equal(f.p.damage.length,originalDamage);
  assert.equal(f.battle.power(f.p,'vanguard'),13000);
  assert.ok(!f.p.drop.includes(token));
});

test('ゼーリストークンは持ち主のターンを越えて残り、相手のターン終了時に強制退却する',async()=>{
  const token='D-PR/1673';
  const f=fixture({field:{vanguard:I.rez,backCenter:token}}, {},'end');
  const end=async side=>{
    f.state.turn=side;
    for(const [event,owner] of [['turnEnd',side],['turnEndOther',side==='player'?'opponent':'player']]){
      await Events.resolve(f.battle,event,{side:owner},rules=>rules[0],rule=>{
        assert.equal(rule.optional,false);
        return f.skills.run(rule,first);
      });
    }
  };
  await end('player');
  assert.equal(f.p.field.backCenter,token);
  await end('opponent');
  assert.equal(f.p.field.backCenter,undefined);
  assert.ok(!f.p.drop.includes(token));
});

test('エルジェニアで同じ番号のカードを戻してもライドデッキ由来の1枚だけ表に置く',async()=>{
  const starter=I.starter,gradeOne='DZ-SS13/003',elgenia='DZ-BT02/098',riel='DZ-SS13/001';
  const f=fixture({field:{vanguard:starter},remainingRide:entries([gradeOne,elgenia,riel]),
    hand:entries([starter,I.crit,I.crit]),soul:[]},{},'ride');
  assert.equal(f.battle.ride(0,true,0),true);
  const soulIndex=f.p.soul.indexOf(starter);
  f.skills.transferRideOrigin(f.p,'soul',soulIndex,'drop');
  f.p.drop.push(...f.p.soul.splice(soulIndex,1));
  assert.equal(f.battle.ride(0,true,0),true);
  assert.equal(f.battle.ride(0,true,0),true);
  const deckBefore=[...f.p.deck];
  await useCard(f,elgenia,'ridden',{slot:'vanguard'},async(_title,options)=>options.find(option=>option.id===starter));
  assert.deepEqual(f.p.rideDeck,[starter]);
  assert.deepEqual([...f.p.rideDeckFaceUp],[0]);
  assert.deepEqual(f.p.deck,[...deckBefore,starter]);
  assert.deepEqual(f.p.drop,[I.crit,I.crit]);
  assert.deepEqual(f.state.skillMotions.filter(motion=>motion.id===starter).map(({to,reveal})=>[to,reveal]),[['deck',false],['rideDeck',true]]);
});

test('アーシャの超越条件、超越コスト、ハーツとGゾーンを処理する',async()=>{
  const ahsha='DZ-SS21/001',kera='DZ-SS21/002',dian='DZ-SS21/003',oz='DZ-SS21/004',frilled='DZ-SS21/005',pleasant='DZ-SS21/010';
  const gladiolus='DZ-SS21/007',padmini='DZ-SS21/008',dream='DZ-SS21/017',arborea='DZ-SS21/018',crest='DZ-SS21/T01';
  const f=fixture({field:{vanguard:dian,frontLeft:gladiolus,backCenter:kera,backRight:kera},damage:[],drop:entries([pleasant]),
    gDeck:entries([arborea,dream]),hand:entries([padmini,frilled])},
    {field:{vanguard:I.starter}},'ride');
  await useCard(f,dian,'enter',{slot:'vanguard',rideFrom:oz,enterFrom:'rideDeck'});
  assert.equal(f.p.ahshaCrest,crest);
  f.p.field.vanguard=kera;
  f.p.hand.push(ahsha);
  assert.equal(f.battle.ride(f.p.hand.length-1,false),true);
  const soulBefore=f.p.soul.length;
  await useCard(f,kera,'ridden',{slot:'vanguard'},async(_title,options)=>options.find(option=>option.slot==='backLeft'));
  assert.equal(f.p.field.backLeft,kera);
  assert.equal(f.p.soul.length,soulBefore);
  f.state.ridden=null;
  const keraRule=await useCard(f,kera,'enter',{slot:'backCenter'});
  assert.equal(keraRule.optional,false);
  assert.equal(f.skills.available('enter',{side:'player',slot:'backRight'}).length,0);
  f.p.turnStartGrade=2;
  const candidates=()=>f.skills.available('strideStep',{side:'player'}).map(rule=>rule.id);
  assert.deepEqual(candidates(),[]);
  assert.equal(f.battle.hasStrideOption(),false);
  f.q.field.vanguard=I.rez;
  assert.deepEqual(candidates(),[arborea]);
  assert.equal(f.battle.hasStrideOption(),true);
  f.p.turnPower.vanguard=5000;
  f.p.critical.vanguard=1;
  f.p.driveDelta=-1;
  const before=f.p.hand.length;
  const stride=await useCard(f,arborea,'strideStep',{},async(_title,options,optional)=>{
    if(optional)return null;
    return options.find(option=>option.id===frilled);
  });
  assert.equal(f.p.heart.id,ahsha);
  assert.equal(f.p.field.vanguard,arborea);
  assert.deepEqual(f.skills.names(arborea,'V',f.p),['春色の花乙姫アルボレア','ラナンキュラスの花乙女アーシャ']);
  assert.equal(f.battle.power(f.p,'vanguard'),28000);
  assert.equal(f.skills.drive(f.p,'vanguard'),3);
  assert.equal(f.skills.critical(f.p,'vanguard'),1);
  await Events.dispatch(f.battle,stride,Events.consume(f.state,true),{
    skillEvent:async(event,ctx)=>{
      if(event==='strideDiscard')await useCard(f,frilled,event,ctx);
      if(event==='vanguardEntered')await useCard(f,pleasant,event,ctx,async(title,options)=>
        title.includes('サークル')?options.find(option=>option.slot==='backLeft'):first(title,options));
      if(event==='strided'){
        f.p.deck.unshift(gladiolus);
        await useCard(f,ahsha,event,ctx,async(title,options,optional)=>{
          if(title==='コール先のサークル')return options.find(option=>option.slot==='frontRight');
          return optional&&!options.length?null:first(title,options);
        });
      }
    },entryAbilities:async()=>{},riddenAbilities:async()=>{},effectDamage:async()=>{}
  });
  assert.deepEqual(f.p.drop,[frilled,kera]);
  assert.equal(f.p.hand.length,before);
  assert.equal(f.p.field.frontRight,gladiolus);
  assert.equal(f.battle.power(f.p,'frontRight'),12000);
  assert.equal(f.p.field.backLeft,pleasant);
  assert.equal(f.battle.power(f.p,'backLeft'),10000);
  assert.equal(f.p.energy,6);

  f.p.damage.push(I.crit);
  f.state.phase='battle';
  await useCard(f,arborea,'attack',{slot:'vanguard'},async(title,options,optional)=>optional?null:first(title,options));
  assert.deepEqual(f.p.gDeck,[dream]);
  assert.deepEqual([...f.p.gFaceUp],[0]);
  assert.equal(f.battle.power(f.p,'vanguard'),33000);
  f.skills.endStride('player');
  assert.equal(f.p.field.vanguard,ahsha);
  assert.equal(f.p.heart,undefined);
  assert.deepEqual(f.p.gDeck,[dream,arborea]);
  assert.deepEqual([...f.p.gFaceUp],[0,1]);
  assert.equal(f.battle.power(f.p,'vanguard'),28000);
  assert.equal(f.skills.critical(f.p,'vanguard'),2);
  assert.equal(f.battle.power(f.p,'frontLeft'),30000);
});

test('レガリスピースの使用制限と守護の法陣のドロップ能力を分けて処理する',async()=>{
  const cup='DZ-SS22/418',twincast='DZ-SS22/423',unit=I.orca;
  const f=fixture({hand:entries([cup,twincast]),field:{vanguard:I.rez,frontLeft:unit}}, {},'main');
  f.p.lastRideTurn=f.state.turnNumber;
  assert.equal(f.skills.normalOrderRule(0),null);
  f.p.lastRideTurn--;
  assert.ok(await f.skills.run(f.skills.normalOrderRule(0),first));
  assert.equal(f.p.persona,10000);
  assert.equal(f.p.regalisUsed,true);
  f.battle.standForTurn('opponent');
  f.state.phase='battle';
  const order=f.skills.blitzOrderRule('player',f.p.hand.indexOf(twincast),'frontLeft');
  assert.ok(order);
  assert.deepEqual(order.program.steps,[]);
  assert.ok(await f.skills.run(order,first));
  assert.equal(f.skills.bonus(f.p,'frontLeft','power'),0);
  await useCard(f,twincast,'attacked',{targetSlot:'frontLeft'});
  assert.equal(f.skills.bonus(f.p,'frontLeft','power'),5000*Number(cards.get(unit).grade));
  assert.deepEqual(f.p.removed,[twincast]);
});

test('ティックダウンとぺいしぇんすは公開カード、山札のグレード、表のダメージを区別する',async()=>{
  const tick='DZ-SS22/110',patience='DZ-SS22/109',riel='DZ-SS22/080',ramgi='DZ-SS22/090',order='DZ-SS22/132',cup='DZ-SS22/418';
  const f=fixture({field:{vanguard:I.orca,frontLeft:tick},remainingRide:entries([riel])},{},'main');
  f.p.deck=[ramgi,cup,...f.p.deck];
  assert.ok(!f.skills.available('enter',{side:'player',slot:'frontLeft',enterFrom:'drop'}).length);
  await useCard(f,tick,'enter',{slot:'frontLeft',enterFrom:'hand'},async(title,options)=>{
    if(title.startsWith('カードを選ぶ')){
      assert.equal(options.find(o=>o.id===cup).disabled,true);
      assert.equal(options.find(o=>o.id===ramgi).disabled,false);
    }
    return first(title,options);
  });
  assert.deepEqual(f.p.hand,[ramgi]);
  assert.equal(f.p.energy,6);
  f.p.field={vanguard:riel,frontRight:patience};
  f.p.damage=[I.crit,order,I.starter];
  f.p.damageDown=new Set([2]);
  const top=f.p.deck[0];
  await useCard(f,patience,'enter',{slot:'frontRight',enterFrom:'drop'});
  assert.deepEqual(f.p.hand,[ramgi,order]);
  assert.deepEqual(f.p.damage,[I.crit,I.starter,top]);
  assert.deepEqual([...f.p.damageDown],[1]);
  assert.equal(f.p.energy,4);
});

test('High Five! のドロップからのプレイと付与能力を通常の移動イベントで解決する',async()=>{
  const highFive='DZ-SS22/410',rishia='DZ-SS22/354',larchika='DZ-SS22/365';
  const f=fixture({field:{vanguard:rishia,frontRight:larchika},drop:entries([highFive]),damage:[],hand:entries([I.orca])},{},'main');
  const order=f.skills.normalOrderRule(0,'drop');
  assert.ok(order);
  assert.ok(await f.skills.run(order,first));
  assert.deepEqual(f.p.bind,[highFive]);
  assert.equal(f.p.field.frontLeft,I.orca);
  assert.equal(f.skills.bonus(f.p,'frontLeft','power'),5000);
  f.p.damage=[I.crit];
  f.state.phase='battle';
  const attack={slot:'vanguard',targetSlot:'vanguard',attackerId:rishia,attackerSlot:'vanguard',attackerGrade:3,attackerSide:'player'};
  const rule=await useCard(f,rishia,'attack',attack);
  const processed=[];
  await Events.dispatch(f.battle,rule,Events.consume(f.state,true),{
    skillEvent:async(event,ctx)=>{
      processed.push(event);
      if(event==='rearLeft')assert.ok(await f.skills.run(f.skills.available(event,ctx)[0],first));
    },entryAbilities:async()=>{},riddenAbilities:async()=>{},effectDamage:async()=>{}
  });
  assert.ok(processed.includes('rearLeft'));
  assert.equal(f.skills.bonus(f.p,'vanguard','power'),15000);
});

test('水想幻獣を山札から選んでもコール先を上書きせず手札に加える',async()=>{
  const habitat='DZ-SS22/351';
  const f=fixture({hand:entries([habitat]),field:{vanguard:I.rez,frontLeft:I.orca}},{},'main');
  f.p.deck.unshift(habitat);
  const rule=f.skills.normalOrderRule(0);
  assert.ok(rule);
  assert.ok(await f.skills.run(rule,async(title,options)=>{
    assert.ok(!title.includes('コール先'));
    return options.find(o=>o.id===habitat&&!o.disabled);
  }));
  assert.deepEqual(f.p.hand,[habitat]);
  assert.deepEqual(f.p.drop,[habitat]);
  assert.equal(f.p.field.frontLeft,I.orca);
  assert.equal(f.p.unitsEnteredThisTurn||0,0);
});

test('トールパーズは同じカード番号のメインデッキのカードとライドデッキのカードを区別する',async()=>{
  const tolpaz='DZ-SS22/239';
  const gradeOneId=raw.find(c=>c.cardType==='ノーマルユニット'&&c.grade==='1')?.cardId;
  const gradeTwoId=raw.find(c=>c.cardType==='ノーマルユニット'&&c.grade==='2')?.cardId;
  assert.ok(gradeOneId&&gradeTwoId);
  const f=fixture({
    field:{vanguard:I.starter},remainingRide:entries([gradeOneId,gradeTwoId,I.rez]),
    hand:entries([I.crit,I.crit,I.crit,tolpaz]),soul:entries([I.starter])
  },{},'ride');
  for(let turn=1;turn<=3;turn++){
    f.state.turnNumber=turn;
    assert.ok(f.battle.ride(0,true,0));
  }
  f.state.phase='main';
  assert.ok(f.battle.call(0,'frontLeft'));
  const picked=[];
  await useCard(f,tolpaz,'enter',{slot:'frontLeft',enterFrom:'hand'},async(title,options)=>{
    if(title.includes('表でライドデッキに置く')){
      assert.ok(options.every(o=>o.index!==0));
      picked.push(options[0].id);
      return options[0];
    }
    return first(title,options);
  });
  assert.deepEqual(picked,[I.starter,gradeOneId]);
  assert.deepEqual(f.p.rideDeck,picked);
  assert.deepEqual([...f.p.rideDeckFaceUp],[0,1]);
  assert.deepEqual(f.p.soul,[I.starter,gradeTwoId]);
});

test('マグノリアの後列インターセプトとセロールのペルソナ強化を条件付きで適用する',async()=>{
  const magnolia='DZ-SS22/272',serol='DZ-SS22/305',gynosla='DZ-SS22/288';
  const f=fixture({field:{vanguard:magnolia,backLeft:gynosla,backRight:serol}},{field:{vanguard:I.starter}},'main');
  assert.equal(f.skills.canInterceptRear(f.p,'backLeft'),false);
  f.q.field.vanguard=I.rez;
  assert.equal(f.skills.canInterceptRear(f.p,'backLeft'),true);
  assert.equal(f.skills.canInterceptRear(f.p,'backRight'),false);
  const base=Number(cards.get(gynosla).power);
  assert.equal(f.battle.power(f.p,'backLeft'),base+5000);
  f.p.persona=10000;
  assert.equal(f.battle.power(f.p,'backLeft'),base+15000);
  assert.equal(f.skills.drive(f.p,'vanguard'),3);
  await useCard(f,magnolia,'main',{slot:'vanguard'});
  assert.ok(f.skills.canAttackRear(f.p,'backLeft'));
  f.p.locked.add('backRight');
  assert.equal(f.battle.power(f.p,'backLeft'),base+5000);
});

test('マグナスの異なるグレード4枚のソウルブラストは1回のスタンド誘発として処理する',async()=>{
  const magnus='DZ-SS22/082',ravena='DZ-SS22/084',glint='DZ-SS22/106';
  const grades=[I.starter,glint,I.orca,I.rez];
  assert.equal(new Set(grades.map(id=>cards.get(id).grade)).size,4);
  const f=fixture({field:{vanguard:magnus,frontLeft:ravena},soul:entries([...grades,I.starter]),fieldConditions:{frontLeft:'rest'}});
  const attack={slot:'vanguard',targetSlot:'vanguard',attackerId:magnus,attackerSlot:'vanguard',attackerGrade:3,attackerSide:'player'};
  const rule=await useCard(f,magnus,'attack',attack);
  assert.equal(f.battle.power(f.q,'vanguard'),0);
  assert.equal(f.skills.critical(f.p,'vanguard'),2);
  assert.deepEqual(f.p.soul,[I.starter]);
  assert.ok(f.p.rested.has('frontLeft'));
  let triggered=0;
  await Events.dispatch(f.battle,rule,Events.consume(f.state,true),{
    skillEvent:async(event,ctx)=>{
      if(event==='soulBlasted'){
        triggered++;
        await useCard(f,ravena,event,ctx);
      }
    },entryAbilities:async()=>{},riddenAbilities:async()=>{},effectDamage:async()=>{}
  });
  assert.equal(triggered,1);
  assert.ok(!f.p.rested.has('frontLeft'));
  assert.equal(f.p.damageDown.size,1);
});

test('トロイメントは後列3体のブーストを同じバトルで処理する',async()=>{
  const troyment='DZ-SS22/276',gracia='DZ-SS22/310';
  const f=fixture({field:{vanguard:troyment,backLeft:gracia,backCenter:gracia,backRight:gracia},fieldConditions:{backLeft:'rest'}});
  const boosts=[];
  const result=await f.battle.attack('vanguard',false,'vanguard',[],async()=> 'vanguard',{
    async skill(event,ctx){
      await Events.resolve(f.battle,event,ctx,async rules=>rules[0],rule=>f.skills.run(rule,first));
    },
    boost(_side,slot){boosts.push(slot);},
    async reveal(_card,apply){await apply();}
  });
  assert.deepEqual(boosts,['backLeft','backCenter','backRight']);
  assert.equal(result.declared.units.player.vanguard,Number(cards.get(troyment).power)+3*(Number(cards.get(gracia).power)+5000));
  assert.equal(result.checks.filter(check=>check.label==='ドライブチェック').length,3);
});

test('ナナクリルは楽園のリアガードの枚数に応じて真宵楽園とトリプルドライブを切り替える',()=>{
  const nanacril='DZ-SS22/277',bernoa='DZ-SS22/278',noctran='DZ-SS22/298',leaves='DZ-SS22/299';
  const f=fixture({field:{vanguard:nanacril,frontLeft:bernoa,backCenter:noctran,backLeft:leaves}});
  const base=Number(cards.get(bernoa).power);
  assert.equal(f.skills.drive(f.p,'vanguard'),3);
  assert.equal(f.battle.power(f.p,'frontLeft'),base+5000);
  f.p.locked.add('backLeft');
  assert.equal(f.skills.drive(f.p,'vanguard'),2);
  assert.equal(f.battle.power(f.p,'frontLeft'),base);
});

test('通常のグリードンはソウルの同名カードがある間だけ6ダメージで敗北しない',async()=>{
  const greedon='DZ-SS22/076';
  const f=fixture({field:{vanguard:greedon},soul:entries([greedon]),damage:[e(I.orca,5)]});
  const view={async reveal(_card,apply){await apply();}};
  await f.battle.effectDamage({side:'player',count:1},first,view);
  assert.equal(f.p.damage.length,6);
  assert.ok(!f.state.result);
  f.p.soul=[];
  f.skills.checkDamageLimit();
  assert.equal(f.state.result,'6ダメージで敗北');
});

test('グリードンはバトル終了時にスタンドし、再アタックもツインドライブする',async()=>{
  const greedon='DZ-SS22/076', fujo='DZ-SS22/096', aqueen='DZ-SS22/092', sarshow='DZ-SS22/094';
  const field={vanguard:greedon,frontLeft:fujo,frontRight:aqueen,backLeft:sarshow,backRight:aqueen};
  const f=fixture({field,soul:[e(I.starter,8)],damage:[]},{field:{vanguard:I.rez,frontLeft:I.orca},damage:[]});
  const fired=[];
  const skill=async(event,ctx)=>Events.resolve(f.battle,event,ctx,candidates=>candidates[0],async rule=>{
    assert.ok(await f.skills.run(rule,first));
    fired.push(rule.id+' '+event);
    await Events.dispatch(f.battle,rule,Events.consume(f.state,true),{skillEvent:skill});
    return true;
  });
  const attack=guards=>f.battle.attack('vanguard',false,'vanguard',guards,undefined,{skill});
  const drives=result=>result.checks.filter(check=>check.label==='ドライブチェック').length;
  assert.equal(drives(await attack([])),2);
  assert.ok(!f.p.rested.has('vanguard'));
  assert.deepEqual(f.p.drop,[I.starter,I.starter]);
  assert.equal(f.p.soul.length,10);
  assert.deepEqual(f.p.field,{vanguard:greedon});
  assert.equal(f.battle.power(f.p,'vanguard'),28000);
  assert.ok(fired.includes(fujo+' soulPlaced'));
  assert.ok(!f.q.field.frontLeft);

  f.q.hand=[I.crit];
  const second=await attack([0]);
  assert.equal(drives(second),2);
  assert.deepEqual(f.p.bind,[fujo]);
  assert.deepEqual(second.guardians,[]);
  assert.deepEqual(f.q.hand,[I.crit]);
  assert.ok(f.p.rested.has('vanguard'));
});

test('グリードン・マスクスは仮面でライドでき、ソウルの条件を満たすと1ターンに1回スタンドする',async()=>{
  const greedon='DZ-SS22/076', masks='DZ-SS22/075', maskOrder='DZ-SS22/420';
  const aqueen='DZ-SS22/092', sarshow='DZ-SS22/094', goman='DZ-SS22/111';
  const field={vanguard:greedon,frontLeft:aqueen,frontRight:sarshow,backLeft:aqueen,backRight:sarshow,backCenter:aqueen};
  const f=fixture({field,hand:entries([masks]),drop:entries([maskOrder]),soul:entries([aqueen,sarshow,goman]),damage:[e(I.orca,5)]},{damage:[]},'main');
  await useCard(f,maskOrder,'main',{},first,'maskSkillRide');
  assert.equal(f.p.field.vanguard,masks);
  assert.ok(f.p.soul.includes(maskOrder));
  assert.equal(f.p.persona,10000);
  f.p.deck.splice(0,7,I.orca,goman,I.orca,I.orca,I.orca,I.orca,I.orca);
  await useCard(f,masks,'main');
  assert.deepEqual(f.p.removed,[greedon]);
  assert.ok(f.p.hand.includes(goman));

  await f.battle.effectDamage({side:'player',count:1},first,{});
  assert.equal(f.p.damage.length,6);
  assert.ok(!f.state.result);
  f.state.phase='battle';
  const skill=async(event,ctx)=>Events.resolve(f.battle,event,ctx,candidates=>candidates[0],rule=>f.skills.run(rule,first));
  const attack=()=>f.battle.attack('vanguard',false,'vanguard',[],undefined,{skill});
  const base=f.battle.power(f.p,'vanguard');
  const initialSoul=[...f.p.soul];
  f.p.soul=f.p.soul.filter(id=>id!==goman);
  await attack();
  assert.ok(f.p.rested.has('vanguard'));
  assert.equal(Object.keys(f.p.field).length,6);
  f.p.rested.delete('vanguard');
  f.p.soul=initialSoul;

  const attack1=await attack();
  assert.equal(attack1.checks.filter(check=>check.label==='ドライブチェック').length,2);
  assert.ok(!f.p.rested.has('vanguard'));
  assert.equal(f.p.soul.length,initialSoul.length+3);
  assert.equal(f.battle.power(f.p,'vanguard'),base+5000);

  const rearSlots=['frontLeft','frontRight','backLeft','backRight','backCenter'];
  const vacant=rearSlots.find(slot=>!f.p.field[slot]);
  f.p.field[vacant]=f.p.hand.splice(f.p.hand.indexOf(goman),1)[0];
  assert.equal(rearSlots.filter(slot=>f.p.field[slot]&&!f.p.rested.has(slot)).length,3);
  const attack2=await attack();
  assert.equal(attack2.checks.filter(check=>check.label==='ドライブチェック').length,2);
  assert.ok(f.p.rested.has('vanguard'));
  assert.equal(f.p.soul.length,initialSoul.length+3);

  await f.battle.effectDamage({side:'player',count:1},first,{});
  assert.equal(f.state.result,'7ダメージで敗北');
});

test('ギャラクトラズは相手が選んだカードを収容し、所有者がコストを払ってコールできる',async()=>{
  const prison='DZ-SS22/207',aquas='DZ-SS22/139',taser='DZ-SS22/138',ceras='DZ-SS22/137';
  const f=fixture({field:{vanguard:ceras,frontLeft:aquas,frontRight:taser},order:entries([prison])},{drop:entries([I.orca])},'main');
  await useCard(f,aquas,'enter',{slot:'frontLeft',enterFrom:'hand'},async(title,options,_optional,_finish,context)=>{
    assert.equal(context.chooserSide,'opponent');
    return first(title,options);
  });
  assert.deepEqual(f.q.drop,[]);
  assert.equal(f.p.prison[0].id,I.orca);
  f.state.turn='opponent';
  const rule=f.skills.available('main',{side:'opponent',slot:'enemyOrder:0'}).find(rule=>rule.id===prison);
  assert.ok(rule);
  assert.ok(await f.skills.run(rule,first));
  await Events.dispatch(f.battle,rule,Events.consume(f.state,true),{
    skillEvent:async(event,ctx)=>{
      if(event==='enemyUnitEntered')await useCard(f,taser,event,ctx);
      if(event==='prisonReleased')await useCard(f,prison,event,ctx);
    },entryAbilities:async()=>{},riddenAbilities:async()=>{},effectDamage:async()=>{}
  });
  assert.deepEqual(f.p.prison,[]);
  assert.equal(f.q.field.frontLeft,I.orca);
  assert.ok(f.q.rested.has('frontLeft'));
  assert.equal(f.p.soulChargedTurn,f.state.turnNumber);
});

test('フーリの登場時能力は相手側の同じ縦列にある自分の無限鱗粉マーカーでも発動する',async()=>{
  const houri='DZ-BT04/059';
  const cases=[
    {side:'player',slot:'frontLeft',own:{backLeft:1},enemy:{},expected:true},
    {side:'player',slot:'frontLeft',own:{},enemy:{backRight:1},expected:true},
    {side:'opponent',slot:'backRight',own:{},enemy:{frontLeft:1},expected:true},
    {side:'player',slot:'backCenter',own:{},enemy:{backCenter:1},expected:true},
    {side:'player',slot:'frontLeft',own:{},enemy:{frontLeft:1},expected:false},
    {side:'player',slot:'frontLeft',own:{},enemy:{},otherMarker:{frontRight:1},expected:false}
  ];
  for(const {side,slot,own,enemy,otherMarker,expected} of cases){
    const setup={hand:entries([houri]),drop:entries([I.orca])};
    const f=fixture(...(side==='player'?[setup,{}]:[{},setup]),'main');
    const who=f.state[side],other=f.state[side==='player'?'opponent':'player'];
    f.state.turn=side;
    who.infiniteMarkers={own,enemy};
    if(otherMarker)other.infiniteMarkers={own:otherMarker,enemy:{[slot]:1}};
    assert.ok(f.battle.call(0,slot));
    const context={side,slot,enterFrom:'hand'};
    const rule=f.skills.available('enter',context).find(rule=>rule.id===houri);
    assert.equal(!!rule,expected,JSON.stringify({side,slot,own,enemy,otherMarker}));
    if(!rule)continue;
    assert.ok(await f.skills.run(rule,async(title,options)=>
      options.find(option=>option.slot&&option.slot!==slot)||first(title,options)));
    assert.equal(who.damageDown.size,1);
    assert.ok(Object.values(who.field).includes(I.orca));
    assert.equal(f.battle.power(who,slot),Number(cards.get(houri).power));
  }
});

test('無限の知識とフーリの連続コールで相手側のマーカーを数える',async()=>{
  const houri='DZ-BT04/059',knowledge='DZ-BT04/062',levi='DZ-BT04/013';
  const Events=require(path('mission-events.js'));
  const f=fixture({field:{vanguard:levi},hand:entries([knowledge]),drop:entries([houri,I.orca])},{},'main');
  f.p.infiniteMarkers={own:{backCenter:1},enemy:{frontRight:1,backRight:1}};
  const order=f.skills.normalOrderRule(0);
  assert.ok(order);
  assert.ok(await f.skills.run(order,async(title,options)=>
    options.find(option=>option.slot==='frontLeft')||first(title,options)));
  assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(houri).power)+10000);
  await Events.dispatch(f.battle,order,Events.consume(f.state,true),{
    entryAbilities:async()=>{},
    async skillEvent(event,context){
      if(event!=='enter')return;
      await useCard(f,houri,event,context,async(title,options)=>
        options.find(option=>option.slot==='frontRight')||first(title,options));
    }
  });
  assert.equal(f.p.field.frontRight,I.orca);
  assert.equal(f.p.damageDown.size,1);
  assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(houri).power)+20000);
});

test('フーリのパワー増加はコールを見送っても適用され、上書きしたユニットには移らない',async()=>{
  const houri='DZ-BT04/059';
  for(const replace of [false,true]){
    const f=fixture({field:{vanguard:I.rez,frontLeft:houri},drop:entries([houri])},{},'main');
    f.p.infiniteMarkers={own:{backCenter:1},enemy:{frontRight:1,backRight:1}};
    await useCard(f,houri,'enter',{slot:'frontLeft',enterFrom:'hand'},async(title,options)=>
      title.startsWith('カードを選ぶ')&&!replace?null:first(title,options));
    assert.equal(f.p.damageDown.size,1);
    assert.equal(f.state.skillEntries.length,Number(replace));
    assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(houri).power)+(replace?0:10000));
  }
});

test('アドルファスは2枚引いたあとの手札からノーマルユニット1枚を捨てられる',async()=>{
  const adolphas='DZ-BT02/099',elgenia='DZ-BT02/098';
  for(const route of ['normal','alternative','noNormal']){
    const f=fixture({
      field:{vanguard:adolphas},remainingRide:[e(elgenia)],hand:entries([I.blitz,I.crit])
    },{},'ride');
    const drawn=[route==='noNormal'?I.hekko:I.orca,I.pg];
    // 守護者はノーマルユニットなので、該当カードがない場合はトリガーを引く。
    if(route==='noNormal')drawn[1]=I.crit;
    f.p.deck=[...drawn,I.ref];
    assert.ok(f.battle.ride(0,true,0));
    let singleChoice=false,twoDiscards=0;
    await useCard(f,adolphas,'ridden',{slot:'vanguard'},async(title,choices,optional)=>{
      if(title.startsWith('2枚引いたあとの手札')){
        singleChoice=true;
        assert.equal(optional,false);
        assert.deepEqual(choices.filter(choice=>choice.id).map(choice=>choice.id),drawn);
        return route==='alternative'?choices.find(choice=>choice.done):choices.find(choice=>choice.id===I.orca);
      }
      if(title.startsWith('捨てる手札を選ぶ')){
        twoDiscards++;
        assert.ok(choices.every(choice=>choice.required));
      }
      return choices.find(choice=>choice.id===adolphas)||choices[0];
    },'adolphasDiscard');
    assert.equal(singleChoice,route!=='noNormal');
    assert.equal(twoDiscards,route==='normal'?0:2);
    assert.deepEqual(f.p.deck,[I.ref]);
    const discarded=f.state.skillDiscards.filter(card=>card.from==='hand');
    assert.equal(discarded.length,route==='normal'?1:2);
    if(route==='normal'){
      assert.equal(discarded[0].id,I.orca);
      assert.deepEqual(f.p.hand,[I.crit,I.pg]);
    }
  }
});

test('リィエル・アモルタの同名異版でバインド・ガード・追加ライドを検証する',async()=>{
  for(const amorta of ['D-PR/906','DZ-BT02/010']){
    const f=fixture({field:{vanguard:amorta,frontLeft:I.orca},drop:entries([amorta]),remainingMain:entries([I.orca,I.orca,...Array(22).fill(I.ref)])});
    await useCard(f,amorta,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'amortaCall');
    assert.ok(f.p.bind.includes(I.orca));
    assert.ok(Object.values(f.p.field).includes(I.orca));
    f.p.rested.add('vanguard');
    await useCard(f,amorta,'battleEnd',{slot:'vanguard',attackerId:amorta,targetGrade:3},first,'amortaRide');
    assert.equal(f.p.field.vanguard,amorta);
    assert.ok(!f.p.rested.has('vanguard'));
    assert.equal(f.skills.drive(f.p,'vanguard'),1);
    assert.ok(f.p.divineUsed);
    const guard=fixture({field:{vanguard:I.rez},hand:entries([I.orca]),bind:entries([I.ref,I.orca])});
    guard.skills.putRideOrigin(guard.p,'bind',0,true);
    guard.p.bindDown.add(0);
    guard.state.guarding={side:'player',cards:[{id:amorta,source:'hand',resolved:false}]};
    await useCard(guard,amorta,'guardianEnter',{slot:'guardian:0',targetSlot:'vanguard'},first,'amortaGuard');
    assert.ok(guard.skills.isHitPrevented(guard.p,'vanguard'));
    assert.equal(guard.p.bind.length,0);
    assert.deepEqual(guard.p.rideDeck,[I.ref]);
    assert.deepEqual([...guard.p.rideDeckFaceUp],[0]);
    assert.equal(guard.p.deck.at(-1),I.orca);
    assert.equal(guard.p.hand.length,0);
  }
});

test('羅刹の邪竜解放と再攻撃、既にスタンドしていた場合の制限を確認する',async()=>{
  const make=()=>fixture({field:{vanguard:I.varga,frontLeft:I.orca,backLeft:I.ref},hand:entries([I.ras])},
    {field:{vanguard:I.rez,frontLeft:I.orca,backLeft:I.ref}},'ride');
  for(const alreadyStanding of [false,true]){
    const f=make();
    assert.ok(f.battle.ride(0,false));
    assert.ok(f.p.release.vanguard&&f.state.lastPersona);
    f.state.phase='battle';f.p.battleCount=1;f.p.rested.add('vanguard');
    await useCard(f,I.ras,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'ras-attack');
    assert.equal(f.p.field.frontLeft,undefined);
    assert.equal(f.q.field.frontLeft,undefined);
    if(alreadyStanding)f.p.rested.delete('vanguard');
    await useCard(f,I.ras,'battleEnd',{slot:'vanguard',attackerId:I.ras},first,'ras-end');
    assert.equal(f.p.field.backLeft,undefined);
    assert.equal(f.q.field.backLeft,undefined);
    assert.equal(f.skills.drive(f.p,'vanguard'),0);
    assert.ok(!f.p.rested.has('vanguard'));
    f.p.battleCount++;f.p.rested.add('vanguard');
    if(alreadyStanding){
      assert.ok(!f.skills.available('battleEnd',{side:'player',slot:'vanguard',attackerId:I.ras}).some(rule=>rule.kind==='ras-divine'));
    }else{
      await useCard(f,I.ras,'battleEnd',{slot:'vanguard',attackerId:I.ras},first,'ras-divine');
      assert.equal(f.skills.drive(f.p,'vanguard'),2);
      assert.ok(!f.p.rested.has('vanguard'));
    }
  }
});

test('フレイヴルズのバトル強化とヴェリタス追加攻撃を検証する',async()=>{
  const f=fixture({field:{vanguard:I.ver,frontLeft:I.flav},order:[e(I.moon)],drop:[e(I.flav,2)]});
  const initial=f.battle.power(f.p,'frontLeft');
  await useCard(f,I.flav,'attack',{slot:'frontLeft',targetSlot:'vanguard',targetGrade:3},first,'flavAttack');
  assert.equal(f.battle.power(f.p,'frontLeft'),initial+5000);
  f.skills.endBattle();f.p.rested.add('vanguard');
  f.skills.recordAbilityCall(f.p,'frontLeft',I.ver,true,'drop');
  const before=f.battle.power(f.p,'vanguard'),rearPower=f.battle.power(f.p,'frontLeft');
  await useCard(f,I.flav,'vanguardBattleEnd',{attackerSlot:'vanguard',attackerId:I.ver},first,'flavStand');
  assert.ok(f.p.rested.has('frontLeft')&&!f.p.rested.has('vanguard'));
  assert.equal(f.skills.drive(f.p,'vanguard'),0);
  assert.equal(f.battle.power(f.p,'vanguard'),before+rearPower);
});

test('発動機会の少ないリアガードのコストと移動を検証する',async()=>{
  const exalt='DZ-BT03/034',conrad='DZ-BT01/077',midhat='D-BT07/058',ed='D-LBT02/043';
  let f=fixture({field:{vanguard:I.varga},drop:entries([exalt])});
  await useCard(f,exalt,'handDiscard',{slot:'drop:0',discard:{id:exalt,index:0}},first,'exaltedCall');
  const called=Object.keys(f.p.field).find(slot=>f.p.field[slot]===exalt);
  assert.ok(called&&f.skills.cannotAttack(f.p,called));
  f=fixture({field:{vanguard:I.rez,frontLeft:conrad}},{field:{vanguard:I.rez,frontRight:I.orca}});
  const energy=f.p.energy;
  await useCard(f,conrad,'attack',{slot:'frontLeft',targetSlot:'vanguard'});
  assert.equal(f.p.energy,energy-4);assert.ok(f.q.bind.includes(I.orca));
  f=fixture({field:{vanguard:I.varga,backLeft:midhat}});
  await useCard(f,midhat,'unitStood',{transition:{side:'player',slot:'vanguard',id:I.varga,stand:true}},first,'midhatDraw');
  assert.ok(f.p.drop.includes(midhat));assert.equal(f.p.hand.length,1);
  f=fixture({field:{vanguard:I.rez,backCenter:ed}});
  const before=f.battle.power(f.p,'vanguard');
  await useCard(f,ed,'boostEnd',{slot:'backCenter',boostId:ed,attackerSlot:'vanguard',attackerId:I.rez},first,'featherBoost');
  assert.ok(f.p.soul.includes(ed));assert.equal(f.battle.power(f.p,'vanguard'),before+2000);
});

test('ペルソナライド・登場・インターセプトの条件を確認する',async()=>{
  const cal='D-BT10/002',val='D-SS05/016',jel='DZ-BT04/056',alden='DZ-BT04/010';
  let f=fixture({field:{vanguard:I.rez,frontLeft:cal}},{field:{vanguard:I.rez,frontRight:I.orca,backRight:I.ref,frontLeft:I.orca}},'main');
  f.p.persona=10000;
  await useCard(f,cal,'enter',{slot:'frontLeft',enterFrom:'hand'},first,'calgafranRetire');
  assert.equal(f.q.field.frontRight,undefined);assert.equal(f.q.field.backRight,undefined);assert.ok(f.q.field.frontLeft);
  f=fixture({field:{vanguard:I.rez,frontLeft:val}}, {},'main');
  f.p.persona=10000;const before=f.battle.power(f.p,'vanguard');
  await useCard(f,val,'enter',{slot:'frontLeft',enterFrom:'hand'},first,'grantedFrontPower');
  assert.equal(f.battle.power(f.p,'vanguard'),before+5000);
  f=fixture({field:{vanguard:alden,frontLeft:jel}},{field:{vanguard:I.rez}});
  f.state.turn='opponent';f.q.turnPower.vanguard=15000;
  let used=false;
  const result=await f.battle.enemyAttack('vanguard',[],'vanguard',undefined,{
    chooseGuards:async(slot,incoming)=>incoming.options.filter(option=>option.id===jel).map(option=>option.index),
    guardianAbilities:async ctx=>{
      await useCard(f,jel,'guardianEnter',ctx);
      used=true;
    }
  },false);
  assert.ok(used&&result.blocked&&f.p.drop.includes(jel));
});

test('レヴィドラス・アルグリーヴラ・ゲージの固有条件を検証する',async()=>{
  const pan='DZ-BT07/014',levi='DZ-BT04/013',schlag='DZ-BT04/043',algr='DZ-BT04/002',ara='DZ-BT07/040';
  let f=fixture({field:{vanguard:levi,frontLeft:pan,frontRight:I.orca}});
  f.p.infiniteMarkers={own:{frontLeft:1,backLeft:1},enemy:{}};
  const before=f.battle.power(f.p,'frontLeft'),otherBefore=f.battle.power(f.p,'frontRight');
  await useCard(f,pan,'enter',{slot:'frontLeft',enterFrom:'hand'},first,'panzerMarkers');
  assert.equal(f.battle.power(f.p,'frontLeft'),before+5000);
  assert.equal(f.battle.power(f.p,'frontRight'),otherBefore+5000);
  f=fixture({field:{vanguard:algr,frontLeft:schlag}});
  f.p.selectedByVanguard={frontLeft:{turn:3,sourceId:algr,kind:'rear'}};
  const power=f.battle.power(f.p,'frontLeft'),effects=[];
  await useCard(f,schlag,'attack',{slot:'frontLeft',targetSlot:'vanguard',battleEndEffects:effects},first,'panzerSchlag');
  assert.equal(f.battle.power(f.p,'frontLeft'),power+15000);
  await useCard(f,schlag,'battleEnd',{slot:'frontLeft',attackerId:schlag,battleEndEffects:effects});
  assert.ok(f.p.drop.includes(schlag)&&f.p.hand.length===1);
  f=fixture({field:{vanguard:'DZ-BT04/008',backCenter:ara}},{field:{vanguard:I.rez,frontLeft:I.orca}});
  f.p.gaugePlacedTurn=3;
  await useCard(f,ara,'boostEnd',{slot:'backCenter',boostId:ara},first,'removeRear');
  assert.ok(f.p.drop.includes(ara)&&f.q.drop.includes(I.orca));
});

test('後列・ブースト・追加コールの能力を個別に確認する',async()=>{
  const kr='DZ-BT01/016',arm='DZ-BT11/017',ave='DZ-BT05/120',swan='D-BT11/072',el='DZ-BT04/017',rishia='DZ-BT04/016';
  const gradeOne='DZ-BT01/116';
  let f=fixture({field:{vanguard:kr,frontLeft:arm},drop:entries([gradeOne])},{},'main');
  f.p.normalOrderPlayed=true;
  await useCard(f,arm,'main',{slot:'frontLeft'},first,'armelCall');
  assert.ok(Object.values(f.p.field).includes(gradeOne));
  f=fixture({field:{vanguard:kr,backCenter:ave}});f.p.divineUsed=true;f.p.divineUsedId=kr;
  let power=f.battle.power(f.p,'backCenter');
  await useCard(f,ave,'boost',{slot:'backCenter',boostId:ave,attackerSlot:'vanguard',attackerId:kr},first,'avellajennaPower');
  assert.equal(f.battle.power(f.p,'backCenter'),power+10000);
  f=fixture({field:{vanguard:I.rez,backCenter:swan}});
  power=f.battle.power(f.p,'backCenter');
  await useCard(f,swan,'boost',{slot:'backCenter',boostId:swan,attackerSlot:'vanguard',attackerId:I.rez,attackerGrade:3,targetGrade:3});
  assert.equal(f.battle.power(f.p,'backCenter'),power+10000);
  f=fixture({field:{vanguard:rishia,frontLeft:el}});
  f.p.rested.add('frontLeft');
  power=f.battle.power(f.p,'frontLeft');
  await useCard(f,el,'unitAttack',{attackerSlot:'vanguard',attackerId:rishia,attackerSide:'player',attackerGrade:3},first,'elverinaStand');
  assert.ok(!f.p.rested.has('frontLeft'));
  assert.equal(f.battle.power(f.p,'frontLeft'),power+10000);
});

test('ターン途中での登場・相手の盤面条件・バインドの誘発を確認する',async()=>{
  const mallory='DZ-BT03/088',zamug='DZ-BT13/045',brag='DZ-BT02/004',t='D-BT11/012',st='D-LBT04/012',ult='DZ-BT13/007',r='DZ-BT05/005';
  for(const [event,slot] of [['attack','frontLeft'],['boost','backCenter']]){
    const f=fixture({field:{vanguard:I.rez,[slot]:mallory}},{field:{vanguard:I.rez,frontRight:I.orca}});
    const power=f.battle.power(f.p,slot);
    await useCard(f,mallory,event,{slot,boostId:mallory,attackerSlot:'vanguard',attackerGrade:3,targetGrade:3});
    assert.equal(f.battle.power(f.p,slot),power+10000);
  }
  let f=fixture({field:{vanguard:brag,frontLeft:zamug}});
  f.skills.recordAbilityCall(f.p,'frontLeft',brag,true,'bind');f.p.enteredTurn={frontLeft:3};
  const power=f.battle.power(f.p,'frontLeft');
  await useCard(f,zamug,'attack',{slot:'frontLeft',targetSlot:'vanguard',targetGrade:3},first,'zamugPower');
  assert.equal(f.battle.power(f.p,'frontLeft'),power+10000);
  assert.equal(f.skills.critical(f.p,'frontLeft'),2);
  f=fixture({field:{vanguard:I.rez,frontLeft:t}},{},'main');f.p.normalOrderPlayed=true;
  await useCard(f,t,'enter',{slot:'frontLeft',enterFrom:'hand'},first,'lookUnitOrder');
  assert.ok(Object.keys(f.p.field).length>=2);
  f=fixture({field:{vanguard:I.rez,frontLeft:st}});
  f.p.enteredTurn={frontLeft:3};
  await useCard(f,st,'attack',{slot:'frontLeft',targetSlot:'vanguard',targetGrade:3});
  assert.equal(f.p.hand.length,1);
  f=fixture({field:{vanguard:r},bind:entries([ult]),remainingMain:[e(I.rez,10),e(I.orca,10)]});
  f.p.deck=[I.rez,...f.p.deck.slice(1)];
  await useCard(f,ult,'bound',{transition:{id:ult,index:0,from:'hand',to:'bind',side:'player',causeSide:'player',causeSlot:'vanguard',causeId:r}},first,'ultSearch');
  assert.ok(f.p.hand.includes(I.rez));assert.equal(f.p.ultSearchedTurn,3);
});

test('アルティサリア・ヴェルストラ・幻影関連の起動能力を確認する',async()=>{
  const alt='DZ-BT16/004',music='DZ-BT16/054',ve='DZ-BT16/015',ray='DZ-BT17/066',tide='D-BT09/034';
  let f=fixture({field:{vanguard:alt,frontLeft:I.orca},hand:entries([music,I.hekko])},{},'main');
  await useCard(f,alt,'main',{slot:'vanguard'},first,'altisariaMusic');
  assert.ok(f.p.order.some(entry=>entry.cardId===music)&&f.p.rested.has('frontLeft'));
  f.state.phase='battle';const power=f.battle.power(f.p,'vanguard');
  await useCard(f,alt,'battleStart',{slot:'vanguard'},first,'allUnitPower');
  assert.equal(f.battle.power(f.p,'vanguard'),power+5000);
  f.p.rested.add('vanguard');
  await useCard(f,alt,'battleEnd',{slot:'vanguard',attackerId:alt},first,'altisariaExtra');
  assert.equal(f.p.extraBattlePhases,1);assert.ok(f.p.bind.includes(I.hekko));
  f=fixture({field:{vanguard:ve},hand:entries([I.hekko]),drop:entries([tide])},{},'main');
  await useCard(f,ve,'main',{slot:'vanguard'},first,'selectCards');
  assert.ok(f.p.bind.includes(I.hekko)&&Object.values(f.p.field).includes(tide));
  f=fixture({damage:entries([ray,I.crit]),remainingMain:[e(I.orca,24)]},{},'main');
  await useCard(f,ray,'main',{slot:'damage:0'},first,'replaceSelfDamage');
  assert.ok(!f.p.damage.includes(ray)&&f.p.drop.includes(ray));assert.equal(f.p.damage.length,2);
});

test('龍樹マーカーは能力を使ったファイターのデッキに対応する絵柄を保存する', async () => {
  const zephirogila='DZ-SS22/414', zephSecret='DZ-SS22/SEC77';
  const zephStarter='DZ-SS22/416', griphogila='D-BT09/016', masques='D-BT10/013';
  const depth='D-BT10/032', skull='DZ-SS22/101', draco='DZ-SS22/046', trike='DZ-SS22/027';
  const zephArt='DZ-SS22/T08', otherArt='DZ-SS22/T07';
  for (const source of [zephirogila,zephSecret,trike,draco,skull]) {
    assert.deepEqual(cards.get(source).relatedCards.ryujuMarkerArt,{other:otherArt,zephirogila:zephArt});
  }
  const custom=new Map(cards);
  custom.set(zephirogila,{...cards.get(zephirogila), relatedCards:{ryujuMarkerArt:{zephirogila:otherArt,other:zephArt}}});
  const alternateArt='D-TEST/T01';
  custom.set(alternateArt,{...cards.get(otherArt),cardId:alternateArt});
  custom.set(draco,{...cards.get(draco),relatedCards:{ryujuMarkerArt:{other:alternateArt}}});
  custom.set(depth,{...cards.get(depth),relatedCards:{externalCards:[alternateArt]}});
  for (const [starter,source,cardPool,expected,op] of [
    [zephirogila,zephirogila,cards,zephArt,'selectCards'], [zephSecret,zephSecret,cards,zephArt,'selectCards'],
    [zephirogila,zephirogila,custom,otherArt,'selectCards'], [I.rez,depth,cards,undefined,'depthMarker'],
    [I.rez,depth,custom,alternateArt,'depthMarker'], [masques,skull,cards,otherArt,'depthMarker'],
    [griphogila,draco,cards,otherArt,'placeRyujuMarker'], [masques,draco,custom,alternateArt,'placeRyujuMarker'],
    [zephStarter,draco,cards,zephArt,'placeRyujuMarker'], [zephStarter,skull,cards,zephArt,'depthMarker']
  ]) {
    const onVanguard=op==='selectCards', slot=onVanguard?'vanguard':'backLeft';
    const f=fixture({field:{vanguard:starter,[slot]:source}}, {}, 'main', cardPool);
    await useCard(f,source,onVanguard?'main':'enter',{slot},first,op);
    assert.equal(f.p.ryujuMarkers.has('frontLeft'),true);
    assert.equal(f.p.ryujuMarkerArt?.frontLeft,expected);
    if (onVanguard) assert.equal(f.p.energy,6);
  }
  const mirrored=fixture({field:{vanguard:masques,backLeft:draco}},
    {field:{vanguard:I.rez,backLeft:draco},remainingMain:[e(zephSecret),e(I.orca,23)]},'main');
  mirrored.q.deck=mirrored.q.deck.filter(id=>id!==zephSecret);
  mirrored.state.turn='opponent';
  const npc=mirrored.skills.available('enter',{side:'opponent',slot:'backLeft'}).find(rule=>rule.id===draco);
  assert.ok(npc && await mirrored.skills.run(npc,first));
  assert.equal(mirrored.q.ryujuMarkerArt.frontLeft,zephArt);
  assert.equal(mirrored.p.ryujuMarkerArt,undefined);
  for (const alreadyBound of [false,true]) {
    const f=fixture({field:{vanguard:I.rez,backLeft:trike},bind:alreadyBound?[e(trike)]:[]}, {}, 'main');
    f.p.deck=[...Array(7).fill(I.orca),zephirogila];
    await useCard(f,trike,'main',{slot:'backLeft'},first,'trikeSearch');
    assert.equal(f.p.ryujuMarkerArt.frontLeft,otherArt);
    assert.equal(f.p.bind.filter(id=>id===trike).length,alreadyBound?2:1);
    assert.equal(f.p.hand.includes(zephirogila),!alreadyBound);
  }
});

test('ゼフィロシィドは福音を使ってライドし、龍樹マーカーを置く', async () => {
  const starter='DZ-SS22/416', zeph='DZ-SS22/414', crest='D-PR/886';
  const gospel=['DZ-SS22/422','DZ-SS22/421','DZ-SS22/419'];
  for (const fromHand of [false,true]) {
    const ride=entries([...gospel,crest]);
    const f=fixture({field:{vanguard:starter},ride,remainingRide:ride,generator:entries([crest]),
      hand:fromHand?entries([zeph]):[],remainingMain:entries(fromHand?[I.orca,I.orca]:[zeph,I.orca,I.orca]),soul:[],energy:0}, {}, 'main');
    f.state.firstPlayer=fromHand?'player':'opponent';
    const printed=Number(cards.get(starter).power);
    assert.equal(f.skills.grade(f.p,'vanguard'),0);
    await useCard(f,starter,'mainStart',{slot:'vanguard'},first,'zephiGospelRide');
    assert.equal(f.skills.grade(f.p,'vanguard'),1);
    assert.equal(f.p.crest,crest);
    assert.equal(f.p.energy,fromHand?0:3);
    assert.equal(f.battle.power(f.p,'vanguard'),printed+2000);
    f.state.turnNumber+=2;
    await useCard(f,starter,'mainStart',{slot:'vanguard'},first,'zephiGospelRide');
    assert.equal(f.skills.grade(f.p,'vanguard'),2);
    assert.equal(f.battle.power(f.p,'vanguard'),printed+4000);
    f.state.turnNumber+=2;
    await useCard(f,starter,'mainStart',{slot:'vanguard'},first,'zephiGospelRide');
    assert.equal(f.p.field.vanguard,zeph);
    assert.equal(f.p.ryujuMarkerArt.frontLeft,'DZ-SS22/T08');
    assert.deepEqual(f.p.soul,[...gospel,starter]);
    assert.equal(f.state.skillRide.from,fromHand?'hand':'deck');
    assert.equal(f.state.skillMotions.some(motion=>motion.shuffle),!fromHand);
    assert.equal(f.skills.allowsRide(f.p,I.rez),false);
  }
});

test('龍樹マーカーの枚数でゼフィロギィラとグリフォギィラの能力が変わる', async () => {
  const zeph='DZ-SS22/414', gripho='D-BT09/016', draco='DZ-SS22/046';
  const circles=['frontLeft','frontRight','backLeft','backCenter','backRight'];
  for (const count of [4,5]) {
    const f=fixture({field:{vanguard:zeph},hand:entries([I.orca]),energy:2}, {}, 'main');
    f.p.ryujuMarkers=new Set(circles.slice(0,count));
    assert.equal(f.skills.available('main',{side:'player',slot:'vanguard'}).some(r=>r.program.steps.some(s=>s.op==='zephiMarkerCharge')),false);
    f.p.drop.push(draco);
    const before=f.skills.drive(f.p,'vanguard');
    await useCard(f,zeph,'main',{slot:'vanguard'},first,'zephiMarkerCharge');
    assert.deepEqual(f.p.bind,[draco]);
    assert.equal(f.p.energy,2+count);
    assert.equal(f.skills.bonus(f.p,'vanguard','power'),5000);
    assert.equal(f.skills.drive(f.p,'vanguard'),before+(count===5?1:0));
  }
  const f=fixture({field:{vanguard:gripho}});
  f.p.ryujuMarkers=new Set(circles.slice(0,2));
  assert.equal(f.skills.bonus(f.p,'vanguard','power'),10000);
  assert.equal(f.skills.critical(f.p,'vanguard'),1);
  f.p.ryujuMarkers.add('backLeft');
  assert.equal(f.skills.bonus(f.p,'vanguard','power'),15000);
  assert.equal(f.skills.critical(f.p,'vanguard'),2);
  f.state.turn='opponent';
  assert.equal(f.skills.critical(f.p,'vanguard'),1);
});

test('侵蝕の烽烟は龍樹マーカーを置き、アタック対象だけを強化する', async () => {
  const blitz='DZ-SS22/424', alternate='DZ-SS22/SEC78', draco='DZ-SS22/046';
  for (const [vanguard,order,art,bonus] of [
    ['DZ-SS22/414',blitz,'DZ-SS22/T08',20000],['D-BT09/016',alternate,'DZ-SS22/T07',20000],
    ['DZ-SS22/416',blitz,'DZ-SS22/T08',10000]
  ]) {
    const f=fixture({field:{vanguard,backLeft:draco},hand:entries([order])});
    f.state.turn='opponent';
    f.p.ryujuMarkers=new Set(['frontLeft']);
    const rule=f.skills.blitzOrderRule('player',0,'backLeft');
    assert.ok(rule && await f.skills.run(rule,first));
    assert.equal(f.p.ryujuMarkerArt.frontRight,art);
    assert.equal(f.skills.bonus(f.p,'backLeft','power'),bonus);
    assert.equal(f.skills.bonus(f.p,'vanguard','power'),0);
    f.skills.endBattle();
    assert.equal(f.skills.bonus(f.p,'backLeft','power'),0);
  }
  assert.equal(fixture({hand:entries([blitz])}).skills.blitzOrderRule('player',0),null);
});

test('ゾルガ・月の門・魔法の特殊な発動場所を確認する',async()=>{
  const bone='D-BT10/033',mask='D-BT10/013',ang='DZ-BT14/009',ex='DZ-BT13/141',belle=id('悠久の大魔法師 ベルクレア');
  let f=fixture({field:{vanguard:mask,frontLeft:I.orca},drop:entries([bone])});
  f.p.ryujuMarkers=new Set(['frontLeft']);
  await useCard(f,bone,'unitAttack',{attackerSlot:'vanguard',attackerId:mask,attackerSide:'player',attackerGrade:3},first,'dragonBoneCall');
  assert.equal(f.p.field.frontLeft,bone);assert.ok(f.p.drop.includes(I.orca));
  f=fixture({field:{vanguard:I.rez,frontLeft:ang}});
  f.state.turn='opponent';f.state.phase='end';
  await useCard(f,ang,'turnEndOther',{slot:'frontLeft'},first,'retireSelf');
  assert.ok(f.p.drop.includes(ang));
  f=fixture({field:{vanguard:belle},drop:entries([I.orca]),order:entries([ex])},{},'main');
  await useCard(f,ex,'main',{slot:'order:0'},first,'restrictMagicRest');
  assert.ok(f.p.order[0].rested&&Object.values(f.p.field).includes(I.orca));
});

test('手札からのライドコスト・ヴァンガード指定と特殊なガード能力を確認する',async()=>{
  const wolf='D-LBT04/003',gradeFour=I.ver,van='DZ-BT14/049',youth='DZ-BT14/001',mag='DZ-BT13/017',lat='DZ-BT13/145';
  let f=fixture({field:{vanguard:gradeFour,frontLeft:wolf}});
  const before=f.battle.power(f.p,'frontLeft');
  await useCard(f,wolf,'enter',{slot:'frontLeft',enterFrom:'hand'},first,'wolbreesiaRear');
  assert.equal(f.battle.power(f.p,'frontLeft'),before+10000);
  f.state.guarding={side:'player',cards:[{id:wolf,source:'hand',resolved:false}]};
  await useCard(f,wolf,'guardianEnter',{slot:'guardian:0',targetSlot:'vanguard'},first,'wolbreesiaGuard');
  assert.equal(f.state.guarding.cards[0].shieldBonus,15000);
  f=fixture({field:{vanguard:'DZ-BT01/112'},remainingRide:[e(I.rez)],hand:entries([wolf])},{},'ride');
  assert.ok(f.battle.ride(0,true,0));
  await useCard(f,wolf,'rideDiscard',{slot:'rideDiscard',enterFrom:'hand'},first,'wolbreesiaDiscard');
  assert.equal(f.p.hand.length,1);
  f=fixture({field:{vanguard:youth},drop:entries([van])},{},'main');
  await useCard(f,van,'handDiscard',{slot:'drop:0',discard:{id:van,index:0}},first,'vanishingCall');
  assert.ok(Object.values(f.p.field).includes(van));
  f=fixture({field:{vanguard:mag,frontLeft:lat}});
  const power=f.battle.power(f.p,'frontLeft');
  await useCard(f,lat,'attack',{slot:'frontLeft',targetSlot:'vanguard',targetGrade:3});
  assert.equal(f.battle.power(f.p,'frontLeft'),power+5000);
});

test('指定されたライド先がカタログにないカードの条件付き処理を検証する',async()=>{
  const pent='D-BT01/046',inlet='D-BT04/014',hex='test-hexorb',flag='test-flagburg';
  cards.set(hex,{...cards.get(I.rez),cardId:hex,name:'六角宝珠の女魔術師',effect:''});
  cards.set(flag,{...cards.get(I.rez),cardId:flag,name:'旗艦竜 フラッグバーグ・ドラゴン',effect:''});
  try{
    let f=fixture({field:{vanguard:pent},hand:entries([hex])},{},'ride');
    f.p.deck=[I.orca,I.ref,I.crit,...f.p.deck.slice(3)];
    assert.ok(f.battle.ride(0,false));
    await useCard(f,pent,'ridden',{slot:'vanguard'},async(title,options)=>options.at(-1),'reorderTop');
    assert.deepEqual(f.p.deck.slice(0,3),[I.crit,I.ref,I.orca]);
    f=fixture({field:{vanguard:flag,frontLeft:inlet}});
    f.p.battleCount=1;f.p.rested.add('frontLeft');
    await useCard(f,inlet,'battleEnd',{slot:'frontLeft',attackerId:inlet,targetSlot:'vanguard',targetGrade:3},first,'inletStand');
    assert.ok(!f.p.rested.has('frontLeft'));
  }finally{cards.delete(hex);cards.delete(flag);}
});

test('カードのライド・バインド・デッキ構築制限を確認する',()=>{
  const Deck=require(path('VG-Deck-rules.js'));
  const recipes=JSON.parse(fs.readFileSync(path('VG-registered-recipes.json'),'utf8')).recipes;
  const ids=[...new Set(recipes.flatMap(recipe=>[...recipe.mainDeck,...recipe.rideDeck,...recipe.gDeck].map(row=>row.cardNumber)))];
  const deck={regulation:'Dスタンダード',nation:'ケテルサンクチュアリ',ride:{},main:{},g:{}};
  for(const cardId of ids){
    const card=cards.get(cardId);
    for(const program of C.compile(card.effect,blocks).filter(program=>program.event==='deckRule')){
      const step=program.steps[0];
      if(program.sentinel){
        const f=fixture();
        assert.ok(f.skills.isSentinel(cardId),card.name);
        assert.ok(Deck.usageErrors(deck,[[cardId,5]],id=>cards.get(id),true).some(message=>message.includes('守護者')));
      }
      if(step?.op==='oneCopy'||step?.op==='copyLimit16'){
        const limit=step.op==='oneCopy'?1:16;
        assert.deepEqual(Deck.usageErrors(deck,[[cardId,limit]],id=>cards.get(id),true),[],card.name);
        assert.ok(Deck.usageErrors(deck,[[cardId,limit+1]],id=>cards.get(id),true).some(message=>message.includes(limit+'枚')));
      }
      if(step?.op==='dualNation')assert.ok(Deck.allowedNation(card,'ケテルサンクチュアリ'));
      if(step?.op==='crestLimit')assert.ok(Deck.isEnergyGenerator(card)&&!Deck.availableInZone(card,'main'));
      if(step?.op==='setOrderReminder'){
        const f=fixture({field:{vanguard:'DZ-BT07/007'},hand:entries([cardId])},{},'main');
        assert.ok(f.battle.setOrder(0));assert.ok(f.p.order.some(order=>order.cardId===cardId));
      }
      if(step?.op==='standardTrigger'&&card.triggerType==='ヒール'){
        const errors=Deck.validate({...deck,main:{[cardId]:5}},cards,false,true);
        assert.ok(errors.some(message=>message.includes('ヒールトリガーは4枚')));
      }
    }
  }
  let f=fixture({field:{vanguard:I.rez},hand:entries([I.ver])},{},'ride');
  assert.ok(f.battle.canRide(I.ver,false));
  f.p.field.vanguard=I.varga;assert.ok(!f.battle.canRide(I.ver,false));
  assert.ok(!f.skills.allowsRide(f.p,'D-BT10/013'));
  f.p.field.vanguard='D-BT01/009';assert.ok(f.skills.allowsRide(f.p,'D-BT10/013'));
  f.p.field.vanguard='DZ-BT05/005';assert.ok(f.skills.allowsRide(f.p,'DZ-BT13/006'));
  assert.ok(!f.skills.allowsRide(f.p,'DZ-BT14/009'));assert.ok(!f.skills.allowsCall(f.p,'DZ-BT14/009','hand',0));
  assert.ok(!f.skills.canBind(I.hekko));assert.ok(f.skills.canBind(I.hekko,true));
  assert.ok(!f.skills.canBind('DZ-BT14/066')&&!f.skills.canBind('DZ-BT17/066'));
  f=fixture({field:{vanguard:'DZ-BT02/013'},drop:entries([I.hekko,I.orca])},{},'main');
  assert.ok(!f.skills.available('main',{side:'player',slot:'vanguard'}).some(rule=>rule.program?.steps.some(step=>step.op==='bindCost')));
  f=fixture({field:{vanguard:I.rez},hand:entries([I.orca]),bind:entries([I.hekko,I.orca])});
  f.state.guarding={side:'player',cards:[{id:'DZ-BT02/010',source:'hand',resolved:false}]};
  assert.ok(!f.skills.available('guardianEnter',{side:'player',slot:'guardian:0',targetSlot:'vanguard'}).some(rule=>rule.program?.steps.at(-1)?.op==='amortaGuard'));
});

test('固有の永続能力では有効なサークルとターンを区別する',async()=>{
  const ved='DZ-BT04/005',gura='DZ-BT02/058',madoka='D-BT03/011',vin='DZ-BT04/007',ara='DZ-BT07/040',giant='DZ-BT07/006',riel='DZ-BT05/005';
  let f=fixture({field:{vanguard:I.rez,frontLeft:ved},bind:[{cardId:I.orca,count:8,faceDown:true}]});
  assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(ved).power)+20000);
  f.state.turn='opponent';assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(ved).power));
  f.state.turn='player';f.p.field.vanguard=ved;assert.equal(f.battle.power(f.p,'vanguard'),Number(cards.get(ved).power));
  f=fixture({field:{vanguard:I.rez,frontLeft:gura}});
  f.state.turn='opponent';f.skills.recordAbilityCall(f.p,'frontLeft',I.rez,true,'drop');
  assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(gura).power)+5000);
  f=fixture({field:{vanguard:I.rez,frontLeft:madoka}},{drop:[e(I.orca,8)]});
  assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(madoka).power)+2000);
  assert.equal(f.battle.shield(madoka,f.p),Number(cards.get(madoka).shield)+10000);
  f.p.field.vanguard=madoka;assert.equal(f.battle.power(f.p,'vanguard'),Number(cards.get(madoka).power));
  f=fixture({field:{vanguard:'DZ-BT04/008',frontLeft:vin,backCenter:ara},gauge:[e(I.orca,8)]});
  assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(vin).power)+5000);
  assert.equal(f.battle.power(f.p,'backCenter'),Number(cards.get(ara).power)+5000);
  assert.ok(f.skills.gainsBoost(f.p,'backCenter'));
  f.p.skillModifiers={frontLeft:[{drive:-1,duration:'turn'}]};
  assert.equal(f.skills.drive(f.p,'frontLeft'),2);
  f=fixture({field:{vanguard:riel,frontLeft:giant},gauge:[e('DZ-BT05/051',2)]});
  assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(giant).power)+15000);
  f.state.turn='opponent';
  assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(giant).power)+5000);
});

test('幻真獣・無限鱗粉・過充填・魔法の永続能力を確認する',async()=>{
  const onfall='DZ-BT04/014',levi='DZ-BT04/013',rel='DZ-BT07/045',gabe=id('聖竜 ガブエリウス');
  const shal='DZ-BT04/003',algr='DZ-BT04/002',over=['DZ-BT04/074','DZ-BT04/022','DZ-BT05/002','DZ-BT10/020'];
  let f=fixture({field:{vanguard:levi,backLeft:onfall}});
  f.p.infiniteMarkers={own:{frontLeft:1,frontRight:1,backLeft:1},enemy:{}};
  assert.equal(f.battle.power(f.p,'backLeft'),Number(cards.get(onfall).power)+5000);
  assert.ok(f.skills.canAttackRear(f.p,'backLeft'));
  f.p.field.backRight=onfall;
  assert.ok(!f.skills.canAttackRear(f.p,'backLeft'));
  f=fixture({field:{vanguard:'DZ-BT02/010',frontLeft:rel},bind:entries([gabe])});
  assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(rel).power)+10000);
  f.p.bind=[];assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(rel).power)+5000);
  f=fixture({field:{vanguard:algr,frontLeft:shal,frontRight:over[0],backLeft:over[1]}});
  assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(shal).power)+5000);
  for(const cardId of over){
    f=fixture({field:{vanguard:algr,frontLeft:cardId}});
    f.p.selectedByVanguard={frontLeft:{turn:3,sourceId:algr,kind:'rear'}};
    assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(cardId).power)+10000);
  }
  const exalt='DZ-BT03/034',light='D-BT13/029',alden='DZ-BT04/010',friend='D-LBT02/007';
  f=fixture({field:{vanguard:I.rez,backLeft:exalt,frontLeft:I.orca}});
  assert.ok(!f.skills.gainsBoost(f.p,'backLeft'));
  f.skills.recordAbilityCall(f.p,'frontLeft',I.rez,true,'drop');
  assert.ok(f.skills.gainsBoost(f.p,'backLeft'));
  f=fixture({field:{vanguard:alden,backLeft:light,frontLeft:friend,backCenter:friend}});
  assert.ok(f.skills.gainsBoost(f.p,'backLeft'));
  assert.ok(f.skills.isFriend(f.p,'vanguard'));
  const belle=id('悠久の大魔法師 ベルクレア'),nils='DZ-BT13/016',ex=['DZ-BT13/141','DZ-BT14/114'];
  for(const order of ex){
    for(const called of [nils,I.orca]){
      f=fixture({field:{vanguard:belle},drop:entries([called]),order:entries([order])},{},'main');
      await useCard(f,order,'main',{slot:'order:0'});
      assert.equal(f.state.skillEntries[0].suppressAuto,called!==nils);
    }
  }
});

test('複数へのアタック中は攻撃対象をゴースト・チェイスで戻せない',async()=>{
  const ghost='D-BT01/119',roz='DZ-BT07/009',vaiz='DZ-BT07/007';
  const f=fixture({field:{vanguard:I.rez,frontLeft:I.orca,frontRight:I.ref},hand:entries([ghost])},
    {field:{vanguard:vaiz,frontLeft:roz}});
  f.state.turn='opponent';f.q.skillModifiers={frontLeft:[{multiAttack:'chosenFront',duration:'turn'}]};
  f.q.turnPower.frontLeft=20000;
  let checked=false;
  await f.battle.enemyAttack('frontLeft',[],'frontLeft',undefined,{
    chooseGuards:async(slot,incoming,target)=>target==='vanguard'?incoming.options.filter(option=>option.id===ghost).map(option=>option.index):[],
    playBlitz:async rule=>f.skills.run(rule,async(title,options)=>{
      if(title.includes('手札に戻すリアガード')){
        assert.ok(!options.some(option=>option.slot==='frontLeft'));
        checked=true;
      }
      return options.find(option=>option.slot==='vanguard')||first(title,options);
    })
  },false);
  assert.ok(checked&&f.p.hand.includes(I.ref));
  assert.ok(!f.p.hand.includes(I.orca));
});

test('赫月光で公開したカードは指定されたヴァンガードのときだけ赫月カードとして扱う',async()=>{
  const youth='DZ-BT14/001',dynast='DZ-BT14/002',zeris=id('泡沫の大魔法師 ゼーリス “幻影”'),grid='DZ-BT14/066';
  for(const [vanguard,revealed,canAdd] of [[youth,dynast,true],[zeris,grid,true],[youth,grid,false],[zeris,dynast,false]]){
    const f=fixture({field:{vanguard},hand:entries([I.hekko])},{},'main');
    f.p.deck=[revealed,...Array(23).fill(I.orca)];
    const rule=f.skills.normalOrderRule(0);
    assert.ok(rule);
    assert.ok(await f.skills.run(rule,async(title,options)=>options.find(option=>option.to==='hand')||first(title,options)));
    assert.equal(f.p.hand.includes(revealed),canAdd,cards.get(revealed).name+' '+cards.get(vanguard).name);
  }
});

test('戦闘でリアガードを退却させた場合もロクセイの自動能力が発動する',async()=>{
  const rok='DZ-BT02/003';
  const f=fixture({field:{vanguard:I.varga,frontLeft:I.orca,backLeft:rok}},
    {field:{vanguard:I.rez,frontRight:I.ref}});
  f.p.turnPower.frontLeft=30000;
  let resolved=false;
  await f.battle.attack('frontLeft',false,'frontRight',[],undefined,{
    async skill(event,ctx){
      if(event!=='rearRetired'||ctx.side!=='player')return;
      await useCard(f,rok,event,ctx,first,'rokuseiDraw');
      resolved=true;
    }
  });
  assert.ok(resolved&&f.p.drop.includes(rok));assert.equal(f.p.hand.length,1);
  assert.ok(f.q.drop.includes(I.ref));
});

test('全ノーマルオーダーを実際にプレイし、コストと移動先を確認する',async()=>{
  const recipes=JSON.parse(fs.readFileSync(path('VG-registered-recipes.json'),'utf8')).recipes;
  const trials=JSON.parse(fs.readFileSync(path('VG-trial-decks.json'),'utf8')).decks;
  for(const deck of trials.filter(deck=>deck.ride?.[3]&&Object.keys(deck.main||{}).length)){
    recipes.push({editorDeck:deck,mainDeck:Object.keys(deck.main).map(cardNumber=>({cardNumber}))});
  }
  const ids=[...new Set(recipes.flatMap(recipe=>recipe.mainDeck.map(row=>row.cardNumber)))];
  const orders=ids.filter(cardId=>C.compile(cards.get(cardId).effect,blocks).some(program=>program.event==='normalOrder'));
  assert.ok(orders.length>0);
  for(const cardId of orders){
    const recipe=recipes.find(recipe=>recipe.mainDeck.some(row=>row.cardNumber===cardId)&&recipe.editorDeck?.ride?.[3]);
    const card=cards.get(cardId),program=C.compileNormalOrder(card.effect);
    const findVanguard=condition=>{
      if(!condition)return null;
      if(condition.kind==='all')return condition.conditions.map(findVanguard).find(Boolean);
      if(condition.kind==='ownVanguard'||condition.kind==='ownNamedDivine'){
        return raw.find(candidate=>candidate.cardType==='ノーマルユニット'&&Number(candidate.grade)>=Math.max(3,condition.min||0)&&candidate.name.includes(condition.name)&&(condition.kind!=='ownNamedDivine'||candidate.effect.includes('ディヴァインスキル')))?.cardId;
      }
      return null;
    };
    const vanguard=program.vanguardName?raw.find(candidate=>candidate.name.normalize('NFKC').replace(/[\s“”"「」]/g,'')===program.vanguardName.normalize('NFKC').replace(/[\s“”"「」]/g,''))?.cardId:
      findVanguard(program.condition)||recipe.editorDeck.ride[3];
    assert.ok(vanguard,card.name);
    const units=recipe.mainDeck.map(row=>row.cardNumber).filter(id=>cards.get(id).cardType==='ノーマルユニット');
    const unitPool=[...new Set([...units,I.orca,I.rez])];
    const magic=['DZ-BT13/141','DZ-BT13/142','DZ-BT13/143'];
    const f=fixture({field:{vanguard,frontLeft:unitPool[0],frontRight:unitPool[1],backLeft:unitPool[2],backRight:unitPool[3]},hand:entries([cardId,...(cardId===I.hekko?[]:[I.hekko]),...unitPool.slice(0,3)]),
      drop:entries(unitPool),order:entries(magic),bind:entries([I.hekko,I.hekko]),remainingMain:entries([...unitPool,...Array(18).fill(I.orca)])},
      {field:{vanguard:I.rez,frontLeft:I.orca,frontRight:I.ref}},'main');
    const rule=f.skills.normalOrderRule(0);
    assert.ok(rule,card.name+' のプレイ条件');
    const chooser=async(title,options,optional)=>{
      if(title.includes('魔合成')&&optional)return null;
      return options.find(option=>option.slot==='vanguard'&&!option.disabled)||first(title,options);
    };
    assert.ok(await f.skills.run(rule,chooser),card.name+' の処理');
    assert.ok(!f.p.hand.includes(cardId),card.name+' が手札に残っている');
    assert.ok(f.p.drop.includes(cardId)||f.p.bind.includes(cardId)||f.p.gauge.includes(cardId)||f.p.soul.includes(cardId)||f.p.order.some(row=>row.cardId===cardId)||
      Object.values(f.p.arms||{}).some(arm=>arm.id===cardId),card.name+' の移動先');
    assert.equal(f.p.playedOrderNames.length,1,card.name+' のプレイ回数');
  }
});

test('全ブリッツオーダーを実際のガードステップで処理する',async()=>{
  const metadata=require(path('card-metadata.js'));
  const recipes=JSON.parse(fs.readFileSync(path('VG-registered-recipes.json'),'utf8')).recipes;
  const trials=JSON.parse(fs.readFileSync(path('VG-trial-decks.json'),'utf8')).decks;
  const mainIds=[...recipes.flatMap(recipe=>recipe.mainDeck.map(row=>row.cardNumber)),...trials.flatMap(deck=>Object.keys(deck.main||{}))];
  const orderIds=new Set([...mainIds.filter(id=>metadata.normalizeOrderSubtype(cards.get(id)||{}).cardType==='ブリッツオーダー'),
    'DZ-BT01/119','D-BT01/120','D-BT11/055','D-BT01/119','D-BT11/046','DZ-BT01/085']);
  assert.equal(metadata.normalizeOrderSubtype({...cards.get('D-BT01/119'),cardType:'ノーマルオーダー'}).cardType,'ブリッツオーダー');
  for(const cardId of orderIds){
    const program=C.compileNormalOrder(cards.get(cardId).effect);
    const vanguard=program?.condition?.kind==='ownVanguardRace'?'DZ-SS22/416':I.rez;
    const hand=program?.steps.some(step=>step.op==='cost'&&step.zone==='hand')?[cardId,I.starter]:[cardId];
    const f=fixture({hand:entries(hand),drop:entries([I.orca,I.ref,I.blitz]),field:{vanguard,frontLeft:I.orca}},
      {field:{vanguard:I.rez}},'battle');
    f.state.turn='opponent';
    f.p.deck=[I.orca,...Array(23).fill(I.ref)];
    let chosen=false;
    const result=await f.battle.enemyAttack('vanguard',[],'vanguard',undefined,{
      chooseGuards:async(slot,incoming)=>{
        if(chosen)return [];
        const option=incoming.options.find(option=>option.id===cardId&&option.source==='blitz');
        assert.ok(option,cards.get(cardId).name+' をプレイ可能');
        chosen=true;
        return [option.index];
      },
      chooseBlitz:async()=>true
    },false);
    assert.ok(result,cards.get(cardId).name+' のバトル');
    assert.ok(chosen&&!f.p.hand.includes(cardId)&&(f.p.drop.includes(cardId)||f.p.removed.includes(cardId)||f.p.bind.includes(cardId)),cards.get(cardId).name+' のプレイ結果');
    if(program?.steps.some(step=>step.op==='preventHit'))assert.ok(result.blocked,cards.get(cardId).name+' のヒット防止');
    assert.equal(f.p.playedOrderNames.length,1);
  }
});

test('全トリガーカードのドライブチェックと追加効果を確認する',async()=>{
  const recipes=JSON.parse(fs.readFileSync(path('VG-registered-recipes.json'),'utf8')).recipes;
  const trials=JSON.parse(fs.readFileSync(path('VG-trial-decks.json'),'utf8')).decks;
  const ids=[...new Set([...recipes.flatMap(recipe=>[...recipe.mainDeck,...recipe.rideDeck].map(row=>row.cardNumber)),
    ...trials.flatMap(deck=>[...Object.keys(deck.main||{}),...Object.values(deck.ride||{})])].filter(Boolean))];
  const triggerIds=ids.filter(cardId=>cards.get(cardId).cardType==='トリガーユニット');
  for(const cardId of triggerIds){
    const card=cards.get(cardId),type=card.triggerType;
    const f=fixture({field:{vanguard:I.rez,frontLeft:I.orca,frontRight:I.ref,backCenter:I.orca},damage:[e(I.starter,3)]},
      {field:{vanguard:I.rez},damage:[e(I.starter,3)]});
    f.q.turnPower.vanguard=1000000000;
    f.p.deck=[cardId,...Array(23).fill(I.orca)];
    const basePower=f.battle.power(f.p,'vanguard'),baseFront=f.battle.power(f.p,'frontLeft');
    const checks=await f.battle.attack('vanguard',false,'vanguard',[],async()=> 'vanguard');
    assert.ok(checks?.checks.some(check=>check.id===cardId),card.name+' のドライブチェック');
    const ops=C.compile(card.effect,blocks).flatMap(program=>program.steps.map(step=>step.op));
    if(type==='オーバー'){
      assert.ok(f.p.removed.includes(cardId),card.name+' の除外');
      assert.ok(f.battle.power(f.p,'vanguard')>=basePower+100000000,card.name+' のパワー');
      assert.ok(f.p.hand.length>=2,card.name+' の追加ドロー');
      if(ops.includes('overStandVanguard'))assert.ok(!f.p.rested.has('vanguard'),card.name+' のスタンド');
      if(ops.includes('overVanguardAura'))assert.equal(f.skills.critical(f.p,'vanguard'),2,card.name+' のクリティカル');
      if(ops.includes('overRearAura'))assert.equal(f.battle.power(f.p,'frontLeft'),baseFront+10000,card.name+' のリアガード強化');
      if(ops.includes('overAllTriggers')){
        assert.equal(f.p.damage.length,2,card.name+' の回復');
        assert.equal(f.skills.critical(f.p,'vanguard'),2);
        assert.equal(f.battle.power(f.p,'frontLeft'),baseFront+10000);
        assert.equal(f.p.hand.length,3);
      }
      if(ops.includes('overDoubleFront')){
        assert.equal(f.skills.critical(f.p,'vanguard'),2);
        assert.equal(f.battle.power(f.p,'frontLeft'),baseFront*2);
      }
      if(ops.includes('rearDrive'))assert.ok(f.p.rearDrive);
    }else{
      assert.ok(f.p.hand.includes(cardId),card.name+' の手札移動');
      assert.equal(f.battle.power(f.p,'vanguard'),basePower+10000,card.name+' のパワー');
      if(type==='クリティカル')assert.equal(f.skills.critical(f.p,'vanguard'),2,card.name+' のクリティカル');
      if(type==='フロント')assert.equal(f.battle.power(f.p,'frontLeft'),baseFront+10000,card.name+' の前列パワー');
      if(type==='ドロー')assert.equal(f.p.hand.length,3,card.name+' のドロー');
      if(type==='ヒール')assert.equal(f.p.damage.length,2,card.name+' の回復');
    }
  }
});

test('敗北する6点目はトリガーとダメージ配置時の能力を解決しない',async()=>{
  const scenarios = [
    { type: null },
    { type: 'クリティカル' },
    { type: 'ドロー' },
    { type: 'フロント' },
    { type: 'ヒール', otherDamage: 6 },
    { type: 'ヒール', otherDamage: 5, survives: true },
    { type: 'オーバー', survives: true },
    { type: 'クリティカル', rezaHeal: true, survives: true },
    { type: 'クリティカル', rezaHeal: true, fighterSilenced: true },
    { type: 'クリティカル', damage: 4, survives: true }
  ];
  const routes = [
    {side:'player',byEffect:false}, {side:'opponent',byEffect:false},
    {side:'player',byEffect:true}, {side:'opponent',byEffect:true}
  ];
  for (const {side,byEffect} of routes) {
    for (const scenario of scenarios) {
      const { type, damage = 5, otherDamage = 4, rezaHeal, fighterSilenced, survives = false } = scenario;
      const label = `${side} ${byEffect ? 'effect damage' : 'attack damage'} ${JSON.stringify(scenario)}`;
      const defender = { field: { vanguard: I.rez, frontLeft: I.orca }, damage: [e(I.starter, damage)] };
      const attacker = { field: { vanguard: I.rez, frontLeft: I.orca }, damage: [e(I.starter, otherDamage)] };
      const f = side === 'player' ? fixture(defender, attacker) : fixture(attacker, defender);
      const who = f.state[side];
      const other = side === 'player' ? f.q : f.p;
      const revealed = type ? raw.find(card => card.cardType === 'トリガーユニット' && card.triggerType === type).cardId : I.starter;
      who.deck.unshift(revealed);
      const deckBefore = who.deck.length;
      who.rezaHeal = rezaHeal;
      who.fighterSilenced = fighterSilenced;
      other.turnPower.frontLeft = 30000;
      let choices = 0;
      const choose = async () => { choices++; return 'frontLeft'; };
      let checkResult;
      const damageSkills = [];
      const view = {
        twoPlayers: side === 'opponent',
        chooseHeal: async () => 0,
        async skill(event, context) {
          if (event === 'damagePlaced') damageSkills.push(context.damageId);
        },
        async reveal(data, apply) {
          assert.equal(data.side, side, label);
          assert.equal(Boolean(data.skipTrigger), Boolean(type && !survives), label);
          checkResult = await apply();
          assert.equal(f.state.result, '', label);
          assert.equal(checkResult.damageIndex, survives ? (type === 'オーバー' ? undefined : 4) : 5, label);
        }
      };
      if (byEffect) await f.battle.effectDamage({ side }, choose, view);
      else if (side === 'opponent') await f.battle.attack('frontLeft', false, 'vanguard', [], choose, view);
      else {
        f.state.turn = 'opponent';
        await f.battle.enemyAttack('frontLeft', [], 'vanguard', choose, view, false);
      }

      assert.equal(choices, survives ? (type === 'クリティカル' ? 2 : 1) : 0, label);
      assert.equal(checkResult.vanguardStats, undefined, label);
      assert.deepEqual(who.turnPower, survives ? {frontLeft:type === 'オーバー' ? 100000000 : 10000} : {}, label);
      assert.deepEqual(who.critical, survives && type === 'クリティカル' ? {frontLeft:1} : {}, label);
      assert.equal(who.deck.length, deckBefore - 1 - Number(type === 'オーバー'), label);
      assert.equal(who.hand.length, Number(type === 'オーバー'), label);
      assert.equal(who.triggerCheckedTurn, survives ? f.state.turnNumber : undefined, label);
      assert.deepEqual(damageSkills, survives && type !== 'オーバー' ? [revealed] : [], label);
      assert.equal(who.damage.length, survives ? 5 : 6, label);
      assert.equal(f.state.result, survives ? '' : side === 'player' ? '6ダメージで敗北' : 'ミッションクリア！', label);
      if (type === 'オーバー') assert.deepEqual(who.removed, [revealed], label);
      else assert.equal(who.damage.at(-1), revealed, label);
      if (rezaHeal && survives) assert.equal(who.rezaHeal, false, label);
    }
  }
});

test('効果ダメージで敗北した場合は残りの効果を解決しない',async()=>{
  const Events = require(path('mission-events.js'));
  const f = fixture({}, {damage:[e(I.starter,5)]});
  const events = Events.consume(f.state,true);
  events.damage.push({side:'opponent',count:2},{side:'player'});
  events.entries.push({side:'player',slot:'vanguard',id:I.rez});
  const damageSides = [];
  await Events.dispatch(f.battle,{side:'player'},events,{
    async effectDamage(damage) {
      damageSides.push(damage.side);
      await f.battle.effectDamage(damage);
    },
    entryAbilities:()=>assert.fail('敗北確定後に登場時の効果が処理された'),
    skillEvent:()=>assert.fail('敗北確定後に誘発能力が処理された')
  });
  assert.equal(f.state.result,'ミッションクリア！');
  assert.deepEqual(damageSides,['opponent']);
  assert.equal(f.q.damage.length,6);
});

test('全エネルギージェネレーターのライド時とターン開始時のチャージを確認する',()=>{
  const recipes=JSON.parse(fs.readFileSync(path('VG-registered-recipes.json'),'utf8')).recipes;
  const generatorIds=[...new Set(recipes.flatMap(recipe=>recipe.rideDeck.map(row=>row.cardNumber)))].filter(cardId=>cards.get(cardId).name==='エネルギージェネレーター');
  for(const generator of generatorIds){
    for(const wentSecond of [false,true]){
      const f=fixture({field:{vanguard:I.starter},generator:[e(generator)],energy:0,remainingRide:[e('DZ-BT01/116')],hand:[e(I.orca)]},{},'ride');
      f.state.firstPlayer=wentSecond?'opponent':'player';
      f.state.turnNumber=wentSecond?2:1;
      assert.equal(f.battle.chargeTurnEnergy('player'),0);
      assert.ok(f.battle.ride(0,true,0));
      assert.equal(f.p.energy,wentSecond?3:0);
      f.state.turnNumber+=2;
      assert.equal(f.battle.chargeTurnEnergy('player'),3);
      assert.equal(f.battle.chargeTurnEnergy('player'),0);
      f.p.energy=9;
      f.state.turnNumber+=2;
      assert.equal(f.battle.chargeTurnEnergy('player'),1);
      assert.equal(f.p.energy,10);
    }
  }
});

test("レザエル・ヴァルガのコストと連携",async()=>{
 let f=fixture({field:{vanguard:I.ver},drop:entries([I.flav,I.nil,I.ref,I.orca]),hand:entries([I.ref]),order:[e(I.moon)]});
 assert.equal(f.battle.power(f.p,'vanguard'),18000);assert.equal(f.skills.drive(f.p,'vanguard'),3);
 await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'veritasCall');
 assert.ok(f.p.abilityCalled.frontRight.vanguard);
 f=fixture({field:{vanguard:I.rez,frontLeft:I.plus,frontRight:I.orca,backCenter:I.seidi}});
 await use(f,'attack',{slot:'frontLeft',targetSlot:'vanguard'});assert.equal(f.p.energy,5);assert.equal(f.p.hand.length,1);
 f=fixture({field:{vanguard:I.rez,frontLeft:I.seidi}});assert.equal(f.skills.available('enter',{side:'player',slot:'frontLeft',enterFrom:'hand'}).length,0);f.skills.recordAbilityCall(f.p,'frontLeft',I.rez,true);await use(f,'enter',{slot:'frontLeft',enterFrom:'drop'});assert.equal(f.p.damageDown.size,1);assert.equal(f.battle.power(f.p,'frontLeft'),Number(cards.get(I.seidi).power)+5000);
 f=fixture({field:{vanguard:I.rez,backCenter:I.aerial},hand:entries([I.orca])});f.p.damageDown.add(0);f.state.activeAttacker={side:'player',slot:'vanguard',boostSlot:'backCenter'};assert.equal(f.battle.power(f.p,'backCenter'),Number(cards.get(I.aerial).power)+5000);
 await use(f,'boost',{slot:'backCenter',attackerSlot:'vanguard',attackerId:I.rez,boostId:I.aerial});assert.equal(f.p.damageDown.size,0);assert.equal(f.battle.power(f.p,'backCenter'),Number(cards.get(I.aerial).power)+7000);
 f=fixture({field:{vanguard:I.rez,backCenter:I.catels}});assert.ok(f.battle.guardOptions(f.p).some(o=>o.id===I.catels&&o.source==='field'));
 f=fixture({field:{vanguard:I.varga,frontLeft:I.zalva}});f.p.deck.splice(0,2,I.orca,I.ras);await use(f,'enter',{slot:'frontLeft',enterFrom:'hand'});assert.ok(f.p.hand.includes(I.ras));
 f=fixture({field:{vanguard:I.ras,frontLeft:I.obo,frontRight:I.shuura,backCenter:I.midhat}});f.p.release={vanguard:true};
 await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'ras-attack');assert.equal(f.p.field.frontLeft,I.obo);assert.ok(f.p.drop.includes(I.shuura));
 const transition=f.state.skillTransitions.find(x=>x.id===I.shuura);assert.ok(transition);await use(f,'retired',{transition:{...transition,index:f.p.drop.indexOf(I.shuura)}},first,'shuuraRecall');assert.ok(Object.values(f.p.field).includes(I.shuura));
 f=fixture({field:{vanguard:I.vita},drop:entries([I.flav,I.nil,I.ref]),hand:entries([I.rez])});
 await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'vitaCall');assert.ok(f.p.field.frontLeft);assert.ok(f.p.soul.includes(I.rez));assert.equal(f.battle.power(f.p,'vanguard'),18000);
 f=fixture({field:{vanguard:I.gabu},hand:entries([I.hekko]),drop:entries([I.hekko])},{},'main');
 assert.equal(f.skills.canBind(I.hekko),false);assert.equal(f.skills.canBind(I.hekko,true),true);
 await use(f,'main',{slot:'vanguard'},first,'phantomGabeEffect');assert.equal(f.p.bind.length,1);assert.ok(f.p.phantomGabePending);assert.equal(f.battle.power(f.p,'vanguard'),Number(cards.get(I.gabu).power)+5000);
 f=fixture({field:{vanguard:I.gabu,frontLeft:I.pias,frontRight:I.orca},drop:entries([I.nil,I.ref])});await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'phantomGabeCall');
 const pias=f.state.skillTransitions.find(x=>x.id===I.pias&&x.to==='soul');assert.ok(pias);await use(f,'soulPlaced',{transition:{...pias,index:f.p.soul.indexOf(I.pias)}},first,'piasBind');assert.ok(f.p.bind.includes(I.pias));
 f=fixture({field:{vanguard:I.ver}},{field:{vanguard:I.rez},hand:entries([I.blitz]),damage:[]});assert.ok(f.battle.guardOptions(f.q).some(o=>o.generalBlitz));const result=await f.battle.attack('vanguard',false,'vanguard',[0],null,{});assert.ok(result.blocked);assert.equal(f.q.energy,7);assert.ok(f.q.drop.includes(I.blitz));
 

});

test("マグノリア・ブラグドマイヤー・ドラグドレス",async()=>{
 const mag=id('LettiaMateS マグノリア "幻影"'),lattice=id('LettiaMateS ラティス'),calis=id('LettiaMateS カリス'),tar=id('LettiaMateS ターヌゥ'),mates=id('MateS With U!!'),brag=id('救済の零 ブラグドマイヤー "幻影"'),youth=id('ユースベルク"龍吼燎騎・幻影"'),drag=id('ユースベルク"滅龍燎騎・赫絶"'),van=id('バニシングクロー・ドラゴン');
 let f=fixture({field:{vanguard:mag,frontLeft:tar},hand:entries([I.hekko,I.hekko])});
 await use(f,'turnEnd',{slot:'vanguard'},first,'phantomMagnolia');assert.equal(f.p.bind.length,2);assert.ok(f.p.hand.includes(tar));assert.equal(f.battle.shield(tar,f.p),(Number(cards.get(tar).shield)||0)+10000);
 f=fixture({field:{vanguard:mag},hand:entries([mates]),drop:entries([tar])},{},'main');
 let rule=f.skills.normalOrderRule(0);assert.ok(rule);assert.ok(await f.skills.run(rule,first));assert.ok(f.p.bind.includes(mates));assert.equal(f.p.orderPlayLimit.count,2);assert.ok(f.p.onlyKakugetsuOrders);
 f=fixture({field:{vanguard:brag},drop:entries([I.orca,I.orca,I.orca,I.orca,I.ref]),hand:entries([I.hekko,I.hekko,I.hekko,I.hekko])},{},'main');
 await use(f,'main',{slot:'vanguard'},first,'phantomBragAura');assert.equal(f.p.bind.length,4);assert.equal(f.battle.power(f.p,'vanguard'),Number(cards.get(brag).power)+5000);
 await use(f,'main',{slot:'vanguard'},first,'phantomBragEffect');assert.equal(f.skills.critical(f.p,'vanguard'),2);
 f=fixture({field:{vanguard:youth},hand:entries([drag])});f.p.rested.add('vanguard');
 await use(f,'battleEnd',{slot:'vanguard',attackerId:youth},first,'dragDress');assert.equal(f.p.field.vanguard,drag);assert.ok(f.p.soul.includes(youth));assert.equal(f.state.skillRide.method,'dragDress');
 await use(f,'enter',{slot:'vanguard',enterFrom:'dragDress'},first,'youthDragEnter');assert.equal(f.skills.drive(f.p,'vanguard'),1);
 await use(f,'turnEnd',{slot:'vanguard'},first,'dragDressReturn');assert.equal(f.p.field.vanguard,youth);assert.ok(f.p.rested.has('vanguard'));
 f=fixture({field:{vanguard:youth},drop:entries([van])},{},'main');await use(f,'deckDiscard',{discard:{id:van,index:0},slot:'drop:0'},first,'vanishingCall');assert.equal(f.p.field.frontLeft,van);
 

});

test("ベルクレア・ゼーリスの魔法",async()=>{
 const belle=id('悠久の大魔法師 ベルクレア'),vox=id('促進魔法 ヴォクストール'),ex=id('回復魔法 エクスルーナス'),st=id('強化魔法 スタルキング'),zeg=id('悠久の極大魔法 ゼグレ・リオース'),nils=id('悠久の幻真獣 ニルズベイグ'),zer=id('泡沫の大魔法師 ゼーリス “幻影”'),alpha=id('穿雷竜 アルファルド "幻影"');
 let f=fixture({field:{vanguard:belle},order:entries([vox,ex,st]),drop:entries([nils])},{},'main');
 await use(f,'main',{slot:'vanguard'},async(title,opts)=>title.includes('レストする魔法')?opts.find(o=>o.id===ex):opts[0],'freeMagic');
 assert.ok(f.p.order[1].rested);assert.ok(f.p.field.frontLeft===nils);assert.equal(f.state.skillEntries[0].suppressAuto,false);assert.equal(f.state.skillOrderEvents[0].id,ex);
 await use(f,'orderUsed',{orderUse:{event:'main',id:ex}},first,'belleOrderPower');
 f=fixture({field:{vanguard:belle},order:entries([vox,ex,st]),hand:entries([zeg])},{},'main');
 const order=f.skills.normalOrderRule(0);assert.ok(order);assert.ok(await f.skills.run(order,first));f.state.phase='battle';f.p.rested.add('vanguard');
 await use(f,'battleEnd',{slot:'vanguard',attackerId:belle});assert.ok(!f.p.rested.has('vanguard'));assert.ok(f.skills.drive(f.p,'vanguard')>=2);
 f=fixture({field:{vanguard:zer},soul:entries([I.hekko,I.starter]),drop:entries([I.crit,I.hekko])},{},'main');
 await use(f,'main',{slot:'vanguard'},first,'phantomZerisToken');assert.ok(f.p.field.backCenter);assert.ok(f.skills.canAttackRear(f.p,'backCenter'));assert.ok(f.skills.canDriveRear(f.p,'backCenter'));
 await use(f,'main',{slot:'vanguard'},first,'phantomZerisRecycle');assert.ok(f.p.phantomZerisUsed);assert.ok(f.p.bind.includes(I.hekko));assert.ok(!f.skills.available('main',{side:'player',slot:'vanguard'}).some(r=>r.program?.steps.at(-1)?.op==='phantomZerisRecycle'));
 f=fixture({field:{vanguard:alpha},hand:entries([I.hekko,I.hekko,I.hekko,I.hekko])});f.p.persona=10000;await use(f,'attack',{slot:'vanguard',targetGrade:3,targetSlot:'vanguard'},first,'alphaPhantom');assert.equal(f.skills.critical(f.p,'vanguard'),3);assert.ok(f.skills.blocksSentinels(f.p,'vanguard'));
 

});

test("リシアフェール・ユニカ・ヴェルストラ",async()=>{
const rishia=id('月華忍姫 リシアフェール "幻影"'),unica=id('聖星刻姫 アストロア゠ユニカ "幻影"'),ve=id('征標艦隊提督 ヴェルストラ "幻影"'),l=id('月華忍妖 ルティカ'),v=id('月華忍妖 ヴィレア');
let f=fixture({field:{vanguard:rishia,frontLeft:I.starter,frontRight:I.nil,backLeft:I.starter,backRight:I.starter},remainingMain:[e(l,6),e(v,6),e(I.orca,14)]});
await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'rishiaCall');assert.equal(f.p.frontPowerAura,10000);assert.equal(f.p.soul.length,8);assert.ok([l,v].includes(f.p.field.frontLeft));assert.ok([l,v].includes(f.p.field.backLeft));
f=fixture({field:{vanguard:I.rez}},{field:{vanguard:rishia},soul:entries([l,v,l]),hand:entries([I.hekko])});
const result=await f.battle.attack('vanguard',false,'vanguard',[],null,{skill:async(event,ctx)=>{if(event==='attacked'){let a=f.skills.available(event,ctx).find(r=>r.program.steps.at(-1).op==='rishiaGuard');assert.ok(a);assert.ok(await f.skills.run(a,first));}}});
assert.deepEqual(f.q.soul,[l]);assert.ok(f.q.drop.includes(l)&&f.q.drop.includes(v));
f=fixture({field:{vanguard:unica,frontLeft:I.orca},order:[e(I.crit,5)],hand:entries([I.hekko])},{},'main');f.p.damageDown.add(0);
await use(f,'main',{slot:'vanguard'},first,'unicaFlip');assert.equal(f.p.order.filter(o=>o.faceDown).length,5);assert.equal(f.skills.critical(f.p,'vanguard'),2);assert.equal(f.p.frontPowerAura,10000);assert.equal(f.p.damageDown.size,0);assert.equal(f.skills.orderShield(f.q,I.crit),-5000);
await use(f,'main',{slot:'vanguard'},first,'unicaPhantom');assert.equal(f.p.order.length,4);assert.equal(f.p.order.filter(o=>o.faceDown).length,1);
f=fixture({field:{vanguard:ve,frontLeft:l,backLeft:v,frontRight:I.orca,backRight:I.nil}});f.p.turnPower.frontLeft=10000;await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'verstraSwap');assert.equal(f.p.field.frontLeft,v);assert.equal(f.p.field.backLeft,l);assert.equal(f.p.turnPower.backLeft,10000);assert.equal(f.p.frontPowerAura,5000);


});

test("アルファルドの連携",async()=>{
const alpha=id('穿雷竜 アルファルド "幻影"'),braj=id('雷鱗の拳闘士 ブラジェド'),gamma=id('ガンマレイズ・ドラゴン'),heat=id('ヒートスタンピング・ドラゴン'),orland=id('砂塵の双撃 オーランド'),out=id('アウトバースト・ドラゴン');
let f=fixture({field:{vanguard:alpha,frontLeft:gamma,backLeft:heat},soul:entries([braj,orland]),hand:entries([I.hekko])});
f.state.ridden={side:'player',id:braj,toId:alpha,soulIndex:0};await use(f,'ridden',{slot:'vanguard'},first,'brajedDamage');assert.equal(f.p.damage.length,5);assert.ok(f.p.damageDown.has(4));
assert.ok(f.state.skillMotions.some(motion=>motion.to==='damage'&&motion.faceDown&&motion.pileIndex===4));
await use(f,'turnEnd',{slot:'vanguard'},first,'brajedRecover');assert.equal(f.p.damage.length,4);
f.p.rested.add('frontLeft');const attack={attackerId:alpha,attackerSlot:'vanguard',attackerSide:'player',attackerGrade:3,targetSlot:'vanguard',targetGrade:3};await use(f,'unitAttack',attack,first,'standSelf');assert.equal(f.p.rearStoodTurn,f.state.turnNumber);assert.equal(f.p.rested.has('frontLeft'),false);
assert.ok(!f.skills.available('unitAttack',{...attack,attackerSide:'opponent'}).some(r=>r.id===heat));
await use(f,'unitAttack',attack,first,'unitPower');assert.ok(f.p.soul.includes(heat));assert.equal(f.skills.bonus(f.p,'vanguard','power'),10000);
f.state.phase='main';assert.ok(!f.skills.available('main',{side:'player',slot:'soul:1'}).some(r=>r.id===orland));f.p.enemyRearRetired=1;await use(f,'main',{slot:'soul:1'},first,'callRiddenSelf');assert.ok(Object.values(f.p.field).includes(orland));
f=fixture({field:{vanguard:alpha,backLeft:out},hand:entries([I.hekko]),remainingMain:[e(I.hekko,16),e(I.orca,14)]});
await use(f,'enter',{slot:'backLeft'},first,'outburstSearch');assert.ok(f.p.hand.length>=1);
await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard',targetGrade:3},first,'alphaPhantom');await use(f,'boost',{slot:'backLeft',boostId:out,...attack},first,'outburstPower');
assert.equal(f.skills.bonus(f.p,'backLeft','power'),5000);


});

test("ゾルガ幻影の魔獣合成",async()=>{
const z=id('禁忌の窮明者 ゾルガ “幻影”'),sk=id('創成魔獣 頭蓋絞り'),bi=id('創成魔獣 咬傷刻み'),hound=id('創成魔獣 影食みの走狗'),lab='DZ-BT13/T03',token='DZ-BT13/T02',hen=id('リグレインリサーチャー ヘンドリーナ');
let f=fixture({field:{vanguard:z,frontLeft:sk,frontRight:bi,backRight:token,backLeft:hound},hand:entries([I.hekko]),bind:entries([I.hekko])});
f.skills.putRideOrigin(f.p,'field','frontLeft',true);
f.p.rested.add('backRight');const hand=f.p.hand.length;
await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'zolgaFusion');assert.equal(f.p.field.frontRight,token);assert.deepEqual(new Set(f.p.fusedUnits.frontRight),new Set([sk,bi,hound]));assert.equal(f.p.rested.has('frontRight'),false);assert.equal(f.skills.critical(f.p,'frontRight'),2);assert.equal(f.skills.bonus(f.p,'frontRight','power'),30000);assert.equal(f.p.hand.length,hand+2);
await use(f,'turnEnd',{slot:'frontRight'},first,'retireSelf');assert.equal(f.p.field.frontRight,undefined);assert.equal(f.p.fusedUnits.frontRight,undefined);assert.ok([sk,bi,hound].every(id=>f.p.drop.includes(id)));assert.ok(!f.p.drop.includes(token));
assert.equal(f.skills.rideOrigin(f.p,'drop',f.p.drop.indexOf(sk)),true);
f=fixture({field:{vanguard:z},order:[e(lab)],hand:entries([hen,I.hekko]),drop:entries([sk,bi,hound])},{},'main');
await use(f,'main',{slot:'hand:0'},first,'researchHendrina');assert.ok(f.p.order.some(o=>o.cardId===hen));assert.ok(f.p.orderPlacedTurn===f.state.turnNumber);
await use(f,'main',{slot:'order:0'},first,'externalCall');assert.equal(f.p.field.frontLeft,token);
await use(f,'unitEntered',{enteredId:token},first,'skullCall');assert.ok(Object.values(f.p.field).includes(sk));


});

test("インバルディオのゲージ",async()=>{
const inv='DZ-BT04/008',vin='DZ-BT04/007',ev='DZ-BT04/087',sys='DZ-BT14/T02',ino='DZ-BT04/088',ara='DZ-BT07/040',meteor='D-BT11/046';
let f=fixture({field:{vanguard:inv,frontRight:vin,backRight:ara},gauge:[e(I.crit,3)],drop:entries([I.orca]),order:[e(sys)],remainingMain:[e(I.orca,30)]},{},'main');
await use(f,'main',{slot:'vanguard'},(title,options)=>options.find(o=>o.slot==='frontLeft')||first(title,options),'inbaldioMain');assert.equal(f.p.gauge.length,4);assert.equal(f.p.gaugePlacedTurn,f.state.turnNumber);assert.equal(f.skills.bonus(f.p,'vanguard','power'),10000);assert.equal(f.skills.gainsBoost(f.p,'backRight'),true);assert.equal(f.skills.allowsRide(f.p,I.rez),false);
f.state.phase='battle';let pending=[];await use(f,'attack',{slot:'frontRight',targetSlot:'vanguard',battleEndEffects:pending},first,'vinstarDrive');assert.equal(f.skills.drive(f.p,'frontRight'),1);assert.ok(f.skills.canDriveRear(f.p,'frontRight'));assert.equal(pending.length,1);
await use(f,'battleEnd',{slot:'frontRight',targetSlot:'vanguard',battleEndEffects:pending},first,'vinstarBind');assert.ok(f.p.bind.includes(vin));assert.equal(f.p.field.frontRight,undefined);
f=fixture({field:{vanguard:inv},gauge:[e(I.crit,8)],drop:entries([I.orca]),order:[e(sys)]},{},'battle');f.state.turn='opponent';
await use(f,'damagePlaced',{damageId:I.orca},first,'systemDamage');assert.equal(f.p.gauge.length,9);assert.equal(f.skills.bonus(f.p,'vanguard','power'),5000);
f=fixture({field:{vanguard:I.rez}},{field:{vanguard:inv},hand:entries([meteor]),drop:entries([I.orca,I.seidi])},'battle');
const result=await f.battle.attack('vanguard',false,'vanguard',[0],null,{playBlitz:rule=>f.skills.run(rule,first)});assert.ok(result.guardians.includes(I.orca));assert.ok(f.q.drop.includes(I.orca));assert.ok(f.q.drop.includes(meteor));

});

test('自己改修ゲージを置かない場合も能力の残りを解決する',async()=>{
  const inv='DZ-BT04/008', ev='DZ-BT04/087', system='DZ-BT14/T02';
  const ride = fixture({field:{vanguard:inv}, soul:entries([ev]), gauge:entries([I.crit])});
  ride.state.ridden = {side:'player', id:ev, toId:inv, soulIndex:0};
  const top = ride.p.deck[0];
  await use(ride,'ridden',{slot:'vanguard'},(title,options,optional,skipLabel)=>{
    if (title.startsWith('山札の上から')) {
      assert.equal(optional,true);
      assert.equal(skipLabel,'置かない');
      assert.equal(options[0].id,undefined);
      return null;
    }
    return first(title,options);
  },'evoliaGauge');
  assert.equal(ride.p.deck[0],top);
  assert.deepEqual(ride.p.gauge,[]);
  assert.deepEqual(ride.p.hand,[I.crit]);

  const damage = fixture({field:{vanguard:inv}, drop:entries([I.orca]), order:entries([system])});
  damage.state.turn='opponent';
  await use(damage,'damagePlaced',{damageId:I.orca},(title,options,optional,skipLabel)=>{
    assert.equal(optional,true);
    assert.equal(skipLabel,'置かない');
    assert.equal(options.length,1);
    return null;
  },'systemDamage');
  assert.deepEqual(damage.p.drop,[I.orca]);
  assert.deepEqual(damage.p.gauge,[]);
  assert.equal(damage.skills.bonus(damage.p,'vanguard','power'),5000);
});

test('ガードに出すときに永続シールドを適用し、条件の変化も反映する',async()=>{
  const erger = 'D-BT02/002', trickstar = 'D-SD01/009', surges = 'D-SS05/008';
  const f = fixture({field:{vanguard:I.starter},remainingMain:[{cardId:I.crit,count:1,positions:[1]},e(I.orca,3)]},
    {hand:entries([surges,erger]), field:{vanguard:I.rez,frontLeft:erger},
      dressUnits:{frontLeft:{type:'overDress',cards:[trickstar]}}});
  const options = f.battle.guardOptions(f.q);
  assert.equal(options.find(option=>option.id===erger&&option.source==='hand').shield,5000);
  assert.equal(options.find(option=>option.slot==='frontLeft').shield,15000);
  assert.equal(options.find(option=>option.id===surges).shield,0);
  const result = await f.battle.attack('vanguard',false,'vanguard',[0],null,{});
  assert.equal(result.blocked,true);
  assert.equal(result.checks[0].reading.units.opponent.vanguard,f.battle.power(f.q,'vanguard')+10000);
});

test("オールデンの登場・入れ替え",async()=>{
const a='DZ-BT04/010',r='DZ-BT04/011',owl='DZ-BT04/100',elm='D-BT13/049',light='D-BT13/029',order='DZ-BT04/058';
let f=fixture({field:{vanguard:a,frontLeft:r,backLeft:light,frontRight:I.orca},hand:entries([elm]),remainingMain:[e(I.orca,24)]});
f.p.rested.add('frontRight');
await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},(title,opts)=>opts.find(o=>o.slot==='frontLeft')||first(title,opts),'aldenCall');
assert.equal(f.p.field.frontLeft,elm);assert.ok(f.p.hand.includes(r));assert.equal(f.skills.bonus(f.p,'frontLeft','power'),10000);assert.equal(f.skills.gainsBoost(f.p,'backLeft'),true);
const ent=f.state.skillEntries[0];assert.equal(ent.replacedId,r);
await use(f,'enter',ent,first,'elmacPower');assert.equal(f.skills.bonus(f.p,'frontLeft','power'),25000);
await use(f,'replaced',{...ent,enteredId:elm},(title,opts)=>opts.find(o=>o.slot==='frontRight')||first(title,opts),'racioneReplace');assert.equal(f.skills.bonus(f.p,'frontLeft','power'),35000);assert.ok(!f.p.rested.has('frontRight'));
f=fixture({field:{vanguard:a},hand:entries([order,owl])},{},'main');
const normal=f.skills.normalOrderRule(0);assert.ok(normal);assert.ok(await f.skills.run(normal,first));f.state.phase='battle';await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'aldenGrantedCall');assert.ok(Object.values(f.p.field).includes(owl));


});

test("リシアフェールのソウルと連続攻撃",async()=>{
const r='DZ-BT04/016',am='DZ-BT04/063',bar='DZ-BT04/041',el='DZ-BT04/017',ar='DZ-BT10/039',mel='D-LBT02/007';
let f=fixture({field:{vanguard:r,frontLeft:am,frontRight:bar,backLeft:ar,backRight:el},damage:[e(I.crit,4)]});
assert.ok(!f.skills.available('attack',{side:'player',slot:'vanguard',boosted:true,targetSlot:'vanguard'}).some(r=>r.program.steps.at(-1).op==='rishiaSoul'));
await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard',boosted:false},first,'rishiaSoul');assert.equal(f.p.soul.length,8);assert.equal(f.skills.drive(f.p,'vanguard'),3);assert.equal(f.skills.bonus(f.p,'vanguard','power'),20000);
let movement=f.state.skillTransitions;const amMove=movement.find(m=>m.id===am),barMove=movement.find(m=>m.id===bar);
await use(f,'soulPlaced',{transition:amMove},first,'rishiaSoulPower');assert.equal(f.skills.bonus(f.p,'vanguard','power'),25000);
f.p.damageDown.add(0);await use(f,'soulPlaced',{transition:barMove},first,'baratialCharge');assert.equal(f.p.damageDown.size,0);assert.equal(f.p.counterChargeTurn,f.state.turnNumber);
f.p.rested.add('vanguard');await use(f,'battleEnd',{slot:'vanguard',targetSlot:'vanguard',targetGrade:3},first,'rishiaDivine');assert.equal(f.skills.critical(f.p,'vanguard'),2);assert.equal(f.p.rested.has('vanguard'),false);
f=fixture({field:{vanguard:r,backCenter:mel},hand:entries([I.orca])},{},'main');assert.equal(f.skills.isFriend(f.p,'vanguard'),true);assert.equal(f.skills.isFriend(f.p,'backCenter'),true);await use(f,'enter',{slot:'backCenter'},first,'ifMoved');assert.ok(Object.values(f.p.field).includes(I.orca));

});

test("ドラコニスのバインド",async()=>{
const dr='DZ-BT10/010',a='DZ-BT02/012',seq='DZ-BT05/012',ist='DZ-BT05/100',serv='DZ-BT11/011',par='DZ-BT05/035';
let f=fixture({field:{vanguard:dr,frontLeft:a,backLeft:ist,frontRight:seq},remainingMain:[e(a,5),e(I.orca,20)],hand:entries([I.orca])});
f.p.rested.add('backLeft');
await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},(title,opts)=>opts.find(o=>o.slot==='frontLeft')||first(title,opts),'draconisCall');assert.ok(f.p.bind.includes(a));const motion=f.state.skillTransitions.find(m=>m.to==='bind');
await use(f,'bound',{transition:motion},first,'unitPower');assert.equal(f.skills.bonus(f.p,'vanguard','power'),5000);
await use(f,'rearBound',{transition:motion,slot:'backLeft'},first,'standSelf');assert.equal(f.p.rested.has('backLeft'),false);
await use(f,'rearBound',{transition:motion,slot:'frontRight'},first,'optionalSteps');assert.equal(f.skills.bonus(f.p,'frontRight','power'),5000);
f=fixture({field:{vanguard:dr,frontLeft:serv},hand:entries([I.crit])},{},'main');await use(f,'main',{slot:'vanguard'},first,'draconisBind');assert.ok(f.p.bind.includes(serv));const trans=f.state.skillTransitions.find(m=>m.id===serv);await use(f,'bound',{transition:trans},first,'servantReturn');assert.ok(Object.entries(f.p.field).some(([slot,id])=>slot.startsWith('back')&&id===serv));const slot=Object.keys(f.p.field).find(s=>f.p.field[s]===serv);
await use(f,'turnEnd',{slot},first,'bindEnd');assert.ok(f.p.bind.includes(serv));


});

test("リィエルの時刻印ゲージ・能力継承",async()=>{
const odi='DZ-BT05/005',anim='DZ-BT13/006',ca='DZ-BT05/051',ana='DZ-BT05/004',token='DZ-BT05/T02',brain='D-BT04/006',lester='DZ-BT02/025',del='D-BT11/043';
let f=fixture({field:{vanguard:odi,frontLeft:brain},hand:entries([ca]),order:[e(token)],gauge:[e(ana)],drop:entries([I.orca])},{},'main');
const normal=f.skills.normalOrderRule(0);assert.ok(normal);assert.ok(await f.skills.run(normal,first));assert.ok(f.p.gauge.includes(ca));assert.ok(!f.p.drop.includes(ca));
const transitions=f.state.skillTransitions,charge=transitions.find(m=>m.soulCharge),gauge=transitions.find(m=>m.id===ca&&m.to==='gauge');assert.ok(charge);
await use(f,'soulCharged',{transition:charge},first,'stats');assert.equal(f.skills.bonus(f.p,'frontLeft','power'),10000);
await use(f,'gaugePlaced',{transition:gauge},first,'unitPower');assert.equal(f.skills.bonus(f.p,'vanguard','power'),10000);
f.state.phase='battle';await use(f,'battleStart',{slot:'gauge:0'},first,'gaugeUnitCall');assert.ok(Object.values(f.p.field).includes(ana));
f=fixture({field:{vanguard:anim,frontRight:I.orca},soul:entries([odi]),hand:entries([I.orca]),gauge:[e(ca,2)],order:[e(token)]},{},'main');
await use(f,'enter',{slot:'vanguard'},first,'animusCopy');assert.equal(f.p.copiedVanguardId,odi);assert.ok(f.skills.names(anim,'V',f.p).includes(cards.get(odi).name.normalize('NFKC').replace(/\s/g,'')));
assert.equal(f.skills.bonus(f.p,'frontRight','power'),10000);assert.ok(f.skills.allowsRide(f.p,anim));f.state.phase='battle';await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'ifMoved');assert.equal(f.skills.drive(f.p,'vanguard'),3);
f=fixture({field:{vanguard:odi,frontLeft:lester},hand:entries([I.orca]),remainingMain:[e(del,2),e(I.orca,15)]},{},'main');await use(f,'enter',{slot:'frontLeft',enterFrom:'hand'},first,'lesterSearch');const index=f.p.drop.indexOf(del);const granted=f.skills.normalOrderRule(index,'drop');assert.ok(granted?.grantedFromDrop);await f.skills.run(granted,first);assert.ok(!f.p.drop.includes(del));assert.ok(f.p.deck.includes(del));


});

test("クリスレインのガード制限と能力",async()=>{
const kr='DZ-BT01/016',cad='DZ-BT11/016',fr='DZ-BT02/017',ra='DZ-BT01/050',yu='D-LBT03/014',ag='DZ-BT01/017',ult='DZ-BT13/018';
let f=fixture({field:{vanguard:kr,frontLeft:fr,frontRight:ag,backCenter:ra,backLeft:yu},drop:entries([ult])},{},'main');
await use(f,'main',{slot:'vanguard'},(title,opts)=>opts.find(o=>o.slot==='frontLeft')||first(title,opts),'krysrainMain');assert.equal(f.skills.critical(f.p,'vanguard'),2);assert.equal(f.skills.bonus(f.p,'frontLeft','power'),15000);const event=f.state.skillPowerEvents[0];
await use(f,'powerRaised',event,first,'fransettePower');assert.equal(f.skills.bonus(f.p,'vanguard','power'),10000);
f.state.phase='battle';f.p.rested.add('backCenter');await use(f,'boost',{slot:'backCenter',boostId:ra,attackerSlot:'vanguard',attackerId:kr,attackerGrade:3,attackerSide:'player'},first,'raumGuard');assert.equal(f.skills.guardDistinctGrades(f.p,'vanguard'),3);
f.state.activeAttacker={side:'player',slot:'vanguard'};f.q.hand=[I.crit,I.crit,ra,I.orca,ag];const guards=f.battle.guardOptions(f.q);const map=guards.filter(o=>o.source==='hand');assert.ok(map.length);assert.equal(f.battle.validGuardSelection(guards,[0,1]),false);
f.p.hand=[ag];const p=f.battle.power(f.p,'vanguard');await use(f,'battleEnd',{slot:'vanguard',targetSlot:'vanguard',targetGrade:3,attackerId:kr,attackerGrade:3,attackerSlot:'vanguard',attackerSide:'player'},first,'krysrainDivine');assert.equal(f.battle.power(f.p,'frontLeft'),p);assert.equal(f.skills.critical(f.p,'frontLeft'),2);
await use(f,'vanguardBattleEnd',{attackerId:kr,attackerGrade:3,attackerSlot:'vanguard',attackerSide:'player'},first,'ultiniasCall');assert.ok(Object.values(f.p.field).includes(ult));


});

test("レヴィドラスのマーカーと継承",async()=>{
const levi='DZ-BT04/013',emp='DZ-BT05/014',off='DZ-BT04/014',sc='DZ-BT04/107';
const stag=id('スタグニッパー・ドラゴン'),mant=id('マンティサイス・ドラゴン');
let f=fixture({field:{vanguard:levi,frontLeft:off,backLeft:off}},{field:{vanguard:I.rez,frontLeft:I.orca}},'main');
await use(f,'main',{slot:'vanguard'},first,'leviMarkers');assert.equal(f.p.infiniteMarkers.own.frontLeft,1);assert.equal(f.p.infiniteMarkers.enemy.frontLeft,1);
await use(f,'main',{slot:'vanguard'},first,'stats');assert.equal(f.p.infiniteMarkers.own.frontLeft,2);assert.equal(f.skills.critical(f.p,'vanguard'),2);
f.state.phase='battle';const hand=f.p.hand.length;await use(f,'unitAttack',{attackerSlot:'frontLeft',attackerSide:'opponent',attackerId:I.orca},(title,opts)=>opts.find(o=>o.amount===-10000)||first(title,opts),'leviMarkerPower');assert.equal(f.p.infiniteMarkers.enemy.frontLeft,1);assert.equal(f.skills.bonus(f.q,'frontLeft','power'),-10000);assert.equal(f.p.hand.length,hand+1);
f=fixture({field:{vanguard:emp},soul:entries([levi]),hand:entries([levi])},{},'main');assert.ok(f.skills.available('main',{side:'player',slot:'vanguard'}).some(r=>r.divine));
await use(f,'main',{slot:'vanguard'},(title,opts)=>opts.find(o=>o.action==='hand')||first(title,opts),'empyreanMarkers');assert.equal(Object.values(f.p.infiniteMarkers.own).reduce((n,v)=>n+v,0),3);assert.equal(f.skills.bonus(f.p,'vanguard','power'),10000);
f=fixture({field:{vanguard:sc},remainingRide:entries([mant]),soul:entries([stag]),hand:[]},{},'ride');assert.ok(f.battle.canRide(mant,true));assert.ok(f.battle.ride(0,true));assert.equal(f.p.field.vanguard,mant);assert.equal(f.p.hand.length,0);


});

test("アルグリーヴラの過充填・稼働",async()=>{
const al='DZ-BT04/002',phantom='DZ-BT14/010',shal='DZ-BT04/003',far='DZ-BT04/045',aar='DZ-BT04/022',wav='DZ-BT14/033',tri='DZ-BT14/057',rov='DZ-BT14/058';
let f=fixture({field:{vanguard:al,frontLeft:shal,frontRight:aar,backLeft:far}},{},'main');f.p.rested.add('frontLeft');await use(f,'main',{slot:'vanguard'},first,'algrMain');assert.equal(f.skills.bonus(f.p,'vanguard','power'),10000);assert.equal(f.skills.bonus(f.p,'frontRight','power'),15000);f.state.phase='battle';await use(f,'unitAttack',{slot:'frontLeft',attackerSlot:'vanguard',attackerSide:'player',attackerId:al,attackerGrade:3,targetGrade:3},first,'stats');assert.equal(f.p.rested.has('frontLeft'),false);
f.state.phase='main';await use(f,'main',{slot:'vanguard'},first,'algrDivine');assert.equal(f.state.skillDamageEvents.length,1);f.q.deck=[I.crit,...f.q.deck];await f.battle.effectDamage(f.state.skillDamageEvents[0]);assert.equal(f.q.damage.length,5);assert.equal(f.q.turnPower.vanguard||0,0);assert.equal(f.q.critical.vanguard,1);
f=fixture({field:{vanguard:phantom},hand:entries([wav,tri,rov,I.hekko])},{},'main');await use(f,'main',{slot:'vanguard'},first,'algrProducts');assert.equal(f.p.order.length,3);
let dest=0;await use(f,'main',{slot:'vanguard'},(title,opts)=>opts[0]?.slot?opts[dest++]:first(title,opts),'algrOperate');assert.equal(f.p.order.length,0);assert.ok(Object.values(f.p.field).includes(wav));let site=Object.keys(f.p.field).find(s=>f.p.field[s]===wav);assert.equal(f.skills.unitizedShield(f.p,site),10000);
await use(f,'main',{slot:'vanguard'},first,'algrPhantom');assert.equal(f.skills.drive(f.p,'vanguard'),3);const events=f.state.skillSelectedEvents;const t=events.find(o=>o.id===tri);await use(f,'algrSelected',t,first,'stats');assert.equal(f.skills.critical(f.p,t.slot),2);


});

test("ブラグドマイヤーの裏バインドと能力無効",async()=>{
const brag='DZ-BT02/004',nexus='DZ-BT08/004',gri='DZ-BT14/007',al='DZ-BT02/050',one='DZ-BT02/047';
let f=fixture({field:{vanguard:brag,backLeft:al},bind:[{...e(I.crit,4),faceDown:true}],soul:[e(I.starter,4)]},{field:{vanguard:I.rez,frontLeft:I.orca,frontRight:I.nil},hand:entries([I.pg,I.crit])});
await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'bragAttack');assert.equal(f.p.bindDown.size,8);assert.equal(f.q.bindDown.size,2);assert.equal(f.skills.bonus(f.p,'vanguard','power'),20000);
await use(f,'guardStart',{slot:'vanguard',targetSlot:'vanguard'},first,'bragDivine');assert.equal(f.q.vanguardSilenced,true);assert.equal(f.skills.drive(f.q,'vanguard'),1);assert.equal(f.skills.critical(f.p,'vanguard'),2);f.state.activeAttacker={side:'player',slot:'vanguard'};assert.ok(!f.battle.guardOptions(f.q).some(o=>o.id===I.pg));
await use(f,'turnEnd',{slot:'backLeft'},first,'alwimEnd');assert.ok(f.q.rideLockPending);
f.state.turn='opponent';f.state.turnNumber++;f.state.phase='ride';assert.ok(!f.skills.available('rideStart',{side:'opponent'}).length);f.q.fighterSilenced=false;const r=f.skills.available('rideStart',{side:'opponent'})[0];assert.ok(r);await f.skills.run(r,async()=>null);assert.equal(f.q.rideBlockedTurn,f.state.turnNumber);
f=fixture({field:{vanguard:nexus},soul:entries([brag,gri]),bind:[{...e(I.orca,7),faceDown:true}]},{},'main');
await use(f,'main',{slot:'vanguard'},(title,opts)=>opts.find(o=>o.count===1)||opts.find(o=>o.id===brag)||first(title,opts),'bragNexusMain');assert.ok(f.p.bindDown.size>=7);
f=fixture({field:{vanguard:nexus},soul:entries([brag,gri]),bind:[{...e(I.orca,8),faceDown:true}]},{},'main');
assert.ok(f.skills.available('guardStart',{side:'player',slot:'vanguard',targetSlot:'vanguard'}).some(r=>r.divine));await use(f,'mainStart',{slot:'soul:1'},first,'griCall');const site=Object.keys(f.p.field).find(s=>f.p.field[s]===gri);assert.ok(site);await use(f,'turnEnd',{slot:site},first,'deckBottomEnd');assert.equal(f.p.deck.at(-1),gri);


});

test("ゾルガの魔合成とマスクスへのライド",async()=>{
const z='D-BT01/009',zmask='D-BT10/013',neid='DZ-BT02/013',re='D-BT01/055',mix='D-SS02/035',dragon='D-BT04/015',hen='D-BT01/023',black='D-BT03/055',mask='D-BT10/036',shadow='D-BT03/010';
let f=fixture({field:{vanguard:z,frontLeft:hen,backLeft:shadow},hand:entries([re]),drop:entries([mix,I.orca,I.nil,dragon])},{},'main');
await use(f,'main',{slot:'frontLeft'},first,'fusionWaiveSoul');const soul=f.p.soul.length;const rule=f.skills.normalOrderRule(0);assert.ok(rule?.fusionChoices.some(o=>o.id===mix));let dest=0;assert.ok(await f.skills.run(rule,(title,opts)=>opts.find(o=>o.id===mix)|| (opts[0]?.slot?opts[dest++]:first(title,opts))));assert.ok(f.p.bind.includes(mix));assert.equal(f.p.soul.length,soul);assert.equal(f.p.damageDown.size,1);assert.equal(f.p.magicFusedTurn,f.state.turnNumber);assert.equal(f.skills.bonus(f.p,'vanguard','power'),5000);const event=f.state.skillOrderEvents[0];
await use(f,'orderUsed',{orderUse:event},first,'wanderingDragon');const site=Object.keys(f.p.field).find(s=>f.p.field[s]===dragon);assert.ok(site);assert.equal(f.skills.critical(f.p,site),2);
f=fixture({field:{vanguard:neid},hand:entries([black]),bind:[e(re),e(I.crit,4)],drop:entries([I.orca])},{},'main');f.p.damageDown=new Set([0,1,2,3]);const buy=f.skills.normalOrderRule(0);assert.ok(buy?.fusionChoices.some(o=>o.id===re));assert.ok(await f.skills.run(buy,first));assert.ok(f.p.bind.includes(re));assert.equal(f.p.damageDown.size,4);
f=fixture({field:{vanguard:z},hand:entries([zmask]),drop:entries([mask])},{},'main');await use(f,'main',{slot:'drop:0'},first,'maskSkillRide');assert.equal(f.p.field.vanguard,zmask);assert.ok(f.p.soul.includes(mask));assert.equal(f.p.persona,10000);


});

test("月の門・アングボルド・同時アタック",async()=>{
 const V='DZ-BT07/007',R='DZ-BT07/009',M='DZ-BT07/081',G='DZ-BT08/008',A='DZ-BT14/009',H='DZ-BT10/009';
 const f=fixture({field:{vanguard:V},remainingMain:[e(R,2),e(G,2),e(H,2),e(I.orca,24)],order:[e(M)]},{},'main');
 f.p.deck=[R,G,H,...Array(24).fill(I.orca)];const originalEnergy=f.p.energy;const originalSoul=f.p.soul.length;
 await use(f,'main',{slot:'vanguard'},first,'vaizGate');
 assert.equal(f.p.energy,originalEnergy);assert.equal(f.p.soul.length,originalSoul-2);assert.equal(f.p.order[0].rested,false);
 assert.equal(f.p.order.length,3);assert.equal(Object.values(f.p.field).filter(c=>c===R||c===G||c===H).length,1);
 f.state.phase='battle';await use(f,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'vaizCall');
 assert.equal(f.p.order.length,1);assert.equal(Object.keys(f.p.field).filter(c=>c.startsWith('front')||c.startsWith('back')).length,2);
 const g=fixture({field:{vanguard:V,frontLeft:R} ,drop:entries([G,H]),order:[e(M),e(A)]});
 g.skills.putRideOrigin(g.p,'field','frontLeft',true);
 g.skills.putRideOrigin(g.p,'drop',0,true);
 g.p.battleCount=1;assert.equal(g.skills.allowsCall(g.p,A,'order',1),false);await use(g,'attack',{slot:'vanguard',targetSlot:'vanguard',attackerSlot:'vanguard',attackerId:V,attackerSide:'player'},first,'angboldUnlock');
 assert.equal(g.skills.allowsCall(g.p,A,'order',1),true);
 assert.deepEqual(g.p.rideDeck,[R,G]);assert.deepEqual([...g.p.rideDeckFaceUp],[0,1]);
 assert.equal(g.p.deck.at(-1),H);assert.ok(!g.p.field.frontLeft);
 await use(g,'attack',{slot:'vanguard',targetSlot:'vanguard'},first,'vaizCall');assert.ok(Object.values(g.p.field).includes(A));
 const a=fixture({field:{vanguard:V,frontLeft:R}},{field:{vanguard:I.rez,frontLeft:I.orca,frontRight:I.orca}});
 await use(a,'enter',{slot:'frontLeft',enterFrom:'hand'},first,'roztonirMulti');
 a.p.turnPower.frontLeft=30000;
 const damage=a.q.damage.length;const res=await a.battle.attack('frontLeft',false,'frontLeft',[]);assert.equal(a.q.damage.length,damage+1);assert.equal(a.q.field.frontLeft,undefined);assert.equal(a.q.field.frontRight,I.orca);assert.deepEqual(res.hitRears,['frontLeft']);assert.equal(a.p.battleCount,1);
 const b=fixture({field:{vanguard:I.rez,frontLeft:I.orca,frontRight:I.orca},hand:entries([I.crit,I.crit,I.crit,I.crit])},{field:{vanguard:V,frontLeft:R}});
 b.state.turn='opponent';b.q.skillModifiers={frontLeft:[{multiAttack:'chosenFront',duration:'turn',owner:'opponent'}]};b.q.turnPower.frontLeft=10000;
 let seen=[];const before=b.p.damage.length;const result=await b.battle.enemyAttack('frontLeft',[],'frontLeft',undefined,{chooseGuards:async(slot,incoming,target)=>{seen.push(target);assert.ok(!incoming.options.some(o=>o.slot==='frontLeft'));return target==='frontLeft'?incoming.options.filter(o=>o.source==='hand').map(o=>o.index):[];}},false);
 assert.deepEqual(seen,['vanguard','frontLeft']);assert.equal(b.p.damage.length,before+1);assert.equal(b.p.field.frontLeft,I.orca);assert.deepEqual(result.hitRears,[]);
 const c=fixture({field:{vanguard:I.rez,frontLeft:R}},{field:{vanguard:I.rez,frontLeft:I.orca,frontRight:I.orca}});
 c.p.skillModifiers={frontLeft:[{multiAttack:'allFront',duration:'turn',owner:'player'}]};c.p.turnPower.frontLeft=30000;const all=await c.battle.attack('frontLeft',false,'vanguard',[]);assert.deepEqual(all.hitRears,['frontLeft','frontRight']);
 const d=fixture({field:{vanguard:V},drop:entries([R])},{},'battle');d.state.guarding={side:'player',cards:[{id:G,source:'hand',resolved:false}]};await use(d,'guardianEnter',{targetSlot:'vanguard',guardianIndices:[0]},first,'vaizGuardian');assert.equal(d.state.guarding.cards[0].shieldBonus,5000);assert.equal(d.p.deck.at(-1),R);
 

});

test("抜錨イベントと裁秤僚機の公開時効果",async()=>{
  const A='preview-anchor-column',D='preview-anchor-debuff',V='DZ-BT16/015';
  cards.set(A,{...cards.get(I.orca),cardId:A,name:'確認用抜錨ユニットA',effect:'抜錨-【自】【(R)】:このユニットが抜錨した時、そのターン中、このユニットと同じ縦列のあなたのユニットすべてのパワー+5000。'});
  cards.set(D,{...cards.get(I.orca),cardId:D,name:'確認用抜錨ユニットB',effect:'抜錨-【自】【(R)】:このユニットが抜錨した時、相手のヴァンガードを1枚選び、そのターン中、パワー-5000。'});
  const f=fixture({field:{vanguard:V,frontLeft:A,backLeft:I.orca,frontRight:D}});
  const soul=f.p.soul.length;const before=f.battle.power(f.p,'frontLeft');const beforeBack=f.battle.power(f.p,'backLeft');const opponent=f.battle.power(f.q,'vanguard');
  let paid=0;const chooser=async(title,opts)=>title.includes('ソウルブラスト')&&paid++>=2?null:first(title,opts);
  await use(f,'battleStart',{slot:'vanguard'},chooser,'verstraAnchor');
  assert.equal(f.p.soul.length,soul-2);const selections=[...f.state.skillSelectedEvents];assert.equal(selections.length,2);
  for(const c of selections){assert.equal(c.event,'anchor');await use(f,c.event,{slot:c.slot},first);}
  assert.equal(f.battle.power(f.p,'frontLeft'),before+5000);assert.equal(f.battle.power(f.p,'backLeft'),beforeBack+5000);assert.equal(f.battle.power(f.q,'vanguard'),opponent-5000);
  const P='DZ-BT14/033';const g=fixture({field:{vanguard:I.gabu},hand:entries([I.hekko])}, {},'main');g.p.deck=[P,...Array(20).fill(I.orca)];const n=g.skills.normalOrderRule(0);assert.ok(n);assert.ok(await g.skills.run(n,first));
  assert.ok(g.p.order.some(o=>o.cardId===P));assert.ok(!g.p.hand.includes(P));
  

});

