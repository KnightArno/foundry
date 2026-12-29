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
assert.equal(items.size,1171);
assert.equal(recipes,239);
assert.equal(effects,12);
