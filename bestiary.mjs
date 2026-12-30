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
const observations={
 Cat:'Cats stalk prey in low light. Their eyes and ears help them pinpoint movement before pouncing.',
 Dog:'A dog follows scent trails even after its quarry has passed out of sight.',
 Bird:'A bird can leave the ground to escape pursuit and land beyond obstacles.',
 Serpent:'A serpent can approach by swimming. Watch both banks when tracking one near water.',
 Horse:'Horses are herd animals. A startled mount can bolt or kick at someone approaching from behind.',
 'War Horse':'A war horse is trained to carry a rider into combat amid noise and sudden movement.',
 Ox:'An ox can use its horns to gore an opponent during a charge.',
 Mule:'A mule is a sure-footed pack animal. Its hind hooves are dangerous at close range.'
};
export function prepareCreature(doc,printed){
 const {rating:[threat,difficulty],size,estimated,loot}=metadata[doc.name];
 const s=doc.system,flags=doc.flags['witcher-expanded'];
 Object.assign(s,{threat,difficulty});
 doc.prototypeToken={...doc.prototypeToken,width:size,height:size};
 if(doc.name==='Marionette Armor'){s.intelligence='Incapable of thought';delete s.organization}
 if(estimated){
  flags.estimatedRating=true;
  s.notes.push({title:'Difficulty / Complexity',details:'Witcher Expanded · ocena proponowana przez moduł.'});
 }
 if(loot!=='—')s.notes.push({title:'Loot',details:loot});
 const dc={easy:8,medium:12,hard:16,exceptional:20}[threat];
 const attacks=doc.items.map(i=>i.name).join(', ');
 const traits=flags.actions.map(a=>a.name).filter(n=>n!=='Feral').join(', ');
 const profile=[s.category,s.environment,s.organization,s.height,s.weight].filter(x=>x&&x!=='Unknown').join(' · ');
 const extra=(level,text)=>[String(level),'Witcher Expanded · proponowany próg i opis',text];
 return {
  common:printed.common??extra(dc,doc.name+' — watch out for '+attacks+'.'),
  academicKnowledge:printed.academicKnowledge??extra(Math.max(dc+3,Number(printed.common?.[0]??0)+2),
   observations[doc.name]??(profile+'. '+(s.senses&&s.senses!=='—'?'Senses — '+s.senses+'.':''))),
  monsterLore:printed.monsterLore??extra(dc+6,[traits&&'Abilities — '+traits,
   'Attacks — '+attacks,'Susceptibilities — '+s.susceptibilities].filter(Boolean).join('. '))
 };
}
