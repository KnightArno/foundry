import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {compilePack} from '@foundryvtt/foundryvtt-cli';
import {groups} from './rules.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
export async function macros(tmp,out){
 const packs=[];
 const sets={};
 function add(group,title,...args){
  const _id=hash(JSON.stringify([group,...args])).slice(0,16);
  const command='return game.modules.get("witcher-expanded").api.run('+JSON.stringify(args)+',typeof actor==="undefined"?null:actor);';
  (sets[group]??=[]).push({_id,_key:'!macros!'+_id,name:title,command,type:'script',scope:'global',img:'icons/svg/book.svg'});
 }
 add('creator','Kreator postaci','creator','start');
 add('creator','MG • Odblokuj kompendia','unlock','packs');
 for(const [g,list] of Object.entries(groups))for(const x of list){
  if(g==='professions'){
   for(const path of ['definingSkill',...['1','2','3'].flatMap(i=>['1','2','3'].map(j=>'skillPath'+i+'.skill'+j))]){
    const skill=path.split('.').reduce((s,k)=>s[k],x.system);
    add('careers',x.name+' • '+skill.skillName,g,x.name,path);
   }
   continue;
  }
  const group=['spell','ritual','hex'].includes(x.type)?'casting':x.type==='diagrams'?'production':x.type==='component'?'gathering':'equipment';
  add(group,x.name,g,x.name);
 }
 for(const a of JSON.parse(fs.readFileSync('monsters.json'))){
  for(const w of a.items)add('attacks',a.name+' • '+w.name,'attack',a.name,w.name);
  for(const [idx,action]of a.flags['witcher-expanded'].actions.entries())add('abilities',a.name+' • '+action.name,'ability',a.name,idx);
 }
 for(const [name,docs]of Object.entries(sets)){
  const dir=join(tmp,name);
  fs.mkdirSync(dir);
  const path='packs/'+name+'-'+hash(JSON.stringify(docs)).slice(0,12);
  for(const d of docs)fs.writeFileSync(join(dir,d._id+'.json'),JSON.stringify(d));
  await compilePack(dir,join(out,path));
  packs.push({name,path,label:'Witcher • Makra • '+({creator:'Kreator postaci',careers:'Profesje',casting:'Magia',production:'Wytwarzanie',equipment:'Przedmioty i rasy',gathering:'Składniki',attacks:'Ataki MG',abilities:'Zdolności MG'})[name],type:'Macro',ownership:{PLAYER:['abilities','attacks'].includes(name)?'NONE':'OBSERVER',ASSISTANT:'OWNER'}});
 }
 return packs;
}
