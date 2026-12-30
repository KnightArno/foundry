import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ClassicLevel } from "classic-level";
const dir=process.argv[2];
const manifest=JSON.parse(readFileSync(dir+"/module.json"));
const items=new Map();
let effects=0;
for(const pack of manifest.packs.filter(p=>p.type==="Item")){
 const db=new ClassicLevel(dir+"/"+pack.path,{valueEncoding:"json",createIfMissing:false});
 try {
  const rows=new Map(await db.iterator().all());
  let checked=0;
  for(const [key,d] of rows){
   if(!key.startsWith("!items!"))continue;
   assert.equal(key,"!items!"+d._id);
   assert(d.name && d.system);
   const uuid=`Compendium.${manifest.id}.${pack.name}.Item.${d._id}`;
   assert(!items.has(uuid)); items.set(uuid,d);
   checked++;
   for(const id of d.effects){
    const e=rows.get("!items.effects!"+d._id+"."+id);
    assert(e?.changes.length && e._id===id);
    checked++; effects++;
   }
  }
  assert.equal(checked,rows.size);
 }finally{await db.close()}
}
let recipes=0,links=0;
for(const [uuid,d] of items){
 const s=d.system;
 if(s.associatedDiagramUuid)assert.equal(items.get(s.associatedDiagramUuid)?.system.associatedItemUuid,uuid);
 if(d.type!=="diagrams")continue;
 recipes++;
 assert.equal(items.get(s.associatedItemUuid)?.name,d.name.split(" • upgrade")[0]);
 assert(s.resultQuantity>0);
 if(s.isFormulae){
  assert(s.alchemyDC>0 && Object.keys(s.alchemyComponents).length);
  for(const [substance,q] of Object.entries(s.alchemyComponents)){
   assert(q>0 && [...items.values()].some(i=>i.type==="component" && i.system.substanceType===substance));
  }
 }else{
  assert(s.craftingDC>0 && s.craftingComponents.length);
  const seen=new Set();
  for(const c of s.craftingComponents){
   assert(!seen.has(c.uuid) && Number.isInteger(c.quantity) && c.quantity>0);
   seen.add(c.uuid);
   assert.equal(items.get(c.uuid)?.name,c.name);
   links++;
  }
 }
}
console.log({items:items.size,effects,recipes,links});
assert.equal(items.size,1188);
assert.equal(recipes,239);
assert.equal(effects,14);
const monsters=[];
const bestiary=manifest.packs.find(p=>p.name==="bestiary");
assert.equal(bestiary.type,"Actor");
const actors=new ClassicLevel(dir+"/"+bestiary.path,{valueEncoding:"json",createIfMissing:false});
try{
 const rows=new Map(await actors.iterator().all());
 let count=0,weapons=0,abilities=0;
 for(const [key,a] of rows){
  if(!key.startsWith("!actors!"))continue;
  count++;monsters.push(a);
  assert.equal(a.type,"monster");
  assert(!a.flags[manifest.id].estimatedRating);
  if(a.system.threat||a.system.difficulty){
   assert(["easy","medium","hard","exceptional"].includes(a.system.threat),a.name);
   assert(["simple","complex","difficult"].includes(a.system.difficulty),a.name);
  }
  assert(a.prototypeToken.width===a.prototypeToken.height && a.prototypeToken.width>0);
  if(["Horse","War Horse"].includes(a.name))assert.equal(a.prototypeToken.width,2);
  assert(a.system.derivedStats.hp.value>0 && a.items.length && a.system.stats.ref.max>0,a.name);
  for(const id of a.items){
   const item=rows.get("!actors.items!"+a._id+"."+id);
   assert.equal(item.type,"weapon");
   assert(/^\d+d\d+([+/-]\d+)?$/.test(item.system.damage));
   weapons++;
  }
  for(const action of a.flags[manifest.id].actions){
   assert(action.rolls.every(f=>/^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/.test(f)));
   abilities++;
  }
 }
 console.log({count,weapons,abilities});
 assert.equal(count,78);
 assert.equal(weapons,130);
 assert.equal(count+weapons,rows.size);
}finally{await actors.close()}
assert.equal(monsters.filter(a=>a.system.threat).length,66);
const lore=JSON.parse(readFileSync('lore.json'));
for(const [field,show,count] of [['common','showCommonerSuperstition',66],['academicKnowledge','showAcademicKnowledge',7],['monsterLore','showMonsterLore',57]]){
 let populated=0;
 for(const {system:s,name} of monsters){
  assert.equal(s[show],Boolean(s[field]),name);
  assert(!/@UUID|PDF \d/.test(s[field]),name);
  const dc=s[field+'SkillValue'];
  assert.equal(dc,lore[name][field]?.[0]??"",name);
  if(s[show]){
   assert(s[field].length>65 && /^\d+$/.test(dc),name);
   populated++;
  }else assert.equal(dc,'',name);
 }
 assert.equal(populated,count,field);
}
const arachas=monsters.find(a=>a.name==='Arachas').system;
assert.equal(arachas.commonSkillValue,'15');
assert.match(arachas.common,/Wanderin/);
assert.equal(arachas.monsterLoreSkillValue,'16');
assert.match(arachas.monsterLore,/Arachas are indeed/);
assert.equal(arachas.showAcademicKnowledge,false);
assert.equal(monsters.find(a=>a.name==='Bandit').system.academicKnowledgeSkillValue,'10');
assert.match([...items.values()].find(d=>d.name==='Arming Sword').system.description,/Redanian arming sword/i);
const pages=new Set(), targets=[];
const volumes=['lands','journal','tales','chaos','core'];
for(const pack of manifest.packs.filter(p=>p.type==='JournalEntry')){
 const db=new ClassicLevel(dir+'/'+pack.path,{valueEncoding:'json',createIfMissing:false});
 try{
  for(const [key,d]of await db.iterator().all())if(key.startsWith('!journal!')){
   assert.equal(d.pages.length,1);
   const page=await db.get('!journal.pages!'+d._id+'.'+d.pages[0]);
   pages.add('Compendium.'+manifest.id+'.'+pack.name+'.JournalEntry.'+d._id);
   if(pack.name==='books'){
    const file='books/'+volumes[+d._id[4]]+'.pdf';
    assert.equal(page.type,'pdf');
    assert.equal(page.src,'modules/'+manifest.id+'/'+file);
    assert.equal(readFileSync(dir+'/'+file).subarray(0,5).toString(),'%PDF-');
   }else targets.push(...Array.from(page.text.content.matchAll(/@UUID\[([^\]]+)\]/g),m=>m[1]));
  }
 }finally{await db.close()}
}
assert.equal(pages.size,10);
for(let i=0;i<5;i++)assert(pages.has('Compendium.'+manifest.id+'.books.JournalEntry.book'+i+'00000000001'));
const names=new Set();
for(const d of [...items.values(),...monsters]){
 assert(!JSON.stringify(d).includes('witcher-library'),d.name);
 const sources=d.flags[manifest.id].sources;
 assert(sources?.length,d.name);
 targets.push(...sources);
}
for(const ref of targets)assert(pages.has(ref),ref);
console.log({journals:pages.size,targets:targets.length});
for(const [uuid,d]of items){
 const group=uuid.split('.')[2];
 names.add(group+"/"+d.name);assert(d.system.description?.trim(),d.name);
 assert(!/@UUID|PDF \d/.test(d.system.description),d.name);
 if(d.type==='race'){
  const values=Object.values(d.system.socialStanding);
  assert(values.length===5&&values.every(x=>['equal','hated','tolerated','hatedFeared','toleratedFeared'].includes(x)));
 }
}
let macros=0;
for(const pack of manifest.packs.filter(p=>p.type==="Macro")){
 const db=new ClassicLevel(dir+"/"+pack.path,{valueEncoding:"json",createIfMissing:false});
 try{
  for(const [key,d]of await db.iterator().all()){
   assert.equal(key,"!macros!"+d._id);
   assert.equal(d.type,"script");
   const args=JSON.parse(d.command.split('.api.run(')[1].split(',typeof actor')[0]);
   assert(args.length>=2);
   if(!['ability','attack','creator','unlock'].includes(args[0]))assert(names.has(args[0]+"/"+args[1]));
   new Function('game','actor',d.command);
   macros++;
  }
 }finally{await db.close()}
}
console.log({macros});
assert.equal(macros,1670);
for(const [name,count] of [['rolls',147],['loot',74]]){
 const pack=manifest.packs.find(p=>p.name===name);
 assert.equal(pack.type,'RollTable');
 const db=new ClassicLevel(dir+'/'+pack.path,{valueEncoding:'json',createIfMissing:false});
 try{
  const rows=new Map(await db.iterator().all());
  let checked=0,results=0;
  for(const [key,t] of rows){
   if(!key.startsWith('!tables!'))continue;
   const [dice,sides]=t.formula.split('d').map(Number);
   assert.equal(t.results.length,dice*sides-dice+1,t.name);
   for(const [i,id] of t.results.entries()){
    const r=rows.get('!tables.results!'+t._id+'.'+id);
    assert.deepEqual(r.range,[dice+i,dice+i],t.name);
    assert(r.description.trim()&&r.type==='text',t.name);
    results++;
   }
   checked++;
  }
  assert.equal(checked,count);
  assert.equal(checked+results,rows.size);
  console.log({name,checked,results});
 }finally{await db.close()}
}
