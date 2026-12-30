// TheWitcherTRPG 13.0.1. Extend the native attack / defense / damage pipeline in memory.
const weGear=item=>{
 const flags=item?.flags?.[id];
 if(!flags)return null;
 return flags.weapon||flags.availability?flags:equipmentCatalog[item.type+"/"+item.name];
};
function weRace(actor){
 return actor?.items?.find(i=>i.type==="race"&&i.flags?.[id]);
}
function isHumanTarget(actor){
 const targets=Array.from(game.user.targets??[]);
 if(targets.length!==1)return false;
 const target=targets[0].actor;
 if(!target||target.uuid===actor.uuid)return false;
 const race=target.items?.find(i=>i.type==="race")?.name??target.system.general?.race;
 return /^(human|człowiek)$/i.test(race);
}
function socialBonus(actor,skill){
 return ["charisma","persuasion","seduction"].includes(skill)&&weRace(actor)?.name==="Human"&&isHumanTarget(actor);
}
const processedAttacks=new WeakSet();
function modifyAttack(damage){
 const first=!processedAttacks.has(damage);
 processedAttacks.add(damage);
 const weapon=damage.item??globalThis.fromUuidSync?.(damage.itemUuid);
 const traits=weGear(weapon)?.weapon;
 const ammo=damage.ammunition;
 if(weGear(ammo)){
  // The system has already copied the ammunition status effects.
  const p=damage.properties,a=ammo.system.damageProperties;
  if(ammo.name==="Explosive"){
   damage.formula="4d6";damage.type="elemental";
  }
  if(ammo.name==="Split"&&first)p.effects.push({id:"weSplitAmmo00001",name:"Split",percentage:0});
  if(first&&a.armorPiercing&&p.armorPiercing)p.improvedArmorPiercing=true;
  for(const key of ["armorPiercing","improvedArmorPiercing","ablating","crushingForce","isNonLethal","isMeteorite","damageToAllLocations"]){
   if(a[key])p[key]=true;
  }
  if(a.silverDamage)p.silverDamage=a.silverDamage;
 }
 if(first&&traits?.balanced){
  const crit=damage.crit;
  crit.critLocationModifier=(crit.critLocationModifier??0)+traits.balanced;
  crit.critEffectModifier=(crit.critEffectModifier??0)+1;
 }
}
async function stunOnHit(actor,damage){
 const weapon=globalThis.fromUuidSync?.(damage.itemUuid)??damage.item;
 const penalty=weGear(weapon)?.weapon?.stun??(weRunes(weapon).includes("Triglav")?1:null);
 if(penalty==null||(!["head","torso"].includes(damage.location?.name)&&weapon.name!=="Samum")||!actor.isOwner)return;
 if(weImmune(actor,"stun")||weImmune(actor,damage.type)||actor.statuses?.has("stun"))return;
 const limit=Math.min(10,Number(actor.system.coreStats.stun.current))-penalty;
 if(!Number.isFinite(limit))return;
 const roll=await new Roll("1d10").evaluate();
 const failed=roll.total>=limit;
 await roll.toMessage({speaker:ChatMessage.getSpeaker({actor}),flavor:"STUN · k10 &lt; "+limit+" · "+(failed?"Ogłuszenie":"Sukces")});
 if(failed)await actor.toggleStatusEffect("stun",{active:true});
}
function itemSummary(item,preview){
  const {description}=item.system;
  // CommonItemData supplies zero for both fields even on non-physical magic.
  const magic=["spell","hex","ritual"].includes(item.type);
  const weight=magic?null:item.system.weight;
  const cost=magic?null:item.system.cost;
  const text=description?.trim()??"";
  const g=weGear(item),av=g?.availability;
  preview.replaceChildren();
  preview.className="we-description";
  preview.style.cssText="min-width:0;white-space:normal;overflow-wrap:anywhere;padding:3px 6px;font-size:13px;line-height:1.45";
  const values={Common:"C",Everywhere:"E",Poor:"P",Rare:"R",WITCHER:"Wiedźmiński",Natural:"Naturalny"};
  const current="avail" in item.system?item.system.avail:"rarity" in item.system?item.system.rarity:av?.value;
  const value=["estimate","witcher","relic"].includes(av?.source)&&current===av.value?null:current;
  for(const [key,amount,icon,title] of [
   ["availability",values[value]??value,"fa-magnifying-glass","Dostępność · "+value],
   ["weight",weight,"fa-weight-hanging","Waga (kg)"],
   ["cost",cost,"fa-coins","Cena (korony)"]
  ]){
   if(amount==null||String(amount).trim()===""||(key!=="availability"&&!Number.isFinite(Number(amount))))continue;
   const tag=element(preview,"span");
   tag.className="item-tag";tag.dataset.stat=key;tag.title=title;
   tag.style.cssText="display:inline-flex;align-items:center;gap:4px;padding:1px 5px;margin:0 5px 2px 0;color:inherit;white-space:nowrap;vertical-align:middle";
   tag.setAttribute("aria-label",title+" "+amount);
   const glyph=element(tag,"i");glyph.className="fa-solid "+icon;glyph.setAttribute("aria-hidden","true");
   element(tag,"span",String(amount));
  }
  const runes=weRunes(item);
  if(runes.length)element(preview,"strong",runes.join(" · ")+" · ");
  if(g?.weapon?.text&&text!==g.weapon.text)element(preview,"strong",g.weapon.text+" · ");
  if(text)element(preview,"span",text);
  return {text,value};
}
function removeRepeatedText(container,text){
   // Components and alchemy use this same class for location and effects. Keep those.
   for(const desc of container.querySelectorAll(".list-item-description")){
    const content=desc.cloneNode(true);
    content.querySelector("h3,h4")?.remove();
    if(content.textContent.trim()===text)desc.remove();
   }
}
async function postItem(actor,item){
 const wrapper=document.createElement("div");
 try{
  const render=foundry.applications.handlebars.renderTemplate;
  wrapper.innerHTML=await render("systems/TheWitcherTRPG/templates/chat/item/item-description.hbs",{item,type:item.type,config:CONFIG.WITCHER});
 }catch(error){console.warn(id,"Item template unavailable",error)}
 let card=wrapper.querySelector(".chat-item-description");
 if(!card){
  card=element(wrapper,"section");card.className="chat-item-description";
  const header=element(card,"header");header.className="chat-item-header";
  if(item.img)element(header,"img").src=item.img;
  element(header,"h4",item.name);
 }
 const preview=document.createElement("div");
 const {text,value}=itemSummary(item,preview);
 for(const tag of card.querySelectorAll(".item-tag")){
  if(tag.querySelector(".fa-coins,.fa-weight-hanging")||tag.querySelector(".fa-magnifying-glass"))tag.remove();
 }
 removeRepeatedText(card,text);
 if(item.type==="weapon"&&item.system.damage){
  const damage=element(preview,"strong",item.system.damage+" · ");
  damage.title="Obrażenia";preview.prepend(damage);
 }
 const header=card.querySelector(".chat-item-header");
 if(header)header.after(preview);else card.prepend(preview);
 const data={content:card.outerHTML,speaker:ChatMessage.getSpeaker({actor})};
 const mode=game.settings.get("core","rollMode");
 ChatMessage.applyRollMode(data,mode);
 await ChatMessage.create(data);
}
const chatRoots=new WeakSet();
function bindItemChat(root,actor){
 if(chatRoots.has(root))return;
 chatRoots.add(root);
 root.addEventListener("drop",event=>weDropRune(event,actor),true);
 root.addEventListener("click",event=>{
  const button=event.target.closest(".item-chat");
  const itemId=button?.closest("[data-item-id]")?.dataset.itemId;
  if(!itemId)return;
  const item=actor.items.get(itemId);
  if(!item?.flags?.[id])return;
  event.preventDefault();
  event.stopImmediatePropagation();
  postItem(actor,item).catch(error=>ui.notifications.error(error.message));
 },true);
}
function weSheet(app,html){
 const root=html?.[0]??html,actor=app.actor??app.document;
 if(!root?.querySelectorAll||!actor?.items)return;
 bindItemChat(root,actor);
 if(actor.flags?.[id]&&actor.type==="character"){
  const events=actor.system.general.lifeEvents;
  // v13.0.1 falls back to all twenty fields for a zero counter.
  for(const row of root.querySelectorAll(".life-events-card[data-event]")){
   const k=row.dataset.event,entry=events?.[k];
   if((+k>actor.system.general.age||actor.flags[id].lifepath?.mode==="witcher"&&+k<=20)&&!entry?.value&&!entry?.details)row.hidden=true;
  }
 }
 if(weRace(actor)?.name==="Human"){
  for(const skill of ["persuasion","charisma","seduction"]){
   const el=root.querySelector("#"+skill+"-rollable");
   if(!el||el.querySelector(".we-perk"))continue;
   const badge=element(el,"small"," +1*");badge.className="we-perk";
   badge.title="Trustworthy · +1 przy jednym wskazanym ludzkim celu";
  }
 }
 for(const row of root.querySelectorAll("li.item[data-item-id]")){
  const item=actor.items.get(row.dataset.itemId);
  if(!item?.flags?.[id])continue;
  const info=row.querySelector(":scope > .item-info");
  const preview=row.querySelector(":scope > .we-description")??element(row,"div");
  const {text,value}=itemSummary(item,preview);
  if(info){
   row.insertBefore(preview,info);
   removeRepeatedText(info,text);
   for(const tags of info.querySelectorAll(":scope > .item-tags")){
    for(const tag of tags.querySelectorAll(":scope > .item-tag")){
     if(tag.querySelector(".fa-weight-hanging,.fa-coins")||tag.querySelector(".fa-magnifying-glass")||(!tag.textContent.trim()&&tag.querySelector(".fa-eye-slash")))tag.remove();
    }
    if(!tags.childElementCount)tags.remove();
   }
   if(!info.childElementCount&&!info.textContent.trim())info.remove();
  }
  if(!preview.childElementCount)preview.remove();
 }
}
const weDamageBusy=new Set(),weOriginalHit=new WeakMap();
function weDamageRoll(message){
 if(!message.id||message.visible===false||message.isContentVisible===false)return;
 const cast=weCast(message);
 if(cast)return cast;
 const total=message.rolls?.[0]?.total;
 if(!Number.isFinite(total)||total<0)return;
 // Read the original successful rolls, before the native menu's deferred wound filter.
 const raw=message.flags?.TheWitcherTRPG?.damage??message.getFlag("TheWitcherTRPG","damage");
 const damage=weOriginalHit.get(raw)??raw;
 if(damage?.properties&&(damage.properties.damageToAllLocations||Number(damage.location?.locationFormula)>0))return {total,damage};
}
// Some native shield, SP and status writes are started without awaiting them.
const weWrites=new WeakMap(),weReceipts=new Map(),weCardBusy=new Set();
function weHistory(actor){
 return actor.getFlag(id,"appliedDamage")??[];
}
function weFields(actor){
 const values=new Map();
 function add(key,value){if(Number.isFinite(value))values.set(key,value)}
 for(const stat of ["hp","sta","shield"])add("derivedStats."+stat+".value",actor.system.derivedStats?.[stat]?.value);
 for(const key of ["armorHead","armorUpper","armorLower","armorTailWing"])add(key,actor.system[key]);
 for(const item of actor.items??[]){
  if(item.type!=="armor")continue;
  for(const [key,value] of Object.entries(item.system))if(key.endsWith("Stopping"))add(item.id+"/"+key,value);
 }
 return values;
}
async function weRecord(actor,message,damage,run){
 const before=weFields(actor),existing=new Set(Array.from(actor.effects??[],e=>e.id));
 const pending=[];
 weWrites.set(actor,pending);
 try{
  await run();
  while(pending.length)await Promise.all(pending.splice(0));
 }finally{weWrites.delete(actor)}
 const changes=[];
 for(const [key,after] of weFields(actor)){
  const old=before.get(key);
  if(Number.isFinite(old)&&old!==after)changes.push([key,old,after]);
 }
 const statuses=new Set(damage.properties.effects?.filter(e=>e.applied).map(e=>e.statusEffect));
 const source=damage.itemUuid?globalThis.fromUuidSync?.(damage.itemUuid):null;
 const names=new Set(Array.from(source?.effects??[]).filter(e=>e.system?.applyOnDamage).map(e=>e.name));
 const effects=Array.from(actor.effects??[]).filter(e=>!existing.has(e.id)&&
  (damage.createdEffect===e.id||names.has(e.name)||Array.from(e.statuses??[]).some(s=>statuses.has(s)))).map(e=>e.id);
 return {messageId:message.id,changes,effects};
}
function weIndex(actor){
 for(const [key,owner] of weReceipts)if(owner.uuid===actor.uuid)weReceipts.delete(key);
 if(actor.isOwner)for(const record of weHistory(actor)){
  if(record?.messageId)weReceipts.set(record.messageId,actor);
 }
}
function weRefresh(key){
 for(const bar of document.querySelectorAll('.we-damage-actions[data-roll-id="'+key+'"]'))wePaint(bar,key);
}
function wePaint(bar,key){
 const target=weReceipts.get(key),busy=weCardBusy.has(key);
 const apply=bar.querySelector(".we-apply");
 apply.disabled=busy||!!target;
 apply.style.opacity=apply.disabled?"0.45":"1";
 apply.style.filter=apply.disabled?"grayscale(1)":"";
 let reverse=bar.querySelector(".we-reverse");
 if(!target){reverse?.remove();return}
 if(!reverse){
  reverse=element(bar,"button","Reverse");
  reverse.className="we-reverse";reverse.type="button";
  reverse.style.cssText="flex:0 0 auto;width:auto;font-size:0.8em;padding:0 6px;height:24px;line-height:20px";
 }
 reverse.disabled=busy;
 reverse.title="Cofnij obrażenia · "+target.name;
}
async function weReverse(key){
 const actor=weReceipts.get(key);
 if(!actor?.isOwner)throw Error("Brak dostępu do pierwotnego celu.");
 if(weDamageBusy.has(actor.uuid))throw Error("Trwa rozliczanie obrażeń tego celu.");
 const history=weHistory(actor),record=history.find(r=>r.messageId===key);
 if(!record)throw Error("Brak zapisu trafienia.");
 const values=weFields(actor),updates={},armor=new Map();
 for(const [field,before,after] of record.changes){
  if(values.get(field)!==after)throw Error("Stan celu zmienił się. Cofnij najpierw późniejsze trafienia.");
  if(field.includes("/")){
   const [item,key]=field.split("/");
   if(!armor.has(item))armor.set(item,{_id:item});
   armor.get(item)["system."+key]=before;
  }else updates["system."+field]=before;
 }
 const effects=record.effects.filter(effect=>actor.effects.get(effect));
 weDamageBusy.add(actor.uuid);
 try{
  if(armor.size)await actor.updateEmbeddedDocuments("Item",[...armor.values()]);
  if(effects.length)await actor.deleteEmbeddedDocuments("ActiveEffect",effects);
  updates["flags."+id+".appliedDamage"]=history.filter(r=>r!==record);
  await actor.update(updates);
  weReceipts.delete(key);
  return actor.name;
 }finally{weDamageBusy.delete(actor.uuid)}
}
async function weApply(message,load=()=>import(foundry.utils.getRoute("systems/TheWitcherTRPG/module/scripts/combat/applyDamage.js"))){
 const targets=Array.from(game.user.targets);
 const actor=targets[0]?.actor;
 if(targets.length!==1||!actor)throw Error("Oznacz dokładnie jeden token jako cel (T).");
 if(!actor.isOwner)throw Error("Obrażenia może rozliczyć MG lub właściciel celu.");
 const roll=weDamageRoll(message);
 if(!roll)throw Error("Brak danych obrażeń.");
 const {total}=roll;
 const damage={...roll.damage,properties:{...roll.damage.properties,effects:(roll.damage.properties.effects??[]).map(e=>({...e}))}};
 if(weImmune(actor,damage.type))throw Error("Odporność całkowita · "+actor.name+" · "+damage.type);
 if(["Quen","Active Shield","Cloak"].includes(damage.cast)&&damage.caster&&damage.caster!==actor.uuid)
  throw Error("Oznacz rzucającego czar jako cel.");
 if(damage.cast==="Yrden"&&actor.effects?.some(e=>e.name==="Yrden"&&!e.disabled))throw Error("Yrden już działa na ten cel.");
 if(["Aard","Aard Sweep","Cursed Illness","Quen","Active Shield","Yrden"].includes(damage.cast)&&!damage.sta){
  damage.sta=Number(prompt("Ile STA wydano przed uwzględnieniem Focus?"));
  if(!Number.isInteger(damage.sta)||damage.sta<=0)throw Error("Brak wartości STA.");
 }
 if(damage.cast==="Cursed Illness"&&![2,4,6].includes(damage.sta))throw Error("Cursed Illness wymaga 2, 4 lub 6 STA.");
 const options={newLocation:"Empty",isVulnerable:false,addOilDmg:false,
  resistNonSilver:!!actor.system.resistantNonSilver,resistNonMeteorite:!!actor.system.resistantNonMeteorite};
 if(!damage.cast&&(options.resistNonSilver||options.resistNonMeteorite)&&!CONFIG.WITCHER.damageTypes.some(t=>t.value===damage.type))
  throw Error("Nieznany typ obrażeń. Sprawdź odporności celu.");
 if(weDamageBusy.has(actor.uuid))throw Error("Trwa rozliczanie obrażeń tego celu.");
 weDamageBusy.add(actor.uuid);
 try{
  const {applyDamage}=damage.cast?{}:await load();
  const recent=weHistory(actor);
  if(weReceipts.has(message.id)||recent.some(r=>r===message.id||r.messageId===message.id))throw Error("Ten rzut został już użyty dla tego celu.");
  // The system can modify armor or shields before the HP update completes.
  await actor.setFlag("witcher-expanded","appliedDamage",[...recent.slice(-99),message.id]);
  try{
   const record=await weRecord(actor,message,damage,()=>
    weResolve(actor,damage,total,options,applyDamage));
   await actor.setFlag(id,"appliedDamage",[...recent.slice(-99),record]);
   weReceipts.set(message.id,actor);
  }catch(error){
   console.error(error);
   throw Error("System przerwał rozliczanie. Sprawdź pancerz, tarczę i punkty celu przed ręczną korektą.");
  }
  const statuses=damage.properties.effects.filter(e=>e.applied).map(e=>e.statusEffect);
  return [actor.name,...statuses,...(damage.resisted??[]).map(k=>"odporność · "+k)].join(" · ");
 }finally{weDamageBusy.delete(actor.uuid)}
}
function weDamageButton(message,html){
 if(!message.id||message.visible===false||message.isContentVisible===false)return;
 const root=html?.[0]??html;
 if(!root?.querySelector||root.querySelector(".we-apply"))return;
 // rollDamage posts the card first, then sets the damage flag asynchronously.
 const marker=root.querySelector(".damage-message");
 if(!marker&&!weDamageRoll(message))return;
 const body=root.querySelector(".dice-roll")??root.querySelector(".message-content")??marker??root;
 const bar=element(body,"div");
 bar.className="we-damage-actions";bar.dataset.rollId=message.id;
 bar.style.cssText="display:flex;align-items:center;gap:5px;margin-top:4px";
 const button=element(bar,"button","Apply");
 const cast=weCast(message)?.damage.cast;
 button.type="button";button.className="we-apply";button.style.flex="1";
 button.title=cast?cast+" · Zastosuj po rozstrzygnięciu czaru (T)":"Rozlicz obrażenia na jednym oznaczonym celu (T)";
 wePaint(bar,message.id);
 bar.addEventListener("click",async event=>{
  event.stopPropagation();
  const action=event.target.closest("button"),key=message.id;
  if(!action||action.disabled||weCardBusy.has(key))return;
  weCardBusy.add(key);
  wePaint(bar,key);weRefresh(key);
  try{
   if(action===button){
    const current=game.messages?.get(key)??message;
    ui.notifications.info("Zastosowano · "+await weApply(current));
   }else ui.notifications.info("Cofnięto · "+await weReverse(key));
  }catch(error){ui.notifications.warn(error.message)}
  finally{weCardBusy.delete(key);wePaint(bar,key);weRefresh(key)}
 });
}
function installMechanics(){
 if(!game.system||game.system.id!=="TheWitcherTRPG")return;
 Hooks.on("renderActorSheet",weSheet);
 Hooks.on("renderWitcherActorSheet",weSheet);
 if(!/^v?13\.0\./.test(game.system.version))return;
 function rebuild(){
  weReceipts.clear();
  for(const actor of game.actors??[])weIndex(actor);
  for(const token of globalThis.canvas?.tokens?.placeables??[])if(token.actor)weIndex(token.actor);
  if(typeof document!=="undefined")for(const bar of document.querySelectorAll(".we-damage-actions"))wePaint(bar,bar.dataset.rollId);
 }
 rebuild();
 Hooks.on("canvasReady",rebuild);
 Hooks.on("updateActor",(doc,delta)=>{
  if(!delta.flags?.[id]?.appliedDamage)return;
  weIndex(doc);
  for(const bar of document.querySelectorAll(".we-damage-actions"))wePaint(bar,bar.dataset.rollId);
 });
 Hooks.on("renderChatMessageHTML",weDamageButton);
 // Chat history may already have rendered by the time ready runs.
 if(typeof document!=="undefined")for(const row of document.querySelectorAll("[data-message-id]")){
  const message=game.messages?.get(row.dataset.messageId);
  if(message&&(row.querySelector(".damage-message")||weCast(message)))weDamageButton(message,row);
 }
 Hooks.on("updateChatMessage",message=>{
  if(!weDamageRoll(message))return;
  for(const html of document.querySelectorAll('[data-message-id="'+message.id+'"]'))weDamageButton(message,html);
 });
 const actor=CONFIG.Actor.documentClass.prototype;
 const item=CONFIG.Item.documentClass.prototype;
 const chat=CONFIG.ChatMessage.documentClass.prototype;
 function extend(proto,key,wrapper){
  const original=proto[key];
  if(typeof original==="function")proto[key]=wrapper(original);
 }
 // Foundry 14 validates the document type before preCreateChatMessage.
 // The system passes the numeric OTHER style as the document type.
 function patchChat(cls){
  extend(cls,"create",base=>function(data,...rest){
   const fix=row=>row?.type===0||row?.type==="0"?{...row,type:"base",style:row.style??0}:row;
   return base.call(this,Array.isArray(data)?data.map(fix):fix(data),...rest);
  });
 }
 patchChat(ChatMessage);
 if(CONFIG.ChatMessage.documentClass.create!==ChatMessage.create)patchChat(CONFIG.ChatMessage.documentClass);
 for(const [proto,method] of [[actor,"update"],[item,"update"],[actor,"toggleStatusEffect"],[actor,"createEmbeddedDocuments"]]){
  extend(proto,method,base=>function(...args){
   const writes=weWrites.get(proto===item?this.parent:this);
   const result=base.apply(this,args);
   if(writes&&result?.then)writes.push(result);
   return result;
  });
 }
 extend(actor,"toggleStatusEffect",base=>function(key,options,...args){
  if(options?.active!==false&&!this.statuses?.has(key)&&weImmune(this,key))return Promise.resolve(false);
  return base.call(this,key,options,...args);
 });
 extend(actor,"calculateResistances",base=>function(total,damage,armor){
  if(weImmune(this,damage.type))return 0;
  const reduced=base.call(this,total,{...damage,damageProperties:damage.properties},armor);
  const resist=String(this.system.resistances??"").split(/[,;&]/).some(s=>s.trim().toLowerCase()===damage.type);
  if(!resist||reduced!==total)return reduced;
  if(damage.type!=="fire"&&(damage.properties.armorPiercing||damage.properties.improvedArmorPiercing))return reduced;
  return Math.floor(total/2);
 });
 // castSpell constructs the check synchronously before opening the native casting dialog.
 const greater=new WeakSet();
 extend(actor,"castSpell",base=>function(...args){
  if(!this.items.some(w=>w.type==="weapon"&&w.system.equipped&&!w.system.isStored&&weRunes(w).includes("Veles"))||
     !confirm("Rzucasz przez broń z Veles? Greater Focus +2 do trudności czaru."))return base.apply(this,args);
  greater.add(this);
  try{return base.apply(this,args)}finally{greater.delete(this)}
 });
 extend(actor,"addAllModifiers",base=>function(...args){
  return base.apply(this,args)+(greater.has(this)?" +2[Greater Focus]":"");
 });
 extend(item,"update",base=>async function(delta,...args){
  const value=delta["system.reliable"]??delta["system.reliability"]??delta.system?.reliable;
  if(this.type==="weapon"&&Number(value)<this.system.reliable&&weRunes(this).includes("Chemobog")){
   const roll=await new Roll("1d6").evaluate();
   await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:"Chemobog · 4–6"});
   if(roll.total>=4){
    delta={...delta};
    delete delta["system.reliable"];delete delta["system.reliability"];
    if(delta.system){delta.system={...delta.system};delete delta.system.reliable}
   }
  }
  return base.call(this,delta,...args);
 });
 Hooks.on("preUpdateActor",(a,delta,options,user)=>{
  const stat=delta.system?.adrenaline;
  if(user!==game.user.id||!stat||stat.current!==a.system.adrenaline?.current+1)return;
  if(a.items.some(w=>w.type==="weapon"&&w.system.equipped&&!w.system.isStored&&weRunes(w).includes("Perun")))stat.current++;
 });
 extend(actor,"addSkillModifiers",base=>function(skill){
  const formula=base.call(this,skill);
  return socialBonus(this,skill)?formula+" +1[Trustworthy]":formula;
 });
 extend(actor,"getLocationArmor",base=>function(location,properties){
  const result=base.call(this,location,properties);
  const sp={Dwarf:2,Vran:4}[weRace(this)?.name];
  if(sp&&!properties.bypassesNaturalArmor&&!result.armorSet?.naturalArmor){
   result.totalSP+=sp;result.displaySP+=" + "+sp+" [SP rasy]";
  }
  return result;
 });
 extend(actor,"prepareDerivedData",base=>function(...args){
  // Old embedded mounts defaulted to carried. Correct the prepared data before
  // the system calculates encumbrance, preserving source weight and cargo.
  if(this.type==="character")for(const entry of this.items){
   if(entry.type==="mount"&&entry.flags?.[id])entry.system.isCarried=false;
  }
  const result=base.apply(this,args);
  if(this.type!=="character")return result;
  // Supply equipped foci to the system's casting dialog without saving over a player's choices.
  const slots=[1,2,3,4].map(i=>this.system["focus"+i]).filter(Boolean);
  for(const w of this.items){
   if(!w.system.equipped||w.system.isStored)continue;
   const amount=weGear(w)?.weapon?.text.match(/Focus\s*\((\d+)\)/i)?.[1];
   const slot=slots.find(f=>!Number(f.value)&&!f.name);
   if(slot&&amount&&!slots.some(f=>f.name===w.name))Object.assign(slot,{name:w.name,value:Number(amount)});
  }
  return result;
 });
 extend(actor,"handleAttackLocation",base=>function(location,damage,...args){
  const result=base.call(this,location,damage,...args);
  modifyAttack(damage);
  return result;
 });
 extend(actor,"handleDefenseResults",base=>function(roll,context,...args){
  const result=base.call(this,roll,context,...args);
  if(roll.total<context.totalAttack)stunOnHit(this,context.attackDamageObject).catch(e=>ui.notifications.error(e.message));
  return result;
 });
 extend(item,"rollDamage",base=>function(damage,...args){
  const traits=weGear(this)?.weapon;
  if(!traits&&this.type!=="spell"&&!weRunes(this).length&&!damage?.properties?.effects?.some(e=>e.id==="weSplitAmmo00001"))return base.call(this,damage,...args);
  // A second click on a strong attack must not double the previous roll again.
  const copy={...damage,itemUuid:damage.itemUuid??this.uuid,properties:foundry.utils.deepClone(damage.properties??{})};
  wePrepareHit(this,copy);
  if(this.name==="Water Jet"){
   const choice=prompt("Water Jet · 1 cięte, 2 kłute, 3 obuchowe","1");
   copy.type=({"1":"slashing","2":"piercing","3":"bludgeoning"})[choice];
   if(!copy.type)return;
  }
  if(copy.properties.effects?.some(e=>e.id==="weSplitAmmo00001")){
   const margin=prompt("Split · przewaga nad obroną (do 3 trafień)","1");
   if(margin===null)return;
   if(!/^\d+$/.test(margin)||+margin<=0)return ui.notifications.warn("Wymagana dodatnia przewaga.");
   return (async()=>{
    for(let i=0;i<Math.min(3,+margin);i++){
     await base.call(this,{...copy,properties:foundry.utils.deepClone(copy.properties),location:{name:"randomHuman"}},...args);
    }
   })();
  }
  if(traits?.brawling)copy.formula="("+copy.formula+")+1d6";
  if(traits?.charging){
   const meters=prompt("Szarża konna · przebyte metry (0 dla zwykłego ataku)","0");
   if(meters===null)return;
   if(!/^\d{1,3}$/.test(meters))return ui.notifications.warn("Podaj całkowitą liczbę metrów.");
   if(+meters)copy.formula="("+copy.formula+")+"+Number(meters)+"d6";
  }
  return base.call(this,copy,...args);
 });
 // Native damage resolves percentage rolls before armor, then applies statuses even on a block.
 // Defer successful wound effects on a private copy until the system confirms penetration.
 const deferred=new WeakMap();
 extend(chat,"getFlag",base=>function(scope,key){
  const damage=base.call(this,scope,key);
  if(scope!=="TheWitcherTRPG"||key!=="damage"||!damage?.properties?.effects?.length)return damage;
  if(!weGear(globalThis.fromUuidSync?.(damage.itemUuid))?.weapon)return damage;
  const properties=foundry.utils.deepClone(damage.properties);
  const pending=properties.effects.filter(e=>e.applied&&["bleed","poison","disease"].includes(e.statusEffect));
  if(!pending.length)return damage;
  for(const e of pending)e.applied=false;
  deferred.set(properties,pending);
  const filtered={...damage,properties};
  weOriginalHit.set(filtered,damage);
  return filtered;
 });
 extend(actor,"applySpDamage",base=>async function(location,properties,...rest){
  let result=await base.call(this,location,properties,...rest);
  if(properties.weShearing&&!properties.bypassesWornArmor){
   await Promise.all(weWrites.get(this)??[]);
   result+=await this.applyAlwaysSpDamage(location,{...properties,spDamage:1},...rest);
  }
  for(const e of deferred.get(properties)??[]){
   e.applied=!weImmune(this,e.statusEffect);
  }
  return result;
 });
}
