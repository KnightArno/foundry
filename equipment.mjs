export const weSchools={
 fire:["Brand of Fire","Melgar’s Fire","Aenye","Flaming Vortex","Wave of Fire","Breath of Fire","Cleansing Fire","Igni","Fire Stream"],
 electricity:["Alzur’s Thunder","Lightning Storm","Ball Lightning"],
 ice:["Waves of the Naglfar","Tryferi Gaeaf","Merigold’s Hailstorm"]
};
export const weHitConditions={
 "Waves of the Naglfar":[["freeze",100]],"Tryferi Gaeaf":[["freeze",100]],
 "Lightning Storm":[["fire",75]],"Suffocate":[["staggered",100]],
 "Water Jet":[["prone",100]],"Bekker’s Rockslide":[["prone",100]]
};
function availability(group,item){
 const s=item.system;
 const printed=s.avail||s.rarity;
 if(["Everywhere","Common","Poor","Rare","WITCHER"].includes(printed))return [printed,"table"];
 if(group==="weapons"&&item.name.includes("•"))return ["Natural","anatomy"];
}
function relic(item){
 const text=item.system.description.split("@UUID")[0];
 const changes=[];
 for(const [,amount,kind] of text.matchAll(/\+(\d+) (Health Points|Courage|Spell Casting)/g)){
  const key={"Health Points":"derivedStats.hp.totalModifiers",Courage:"skills.will.courage.activeEffectModifiers","Spell Casting":"skills.will.spellcast.activeEffectModifiers"}[kind];
  changes.push({key:"system."+key,mode:2,value:amount,priority:20});
 }
 if(changes.length){
  if(item.effects?.length)item.effects[0].changes.push(...changes);
  else item.effects=[{_id:item.name==="Caroline"?"weCarolineBuff01":"weRavenArmor0001",name:item.name,type:"base",transfer:true,system:{applySelf:false},changes,duration:{}}];
 }
 if(item.type==="armor"){
  item.system.effects=[];
  for(const [label,statusEffect] of [["Bleeding","bleed"],["Poison","poison"],["Fire","fire"]]){
   if(text.includes(label+" Resistance"))item.system.effects.push({name:label+" Resistance",statusEffect});
  }
 }
}
function weapon(item){
 const s=item.system,raw=s.description.split("@UUID")[0].trim();
 const props=s.damageProperties??={};
 props.effects??=[];
 for(const [,name,chance]of raw.matchAll(/(Knock[- ]?Down|Bleed(?:ing)?|Poison|Fire|Freeze|Disease|Stagger)\s*\((\d+)%\)/gi)){
  const statusEffect=({knockdown:"prone",bleeding:"bleed",stagger:"staggered"})[name.toLowerCase().replace(/[- ]/g,"")]??name.toLowerCase();
  if(!props.effects.some(e=>e.statusEffect===statusEffect))props.effects.push({name,statusEffect,percentage:Number(chance)});
 }
 if(/Crushing Force/i.test(raw))props.crushingForce=true;
 if(/Ablating/i.test(raw))props.ablating=true;
 if(/Improved Armor Piercing/i.test(raw))props.improvedArmorPiercing=true;
 else if(/Armor Piercing/i.test(raw))props.armorPiercing=true;
 if(/Non-Lethal/i.test(raw))props.isNonLethal=true;
 if(item.name==="Samum")props.effects.push({name:"Blind · 6 rounds",statusEffect:"blinded",percentage:100});
 if(["Northern Wind","Talgar Winter"].includes(item.name))props.effects.push({name:"Freeze · 8 rounds",statusEffect:"freeze",percentage:100});
 if(item.name==="Explosive"&&s.isAmmo)props.damageToAllLocations=true;
 if(item.name==="Parrying Dagger")s.defenseProperties={parrying:true};
 const reach=/Long Reach|Reach 2m/i.test(raw);
 if(s.range==="N/A")s.range="";
 if(reach&&!s.range)s.range="2m";
 if(!s.isAmmo&&!s.description.startsWith("ATK "))s.applyMeleeBonus=!!s.meleeAttackSkill;
 const stun=raw.match(/\bStun\s*\(?[+−-]?(\d+)/i);
 return {text:raw.replace(/^ATK [^•]+•\s*/,""),reach,stun:item.name==="Samum"?2:stun?Number(stun[1]):null,
  balanced:/Balanced/i.test(raw)?Number(raw.match(/Balanced\s*\(\+(\d+)/i)?.[1]??2):0,
  charging:/Charging/i.test(raw),brawling:/Brawling/i.test(raw)};
}
export function equipment(groups,actors){
 const catalog={};
 function prepare(group,item){
  const flags=(item.flags??={})["witcher-expanded"]??={};
  if(item.type==="spell"){
   const formula={"Water Jet":"4d6","Bekker’s Rockslide":"6d6","Van Adelaide’s Gale":"1d6"}[item.name];
   if(formula)Object.assign(item.system,{causeDamages:true,damage:formula});
   for(const [type,names] of Object.entries(weSchools))if(names.includes(item.name))item.system.damageType=type;
   for(const [statusEffect,percentage] of weHitConditions[item.name]??[]){
    const props=item.system.damageProperties??={};
    const effects=props.effects??=[];
    if(!effects.some(e=>e.statusEffect===statusEffect))effects.push({name:"",statusEffect,percentage});
   }
  }
  if(item.type==="mount")item.system.isCarried=false;
  const result=availability(group,item);
  if(result){
   const [value,source]=result;
   flags.availability={value,source};
   if(item.type==="component")item.system.rarity=value;
   else if(value!=="Natural"&&["alchemical","weapon","armor","valuable","enhancement"].includes(item.type))item.system.avail=value;
  }
  if(group==="relics")relic(item);
  if(item.type==="weapon")flags.weapon=weapon(item);
  if(group!=="monster"&&(flags.weapon||result||group==="ammo"))catalog[item.type+"/"+item.name]={weapon:flags.weapon,availability:flags.availability};
 }
 for(const [group,docs] of Object.entries(groups))for(const item of docs)prepare(group,item);
 for(const actor of actors)for(const item of actor.items)prepare("monster",item);
 return catalog;
}
