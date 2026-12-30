import fs from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {compilePack} from '@foundryvtt/foundryvtt-cli';
import {ClassicLevel} from 'classic-level';
import assert from 'node:assert/strict';

export async function bestiary(tmp,out,system,actors){
 const data=JSON.stringify(actors);
 const dir=join(tmp,'bestiary');
 fs.mkdirSync(dir);
 const path='packs/bestiary-'+createHash('sha256').update(data).digest('hex').slice(0,12);
 for(const a of actors)fs.writeFileSync(join(dir,a._id+'.json'),JSON.stringify(a));
 await compilePack(dir,join(out,path));
 const db=new ClassicLevel(join(out,path),{valueEncoding:'json',createIfMissing:false});
 try{
  for(const a of actors){
   const doc=await db.get(a._key);
   assert.deepEqual(doc.system,a.system);
   assert.deepEqual(doc.items,a.items.map(x=>x._id));
   for(const w of a.items)assert.deepEqual((await db.get(w._key)).system,w.system);
  }
 }finally{await db.close()}
 return {name:'bestiary',label:'Witcher Expanded • Bestiariusz',path,type:'Actor',system,ownership:{PLAYER:'NONE',ASSISTANT:'OWNER'}};
}

const metadata=JSON.parse(fs.readFileSync('bestiary-data.json'));
export function prepareCreature(doc){
 const {rating,printedRating,size,loot}=metadata[doc.name];
 const s=doc.system;
 if(rating)[s.threat,s.difficulty]=rating;
 if(printedRating)s.notes.push({title:'Difficulty / Complexity',details:printedRating});
 doc.prototypeToken={...doc.prototypeToken,width:size,height:size};
 if(doc.name==='Marionette Armor'){s.intelligence='Incapable of thought';delete s.organization}
 if(loot!=='—')s.notes.push({title:'Loot',details:loot});
}
