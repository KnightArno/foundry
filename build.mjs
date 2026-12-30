import {tables} from './tables.mjs';
import {equipment,weSchools,weHitConditions} from './equipment.mjs';
import {macros} from './macros.mjs';
import {bestiary} from './bestiary.mjs';
import {integrate} from './integrated.mjs';
import {rules,groups} from './rules.mjs';
import fs from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {compilePack} from '@foundryvtt/foundryvtt-cli';
import {ClassicLevel} from 'classic-level';
const raw = fs.readFileSync('sources.json');
const rows = JSON.parse(raw).map(([title,topic,n])=>[title,topic,n+Number(title!=='Lords and Lands')]);
assert(Array.isArray(rows) && rows.length);
fs.mkdirSync('dist',{recursive:true});
const tmp=fs.mkdtempSync('dist/run-');
const out=join(tmp,'witcher-expanded');
const actors=JSON.parse(fs.readFileSync('monsters.json'));
const gearData=equipment(groups,actors);
const books=await integrate(tmp,out,groups,actors,rows);
const seen = new Set();
const documents = rows.map(([name,topic,page],i)=>{
  for(const s of [name,topic]) assert(typeof s==='string' && s.trim() && !/[<>&]/.test(s));
  assert(Number.isSafeInteger(page) && page>0 && !seen.has(name));
  seen.add(name);
  const _id=String(i+1).padStart(16,'0');
  return {_id,_key:'!journal!'+_id,name,pages:[{_id,_key:'!journal.pages!'+_id+'.'+_id,name:topic,type:'text',
    text:{format:1,content:'<p>'+topic+' · '+books.link(name,page)+'</p>'}}]};
});
const path='packs/sources-'+createHash('sha256').update(JSON.stringify(documents)).digest('hex').slice(0,12);
const pack=join(out,path);
for(const doc of documents) fs.writeFileSync(join(tmp,doc._id+'.json'),JSON.stringify(doc));
await compilePack(tmp,pack);
const db=new ClassicLevel(pack,{valueEncoding:'json',createIfMissing:false});
try {
  for(const doc of documents){
    const entry=await db.get(doc._key);
    assert.equal(entry.name,doc.name);
    assert.deepEqual(entry.pages,[doc._id]);
    const page=await db.get('!journal.pages!'+doc._id+'.'+doc._id);
    assert.deepEqual(page.text,doc.pages[0].text);
  }
} finally {await db.close()}

fs.writeFileSync(join(out,'main.mjs'),fs.readFileSync('main.mjs','utf8')+'\nconst lifeTables='+fs.readFileSync('lifepath.json','utf8')+';\n'+fs.readFileSync('lifepath.mjs','utf8')+'\nconst equipmentCatalog='+JSON.stringify(gearData)+';\n'+'const weSchools='+JSON.stringify(weSchools)+',weHitConditions='+JSON.stringify(weHitConditions)+';\n'+fs.readFileSync('combat.mjs','utf8')+'\n'+fs.readFileSync('mechanics.mjs','utf8'));
fs.writeFileSync(join(out,'module.json'),JSON.stringify({
  id:'witcher-expanded',title:'Witcher Expanded',version:'0.15.2',
  url:'https://github.com/KnightArno/foundry',
  manifest:'https://raw.githubusercontent.com/KnightArno/foundry/main/module.json',
  download:'https://raw.githubusercontent.com/KnightArno/foundry/main/witcher-expanded-0.15.2.zip',
  compatibility:{minimum:'11',maximum:'14'},
  relationships:{systems:[{id:process.argv[2] || 'TheWitcherTRPG',type:'system'}]},
  esmodules:['main.mjs'],packs:[...await rules(tmp,out,process.argv[2] || 'TheWitcherTRPG'),await bestiary(tmp,out,process.argv[2] || 'TheWitcherTRPG',actors),...books.packs,...await macros(tmp,out),...await tables(tmp,out),{name:'sources',label:'Indeks źródeł',path,type:'JournalEntry',ownership:{PLAYER:'OBSERVER',ASSISTANT:'OWNER'}}]
},null,2));
console.log(out);
