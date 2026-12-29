import fs from 'node:fs';
import assert from 'node:assert/strict';
import {ClassicLevel} from 'classic-level';
const base=process.argv[2];
const manifest=JSON.parse(fs.readFileSync(base+'/module.json'));
const counts={spells:123,invocations:61,signs:12,gifts:14,rituals:34,hexes:12};
const seen=new Map();
for(const [group,count] of Object.entries(counts)){
 const pack=manifest.packs.find(p=>p.name===group);
 assert.equal(pack.type,'Item');
 assert.equal(pack.system,'TheWitcherTRPG');
 const db=new ClassicLevel(base+'/'+pack.path,{valueEncoding:'json',createIfMissing:false});
 try{
  const entries=await db.iterator().all();
  assert.equal(entries.length,count);
  for(const [key,item] of entries){
   assert.equal(key,'!items!'+item._id);
   assert.equal(item.type,group==='hexes'?'hex':group==='rituals'?'ritual':'spell');
   const s=item.system;
   assert(!seen.has(item.name));seen.set(item.name,s);
   assert(Number.isInteger(s.stamina)&&s.stamina>=0);
   assert(s.effect&&s.sourcebook);
   if(item.type==='spell'){
    assert.equal(s.class,({spells:'Spells',invocations:'Invocations',gifts:'MagicalGift',signs:'Witcher'})[group]);
    assert.equal(s.spellAttackSkill,'spellcast');
    assert(s.level);
    if(s.causeDamages)assert.match(s.damage,/^\d+d\d+(\/STA)?$/);
   }
   if(item.type==='ritual')assert(s.components&&s.preparationTime&&s.difficultyCheck);
   if(item.type==='hex')assert(['Low','Medium','High'].includes(s.danger));
  }
 }finally{await db.close()}
}
assert.equal(seen.get('Igni').damage,'1d6/STA');
assert.equal(seen.get('Igni').damageProperties.effects[0].percentage,50);
assert.equal(seen.get('Quen').shield,'5/STA');
assert.equal(seen.get('Active Shield').shield,'10/STA');
assert.equal(seen.get('Akhan Daal').stamina,12);
assert.equal(seen.get('Aenye').damage,'4d6');
console.log('Verified',seen.size,'magic items');
