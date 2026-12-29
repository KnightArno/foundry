// Core pp. 25–36 and 238–245, A Tome of Chaos pp. 18–31.
// Each decision has a stable key. Only the currently reachable rows contribute effects.
const paths={
 witcher:{names:["Ostrożnie","Zwyczajnie","Bez neutralności","Ryzykownie"],risk:[10,25,50,75],cuts:[[1,2,3],[1,2,5],[2,7,8],[5,7,9]]},
 mage:{names:["Ostrożnie","Polityka","Eksperymenty","Studia magiczne"],risk:[20,50,70,50],cuts:[[1,2,3],[2,7,8],[3,4,10],[5,7,8]]}
};
const series=(...groups)=>groups.flatMap(([n,v])=>Array(n).fill(v));
const parity=(odd,even)=>Array.from({length:10},(_,i)=>i%2?even:odd);
const lifeDie=async n=>Number((await new Roll("1d"+n).evaluate()).total);
async function generateLife({mode,age,race,region,academy,training,risks,manual,extra,earlyFamily},previous={},random=lifeDie){
 const cache={},sections=[],details={},effects={cash:0,rep:0,skills:{},hp:0,sta:0,spd:0,luck:0,gear:[],ev:0,training:0,vigor:0,rewards:[],components:0};
 const award=(...types)=>effects.rewards.push(...types);
 const bonus=(key,n)=>effects.skills[key]=(effects.skills[key]??0)+n;
 const mage=mode==="mage",witch=mode==="witcher";
 const origin=region==="nilfgaard"?1:["mahakam","dolBlathanna"].includes(region)?2:0;
 let section,scope="",partner=0;
 function group(key,title,decade=0){
  section={key,title,decade,rows:[]};sections.push(section);
 }
 const note=(label,text)=>section.rows.push({label,text});
 const person=role=>section.rows.push({role,label:role,key:section.key+"/"+role});
 async function pick(label,options,col=0){
  const values=typeof options==="string"?lifeTables[options][col]:options;
  const key=section.key+"/"+scope+(typeof options==="string"?options+"/":"")+label;
  const sides=values.length;
  const old=previous[key];
  const saved=old?.sides===sides?old:null;
  const n=saved?.n??(manual?1:await random(sides));
  if(!Number.isInteger(n)||n<1||n>sides)throw Error("Nieprawidłowy wynik "+label);
  cache[key]={n,sides,manual:saved?.manual??manual};
  section.rows.push({key,label,values,n,text:values[n-1],manual:cache[key].manual});
  return n;
 }
 const number=(label,n=10,mult=1,plus=0)=>pick(label,Array.from({length:n},(_,i)=>String((i+1)*mult+plus)));
 async function columns(table,labels,first=0){
  for(const [i,label]of labels.entries())await pick(label,table,first+i);
 }
 async function mortality(enemy){
  const roll=await number("Przeżycie · śmierć do 30%",100);
  if(roll<=30){
   await number("Śmierć po tylu dekadach");
   await pick("Przyczyna śmierci",enemy?"246d":"244a");
  }else note("Los","Żyje"+(!enemy&&age-section.decade>=90?" · starsza rasa lub mag":""));
 }
 async function relationship(enemy,school=false,minions=false){
  scope=enemy?"enemy/":"ally/";
  person(enemy?"Wróg":"Sojusznik");
  if(mage){
   if(!school)await columns(enemy?"m29b":"m31a",enemy?["Zawód","Przyczyna"]:["Zawód","Poznanie"]);
   else note("Zawód","Mage");
   if(minions){await pick("Eskalacja","m29b",2);note("Źródło siły","Minions")}
   else await columns(enemy?"m29b":"m31a",enemy?["Eskalacja","Źródło siły"]:["Bliskość","Wartość"],2);
  }else if(witch){
   if(enemy)await columns("246b",["Płeć","Zawód","Przyczyna","Źródło siły","Eskalacja"]);
   else{
    await columns("244b",["Płeć","Pozycja","Poznanie"]);
    await pick("Bliskość","244c");
   }
   await mortality(enemy);
  }else if(enemy){
   await columns("35a",["Płeć","Pozycja","Przyczyna"]);
   await pick("Kto zawinił",parity("Postać","Wróg"));
   await columns("35b",["Siła","Eskalacja","Źródło siły"]);
  }else{
   await columns("34a",["Płeć","Pozycja","Poznanie"]);
   await pick("Bliskość","34b");await pick("Region","34c");
  }
  scope="";
 }
 async function accident(){
  const n=await pick("Skutek wypadku",series([4,"Oszpecenie"],[2,"Rekonwalescencja"],[2,"Utrata pamięci"],[2,"Koszmary"]));
  if(n>=5&&n<=8)await number("Miesiące");
 }
 async function loss(n){
  if(n===1)await number("Dług w koronach",10,100);
  if(n===(witch?4:2))await number(witch?"Lata w więzieniu":"Miesiące w więzieniu");
  if(n===3)person("Uzależnienie");
  if(n===5)await pick("Zarzut",series([3,"Kradzież"],[2,witch?"Zdrada":"Tchórzostwo lub zdrada"],[3,"Zabójstwo"],[1,"Gwałt"],[1,"Nielegalna magia"]));
  if(n===(witch?6:7))await pick("Zdrada",series([3,"Szantaż"],[4,"Ujawniony sekret"],[3,witch?"Atak":"Zdrada bliskiej osoby"]));
  if(n===(witch?7:4))await pick("Śmierć bliskiej osoby",witch?series([3,"Potwór"],[3,"Egzekucja"],[2,"Bandyci"],[2,"Trucizna"]):series([5,"Wypadek"],[3,"Potwory"],[2,"Morderstwo"]));
  if(!witch&&n===6)await pick("Pościg",series([3,"Straż"],[3,"Miasteczko"],[2,"Miasto"],[2,"Królestwo"]));
  if(!witch&&n===8)await accident();
  if(!witch&&n===9&&await pick("Uszczerbek",series([3,"−5 HP"],[4,"Lęki"],[3,"Psychoza"]))<=3)effects.hp-=5;
 }
 async function normal(){
  const kind=await pick("Wydarzenie","32a");
  if(kind<=4){
   const good=await pick("Los",parity("Pech","Szczęście"))%2===0;
   const n=await pick(good?"Szczęście":"Pech",good?"33a":"33b");
   if(!good)await loss(n);
   else if(n===1)effects.cash+=100*await number("Wygrana w koronach",10,100);
   else if(n===7)await pick("Zwierzę",series([7,"Dog"],[3,"Wolf"]));
   else if(n===10)effects.rep+=2;
   else if([2,4].includes(n)){person("Nauczyciel");award(n===2?"int":"combat")}
   else person("Kontakt");
  }else if(kind<=7)await relationship(await pick("Relacja",parity("Wróg","Sojusznik"))%2===1);
  else{
   const r=await pick("Romans","36a");
   if(partner)note("Ciąg dalszy","Związek z dekady kończącej się w wieku "+partner+" lat");
   else if(r<=6)person("Ukochana osoba");
   partner=r===1?(partner||section.decade):0;
   if(r>=2&&r<=4)await pick("Tragedia","36b");
   if(r===5||r===6)await pick("Problem","36c");
  }
 }
 async function danger(risk){
  if(witch){
   const type=await pick("Niebezpieczeństwo","246a");
   if(type<=3)await loss(await pick("Nieszczęście","246c"));
   else if(type<=6){
    const wound=await pick("Rana","246c",1);
    if(wound===1)effects.spd--;
    if(wound===5)bonus("physique",-1);
    if(wound===6)effects.sta-=5;
    if(wound===7){bonus("charisma",-2);bonus("seduction",-2)}
    if(wound===9)effects.hp-=5;
   }else await relationship(true);
  }else{
   const n=await pick("Niebezpieczeństwo","m27a",risk);
   if(risk===0){
    if(n===1)await number("Dług w koronach",10,100);
    if(n===5)await accident();
    if(n===6)await number("Miesiące w więzieniu");
    if(n===3)effects.sta-=2;
   }
   if(risk===1){
    if([1,3,5,9].includes(n)){
     await relationship(true,false,n===5);
     if(n===9)note("Strona pokrzywdzona","Rywal");
    }
    if(n===2)await pick("Zarzut",["Kradzież","Kradzież","Zdrada","Tchórzostwo","Gwałt","Morderstwo","Oszustwo","Zakazana magia","Podatki","Nieetyczne praktyki"]);
    if(n===7)await number("Łowcy nagród",6,1,5);
   }
   if(risk===2&&n===5)effects.feared=true;
   if(risk===2&&n===4)effects.sta-=2;
   if(risk===2&&n===1)effects.hp-=2;
   if(risk===3&&n===6)bonus("socialetq",-2);
   if(risk===3&&n===1)award("element");
   if(risk===2&&n===9)award("sense");
  }
 }
 async function benefit(){
  const n=await pick("Korzyść",mage?"m30a":"243a");
  if(mage){
   if(n===1)await relationship(false,true);
   if(n===5||n===3)person(n===5?"Romans":"Dłużnik");
   if(n===5)await pick("Czas związku",series([6,"Miesiące"],[2,"Lata"],[2,"Nadal trwa"]));
   if(n===4)award("animal");
   if(n===6){
    await pick("Trofeum",series([4,"Elven Walking Staff"],[4,"Gnomish Staff"],[2,"Crystal Skull"]));
    effects.gear.push(section.rows.at(-1).text);
   }
   if(n===7&&await pick("Portal",parity("Nieaktywny","Aktywny"))%2===0)await pick("Cel",series([3,"Dol Blathanna"],[2,"Tir Tochair"],[3,"Kaedwen"],[2,"Novigrad"]));
   if(n===8)bonus("resistmagic",1);
   if(n===10)effects.ev=1;
  }else{
   if(n===1){
    const surprise=await pick("Prawo Niespodzianki",["Dziecko","Pies","Koń","Pług","Kot","Beczka piwa","Biżuteria","Broń do 500 kr","Wół","Muł"]);
    if(surprise===7)await number("Wartość w koronach",6,10);
    if(surprise===8)award("weapon");
    if(surprise===3||surprise===10)effects.gear.push(surprise===3?"Horse":"Mule");
    if(surprise===1){person("Dziecko Niespodzianka");award("child")}
   }
   if(n===5)award("witcher");
   if(n===10)award("int");
   if(n===2)await pick("Czas związku",series([6,"Tygodnie"],[2,"Miesiące"],[2,"Nadal trwa"]));
   if([2,4,7,9,10].includes(n))person(n===2?"Romans":"Kontakt");
   if(n===3)effects.cash+=100*await number("Zysk w koronach",10,100);
   if(n===8){
    await pick("Znalezisko",series(...["Elven Enhancement","Elven Messer","Dwarven Enhancement","Gnomish Hand Crossbow","Dwarven Cloak"].map(x=>[2,x])));
    effects.gear.push(section.rows.at(-1).text);
   }
  }
 }
 group("style","Wygląd i wartości");
 for(const [key,label,table,c] of [
  ["clothing","Ubiór","37a",0],["personality","Osobowość","37a",1],["hairStyle","Włosy","37a",2],["affectations","Wyróżnik","37a",3],
  ["valuedPerson","Najważniejsza osoba","37b",0],["value","Wartość","37b",1],["feelingsOnPeople","Stosunek do ludzi","37b",2]
 ]){
  await pick(label,table,c);details[key]={value:section.rows.at(-1).text};
 }
 if(witch){
  group("keep","Po Próbie Traw");
  if(training===2||training===7)person(training===2?"Rywal ze szkoły":"Przyjaciel ze szkoły");
  const event=await pick("Najważniejsze zdarzenie","241a");
  if([1,2,3,4,5,7].includes(event))person("Osoba z przeszłości");
  if(event===1)award("child");
  if(earlyFamily){
   group("birth","Rodzina przed przyjęciem · bez premii");
   await familyHistory(false);
  }
  await pick("Obecne zajęcie","241b");
 }else if(mage){
  group("magic","Rodzina i odkrycie magii");
  await columns("m19b",["Wielkość rodziny","Charakter rodziny","Status"]);
  await pick("Odkrycie magii","m20a");
  await pick("Reakcja otoczenia","m21a",[0,2,1][origin]);
  note("Akademia",lifeTables.academy[academy]);
  for(let i=1;i<=2&&10*i<=age;i++){
   group("school"+i,"Akademia · dekada "+i,i*10);
   await pick("Nauka","m22a",academy);
   const text=section.rows.at(-1).text;
   if(text.includes("Vigor Threshold"))effects.vigor--;
   if(/extra (known )?Novice spell/.test(text))award("novice");
   if(text.includes("journeyman spell scroll"))award("scroll");
   if(text.includes("100 crowns of components"))effects.components+=100;
   if(text.includes("any combat skill"))award("combat");
   if(text.includes("Focus (2)"))effects.gear.push("Amulet · Focus (2)");
   if(text.includes("Grudges"))await relationship(true,text.includes("Mage Enemy"));
   if(text.includes("Mage Ally"))await relationship(false,true);
   if(text.includes("1d6"))effects.cash+=100*await number("Zysk w koronach",6,100);
   for(const [title,key] of [["First Aid","firstaid"],["Monster Lore","monster"],["Wilderness Survival","wilderness"],["Elder Speech","eldersp"],["Charisma","charisma"]]){
    const match=text.match(new RegExp("[+]([12]) to "+title));
    if(match)bonus(key,+match[1]);
   }
   if(text.includes("+1 to Charisma, and Social Etiquette"))bonus("socialetq",1);
  }
  group("mentor","Praktyka u mentora");
  await pick("Praktyka","m24a",academy);
  if(section.rows.at(-1).text==="Yes"){
   person("Mentor");
   await columns("m24b",["Osobowość","Wartość","Ubiór","Czego nienawidzi"]);
   await pick("Styl nauki","m25a");await pick("Wspólny moment","m25b");await pick("Zakończenie","m25c");
  }
 }else{
  group("family","Rodzina i dzieciństwo");
  await familyHistory(true);
 }
 async function familyHistory(grants){
  if(await pick("Los rodziny",parity("Nieszczęście","Część rodziny żyje"))%2)await pick("Wydarzenie rodzinne","27a",origin);
  if(await pick("Los rodziców",parity("Nieszczęście","Żyją"))%2){
   await pick("Kogo dotyczy","28a");await pick("Los rodzica","28b",origin);
  }
  await pick("Status rodziny","29a",origin);
  const family=section.rows.at(-1).text;
  if(grants){
   if(family.includes("+2 Reputation"))effects.rep+=2;
   if(family.includes("+1 Reputation"))effects.rep++;
   if(family.includes("+1 Education"))bonus("education",1);
   if(family.includes("+1 Courage"))bonus("courage",1);
   if(family.includes("+1 Luck"))effects.luck++;
   if(family.includes("Acquaintances")){person("Znajomy I");person("Znajomy II")}
   else if(family.includes("Instrument")){person("Przyjaciel");effects.gear.push("Instrument")}
   else if(family.includes("trained bird"))await pick("Zwierzę",["Bird","Serpent"]);
   else if(family.includes("Diagrams"))award("common","common","common");
   else effects.gear.push(family.split("Gear:").at(-1).split(" (+")[0].trim());
  }
  await pick("Największy wpływ","30a",origin);
  const token=section.rows.at(-1).text.split("Gear:")[1];
  if(grants&&token)effects.gear.push(token.trim());
  person("Osoba z dzieciństwa");
  const max=race==="Dwarf"||origin===1?5:8;
  await pick("Liczba rodzeństwa",race==="Elf"?[1,1,0,0,0,0,0,0,2,2]:Array.from({length:10},(_,i)=>i<max?i+1:0));
  const count=section.rows.at(-1).text;
  for(let i=1;i<=count;i++){
   group("sibling"+i,"Rodzeństwo · "+i);person("Rodzeństwo");
   await columns("31b",["Płeć","Wiek","Nastawienie","Osobowość"]);
  }
 }
 for(let year=mode==="core"?10:30;year<=age;year+=10){
  group("d"+year,"Lata "+(year-10)+"–"+year,year);
  if(mode==="core"){await normal();continue}
  const path=paths[mode],risk=risks[year]??0;
  section.risk=risk;
  note("Tryb",path.names[risk]);
  if(await number("Ryzyko · "+path.risk[risk]+"%",100)<=path.risk[risk])await danger(risk);
  const [a,b,c]=path.cuts[risk];
  const n=await pick("Wydarzenie",series([a,"Korzyść"],[b-a,"Sojusznik"],[c-b,mage?"Wiedza":"Polowanie"],[10-c,"Spokojna dekada"]));
  if(n<=a)await benefit();
  else if(n<=b)await relationship(false);
  else if(n<=c&&mage){
   const knowledge=await pick("Wiedza","m32a");
   if(knowledge===1){effects.training++;bonus("hexweave",1)}
   if(knowledge===2)award("novice","journeyman");
   if(knowledge===3)award("rituals/Imbue Trophy");
   if(knowledge===4)award("formulae/Zerrikanian Fire");
   if(knowledge===6)effects.training+=2;
   if(knowledge===7)award("spells/Detect Ley Line");
   if(knowledge===9)award("formula","formula");
   if(knowledge===10)award("divination");
   if(knowledge===9)bonus("alchemy",1);
  }else if(n<=c){
   await pick("Typ potwora","245a");await pick("Miejsce","245b");
   if(await pick("Zwrot akcji","245c")<=4)await pick("Niespodzianka","245d");
   await pick("Zakończenie","245e");
  }
 }
 for(let i=0;i<extra.length;i++){
  const type=extra[i];
  group("extra"+i,"Kontakt "+(i+1)+" · "+type);
  if(type==="Wróg"||type==="Sojusznik")await relationship(type==="Wróg");else person(type);
 }
 return {cache,sections,details,effects};
}
