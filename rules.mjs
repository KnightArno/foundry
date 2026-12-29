import {createHash} from 'node:crypto';
import {join} from 'node:path';
import fs from 'node:fs';
import {compilePack} from '@foundryvtt/foundryvtt-cli';
import {ClassicLevel} from 'classic-level';
import assert from 'node:assert/strict';

const avail={E:'Everywhere',C:'Common',P:'Poor',R:'Rare'};
const weapons=[
 ['Iron Long Sword',0,'E','2d6+2',10,2,'L',0,1.5,160],
 ['Arming Sword',0,'C','2d6+4',15,1,'L',0,2.5,270],
 ['Gleddyf',0,'C','3d6+2',5,2,'L',0,3,285],
 ['Hunter’s Falchion',0,'C','3d6',15,1,'L',0,2,325],
 ['Krigsverd',2,'C','4d6+4',10,1,'L',0,2,570],
 ['Esboda',1,'P','5d6',10,1,'NA',1,1.5,650],
 ['Kord',0,'R','5d6',15,1,'NA',1,1.5,725,'Bleeding 25%'],
 ['Vicovarian Blade',0,'R','5d6+4',15,2,'NA',1,1.5,955,'Balanced'],
 ['Torrwr',0,'R','6d6',15,2,'NA',2,2,1075,'Bleeding 50%'],
 ['Dagger',0,'E','1d6+2',10,1,'S',0,.5,50],
 ['Stiletto',2,'C','1d6',5,1,'T',1,.5,275,'Concealment'],
 ['Poniard',1,'P','2d6+2',10,1,'S',0,1,350,'Bleeding 25%'],
 ['Jambiya',2,'R','2d6',10,1,'S',1,.5,440]
].map(([name,accuracy,a,damage,reliable,hands,conceal,enhancements,weight,cost,special],i)=>({
 name,type:'weapon',system:{sourcebook:'Core v1.3, p. 73',quantity:'1',accuracy,avail:avail[a],damage,reliable,maxReliability:reliable,
 hands:hands===2?'both':'right',conceal,enhancements,weight,cost,equipped:false,
 attackOptions:['melee'],meleeAttackSkill:i<9?'swordsmanship':'smallblades',
 type:{text:'S/P',slashing:true,piercing:true},description:special?special+' (rozlicz ręcznie).':''}
}));
const armor=[];
function add(location,parts,rows){
 for(const [name,sp,a,enhancements,encumb,weight,cost] of rows){
  const system={location,quantity:'1',type:sp<10?'Light':sp<20?'Medium':'Heavy',avail:avail[a],enhancements,encumb,weight,cost,
    sourcebook:'Core v1.3, p. '+(location==='Leg'?80:79),equipped:false,
    description:location==='Head'&&sp>=16?'Restricted Vision (rozlicz ręcznie).':''};
  for(const part of parts)system[part+'Stopping']=system[part+'MaxStopping']=sp;
  armor.push({name,type:'armor',system});
 }
}
add('Head',['head'],[
 ['Verden Archer’s Hood',3,'C',1,0,.5,100],['Double Woven Hood',5,'P',1,0,1,175],['Spectacled Helm',8,'C',0,0,1,200],
 ['Chain Coif',12,'E',0,0,1.5,250],['Armored Hood',14,'C',0,0,2,350],['Temerian Armet',16,'P',1,0,1.5,475],
 ['Great Helm',20,'R',1,0,3.5,575],['Skellige Helm',25,'P',1,0,3.5,700],['Nilfgaardian Helm',30,'R',2,0,3,800]]);
add('Torso',['torso','leftArm','rightArm'],[
 ['Gambeson',3,'E',0,0,1,100],['Aedirnian Gambeson',5,'P',1,0,1.5,175],['Double Woven Gambeson',8,'P',1,0,2.5,250],
 ['Brigandine',12,'C',0,1,7,300],['Redanian Halberdier’s Armor',14,'P',1,1,8.5,400],['Lyrian Leather Jacket',16,'R',1,1,6.5,525],
 ['Plate Armor',20,'R',1,2,14,625],['Hindarsfjall Heavy Armor',25,'R',3,2,15,750],['Nilfgaardian Plate Armor',30,'R',2,2,12,850]]);
