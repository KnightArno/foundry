const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {ClassicLevel}=require(process.cwd()+'/node_modules/classic-level');
const fs=require('fs');
(async()=>{
 const dir=process.argv[2],m=JSON.parse(fs.readFileSync(dir+'/module.json'));
 const groups={};let command;
 for(const pack of m.packs.filter(x=>x.type==='Item'||x.name==='creator')){
 const db=new ClassicLevel(dir+'/'+pack.path,{valueEncoding:'json',createIfMissing:false});
 const docs=await db.iterator().all();await db.close();
 if(pack.name==='creator')command=docs.map(x=>x[1]).find(x=>x.name==='Kreator postaci').command;
 else groups[pack.name]=docs.filter(([k])=>k.startsWith('!items!')).map(x=>x[1]);
 }
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{
 const p=await browser.newPage();p.on('pageerror',console.log);p.on('console',m=>{if(m.type()==='error'&&!/Podaj imię|Rozdziel/u.test(m.text()))console.log(m.text().slice(0,200))});
 await p.evaluate(([groups,map])=>{
 window.Hooks={once:(_,cb)=>window.ready=cb};
 window.Roll=class{constructor(f){this.total=Math.min(5,Number(f.split("d")[1]))}async evaluate(){return this}};
 window.mod={};window.confirm=window.prompt=()=>{throw Error("Browser dialog")};
 window.ui={notifications:{info:()=>{},error:console.error}};
 window.CONFIG={WITCHER:{skillMap:map}};window.Actor={create:async d=>{window.created=d;return {name:d.name,sheet:{render:()=>{}}}}};
 window.game={modules:{get:()=>mod},packs:new Map(Object.entries(groups).map(([k,v])=>['witcher-expanded.'+k,{getIndex:async()=>v,getDocument:async id=>({toObject:()=>structuredClone(v.find(x=>x._id===id))})}])),user:{isGM:true,id:'abc'}};
 },[groups,require('./skill-map.json')]);
 await p.addScriptTag({path:dir+'/main.mjs'});
 await p.evaluate(()=>ready());
 assert.equal(await p.locator('dialog,button').count(),0);
 await p.evaluate(async([race,weapon,pocket,magic])=>{
  const root=document.createElement("section");
  root.innerHTML='<a id="persuasion-rollable"></a><li class="item" data-item-id="sword"><div class="item-info invisible"><div class="list-item-description"></div></div></li>';
  root.querySelector(".list-item-description").textContent=weapon.system.description;
  for(let i=10;i<=200;i+=10){
   const el=document.createElement("div");el.dataset.event=i;el.className="life-events-card";root.append(el);
  }
  const actor={items:Object.assign([race,weapon],{get:()=>weapon}),flags:{"witcher-expanded":{lifepath:{mode:"core"}}},type:"character",system:{general:{age:25,lifeEvents:{}}}};
  weSheet({actor},root);weSheet({actor},root);
  if(root.querySelectorAll(".we-description").length!==1||!root.querySelector(".we-description").textContent.includes("Redanian"))throw Error("Inventory description");
  if(root.querySelectorAll(".we-perk").length!==1)throw Error("Trustworthy");
  if(root.querySelector(".we-description button,.list-item-description"))throw Error("Duplicate description");
  const row=root.querySelector("li.item");
  actor.items.get=()=>pocket;
  row.innerHTML='<div class="item-info invisible"><div class="item-tags"><span class="item-tag"><i class="fa-weight-hanging"></i>0.1</span><span class="item-tag"><i class="fa-coins"></i>11</span></div><div class="list-item-description"><h3>Description</h3></div></div>';
  row.querySelector(".list-item-description").append(pocket.system.description);
  weSheet({actor},root);
  const stat=k=>row.querySelector(".we-description [data-stat="+k+"]")?.textContent;
  if(stat("weight")!=="0.1"||stat("cost")!=="11"||row.querySelector(".item-info")||!row.textContent.includes(pocket.system.description))throw Error("Secret Pocket");
  if(!row.querySelector(".fa-coins")||!row.querySelector(".fa-weight-hanging"))throw Error("Icons");
  if(stat("availability")!==undefined||row.querySelector(".fa-magnifying-glass"))throw Error("Availability");
  Object.assign(pocket.system,{weight:null,cost:0,avail:null});
  weSheet({actor},root);
  if(stat("availability")!==undefined||stat("weight")!==undefined||stat("cost")!=="0")throw Error("Null vs zero");
  Object.assign(pocket.system,{weight:2.75,cost:null,avail:"Rare"});
  weSheet({actor},root);
  if(stat("weight")!=="2.75"||stat("cost")!==undefined)throw Error("Refresh");
  const chat=document.createElement("li");
  chat.innerHTML='<header><div class="damage-message">Damage</div></header><div class="message-content"><div class="dice-roll"><div class="dice-total">12</div></div></div>';
  const hit={id:"test",rolls:[{total:12}],getFlag:()=>undefined};
  const hooks={};
  Hooks.on=(name,fn)=>hooks[name]=fn;
  game.system={id:"TheWitcherTRPG",version:"v13.0.1"};
  for(const key of ["Actor","Item","ChatMessage"])CONFIG[key]={documentClass:class{}};
  window.ChatMessage={create:data=>data};
  const weaponHTML='<div class="weapon_roll_sheet"><select name="damageType"><option value="slashing">Slashing</option><option value="piercing">Piercing</option></select><table><tr><td><input name="customDmg" value="0"></td></tr></table></div>';
  const spellHTML='<input name="customMod" value="0">';
  game.i18n={localize:k=>k};
  let checkForm;
  const DialogV2={prompt:async options=>{
   const form=document.createElement("form");
   form.innerHTML=options.content;
   checkForm(form.elements);
   return options.ok.callback(null,{form});
  }};
  window.foundry={applications:{api:{DialogV2}}};
  class Attacker{
   items=[];
   async weaponAttack(w){
    await Promise.resolve();
    return DialogV2.prompt({window:{title:"WITCHER.Dialog.attackWith: "+w.name},content:weaponHTML,
     ok:{callback:(_,b)=>({damageType:b.form.elements.damageType.value,customDmg:b.form.elements.customDmg.value})}});
   }
   async castSpell(spell){
    const choice=await DialogV2.prompt({window:{title:"WITCHER.Spell.MagicCost"},content:spellHTML,
     ok:{callback:(_,b)=>({customModifier:b.form.elements.customMod.value})}});
    return {...choice,type:spell.system.damageType};
   }
  }
  CONFIG.Actor.documentClass=Attacker;
  installMechanics();
  const attacker=new Attacker(),blade=structuredClone(weapon);
  blade.system.enhancementItems=[{name:"Runeword: Burning(Applied)"}];
  checkForm=elements=>{
   const select=elements.damageType;
   if(select.value!=="slashing"||select.querySelectorAll('option[value="fire"]').length!==1)throw Error("Burning options");
   select.value="fire";
  };
  if((await attacker.weaponAttack(blade)).damageType!=="fire")throw Error("Burning selection");
  checkForm=fields=>{if(fields.damageType.querySelector('[value="fire"]'))throw Error("Fire leaked")};
  await attacker.weaponAttack(weapon);
  blade.flags["witcher-expanded"].weapon.charging=true;
  checkForm=fields=>{fields.weCharge.value="4";fields.customDmg.value="2"};
  if((await attacker.weaponAttack(blade)).customDmg!=="2+4d6")throw Error("Charge");
  attacker.items=[{type:"weapon",system:{equipped:true,enhancementItems:[{name:"Veles"}]}}];
  const jet={name:"Water Jet",system:{damageType:"elemental"},clone(){return {...this,system:{...this.system},updateSource(data){this.system.damageType=data["system.damageType"]}}}};
  checkForm=fields=>{fields.damageType.value="piercing";fields.weVeles.checked=true;fields.customMod.value="-1"};
  const cast=await attacker.castSpell(jet);
  if(cast.type!=="piercing"||cast.customModifier!==1||jet.system.damageType!=="elemental")throw Error("Water Jet or Veles");
  const splitRow=document.createElement("div");
  const splitDamage={properties:{effects:[{id:"weSplitAmmo00001"}]}};
  splitRow.innerHTML='<button class="damage">Damage</button>';
  hooks.renderChatMessageHTML({system:{damage:splitDamage}},splitRow);
  splitRow.querySelector("select").value="3";
  splitRow.querySelector("button").click();
  if(weSplitCount.get(splitDamage)!==3)throw Error("Split selection");

  if(ChatMessage.create({type:0}).type!=="base"||ChatMessage.create({type:"0"}).style!==0||ChatMessage.create({type:"attack"}).type!=="attack")throw Error("Chat type");
  const render=hooks.renderChatMessageHTML;
  render({...hit,isContentVisible:false},chat);
  if(chat.querySelector("button"))throw Error("Blind roll");
  render(hit,chat);render(hit,chat);
  const apply=chat.querySelector(".dice-roll .we-apply");
  if(chat.querySelectorAll("button").length!==1||apply?.textContent!=="Apply")throw Error("Apply before setFlag");
  game.messages=new Map([[hit.id,{...hit,getFlag:()=>({properties:{},location:{locationFormula:1}})}]]);
  let history=[];
  const victim={uuid:"target",name:"Wolf",isOwner:true,system:{derivedStats:{hp:{value:32}}},
   getFlag:()=>history,setFlag:(scope,key,list)=>{history=list},update:delta=>{
    if("system.derivedStats.hp.value" in delta)victim.system.derivedStats.hp.value=delta["system.derivedStats.hp.value"];
    history=delta["flags.witcher-expanded.appliedDamage"];
   }};
  game.user.targets=new Set([{actor:victim}]);
  window.foundry={utils:{getRoute:()=> "data:text/javascript,export function applyDamage(a,o,n){a.system.derivedStats.hp.value-=n;window.hitTarget=[a.uuid,n]}"}};
  let done;
  const clicked=new Promise(resolve=>done=resolve);
  ui.notifications.info=ui.notifications.warn=done;
  apply.click();
  const feedback=await clicked;
  if(window.hitTarget?.join()!=="target,12")throw Error(feedback);
  if(!apply.disabled||victim.system.derivedStats.hp.value!==20)throw Error("Apply state");
  game.user.targets.clear();
  const reversed=new Promise(resolve=>ui.notifications.info=ui.notifications.warn=resolve);
  chat.querySelector(".we-reverse").click();
  const result=await reversed;
  if(apply.disabled||chat.querySelector(".we-reverse")||victim.system.derivedStats.hp.value!==32||history.length)throw Error(result);
  game.messages.get(hit.id).getFlag=()=>({type:"fire",properties:{ablating:true,silverDamage:"2d6",effects:[{statusEffect:"fire",applied:true}]},location:{locationFormula:1}});
  Object.assign(victim.system,{immunities:"Fire",armorUpper:8});
  Object.assign(victim.system.derivedStats,{sta:{value:15},shield:{value:5}});
  const before=JSON.stringify(victim.system);
  game.user.targets.add({actor:victim});
  const immune=new Promise(resolve=>ui.notifications.info=ui.notifications.warn=resolve);
  apply.click();
  if(!(await immune).includes("0 obrażeń")||!apply.disabled||!apply.textContent.includes("0 obrażeń")||JSON.stringify(victim.system)!==before)throw Error("Immune hit");
  const reset=new Promise(resolve=>ui.notifications.info=ui.notifications.warn=resolve);
  chat.querySelector(".we-reverse").click();
  await reset;
  if(history.length||apply.disabled||apply.textContent!=="Apply"||JSON.stringify(victim.system)!==before)throw Error("Reverse immune hit");
  delete game.system;
  for(const key of ["Actor","Item","ChatMessage"])delete CONFIG[key];
  game.user.targets.clear();
  ui.notifications.info=()=>{};
  const sent=[];
  game.settings={get:()=>"gmroll"};
  window.ChatMessage={getSpeaker:({actor:a})=>({alias:a.name}),applyRollMode:(data,m)=>data.mode=m,create:data=>sent.push(data)};
  window.foundry={utils:{escapeHTML:x=>x},applications:{api:{DialogV2:{confirm:async()=>true}},handlebars:{renderTemplate:async(_,ctx)=>'<section class="chat-item-description"><header class="chat-item-header">'+ctx.item.name+'</header><div class="list-item-description"><h4>Description</h4><span>'+ctx.item.system.description+'</span></div><span class="item-tag"><i class="fa-coins"></i>11</span></section>'}}};
  actor.name="Gerwin";
  const send=document.createElement("a");send.className="item-chat";send.innerHTML="<i></i>";
  row.append(send);send.addEventListener("click",()=>sent.push("duplicate"));
  send.firstChild.click();
  await new Promise(resolve=>setTimeout(resolve,0));
  if(sent.length!==1||sent[0].speaker.alias!==actor.name||sent[0].mode!=="gmroll")throw Error("Chat delivery");
  const message=document.createElement("div");message.innerHTML=sent[0].content;
  if(message.querySelector("[data-stat=availability]")?.textContent!=="R"||!message.textContent.includes(pocket.name)||message.textContent.split(pocket.system.description).length!==2||message.querySelector(".fa-coins")||!message.querySelector(".fa-weight-hanging"))throw Error("Chat item");
  for(const entry of magic)for(const amount of [null,0,12]){
   Object.assign(entry.system,{weight:amount,cost:amount,description:"Magic description"});
   actor.items.get=()=>entry;
   weSheet({actor},root);
   await postItem(actor,entry);
   message.innerHTML=sent.at(-1).content;
   for(const node of [row,message]){
    if(node.querySelector(".fa-coins,.fa-weight-hanging,[data-stat=weight],[data-stat=cost]")||
       !node.textContent.includes("Magic description"))throw Error("Magic summary "+entry.name);
   }
  }
  if(root.querySelectorAll(".life-events-card:not([hidden])").length!==2)throw Error("Future decades");
 },[groups.races.find(x=>x.name==="Human"),groups.weapons.find(x=>x.name==="Arming Sword"),groups.gear.find(x=>x.name==="Secret Pocket"),["spells","invocations","signs","hexes","rituals","gifts"].map(k=>groups[k][0])]);
 await p.addStyleTag({content:'input[type=checkbox]{appearance:none}input[type=checkbox]::before{content:"";position:absolute;background:purple;width:18px;height:18px}dialog{margin:auto}'});
 await p.evaluate(async command=>new Function(command)(),command);
 const label=p.locator('#we-creator label:has(input[type=checkbox])').first(),check=label.locator('input');
 assert.equal(await check.evaluate(el=>getComputedStyle(el,'::before').content),'none');
 assert.equal(await check.evaluate(el=>getComputedStyle(el).appearance),'auto');
 await label.click();assert(await check.isChecked());
 await check.click();assert(!await check.isChecked());
 await p.getByText('Zamknij',{exact:true}).click();
 await p.waitForSelector('#we-creator',{state:'detached'});
 for(const job of Object.keys(await p.evaluate(()=>profiles))){
 const result=await p.evaluate(async([command,job])=>{
  window.created=null;
  await new Function(command)();
  const el=q=>document.querySelector('#we-creator '+q);
  const fields=()=>[...document.querySelectorAll('#we-creator fieldset')];
  function fill(node,val){node.value=val;node.oninput()}
  const next=()=>el('footer button:last-child').onclick();
  await next();
  if(!el('header').textContent.includes('Pochodzenie'))throw Error("Empty name accepted");
  const select=el('select');select.value=job;select.onchange();
  if(job==="Witcher"){
   for(const [name,value] of [["Szkoła","Gryphon"],["Szkolenie","1"],["Próba Traw","3"]]){
    const node=[...document.querySelectorAll('#we-creator select')].find(x=>x.parentNode.textContent.startsWith(name));
    node.value=value;node.onchange()
   }
  }
  for(const inp of document.querySelectorAll('#we-creator input[type=text]'))fill(inp,'Test');
  function checks(){for(const f of fields()){
    const n=Number(f.querySelector("legend").innerText.split('wybierz ')[1]);
    if(n)for(let k=0;k<n;k++){
     const now=fields().find(x=>x.querySelector("legend").innerText===f.querySelector("legend").innerText||x.querySelector("legend").textContent===f.querySelector("legend").textContent);
     const items=[...now.querySelectorAll('input[type=checkbox]')].filter(x=>!x.parentNode.innerText.startsWith('Składniki'));
     items[k].click();
    }
  }}
  fill(el('input[type=number]'),45);
  checks();await next();
  if(!el('header').textContent.includes('Ścieżka życia'))throw Error("Missing lifepath");
  const button=text=>[...document.querySelectorAll('#we-creator button')].find(x=>x.textContent===text);
  await button("Rzuć całą ścieżkę").onclick();
  await button("Sojusznik").onclick();
  const inputs=[...document.querySelectorAll('#we-creator .life input')];
  fill(inputs.at(-1),"Iga z Novigradu");
  await next();await next();
  await next();
  if(!el('header').textContent.includes('Umiejętności'))throw Error("Missing pickup points accepted");
  fields()[1].querySelector('input').oninput();let left=Number(el('output').innerText.split('/').pop());
  for(const i of fields()[1].querySelectorAll('input'))if(left>0&&!i.parentNode.innerText.includes('×2')){
    fill(i,Math.min(6,left));left-=Number(i.value)
  }
  await next();
  for(let i=0;i<3;i++){
   const sel=[...document.querySelectorAll('#we-creator select')].find(x=>!x.value&&x.parentNode.textContent.includes('Rodzina'));
   if(!sel)break;
   sel.selectedIndex=i+1;sel.onchange();
  }
  checks();
  if(job==='Merchant')el('fieldset:last-child button').click();
  await next();await next();
  if(!created)throw Error(job+': '+el('output').innerText);
  await new Promise(r=>setTimeout(r,40));
  if(job==="Witcher"&&(created.system.derivedStats.vigor.value!==4||created.items.filter(i=>i.type==='diagrams').length!==6||created.items.filter(i=>i.type==='spell').length!==5))throw Error("Witcher choices");
  if(created.system.lifeEventCounter!==4||!created.system.general.lifeEvents[40]?.details||!created.system.general.details.personality.value||!created.system.notes.some(n=>n.title==="Kontakty i relacje"&&n.details.includes("Iga z Novigradu")))throw Error("Life data");
  if(job==="Mage"&&created.items.filter(i=>i.type==='spell').length!==5)throw Error("Mage choices");
  if(job==="Merchant"&&!created.items.find(i=>i.name==="Cart"))throw Error("Merchant cart");
  if(!created.system.skills.int.commonsp.value||!created.items[1].system.definingSkill.level)throw Error("Skills");
  return [created.items[1].name,created.items.length,created.system.currency.crown,created.system.derivedStats.vigor.value];
 },[command,job]);
 assert.equal(result[0],job);console.log(result.join(' '));
 }
 }finally{await browser.close()}
})()
