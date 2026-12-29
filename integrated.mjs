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
    pages.set(k,{i,n,words,text,entries:[]});
   }
  }finally{await db.close()}
 }
 for(const [group,docs] of Object.entries({...groups,bestiary:actors}))for(const doc of docs){
  const [key,fields]=index.records[group][doc.name],p=pages.get(key);
  const links=new Set([uuid(p.i,p.n)]);
  const s=doc.system;
  const old=s.monsterLore??s.description??'';
  for(const [,i,n] of old.matchAll(/@UUID\[Compendium\.witcher-library\.\w+\.JournalEntry\.book(\d)(\d{11})\]/g)){
   links.add(uuid(+i,+n));
  }

  for(const [field,tokens]of Object.entries(fields)){
   const value=tokens.map(t=>{if(typeof t!=='number')return t;assert(p.words[t]);return p.words[t]}).join(' ');
   const path=field.split('.'),key=path.pop();
   const dest=path.reduce((o,k)=>o[k],s);
   if(field==='monsterLore'){
    s.notes=[...(s.notes??[]),{title:'Abilities',details:esc(value)}];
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
  doc.flags['witcher-expanded']={...doc.flags['witcher-expanded'],sources:[...links]};
  for(const link of links){
   const ref=link.match(/book(\d)(\d{11})$/);
   const target=pages.get(ref[1]+'-'+Number(ref[2]));
   assert(target,link);
   target.entries.push({name:doc.name,group});
  }
 }
 for(const [title,topic,n] of topics){
  const i=titles.indexOf(title),p=pages.get(i+'-'+n);
  p.entries.push({name:topic,group:'sources'});
 }
 const packs=[];
 for(const [i,name]of names.entries()){
  const dir=join(tmp,'pages-'+name);
  fs.mkdirSync(dir);
  const docs=[];
  const count=[16,160,178,218,337][i];
  const images=join(out,'pages',String(i));
  fs.mkdirSync(images,{recursive:true});
  for(const p of pages.values()){
   if(p.i!==i)continue;
   const _id=pageId(i,p.n);
   const filename=p.n+'.jpg';
   fs.copyFileSync(join('Windows/witcher-expanded/pages',String(i),filename),join(images,filename));
   const heading=p.text.split('\n').map(s=>s.trim()).find(s=>/[a-z]{3}/i.test(s));
   const label=String(p.n).padStart(3,'0')+' · '+(p.entries[0]?.name||heading?.slice(0,65)||titles[i]);
   const nav=[p.n-1,p.n+1].filter(n=>n>=1&&n<=count).map(n=>
    '@UUID['+uuid(i,n)+']{'+(n<p.n?'← '+n:n+' →')+'}').join(' · ');
   const content='<p>'+titles[i]+' · '+p.n+' / '+count+'　'+nav+'</p>'+
    '<img loading="lazy" style="width:100%;height:auto" src="modules/witcher-expanded/pages/'+i+'/'+filename+'" alt="'+titles[i]+' '+p.n+'">'+
    (p.text.trim()?'<hr><pre style="white-space:pre-wrap;overflow:auto">'+esc(p.text)+'</pre>':'');
   const doc={_id,_key:'!journal!'+_id,name:label,pages:[{_id,_key:'!journal.pages!'+_id+'.'+_id,name:label,type:'text',text:{format:1,content}}]};
   docs.push(doc);
   fs.writeFileSync(join(dir,_id+'.json'),JSON.stringify(doc));
  }
  assert.equal(docs.length,count,name);
  const path='packs/'+name+'-'+hash(JSON.stringify(docs)).slice(0,12);
  await compilePack(dir,join(out,path));
  packs.push({name,label:'Witcher • '+titles[i],path,type:'JournalEntry',ownership:{PLAYER:'OBSERVER',ASSISTANT:'OWNER'}});
 }
 return {packs,link:(title,n)=>'@UUID['+uuid(titles.indexOf(title),n)+']{'+title+' · PDF '+n+'}'};
}
