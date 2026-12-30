import fs from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {compilePack} from '@foundryvtt/foundryvtt-cli';
import assert from 'node:assert/strict';

const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
const read=name=>JSON.parse(fs.readFileSync(name+'.json'));
function table(name,formula,rows){
 const _id=hash(name),first=parseInt(formula);
 const results=rows.map((text,i)=>{
  assert(text?.trim(),name);
  const id=hash(name+'/'+i);
  return {_id:id,_key:'!tables.results!'+_id+'.'+id,type:'text',name:text.slice(0,70),
   description:text,text,range:[first+i,first+i],weight:1,drawn:false};
 });
 return {_id,_key:'!tables!'+_id,name,formula,replacement:true,displayRoll:true,results};
}
function lootTable(name,loot){
 // Resolve the first quantity on the table roll, with independent inline rolls for the rest.
 const dice=/(\d+d\d+)(?:\/(\d+))?/g;
 const [match,formula,divisor]=dice.exec(loot)??[];
 if(!match)return;
 const [count,sides]=formula.split('d').map(Number);
 const rows=[];
 for(let n=count;n<=count*sides;n++){
  let first=true;
  rows.push(loot.replace(dice,(expression,_,div)=>{
   if(first){first=false;return Math.ceil(n/(divisor||1))}
   return '[['+(div?'ceil('+expression+')':expression)+']]';
  }));
 }
 return table('Łup · '+name,formula,rows);
}
export async function tables(tmp,out){
 const life=read('lifepath');
 const rolls=Object.entries(read('rolls')).map(([name,[key,data]])=>{
  if(Array.isArray(data))return table(name,key,data);
  const rows=life[key][data];
  return table(name,'1d'+rows.length,rows);
 });
 const loot=Object.entries(read('bestiary-data')).map(([name,v])=>lootTable(name,v.loot)).filter(Boolean);
 const packs=[];
 for(const [name,label,docs] of [['rolls','Tabele losowe',rolls],['loot','Łupy',loot]]){
  const dir=join(tmp,name),path='packs/'+name+'-'+hash(JSON.stringify(docs));
  fs.mkdirSync(dir);
  for(const doc of docs)fs.writeFileSync(join(dir,doc._id+'.json'),JSON.stringify(doc));
  await compilePack(dir,join(out,path));
  packs.push({name,label:'Witcher • '+label,path,type:'RollTable',ownership:{PLAYER:name==='loot'?'NONE':'OBSERVER',ASSISTANT:'OWNER'}});
 }
 return packs;
}