add('Leg',['leftLeg','rightLeg'],[
 ['Cavalry Trousers',3,'C',0,0,.5,75],['Padded Trousers',5,'C',1,0,1,125],['Double Woven Trousers',8,'P',0,0,1.5,225],
 ['Armored Trousers',12,'E',0,0,3.5,250],['Lyrian Leather Trousers',16,'R',1,0,3.5,525],['Plate Greaves',20,'R',1,1,7.5,625]]);
const trees=[
 ['Bard','Busking:emp','Charmer|Return Act:emp|Raise A Crowd:emp|Good Friend:emp','Informant|Fade:int|Spread the Word:int|Acclimatize:int','Manipulator|Poison The Well:emp|Needling:emp|Et Tu Brute:emp'],
 ['Craftsman','Patch Job:cra','Forge Master|Extensive Catalogue:int|Journeyman:cra|Master Crafting:cra','Alchemist|Mental Pharmacy:int|Double Dose:cra|Adaptation:cra','Improviser|Augmentation:cra|Silver Coating:cra|Pinpoint:cra'],
 ['Criminal','Practiced Paranoia:int','Thief|Case The Area:int|Mental Key:int|Go To Ground:int','Gang Boss|Weak Spot:emp|Marked Man:will|Rally:will','Assassin|Careful Aim:dex|Eye Gouge:dex|Assassin’s Strike:dex'],
 ['Doctor','Healing Hands:cra','Surgeon|Diagnose:int|Analysis:int|Effective Surgery:cra','Herbalist|Healing Tent:cra|Improvisation:int|Herbal Remedy:cra','Anatomist|Bleeding Wound:int|Practical Carnage:int|Crippling Wound:int'],
 ['Mage','Magical Training:int','Politician|Scheming:int|Grape Vine:int|Assets:int','Scientist|Reverse Engineer:int|Distillation:cra|Mutate:int','Arch Mage|In Touch|Immutable:will|Expanded Magic:will'],
 ['Man at Arms','Tough As Nails:body','Marksman|Extreme Range:dex|Twin Shot:dex|Pin Point Aim:dex','Bounty Hunter|Bloodhound:int|Booby Trap:cra|Tactical Awareness:int','Reaver|Fury:will|Zweihand:body|Shrug It Off:body'],
 ['Merchant','Well Traveled:int','Broker|Options:int|Hard Bargain:emp|Promise:emp','Contact|Rookery:emp|Insider:int|Treasure Map:int','Havekar|Well Connected:will|Fence:int|Warrior’s Debt:emp'],
 ['Priest','Initiate of the Gods:emp','Preacher|Divine Power|Divine Authority:emp|Precognition:will','Druid|Nature Attunement|Read Nature:int|Animal Compact:will','Fanatic|Blood Rituals:will|Fervor:emp|Word of God:emp'],
 ['Witcher','Witcher Training:int','Spellsword|Meditation|Magical Source|Heliotrope:will','Mutant|Iron Stomach|Frenzy|Transmutation:body','Slayer|Parry Arrows:dex|Quick Strike:ref|Whirl:ref'],
 ['Noble','Notoriety','Dilettante|Dabble|Expert Guise:emp|Host:emp','Leader|Command:will|Servants|Estate','Knight|Resolute|Chevalier:emp|Armored Buffer:ref']
];
function skill(raw){
 const [skillName,stat='none']=raw.split(':');
 return {skillName,stat,level:0};
}
const professions=trees.map(([name,def,...paths],i)=>{
 const system={sourcebook:i===9?'Lords and Lands, p. 11':'Core v1.3, p. '+(62+i),definingSkill:skill(def)};
 paths.forEach((path,j)=>{
  const [title,a,b,c]=path.split('|');
  system['skillPath'+(j+1)]={pathName:'The '+title,skill1:skill(a),skill2:skill(b),skill3:skill(c)};
 });
 return {name,type:'profession',system};
});
professions.push(...JSON.parse(fs.readFileSync('extra-professions.json')));
const magic=JSON.parse(fs.readFileSync('magic.json','utf8'));
const items=JSON.parse(fs.readFileSync('items.json'));
items.trophies=JSON.parse(fs.readFileSync('trophies.json'));
const codes={E:'equal',T:'tolerated',H:'hated',F:'hatedFeared',B:'toleratedFeared'};
const standings={Witcher:'FFTTT',Elf:'HEEEE',Dwarf:'TEEEE',Human:'EEEHT',Halfling:'TEEEE',Gnome:'TEEEE',Vran:'FBFHT',Werebbub:'TTTTE'};
for(const r of items.races){
 if(r.name==="Dwarf")r.effects[0].changes.push({key:"system.coreStats.enc.totalModifiers",mode:2,value:"25",priority:20});
 r.system.socialStanding=Object.fromEntries(['north','nilfgaard','skellige','dolBlathanna','mahakam'].map((k,i)=>[k,codes[standings[r.name][i]]]));
}
export const groups={...items,professions,...magic};
const uuid=(group,name)=>'Compendium.witcher-expanded.'+group+'.Item.'+createHash('sha256').update(group+name).digest('hex').slice(0,16);
const byId=new Map(Object.entries(groups).flatMap(([g,rows])=>rows.map(x=>[uuid(g,x.name),x])));
for(const group of ['diagrams','formulae'])for(const x of groups[group]){
 const s=x.system, result=byId.get(s.associatedItemUuid);
 assert(result && result.name===x.name.split(' • upgrade')[0],x.name);
 assert(s.resultQuantity>0 && (s.alchemyDC||s.craftingDC)>0);
 if(group==='formulae')assert(Object.values(s.alchemyComponents).some(n=>n>0));
 else assert(s.craftingComponents.length && s.craftingComponents.every(c=>c.quantity>0 && byId.get(c.uuid)?.name===c.name),x.name);
 if(['weapon','armor'].includes(result.type))result.system.associatedDiagramUuid??=uuid(group,x.name);
}
export async function rules(tmp,out,system){
 const packs=[];
 for(const [name,label] of [['weapons','Broń'],['armor','Pancerze'],['professions','Profesje'],['spells','Zaklęcia'],['invocations','Inwokacje'],['signs','Znaki'],['rituals','Rytuały'],['hexes','Klątwy'],['gifts','Dary magiczne'],["ammo", "Amunicja"], ["relics", "Relikty"], ["enhancements", "Ulepszenia i runy"], ["enchantments", "Zaklinanie"], ["transport", "Transport"], ["gear", "Ekwipunek"], ["artifacts", "Artefakty"], ["trophies", "Trofea"], ["components", "Składniki"], ["mutagens", "Mutageny"], ["alchemy", "Alchemia"], ["explosives", "Bomby i pułapki"], ["diagrams", "Schematy"], ["formulae", "Receptury"], ["services", "Usługi"],["races","Rasy"]]){
  const dir=join(tmp,name);
  fs.mkdirSync(dir);
  const docs=groups[name].map(row=>{
   const _id=createHash('sha256').update(name+row.name).digest('hex').slice(0,16);
   return {...row,_id,_key:'!items!'+_id,effects:(row.effects??[]).map(e=>({...e,_key:'!items.effects!'+_id+'.'+e._id}))};
  });
  const path='packs/'+name+'-'+createHash('sha256').update(JSON.stringify(docs)).digest('hex').slice(0,12);
  for(const doc of docs)fs.writeFileSync(join(dir,doc._id+'.json'),JSON.stringify(doc));
  await compilePack(dir,join(out,path));
  const db=new ClassicLevel(join(out,path),{valueEncoding:'json',createIfMissing:false});
  try{
   assert.equal((await db.keys().all()).length,docs.length+docs.reduce((sum,d)=>sum+d.effects.length,0));
   for(const doc of docs)assert.deepEqual((await db.get(doc._key)).system,doc.system);
  }finally{await db.close()}
  packs.push({name,label:'Witcher Expanded • '+label,type:'Item',system,path,ownership:{PLAYER:'OBSERVER',ASSISTANT:'OWNER'}});
 }
 return packs;
}
