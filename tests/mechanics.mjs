import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ClassicLevel} from "classic-level";
const dir=process.argv[2],manifest=JSON.parse(readFileSync(dir+"/module.json"));
const docs=new Map();
for(const pack of manifest.packs.filter(p=>p.type==="Item")){
 const db=new ClassicLevel(dir+"/"+pack.path,{valueEncoding:"json",createIfMissing:false});
 try{
  for await(const [key,d]of db.iterator())if(key.startsWith("!items!"))docs.set(pack.name+"/"+d.name,d);
 }finally{await db.close()}
}
const get=(name,group="weapons")=>docs.get(group+"/"+name);
const flags=d=>d.flags[manifest.id];
for(const d of docs.values()){
 const source=flags(d).availability?.source;
 assert(!source||["table","anatomy"].includes(source),d.name);
}
assert.equal(get("Arming Sword").system.avail,"Common");
assert.equal(get("Bedroll","gear").system.avail??"","");
assert.equal(get("Swallow","alchemy").system.avail??"","");
assert(get("Flamberge").system.damageProperties.ablating);
assert(get("Parrying Dagger").system.defenseProperties.parrying);
assert.equal(get("Spear").system.applyMeleeBonus,true);
assert.equal(get("Viroledan Blade").system.damageProperties.effects.length,2);
assert.equal(get("Elven Zefar").system.damageProperties.improvedArmorPiercing,true);
const game={system:{id:"TheWitcherTRPG",version:"13.0.1"},user:{targets:new Set()}};
class Actor{
 constructor(){this.items=[];this.isOwner=true;this.type="character";this.uuid="Actor.A";this.system={coreStats:{stun:{current:8}},focus1:{value:0,name:""}};this.statuses=new Set()}
 addSkillModifiers(){return "+2"}
 getLocationArmor(){return {totalSP:5,displaySP:"5",armorSet:{}}}
 prepareDerivedData(){
  this.carried=this.items.reduce((sum,{system:s})=>sum+(s.isCarried&&!s.isStored?s.weight*s.quantity+(s.storedWeight??0):0),0);
 }
 applySpDamage(){return 1}
 handleAttackLocation(){return "location"}
 handleDefenseResults(){}
 toggleStatusEffect(status,options){assert(options.active);this.statuses.add(status)}
}
const rolls=[];
class Weapon{async update(delta){await new Promise(resolve=>setTimeout(resolve,5));Object.assign(this.system,delta)}rollDamage(d){rolls.push(d);return d.formula}}
class Message{getFlag(){return this.damage}}
let die=6;
class Roll{async evaluate(){this.total=die;return this}async toMessage(){}}
const CONFIG={Actor:{documentClass:Actor},Item:{documentClass:Weapon},ChatMessage:{documentClass:Message}};
globalThis.fromUuidSync=uuid=>get(uuid);
const code=readFileSync(dir+"/main.mjs","utf8");
const {installMechanics,stunOnHit,weApply,weReverse,weIndex}=new Function("Hooks","CONFIG","game","foundry","Roll","ChatMessage","prompt",code+";return {installMechanics,stunOnHit,weApply,weReverse,weIndex}")({once(){},on(){}},CONFIG,game,{utils:{deepClone:structuredClone}},Roll,{getSpeaker:()=>({})},()=>"4");
installMechanics();
const actor=new Actor();
actor.items=[get("Human","races")];
const human={actor:{uuid:"Actor.B",items:[get("Human","races")]}};
const elf={actor:{uuid:"Actor.C",items:[get("Elf","races")]}};
for(const skill of ["persuasion","seduction","charisma"]){
 for(const targets of [[],[elf],[human,elf],[human]]){
  game.user.targets=new Set(targets);
  assert.equal(actor.addSkillModifiers(skill),targets.length===1&&targets[0]===human?"+2 +1[Trustworthy]":"+2");
 }
}
assert.equal(actor.addSkillModifiers("deceit"),"+2");
for(const [race,sp]of [["Dwarf",2],["Vran",4],["Human",0]]){
 actor.items=[get(race,"races")];
 assert.equal(actor.getLocationArmor({},{}).totalSP,5+sp);
 assert.equal(actor.getLocationArmor({},{bypassesNaturalArmor:true}).totalSP,5);
}
const horse=structuredClone(get("Horse","transport"));
assert.equal(horse.system.isCarried,false);
assert.equal(horse.system.weight,100);
horse.system.isCarried=true;
actor.items=[horse,{type:"valuable",system:{weight:1.5,quantity:2,isCarried:true,storedWeight:0.5}}];
actor.prepareDerivedData();
assert.equal(actor.carried,3.5);
assert.equal(horse.system.weight,100);
const staff=structuredClone(get("Iron Staff"));staff.system.equipped=true;actor.items=[staff];actor.prepareDerivedData();
assert.equal(actor.system.focus1.value,2);
function attack(weapon,ammo){
 const d={itemUuid:weapon,ammunition:get(ammo,"ammo"),properties:structuredClone(get(weapon).system.damageProperties),crit:{critLocationModifier:0,critEffectModifier:0}};
 for(let i=0;i<2;i++)actor.handleAttackLocation("head",d);
 return d;
}
assert.equal(attack("Long Bow","Bodkin").properties.armorPiercing,true);
assert(!attack("Long Bow","Bodkin").properties.improvedArmorPiercing);
assert(attack("Long Bow","Dwarven Impact").properties.ablating);
assert(attack("Long Bow","Blunt").properties.isNonLethal);
assert.equal(attack("Long Bow","Explosive").formula,"4d6");
assert.deepEqual(attack("Meteorite Sword").crit,{critLocationModifier:2,critEffectModifier:1});
const shoot=Object.assign(new Weapon(),get("Long Bow"));
await shoot.rollDamage(attack("Long Bow","Split"));
assert.equal(rolls.length,3);
const lance=Object.assign(new Weapon(),get("War Lance"));
assert.equal(lance.rollDamage({...attack("War Lance"),formula:"2d6"}),"(2d6)+4d6");
const message=new Message();
message.damage=attack("Viroledan Blade");
for(const e of message.damage.properties.effects)e.applied=true;
const blocked=message.getFlag(game.system.id,"damage");
assert(blocked.properties.effects.every(e=>!e.applied));
const penetrating=message.getFlag(game.system.id,"damage");
actor.system.statusEffectImmunities=["poison"];
await actor.applySpDamage({},penetrating.properties);
assert.deepEqual(penetrating.properties.effects.filter(e=>e.applied).map(e=>e.statusEffect),["bleed"]);
assert(message.damage.properties.effects.every(e=>e.applied));
assert(blocked.properties.effects.every(e=>!e.applied));
const hit={itemUuid:"Highland Mauler",location:{name:"leftArm"}};
await stunOnHit(actor,hit);assert(!actor.statuses.size);
hit.location.name="head";
die=5;await stunOnHit(actor,hit);assert(!actor.statuses.size);
die=6;await stunOnHit(actor,hit);assert(actor.statuses.has("stun"));
console.log("Verified combat, race and availability against",docs.size,"items");
const victim=new Actor();
let applied=[],calls=[];
victim.getFlag=()=>applied;
victim.setFlag=async(s,k,v)=>{applied=v};
const load=async()=>({applyDamage:async(...args)=>calls.push(args)});
const card=Object.assign(new Message(),{id:"attack",rolls:[{total:18}],damage:{type:"slashing",properties:{},location:{locationFormula:1}}});
game.user.targets.clear();
await assert.rejects(weApply(card,load),/jeden/);
game.user.targets.add({actor:victim});
victim.isOwner=false;
await assert.rejects(weApply(card,load),/właściciel/);
victim.isOwner=true;
victim.system.resistantNonSilver=true;
CONFIG.WITCHER={damageTypes:[{value:"slashing"}]};
const job=weApply(card,load);
await assert.rejects(weApply(card,load),/Trwa/);
await job;
await assert.rejects(weApply(card,load),/już/);
assert.equal(calls.length,1);
assert.equal(calls[0][1].resistNonSilver,true);
assert.equal(calls[0][2],18);
assert.equal(calls[0][4],"hp");
card.id="nonlethal";card.damage.properties.isNonLethal=true;
await weApply(card,load);
assert.equal(calls[1][4],"sta");

