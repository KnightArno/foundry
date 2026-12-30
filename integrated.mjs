import {prepareCreature} from './bestiary.mjs';
import fs from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {ClassicLevel} from 'classic-level';
import {compilePack} from '@foundryvtt/foundryvtt-cli';
const titles=['Lords and Lands','A Witcher’s Journal','A Book of Tales','A Tome of Chaos','The Witcher TRPG v1.3'];
const names=['lands','journal','tales','chaos','core'];
const hash=x=>createHash('sha256').update(x).digest('hex');
const pageId=(i,n)=>'book'+i+String(n).padStart(11,'0');
const uuid=i=>'Compendium.witcher-expanded.books.JournalEntry.'+pageId(i,1);
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export async function integrate(tmp,out,groups,actors,topics){
 const lore=JSON.parse(fs.readFileSync('lore.json'));
 const index=JSON.parse(fs.readFileSync('english-index.json'));
 const pages=new Map();
 for(const [i,name] of names.entries()){
  const copy=join(tmp,'raw-'+name);
  fs.cpSync('Windows/witcher-library/packs/'+name,copy,{recursive:true});
  const db=new ClassicLevel(copy,{valueEncoding:'json',createIfMissing:false});
  try{
   for await(const [key,d] of db.iterator()){
    if(!key.startsWith('!journal.pages!'))continue;
    const html=d.text.content.match(/<pre[^>]*>([\s\S]*?)<\/pre>/)[1];
    const text=html.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
    const words=text.trim().split(/\s+/);
    const n=Number(d._id.slice(5));
    const k=i+'-'+n;
    if(index.pages[k])assert.equal(words.length,index.pages[k],k);
    pages.set(k,{i,n,words});
   }
  }finally{await db.close()}
 }
 for(const [group,docs] of Object.entries({...groups,bestiary:actors}))for(const doc of docs){
  const [key,fields]=index.records[group][doc.name],p=pages.get(key);
  const links=new Set([key]);
  const s=doc.system;
  const old=s.monsterLore??s.description??'';
  for(const [,i,n] of old.matchAll(/@UUID\[Compendium\.witcher-library\.\w+\.JournalEntry\.book(\d)(\d{11})\]/g)){
   links.add(i+"-"+Number(n));
  }

  for(const [field,tokens]of Object.entries(fields)){
   const value=tokens.map(t=>{if(typeof t!=='number')return t;assert(p.words[t]);return p.words[t]}).join(' ');
   const path=field.split('.'),key=path.pop();
   const dest=path.reduce((o,k)=>o[k],s);
   if(field==='monsterLore'){
    s.notes=[...(s.notes??[]),{title:'Abilities',details:esc(value)}];
    prepareCreature(doc);
    const knowledge=lore[doc.name];
    assert(knowledge,doc.name);
    for(const [name,show] of [['common','showCommonerSuperstition'],['academicKnowledge','showAcademicKnowledge'],['monsterLore','showMonsterLore']]){
     const [dc,...paragraphs]=knowledge[name]??[''];
     s[show]=paragraphs.length>0;
     s[name+'SkillValue']=dc;
     s[name]=paragraphs.map(t=>'<p>'+esc(t)+'</p>').join('');
    }
   }else dest[key]=value;
  }
  doc.flags??={};
  for(const key of links)assert(pages.has(key),key);
  doc.flags['witcher-expanded']={...doc.flags['witcher-expanded'],sourcePages:[...links],
   sources:[...new Set([...links].map(key=>uuid(+key[0])))]};
 }
 for(const [title,,n] of topics)assert(pages.has(titles.indexOf(title)+'-'+n));
 const dir=join(tmp,'volumes');
 fs.mkdirSync(dir);
 fs.mkdirSync(join(out,'books'),{recursive:true});
 const docs=names.map((name,i)=>{
  const file='books/'+name+'.pdf';
  fs.copyFileSync(join('Windows/witcher-expanded',file),join(out,file));
  const _id=pageId(i,1),label=titles[i];
  const doc={_id,_key:'!journal!'+_id,name:label,pages:[{
   _id,_key:'!journal.pages!'+_id+'.'+_id,name:label,type:'pdf',title:{show:false},
   src:'modules/witcher-expanded/'+file
  }]};
  fs.writeFileSync(join(dir,_id+'.json'),JSON.stringify(doc));
  return doc;
 });
 const path='packs/books-'+hash(JSON.stringify(docs)).slice(0,12);
 await compilePack(dir,join(out,path));
 const packs=[{name:'books',label:'Witcher • Podręczniki',path,type:'JournalEntry',ownership:{PLAYER:'OBSERVER',ASSISTANT:'OWNER'}}];
 return {packs,link:(title,n)=>'@UUID['+uuid(titles.indexOf(title))+']{'+title+'} · PDF '+n};
}
