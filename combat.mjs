// Names are the English compendium entries. The system suffixes socketed items with "(Applied)".
function weRunes(item){
 const s=item?.system;
 if(!s)return [];
 const actor=item.actor??item.parent;
 return (s.enhancementItemIds?.length?s.enhancementItemIds.map(key=>actor?.items?.get?.(key)??s.enhancementItems?.find(i=>i.id===key)):s.enhancementItems??[])
  .filter(Boolean).map(r=>r.name.replace(/\s*\(Applied\)\s*$/i,""));
}
const weRuneStatus={Dazhbog:"fire",Devanna:"bleed",Morana:"poison",Stribog:"staggered",Zoria:"freeze"};
function wePrepareHit(item,damage){
 const p=damage.properties;
 const effects=p.effects??=[];
 const add=(statusEffect,percentage)=>effects.push({name:"",statusEffect,percentage});
 const runes=weRunes(item);
 // Some system versions already merge effects when making the attack. Preserve independent rolls.
 const counts=new Map();
 for(const effect of [...(item.system.damageProperties?.effects??[]),...runes.filter(r=>weRuneStatus[r]).map(r=>({statusEffect:weRuneStatus[r],percentage:30}))]){
  if(!effect.statusEffect)continue;
  const key=effect.statusEffect+":"+effect.percentage;
  const n=(counts.get(key)??0)+1;
  counts.set(key,n);
  if(effects.filter(e=>e.statusEffect===effect.statusEffect&&Number(e.percentage)===Number(effect.percentage)).length<n)add(effect.statusEffect,effect.percentage);
 }
 if(runes.includes("Svarog"))p.armorPiercing=true;
 if(runes.includes("Runeword: Shearing"))p.weShearing=true;
 if(item.type!=="spell")return;
 for(const [type,names] of Object.entries(weSchools))if(names.includes(item.name))damage.type=type;
 for(const [status,chance] of weHitConditions[item.name]??[])if(!effects.some(e=>e.statusEffect===status))add(status,chance);
 if(item.name==="Tryferi Gaeaf")p.weFreezeOnWound=true;
 if(item.name==="Anialwch")p.bypassesNaturalArmor=p.bypassesWornArmor=true;
}
const weConditions={
 "Quen":[],"Active Shield":[],"Magic Healing":[],"Blessing of Healing":[],"Yrden":[],
 "Blinding Dust":["blinded"],"Korath’s Breath":["blinded"],"Magic Flare":["blinded"],
 "Vahila’s Smoke":["blinded","suffocation"],"Rhewi":["freeze"],"Cryokinesis":["freeze"],
 "Pyrokinesis":["fire"],"Cloak":["invisible"],"Crystal Stasis":["unconscious"],
 "Web of Lies":["stun"],"Axii":["stun"],"Somne":["stun"],"Geokinesis":["prone","staggered"],
 "Aard":["staggered","prone"],"Aard Sweep":["prone","staggered"],"Cursed Illness":[]
};
function weCast(message){
 if(message.type!=="attack"||message.rolls?.[0]?.options?.fumble)return;
 const itemUuid=message.system?.attack?.itemUuid??message.system?.damage?.itemUuid;
 const item=itemUuid&&globalThis.fromUuidSync?.(itemUuid);
 if(item?.type!=="spell"||item.system.causeDamages)return;
 const name=item.name;
 if(!Object.hasOwn(weConditions,name))return;
 // SpellItem.hbs displays the initial STA before reductions from focus.
 const sta=Number(message.flavor?.match(/<\/b>\s*(\d+)\s*\[/i)?.[1]??item.system.stamina);
 return {total:0,damage:{itemUuid,cast:name,caster:message.system.attacker,sta,properties:{effects:weConditions[name].map(statusEffect=>({statusEffect,percentage:100}))}}};
}
function weStatus(key){
 const name=String(key).trim().toLowerCase().replace(/[\s_-]/g,"");
 return ({bleeding:"bleed",burning:"fire",ignited:"fire",knockdown:"prone",stagger:"staggered",fear:"frightened",
  blinding:"blinded",blind:"blinded",frozen:"freeze",poisoned:"poison",stunned:"stun",suffocating:"suffocation",
  magicalcharms:"charm",magicalcharm:"charm",charms:"charm",magicalscanning:"magicscanning",deafened:"deaf",
  reducedvision:"reducedVision",holdaction:"holdAction"})[name]??name;
}
function weImmune(actor,key){
 if(!key)return false;
 const s=actor.system;
 const list=new Set([...Array.from(s.statusEffectImmunities??[]),...String(s.immunities??"").split(/[,;&\n]/)].map(weStatus));
 const k=weStatus(key);
 return s.damageTypeModification?.[k]?.multiplication===0||list.has(k)||(k==="ice"&&list.has("freeze"))||(k==="freeze"&&list.has("ice"));
}
async function wePercent(actor,chance,label){
 if(chance>=100)return true;
 if(!(chance>0))return false;
 const roll=await new Roll("1d100").evaluate();
 await roll.toMessage({speaker:ChatMessage.getSpeaker({actor}),flavor:label+" · "+chance+"%"});
 return roll.total<=chance;
}
async function weResolve(actor,damage,total,options,applyDamage){
 const props=damage.properties,cast=damage.cast;
 if(cast==="Quen"||cast==="Active Shield"){
  return actor.update({"system.derivedStats.shield.value":damage.sta*(cast==="Quen"?5:10)});
 }
 if(cast==="Magic Healing"||cast==="Blessing of Healing"){
  const hp=actor.system.derivedStats.hp;
  return actor.update({"system.derivedStats.hp.value":Math.min(hp.max,hp.value+3)});
 }
 if(cast==="Yrden"){
  const [effect]=await actor.createEmbeddedDocuments("ActiveEffect",[{
   name:cast,origin:damage.itemUuid,type:"base",transfer:false,duration:{rounds:5},
   changes:["spd","ref"].map(key=>({key:"system.stats."+key+".totalModifiers",mode:2,value:String(-damage.sta),priority:20}))
  }]);
  damage.createdEffect=effect?.id;
  return;
 }
 const stat=props.isNonLethal?"sta":"hp";
 const before=actor.system.derivedStats?.[stat]?.value;
 if(!cast){
  // Suppress the system's fire-and-forget status pass. Resolve it once, after armor and HP.
  const native={...props,effects:[]};
  if(weImmune(actor,"silver"))native.silverDamage="";
  await applyDamage(actor,options,total,{...damage,properties:native},stat,String(total));
 }
 const wounded=actor.system.derivedStats?.[stat]?.value<before;
 if(cast==="Cursed Illness"){
  const statusEffect=({2:"staggered",4:"stun",6:"poison"})[damage.sta];
  props.effects=[{statusEffect,percentage:100}];
 }
 let knock;
 if(cast==="Aard"||cast==="Aard Sweep")knock=await wePercent(actor,damage.sta*10,cast);
 for(const effect of props.effects??[]){
  const status=weStatus(effect.statusEffect);
  if(!status)continue;
  let success=effect.applied;
  effect.applied=false;
  if(weImmune(actor,status)){
   (damage.resisted??=[]).push(status);
   continue;
  }
  if(!cast&&!wounded&&(["bleed","poison","disease"].includes(status)||(status==="freeze"&&props.weFreezeOnWound)))continue;
  if(knock!==undefined)success=(cast==="Aard"&&status==="staggered")||knock;
  if(success==null)success=await wePercent(actor,Number(effect.percentage??100),status);
  if(!success||actor.statuses?.has(status))continue;
  if(CONFIG.statusEffects?.length&&!CONFIG.statusEffects.some(e=>e.id===status))continue;
  await actor.toggleStatusEffect(status,{active:true});
  effect.applied=true;
  effect.statusEffect=status;
 }
}

const weSocketBusy=new Set();
async function weSocket(actor,weapon,rune){
 if(!actor.isOwner||!rune||rune.type!=="enhancement"||!["rune","weapon"].includes(rune.system.type))throw Error("Wybierz runę do broni.");
 if(rune.system.applied||Number(rune.system.quantity)<=0)throw Error("Runa niedostępna.");
 if(rune.parent?.uuid&&rune.parent.uuid!==actor.uuid)throw Error("Przenieś runę do ekwipunku tej postaci.");
 const ids=weapon.system.enhancementItemIds??[],word=rune.name.startsWith("Runeword:");
 if((word&&ids.length)||weRunes(weapon).some(n=>n.startsWith("Runeword:")))throw Error("Słowo runiczne wymaga osobnej broni. Najpierw usuń obecne ulepszenia.");
 const slots=word?(/^Greater/.test(rune.system.description)?3:2):1;
 if(!(Number(weapon.system.enhancements)-ids.length>=slots))throw Error("Wymagane wolne gniazda: "+slots);
 if(weSocketBusy.has(actor.uuid)||!await weConfirm(rune.name+" → "+weapon.name+" · Umieścić w broni?"))return;
 weSocketBusy.add(actor.uuid);
 let created;
 try{
  const updates=[],split=rune.parent?.uuid===actor.uuid&&Number(rune.system.quantity)>1;
  let socket=rune;
  if(split||rune.parent?.uuid!==actor.uuid){
   const data=rune.toObject();delete data._id;
   data.system.quantity=1;data.system.applied=true;data.name+="(Applied)";
   [created]=await actor.createEmbeddedDocuments("Item",[data]);
   socket=created;
   if(split)updates.push({_id:rune.id,"system.quantity":String(Number(rune.system.quantity)-1)});
  }else updates.push({_id:rune.id,name:rune.name+"(Applied)","system.applied":true});
  updates.push({_id:weapon.id,"system.enhancementItemIds":[...ids,socket.id]});
  await actor.updateEmbeddedDocuments("Item",updates);
 }catch(error){
  if(created&&!weapon.system.enhancementItemIds?.includes(created.id))await created.delete();
  throw error;
 }finally{weSocketBusy.delete(actor.uuid)}
}
function weDropRune(event,actor){
 const weapon=actor.items.get(event.target.closest("[data-item-id]")?.dataset.itemId);
 if(weapon?.type!=="weapon")return;
 let data;
 try{data=JSON.parse(event.dataTransfer.getData("text/plain"))}catch{return}
 if(data?.type!=="Item"||!data.uuid)return;
 const pack=/^Compendium\.witcher-expanded\.(enhancements|enchantments)\./.test(data.uuid);
 if(!pack&&globalThis.fromUuidSync?.(data.uuid)?.type!=="enhancement")return;
 event.preventDefault();event.stopImmediatePropagation();
 fromUuid(data.uuid).then(rune=>weSocket(actor,weapon,rune)).catch(error=>ui.notifications.warn(error.message));
}
// The system builds the attack form asynchronously. Bind choices to this one
// invocation, then let its own callback read the selected damage type.
function weAttackFields(options,ctx){
 const view=document.createElement("template");
 view.innerHTML=options.content;
 const root=view.content;
 function addType(select,key){
  if(select.querySelector('option[value="'+key+'"]'))return;
  const label=game.i18n.localize("WITCHER.DamageType."+key);
  element(select,"option",label).value=key;
 }
 if(ctx.burning){
  const select=root.querySelector('select[name="damageType"]');
  if(select)addType(select,"fire");
 }
 if(ctx.charge){
  const row=root.querySelector('[name="customDmg"]')?.closest("tr");
  if(row){
   const extra=document.createElement("tr");
   element(element(extra,"td"),"label","Szarża (m)");
   const field=element(element(extra,"td"),"input");
   Object.assign(field,{type:"number",name:"weCharge",min:"0",max:"999",step:"1",className:"small"});
   field.defaultValue="0";
   row.after(extra);
  }
 }
 if(ctx.water){
  const label=element(root,"label",game.i18n.localize("WITCHER.Dialog.damageType")+" ");
  const select=element(label,"select");
  select.name="damageType";
  for(const key of ["slashing","piercing","bludgeoning"])addType(select,key);
  element(root,"br");
 }
 if(ctx.veles){
  const label=element(root,"label","Veles · Greater Focus (+2) ");
  Object.assign(element(label,"input"),{type:"checkbox",name:"weVeles"});
 }
 const original=options.ok.callback;
 return {...options,content:view.innerHTML,ok:{...options.ok,callback:function(event,button,...args){
  const result=original.call(this,event,button,...args);
  const fields=button.form.elements;
  if(ctx.water)ctx.item.updateSource({"system.damageType":fields.damageType.value});
  if(fields.weVeles?.checked)result.customModifier=Number(result.customModifier||0)+2;
  const meters=Number(fields.weCharge?.value);
  if(Number.isInteger(meters)&&meters>0&&meters<=999)result.customDmg=(result.customDmg||0)+"+"+meters+"d6";
  return result;
 }}};
}
function weInstallAttacks(actor,extend){
 const Dialog=foundry.applications?.api?.DialogV2;
 if(!Dialog)return;
 const pending=new Set();
 for(const method of ["weaponAttack","castSpell"]){
  extend(actor,method,base=>async function(item,...args){
   const spell=method==="castSpell";
   const water=spell&&item.name==="Water Jet";
   // Only the transient copy sees the spell's chosen type. Keep its embedded UUID.
   if(water)item=item.clone({},{keepId:true});
   const ctx={item,water,spell,
    veles:spell&&this.items.some(w=>w.type==="weapon"&&w.system.equipped&&!w.system.isStored&&weRunes(w).includes("Veles")),
    burning:!spell&&weRunes(item).includes("Runeword: Burning"),
    charge:!spell&&weGear(item)?.weapon?.charging};
   pending.add(ctx);
   try{return await base.call(this,item,...args)}finally{pending.delete(ctx)}
  });
 }
 extend(Dialog,"prompt",base=>function(options,...args){
  if(pending.size&&typeof options?.content==="string"&&options.ok?.callback){
   const title=options.window?.title;
   const ctx=Array.from(pending).find(c=>c.spell?
    title===game.i18n.localize("WITCHER.Spell.MagicCost")&&options.content.includes('name="customMod"'):
    title===game.i18n.localize("WITCHER.Dialog.attackWith")+": "+c.item.name&&options.content.includes("weapon_roll_sheet"));
   if(ctx){
    pending.delete(ctx);
    if(ctx.burning||ctx.charge||ctx.water||ctx.veles)options=weAttackFields(options,ctx);
   }
  }
  return base.call(this,options,...args);
 });
}
const weSplitCount=new WeakMap();
function weSplitField(message,html){
 const damage=message.system?.damage;
 if(message.isContentVisible===false||!damage?.properties?.effects?.some(e=>e.id==="weSplitAmmo00001"))return;
 const root=html?.[0]??html;
 const button=root?.querySelector("button.damage");
 if(!button||root.querySelector(".we-split"))return;
 const label=document.createElement("label");
 label.className="we-split";label.textContent="Split · przewaga nad obroną ";
 const select=element(label,"select");
 for(const n of [1,2,3])element(select,"option",n===3?"3+":String(n)).value=String(n);
 button.before(label);
 button.addEventListener("click",()=>weSplitCount.set(message.system.damage,Number(select.value)),true);
}