// Reverse uses the actual loss, including asynchronous armor wear, and the original actor.
const armor=Object.assign(new Weapon(),{id:"mail",type:"armor",system:{torsoStopping:8},parent:victim});
victim.items=[armor];
victim.system.derivedStats={hp:{value:40},shield:{value:4}};
victim.system.armorUpper=2;
victim.effects=new Map();
victim.updateEmbeddedDocuments=async(type,[change])=>{
 assert.equal(change._id,"mail");
 armor.system.torsoStopping=change["system.torsoStopping"];
};
victim.update=async changes=>{
 for(const [path,value]of Object.entries(changes)){
  if(path==="flags.witcher-expanded.appliedDamage"){applied=value;continue}
  const keys=path.split("."),last=keys.pop();
  keys.reduce((obj,k)=>obj[k],victim)[last]=value;
 }
};
card.id="undo";card.damage.properties.isNonLethal=false;
await weApply(card,async()=>({applyDamage:async a=>{
 a.system.derivedStats.hp.value=34;
 a.system.derivedStats.shield.value=0;
 a.system.armorUpper=1;
 armor.update({torsoStopping:7});
}}));
weIndex(victim);
game.user.targets.clear();
victim.system.derivedStats.hp.value=29;
await assert.rejects(weReverse("undo"),/zmienił/);
assert.equal(armor.system.torsoStopping,7);
victim.system.derivedStats.hp.value=34;
await weReverse("undo");
assert.equal(victim.system.derivedStats.hp.value,40);
assert.equal(victim.system.derivedStats.shield.value,4);
assert.equal(victim.system.armorUpper,2);
assert.equal(armor.system.torsoStopping,8);
assert(!applied.some(r=>r.messageId==="undo"));
await assert.rejects(weReverse("undo"));
console.log("Verified damage reversal and stale-state protection");
