import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
const code=readFileSync(join(process.argv[2],"main.mjs"),"utf8");
const {generateLife,lifeTables}=new Function("Hooks",code+";return {generateLife,lifeTables}")({once(){}});
const base={mode:"core",region:"north",race:"Human",age:39,academy:0,risks:{},manual:false,extra:[]};
const forced=(options,n,cache={})=>generateLife({...base,...options},cache,async sides=>Math.min(n,sides));
const result=await forced({},1);
assert.deepEqual(result.sections.filter(g=>g.decade).map(g=>g.decade),[10,20,30]);
assert(result.sections.some(g=>g.key==="sibling1"));
const stable=await generateLife(base,result.cache,()=>assert.fail("Unexpected reroll"));
assert.deepEqual(result,stable);
const key="d10/Los";
const changed=await forced({},1,{...result.cache,[key]:{manual:true,n:2,sides:10}});
assert.equal(changed.effects.cash,100);
assert.deepEqual(changed.sections.at(-1),result.sections.at(-1));
assert(!changed.sections.find(g=>g.decade===10).rows.some(r=>r.label==="Dług w koronach"));
const elf=await forced({race:"Elf",age:9},10);
assert.equal(elf.sections.filter(g=>g.key.startsWith("sibling")).length,2);
assert(!elf.sections.some(g=>g.decade));
const witch=await forced({mode:"witcher",age:59,risks:{30:0,40:1,50:3}},3);
assert.equal(witch.sections.filter(g=>g.decade).length,3);
assert(witch.sections.find(g=>g.decade===30).rows.some(r=>r.label==="Zwrot akcji"));
assert.equal(witch.effects.cash,300);
const mage=await forced({mode:"mage",age:40,academy:3},1);
assert.equal(mage.effects.vigor,-2);
assert(mage.sections.find(g=>g.key==="mentor").rows.some(r=>r.role==="Mentor"));
const touched=new Set();
for(const mode of ["core","witcher","mage"]){
 for(let risk=0;risk<4;risk++){
  for(let n=1;n<=10;n++){
   const options={...base,mode,age:219,academy:risk,region:["north","nilfgaard","mahakam","skellige"][risk],
    risks:Object.fromEntries(Array.from({length:22},(_,i)=>[i*10,risk])),extra:["Wróg","Sojusznik","Inna relacja"]};
   const data=await forced(options,n);
   for(const g of data.sections){
    const keys=new Set();
    for(const row of g.rows){
     if(row.key){assert(!keys.has(row.key),row.key);keys.add(row.key)}
     if(row.values){
      assert(row.text!==undefined,row.label);
      for(const [k,v]of Object.entries(lifeTables))if(v.includes(row.values))touched.add(k);
     }
    }
   }
   assert.deepEqual(await generateLife(options,data.cache,()=>assert.fail("Unstable roll")),data);
  }
 }
}
for(const [n,table]of [[3,"36b"],[5,"36c"]]){
 const romance=await forced({age:19},n,{"d10/32a/Wydarzenie":{n:9,sides:10,manual:true}});
 const rows=romance.sections.at(-1).rows;
 assert(rows.some(r=>r.values===lifeTables[table][0]));
 touched.add(table);
}
assert.deepEqual(Object.keys(lifeTables).filter(k=>!touched.has(k)),["m19a","academy"]);
const family=await forced({mode:"witcher",age:28,earlyFamily:true},1);
assert(family.sections.some(g=>g.key==="birth"));
assert.equal(family.effects.rep,0);
assert.deepEqual(family.effects.gear,[]);
const named=await forced({mode:"witcher",age:30,risks:{30:2}},7);
const survival=named.sections.at(-1).rows.filter(r=>r.label.includes("Przeżycie"));
assert.equal(survival.length,2);
assert.notEqual(survival[0].key,survival[1].key);
const manual=await generateLife({...base,manual:true},{},()=>assert.fail("Manual selection used dice"));
assert(Object.values(manual.cache).every(r=>r.manual));
console.log("Lifepath ·",touched.size,"table groups · 120 deterministic scenarios");
