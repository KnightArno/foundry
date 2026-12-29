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
const uuid=(i,n)=>'Compendium.witcher-expanded.'+names[i]+'.JournalEntry.'+pageId(i,n);
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export async function integrate(tmp,out,groups,actors,topics){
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
    pages.set(k,{i,n,words,text,entries:[]});
   }
  }finally{await db.close()}
 }
 for(const [group,docs] of Object.entries({...groups,bestiary:actors}))for(const doc of docs){
  const [key,fields]=index.records[group][doc.name],p=pages.get(key);
  const links=new Set([uuid(p.i,p.n)]);
  const s=doc.system;
  const old=s.monsterLore??s.description??'';
  const original=old.replace(/@UUID\[Compendium\.witcher-library\.\w+\.JournalEntry\.book(\d)(\d{11})\]/g,(_,i,n)=>{
   const target=uuid(+i,+n);
   links.add(target);
   return '@UUID['+target+']';
  });
  const body=[];
  for(const [field,tokens]of Object.entries(fields)){
   const value=tokens.map(t=>{if(typeof t!=='number')return t;assert(p.words[t]);return p.words[t]}).join(' ');
   const path=field.split('.'),key=path.pop();
   const dest=path.reduce((o,k)=>o[k],s);
   dest[key]=field==='monsterLore'?original+'<p>'+esc(value)+'</p>':value;
   if(key==='definition')body.push(dest.skillName+' — '+value);
   if(['description','monsterLore','sideEffect','liftRequirement'].includes(key))body.push(value);
  }
  doc.flags??={};
  doc.flags['witcher-expanded']={...doc.flags['witcher-expanded'],sources:[...links]};
  for(const link of links){
   const ref=link.match(/book(\d)(\d{11})$/);
   const target=pages.get(ref[1]+'-'+Number(ref[2]));
   assert(target,link);
   target.entries.push({name:doc.name,body:target===p?[...new Set(body)]:[],group});
  }
 }
 for(const [title,topic,n] of topics){
  const i=titles.indexOf(title),p=pages.get(i+'-'+n);
  p.entries.push({name:topic,body:[],group:'sources'});
 }
 const packs=[];
 for(const [i,name]of names.entries()){
  const dir=join(tmp,'pages-'+name);
  fs.mkdirSync(dir);
  const docs=[];
  for(const p of pages.values()){
   if(p.i!==i||!p.entries.length)continue;
   const _id=pageId(i,p.n);
   const label=String(p.n).padStart(3,'0')+' · '+p.entries[0].name;
   const content=p.entries.map(e=>'<h3>'+esc(e.name)+' · '+esc(e.group)+'</h3>'+e.body.map(t=>'<p>'+esc(t)+'</p>').join('')).join('')+
    '<hr><h2>'+titles[i]+' · PDF '+p.n+'</h2><pre style="white-space:pre-wrap;overflow:auto">'+esc(p.text)+'</pre>';
   const doc={_id,_key:'!journal!'+_id,name:label,pages:[{_id,_key:'!journal.pages!'+_id+'.'+_id,name:label,type:'text',text:{format:1,content}}]};
   docs.push(doc);
   fs.writeFileSync(join(dir,_id+'.json'),JSON.stringify(doc));
  }
  const path='packs/'+name+'-'+hash(JSON.stringify(docs)).slice(0,12);
  await compilePack(dir,join(out,path));
  packs.push({name,label:'Witcher • '+titles[i],path,type:'JournalEntry',ownership:{PLAYER:'OBSERVER',ASSISTANT:'OWNER'}});
 }
 return {packs,link:(title,n)=>'@UUID['+uuid(titles.indexOf(title),n)+']{'+title+' · PDF '+n+'}'};
}
