import fs from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {compilePack} from '@foundryvtt/foundryvtt-cli';
import {ClassicLevel} from 'classic-level';
import assert from 'node:assert/strict';

export async function bestiary(tmp,out,system){
 const data=fs.readFileSync('monsters.json');
 const actors=JSON.parse(data);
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
