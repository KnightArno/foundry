const id = "witcher-expanded";

function element(parent, tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

Hooks.once("ready", () => {
  installMechanics();
  const mod = game.modules.get(id);
  const button=(parent,title,action)=>{
    const btn=element(parent,'button',title);
    btn.onclick=()=>Promise.resolve(action()).catch(e=>ui.notifications.error(e.message));
  };
  const isMagic=item=>["spell","ritual","hex"].includes(item.type);
  const needsGM=doc=>doc.name==="Witcher’s Medallion" || doc.system.craftingComponents?.some(c=>!c.uuid?.includes(".components."));
  async function settle(a,doc){
    if(!game.user.isGM||a.type!=="character")throw Error("Schemat rozlicza MG na karcie postaci.");
      if(!needsGM(doc)||doc.name==="Witcher’s Medallion")throw Error("Sprawdź wymagania specjalne.");
      const s=doc.system;
      const product=await fromUuid(s.associatedItemUuid);
      const parts=await Promise.all(s.craftingComponents.map(async c=>[c,await fromUuid(c.uuid)]));
      if(!product)throw Error("Odśwież wybór.");
      if(!a.items.some(x=>x.type==="diagrams"&&x.name===doc.name&&x.system.associatedItemUuid===s.associatedItemUuid))throw Error("Dodaj schemat do postaci.");
      const updates=[],undo=[],lines=[];
      for(const [c,source] of parts){
        let required=Number(c.quantity);
        if(!source||!Number.isSafeInteger(required)||required<1)throw Error("Nieprawidłowy składnik.");
        for(const x of a.items){
          if(x.name!==source.name||x.type!==source.type||x.system.isStored||x.system.equipped||x.system.applied||x.system.enhancementItemIds?.length)continue;
          const n=Number(x.system.quantity);
          if(!Number.isSafeInteger(n)||n<=0)continue;
          const take=Math.min(required,n);
          updates.push({_id:x.id,"system.quantity":String(n-take)});
          undo.push({_id:x.id,"system.quantity":String(n)});
          lines.push(x.name+" · "+n+" → "+(n-take));
          required-=take;
          if(!required)break;
        }
        if(required)throw Error("Brakuje "+required+" × "+c.name+" poza magazynem i bez założonych ulepszeń.");
      }
      if(!confirm(a.name+" — potwierdzasz udany test i zużycie materiałów?\n"+lines.join("\n")+"\nDodaj "+product.name+" × "+s.resultQuantity+". Karty z ilością 0 pozostaną."))return;
      try{
        const changed=await a.updateEmbeddedDocuments("Item",updates);
        if(changed.length!==updates.length)throw Error("Nie udało się rozliczyć materiałów.");
        const data=product.toObject();
        delete data._id;
        data.system.quantity=String(s.resultQuantity);
        const created=await a.createEmbeddedDocuments("Item",[data]);
        if(!created.length)throw Error("Nie zapisano produktu.");
        ui.notifications.info("Wytworzono "+product.name);
      }catch(error){
        const restore=undo.filter((u,i)=>String(a.items.get(u._id)?.system.quantity)===updates[i]["system.quantity"]);
        if(restore.length)await a.updateEmbeddedDocuments("Item",restore);
        throw error;
      }
  }
  const regions={north:"The North",nilfgaard:"Nilfgaard",skellige:"Skellige",dolBlathanna:"Dol Blathanna",mahakam:"Mahakam"};
  const standings={equal:"Equal",tolerated:"Tolerated",hated:"Hated",feared:"Feared",hatedFeared:"Hated & Feared",toleratedFeared:"Tolerated & Feared"};
  function choose(title,options){
    if(!options.length)throw Error("Brak dostępnych opcji.");
    const input=prompt(title+"\n"+options.map((x,i)=>(i+1)+". "+x).join("\n"),"1");
    if(input===null)return -1;
    const i=Number(input)-1;
    if(!Number.isInteger(i)||i<0||i>=options.length)throw Error("Wybierz numer z listy.");
    return i;
  }
  async function standing(a,doc){
    const keys=Object.keys(regions);
    const i=choose("Region · "+doc.name,keys.map(k=>regions[k]+" — "+standings[doc.system.socialStanding[k]]));
    if(i<0)return;
    const k=keys[i];
    let code=doc.system.socialStanding[k];
    const job=a.items.find(x=>x.type==="profession")?.name;
    if(job==="Mage"&&confirm("Zastosować status maga zamiast rasy?"))code=["hatedFeared","tolerated","tolerated","equal","tolerated"][i];
    if(job?.startsWith("Priest")||job==="Druid"){
      const j=choose("Status społeczny",["Według rasy",job?.startsWith("Priest")?"Szacunek dla bóstwa":"Skellige lub wieś","Pozostałe społeczności","Wrogość wobec magii i wiary"]);
      if(j<0)return;
      code=[code,"equal","tolerated","hatedFeared"][j];
    }
    if(!standings[code])throw Error("Nieznany status społeczny.");
    if(confirm(a.name+" • "+regions[k]+" → "+standings[code]+"\nZapisać na karcie i uwzględniać w testach?")){
      await a.update({"system.general.socialStanding":code,["flags."+id+".region"]:k});
      ui.notifications.info(a.name+" • "+standings[code]);
    }
  }
  const escape=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const speaker=a=>ChatMessage.getSpeaker({actor:a});
  const say=(a,name,text)=>ChatMessage.create({speaker:speaker(a),content:"<b>"+escape(name)+"</b><p>"+escape(text)+"</p>"});
  async function auxiliary(a,title,text,formulas=[]){
    const dice=[...new Set([...formulas,...(text.match(/\b\d{1,2}[dk]\d{1,3}(?:[+-]\d{1,3})?\b/gi)??[])].map(x=>x.toLowerCase().replace("k","d")).filter(x=>/^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/.test(x)))];
    if(!dice.length)return say(a,title,text);
    const j=choose(title+"\n"+text.slice(0,600),[...dice,"Wyślij opis na czat"]);
    if(j<0)return;
    if(j===dice.length)return say(a,title,text);
    return new Roll(dice[j]).toMessage({speaker:speaker(a),flavor:escape(title)});
  }
  async function buffer(a,skill){
    const locations={head:"Głowa",torso:"Tułów",leftArm:"Lewa ręka",rightArm:"Prawa ręka",leftLeg:"Lewa noga",rightLeg:"Prawa noga"};
    const parts=[];
    for(const x of a.items)if(x.type==="armor"&&x.system.equipped&&x.system.type!=="Natural"){
      for(const [part,label]of Object.entries(locations)){
        const key=part+"Stopping";
        if(x.system[key]>0)parts.push({x,key,label:x.name+" • "+label+" SP "+x.system[key]});
      }
    }
    const idx=choose("Armored Buffer · trafiona lokacja",parts.map(p=>p.label));
    if(idx<0)return;
    const dc=Number(prompt("Wynik ataku przeciwnika (DC)"));
    if(!Number.isSafeInteger(dc)||dc<1)return;
    const level=choose("Poziom rany krytycznej",["Simple","Complex","Difficult","Deadly"])+1;
    if(!level)return;
    await a.doProfessionSkillRoll(skill);
    // The native exploding roll has no return value. Verify success in chat before applying ablation.
    ui.notifications.info("Sprawdź wynik na czacie. Po sukcesie rozlicz ablację przyciskiem Armored Buffer.");

    const modal=element(document.body,"dialog");
    modal.style.cssText="position:fixed;inset:auto 10px 12px auto;width:320px;background:#241d19;color:white;padding:12px;z-index:9999";
    element(modal,"p",a.name+" · DC "+dc+" · "+parts[idx].label);
    button(modal,"Sukces · rzuć "+level+"d10",async()=>{
      modal.remove();
      const {x,key}=parts[idx];
      if(!a.isOwner||!a.items.get(x.id)?.system.equipped)return;
      const roll=await new Roll(level+"d10").evaluate();
      await roll.toMessage({speaker:speaker(a),flavor:"Armored Buffer • DC "+dc});
      const before=x.system[key],after=Math.max(0,before-roll.total);
      if(confirm(parts[idx].label+" • "+before+" → "+after+" SP. Zastosować ablację zamiast rany?"))await x.update({["system."+key]:after});
    });
    button(modal,"Porażka lub anuluj",()=>modal.remove());
    modal.show();
  }
  async function applyOil(a,item){
    const type={"Cursed Oil":"CursedOne","Hanged Man’s Venom":"Humanoid"}[item.name]??item.name.split(" ")[0];
    const weapons=a.items.filter(x=>x.type==="weapon"&&!x.system.isAmmo&&!x.system.isStored&&!x.system.damageProperties?.oilEffect);
    const idx=choose(item.name+" · wybierz broń bez oleju",weapons.map(w=>w.name));
    if(idx<0)return;
    const w=weapons[idx],q=Number(item.system.quantity);
    if(!(q>=1)||!confirm("Zużyć 1 × "+item.name+" na "+w.name+"? +5 przeciw "+type+" przez 30 minut gry."))return;
    const [effect]=await w.createEmbeddedDocuments("ActiveEffect",[{
      name:item.name,transfer:false,type:"temporaryItemImprovement",system:{isTransferred:true},
      origin:item.uuid,duration:{seconds:1800,startTime:game.time.worldTime},
      changes:[{key:"system.damageProperties.oilEffect",mode:5,value:type,priority:20}]
    }]);
    if(!effect)throw Error("Nie utworzono efektu oleju.");
    try{
      if(!await item.update({"system.quantity":String(q-1)}))throw Error("Nie pobrano dawki.");
    }catch(error){await effect.delete();throw error}
    ui.notifications.info(w.name+" • "+item.name+" · sprawdź wygaśnięcie po 30 minutach gry.");
  }
  async function mutation(a,item){
    const active=a.effects.find(e=>e.origin===item.uuid);
    if(active){
      if(confirm("Usunąć premię "+active.name+"?"))await active.delete();
      return;
    }
    const s=item.system;
    if(a.type!=="character")throw Error("Wybierz postać.");
    if(Number(s.quantity)<=0)throw Error("Brak mutagenu.");
    const selection=choose(item.name+" · DC "+s.alchemyDC,["Test alchemii","Zastosuj po udanej mutacji"]);
    if(selection<0)return;
    if(!selection)return a.rollSkill("alchemy",s.alchemyDC);
    const match=s.effect.match(/^\+(\d+) (melee|hp|ref|will|body|vigor)/i);
    if(!match)throw Error("Sprawdź efekt na karcie.");
    const key={melee:"attackStats.meleeBonus",hp:"derivedStats.hp.totalModifiers",ref:"stats.ref.totalModifiers",body:"stats.body.totalModifiers",will:"stats.will.totalModifiers",vigor:"derivedStats.vigor.totalModifiers"}[match[2].toLowerCase()];
    if(!confirm("Po sprawdzeniu warunków mutacji dodaj "+s.effect+" do "+a.name+"? Drobna mutacja: "+s.minorMutation+". Rozlicz zużycie i skutki uboczne na karcie."))return;
    return a.createEmbeddedDocuments("ActiveEffect",[{name:item.name,type:"base",origin:item.uuid,transfer:false,changes:[{key:"system."+key,mode:2,value:match[1],priority:20}]}]);
  }
  async function passive(a,item,skill,description){
    const l=Number(skill.level),n=skill.skillName;
    const existing=a.effects.find(x=>x.origin===item.uuid&&x.flags?.[id]?.skill===n);
    if(!l&&!existing)throw Error("Ustaw poziom zdolności na karcie profesji.");
    const vigor="derivedStats.vigor.totalModifiers";
    const specs={
      "In Touch":{[vigor]:l*2},
      "Nature Attunement":{[vigor]:l},
      "Divine Power":{[vigor]:l},
      "Magical Source":{[vigor]:Math.floor(l/2)},
      "Iron Stomach":{"stats.toxicity.totalModifiers":l===10?50:Math.floor(l/2)*5},
      "Resolute":{"skills.will.courage.activeEffectModifiers":l,"skills.will.resistcoerc.activeEffectModifiers":l},
      "Frenzy":{"attackStats.meleeBonus":l}
    };
    if(n==="Frenzy"&&!a.statuses.has("poison")&&!existing)throw Error("Frenzy wymaga stanu Poison.");
    if(!specs[n]){
      const summary={Servants:"Servants: "+Math.max(1,Math.floor(l/2)),Dabble:"Skill points: "+2*l,Meditation:"Range: "+l+" m"}[n];
      return auxiliary(a,n,(summary??("Level "+l))+" • "+description);
    }
    const changes=Object.entries(specs[n]).map(([key,v])=>({key:"system."+key,mode:2,value:String(v),priority:20}));
    const remove=existing&&(!l||existing.changes[0]?.value===changes[0].value||n==="Frenzy"&&!a.statuses.has("poison"));
    const msg=remove?"Usuń premię":(existing?"Zaktualizuj premię":"Dodaj premię")+" +"+changes[0].value;
    if(!confirm(a.name+" • "+n+" • "+msg+"?\n"+description+"\nSprawdź, czy nie ma już ręcznej premii."+(n==="Frenzy"?" Po wygaśnięciu trucizny ponownie użyj makra.":"")))return;
    if(remove)return existing.delete();
    if(existing)return existing.update({changes});
    return a.createEmbeddedDocuments("ActiveEffect",[{name:n,type:"base",origin:item.uuid,transfer:false,changes,flags:{[id]:{skill:n}}}]);
  }
  async function execute([g,name,path],candidate){
    if(g==="creator")return createCharacter();
    if(g==="unlock")return unlock();
    const controlled=globalThis.canvas?.tokens?.controlled??[];
    if(controlled.length>1)throw Error("Zaznacz jeden token.");
    const a=controlled[0]?.actor??candidate??game.user.character;
    if(!a?.isOwner)throw Error("Zaznacz token swojej postaci.");
    if(g==="attack"||g==="ability"){
      if(a.type!=="monster")throw Error("Zaznacz token potwora.");
      if(g==="attack"){
        const w=a.items.find(x=>x.type==="weapon"&&x.name===path);
        if(!w)throw Error("Brak ataku na karcie.");
        return a.useItem(w.id);
      }
      const entry=a.flags?.[id]?.actions?.[path];
      if(!entry||!game.user.isGM)throw Error("Wybierz potwora z bestiariusza jako MG.");
      if(a.name!==name&&!confirm("Użyć "+entry.name+" z karty "+a.name+"?"))return;
      return auxiliary(a,entry.name,[...entry.dc,...entry.rolls].join(" · ")||a.name,entry.rolls);
    }
    const pack=game.packs.get(id+"."+g);
    const row=(await pack.getIndex()).find(x=>x.name===name);
    if(!row)throw Error("Brak wpisu "+name);
    const doc=await pack.getDocument(row._id);
    const item=a.items.find(x=>x.name===name&&x.type===doc.type&&!x.system.isStored);
    if(g==="races"){
      if(!item||a.type!=="character")throw Error("Dodaj rasę do postaci.");
      return standing(a,doc);
    }
    if(g==="professions"){
      if(!item)throw Error("Brak profesji na karcie.");
      const read=obj=>path.split(".").reduce((o,k)=>o[k],obj.system);
      const skill=read(item),ref=read(doc);
      if(skill.skillName!==ref.skillName)throw Error("Zmodyfikowane drzewko. Użyj karty profesji.");
      const description=skill.definition||ref.definition||skill.skillName;
      if(skill.stat==="none"||!a.system.stats[skill.stat])return passive(a,item,skill,description);
      if(skill.skillName==="Armored Buffer")return buffer(a,skill);
      if(skill.skillAttack?.isAttack)return a.doProfessionAttackRoll(skill);
      return a.doProfessionSkillRoll({...skill.toObject?.()??skill,skillName:skill.skillName,definition:description,stat:skill.stat,level:skill.level});
    }
    if(doc.type==="component"&&doc.system.forage&&/^\d+$/.test(doc.system.forage)){
      if(confirm(name+" • Wilderness Survival DC "+doc.system.forage+" • "+doc.system.quantityObtainable+"\nWykonać test zbierania?"))return a.rollSkill("wilderness",Number(doc.system.forage));
      return doc.sheet.render(true);
    }
    if(!item){
      ui.notifications.info("Brak na karcie. Otwieram wpis z kompendium.");
      return doc.sheet.render(true);
    }
    if(item.type==="diagrams"){
      if(needsGM(item))return settle(a,doc);
      const handler=item.system.isFormulae?"_alchemyCraft":"_craftingCraft";
      if(!a.sheet[handler])return a.sheet.render(true);
      const el=document.createElement("div");el.className="item";el.dataset.itemId=item.id;
      return a.sheet[handler]({currentTarget:el});
    }
    if(isMagic(item)){
      if(!item.system.stamina&&!item.system.staminaIsVar){
        if(item.type==="ritual")return a.rollSkill("ritcraft");
        return item.sheet.render(true);
      }
      return a.useItem(item.id);
    }
    if(item.type==="mutagen")return mutation(a,item);
    if(Number(item.system.quantity)<=0)throw Error("Brak zapasu.");
    if(item.type==="alchemical"&&item.system.type==="oil")return applyOil(a,item);
    if(item.type==="weapon"&&!item.system.isAmmo)return a.useItem(item.id);
    if(item.type==="armor"&&confirm(name+" • "+(item.system.equipped?"Zdjąć?":"Założyć?")))return item.update({"system.equipped":!item.system.equipped});
    if(item.system.isConsumable&&confirm("Zużyć 1 × "+name+"?"))return a.useItem(item.id);
    const info=item.system.effect||item.system.description?.split("@UUID")[0];
    return info?auxiliary(a,name,info):item.sheet.render(true);
  }
  async function run(args,candidate){
    try{return await execute(args,candidate)}catch(e){console.error(id,e);ui.notifications.error(e.message)}
  }
  const ownPacks=()=>Array.from(game.packs.values()).filter(p=>p.collection?.startsWith(id+"."));
  async function unlock(){
    if(!game.user.isGM)throw Error("Tylko MG.");
    const locked=ownPacks().filter(p=>p.locked);
    if(!locked.length){ui.notifications.info("Kompendia modułu są odblokowane.");return}
    if(!confirm("Odblokować "+locked.length+" kompendiów Witcher Expanded dla MG? Aktualizacja modułu może zastąpić lokalne edycje. Zachowaj własne kopie w świecie."))return;
    for(const p of locked){
      await p.configure({locked:false});
      if(p.locked)throw Error("Nie udało się odblokować "+p.collection);
    }
    ui.notifications.info("Odblokowano "+locked.length+" kompendiów modułu.");
  }
  mod.api = {run,createCharacter};
});

// Core pp. 37–49, 71 and 238, Lords and Lands p. 10, A Tome of Chaos pp. 49 and 67.
const profiles={
 Bard:[120,"charisma deceit performance perception persuasion streetwise finearts seduction socialetq","Dice Poker Board|Gwent Deck|Hand Mirror|Instrument|Spirits|Dagger|Perfume/Cologne|Belt Pouch|Sheath, Garter|Journal/Ledger + Lock"],
 Craftsman:[120,"athletics alchemy business crafting education endurance finearts persuasion physique streetwise","Components 50|Alchemy Set|Crafting Tools|Hourglass|Iron Long Sword|Lock|Mace|Merchant’s Tools|Wooden Chest|Tinker’s Forge"],
 Criminal:[100,"athletics awareness deceit forgery intimidation picklock sleight smallblades stealth streetwise","Brass Knuckles|Lantern, Bullseye|Chloroform|Loaded Dice|Satchel|Secret Pocket|Sheath, Sleeve|Stiletto|Thieves’ Tools|Throwing Knife ×5"],
 Doctor:[150,"alchemy business charisma courage deduction perception resistcoerc smallblades socialetq wilderness","Blanket|Candles (x5) ×2|Clotting Powder ×10|Dagger|Hourglass|Tent, Large|Numbing Herbs ×10|Sterilizing Fluid ×10|Surgeon’s Kit|Writing Kit"],
 Mage:[200,"education grooming hexweave perception resistmagic ritcraft seduction socialetq spellcast staffspear","Components 100|Belt Pouch|Dagger|Sheath, Garter|Hand Mirror|Hourglass|Journal/Ledger|Makeup Kit|Staff|Writing Kit"],
 "Man at Arms":[150,"courage dodge intimidation physique wilderness","Armored Trousers|Battle Axe|Brigandine|Chain Coif|Crossbow + Standard ×20|Kord|Satchel|Spear|Steel Buckler"],
 Merchant:[180,"business charisma education gambling perception persuasion resistcoerc smallblades streetwise","Crossbow + Standard ×20|Dagger|Journal/Ledger|Tent, Large|Merchant’s Tools|Writing Kit"],
 Priest:[75,"charisma courage firstaid hexweave perception leadership ritcraft spellcast teaching wilderness","Components 100|Alchemy Set|Clotting Powder ×5|Dagger|Holy Symbol|Hourglass|Numbing Herbs ×5|Staff|Sterilizing Fluid ×5|Surgeon’s Kit"],
 "Priest (A Tome of Chaos)":[75,"charisma courage firstaid hexweave perception leadership ritcraft spellcast staffspear teaching","Components 100|Clotting Powder ×5|Dagger|Double Woven Gambeson|Holy Symbol|Hourglass|Jewelry|Numbing Herbs ×5|Staff|Surgeon’s Kit"],
 Druid:[75,"awareness endurance firstaid hexweave monster persuasion ritcraft spellcast teaching wilderness","Components 100|Bedroll|Belt Pouch|Candles (x5)|Cold Weather Clothing|Druid’s Sickle|Numbing Herbs ×3|Pipe + Tobacco|Smelling Salts ×2|Staff"],
 Witcher:[50,"alchemy athletics awareness deduction dodge riding spellcast stealth swordsmanship wilderness","Alchemy Set|Double Woven Gambeson|Hand Crossbow|Horse|Throwing Knife ×5"],
 Noble:[200,"awareness deceit education grooming perception leadership persuasion riding socialetq","Esboda|Fashionable Clothing|Horse|Invisible Ink|Jewelry|Journal/Ledger + Lock|Makeup Kit|Perfume/Cologne|Secret Pocket|Writing Kit"]
};
const origins={
 north:"Redania:education Kaedwen:endurance Temeria:charisma Aedirn:crafting Lyria:resistcoerc Rivia:resistcoerc Kovir:business Poviss:business Cidaris:sailing Verden:wilderness Cintra:perception",
 nilfgaard:"Nilfgaard:deceit Vicovaro:education Angren:wilderness Nazair:brawling Mettina:riding MagTurga:endurance Gheso:stealth Ebbing:deduction Maecht:charisma Gemmeria:intimidation Etolia:courage",
 skellige:"Skellige:courage",dolBlathanna:"DolBlathanna:socialetq",mahakam:"Mahakam:crafting"
};
const combatSkills="archery athletics brawling crossbow melee riding smallblades staffspear swordsmanship tactics".split(" ");
const difficult=new Set("commonsp eldersp dwarven monster tactics alchemy crafting trapcraft hexweave spellcast resistmagic ritcraft".split(" "));
const price=k=>difficult.has(k)?2:1;
const schools={Wolf:"Bez kary za silny cios",Gryphon:"+2 Vigor",Cat:"Odporność na niemagiczne zauroczenie",Viper:"Bez kary za dwie bronie",Bear:"Kara za pancerz mniejsza o 2"};
const statKeys="int ref dex body spd emp cra will luck".split(" ");
const languages={commonsp:"Common Speech",eldersp:"Elder Speech",dwarven:"Dwarven"};
const labels={socialetq:"Social Etiquette",monster:"Monster Lore",wilderness:"Wilderness Survival",dodge:"Dodge/Escape",smallblades:"Small Blades",staffspear:"Staff/Spear",hexweave:"Hex Weaving",spellcast:"Spell Casting",resistmagic:"Resist Magic",resistcoerc:"Resist Coercion",ritcraft:"Ritual Crafting",sleight:"Sleight of Hand",firstaid:"First Aid",picklock:"Pick Lock",trapcraft:"Trap Crafting",finearts:"Fine Arts",grooming:"Grooming & Style",perception:"Human Perception",...languages};
const skillTitle=k=>(labels[k]??k[0].toUpperCase()+k.slice(1))+(price(k)===2?" (×2)":"");
function ensure(check,msg){if(!check)throw Error(msg)}
function spread(keys,total,min,max,cost=()=>1){
 const levels=Object.fromEntries(keys.map(k=>[k,min]));
 let left=total-keys.reduce((v,k)=>v+min*cost(k),0);
 for(let i=min;i<max;i++)for(const k of keys)if(left>=cost(k)){levels[k]++;left-=cost(k)}
 return levels;
}
async function createCharacter(){
 const existing=document.getElementById("we-creator");
 if(existing)return existing.focus();
 ensure(game.user.isGM||game.user.can("ACTOR_CREATE"),"MG musi przyznać uprawnienie do tworzenia postaci.");
 const map=CONFIG.WITCHER.skillMap;
 const pack=g=>game.packs.get(id+"."+g);
 const groups="professions races gear armor weapons ammo transport alchemy components diagrams signs spells invocations rituals hexes formulae".split(" ");
 const catalog={};
 await Promise.all(groups.map(async g=>{
   const index=await pack(g).getIndex({fields:["system.level","system.danger","system.source","system.type","system.avail","system.cost","system.rarity",...(g==="professions"?["system.definingSkill","system.skillPath1.pathName","system.skillPath2.pathName","system.skillPath3.pathName"]:[])]});
   catalog[g]=Array.from(index.contents??index);
 }));
 if(document.getElementById("we-creator"))return;
 const find=(g,name)=>catalog[g].find(x=>x.name===name);
 const source=async(g,name)=>{
   const row=find(g,name);ensure(row,"Brak wpisu "+name);
   return (await pack(g).getDocument(row._id)).toObject();
 };
 const dialog=element(document.body,"dialog");dialog.id="we-creator";
 const style=element(dialog,"style");
 style.textContent=`
 #we-creator{width:min(780px,95vw);max-height:92vh;padding:0;border:1px solid #a68a62;border-radius:10px;background:#1f2425;color:#f5eddf;box-shadow:0 12px 70px #000b;font:15px/1.45 system-ui;color-scheme:dark}
 #we-creator::backdrop{background:#090909a8}
 #we-creator header,#we-creator footer{padding:16px 24px;background:#161c1d;display:flex;align-items:center;gap:12px}
 #we-creator header strong{font:600 23px Georgia;color:#f5d69c;flex:1}
 #we-creator section{padding:0 24px 20px;max-height:60vh;overflow:auto}
 #we-creator fieldset{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(204px,100%),1fr));gap:10px;padding:12px 0;border:none;border-top:1px solid #79674d;margin:18px 0 0}
 #we-creator legend{color:#e6c087;font-weight:bold;padding-right:10px}
 #we-creator label{display:flex;align-items:center;gap:8px;justify-content:space-between;font-size:14px}
 #we-creator label:has(select),#we-creator label:has(input[type=text]){display:grid;grid-template-columns:1fr}
 #we-creator input,#we-creator select,#we-creator textarea{background:#101718;color:#fff4db;border:1px solid #736952;padding:5px;border-radius:4px;width:100%;height:34px}
 #we-creator input[type=number]{width:62px}#we-creator label:has(input[type=checkbox]){justify-content:flex-start;cursor:pointer;min-height:32px}
 #we-creator input[type=checkbox]{appearance:auto!important;order:-1;position:static;transform:none;width:18px;height:18px;margin:0;padding:0;flex:0 0 18px;accent-color:#c49a5e;cursor:pointer}
 #we-creator input[type=checkbox]::before,#we-creator input[type=checkbox]::after{display:none!important;content:none!important}
 #we-creator label,#we-creator select,#we-creator input{min-width:0;box-sizing:border-box}
 #we-creator .identity label{display:grid;grid-template-columns:1fr}
 #we-creator .identity input[type=number]{width:100%}
 #we-creator fieldset>button{align-self:end;min-height:34px}
 #we-creator .life{border-top:1px solid #736952;padding:10px 0}
 #we-creator .life summary{color:#f5d69c;cursor:pointer;font-weight:600}
 #we-creator .life label{margin:8px 0}
 #we-creator .decision{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:end}
 #we-creator .decision button{margin-bottom:8px;min-height:34px}
 #we-creator textarea{min-height:88px;resize:vertical}
 #we-creator .life p{font-size:14px;color:#ddd5c5;overflow-wrap:anywhere}
 #we-creator button{background:#353f40;color:white;padding:6px 12px;height:auto;width:auto;border:1px solid #75654e;border-radius:5px}
 #we-creator button:hover{border-color:#f8cc85}#we-creator footer button:last-child{background:#c59b63;color:#161c1d;font-weight:bold}
 #we-creator output{flex:1;color:#ffdea9}#we-creator pre{white-space:pre-wrap;color:inherit;font:inherit;background:transparent}
 #we-creator [hidden]{display:none}
 `;
 const head=element(dialog,"header"),title=element(head,"strong"),counter=element(head,"span");
 const close=element(head,"button","Zamknij"),body=element(dialog,"section"),foot=element(dialog,"footer");
 const back=element(foot,"button","Wstecz"),msg=element(foot,"output"),next=element(foot,"button","Dalej");
 const steps=["Pochodzenie","Ścieżka życia","Cechy","Umiejętności","Wyposażenie i magia","Podsumowanie"];
 let step=0,busy=false;
 const s={name:"",race:"Human",job:"Bard",home:"Redania",mode:"60",stats:spread(statKeys,60,1,10),choices:{},school:"Wolf",coins:"Średnia",history:"",take:1,training:-1,trial:2,extraDiagram:"Witcher’s Medallion",points:{},pickup:{},stock:{},faith:"",age:25,academy:0,magePath:true,earlyFamily:false};
 const originsList=Object.entries(origins).flatMap(([region,line])=>line.split(" ").map(v=>{const [key,bonus]=v.split(":");return {key,region,bonus,lang:region==="north"?"commonsp":region==="mahakam"?"dwarven":"eldersp"}}));
 const home=()=>originsList.find(o=>o.key===s.home);
 const witch=()=>s.job==="Witcher",priest=()=>s.job.startsWith("Priest"),divine=()=>priest()||s.job==="Druid";
 const childhood=["Infancy (−2)","Early Childhood","Late Childhood (+2)"];
 const events=["Gauntlet · −1 SPD","Stolen Knowledge · schemat","Rival","Easy Mutations · +2 do próby","Magical Backfire · −1 Vigor","Swordsmanship +1","Bad Reaction · −2 do próby","Friend","Pendulum · −1 REF","Witcher Training +1"];
 const outcomes=["Nearly Fatal · −1 EMP i BODY","Poorly Accepted · −1 EMP","Passable Mutations","Extra Mutations · +1 EMP i DEX"];
 const trained=i=>witch()&&s.training===i;
 const vigor=()=>s.job==="Mage"?5:witch()?(s.school==="Gryphon"?4:2)-Number(trained(4)):divine()?2:0;
 const profession=()=>find("professions",s.job).system;
 const die=async()=>Number((await new Roll("1d10").evaluate()).total);
 function witcherPath(){
  const p=box("Wiedźmin · s. 238–239");
  select(p,"Rodzina przed przyjęciem",["Pomiń","Uwzględnij bez premii"],s.earlyFamily?"Uwzględnij bez premii":"Pomiń",v=>s.earlyFamily=v!=="Pomiń");
  select(p,"Szkoła",Object.keys(schools),s.school,k=>{s.school=k;s.entryRoll=""},k=>k+" · "+schools[k]);
  select(p,"Wiek przy przyjęciu",[0,1,2],s.take,k=>{s.take=+k;s.entryRoll=s.trialRoll=""},k=>childhood[k]);
  select(p,"Szkolenie",[-1,...events.keys()],s.training,k=>{s.training=+k;s.trialRoll=""},k=>events[k]??"Rozliczę później");
  select(p,"Próba Traw",[0,1,2,3],s.trial,k=>{s.trial=+k;s.trialRoll=""},k=>outcomes[k]);
  action(p,"Losuj szkołę i wiek przyjęcia",async()=>{
   const a=await die(),b=await die();
   s.school=Object.keys(schools)[Math.floor((a-1)/2)];s.take=b<=2?0:b<=8?1:2;
   s.entryRoll="Szkoła k10 → "+a+" · przyjęcie k10 → "+b;s.trialRoll="";render();
  });
  if(s.entryRoll)element(body,"p",s.entryRoll);
  if(s.trialRoll)element(body,"p",s.trialRoll);
  const button=element(p,"button","Losuj szkolenie i próbę");
  button.onclick=async()=>{
    button.disabled=true;
    try{
      const event=await die()-1;
      const base=await die(),result=base+2*(s.take-1)+(event===3?2:event===6?-2:0);
      s.trialRoll="Szkolenie k10 → "+(event+1)+" · próba k10 → "+base+" · po modyfikatorach "+result;
      s.training=event;s.trial=result<=1?0:result<=3?1:result<10?2:3;
      render();
    }finally{button.disabled=false}
  };
  if(trained(1))select(p,"Dodatkowy schemat",catalog.diagrams.filter(x=>x.name.startsWith("Witcher’s")).map(x=>x.name),s.extraDiagram,k=>s.extraDiagram=k);
  element(body,"p","Wybór za zgodą MG lub rzut z modyfikatorami. "+schools[s.school]);
 }
 const gearCount=()=>witch()?2:s.job==="Merchant"?3:5;
 const picked=k=>s.choices[k]??=[];
 const box=text=>{const f=element(body,"fieldset");element(f,"legend",text);return f};
 function select(parent,label,options,value,fn,describe=x=>x){
  const node=element(element(parent,"label",label),"select");
  for(const key of options)node.add(new Option(describe(key),key));
  node.value=value;node.onchange=()=>{fn(node.value);render()};return node;
 }
 function input(parent,label,obj,key,max,min=0){
  const node=element(element(parent,"label",label),"input");node.type=max?"number":"text";
  if(max){node.min=min;node.max=max}
  node.value=obj[key]??(max?0:"");node.oninput=()=>{obj[key]=max?node.valueAsNumber:node.value;meter()};
 }
 function checks(label,key,list,limit,describe=x=>x,rerender=false){
  const f=box(label+" · wybierz "+limit);
  for(const k of list){
   const el=element(element(f,"label",describe(k)),"input");el.type="checkbox";el.checked=picked(key).includes(k);
   el.onchange=()=>{
    if(el.checked&&picked(key).length>=limit){el.checked=false;msg.textContent="Najpierw odznacz jedną opcję.";return}
    if(key==="gear"&&k.startsWith("Components")&&!el.checked)s.stock={};
    s.choices[key]=el.checked?[...picked(key),k]:picked(key).filter(x=>x!==k);
    if(rerender)render();else meter();
   };
  }
 }
 const required=()=>["defining",...profiles[s.job][1].split(" "),...picked("combat"),...picked("language")];
 const pool=()=>s.stats.int+s.stats.ref+(witch()&&!trained(8)?1:0);
 const total=(obj,cost=price)=>Object.entries(obj).reduce((sum,[k,n])=>sum+n*cost(k),0);
 const magic=()=>{
  const low=g=>catalog[g].filter(x=>x.system.level==="novice"&& !/Summoning/.test(x.name));
  const names=a=>a.map(x=>x.name);
  if(witch())return [["potion",2],["oil",2],["decoction",1]].map(([k,count])=>[k,count,names(catalog.formulae.filter(x=>x.system.type===k))]);
  if(!divine()&&s.job!=="Mage")return [];
  const count=divine()?2:1;
  return [divine()?["invocations",2,names(low("invocations").filter(x=>x.system.source===(s.job==="Druid"||s.branch==="Druid"&&s.job==="Priest"?"druid":"preacher")))]:["spells",5,names(low("spells"))],["rituals",count,names(low("rituals"))],["hexes",count,names(catalog.hexes.filter(x=>x.system.danger==="Low"))]];
 };
 const budget=()=>(pathState?.data?.effects.components??0)+Number(picked("gear").find(x=>x.startsWith("Components "))?.split(" ")[1]??0);
 const combatCount=()=>s.job==="Man at Arms"?5:s.job==="Noble"?1:0;
 const langCount=()=>s.job==="Bard"?1:s.job==="Merchant"?2:0;
 function reset(){s.choices={};s.points={};s.pickup={};s.stock={};s.branch="Preacher";s.cash=null;s.faith=""}
 reset();
  let pathState=null;
 const route=()=>witch()?"witcher":s.job==="Mage"&&s.magePath?"mage":"core";
 const context=()=>[route(),s.age,s.race,s.home,s.job,s.training,s.academy,s.earlyFamily].join("/");
 function initLife(){
  if(pathState?.context===context())return;
  pathState={context:context(),risks:{},extra:[],picks:{},people:{},opened:new Set(["family","magic","keep","d10","d30"])};
 }
 function action(parent,label,fn){
  const btn=element(parent,"button",label);btn.type="button";
  btn.onclick=async()=>{
   if(busy)return;
   busy=body.inert=next.disabled=back.disabled=close.disabled=true;
   try{await fn()}
   catch(e){msg.textContent=e.message;console.error(id,e)}
   finally{busy=body.inert=next.disabled=back.disabled=close.disabled=false}
  };
  return btn;
 }
 function changeHome(k){
  if(k===s.home)return;
  s.home=k;s.choices.language=[];s.points={};s.pickup={};
 }
 async function rollHome(){
  const rolls=[];
  async function roll(n=10){const r=await lifeDie(n);rolls.push("k"+n+" → "+r);return r}
  let key;
  if(route()==="mage"){
   const locations=["Kovir Poviss","Redania Kaedwen","Aedirn Lyria Rivia Temeria","Cidaris Verden","Skellige","Cintra Angren Nazair","Mettina MagTurga","Gheso Ebbing Maecht","Etolia Gemmeria Vicovaro","Nilfgaard"];
   const n=await roll(),options=locations[n-1].split(" ");
   rolls.push(lifeTables.m19a[0][n-1]);key=options.length===1?options[0]:options[(await roll(options.length))-1];
  }else if(await roll()%2){
   const options=["Redania","Kaedwen","Temeria","Aedirn","Lyria Rivia","Kovir Poviss","Skellige","Cidaris","Verden","Cintra"][(await roll())-1].split(" ");
   key=options.length===1?options[0]:options[(await roll(2))-1];
  }else key=await roll()<=3?"Nilfgaard":originsList.filter(x=>x.region==="nilfgaard")[await roll()].key;
  changeHome(key);s.originRoll=rolls.join(" · ")+" · "+key;render();
 }
 async function rebuild(patch={},overrides={}){
  const p={...pathState,...patch};
  const cache={...p.data?.cache,...overrides};
  p.data=await generateLife({...s,mode:route(),region:home().region,risks:p.risks,manual:p.manual,extra:p.extra},cache);
  pathState=p;render();
 }
 function lifeText(section){
  return section.rows.map(r=>r.role?r.role+" · "+(pathState.people[r.key]||"—"):
   r.label+(r.values?" ["+(r.manual?"wybór":"k"+r.values.length)+" "+r.n+"]":"")+" · "+r.text).join("\n");
 }
 function lifeNotes(){
  const data=pathState?.data;
  if(!data)return [];
  return data.sections.map(g=>({title:g.title,details:lifeText(g)}));
 }
 function life(){
  initLife();
  const p=pathState,mode=route(),path=paths[mode];
  const count=Math.max(0,Math.floor(s.age/10)-(path?2:0));
  const top=box(({core:"Podstawka",witcher:"Wiedźmin",mage:"A Tome of Chaos"})[mode]+" · "+s.age+" lat · pełne dekady przygód "+count);
  function fresh(manual){
   if(p.data&&!confirm("Zastąpić dotychczasowe wyniki ścieżki życia?"))return;
   return rebuild({manual,data:null,picks:{},people:{},skip:false});
  }
  action(top,p.data?"Rzuć ponownie całość":"Rzuć całą ścieżkę",()=>fresh(false));
  action(top,"Wybierz ręcznie",()=>fresh(true));
  if(!p.data)action(top,p.skip?"Cofnij pominięcie":"Pomiń za zgodą MG",()=>{p.skip=!p.skip;render()});
  element(body,"p",path?"Pierwsza dekada przygód kończy się w wieku 30 lat. Wybierz ryzyko osobno dla każdej dekady.":"Jeden rzut na wydarzenie za każde pełne 10 lat życia.");
  element(body,"p","Ręczny wybór za zgodą MG. Zmiana wieku, pochodzenia lub ścieżki wymaga ponownego wygenerowania historii.");
  if(p.data){
   const e=p.data.effects;
   const bonuses=[["Korony",e.cash],["Reputacja",e.rep],["HP",e.hp],["STA",e.sta],["SPD",e.spd],["LUCK",e.luck],["Szkolenie magiczne",e.training],["Pominięte EV",e.ev],["Vigor",e.vigor],["Składniki",e.components],...Object.entries(e.skills).map(([k,v])=>[skillTitle(k),v])].filter(([,v])=>v).map(([k,v])=>k+" "+(v>0?"+":"")+v);
   if(bonuses.length||e.gear.length)element(body,"p","Na kartę · "+[...bonuses,...e.gear].join(" · "));
   if(e.rewards.length)element(body,"p","Dodatkowe wybory w wyposażeniu · "+e.rewards.length);
   element(body,"p","Pozostałe skutki, długi, wybory nagród i premie sytuacyjne rozlicz z MG według opisów.");
   for(const g of p.data.sections){
    const panel=element(body,"details");panel.className="life";
    const short=g.rows.find(r=>r.label==="Wydarzenie")??g.rows.find(r=>r.values);
    element(panel,"summary",g.title+(short?" · "+String(short.text).slice(0,55):""));
    panel.open=p.opened.has(g.key);
    panel.ontoggle=()=>{if(panel.isConnected)panel.open?p.opened.add(g.key):p.opened.delete(g.key)};
    if(g.risk!==undefined){
     const sel=element(element(panel,"label","Działalność"),"select");
     path.names.forEach((v,i)=>sel.add(new Option(v+" · "+path.risk[i]+"%",i)));
     sel.value=g.risk;
     sel.onchange=()=>update({risks:{...p.risks,[g.decade]:+sel.value}});
    }
    for(const row of g.rows){
     if(row.role){input(panel,row.role+" · imię i notatki",p.people,row.key);continue}
     if(!row.values){element(panel,"p",row.label+" · "+row.text);continue}
     const line=element(panel,"div");line.className="decision";
     const label=element(line,"label",row.label+(row.manual?" · wybór":" · k"+row.values.length));
     const sel=element(label,"select");
     row.values.forEach((v,i)=>sel.add(new Option((i+1)+" · "+String(v).slice(0,88),i+1)));
     sel.value=row.n;
     sel.onchange=()=>update({},{[row.key]:{n:+sel.value,sides:row.values.length,manual:true}});
     const btn=action(line,"Rzuć",async()=>rebuild({},{[row.key]:{n:await lifeDie(row.values.length),sides:row.values.length,manual:false}}));
     btn.setAttribute("aria-label","Rzuć · "+row.label);
     if(String(row.text).length>45)element(panel,"p",row.text);
    }
    if(g.rows.some(r=>r.values))action(panel,"Losuj tę sekcję",()=>rebuild({manual:false},Object.fromEntries(g.rows.map(r=>[r.key,undefined]))));
   }
   const contacts=box("Dodaj kontakt");
   for(const type of ["Sojusznik","Wróg","Inna relacja"])action(contacts,type,()=>{
    p.opened.add("extra"+p.extra.length);return rebuild({extra:[...p.extra,type]});
   });
   if(p.extra.length)action(contacts,"Usuń ostatni",()=>{
    if(confirm("Usunąć ostatni dodatkowy kontakt?")){
     const key="extra"+(p.extra.length-1)+"/";
     return rebuild({extra:p.extra.slice(0,-1),people:Object.fromEntries(Object.entries(p.people).filter(([k])=>!k.startsWith(key)))});
    }
   });
  }
  const area=element(box("Własna historia"),"textarea");
  area.value=s.history;area.oninput=()=>s.history=area.value;
  async function update(patch,changes){
   if(busy)return;
   busy=body.inert=next.disabled=back.disabled=close.disabled=true;
   try{await rebuild(patch,changes)}
   catch(error){render();msg.textContent=error.message}
   finally{busy=body.inert=next.disabled=back.disabled=close.disabled=false}
  }
 }
 function start(){
  const eligible=r=>witch()?r==="Witcher":s.job==="Mage"?["Elf","Human","Gnome","Vran","Werebbub"].includes(r):divine()?["Human","Elf"].includes(r):r!=="Witcher";
  const f=box("Tożsamość");f.className="identity";
  input(f,"Imię",s,"name");input(f,"Wiek",s,"age",999);
  select(f,"Profesja",Object.keys(profiles),s.job,j=>{
    s.job=j;s.originRoll="";reset();if(witch())s.race="Witcher";else if(!eligible(s.race))s.race="Human";
  });
  const races=catalog.races.map(x=>x.name).filter(eligible);
  select(f,"Rasa",races,s.race,r=>{s.race=r;s.choices.gnome=[]});
  select(f,"Ojczyzna",originsList.map(o=>o.key),s.home,k=>{changeHome(k);s.originRoll=""});
  element(body,"p",languages[home().lang]+" 8 · +1 "+skillTitle(home().bonus)+" · Vigor "+vigor());
  if(s.job==="Mage"){
   select(f,"Ścieżka życia",["A Tome of Chaos","Podstawka"],s.magePath?"A Tome of Chaos":"Podstawka",v=>{s.magePath=v!=="Podstawka";s.originRoll=""});
   if(s.magePath){
    select(f,"Akademia",[0,1,2,3],s.academy,k=>s.academy=+k,k=>["Aretuza","Ban Ard","Gweison Haul / Imperial Magic Academy","Minor Academia"][k]);
    element(body,"p","Północ i Skellige · Aretuza lub Ban Ard. Nilfgaard · Gweison Haul. Starsze ziemie · Minor Academia.");
   }
  }
  action(f,"Losuj ojczyznę",rollHome);
  if(s.race==="Halfling")action(f,"Losuj Starsze Ziemie",async()=>{
   const r=await die();changeHome(r%2?"Mahakam":"DolBlathanna");s.originRoll="k10 → "+r+" · "+s.home;render();
  });
  if(s.originRoll)element(body,"p",s.originRoll);
  const prof=profession();
  const details=element(body,"details");
  element(details,"summary",prof.definingSkill.skillName+" · "+[1,2,3].map(i=>prof["skillPath"+i].pathName).join(" / "));
  element(details,"p",prof.definingSkill.definition);
  if(witch())witcherPath();
  if(divine()){
   const p=box("Tradycja");
   if(s.job==="Priest")select(p,"Ścieżka inwokacji",["Preacher","Druid"],s.branch,k=>{s.branch=k;s.choices.invocations=[]});
   input(p,s.job==="Druid"||s.branch==="Druid"?"Krąg":"Bóstwo lub kult",s,"faith");
   element(body,"p","Kapłan z podstawki ma ścieżkę druida. A Tome of Chaos rozdziela te profesje.");
  }
  if(combatCount())checks("Umiejętności bojowe","combat",combatSkills,combatCount(),skillTitle);
  if(langCount())checks("Dodatkowe języki","language",Object.keys(languages).filter(k=>k!==home().lang),langCount(),skillTitle);
  if(s.race==="Gnome")checks("Eye for Detail · +2","gnome",Object.keys(map).filter(k=>map[k].attribute.name==="cra"),3,skillTitle);

 }
 function stats(){
  const f=box("Podstawka · s. 47");
  select(f,"Metoda",["60","70","75","80","Losowanie"],s.mode,k=>{
    s.mode=k;s.rolled=null;
    if(k!=="Losowanie")s.stats=spread(statKeys,Number(k),1,10);
  },k=>({60:"Average · 60",70:"Skilled · 70",75:"Heroes · 75",80:"Legends · 80"})[k]??k);
  if(s.mode==="Losowanie"){
   const btn=element(f,"button","Rzuć 9 × 1k10");btn.disabled=!!s.rolled;
   btn.onclick=async()=>{btn.disabled=true;const values=[];while(values.length<9){const n=(await new Roll("1d10").evaluate()).total;if(n>2)values.push(n)}
    s.rolled=values;statKeys.forEach((k,i)=>s.stats[k]=values[i]);render()};
   element(body,"p","Rozdziel wyniki w dowolnej kolejności. "+(s.rolled??[]).join(", "));
  }
  const statBox=box("Cechy przed modyfikatorami rasowymi");
  for(const k of statKeys)input(statBox,k.toUpperCase(),s.stats,k,10,1);
  if(s.job==="Druid")element(body,"p","Druid korzysta ze stawki kapłana. Uzgodnij ją z MG.");
  if(witch())element(body,"p","REF i DEX +1 z efektu rasy. EMP −4, minimum 1.");
  select(box("Pieniądze"),"Korony",["Średnia","2k6"],s.coins,k=>{s.coins=k;s.cash=null});
  element(body,"p","Średnia "+average()+" koron. Rzut nastąpi przy tworzeniu postaci.");
 }
 const average=()=>s.job==="Noble"?1200:profiles[s.job][0]*7;
 function skills(){
  if(!Object.keys(s.points).length)s.points=spread(required(),44,1,6,price);
  const f=box("Pakiet profesji · 44 punkty · poziomy 1–6");
  for(const k of required())input(f,k==="defining"?profession().definingSkill.skillName:skillTitle(k),s.points,k,6,1);
  const p=box("Dodatkowe · INT + REF · "+pool()+" pkt");
  for(const k of Object.keys(map).filter(k=>!required().includes(k)&&home().lang!==k))input(p,skillTitle(k),s.pickup,k,6);
 }
 const stockGroups=["gear","armor","weapons","ammo","transport","alchemy","components"];
 const allowedStock=()=>stockGroups.flatMap(g=>catalog[g].filter(x=>x.system.cost>0&&
  (g==="components"&&budget()||s.job==="Merchant"&&["Common","Everywhere","C","E"].includes(x.system.avail||x.system.rarity))).map(x=>g+"/"+x.name));
 const limit=()=>s.job==="Merchant"?1000:budget();
 const cost=k=>Number(find(k.split("/")[0],k.slice(k.indexOf("/")+1)).system.cost);
 const spent=()=>Math.round(total(s.stock,cost)*100)/100;
 function rewardOptions(type){
  const list=(g,fn)=>catalog[g].filter(fn).map(x=>g+"/"+x.name);
  switch(type){
   case "int":return ["Nauczyciel · INT",Object.keys(map).filter(k=>map[k].attribute.name==="int")];
   case "combat":return ["Trening bojowy",combatSkills];
   case "common":return ["Rodzina · schemat lub receptura C",["diagrams","formulae"].flatMap(g=>list(g,x=>stockGroups.some(k=>["Common","C"].includes(find(k,x.name)?.system.avail))))];
   case "witcher":return ["Sekrety wiedźmina",list("formulae",x=>["potion","oil","decoction"].includes(x.system.type))];
   case "formula":return ["Receptura nowicjusza",list("formulae",x=>x.system.level==="novice")];
   case "novice":case "journeyman":case "scroll":return [type==="scroll"?"Zwój · wybierz z MG":"Zaklęcie · "+type,list("spells",x=>x.system.level===(type==="scroll"?"journeyman":type))];
   case "divination":return ["Wróżbiarstwo",list("rituals",x=>["Hydromancy","Pyromancy","Tyromancy","Oneiromancy"].includes(x.name))];
   case "weapon":return ["Prawo Niespodzianki",list("weapons",x=>x.system.cost>0&&x.system.cost<=500)];
   case "animal":return ["Chowaniec",["Cat","Dog","Bird","Serpent"]];
   case "child":return ["Dziecko Niespodzianka",["Dalszy los ustali MG","Pozostaje w warowni","Oddane pod opiekę","Próby wiedźmińskie"]];
   case "element":return ["Blokada magiczna",["Earth","Air","Fire","Water"]];
   case "sense":return ["Utracony zmysł",["Taste","Smell","Touch"]];
   default:return ["Wiedza",[type]];
  }
 }
 function rewards(){
  return (pathState?.data?.effects.rewards??[]).map((type,i)=>{
   const [label,options]=rewardOptions(type),key=i+"-"+type;
   return {type,key,label,options,choice:options.length===1?options[0]:pathState.picks[key]};
  });
 }
 function rewardTitle(k){return map[k]?skillTitle(k):k?.split("/").at(-1)}
 function gear(){
  if(rewards().length){
   const f=box("Ścieżka życia · nagrody i konsekwencje");
   for(const {label,key,options,choice}of rewards()){
    if(options.length===1)element(f,"p",label+" · "+rewardTitle(choice));
    else select(f,label,["",...options],choice??"",v=>{pathState.picks[key]=v;delete pathState.picks[key+"-trial"]},v=>v?rewardTitle(v):"Wybierz…");
    if(choice==="Próby wiedźmińskie"){
     const trial=pathState.picks[key+"-trial"];
     action(f,trial?"Próba · k10 → "+trial+(trial<=3?" · przeżył":" · zmarł"):"Rzuć na przeżycie dziecka",async()=>{pathState.picks[key+"-trial"]=await die();render()});
    }
   }
  }
  checks("Pakiet startowy","gear",profiles[s.job][2].split("|"),gearCount(),x=>x.startsWith("Components")?"Składniki za "+x.split(" ")[1]+" kr":x,true);
  if(witch())element(body,"p","Otrzymasz oba miecze, medalion i pięć podstawowych znaków. "+schools[s.school]);
  if(s.job==="Merchant")element(body,"p","Dodatkowo muł, wóz i towary C/E do 1000 koron.");
  for(const [k,count,options]of magic())checks(({spells:"Zaklęcia",rituals:"Rytuały",hexes:"Klątwy",invocations:"Inwokacje",oil:"Receptury olejów",potion:"Receptury eliksirów",decoction:"Receptura odwaru"})[k],k,options,count);
  if(limit()){
    const f=box("Wybierz towary · do "+limit()+" kr · reszta nie jest wypłacana");
    const keys=allowedStock().sort((x,y)=>x.split("/")[1].localeCompare(y.split("/")[1]));
    const sel=element(f,"select");
    for(const k of keys)sel.add(new Option(k.slice(k.indexOf("/")+1)+" · "+cost(k)+" kr",k));
    const btn=element(f,"button","Dodaj do listy");
    btn.onclick=()=>{if(sel.value){s.stock[sel.value]=(s.stock[sel.value]??0)+1;render()}};
    for(const k of Object.keys(s.stock))input(f,k.split("/")[1]+" · "+cost(k)+" kr",s.stock,k,10000);
  }
 }
 function summary(){
  const notes=[...rewards().map(r=>r.label+" · "+rewardTitle(r.choice)),s.name+" · "+s.race+" · "+s.job,s.home+" · "+languages[home().lang]+" 8",s.faith,witch()?[s.school,schools[s.school],childhood[s.take],events[s.training],outcomes[s.trial]].filter(Boolean).join(" · "):"",s.history,
   statKeys.map(k=>k.toUpperCase()+" "+s.stats[k]).join("   "),"Vigor "+vigor()+" · "+(s.coins==="Średnia"?average()+" kr":"2k6 × "+profiles[s.job][0]+" kr"),
   ...[s.points,s.pickup].map(o=>Object.entries(o).filter(([,v])=>v).map(([k,v])=>(k==="defining"?profession().definingSkill.skillName:skillTitle(k))+" "+v).join(" · ")),
   ...Object.values(s.choices).map(x=>x.join(", ")),...Object.entries(s.stock).filter(([,v])=>v&&limit()).map(([k,v])=>k.split("/")[1]+" × "+v)];
  element(body,"pre",notes.filter(Boolean).join("\n\n"));
  for(const n of lifeNotes()){
   const panel=element(body,"details");element(panel,"summary",n.title);element(panel,"pre",n.details);
  }
  element(body,"p","Powstanie nowa postać. Istniejące karty pozostaną bez zmian.");
 }
 function meter(){
  msg.textContent=["Wybierz profesję i rasę",pathState?.skip?"Pominięto historię":pathState?.data?"Sekcje · "+pathState.data.sections.length:"Wylosuj lub wybierz historię","Cechy "+total(s.stats,()=>1)+" / "+(s.mode==="Losowanie"?(s.rolled??[]).reduce((a,b)=>a+b,0):s.mode),
   "Profesja "+total(s.points)+"/44 · dodatkowe "+total(s.pickup)+"/"+pool(),"Sprzęt "+picked("gear").length+"/"+gearCount()+(limit()?" · "+spent()+"/"+limit()+" kr":""),"Sprawdź wybory"][step];
 }
 function validate(i){
  function count(key,n,label){ensure(picked(key).length===n,"Wybierz "+n+" · "+label)}
  if(i===0){
   ensure(s.name.trim()&&!/[<>]/.test(s.name+s.history+s.faith),"Podaj imię i usuń znaki < lub >.");
   ensure(Number.isInteger(s.age)&&s.age>=0&&s.age<=999,"Sprawdź wiek.");
   count("combat",combatCount(),"umiejętności bojowe");count("language",langCount(),"języki");
   if(s.race==="Gnome")count("gnome",3,"Eye for Detail");
   if(divine())ensure(s.faith.trim(),"Podaj bóstwo lub krąg.");
   if(Object.keys(s.points).some(k=>!required().includes(k))||Object.keys(s.pickup).some(k=>required().includes(k)||k===home().lang)){s.points={};s.pickup={}}
  }
  if(i===1){
   ensure(pathState?.context===context()&&(pathState.data||pathState.skip),"Wylosuj historię, wybierz ręcznie lub pomiń.");
   ensure(!/[<>]/.test(s.history+lifeNotes().map(n=>n.details).join("")),"Usuń znaki < lub > z historii i kontaktów.");
  }
  if(i===2){
   ensure(Object.values(s.stats).every(v=>Number.isInteger(v)&&v>=1&&v<=10),"Cechy muszą mieć od 1 do 10 punktów.");
   if(s.mode==="Losowanie")ensure(s.rolled&&[...s.rolled].sort().join()===Object.values(s.stats).sort().join(),"Rozdziel dokładnie wylosowane wartości.");
   else ensure(total(s.stats,()=>1)===Number(s.mode),"Rozdziel całą pulę cech.");
  }
  if(i===3){
   ensure(required().every(k=>Number.isInteger(s.points[k])&&s.points[k]>=1&&s.points[k]<=6)&&total(s.points)===44,"Wydaj 44 pkt profesji, poziomy 1–6.");
   ensure(Object.values(s.pickup).every(v=>Number.isInteger(v)&&v>=0&&v<=6)&&total(s.pickup)===pool(),"Rozdziel "+pool()+" pkt dodatkowych, poziomy 0–6.");
  }
  if(i===4){
   const learned=new Set(magic().flatMap(([k])=>picked(k).map(x=>(witch()?"formulae":k)+"/"+x)));
   for(const {label,choice,options,type,key}of rewards()){
    if(choice==="Próby wiedźmińskie")ensure(pathState.picks[key+"-trial"],"Rzuć na przeżycie dziecka.");
    ensure(options.includes(choice),"Wybierz · "+label);
    if(/^(spells|rituals|formulae|diagrams)\//.test(choice)&&type!=="scroll"){
     ensure(!learned.has(choice),"Powtórzony wybór · "+rewardTitle(choice));learned.add(choice);
    }
   }
   count("gear",gearCount(),"wyposażenie");
   for(const [k,n] of magic())count(k,n,k);
   if(limit())ensure(spent()>0&&spent()<=limit()&&Object.values(s.stock).every(v=>Number.isInteger(v)&&v>=0),"Wybierz towary za maks. "+limit()+" kr.");
  }
 }
 async function save(){
  for(let i=0;i<5;i++)validate(i);
  if(!confirm("Utworzyć nową postać "+s.name.trim()+"?"))return;
  const items=[];
  async function add(g,name,quantity){
   const data=await source(g,name);
   const item={name:data.name,type:data.type,img:data.img,system:data.system,effects:data.effects??[],flags:data.flags??{}};
   if(quantity)item.system.quantity=String(quantity);
   if(g==="formulae")item.system.learned=true;
   items.push(item);return item;
  }
  const race=await add("races",s.race),profession=await add("professions",s.job);
  profession.system.definingSkill.level=s.points.defining;
  const goods=[...picked("gear")];
  if(s.job==="Merchant")goods.push("Cart","Mule");
  if(witch()){
   goods.push("Witcher’s Silver Sword","Witcher’s Steel Sword","Witcher’s Medallion");
   for(const sign of catalog.signs.filter(x=>x.system.level==="novice"))await add("signs",sign.name);
  }
  if(trained(1))await add("diagrams",s.extraDiagram);
  if(trained(9))profession.system.definingSkill.level++;
  if(s.race==="Vran")goods.push("Vran • Fangs");
  if(s.race==="Werebbub")goods.push("Werebbub • Razor Teeth");
  for(const bundle of goods)if(!bundle.startsWith("Components"))for(const token of bundle.split(" + ")){
   const [name,n]=token.split(" ×");
   if(name==="Blanket"){items.push({type:"valuable",name,system:{quantity:"1",type:"general",sourcebook:"Core v1.3, p. 41"}});continue}
   const group=stockGroups.find(g=>find(g,name));
   ensure(group,"Brak wyposażenia "+name);
   await add(group,name,Number(n)||1);
  }
  if(limit())for(const [k,n] of Object.entries(s.stock))if(n)await add(k.split("/")[0],k.slice(k.indexOf("/")+1),n);
  for(const [key] of magic())for(const name of picked(key))await add(witch()?"formulae":key,name);
  const lifeData=pathState.data,e=lifeData?.effects;
  for(const name of e?.gear??[]){
   const clean=name.replace(/^(A |An |1 )/,"");
   const g=stockGroups.find(g=>find(g,clean));
   if(g)await add(g,clean);
   else items.push({name:clean,type:"valuable",system:{quantity:"1",type:"general",sourcebook:"Core v1.3, pp. 28–29"}});
  }
  for(const {choice,type}of rewards()){
   if(type==="scroll")items.push({type:"valuable",name:"Scroll · "+rewardTitle(choice),system:{quantity:"1",type:"general"}});
   else if(choice.includes("/"))await add(choice.split("/")[0],choice.slice(choice.indexOf("/")+1));
  }
  if(e?.training)profession.system.definingSkill.level+=e.training;
  const stats=Object.fromEntries(statKeys.map(k=>{
   let value=Math.max(1,s.stats[k]+(e?.[k]??0));
   if(witch()){
    if(k==="emp")value=Math.max(1,value-4+[-1,-1,0,1][s.trial]);
    if(k==="dex"&&s.trial===3)value++;
    if(k==="body"&&s.trial===0||k==="spd"&&trained(0)||k==="ref"&&trained(8))value=Math.max(1,value-1);
   }
   return [k,{max:value,current:value}];
  }));
  const skills={};
  for(const [k,v]of Object.entries({...s.points,...s.pickup,[home().lang]:8,[home().bonus]:s.points[home().bonus]??s.pickup[home().bonus]??0})){
   if(k==="defining")continue;
   const attr=map[k].attribute.name;
   (skills[attr]??={})[k]={value:v,isVisible:true,isProfession:required().includes(k),isPickup:!!s.pickup[k],modifiers:k===home().bonus?[{name:s.home,value:1}]:[]};
  }
  if(trained(5))skills.ref.swordsmanship.modifiers.push({name:"Top of Your Class",value:1});
  for(const k of picked("gnome")){
   const dest=(skills.cra??={})[k]??={value:0,isVisible:true,modifiers:[]};
   dest.modifiers.push({name:"Eye for Detail",value:2});
  }
  for(const [k,value]of Object.entries(e?.skills??{})){
   const attr=map[k].attribute.name;
   const dest=(skills[attr]??={})[k]??={value:0,isVisible:true,modifiers:[]};
   dest.modifiers.push({name:"Ścieżka życia",value});
  }
  for(const {choice:k,type}of rewards())if(type==="int"||type==="combat"){
   const attr=map[k].attribute.name;
   const dest=(skills[attr]??={})[k]??={value:0,isVisible:true,modifiers:[]};
   dest.value+=dest.value?1:2;
  }
  const region=home().region;
  const social=s.job==="Druid"?(region==="skellige"?"equal":"tolerated"):s.job==="Mage"?{north:"hatedFeared",nilfgaard:"tolerated",skellige:"tolerated",dolBlathanna:"equal",mahakam:"tolerated"}[region]:race.system.socialStanding[region];
  const hp=Math.floor((stats.body.max+stats.will.max)/2)*5;
  const derivedStats=Object.fromEntries(Object.entries({hp:Math.max(1,hp+(e?.hp??0)),sta:Math.max(1,hp+(e?.sta??0)),vigor:Math.max(0,vigor()+(e?.vigor??0))}).map(([k,v])=>[k,{value:v,unmodifiedMax:v,max:v}]));
  for(const key of ["hp","sta"])if(e?.[key]){
   derivedStats[key].modifiers=[{name:"Ścieżka życia",value:derivedStats[key].value-hp}];
   derivedStats[key].unmodifiedMax=hp;
  }
  if(s.coins==="2k6"&&!s.cash)s.cash=(await new Roll("2d6").evaluate()).total*profiles[s.job][0];
  const notes=[s.history,s.faith,s.originRoll,witch()?s.entryRoll:"",witch()?s.trialRoll:"",witch()?[s.school,schools[s.school],childhood[s.take],events[s.training],outcomes[s.trial]].filter(Boolean).join(" • "):"",divine()?(s.job==="Druid"?"Druid":s.branch):""].filter(Boolean).map(details=>({title:"Kreator • "+s.job,details}));
  const system={lifeEventCounter:Math.min(20,Math.floor(s.age/10)),stats,skills,derivedStats,notes,currency:{crown:s.coins==="2k6"?s.cash:average()},general:{name:s.name.trim(),age:s.age,race:s.race,homeland:{value:s.home.toLowerCase()},socialStanding:social}};
  if(e?.feared)system.general.socialStanding="feared";
  if(lifeData){
   const sections=lifeNotes(),lifeEvents={},background=[s.history,s.originRoll];
   const contacts=[];
   for(const g of lifeData.sections){
    const text=lifeText(g);
    if(g.decade&&g.decade<=200){
     const result=g.rows.find(r=>r.label==="Wydarzenie")??g.rows[0];
     lifeEvents[g.decade]={decade:g.decade/10,value:String(result.text).slice(0,75),details:text};
    }else if(g.key!=="style")background.push(g.title+" — "+text);
    if(g.rows.some(r=>r.role))contacts.push(g.title+" — "+text);
   }
   notes.push(...sections,...rewards().map(r=>({title:r.label,details:rewardTitle(r.choice)})));
   if(contacts.length)notes.push({title:"Kontakty i relacje",details:contacts.join("\n\n")});
   for(const {key,choice}of rewards())if(choice==="Próby wiedźmińskie"){
    const roll=pathState.picks[key+"-trial"];
    notes.push({title:"Dziecko Niespodzianka",details:"Próby · k10 → "+roll+(roll<=3?" · przeżył":" · zmarł")});
   }
   system.currency.crown+=e.cash;
   system.lifepathModifiers={ignoredEvWhenCasting:e.ev};
   Object.assign(system.general,{details:lifeData.details,lifeEvents,reputation:{value:String(e.rep)},background:{value:background.filter(Boolean).join("\n\n").replaceAll("\n","<br>")}});
  }
  if(witch())Object.assign(system.lifepathModifiers??={},{
   strongStrikeAttackBonus:s.school==="Wolf"?3:0,jointStrikeAttackBonus:s.school==="Viper"?3:0,ignoredArmorEncumbrance:s.school==="Bear"?2:0
  });
  const created=await (CONFIG.Actor?.documentClass??Actor).create({name:s.name.trim(),type:"character",prototypeToken:{width:1,height:1},system,items,ownership:{[game.user.id]:3},flags:{[id]:{region,lifepath:lifeData?{mode:route(),rolls:lifeData.cache,risks:pathState.risks,contacts:Object.fromEntries(lifeData.sections.flatMap(g=>g.rows.filter(r=>r.role).map(r=>[r.key,pathState.people[r.key]??""]))),effects:e}:null,school:witch()?s.school:"",faith:s.faith}}},{renderSheet:false});
  ensure(created,"Foundry nie utworzyło postaci.");
  dialog.close();ui.notifications.info("Utworzono "+created.name);
  await created.sheet.render(true);
 }
 function render(){
  const scroll=body.scrollTop;body.replaceChildren();title.textContent=steps[step];counter.textContent=(step+1)+" / "+steps.length;
  back.hidden=!step;next.textContent=step===5?"Utwórz postać":"Dalej";

  [start,life,stats,skills,gear,summary][step]();
  body.scrollTop=scroll;meter();
 }
 next.onclick=async()=>{
  if(busy)return;
  busy=next.disabled=back.disabled=close.disabled=true;
  try{validate(step);
   if(step===0&&pathState?.data&&pathState.context!==context()&&!confirm("Zmiana pochodzenia lub wieku zastąpi dotychczasową ścieżkę życia. Kontynuować?"))return;
   if(step===5)await save();else{step++;render();body.scrollTop=0}}
  catch(e){msg.textContent=e.message;console.error(id,e)}
  finally{busy=next.disabled=back.disabled=close.disabled=false}
 };
 back.onclick=()=>{step--;render();body.scrollTop=0};
 close.onclick=()=>dialog.close();
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 dialog.onclose=()=>dialog.remove();
 render();dialog.showModal();
}

const lifeTables={
  "27a": [
    [
      "Your family was scattered to the winds by the wars and you have no idea where most of them are.",
      "Your family was imprisoned for crimes or on trumped-up charges. You were the only one to escape. You may want to free them...or maybe not.",
      "Your family house was cursed and now either crops won’t grow or specters roam the halls. It became too dangerous for you to stay in this home.",
      "With so many wars your family’s livelihood was destroyed. Your family turned to crime to survive.",
      "Your family accumulated a huge debt through gambling or favors from others. You need money desperately.",
      "Your family has fallen into a feud with another family. You may not even remember why this feud started in the first place.",
      "Due to some action or inaction your family has become hated in your home town and now no one there wants to have anything to do with them.",
      "One day everything you had was ripped away by a bandit mob. Your family was massacred, leaving you entirely alone.",
      "Your family has a deep, dark secret that if discovered would ruin you all completely. You can decide what this secret is, or the Game Master can decide.",
      "Your family has come to despise each other. No one you grew up with will talk with each other any more and you’re lucky to get a passing hello from your siblings."
    ],
    [
      "Your family was indentured for crimes against the Empire or on trumped-up charges. Only you escaped.",
      "Your family was exiled to the Korath Desert and you likely spent most of your early life struggling to survive in the deadly wasteland.",
      "Your family was killed by a rogue mage who either had a vendetta against your family, or just wanted blood. Either way, you are alone.",
      "Your family disappeared and you have no idea where they went. One day they just up and lef .",
      "Your family was executed for treason against the Empire. You were the only one to escape this fate.",
      "Your family was stripped of its title for some reason. You were evicted from your home and lef scrambling to survive among the un-washed masses.",
      "Your family name was tarnished by a magic relative who flaunted their magical gif disgracefully like a Northern mage.",
      "You disgraced your family in the eyes of the Empire. Something you did or failed to do has ruined your personal name and harmed your family.",
      "Your family has a deep, dark secret that if discovered would destroy them and their name forever. You must protect this secret with your life.",
      "Your family was assassinated. They may have been in the way of someone’s plan or they may have been used to get at someone more powerful. Either way, your family is gone now."
    ],
    [
      "Your family were marked as human sympathizers and are not particularly loved in their homeland.",
      "Your family was ostracized for dissenting opinions and now people won’t socialize with you or your family at all.",
      "Your family died in the Northern Wars. They may have actually fought in the war, or were casualties of war who just happened to get in the way.",
      "Your family has been caught in a feud for centuries. You may not remember why this feud started, but it is dire.",
      "Your family was stripped of its title for some reason. You were evicted from your home and lef scrambling to survive.",
      "Your family turned to raiding human settlements early in your life to get food and perhaps strike back at the humans.",
      "Your family house is haunted. Most likely this is because your home was the site of many, many deaths during the war against humans.",
      "Your family has been split by a human in-law who was brought into your family by a sibling or relative. Some of your family like them and some hate them.",
      "Your family was killed by humans who thought they were Scoia’tael. They may have been slaughtered or hung with no court proceedings or trials.",
      "Your family is descended from an infamous traitor. It taints your family’s interactions with others of the elder races and has made living in the elderland difficult."
    ]
  ],
  "28a": [
    [
      "Father",
      "Father",
      "Father",
      "Father",
      "Mother",
      "Mother",
      "Mother",
      "Mother",
      "Both",
      "Both"
    ]
  ],
  "28b": [
    [
      "One or more of your parents were killed in the Northern Wars. Most likely your father, but it is also possible that your mother fought or was a casualty.",
      "One or more of your parents lef you in the wilderness to fend for yourself. Maybe they couldn’t afford to keep you; maybe you were an accident.",
      "One or more of your parents were cursed by a mage or due to the intense hatred of someone they encountered. The curse took their life.",
      "One or more of your parents sold you for coin, or perhaps traded you for some goods or service. Your parents needed the money more than you.",
      "One or more of your parents joined a gang. You saw this gang of en and were sometimes forced to work with them.",
      "One or more of your parents were killed by monsters. It is your decision as to what they may have fallen prey to.",
      "One or more of your parents were falsely executed. They may have been a scapegoat for something or just in the wrong place.",
      "One or more of your parents died of a plague. There was nothing that could be done but try to ease their passing.",
      "One or more of your parents defected to Nilfgaard. They may have been given a deal for information or they may just have jumped the border.",
      "One or more of your parents were kidnapped by nobles. Likely it was your mother, who attracted the attention of a local lord or his son."
    ],
    [
      "Your father died in one of the Northern Wars. He may have already been in the military or he may have been conscripted into service during that war.",
      "One or more of your parents were poisoned. This may have been the work of a professional rival, or it may have been to get your parents out of the way.",
      "The secret police took your parent or parents for ‘questioning.’ The next week their bodies were found hung in the streets of the city.",
      "One or more of your parents were killed by a rogue mage. Most likely they tried to turn the mage in question in to the Empire and paid the price.",
      "One or more of your parents were imprisoned for unlawful magic. Maybe they actually commited the crime or maybe it was a setup.",
      "One or more of your parents were exiled to the Korath Desert. Likely they committed a major crime but killing them would cause trouble.",
      "One or more of your parents were cursed by a mage. The mage likely had a vendetta against them.",
      "Your parents simply lef you one day. You may not even know why they did it. One day your parents just disappeared.",
      "One or more of your parents were enslaved. They either commited a crime against the Empire or were set up by a rival.",
      "One or more of your parents were sent to the North as double agents. You likely don’t even know where they are now, but they’re serving the Emperor."
    ],
    [
      "One or more of your parents were accused of being Scoia’tael. The people around you give your parents sidelong glances.",
      "One or more of your parents turned on your own people and sold out the elder races to the humans. Your parents are unwelcome in your homeland.",
      "One or more of your parents killed themselves out of despair. With no hope of regaining the glory of the past, they gave up and ended it.",
      "While traveling, one or more of your parents fell prey to human racism. They died in a pogrom and their bodies were displayed on pikes.",
      "One or more of your parents have become obssessed with regaining the former glory of their race. They sacrifice everything for this cause.",
      "One or more of your parents were exiled from your homeland. There are many possible reasons, from crime to dissenting opinons.",
      "One or more of your parents were cursed. You can decide what this curse is or, the Game Master can decide.",
      "Your parents gave you to another family so that you could survive, because they couldn’t care for you.",
      "One or more of your parents joined the Scoia’tael in an attempt to get revenge on the humans who they see as ruining their lives.",
      "One or more of your parents died in an ‘accident’. Most likely they made a powerful enemy that finally found a way to get rid of them."
    ]
  ],
  "29a": [
    [
      "Aristocracy You grew up in a noble manor with servants to wait on you, but you were always expected to behave and impress. Starting Gear: Paper of Nobility (+2 Reputation)",
      "Adopted by a Mage You were given to a mage at a young age. You lived in comfort but barely saw your caretaker, who was always busy. Starting Gear: A Chronicle (+1 Education)",
      "Knights You grew up in a manor where you learned to be a proper lady or lord. Your fate was set from birth. Starting Gear: Personal Heraldry (+1 Reputation)",
      "Merchant Family You grew up among merchants and you were always surrounded by yelling, haggling, and money. Starting Gear: 2 Acquaintances",
      "Artisan Family You grew up in an artisan’s workshop. Your days were filled with the incessant sounds of creation, and of en long. Starting Gear: 3 Common Diagrams/Formulae",
      "Entertainer Family You grew up with a band of performers. You may have traveled or you may have performed at a theater. Starting Gear: 1 Instrument & 1 Friend",
      "Entertainer Family You grew up with a band of performers. You may have traveled or you may have performed at a theater. Starting Gear: 1 Instrument & 1 Friend",
      "Peasant Family You grew up on a farm in the countryside. You didn’t have much to your name and your life was simple, but dangerous. Starting Gear: A Lucky Token (+1 Luck)",
      "Peasant Family You grew up on a farm in the countryside. You didn’t have much to your name and your life was simple, but dangerous. Starting Gear: A Lucky Token (+1 Luck)",
      "Peasant Family You grew up on a farm in the countryside. You didn’t have much to your name and your life was simple, but dangerous. Starting Gear: A Lucky Token (+1 Luck)"
    ],
    [
      "Aristocracy You grew up in a manor, training to be well-versed in the world of the court. The luxury was just your incentive. Starting Gear: Paper of Nobility (+2 Reputation)",
      "High Clergy You were raised among the clergy of the Great Sun. You grew up pious and always aware that the Church would guide you. Starting Gear: A Holy Symbol (+1 Courage)",
      "Knights You grew up knowing that your duty was to the Emperor, and that all of your luxury was a reward for your eventual service. Starting Gear: Personal Heraldry (+1 Reputation)",
      "Artisan Family You grew up in an artisan’s shop, learning to craft products for sale around the world. You learned the value of quality. Starting Gear: 3 Common Diagrams/Formulae",
      "Merchant Family You grew up selling products all around the Empire. You saw all kinds exotic of goods from all around the world. Starting Gear: 2 Acquaintances",
      "Born into Servitude You were born into servitude and lived in simple quarters. You owned very little and toiled of en. Starting Gear: A trained bird or serpent",
      "Born into Servitude You were born into servitude and lived in simple quarters. You owned very little and toiled of en. Starting Gear: A trained bird or serpent",
      "Peasant Family You grew up on one of the thousands of farms across the Empire. You had little to your name but life was simple. Starting Gear: A Lucky Token (+1 Luck)",
      "Peasant Family You grew up on one of the thousands of farms across the Empire. You had little to your name but life was simple. Starting Gear: A Lucky Token (+1 Luck)",
      "Peasant Family You grew up on one of the thousands of farms across the Empire. You had little to your name but life was simple. Starting Gear: A Lucky Token (+1 Luck)"
    ],
    [
      "Aristocracy You grew up in a palace and were constantly reminded of the glory of the past. You were expected to live up to the legacy. Starting Gear: Paper of Nobility (+2 Reputation)",
      "Noble Warrior You grew up as a noble warrior’s child, expected to rise to your family’s reputation and to never dishonor your heritage. Starting Gear: Personal Heraldry (+1 Reputation)",
      "Merchants You grew up among traveling merchants. Life was difficult sometimes but non-human craft s are always valuable. Starting Gear: 2 Acquaintances",
      "Scribe Family You grew up as the child of scribes, recording and protecting as much elderfolk history as possible. Starting Gear: A Chronicle (+1 Education)",
      "Entertainers You grew up singing songs and performing plays. You worked backstage, helped write songs, and fixed instruments. Starting Gear: 1 Instrument & 1 Friend",
      "Artisan Family You grew up in a family of artisans, visiting ancient palaces for inspiration and spending hours every day on projects. Starting Gear: 3 Common Diagrams/Formulae",
      "Artisan Family You grew up in a family of artisans, visiting ancient palaces for inspiration and spending hours every day on projects. Starting Gear: 3 Common Diagrams/Formulae",
      "Lowborn Family You grew up in a lowborn family, tending to the manors of others or working small jobs around your home city. Starting Gear: A Lucky Token (+1 Luck)",
      "Lowborn Family You grew up in a lowborn family, tending to the manors of others or working small jobs around your home city. Starting Gear: A Lucky Token (+1 Luck)",
      "Lowborn Family You grew up in a lowborn family, tending to the manors of others or working small jobs around your home city. Starting Gear: A Lucky Token (+1 Luck)"
    ]
  ],
  "30a": [
    [
      "A Church You grew up with influence from your local religion and spent hours a day at church. Gear: A Holy Text",
      "An Artisan Your greatest influence was an artisan who taught you to appreciate art and skill. Gear: A Token You Made",
      "A Count Your greatest influence was a count or countess who taught you how to compose yourself. Gear: A Silver Ring",
      "A Mage Your greatest influence was a mage who taught you not to fear magic and to always question. Gear: A Small Pendant",
      "A Witch Your greatest influence was a village witch who taught you the importance of knowledge. Gear: A Black Magic Doll",
      "A Cursed Person Your greatest influence was a cursed person who taught you to never judge others too harshly. Gear: A Carved Totem",
      "An Entertainer Your greatest influence was an entertainer who taught you plenty about showmanship. Gear: A Playbill or Ticket",
      "A Merchant Your greatest influence was a merchant who taught you how to be shrewd and clever. Gear: A Coin You Earned",
      "A Criminal Your greatest influence was a criminal who taught you how to take care of yourself. Gear: A Mask",
      "A Man At Arms Your greatest influence was a soldier who taught you how to defend yourself. Gear: A Battle Trophy"
    ],
    [
      "The Cult of the Great Sun Your greatest influence was the Church. You spent years learning chants and rituals. Gear: A Ceremonial Mask",
      "An Outcast Your greatest influence was a social outcast who taught you to always question society. Gear: A Bright Colorful Badge",
      "A Count Your greatest influence was a count who taught you how to lead and instill order. Gear: A Silver Necklace",
      "A Mage Your greatest influence was a mage who taught you the importance of order and caution. Gear: An Emblem",
      "A Solicitor Your greatest influence was an imperial detective. You spent a lot of time solving mysteries. Gear: A Magnifying Lens",
      "A Mage Hunter Your greatest influence was a mage hunter who taught you to be cautious of magic and mages. Gear: A Ring with Dimeritium",
      "A Man At Arms Your greatest influence was a soldier who shared stories of danger and excitement. Gear: A Trophy of Battle",
      "An Artisan Your greatest influence was an artisan who taught you to appreciate skill and precision. Gear: A Trinket You Made",
      "A Sentient Monster Your greatest influence was a sentient monster that taught you that not all monsters are evil. Gear: A Strange Totem",
      "An Entertainer Your greatest influence was an entertainer who taught you to express yourself. Gear: A Token from a Fan"
    ],
    [
      "A Human Your greatest influence was a human who taught you that sometimes racism is unfounded. Gear: A Straw Doll",
      "An Artisan Your greatest influence was an artisan who taught you to appreciate great elderfolk art. Gear: A Small Token You Made",
      "A Noble Warrior Your greatest influence was a War Dancer or a Mahakaman Defender who taught you honor. Gear: A Token of Battle",
      "A Highborn Your greatest influence was a highborn who taught you pride and how to comport yourself. Gear: A Signet Ring",
      "An Entertainer Your greatest influence was an entertainer who taught you the importance of happiness and beauty. Gear: A Playbill or Ticket",
      "A Raider Your greatest influence was a raider who taught you that you have the right to take what you need. Gear: A Satchel",
      "A Sage Your greatest influence was a sage who taught you about the importance of elderfolk history. Gear: A Book of Tales",
      "A Criminal your greatest influence was a criminal who taught you to follow your own rules. Gear: A Mask",
      "A Hunter Your greatest influence was a hunter who taught you how to survive in the wilderness. Gear: A Trophy of a Hunt",
      "A Lowland Farmer Your greatest influence was a lowland farmer who taught you how to live happily. Gear: A Farmer’s Spade"
    ]
  ],
  "31b": [
    [
      "Male",
      "Female",
      "Male",
      "Female",
      "Male",
      "Female",
      "Male",
      "Female",
      "Male",
      "Female"
    ],
    [
      "Younger",
      "Younger",
      "Younger",
      "Younger",
      "Younger",
      "Older",
      "Older",
      "Older",
      "Older",
      "Twin"
    ],
    [
      "Wants You Dead",
      "Can’t Stand You",
      "Jealous of You",
      "No Feelings About You",
      "No Feelings About You",
      "No Feelings About You",
      "No Feelings About You",
      "Likes You",
      "Looks Up To You",
      "Possessive of You"
    ],
    [
      "Shy",
      "Aggressive",
      "Kind",
      "Strange",
      "Thoughtful",
      "Talkative",
      "Romantic",
      "Stern",
      "Depressive",
      "Immature"
    ]
  ],
  "32a": [
    [
      "Fortune or Misfortune",
      "Fortune or Misfortune",
      "Fortune or Misfortune",
      "Fortune or Misfortune",
      "Allies and Enemies",
      "Allies and Enemies",
      "Allies and Enemies",
      "Romance",
      "Romance",
      "Romance"
    ]
  ],
  "33a": [
    [
      "Jackpot Some major event or stroke of luck brought you 1d10x100 crowns.",
      "Find a Teacher You trained with a teacher. Gain +1 in any INT skill or start a new INT skill at +2.",
      "A Noble Owes You Something you did gained you 1 favor from a nobleman/noblewoman.",
      "Find a Combat Teacher You trained with a soldier. Gain +1 in any combat skill or start a new combat skill at +2.",
      "A Witcher Owes You You encountered a witcher at some point and managed to garner a favor from them.",
      "Fell in with Bandits You fell in with a bandit gang. Once per month you can ask these bandits for 1 favor.",
      "Tamed a Wild Animal You tamed a wild animal you encountered in the wilderness. Roll 1d10. 1-7: Wild Dog (See Dog on Pg.310), 8-10: Wolf (See Wolf on Pg.286).",
      "A Mage Owes You You managed to garner 1 favor from a powerful mage you helped.",
      "Blessed by a Priest You were given a holy symbol that you can show to people of that faith to gain a +2 to Charisma with them.",
      "Knighted You were knighted for valor in a random kingdom. In this kingdom you gain +2 reputation and are recognized as a knight."
    ]
  ],
  "33b": [
    [
      "Debt You fell deeply into debt to the tune of 1d10x100 crowns.",
      "Imprisonment Something you did (or a false acusation) had you imprisoned for 1d10 months.",
      "Addiction You contracted an addiction. You can choose. See the sidebar for addiction rules.",
      "Lover, Friend or Relative Killed Roll 1d10. 1-5: They died in an accident, 6-8: They were murdered by monsters, 9-10: They were murdered by bandits.",
      "False Accusation Roll 1d10. 1-3: The accusation is theft , 4-5: It’s cowardice or betrayal, 6-8: It’s murder, 9: It’s rape, 10: It’s illegal witchcraft .",
      "Hunted by the Law Roll 1d10. 1-3: It’s just a few of guards, 4-6: It’s an entire small town, 7-8: It’s a major city, 9-10: A whole kingdom is after you.",
      "Betrayal Roll 1d10. 1-3: You are being blackmailed, 4-7: A secret was exposed, 8-10: You were betrayed by someone very close to you.",
      "Accident Roll 1d10. 1-4: You were disfigured. Change your social standing to feared, 5-6: You were healing for 1d10 months, 7-8: You lost a 1d10 months of memory from that year, 9-10: You suffer from horrible nightmares (7 in 10 chance each time you sleep).",
      "Mental or Physical Incapacitation Roll 1d10. 1-3: You were poisoned; permanently lose 5 HP, 4-7: You suffer from anxiety attacks and must make Stun saves (every 5 rounds) in times of stress, 8-10: You have a major psychosis. You hear voices and are violent, irrational, and depressive. The GM controls these voices.",
      "Cursed You have been cursed. See the Curse section on pg.230 to determine the details."
    ]
  ],
  "34a": [
    [
      "Male",
      "Female",
      "Male",
      "Female",
      "Male",
      "Female",
      "Male",
      "Female",
      "Male",
      "Female"
    ],
    [
      "A Bounty Hunter",
      "A Mage",
      "A Mentor or Teacher",
      "A Childhood Friend",
      "A Craftsman",
      "An Old Enemy",
      "A Duke/Duchess",
      "A Priest/Priestess",
      "A Soldier",
      "A Bard"
    ],
    [
      "Saved Them from Something",
      "Met in a Tavern",
      "They Saved You from Something",
      "They Hired You for Something",
      "You Were Trapped Together",
      "You Were Forced to Work Together",
      "You Hired Them for Something",
      "You Met While Drunk and Hit It Off",
      "You Met While Traveling",
      "You Fought Together"
    ]
  ],
  "34b": [
    [
      "Acquaintances",
      "Acquaintances",
      "Acquaintances",
      "Acquaintances",
      "Friends",
      "Friends",
      "Close Friends",
      "Close Friends",
      "Inseperable",
      "Bound By Bond"
    ]
  ],
  "34c": [
    [
      "The Northern Kingdoms",
      "The Northern Kingdoms",
      "The Northern Kingdoms",
      "The Empire of Nilfgaard",
      "The Empire of Nilfgaard",
      "The Empire of Nilfgaard",
      "Elder Lands",
      "Elder Lands",
      "Elder Lands",
      "Beyond the Boundaries"
    ]
  ],
  "35a": [
    [
      "Male",
      "Female",
      "Male",
      "Female",
      "Male",
      "Female",
      "Male",
      "Female",
      "Male",
      "Female"
    ],
    [
      "Ex-Friend",
      "Ex-Lover",
      "Relative",
      "Childhood Enemy",
      "A Cultist",
      "A Bard",
      "A Soldier",
      "A Bandit",
      "A Duke/Duchess",
      "A Mage"
    ],
    [
      "Assaulted the Offended Party",
      "Caused the Loss of a Loved One",
      "Caused Major Humiliation",
      "Caused a Curse",
      "Accused of Illegal Witchcraf",
      "Turned Down Romantically",
      "Caused a Terrible Wound",
      "Blackmail",
      "Foiled Plans",
      "Caused a Monster Attack"
    ]
  ],
  "35b": [
    [
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10"
    ],
    [
      "They/You Have Mostly Forgotten",
      "They/You Have Mostly Forgotten",
      "They/You Plan to Backstab",
      "They/You Plan to Backstab",
      "They/You Will Attack If Encountered",
      "They/You Will Attack If Encountered",
      "They/You Will Hunt for Revenge",
      "They/You Will Hunt for Revenge",
      "They/You Are Out for Blood",
      "They/You Are Out for Blood"
    ],
    [
      "Social Power",
      "Social Power",
      "Knowledge",
      "Knowledge",
      "Physical",
      "Physical",
      "Minions",
      "Minions",
      "Magic",
      "Magic"
    ]
  ],
  "36a": [
    [
      "A Happy Love Affair",
      "A Romantic Tragedy",
      "A Romantic Tragedy",
      "A Romantic Tragedy",
      "A Problematic Love",
      "A Problematic Love",
      "Whores and Debauchery",
      "Whores and Debauchery",
      "Whores and Debauchery",
      "Whores and Debauchery"
    ]
  ],
  "36b": [
    [
      "Your Lover was captured by bandits some time ago and is still their captive.",
      "Your Lover mysteriously vanished one day and you don’t know where they went.",
      "Your Lover was imprisoned or exiled for crimes they may not have commited.",
      "Your Lover was taken from you by a powerful curse.",
      "Something got between you and your Lover and you were forced to kill them.",
      "Your Lover comitted suicide. You may not know why they did it.",
      "Your Lover was kidnapped by a noble and made into a concubine.",
      "A rival cut you out of the action and stole your Lover’s affection.",
      "Your Lover was killed by monsters. It may have been an accident or planned.",
      "Your Lover is a mage, a witcher, or a sentient monster, dooming the romance."
    ]
  ],
  "36c": [
    [
      "Your Lover’s family or friends hate you and do not condone your romance.",
      "Your Lover works as a whore for a living and refuses to give up their job.",
      "Your Lover is under a minor curse such as paranoia or horrible nightmares.",
      "Your Lover slept around and refused to stop when you found out.",
      "Your Lover is insanely jealous and can’t stand you being around any possible rival.",
      "You fight constantly and nothing can stop it for long. You always descend into screaming.",
      "You’re professional rivals of some sort. You steal customers from each other of en.",
      "One of you is human and the other is non-human, making your life difficult.",
      "Your Lover is already married. They may or may not be willing to leave their spouse.",
      "Your friends or family hate your Lover and do not condone your romance."
    ]
  ],
  "37a": [
    [
      "A Uniform",
      "Traveling Clothing",
      "Fancy Clothing",
      "Ragged Clothing",
      "Utilitarian Clothing",
      "Traditional Clothing",
      "Revealing Clothing",
      "Heavy Clothing",
      "Strange Clothing",
      "Flamboyant Clothing"
    ],
    [
      "Secretive",
      "Rebellious",
      "Violent",
      "Idealistic",
      "Contemplative",
      "Stern",
      "Deceptive",
      "Friendly",
      "Arrogant",
      "Nervous"
    ],
    [
      "Long & Loose",
      "Cropped Short",
      "Self-Cut Short",
      "Braided",
      "Long & Wild",
      "Bald",
      "Uniformly Short",
      "Ragged & Messy",
      "Complicated Hairstyle",
      "Shaven Sides"
    ],
    [
      "Trophies",
      "Rings & Jewlery",
      "Trinkets",
      "Tattoos",
      "War Paint",
      "Shadowy Cloak",
      "Bright Bandanas",
      "Eye Patch",
      "Furs",
      "Insignias & Plaques"
    ]
  ],
  "37b": [
    [
      "A Parent",
      "A Sibling",
      "A Lover",
      "A Friend",
      "Yourself",
      "A Pet",
      "A Mentor",
      "A Public Figure",
      "A Personal Hero",
      "No One"
    ],
    [
      "Money",
      "Honor",
      "Your Word",
      "Hedonistic Pursuits",
      "Knowledge",
      "Vengeance",
      "Power",
      "Love",
      "Survival",
      "Friendship"
    ],
    [
      "People Are Tools to Be Used",
      "Our Kind Are Fine but Plough the Rest",
      "People Can Never Be Trusted",
      "People Have to Prove Themselves",
      "Neutral",
      "Neutral",
      "People Are Great",
      "Everyone Deserves to Die",
      "People Are Hedonistic Swine",
      "All Life Is Valuble"
    ]
  ],
  "241a": [
    [
      "Given a Child by the Law of Surprises Along your travels you invoked the Law of Surprises and received a child. They may have been a boy, in which case they were made into a witcher, or a girl, in which case their fate was up to you.",
      "Hunted by a Sentient Monster The tables turned during one of your hunts. Sentient monsters like grave hags and katakan can be dangerous quarry, and you wound up becoming the hunted for a stressful night.",
      "Fought Alongside a Knight You did battle alongside a noble knight. This may have been against both of your wishes or even an accident, but fighting beside a noble changed your outlook on knights and your job as a witcher.",
      "Captured by a Mage for Testing Mages lust after the secrets of Witcher mutations. At some point in your life, you were captured by a mage who experimented on you in an attempt to reverse-engineer them.",
      "Worked for a Nobleman For a time you worked for a nobleman. The pay was good, but it was strange and aggravating to have to hide most of your actions to avoid shaming the family by bringing their secrets to light.",
      "Went Beyond the Boundaries Once, you traveled beyond the borders of the Continent—past the Dragon Mountains, the Tir Tochair or Blue Mountains, or the Great Sea. You have seen far lands unknown to most others.",
      "Meaningful Romance Most witchers remain neutral and avoid meaningful relationships. However, this didn’t stop you. You fell in love and actually considered settling down. It still occurs to you sometimes.",
      "Fought for your Keep You fought at a siege of your keep. You were outnumbered and overpowered, but you stayed nonetheless. You survived the siege with serious wounds, but saw your brethren dying around you.",
      "Gained Infamy After helping a city with a monster, the people became afraid and turned on you. They might have even tried to kill you. Either way, you’ve seen what kind of reward you can expect from people.",
      "Gained Fame You were well-received in a town after helping them with a monster. You didn’t expect free drinks or women casting you glances, but that’s what you got. You haven’t seen such kindness again, but it was heartening."
    ]
  ],
  "241b": [
    [
      "Became a Personal Witcher You signed on to work for a merchant group, noble house, or important person as a personal witcher. You work for modest pay and hunt what they tell you to hunt. Mostly it’s monsters...",
      "Looking For Work The hard life of a witcher continues. You spend a lot of time on the road, lamenting the efficiency of your kind and the extinction of monsters. You travel constantly and never settle down.",
      "Became a Hermit You gave up on the life of a witcher and traveled out into the wilderness. Now you live as a hermit in the wilds. Only now that monsters are returning have you started to venture out again.",
      "Became a Hermit You gave up on the life of a witcher and traveled out into the wilderness. Now you live as a hermit in the wilds. Only now that monsters are returning have you started to venture out again.",
      "Became a Hermit You gave up on the life of a witcher and traveled out into the wilderness. Now you live as a hermit in the wilds. Only now that monsters are returning have you started to venture out again.",
      "Became a Hermit You gave up on the life of a witcher and traveled out into the wilderness. Now you live as a hermit in the wilds. Only now that monsters are returning have you started to venture out again.",
      "Became a Hermit You gave up on the life of a witcher and traveled out into the wilderness. Now you live as a hermit in the wilds. Only now that monsters are returning have you started to venture out again.",
      "Became a Hermit You gave up on the life of a witcher and traveled out into the wilderness. Now you live as a hermit in the wilds. Only now that monsters are returning have you started to venture out again.",
      "Turned to a Normal Life You’ve tried for decades to leave the witcher life behind. It’s difficult, since people won’t ever really accept you, but you have managed to cobble together an almost normal life. Good luck.",
      "Became a Dangerous Criminal Eventually all the negativity and thankless people got to you— you decided that with fewer and fewer monsters, it was time to start hunting people. You can determine what you do to survive."
    ]
  ],
  "243a": [
    [
      "Law of Surprises You invoked the Law of Surprises during that decade. Roll 1d10 to see what you got in return. 1: a baby, 2: a dog, 3: a horse, 4: a new plow, 5: a cat, 6: a barrel of ale, 7: a piece of jewelery worth 1d6x10 crowns, 8: a weapon worth up to 500 crowns, 9: an ox, 10: a mule.",
      "Romance You found a lover who saw past your mutations and desensitization. Somehow you managed to make a meaningful connection with a person. Roll 1d10. 1-6: it lasted a few weeks, 7-8: it lasted a few months, 9-10: it’s still going, on and off .",
      "Windfall You raked in a suprisingly large amount of coin that decade. You managed to not only pay for alchemy ingredients and repairs to your gear, but also put some coin aside for a legitimate savings. You gain 1d10x100 crowns.",
      "A Noble Owes You You performed a task for a noble. It may have been legal, it may have been illegal— either way, the noble you helped out owes you big and knows you’ll come to collect someday. You can invoke this favor at any time but it must be reasonable (GM’s discretion).",
      "Witcher Secrets Passed Down Along your journeys you met with and traveled with another witcher. This witcher taught you and shared some long-lost knowledge. You gain a witcher diagram: a potion, oil, or decoction of your choice.",
      "Knighted For Valor At some point that decade, you fought bravely to defend a country. You may have gone to protect someone or you may just have been in the right place at the right time. For this great deed, you were knighted by a king/queen. You gain +1 Reputation in one country of your choice.",
      "Fell in with Bandits You fell in with a group of bandits or scoia’tael while on a hunt. You may not have agreed with their methods, but they didn’t bother you and you didn’t bother them. You even shared some drinks. You can ask them for a favor once a month as long as it’s reasonable (GM’s discretion).",
      "Explored a Ruin You had to hunt a monster through a large and complex ruin. Along the way you found something useful. Roll 1d10. 1-2: elven enhancement, 3-4: elven messer, 5-6: dwarven enhancement, 7-8: gnomish hand crossbow, 9-10: dwarven cloak.",
      "A Mage Owes You During this decade you did a favor for a mage. You may have gathered monster parts for their experiments, let them study you, or even captured a monster alive for them. Either way, the mage now owes you one favor in return as long as it’s reasonable (GM’s discretion).",
      "Found a Teacher You studied under a mentor. You spent many weeks learning, practicing, and looking to your mentor for guidance. It was a strange experience. You may gain +1 in any INT skill or start a new INT skill at +2."
    ]
  ],
  "244a": [
    [
      "Bandit Attack",
      "Bandit Attack",
      "Bandit Attack",
      "Monster Attack",
      "Monster Attack",
      "Monster Attack",
      "Casualty of War",
      "Casualty of War",
      "Casualty of War",
      "Peaceful Death"
    ]
  ],
  "244b": [
    [
      "Male",
      "Male",
      "Male",
      "Male",
      "Male",
      "Female",
      "Female",
      "Female",
      "Female",
      "Female"
    ],
    [
      "A Bounty Hunter",
      "A Mage",
      "A Mentor or Teacher",
      "A Childhood Friend",
      "A Craftsman",
      "An Old Enemy",
      "A Duke/Duchess",
      "A Priest/Priestess",
      "A Soldier",
      "A Bard"
    ],
    [
      "Saved Them from Something",
      "Met in a Tavern",
      "They Saved You from Something",
      "They Hired You for Something",
      "You Were Trapped Together",
      "You Were Forced to Work Together",
      "You Hired Them for Something",
      "You Met While Drunk and Hit It Off",
      "You Met While Traveling",
      "You Fought Together"
    ]
  ],
  "244c": [
    [
      "Aquaintances",
      "Aquaintances",
      "Aquaintances",
      "Aquaintances",
      "Aquaintances",
      "Aquaintances",
      "Friends",
      "Friends",
      "Friends",
      "Bound By Bond"
    ]
  ],
  "245a": [
    [
      "Specter",
      "Cursed One",
      "Hybrid",
      "Insectoid",
      "Elementa",
      "Relict",
      "Ogroid",
      "Draconid",
      "Necrophage",
      "Vampire"
    ]
  ],
  "245b": [
    [
      "A Forest",
      "A Building",
      "An Abandoned Building",
      "A Coast",
      "The Mountains",
      "The City",
      "A Graveyard",
      "A Hamlet",
      "Along the River",
      "A Cave"
    ]
  ],
  "245c": [
    [
      "Yes",
      "Yes",
      "Yes",
      "Yes",
      "No",
      "No",
      "No",
      "No",
      "No",
      "No"
    ]
  ],
  "245d": [
    [
      "The Monster Was Fake",
      "It Was All a Curse",
      "The Monster Was Already Dead",
      "It Wasn’t What You Thought",
      "Your Employer Wanted It Caught",
      "The Employer Is to Blame For It All",
      "The Monster Was Harmless",
      "It Was a Trap For You",
      "It Was More Than You Were Told",
      "A Mage Was Behind It All"
    ]
  ],
  "245e": [
    [
      "Got Your Money and Lef",
      "Got Your Money and Lef",
      "Employer Refused To Pay",
      "Employer Refused To Pay",
      "Employer Paid You in Trade",
      "Employer Paid You in Trade",
      "It Was a Particularly Tough Fight",
      "It Was a Particularly Tough Fight",
      "It Was a Suprisingly Easy Fight",
      "It Was a Suprisingly Easy Fight"
    ]
  ],
  "246a": [
    [
      "Events",
      "Events",
      "Events",
      "Wounds",
      "Wounds",
      "Wounds",
      "Enemies",
      "Enemies",
      "Enemies",
      "Enemies"
    ]
  ],
  "246b": [
    [
      "Male",
      "Male",
      "Female",
      "Female",
      "Male",
      "Male",
      "Female",
      "Female",
      "Male",
      "Male"
    ],
    [
      "Nobleman",
      "Nobleman",
      "Mercenary",
      "Mercenary",
      "Soldier",
      "Soldier",
      "Merchant",
      "Merchant",
      "Criminal",
      "Criminal"
    ],
    [
      "They Slandered You",
      "They Slandered You",
      "You Foiled Their Plan",
      "You Foiled Their Plan",
      "They Betrayed You",
      "They Betrayed You",
      "You Killed Their Kin",
      "You Killed Their Kin",
      "They Cheated You",
      "They Cheated You"
    ],
    [
      "Social Standing",
      "Social Standing",
      "Knowledge",
      "Knowledge",
      "Physical",
      "Physical",
      "Minions",
      "Minions",
      "Magic",
      "Magic"
    ],
    [
      "Mostly Forgotten",
      "Mostly Forgotten",
      "Backstabbing",
      "Backstabbing",
      "Outright Violent",
      "Outright Violent",
      "Hunting Revenge",
      "Hunting Revenge",
      "Out For Blood",
      "Out For Blood"
    ]
  ],
  "246c": [
    [
      "Debt Through broken gear, gwent matches, or the like you’ve grown a 1d10x100 crown debt to an establishment or noble house.",
      "Sentient Monster Escaped A troll, katakan, werewolf, or other sentient monster you were hunting escaped you and is wandering free. They may come for you some day.",
      "Addiction You fell on hard times and contracted an addiction (pick your poison). See addiction rules on pg.32 for more information.",
      "Imprisoned You spent 1d10 years of that decade in a prison due to false accusation, or perhaps an actual crime that you committed.",
      "Falsely Accused Either someone wants you gone or you were an easy scapegoat. Roll 1d10. 1-3: theft , 4-5: betrayal, 6-8: murder, 9: rape, 10: illegal witchcraft .",
      "Betrayed A friend or lover has betrayed you. Roll 1d10. 1-3: you were blackmailed, 4-7: a secret was exposed, 8-10: you were attacked.",
      "Friend or Lover Killed Someone close to you was killed. Roll 1d10. 1-3: they were killed by a monster, 4-6: they were executed, 7-8: they were murdered, 9-10: they were poisoned.",
      "Outlawed in a Kingdom You were outlawed from a country after either heinous acts against the kingdom or false accusations. In this kingdom, you are wanted by the Guard.",
      "Manipulated You were manipulated into breaking your neutrality. You decide how it happened, but anyone who knows your reputation knows you aren’t neutral.",
      "Cursed You were afflicted by a curse. The curse is lef up to your GM. The GM must also decide how you can end it. They are not required to tell you, however."
    ],
    [
      "Stiff Knee (-1 SPD) A horrible wound to your leg lef it shattered and nearly unrepairable. Even after surgery and a regimen of witcher potions, it has never been the same.",
      "Damaged Eye (-1 Sight Awareness) Usually witchers are fast enough to avoid a vital strike, but some monsters are too fast. A shot to your eye lef it mildly hazy.",
      "Stiff Arm (-1 Melee with that arm) A shattering blow to your arm lef you with weeks of recovery and a stiffarm. You can still hold a sword and fight, but the stiffness always aggravates you.",
      "Damaged Fingers (Can’t do signs with that hand) It may have been the result of torture or just a very unlucky strike to that hand in combat, but its fingers are stiffand awkward.",
      "Embedded Arrowhead (-1 Physique) A marksman’s shot and a barbed head lef an arrowhead deep in your body, lodged in your muscle. Strenuous lif ing has been painful ever since.",
      "Wheeze (-5 Stamina) You may have been stabbed in the lung or inhaled a toxic gas. Either way, your lungs have been damaged; breathing normally is somewhat difficult.",
      "Huge Scar (-2 Charm & Seduction) It’s not uncommon for a witcher’s body to be a patchwork of scars. However you have sustained a blow that disfigured your face.",
      "Damaged Nose (-2 Scent Tracking) A number of punches to the face in bar fights (or toxic gases) have damaged your nose and nearly robbed you of your scent tracking.",
      "Venom Damage (-5 Health) Toxins that once coursed though you lef a patchwork of blackened veins around the wound and weakened your body.",
      "Half Deafened (-1 Hearing Awareness) Many monsters use deadly sonic attacks. You were lucky enough to survive one, but your ears will never be the same."
    ]
  ],
  "246d": [
    [
      "Casualty of War",
      "Casualty of War",
      "Casualty of War",
      "You Killed Them",
      "You Killed Them",
      "You Killed Them",
      "Monster Attack",
      "Monster Attack",
      "Monster Attack",
      "Died Peacefully"
    ]
  ],
  "m19a": [
    [
      "The Northern Realms (Kovir & Poviss or The Hengfors League)",
      "The Northern Realms (Redania or Kaedwen)",
      "The Northern Realms (Aedirn, Lyria & Rivia, or Temeria)",
      "The Northern Realms (Cidaris, Kerack, or Verden)",
      "Skellige",
      "Nilfgaard (Cintra, Angren, or Nazair)",
      "Nilfgaard (Mettina, Toussaint, or Mag Turga)",
      "Nilfgaard (Gheso, Ebbing, or Maecht)",
      "Nilfgaard (Etolia, Gemmera, or Vicovaro)",
      "Nilfgaard (The Heart of Nilfgaard)"
    ]
  ],
  "m19b": [
    [
      "Tiny",
      "Small",
      "Small",
      "Medium",
      "Medium",
      "Medium",
      "Medium",
      "Large",
      "Large",
      "Huge"
    ],
    [
      "Conservative",
      "Aggressive",
      "Strange",
      "Kind",
      "Depressive",
      "Stern",
      "Immature",
      "Supportive",
      "Tight Knit",
      "Calm"
    ],
    [
      "Aristocracy",
      "Artisans",
      "Knights",
      "Merchants",
      "Peasants",
      "Slaves or Prisoners",
      "Priests",
      "Mages",
      "Entertainers",
      "Academics"
    ]
  ],
  "m20a": [
    [
      "Catastrophe (Subtract 3 from your next Lifepath roll) The discovery of your magic was tied to an unfortunate catastrophe when you were young. One day, unaware of your connection to Chaos, you let your emotions get the better of you. You may have burned your parents alive, triggered a cave-in, or frozen another child solid.",
      "Accidental Curse (Subtract 2 from your next Lifepath roll) The discovery of your magic was tied to a powerful hatred. Without really planning on it, you lashed out at someone in your early childhood and cursed them. A witcher may have lifetd the curse—or maybe it still plagues them to this day.",
      "Discovered by a Mage When you were young, a mage came to your home and spoke with your parents privately. They explained to your parents that you had a magical gift and without proper training you would become a danger to everyone.",
      "Inspired by a Mage One day you were treated to a demonstration by a traveling mage who showed you the wonders of magic. Afetr the mage’s demonstration, you tried to copy them and found that you had a gift. Your inspiration to study magic was all according to the plans of the mage.",
      "Terrifying Magical Development Your magic developed in the form of a small magical trait and expanded from there. One day you performed a small magical effect while playing and the event scared the hell out of you. You had no idea how it happened or what might happen if you tried to do it again.",
      "Joyous Magical Development Your magic developed in the form of a small magical trait and expanded from there. One day you figured out how to perform a small magical effect and you quickly showed it offto your family and friends.",
      "Press-ganged by a Mage A traveling mage saw potential in you and decided it was their duty to take you away to train. They may have intimidated your family into giving you over, or they may have directly stolen you. But in the end, you were taken to train against your will.",
      "Bought by a Mage A traveling mage saw your potential while passing through your hometown and made an offer to your parents. You may not even know how much you were worth to your parents, but a price was agreed upon and you were taken away by the mage.",
      "Grudge-born Curse (Subtract 2 from your next Lifepath roll) Your gift became apparent when you cursed someone in your hometown. A grudge you held against this person grew and festered just below the surface until it eventually became powerful enough to draw magic from the beyond and formed a terrible curse.",
      "Catastrophe (Subtract 3 from your next Lifepath roll) You learned you had magical capability at a young age but kept it hidden and tried to study on your own. Inevitably this backfired. You may have set fire to your family home, caused a folod, or summoned a dangerous storm. Either way, everything came crashing down."
    ]
  ],
  "m21a": [
    [
      "Your family cast you out.",
      "Your family became terribly scared of you.",
      "Your family tried to sell you to a family of high standing.",
      "Your family immediately sent you to Aretuza or Ban Ard.",
      "Your family tried to ignore your gift.",
      "Your family and friends celebrated your talent."
    ],
    [
      "Your family became terribly scared of you.",
      "Your family tried to ignore your gift.",
      "Your family sent you to train immediately.",
      "Your siblings and friends became horribly jealous.",
      "Your family pushed you to become a great mage.",
      "Your family and friends celebrated your talent."
    ],
    [
      "Your family cast you out.",
      "Your family sent you to the church.",
      "Your family immediately sent you to Gweison Haul.",
      "Your family pushed you to study magic and get into politics.",
      "Your family tried to use your power for themselves.",
      "Your family and friends celebrated your talent."
    ]
  ],
  "m22a": [
    [
      "Spell Backfired A spell you cast backfired horribly. You lower your Vigor Threshold by 1.",
      "Developed a Bond with Another Student You and another student spent time together to unwind. You gain a Mage Ally. Roll on the Ally table on pg. 30 to see how close you are and what their value is.",
      "Got a Rival Expelled You got a rival of yours expelled from Aretuza. You gain a Mage Enemy. Roll on the Grudges table on pg. 28 to see how it’s escalated and what their power is.",
      "Teacher’s Pet You got preferential treatment from a teacher. Start with an extra known Novice spell.",
      "Impressed a Foreign Dignitary You start with +2 Reputation at the court of one kingdom of your choice.",
      "Stole Ritual Components You squirreled away tiny bits of rare ritual components. Start with an extra 100 crowns of components.",
      "Found Blackmail Material on a Teacher You can use this information to force a single favor out of them at the GM’s discretion.",
      "Found Clues on the Location of a Relic Consult with the GM to determine which Relic and what you know.",
      "You Were Sent into the World You were leashed to a mage living outside of Aretuza. Roll a regular life event from the table on pg. 31 of the Core Book. You were made an apprentice (see pg. 23).",
      "Cursed You were cursed, either by your own hand or the ire of another at your school. Work with the GM to pick an appropriate curse from the ones listed on pg. 230 of the Core Book."
    ],
    [
      "Spell Backfired A spell you cast backfired horribly. You lower your Vigor Threshold by 1.",
      "Caught Smuggling You smuggled tomes out of the school and were caught. You were made an apprentice (see pg. 23).",
      "Stole a Spell Scroll Start with a journeyman spell scroll. Work with the GM to determine which spell.",
      "Helped with Unsanctioned Research Roll once on the Knowledge table on pg. 31. If knowledge of this research comes out, you will be in major trouble with Ban Ard Alumni.",
      "Hunted a Monster You went out to hunt a monster in the dense forests of Kaedwen. Gain +1 to Monster Lore.",
      "Miscast You accidentally cast magic on a school member or faculty and ruined their day. Roll on the Grudges table on pg. 28.",
      "Mercenary Work You fought for a minor noble in a land dispute. You kept part of your pay, after the school took its cut of course. Gain 1d6 x 100 crowns.",
      "Cursed You were cursed, either by your own hand or the ire of another at your school. Work with the GM to pick an appropriate curse from the ones listed on pg. 230 of the Core Book.",
      "Secret Society Initiation You were inducted into a secret society within the school. Gain +2 Reputation with the other alumni of Ban Ard.",
      "Translated a Tome You helped translate an old elven tome. You gain +2 to Elder Speech."
    ],
    [
      "Spell Backfired A spell you cast backfired horribly. You lower your Vigor Threshold by 1.",
      "Rule-Breaker You broke one of the many rules of Gweison Haul but were caught in the process. You were made an apprentice (see pg. 23).",
      "Helped Develop Weapons of War for the Empire Start with 1 bomb formula. Work with the GM to determine which bomb.",
      "Law Bringer You helped the authorities with a magic related crime. Gain a +2 Reputation with Nilfgaardian authorities.",
      "Explored the Catacombs You found a scroll in the catacombs of the school. Gain 1 journeyman spell scroll. Work with the GM to determine which spell.",
      "Censorship You were asked to find and erase all traces of a banned work. Its author is now out for revenge. Roll on the Grudges table on pg. 28 to determine who it is.",
      "Helped hunt down a Renegade Mage You helped the Mage Hunters bring in a rogue mage. Gain +1 in any combat skill or start a new combat skill at +2.",
      "Harbored a Renegade Mage You helped shelter a rogue mage. You gain a Mage Ally. Roll on the Ally table on pg. 30 to see how close you are and what their value is.",
      "Church Liaison You were sent to help the Church of the Great Sun with magical matters. You gain a +1 to Charisma, and Social Etiquette.",
      "Better Part of Valor You were trained in the basis of spy work. You gain a +1 to Disguise and can attempt to disguise yourself without a disguise kit at no penalty."
    ],
    [
      "Spell Backfired A spell you cast backfired horribly. You lower your Vigor Threshold by 1.",
      "Dabbled in Dark Magic You have dabbled in Dark Magic and unleashed a demon on the world. You bear the demon’s lucifuge and they always know where you are.",
      "Witcher Target Your unsupervised use of magic caused enough damage that a Cat school witcher was hired to kill you. This witcher is still looking for you.",
      "Apothecary Part of your learning involved being able to diagnose and cure ailments for the people of your community. Gain a +2 to First Aid.",
      "Botanist You tended to your school’s garden. Gain +2 to Wilderness Survival.",
      "Helped Locals with Various Issues You have used your magic to aid a region in need. Your Social Standing is Equal in this area. Work with the GM to determine where this is.",
      "Cursed You were cursed, either by your own hand or the ire of another at your school. Work with the GM to pick an appropriate curse from the ones listed on pg. 230 of the Core book.",
      "Defended a Village from a Monster You used your magic to repel a monster attack from a village. Gain +1 to Monster Lore.",
      "Extracurricular Learning You studied under many mentors, learning as much as you could. Start with an extra Novice spell.",
      "Crafetd your Own Focus You built your first focus item. You gain an Amulet which counts as a Focus (2) item for you."
    ]
  ],
  "m24a": [
    [
      "No",
      "No",
      "No",
      "Yes",
      "Yes",
      "Yes"
    ],
    [
      "No",
      "No",
      "No",
      "No",
      "Yes",
      "Yes"
    ],
    [
      "No",
      "No",
      "Yes",
      "Yes",
      "Yes",
      "Yes"
    ],
    [
      "Yes",
      "Yes",
      "Yes",
      "Yes",
      "Yes",
      "Yes"
    ]
  ],
  "m24b": [
    [
      "Secretive",
      "Rebellious",
      "Violent",
      "Idealistic",
      "Contemplative",
      "Stern",
      "Deceptive",
      "Friendly",
      "Arrogant",
      "Nervous"
    ],
    [
      "Money",
      "Honor",
      "Their Word",
      "Hedonistic Pursuits",
      "Knowledge",
      "Vengeance",
      "Power",
      "Love",
      "Survival",
      "Friendship"
    ],
    [
      "Utilitarian",
      "Ostentatious",
      "Severe",
      "Militaristic",
      "Traditional",
      "Comfortable",
      "Ragged",
      "Unusual",
      "Charming",
      "Foreign"
    ],
    [
      "Arrogance",
      "Politics",
      "Other Races",
      "Mundane People",
      "Violence",
      "Disrespect",
      "Young People",
      "Adversity",
      "Criminals",
      "Disorganization"
    ]
  ],
  "m25a": [
    [
      "Hands On",
      "Patient",
      "Demonstrating",
      "Neglectful",
      "Overbearing",
      "Manipulative"
    ]
  ],
  "m25b": [
    [
      "You shared a touching moment",
      "They used you to achieve a goal",
      "They abused you in some way",
      "They risked their life to help you",
      "They betrayed your trust",
      "They took you to meet your family",
      "They tried to ditch you",
      "They helped you recover from something",
      "They killed or hurt someone close to you",
      "They saved your life"
    ]
  ],
  "m25c": [
    [
      "They were murdered",
      "You poisoned them",
      "You are to marry their child",
      "You are still with your mentor, but as lovers now",
      "You parted ways after a particularly intense argument",
      "You passed all of their tests",
      "They discarded you after you failed them yet again",
      "You became friends and still keep in touch",
      "You killed them in self-defense",
      "You watched in horror as they lost control of their magic and obliterated themselves"
    ]
  ],
  "m27a": [
    [
      "Debt You fell 1d10 x 100 Crowns in debt.",
      "Addiction You developed an addiction to something. You can pick your poison. See Core Book (pg. 32).",
      "Fell Ill You fell ill from a wasting disease. You eventually recovered, but it left behind some lasting fatigue. You lower your STA by 2.",
      "Angered City Folk It might be something you did (or something you didn’t do), but you have riled up the citizens of a major city. If you return to that city, the citizens will immediately see you as a threat or a target.",
      "Accident Roll 1d10. 1-4: You were disfigured. Change your social standing to Feared, 5-6: You were bedridden for 1d10 months, 7-8: You lost 1d10 months of memory from that year, 9-10: You suffer from horrible nightmares (7 in 10 chance each time you sleep).",
      "Imprisonment Something you did (or a false accusation) had you imprisoned for 1d10 months.",
      "Mentor Passed Away If your mentor was still alive, they passed away during this decade. If you did not have a mentor, you can re-roll this result. It is up to you and the GM to determine how they died.",
      "Hair Fell Out A spell went awry and as a result, all of the hair on your body has fallen out and refuses to grow back.",
      "Arthritis Your hands have trouble making the intricate gestures required for spell casting without pain. You suffer a -1 penalty to your Spell Casting checks whenever you cast a spell that requires hand movement.",
      "Hexed You were hexed, either by your own hand or someone you irritated. Work with the GM to pick an appropriate hex from the ones listed on pg. 105 or pg. 120 of the Core book. Your character has yet to undo the hex."
    ],
    [
      "Grudge Someone hurt your feelings, or you hurt theirs. Nevertheless, one of you is holding a grudge from this event. Roll on the Grudges table on pg. 28.",
      "False Accusation You were falsely accused of something. Roll 1d10. 1-2: Theft, 3: Treason, 4: Cowardice, 5: Rape, 6: Murder, 7: Fraud, 8: Forbidden Magic, 9: Tax Evasion, 10: Unethical Practices.",
      "Betrayed You were betrayed by a friend or acquaintance. Choose a friend and make them an enemy. If you don’t currently have any friends make a new one and then mark them as an enemy.",
      "Friend or Lover Killed A friend or lover was killed in an accident or perhaps due to a scheme. Pick a friend or lover. If you don’t currently have a friend or lover, make a new one and then determine how they died.",
      "Caught Red Handed You were caught attempting to manipulate others into doing your dirty work. Roll on the Grudges table on pg. 28 for an enemy. This enemy must have a Power based in Minions.",
      "Social Faux Pas You made a terrible social faux pas at a gathering of mages and are now treated as Tolerated by other mages instead of Equal.",
      "Hunted There are bounties out on you. A group of (1d6+5) bounty hunters are actively looking for you.",
      "Enemy of the State Your political schemes were discovered, and you have been branded the enemy of a nation you were conspiring against. You are Hated in that nation regardless of what your Social Standing is in that region.",
      "Rival Through your actions, you have made a rival of another school member. Roll on the Grudges table on pg. 28, but they must be the offended party.",
      "Retained by a Noble A minor noble hired you for your magical abilities and arcane knowledge. Each month, you gain a stipend of 100 crowns. However, you must go to them immediately whenever they summon you and perform any tasks they require of you or risk angering them."
    ],
    [
      "Overdraw In your arrogance or your ignorance, you drew too much power into your body and suffered the consequences. Lower your Hit Points by 2.",
      "Demonic Encounter At some point, whether it was your own doing, or the workings of a fellow student, you came in contact with a demon. You may have feld or perhaps you fought for your life but either way, you bear the demon’s lucifuge and they always know where you are.",
      "Deemed Dangerous Something you did labeled you as dangerous to the people of a kingdom. In this kingdom you are wanted by the authorities.",
      "Alchemical Incident You mixed the wrong reagents and suffered consequences. You take a -2 penalty to STA.",
      "Lasting Scars One of your experiments backfired horrendously, deforming your face. Change your social standing to Feared.",
      "Magical Allergy You have developed an allergy to magic. Whenever you drink a potion or elixir, in addition to the standard effects, you also suffer from the Nausea condition for the duration of the elixir.",
      "Intoxicated You tried a poorly made concoction on yourself and it changed your metabolism forever. When drinking a potion or an elixir, you must roll beneath your BODY on 1d10 or become Intoxicated.",
      "Alchemical Dependency Through constant testing of elixirs and potions, you have developed an addiction to Elixirs. This works exactly the same as any other addiction. See Core Book (pg. 32).",
      "Lost a Sense Your experiments have cost you much. You lost the sense of taste, smell or touch. You have a -2 penalty on skill checks that rely on that sense.",
      "Mutation Your attempts at understanding mutagens backfired. You gain the physical changes of a Minor Mutation of a Mutagen of your choice and the changes in Social Standing."
    ],
    [
      "Magical Block In your studies you neglected one of the elements in favor of others. Pick one element; earth, air, fire, or water. When casting spells of this element, you take a cumulative-2 to the Spell Casting check. Each time you get this Danger you must either choose the same element or a new one.",
      "Monster Encounter You had a near death experience while studying a monster. Choose a monster from the Witcher TRPG. You now have a phobia of this creature and take a -2 to Courage checks against it. Additionally, you must make a Courage check at DC:15 when first encountering any instance of this creature or be Staggered.",
      "Overdrew from a Place of Power You found a Place of Power, but in your inexperience overdrew from it and was permanently scarred in the process. Every Place of Power you draw from requires an Endurance save as if you were drawing from it a second time.",
      "Hunted by a Golem In your studies you managed to step on the toes of a powerful mage who sent a golem after you. It now seeks you out across the Continent. If it finds you it will try to destroy you.",
      "Loud Telepathy You learn the Telepathy Spell. You tried to improve upon the basic telepathy spell, but the result was not what you expected. When you spy telepathically on a target, you cannot help but emit a low mumble in their mind that may alert them. Anyone you spy upon can roll an Awareness check at a DC: 15 to sense you.",
      "Polymorphed You spent the decade polymorphed by another mage. It took a long time to find a way to reverse it. To this day, you have kept some of the mannerisms of that animal. You suffer a -2 to your Social Etiquette.",
      "Extreme Vulnerability You tried to make yourself resistant to dimeritium. You got the opposite result. You suffer a -3 penalty to your Endurance checks to resist the effects of dimeritium.",
      "Teleportation Sickness You experience teleportation sickness. Whenever you teleport or travel through a portal, you must make an Endurance check at a DC: 12 or suffer from the Nausea condition for 10 minutes.",
      "Wanted by Hunters You did something so careless and heinous with your magic that a church sent a pair of Witch Hunters (or Mage Hunters in Nilfgaard) after you. They are enemies that will do anything to subdue or kill you.",
      "Cursed You cursed yourself by accident, trying to understand the workings of curses. Work with the GM to pick an appropriate curse from the ones listed on pg. 230 of the Core Book."
    ]
  ],
  "m29b": [
    [
      "Criminal",
      "Mercenary",
      "Merchant",
      "Artisan",
      "Scholar",
      "Druid",
      "Priest",
      "Mage",
      "Knight",
      "Noble"
    ],
    [
      "Sold out the offended party",
      "Backstabbed the offended party",
      "Turned down the offended party",
      "Kept the offended party from acquiring something",
      "Stole something from the offended party",
      "Caused the offended party harm",
      "Tried to ruin the offended party’s reputation",
      "Manipulated the offended party",
      "Tried to poison the offended party",
      "Insulted the offended party"
    ],
    [
      "They/you have forgotten about it",
      "They/you are on the lookout",
      "They/you have forgiven the aggressor but could be pushed back",
      "They/you are actively scheming against the other",
      "They/you want nothing to do with the other",
      "They/you are planning to go after the other’s loved ones",
      "They/you are trying to sabotage the other",
      "They/you are just spreading harmful rumors",
      "They/you are mad enough to fyl into a rage at your next meeting",
      "They/you are looking for allies to hurt the other"
    ],
    [
      "Social",
      "Social",
      "Knowledge",
      "Knowledge",
      "Physical",
      "Physical",
      "Minions",
      "Minions",
      "Magic",
      "Magic"
    ]
  ],
  "m30a": [
    [
      "Scouted out a Prospective Mage You found a young person gifetd with Chaos. You helped them bring their powers under control and trained them to be a mage. You are in constant communication and can ask them to research magical matters for you. You gain a Mage Ally.",
      "Moved into a Community You moved near a small village. The people there slowly opened up to you as you helped them with their woes. You will always be welcome there, and they will even offer shelter and food should you need it. While in this region you are always treated as Equal.",
      "Payment Due Someone owes you 600 crowns and you have kept the right to collect at any moment, even after decades.",
      "Familiar You have gained the friendship of an animal that follows you everywhere. This can be a cat, a dog, a bird, or a serpent. This animal is trained and follows your commands unless you abuse it.",
      "Love Affair You found a lover who appreciated your magical talents and made a meaningful connection. Roll 1d10. 1-6: it lasted a few months, 7-8: it lasted a few years, 9-10: it’s still going on and off.",
      "Won a Duel You fought another mage in a magic duel and came out the victor. You took an item of theirs as a trophy. Roll 1d10. 1-4: An Elven Walking Staff, 5-8: A Gnomish Staff, 9-10: A Crystal Skull.",
      "Found a Portal You discovered the location of an old elven portal. Roll 1d10. On an even number it is still active; roll 1d10 again for the destination: 1-3: An old glade in Dol Blathanna, 4-5: the Tir Tochair mountains, 6-8: a swamp in northern Kaedwen, 9-10: deep under the city of Novigrad. The portal can also, at the GM’s discretion, lead to another destination.",
      "Battle Magic Training You spent the decade training to battle other magic users and resist their power. You gain +1 to Resist Magic.",
      "Place of Power You have found the location of a Place of Power and harnessed its energy. You gain 5 Units of Fifht Essence. Work with the GM to determine where it is, and which element it is attuned to.",
      "Armored Casting You have practiced casting in armor. Subtract 1 from the total EV of all the armor you are wearing for the purposes of spell casting. If you already have this benefit you re-roll this result."
    ]
  ],
  "m31a": [
    [
      "Criminal",
      "Mercenary",
      "Merchant",
      "Artisan",
      "Scholar",
      "Druid",
      "Priest",
      "Mage",
      "Knight",
      "Noble"
    ],
    [
      "You studied with them",
      "You saved them from an accident",
      "You supported them at a tough time",
      "You backed them against a betrayal",
      "You were one-time romantic partners",
      "You set out to manipulate them",
      "You showed them genuine kindness",
      "You set out to study them",
      "You helped them backstab someone",
      "You met during some punishment"
    ],
    [
      "Acquaintances",
      "Acquaintances",
      "Acquaintances",
      "Acquaintances",
      "Acquaintances",
      "Acquaintances",
      "Friends",
      "Friends",
      "Friends",
      "Bound by Bond"
    ],
    [
      "Social",
      "Social",
      "Knowledge",
      "Knowledge",
      "Physical",
      "Physical",
      "Minions",
      "Minions",
      "Magic",
      "Magic"
    ]
  ],
  "m32a": [
    [
      "Stumped by a Curse You began delving into the workings of a particularly vile curse that has been afefcting a family for generations. While you could not dispel it, your findings gave you insight into the nature of curses. You gain a +1 to Magical Training and a +1 to Hex Weaving.",
      "Memorized Formulae You spent your decade memorizing spell formulae. Choose one Novice and one Journeyman spell. You begin the game knowing both of these spells.",
      "Magical Biologist You spent a great deal of time studying the inherent magic of monsters like leshen and feinds. You begin the game knowing the Imbue Trophy Ritual. If you already have this knowledge you re-roll this result.",
      "Zerrikanian Alchemy You spent your time studying the alchemy of the Zerrikanian scholars. You begin the game with the Formula for Zerrikanian Fire memorized.",
      "Signs and Portents You peered into the future and saw an event you must prevent or must ensure happens. Work with your GM to determine what it is. This vision was conveyed through symbols and metaphors.",
      "Encyclopedia Arcana You spent this decade diving into the laws of Chaos, its evolution, and its uses. You gain a +2 to Magic Training. If you already have this knowledge you re-roll this result.",
      "Ley Line Studies You spent the decade studying the Ley Lines of the Continent. When you try to draw on a Ley Line you do so with a +2 bonus. Additionally, you begin the game knowing the Detect Ley Line Spell.",
      "Teacher’s Assistant You spent your time helping a teacher or perhaps your mentor. When teaching new spells to other mages, you halve the number of learning checks required.",
      "Apprenticed to an Alchemist You spent some time studying the finer points of alchemy. You begin the game with any 2 novice alchemical formulae and gain a +1 to Alchemy.",
      "Divination Expert You delved into the study of divination and clairvoyance. You begin the game knowing either the Hydromancy, Pyromancy, Tyromancy, or Oneiromancy Ritual."
    ]
  ],
  "academy": [
    "Aretuza Wellspring By spending 10 extra STA on your turn, you can raise your Vigor Threshold by 2 for the duration of that turn. This increase does stack with Focus Items.",
    "Ban Ard Controlled Collateral When you suffer a Magical Fumble you can sacrifice 10 STA to lower the amount fumbled by 5 (minimum 1).",
    "Gweison Haul Tolerance When coming in contact with dimeritium, you can spend 10 STA to give yourself a +3 to your Endurance check to resist the effects.",
    "Minor Academia Versatile Caster By spending 10 extra STA when you cast a spell, you can either add +4m of range to a spell, +2 Rounds of duration to a Non-Active."
  ]
}
;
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

const equipmentCatalog={"weapon/Iron Long Sword":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Arming Sword":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Gleddyf":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Hunter’s Falchion":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Krigsverd":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Esboda":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Kord":{"weapon":{"text":"Bleeding (25%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Vicovarian Blade":{"weapon":{"text":"Balanced","reach":false,"stun":null,"balanced":2,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Torrwr":{"weapon":{"text":"Bleeding (50%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Dagger":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Stiletto":{"weapon":{"text":"Concealment","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Poniard":{"weapon":{"text":"Bleed (25%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Jambiya":{"weapon":{"text":"Bleed (25%) Armor Piercing","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Hand Axe":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Battle Axe":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Berserker’s Axe":{"weapon":{"text":"Ablating Bleeding (25%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Brass Knuckles":{"weapon":{"text":"Brawling","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":true},"availability":{"value":"Everywhere","source":"table"}},"weapon/Mace":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Highland Mauler":{"weapon":{"text":"Stun (-2) Meteorite","reach":false,"stun":2,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Spear":{"weapon":{"text":"Long Reach","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Pole Axe":{"weapon":{"text":"Long Reach","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Red Halberd":{"weapon":{"text":"Long Reach","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Staff":{"weapon":{"text":"Long Reach Focus (1)","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Hooked Staff":{"weapon":{"text":"Long Reach Focus (1) Grappling","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Iron Staff":{"weapon":{"text":"Long Reach Focus (2)","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Crystal Staff":{"weapon":{"text":"Long Reach Focus (3) Greater Focus","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Throwing Knife":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Throwing Axe":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Orion":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Short Bow":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Long Bow":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/War Bow":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Hand Crossbow":{"weapon":{"text":"Slow Reload","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Crossbow":{"weapon":{"text":"Slow Reload","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Monster Hunter’s Crossbow":{"weapon":{"text":"Slow Reload Armor Piercing","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Elven Messer":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Vrihedd Cavalry Sword":{"weapon":{"text":"Bleed (25%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Meteorite Sword":{"weapon":{"text":"Balanced Meteorite","reach":false,"stun":null,"balanced":2,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Gnomish Gwyhyr":{"weapon":{"text":"Bleed (50%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Tir Tochair Blade":{"weapon":{"text":"Bleed (25%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Halfling Rondel":{"weapon":{"text":"Armor Piercing","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Dwarven Cleaver":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Dwarven Axe":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Gnomish Black Axe":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Mahakaman Martell":{"weapon":{"text":"Armor Piercing","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Meteorite Chain Mace":{"weapon":{"text":"Grappling Meteorite","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Dwarven Pole Hammer":{"weapon":{"text":"Long Reach Stun (-2)","reach":true,"stun":2,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Elven Glaive":{"weapon":{"text":"Long Reach Bleed (25%)","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Gnomish Staff":{"weapon":{"text":"Long Reach Focus (3)","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Elven Walking Staff":{"weapon":{"text":"Long Reach Focus (3) Greater Focus","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Elven Travel Bow":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Elven Zefar":{"weapon":{"text":"Improved Armor Piercing","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Gnomish Hand Crossbow":{"weapon":{"text":"Slow Reload","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Dwarven Heavy Crossbow":{"weapon":{"text":"Slow Reload","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Flail":{"weapon":{"text":"Grappling Armor Piercing","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Lamia":{"weapon":{"text":"Long Reach Grapple Bleed (100%)","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Mancatcher":{"weapon":{"text":"Long Reach Grappling","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Parrying Dagger":{"weapon":{"text":"-2 to Parrying Penalty","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Whip":{"weapon":{"text":"Long Reach Grappling","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Blunted Lance":{"weapon":{"text":"Long Reach, Charging, Non-Lethal","reach":true,"stun":null,"balanced":0,"charging":true,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Ducal Sword":{"weapon":{"text":"Armor Piercing","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Flamberge":{"weapon":{"text":"Long Reach, Ablating","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Horseman’s Hammer":{"weapon":{"text":"Charging","reach":false,"stun":null,"balanced":0,"charging":true,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Partisan":{"weapon":{"text":"Long Reach, Bleed (25%)","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Peasant’s Maul":{"weapon":{"text":"Ablating","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Viroledan Blade":{"weapon":{"text":"Balanced, Bleed (30%), Poison (30%)","reach":false,"stun":null,"balanced":2,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/War Lance":{"weapon":{"text":"Long Reach, Charging","reach":true,"stun":null,"balanced":0,"charging":true,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Huntsman’s Crossbow":{"weapon":{"text":"Slow Reload","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Druid’s Sickle":{"weapon":{"text":"Grappling Bleed (30%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Poor","source":"table"}},"weapon/Bloodstone Dagger":{"weapon":{"text":"Bleed (25%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Staff of Binding":{"weapon":{"text":"Long Reach, Focus (3), Greater Focus","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/True Staff of Binding":{"weapon":{"text":"Long Reach Focus (3) Greater Focus","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Witcher’s Steel Sword":{"weapon":{"text":"Armor Piercing Meteorite","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"WITCHER","source":"witcher"}},"weapon/Witcher’s Silver Sword":{"weapon":{"text":"Silver (3d6)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"WITCHER","source":"witcher"}},"weapon/Branch Club":{"weapon":{"text":"Reach 2m, Stun +1","reach":true,"stun":1,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Vran • Fangs":{"weapon":{"text":"Poison (50%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Natural","source":"anatomy"}},"weapon/Werebbub • Razor Teeth":{"weapon":{"text":"Improved Armor Piercing","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Natural","source":"anatomy"}},"weapon/Standard":{"weapon":{"text":"","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Everywhere","source":"table"}},"weapon/Blunt":{"weapon":{"text":"Non-Lethal","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Broadhead":{"weapon":{"text":"Bleeding (100%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Bodkin":{"weapon":{"text":"Armor Piercing","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Common","source":"table"}},"weapon/Elven Burrower":{"weapon":{"text":"Bleeding (100%) See Side Bar","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Dwarven Impact":{"weapon":{"text":"Ablating","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"table"}},"weapon/Explosive":{"weapon":{"text":"4d6 na wszystkie lokacje w promieniu 2 m.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Split":{"weapon":{"text":"Pełne obrażenia w losową lokację za każdy punkt przewagi nad obroną, maks. 3.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Tracking":{"weapon":{"text":"Trop zapachowy poniżej 12 godz. bez testu, dopóki pocisk pozostaje w ciele.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"armor/Redanian Greaves":{"availability":{"value":"Poor","source":"table"}},"armor/Hindarsfjall Heavy Chausses":{"availability":{"value":"Rare","source":"table"}},"armor/Nilfgaardian Greaves":{"availability":{"value":"Rare","source":"table"}},"armor/Leather Shield":{"availability":{"value":"Everywhere","source":"table"}},"armor/Steel Buckler":{"availability":{"value":"Common","source":"table"}},"armor/Temerian Shield":{"availability":{"value":"Common","source":"table"}},"armor/Skellige Raider Shield":{"availability":{"value":"Poor","source":"table"}},"armor/Kaedweni Shield":{"availability":{"value":"Poor","source":"table"}},"armor/Steel Kite Shield":{"availability":{"value":"Common","source":"table"}},"armor/Pavise":{"availability":{"value":"Poor","source":"table"}},"armor/Nilfgaardian Pavise":{"availability":{"value":"Rare","source":"table"}},"armor/Halfling Protective Doublet":{"availability":{"value":"Rare","source":"table"}},"armor/Gnomish Chain":{"availability":{"value":"Rare","source":"table"}},"armor/Dwarven Cloak":{"availability":{"value":"Rare","source":"table"}},"armor/Scoia’tael Armor":{"availability":{"value":"Rare","source":"table"}},"armor/Gnomish Dragoon Armor":{"availability":{"value":"Rare","source":"table"}},"armor/Mahakaman Plate Armor":{"availability":{"value":"Rare","source":"table"}},"armor/Gnomish Buckler":{"availability":{"value":"Rare","source":"table"}},"armor/Elven Shield":{"availability":{"value":"Rare","source":"table"}},"armor/Mahakaman Pavise":{"availability":{"value":"Rare","source":"table"}},"armor/Verden Archer’s Hood":{"availability":{"value":"Common","source":"table"}},"armor/Double Woven Hood":{"availability":{"value":"Poor","source":"table"}},"armor/Spectacled Helm":{"availability":{"value":"Common","source":"table"}},"armor/Chain Coif":{"availability":{"value":"Everywhere","source":"table"}},"armor/Armored Hood":{"availability":{"value":"Common","source":"table"}},"armor/Temerian Armet":{"availability":{"value":"Poor","source":"table"}},"armor/Great Helm":{"availability":{"value":"Rare","source":"table"}},"armor/Skellige Helm":{"availability":{"value":"Poor","source":"table"}},"armor/Nilfgaardian Helm":{"availability":{"value":"Rare","source":"table"}},"armor/Gambeson":{"availability":{"value":"Everywhere","source":"table"}},"armor/Aedirnian Gambeson":{"availability":{"value":"Poor","source":"table"}},"armor/Double Woven Gambeson":{"availability":{"value":"Poor","source":"table"}},"armor/Brigandine":{"availability":{"value":"Common","source":"table"}},"armor/Redanian Halberdier’s Armor":{"availability":{"value":"Poor","source":"table"}},"armor/Lyrian Leather Jacket":{"availability":{"value":"Rare","source":"table"}},"armor/Plate Armor":{"availability":{"value":"Rare","source":"table"}},"armor/Hindarsfjall Heavy Armor":{"availability":{"value":"Rare","source":"table"}},"armor/Nilfgaardian Plate Armor":{"availability":{"value":"Rare","source":"table"}},"armor/Cavalry Trousers":{"availability":{"value":"Common","source":"table"}},"armor/Padded Trousers":{"availability":{"value":"Common","source":"table"}},"armor/Double Woven Trousers":{"availability":{"value":"Poor","source":"table"}},"armor/Armored Trousers":{"availability":{"value":"Everywhere","source":"table"}},"armor/Lyrian Leather Trousers":{"availability":{"value":"Rare","source":"table"}},"armor/Plate Greaves":{"availability":{"value":"Rare","source":"table"}},"weapon/Devine":{"weapon":{"text":"Greater Focus (Air Magic) Stun (2) Armor Piercing Meteorite","reach":false,"stun":2,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/Cleaver Hood":{"weapon":{"text":"Armor Piercing Balanced (+5) Meteorite","reach":false,"stun":null,"balanced":5,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/Wolf":{"weapon":{"text":"Armor Piercing Bleed (75%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/Caroline":{"weapon":{"text":"Greater Focus (Water) +25 Health Points Balanced Bleed (75%)","reach":false,"stun":null,"balanced":2,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/Thorn":{"weapon":{"text":"Bleed (75%) Poison (100%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/Decapitator":{"weapon":{"text":"Balanced Bleed (100%) Meteorite","reach":false,"stun":null,"balanced":2,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/Ogh’r":{"weapon":{"text":"Stun (4) Balanced","reach":false,"stun":4,"balanced":2,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/The Abyss Guard":{"weapon":{"text":"Freeze (75%) Greater Focus (Water) Long Reach","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/Succubus’ Wand":{"weapon":{"text":"Long Reach Fire (25%) +2 Seduction Greater Focus (Fire) Focus (5)","reach":true,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/The Moon Bow":{"weapon":{"text":"Freeze (75%) Balanced +3 Damage to Wraiths","reach":false,"stun":null,"balanced":2,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/Red Death":{"weapon":{"text":"Poison (100%) +3 Hex Weaving & Resist Magic","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/Fate":{"weapon":{"text":"Silver (6d6+4) Greater Focus (Water & Fire) Stagger (75%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/Moon Blade":{"weapon":{"text":"Silver (7d6+4) Greater Focus","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"weapon/Maugrim":{"weapon":{"text":"Silver (6d6+4) Greater Focus (Earth & Water) Balanced Freeze (75%)","reach":false,"stun":null,"balanced":2,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"relic"}},"armor/Raven’s Armor":{"availability":{"value":"Rare","source":"relic"}},"armor/Mountain Folk Armor":{"availability":{"value":"Rare","source":"relic"}},"armor/Draug Armor":{"availability":{"value":"Rare","source":"relic"}},"enhancement/Chain Mail • Armor Enhancement":{"availability":{"value":"Poor","source":"table"}},"enhancement/Dwarven • Armor Enhancement":{"availability":{"value":"Rare","source":"table"}},"enhancement/Elven • Armor Enhancement":{"availability":{"value":"Rare","source":"table"}},"enhancement/Fiber • Armor Enhancement":{"availability":{"value":"Everywhere","source":"table"}},"enhancement/Hardened Leather • Armor Enhancement":{"availability":{"value":"Common","source":"table"}},"enhancement/Steel • Armor Enhancement":{"availability":{"value":"Poor","source":"table"}},"enhancement/Studded Leather • Armor Enhancement":{"availability":{"value":"Common","source":"table"}},"enhancement/Chemobog":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Dazhbog":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Devanna":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Morana":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Perun":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Stribog":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Svarog":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Triglav":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Veles":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Zoria":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyph of Magic":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyph of Air":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyph of Earth":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyph of Fire":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyph of Water":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyph of Binding":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyph of Mending":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyph of Reinforcement":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyph of Warding":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Runeword: Burning":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Runeword: Deflection":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Runeword: Depletion":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Runeword: Placation":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Runeword: Preservation":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Runeword: Prolongation":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Runeword: Rejuvenation":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Runeword: Shearing":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyphword: Balance":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyphword: Beguilement":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyphword: Heft":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyphword: Protection":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyphword: Retribution":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyphword: Rotation":{"availability":{"value":"Rare","source":"estimate"}},"enhancement/Glyphword: Shining":{"availability":{"value":"Rare","source":"estimate"}},"mount/Carriage":{"availability":{"value":"Common","source":"estimate"}},"mount/Cart":{"availability":{"value":"Common","source":"estimate"}},"mount/Cutter":{"availability":{"value":"Common","source":"estimate"}},"mount/Horse":{"availability":{"value":"Common","source":"estimate"}},"mount/Mule":{"availability":{"value":"Common","source":"estimate"}},"mount/Ox":{"availability":{"value":"Common","source":"estimate"}},"mount/Sailing Boat":{"availability":{"value":"Common","source":"estimate"}},"mount/Sailing Ship":{"availability":{"value":"Common","source":"estimate"}},"mount/War Horse":{"availability":{"value":"Common","source":"estimate"}},"valuable/Saddle":{"availability":{"value":"Everywhere","source":"table"}},"valuable/Cavalry Saddle":{"availability":{"value":"Poor","source":"table"}},"valuable/Racing Saddle":{"availability":{"value":"Common","source":"table"}},"valuable/Blinders":{"availability":{"value":"Everywhere","source":"table"}},"valuable/Racing Blinders":{"availability":{"value":"Common","source":"table"}},"valuable/Saddlebags":{"availability":{"value":"Everywhere","source":"table"}},"valuable/Military Saddlebags":{"availability":{"value":"Poor","source":"table"}},"valuable/Leather Barding":{"availability":{"value":"Poor","source":"table"}},"valuable/Chain Barding":{"availability":{"value":"Rare","source":"table"}},"valuable/Alchemy Set":{"availability":{"value":"Poor","source":"table"}},"valuable/Amulet, Gemstone":{"availability":{"value":"Rare","source":"table"}},"valuable/Amulet, Simple":{"availability":{"value":"Rare","source":"table"}},"valuable/Cooking Tools":{"availability":{"value":"Everywhere","source":"table"}},"valuable/Crafting Tools":{"availability":{"value":"Common","source":"table"}},"valuable/Disguise Kit":{"availability":{"value":"Poor","source":"table"}},"valuable/Fine Art Tools":{"availability":{"value":"Common","source":"table"}},"valuable/Fishing Gear":{"availability":{"value":"Everywhere","source":"table"}},"valuable/Forgery Kit":{"availability":{"value":"Poor","source":"table"}},"valuable/Makeup Kit":{"availability":{"value":"Everywhere","source":"table"}},"valuable/Merchant’s Tools":{"availability":{"value":"Common","source":"table"}},"valuable/Surgeon’s Kit":{"availability":{"value":"Common","source":"table"}},"valuable/Telecommunicator":{"availability":{"value":"Rare","source":"table"}},"valuable/Thieves’ Tools":{"availability":{"value":"Poor","source":"table"}},"valuable/Tinker’s Forge":{"availability":{"value":"Poor","source":"table"}},"valuable/Writing Kit":{"availability":{"value":"Everywhere","source":"table"}},"valuable/Bedroll":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Candles (x5)":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Chalk":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Dice Poker Board":{"availability":{"value":"Common","source":"estimate"}},"valuable/Flint & Steel":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Grappling Hook":{"availability":{"value":"Common","source":"estimate"}},"valuable/Gwent Deck":{"availability":{"value":"Common","source":"estimate"}},"valuable/Hand Mirror":{"availability":{"value":"Common","source":"estimate"}},"valuable/Holy Symbol":{"availability":{"value":"Common","source":"estimate"}},"valuable/Hourglass":{"availability":{"value":"Common","source":"estimate"}},"valuable/Hourglass, Minute":{"availability":{"value":"Common","source":"estimate"}},"valuable/Instrument":{"availability":{"value":"Common","source":"estimate"}},"valuable/Journal/Ledger":{"availability":{"value":"Common","source":"estimate"}},"valuable/Lantern":{"availability":{"value":"Common","source":"estimate"}},"valuable/Lantern, Bullseye":{"availability":{"value":"Common","source":"estimate"}},"valuable/Loaded Dice":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Lock":{"availability":{"value":"Common","source":"estimate"}},"valuable/Lock, Strong":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Manacles":{"availability":{"value":"Common","source":"estimate"}},"valuable/Map of the Continent":{"availability":{"value":"Common","source":"estimate"}},"valuable/Perfume/Cologne":{"availability":{"value":"Common","source":"estimate"}},"valuable/Pipe":{"availability":{"value":"Common","source":"estimate"}},"valuable/Pitons (x5)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Prosthetic, Basic":{"availability":{"value":"Common","source":"estimate"}},"valuable/Prosthetic, Quality":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Rope, 20m":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Shackles":{"availability":{"value":"Common","source":"estimate"}},"valuable/Soap":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Tarp":{"availability":{"value":"Common","source":"estimate"}},"valuable/Tent":{"availability":{"value":"Common","source":"estimate"}},"valuable/Tent, Large":{"availability":{"value":"Common","source":"estimate"}},"valuable/Tobacco":{"availability":{"value":"Common","source":"estimate"}},"valuable/Torch":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Waterskin":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Bandolier":{"availability":{"value":"Common","source":"estimate"}},"valuable/Basket":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Belt Pouch":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Sack":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Satchel":{"availability":{"value":"Common","source":"estimate"}},"valuable/Secret Pocket":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Sheath, Bow":{"availability":{"value":"Common","source":"estimate"}},"valuable/Sheath, Garter":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Sheath, Sleeve":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Wooden Chest":{"availability":{"value":"Common","source":"estimate"}},"valuable/Wooden Chest, Large":{"availability":{"value":"Common","source":"estimate"}},"valuable/A Simple Meal":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/A Good Meal":{"availability":{"value":"Common","source":"estimate"}},"valuable/A Feast":{"availability":{"value":"Common","source":"estimate"}},"valuable/Raw Meat":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Sweets":{"availability":{"value":"Common","source":"estimate"}},"valuable/Trail Rations (1 day)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Alcohest":{"availability":{"value":"Common","source":"estimate"}},"valuable/Beer":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Spirits":{"availability":{"value":"Common","source":"estimate"}},"valuable/Wine":{"availability":{"value":"Common","source":"estimate"}},"valuable/Basic Clothing":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Cold Weather Clothing":{"availability":{"value":"Common","source":"estimate"}},"valuable/Fashionable Clothing":{"availability":{"value":"Common","source":"estimate"}},"valuable/Jewelry":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Rogue’s Clothing":{"availability":{"value":"Common","source":"estimate"}},"valuable/False Coins":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Gilding":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Jar of Leeches":{"availability":{"value":"Common","source":"estimate"}},"valuable/Masquerade Mask":{"availability":{"value":"Common","source":"estimate"}},"valuable/Muzzle":{"availability":{"value":"Common","source":"estimate"}},"valuable/Plague Mask":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Pocketed Cloak":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Vial of Gut Worms":{"availability":{"value":"Poor","source":"estimate"}},"valuable/Ice Skates":{"availability":{"value":"Common","source":"table"}},"valuable/Witcher’s Medallion":{"availability":{"value":"Common","source":"estimate"}},"valuable/Crystal Skull":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Bonding Pair":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Enchanted Amulet (1 spell)":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Enchanted Amulet (2 spells)":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Enchanted Amulet (3 spells)":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Enchanted Amulet (4 spells)":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Eye of Nehaleni":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Four-Leaf Clover":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Magical Elven Rope":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Megascope":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Power Stone Guardian":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Runewright’s Tools":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Spell Formula (Novice)":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Spell Formula (Journeyman)":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Spell Formula (Master)":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Wishing Mirror":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Goat Skin Mantle":{"availability":{"value":"Rare","source":"table"}},"valuable/Earthly Ribbons":{"availability":{"value":"Rare","source":"table"}},"valuable/Cerebral Elixir":{"availability":{"value":"Rare","source":"table"}},"valuable/Centerpiece":{"availability":{"value":"Rare","source":"relic"}},"valuable/Wand of Banishment":{"availability":{"value":"Rare","source":"table"}},"valuable/Botchling • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Vendigo • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Werewolf • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Cockatrice • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Phoenix • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Slyzard • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Wyvern • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Earth Elemental • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Fire Elemental • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Golem • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Ice Elemental • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Griffin • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Manticore • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Succubus • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Arachasae • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Frightener • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Bullvore • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Foglet • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Grave Hag • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Fiend • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Leshen • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Shaelmaar • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Hym • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Noonwraith • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Pesta • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Bruxa • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Garkain • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Katakan • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Cyclops • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Rock Trolls • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Troll • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Bear • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"valuable/Panther • Trophy":{"availability":{"value":"Rare","source":"estimate"}},"component/Ashes":{"availability":{"value":"Everywhere","source":"table"}},"component/Coal":{"availability":{"value":"Common","source":"table"}},"component/Cotton":{"availability":{"value":"Common","source":"table"}},"component/Double Woven Linen":{"availability":{"value":"Poor","source":"table"}},"component/Glass":{"availability":{"value":"Poor","source":"table"}},"component/Hardened Timber":{"availability":{"value":"Poor","source":"table"}},"component/Linen":{"availability":{"value":"Common","source":"table"}},"component/Oil":{"availability":{"value":"Common","source":"table"}},"component/Resin":{"availability":{"value":"Common","source":"table"}},"component/Silk":{"availability":{"value":"Poor","source":"table"}},"component/Thread":{"availability":{"value":"Common","source":"table"}},"component/Timber":{"availability":{"value":"Everywhere","source":"table"}},"component/Wax":{"availability":{"value":"Common","source":"table"}},"component/Beast Bones":{"availability":{"value":"Common","source":"table"}},"component/Cow Hide":{"availability":{"value":"Common","source":"table"}},"component/Draconid Leather":{"availability":{"value":"Rare","source":"table"}},"component/Draconid Scales":{"availability":{"value":"Rare","source":"table"}},"component/Feathers":{"availability":{"value":"Everywhere","source":"table"}},"component/Hardened Leather":{"availability":{"value":"Poor","source":"table"}},"component/Leather":{"availability":{"value":"Common","source":"table"}},"component/Lyrian Leather":{"availability":{"value":"Poor","source":"table"}},"component/Wolf Hide":{"availability":{"value":"Common","source":"table"}},"component/Darkening Oil":{"availability":{"value":"Poor","source":"table"}},"component/Drake Oil":{"availability":{"value":"Poor","source":"table"}},"component/Ester Grease":{"availability":{"value":"Common","source":"table"}},"component/Etching Acid":{"availability":{"value":"Common","source":"table"}},"component/Fifth Essence":{"availability":{"value":"Rare","source":"table"}},"component/Ogre Wax":{"availability":{"value":"Common","source":"table"}},"component/Sharpening Grit":{"availability":{"value":"Poor","source":"table"}},"component/Tanning Herbs":{"availability":{"value":"Common","source":"table"}},"component/Dark Iron":{"availability":{"value":"Rare","source":"table"}},"component/Dark Steel":{"availability":{"value":"Rare","source":"table"}},"component/Dimeritium":{"availability":{"value":"Rare","source":"table"}},"component/Gemstone":{"availability":{"value":"Rare","source":"table"}},"component/Glowing Ore":{"availability":{"value":"Rare","source":"table"}},"component/Gold":{"availability":{"value":"Rare","source":"table"}},"component/Iron":{"availability":{"value":"Poor","source":"table"}},"component/Mahakaman Dimeritium":{"availability":{"value":"Rare","source":"table"}},"component/Mahakaman Steel":{"availability":{"value":"Poor","source":"table"}},"component/Meteorite":{"availability":{"value":"Rare","source":"table"}},"component/River Clay":{"availability":{"value":"Poor","source":"table"}},"component/Silver":{"availability":{"value":"Rare","source":"table"}},"component/Steel":{"availability":{"value":"Poor","source":"table"}},"component/Stone":{"availability":{"value":"Everywhere","source":"table"}},"component/Tretogor Steel":{"availability":{"value":"Poor","source":"table"}},"component/Zerrikanian Powder":{"availability":{"value":"Poor","source":"table"}},"component/Balisse Fruit":{"availability":{"value":"Common","source":"table"}},"component/Barley":{"availability":{"value":"Common","source":"table"}},"component/Calcium Equum":{"availability":{"value":"Common","source":"table"}},"component/Crow’s Eye":{"availability":{"value":"Poor","source":"table"}},"component/Ghoul Claw":{"availability":{"value":"Rare","source":"table"}},"component/Nekker Teeth":{"availability":{"value":"Poor","source":"table"}},"component/Sewant Mushrooms":{"availability":{"value":"Poor","source":"table"}},"component/Troll Hide":{"availability":{"value":"Rare","source":"table"}},"component/White Myrtle Petals":{"availability":{"value":"Common","source":"table"}},"component/Celandine":{"availability":{"value":"Common","source":"table"}},"component/Drowner Brain":{"availability":{"value":"Poor","source":"table"}},"component/Han Fiber":{"availability":{"value":"Poor","source":"table"}},"component/Hag Teeth":{"availability":{"value":"Rare","source":"table"}},"component/Lunar Shards":{"availability":{"value":"Rare","source":"table"}},"component/Nekker Heart":{"availability":{"value":"Poor","source":"table"}},"component/Wine Stone":{"availability":{"value":"Rare","source":"table"}},"component/Allspice Root":{"availability":{"value":"Poor","source":"table"}},"component/Berbercane Fruit":{"availability":{"value":"Common","source":"table"}},"component/Essence of Wraith":{"availability":{"value":"Rare","source":"table"}},"component/Ginatia Petals":{"availability":{"value":"Poor","source":"table"}},"component/Hellebore Petals":{"availability":{"value":"Poor","source":"table"}},"component/Pearl":{"availability":{"value":"Rare","source":"table"}},"component/Quicksilver Solution":{"availability":{"value":"Rare","source":"table"}},"component/Scleroderm":{"availability":{"value":"Everywhere","source":"table"}},"component/Balisse Leaves":{"availability":{"value":"Common","source":"table"}},"component/Ducal Water":{"availability":{"value":"Common","source":"table"}},"component/Fool’s Parsley":{"availability":{"value":"Everywhere","source":"table"}},"component/Ghoul Marrow":{"availability":{"value":"Rare","source":"table"}},"component/Honeysuckle":{"availability":{"value":"Common","source":"table"}},"component/Optima Mater":{"availability":{"value":"Rare","source":"table"}},"component/Sulfur":{"availability":{"value":"Common","source":"table"}},"component/Cortinarius":{"availability":{"value":"Poor","source":"table"}},"component/Essence of Water":{"availability":{"value":"Rare","source":"table"}},"component/Infused Dust":{"availability":{"value":"Rare","source":"table"}},"component/Mistletoe":{"availability":{"value":"Poor","source":"table"}},"component/Nekker Claw":{"availability":{"value":"Poor","source":"table"}},"component/Troll Liver":{"availability":{"value":"Rare","source":"table"}},"component/Werewolf Saliva":{"availability":{"value":"Rare","source":"table"}},"component/Chitin":{"availability":{"value":"Rare","source":"table"}},"component/Endrega Saliva":{"availability":{"value":"Poor","source":"table"}},"component/Griffin Egg":{"availability":{"value":"Rare","source":"table"}},"component/Griffin Feathers":{"availability":{"value":"Rare","source":"table"}},"component/Mandrake Root":{"availability":{"value":"Rare","source":"table"}},"component/Phosphorus":{"availability":{"value":"Poor","source":"table"}},"component/Wolfsbane":{"availability":{"value":"Poor","source":"table"}},"component/Fiend’s Eye":{"availability":{"value":"Rare","source":"table"}},"component/Light Essence":{"availability":{"value":"Poor","source":"table"}},"component/Siren Vocal Chords":{"availability":{"value":"Rare","source":"table"}},"component/Vampire Saliva":{"availability":{"value":"Rare","source":"table"}},"component/Verbena":{"availability":{"value":"Poor","source":"table"}},"component/Wolf’s Aloe Leaves":{"availability":{"value":"Poor","source":"table"}},"component/Wyvern Eyes":{"availability":{"value":"Rare","source":"table"}},"component/Arachas Venom":{"availability":{"value":"Rare","source":"table"}},"component/Bryonia":{"availability":{"value":"Common","source":"table"}},"component/Drowner Tongue":{"availability":{"value":"Rare","source":"table"}},"component/Fiend Dung":{"availability":{"value":"Rare","source":"table"}},"component/Grave Hag Tongue":{"availability":{"value":"Rare","source":"table"}},"component/Green Mold":{"availability":{"value":"Common","source":"table"}},"component/Vampire Teeth":{"availability":{"value":"Rare","source":"table"}},"component/Venom Extract":{"availability":{"value":"Poor","source":"table"}},"component/Arachas Eyes":{"availability":{"value":"Rare","source":"table"}},"component/Dog Tallow":{"availability":{"value":"Common","source":"table"}},"component/Dwarven Immortelle":{"availability":{"value":"Rare","source":"table"}},"component/Endrega Embryo":{"availability":{"value":"Rare","source":"table"}},"component/Golem Heart":{"availability":{"value":"Rare","source":"table"}},"component/Grave Hag Ear":{"availability":{"value":"Rare","source":"table"}},"component/Specter Dust":{"availability":{"value":"Poor","source":"table"}},"component/Wyvern Egg":{"availability":{"value":"Rare","source":"table"}},"component/Bear Fat":{"availability":{"value":"Poor","source":"table"}},"component/Bear Hide":{"availability":{"value":"Poor","source":"table"}},"component/Bes Horn":{"availability":{"value":"Rare","source":"table"}},"component/Mari Lwyd Skull":{"availability":{"value":"Rare","source":"table"}},"component/Boar Pelt":{"availability":{"value":"Rare","source":"estimate"}},"component/Panther Hide":{"availability":{"value":"Rare","source":"estimate"}},"component/Abomination Lymph":{"availability":{"value":"Rare","source":"estimate"}},"component/Archespore Juice":{"availability":{"value":"Rare","source":"estimate"}},"component/Archespore Tendrils":{"availability":{"value":"Rare","source":"estimate"}},"component/Barbegazi Fur":{"availability":{"value":"Rare","source":"estimate"}},"component/Barghest Essence":{"availability":{"value":"Rare","source":"estimate"}},"component/Boar Tusks":{"availability":{"value":"Rare","source":"estimate"}},"component/Bohun Upas Poison":{"availability":{"value":"Rare","source":"estimate"}},"component/Botchling Blood":{"availability":{"value":"Rare","source":"estimate"}},"component/Botchling Bones":{"availability":{"value":"Rare","source":"estimate"}},"component/Botchling Brain":{"availability":{"value":"Rare","source":"estimate"}},"component/Botchling Ear":{"availability":{"value":"Rare","source":"estimate"}},"component/Bruxa Blood":{"availability":{"value":"Rare","source":"estimate"}},"component/Bullvore Blood":{"availability":{"value":"Rare","source":"estimate"}},"component/Bullvore Brain":{"availability":{"value":"Rare","source":"estimate"}},"component/Bullvore Eyes":{"availability":{"value":"Rare","source":"estimate"}},"component/Burdok Root":{"availability":{"value":"Rare","source":"estimate"}},"component/Cockatrice Carapace":{"availability":{"value":"Rare","source":"estimate"}},"component/Cockatrice Stomach":{"availability":{"value":"Rare","source":"estimate"}},"component/Cockatrice Tail Feathers":{"availability":{"value":"Rare","source":"estimate"}},"component/Crystallized Essence":{"availability":{"value":"Rare","source":"estimate"}},"component/Cyclops' Bones":{"availability":{"value":"Rare","source":"estimate"}},"component/Cyclops' Brain":{"availability":{"value":"Rare","source":"estimate"}},"component/Cyclops' Eye":{"availability":{"value":"Rare","source":"estimate"}},"component/Cyclops' Tongue":{"availability":{"value":"Rare","source":"estimate"}},"component/Dragon Blood":{"availability":{"value":"Rare","source":"estimate"}},"component/Dragon Tail":{"availability":{"value":"Rare","source":"estimate"}},"component/Dragon Tears":{"availability":{"value":"Rare","source":"estimate"}},"component/Dragon Teeth":{"availability":{"value":"Rare","source":"estimate"}},"component/Elemental Stone":{"availability":{"value":"Rare","source":"estimate"}},"component/Essence of Fire":{"availability":{"value":"Rare","source":"estimate"}},"component/Foglet Essence":{"availability":{"value":"Rare","source":"estimate"}},"component/Foglet Teeth":{"availability":{"value":"Rare","source":"estimate"}},"component/Frightener Claws":{"availability":{"value":"Rare","source":"estimate"}},"component/Frightener Eyes":{"availability":{"value":"Rare","source":"estimate"}},"component/Garkain Saliva":{"availability":{"value":"Rare","source":"estimate"}},"component/Giant Centipede Discharge":{"availability":{"value":"Rare","source":"estimate"}},"component/Giant Centipede Mandibles":{"availability":{"value":"Rare","source":"estimate"}},"component/Godling Eyes":{"availability":{"value":"Rare","source":"estimate"}},"component/Harpy Eggs":{"availability":{"value":"Rare","source":"estimate"}},"component/Harpy Feathers":{"availability":{"value":"Rare","source":"estimate"}},"component/Harpy Talons":{"availability":{"value":"Rare","source":"estimate"}},"component/Higher Vampire Fangs":{"availability":{"value":"Rare","source":"estimate"}},"component/Knocker Hair":{"availability":{"value":"Rare","source":"estimate"}},"component/Knocker Teeth":{"availability":{"value":"Rare","source":"estimate"}},"component/Knocker Toes":{"availability":{"value":"Rare","source":"estimate"}},"component/Leshen Bone":{"availability":{"value":"Rare","source":"estimate"}},"component/Leshen Fiber":{"availability":{"value":"Rare","source":"estimate"}},"component/Leshen Resin":{"availability":{"value":"Rare","source":"estimate"}},"component/Manticore Fangs":{"availability":{"value":"Rare","source":"estimate"}},"component/Manticore Horn":{"availability":{"value":"Rare","source":"estimate"}},"component/Manticore Stomach":{"availability":{"value":"Rare","source":"estimate"}},"component/Manticore Wing Membranes":{"availability":{"value":"Rare","source":"estimate"}},"component/Naezan Salts":{"availability":{"value":"Rare","source":"estimate"}},"component/Phoenix Ash":{"availability":{"value":"Rare","source":"estimate"}},"component/Phoenix Feathers":{"availability":{"value":"Rare","source":"estimate"}},"component/Plumard Stomach":{"availability":{"value":"Rare","source":"estimate"}},"component/Rotfiend Blood":{"availability":{"value":"Rare","source":"estimate"}},"component/Rotfiend Liver":{"availability":{"value":"Rare","source":"estimate"}},"component/Shaelmaar Dust":{"availability":{"value":"Rare","source":"estimate"}},"component/Shaelmaar Hair":{"availability":{"value":"Rare","source":"estimate"}},"component/Slyzard Scales":{"availability":{"value":"Rare","source":"estimate"}},"component/Slyzard Talons":{"availability":{"value":"Rare","source":"estimate"}},"component/Slyzard Vocal Chords":{"availability":{"value":"Rare","source":"estimate"}},"component/Succubus Heart":{"availability":{"value":"Rare","source":"estimate"}},"component/Succubus Horn":{"availability":{"value":"Rare","source":"estimate"}},"component/Troll Tongue":{"availability":{"value":"Rare","source":"estimate"}},"component/Wing Membrane":{"availability":{"value":"Rare","source":"estimate"}},"component/Vendigo Fur":{"availability":{"value":"Rare","source":"estimate"}},"component/Vendigo Heart":{"availability":{"value":"Rare","source":"estimate"}},"component/Etching Oil":{"availability":{"value":"Rare","source":"estimate"}},"component/Feline Brain":{"availability":{"value":"Rare","source":"estimate"}},"component/Hazel Timber":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Griffin • Red":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Katakan • Red":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Nekker • Red":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Werewolf • Red":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Wyvern • Red":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Arachas • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Fiend • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Grave Hag • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Noonwraith • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Rock Troll • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Golem • Blue":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Siren • Blue":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Botchling • Red":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Cockatrice • Red":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Manticore • Red":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Phoenix • Red":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Vendigo • Red":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Bear • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Bullvore • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Frightener • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Garkain • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Shaelmaar • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Succubus • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Troll • Green":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Bruxa • Blue":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Elemental • Blue":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Foglet • Blue":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Leshen • Blue":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Pesta • Blue":{"availability":{"value":"Rare","source":"estimate"}},"mutagen/Penitent • Blue":{"availability":{"value":"Rare","source":"estimate"}},"alchemical/Acid Solution":{"availability":{"value":"Poor","source":"table"}},"alchemical/Adda’s Tomb":{"availability":{"value":"Common","source":"table"}},"alchemical/Alchemical Adhesive":{"availability":{"value":"Common","source":"table"}},"alchemical/Base Powder":{"availability":{"value":"Common","source":"table"}},"alchemical/Black Venom":{"availability":{"value":"Common","source":"table"}},"alchemical/Bredan’s Fury":{"availability":{"value":"Rare","source":"table"}},"alchemical/Chloroform":{"availability":{"value":"Common","source":"table"}},"alchemical/Clotting Powder":{"availability":{"value":"Common","source":"table"}},"alchemical/Fisstech":{"availability":{"value":"Poor","source":"table"}},"alchemical/Hallucinogen":{"availability":{"value":"Common","source":"table"}},"alchemical/Invisible Ink":{"availability":{"value":"Common","source":"table"}},"alchemical/Numbing Herbs":{"availability":{"value":"Everywhere","source":"table"}},"alchemical/Pantagran’s Elixir":{"availability":{"value":"Poor","source":"table"}},"alchemical/Perfume Potion":{"availability":{"value":"Poor","source":"table"}},"alchemical/Poisoner’s Friend":{"availability":{"value":"Common","source":"table"}},"alchemical/Quick Fire":{"availability":{"value":"Poor","source":"table"}},"alchemical/Smelling Salts":{"availability":{"value":"Common","source":"table"}},"alchemical/Sterilizing Fluid":{"availability":{"value":"Common","source":"table"}},"alchemical/Succubus’ Breath":{"availability":{"value":"Common","source":"table"}},"alchemical/Talgar’s Tears":{"availability":{"value":"Poor","source":"table"}},"alchemical/Wives’ Tears Potion":{"availability":{"value":"Poor","source":"table"}},"alchemical/Zerrikanian Fire":{"availability":{"value":"Poor","source":"table"}},"alchemical/Anabolic Steroids":{"availability":{"value":"Rare","source":"table"}},"alchemical/Last Hope":{"availability":{"value":"Rare","source":"table"}},"alchemical/Lightning":{"availability":{"value":"Rare","source":"table"}},"alchemical/Mongoose":{"availability":{"value":"Rare","source":"table"}},"alchemical/Strider":{"availability":{"value":"Rare","source":"table"}},"alchemical/Tempest":{"availability":{"value":"Rare","source":"table"}},"alchemical/Berserker’s Brew":{"availability":{"value":"Rare","source":"table"}},"alchemical/Cadaverine Solution":{"availability":{"value":"Poor","source":"table"}},"alchemical/Celestine":{"availability":{"value":"Poor","source":"table"}},"alchemical/Summer Ointment":{"availability":{"value":"Common","source":"table"}},"alchemical/Black Blood":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Blizzard":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Cat":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Full Moon":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Golden Oriole":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Killer Whale":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Maribor Forest":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Petri’s Filter":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Swallow":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Tawny Owl":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Thunderbolt":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/White Honey":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Beast Oil":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Cursed Oil":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Draconid Oil":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Elementa Oil":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Hanged Man’s Venom":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Hybrid Oil":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Insectoid Oil":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Necrophage Oil":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Ogroid Oil":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Relict Oil":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Specter Oil":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Vampire Oil":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Arachas Decoction":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Fiend Decoction":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Grave Hag Decoction":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Griffin Decoction":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Katakan Decoction":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Nekker Decoction":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Noon Wraith Decoction":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Troll Decoction":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Werewolf Decoction":{"availability":{"value":"WITCHER","source":"witcher"}},"alchemical/Wyvern Decoction":{"availability":{"value":"WITCHER","source":"witcher"}},"weapon/Dancing Star":{"weapon":{"text":"Fire (100%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Devil’s Puffball":{"weapon":{"text":"Poison (100%) Devil’s Puffball does double poison damage.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Dimeritium Bomb":{"weapon":{"text":"Negates the use of magic in this area for 20 rounds.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Dragon’s Dream":{"weapon":{"text":"Zapłon gazu powoduje 5d6 obrażeń i 75% szans podpalenia.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Grapeshot":{"weapon":{"text":"Fire (25%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Samum":{"weapon":{"text":"Ogłuszenie −2 i ślepota na 6 rund.","reach":false,"stun":2,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Moon Dust":{"weapon":{"text":"Ujawnia i materializuje na 20 rund, blokuje regenerację i przemiany.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Northern Wind":{"weapon":{"text":"Zamrożenie do 8 rund, trafienia lub Krzepy DC 18. Cios +2d6.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Biter":{"weapon":{"text":"N/A","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Clawer":{"weapon":{"text":"Krwawienie 80%.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Conflagration":{"weapon":{"text":"Fire (75%)","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Fury":{"weapon":{"text":"Wytrzymałość DC 18, przy porażce atak na najbliższego do zdanego testu.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Marker":{"weapon":{"text":"Znak i zapach na dobę. Wykrywanie i tropienie +5.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"weapon/Talgar Winter":{"weapon":{"text":"Zamrożenie do 8 rund, trafienia lub Krzepy DC 18. Cios +2d6.","reach":false,"stun":null,"balanced":0,"charging":false,"brawling":false},"availability":{"value":"Rare","source":"estimate"}},"valuable/Bath, Cold":{"availability":{"value":"Everywhere","source":"estimate"}},"valuable/Bath, Hot":{"availability":{"value":"Common","source":"estimate"}},"valuable/Carriage Ride":{"availability":{"value":"Common","source":"estimate"}},"valuable/Chronicler":{"availability":{"value":"Common","source":"estimate"}},"valuable/Craft sman (Per Piece)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Doctor (Per Patient)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Entertainment (Per Hour)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Fence":{"availability":{"value":"Common","source":"estimate"}},"valuable/Hireling (Per Day)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Investigator":{"availability":{"value":"Common","source":"estimate"}},"valuable/Laundry":{"availability":{"value":"Common","source":"estimate"}},"valuable/Lawyer":{"availability":{"value":"Common","source":"estimate"}},"valuable/Messenger":{"availability":{"value":"Common","source":"estimate"}},"valuable/Prostitute (Per Hour)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Rented Horse (Per Day)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Sea Voyage":{"availability":{"value":"Common","source":"estimate"}},"valuable/Toll Gate":{"availability":{"value":"Common","source":"estimate"}},"valuable/Straw On the Floor (Per Night)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Sketchy Inn Room (Per Night)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Cheap Inn Room (Per Night)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Average Inn Room (Per Night)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Quality Inn Room (Per Night)":{"availability":{"value":"Common","source":"estimate"}},"valuable/High Class Inn Room (Per Night)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Stabling (Per Night)":{"availability":{"value":"Common","source":"estimate"}},"valuable/Enhancement Slot":{"availability":{"value":"Common","source":"estimate"}}};
// TheWitcherTRPG 13.0.1. Extend the native attack / defense / damage pipeline in memory.
const weGear=item=>{
 const flags=item?.flags?.[id];
 if(!flags)return null;
 return flags.weapon||flags.availability?flags:equipmentCatalog[item.type+"/"+item.name];
};
function weRace(actor){
 return actor?.items?.find(i=>i.type==="race"&&i.flags?.[id]);
}
function isHumanTarget(actor){
 const targets=Array.from(game.user.targets??[]);
 if(targets.length!==1)return false;
 const target=targets[0].actor;
 if(!target||target.uuid===actor.uuid)return false;
 const race=target.items?.find(i=>i.type==="race")?.name??target.system.general?.race;
 return /^(human|człowiek)$/i.test(race);
}
function socialBonus(actor,skill){
 return ["charisma","persuasion","seduction"].includes(skill)&&weRace(actor)?.name==="Human"&&isHumanTarget(actor);
}
const processedAttacks=new WeakSet();
function modifyAttack(damage){
 const first=!processedAttacks.has(damage);
 processedAttacks.add(damage);
 const weapon=damage.item??globalThis.fromUuidSync?.(damage.itemUuid);
 const traits=weGear(weapon)?.weapon;
 const ammo=damage.ammunition;
 if(weGear(ammo)){
  // The system has already copied the ammunition status effects.
  const p=damage.properties,a=ammo.system.damageProperties;
  if(ammo.name==="Explosive"){
   damage.formula="4d6";damage.type="elemental";
  }
  if(ammo.name==="Split"&&first)p.effects.push({id:"weSplitAmmo00001",name:"Split",percentage:0});
  if(first&&a.armorPiercing&&p.armorPiercing)p.improvedArmorPiercing=true;
  for(const key of ["armorPiercing","improvedArmorPiercing","ablating","crushingForce","isNonLethal","isMeteorite","damageToAllLocations"]){
   if(a[key])p[key]=true;
  }
  if(a.silverDamage)p.silverDamage=a.silverDamage;
 }
 if(first&&traits?.balanced){
  const crit=damage.crit;
  crit.critLocationModifier=(crit.critLocationModifier??0)+traits.balanced;
  crit.critEffectModifier=(crit.critEffectModifier??0)+1;
 }
}
async function stunOnHit(actor,damage){
 const weapon=globalThis.fromUuidSync?.(damage.itemUuid)??damage.item;
 const penalty=weGear(weapon)?.weapon?.stun;
 if(penalty==null||(!["head","torso"].includes(damage.location?.name)&&weapon.name!=="Samum")||!actor.isOwner)return;
 if(Array.from(actor.system.statusEffectImmunities??[]).includes("stun")||actor.statuses?.has("stun"))return;
 const limit=Math.min(10,Number(actor.system.coreStats.stun.current))-penalty;
 if(!Number.isFinite(limit))return;
 const roll=await new Roll("1d10").evaluate();
 const failed=roll.total>=limit;
 await roll.toMessage({speaker:ChatMessage.getSpeaker({actor}),flavor:"STUN · k10 &lt; "+limit+" · "+(failed?"Ogłuszenie":"Sukces")});
 if(failed)await actor.toggleStatusEffect("stun",{active:true});
}
function itemSummary(item,preview){
  const {description,weight,cost}=item.system;
  const text=description?.trim()??"";
  const g=weGear(item),av=g?.availability;
  preview.replaceChildren();
  preview.className="we-description";
  preview.style.cssText="min-width:0;white-space:normal;overflow-wrap:anywhere;padding:3px 6px;font-size:13px;line-height:1.45";
  const values={Common:"C",Everywhere:"E",Poor:"P",Rare:"R",WITCHER:"Wiedźmiński",Natural:"Naturalny"};
  const value="avail" in item.system?item.system.avail:"rarity" in item.system?item.system.rarity:av?.value;
  const estimate=av?.source==="estimate"&&value===av.value;
  for(const [key,amount,icon,title] of [
   ["availability",values[value]??value,"fa-magnifying-glass","Dostępność · "+value+(estimate?" · oszacowanie modułu":"")],
   ["weight",weight,"fa-weight-hanging","Waga (kg)"],
   ["cost",cost,"fa-coins","Cena (korony)"]
  ]){
   if(amount==null||String(amount).trim()===""||(key!=="availability"&&!Number.isFinite(Number(amount))))continue;
   const tag=element(preview,"span");
   tag.className="item-tag";tag.dataset.stat=key;tag.title=title;
   tag.style.cssText="display:inline-flex;align-items:center;gap:4px;padding:1px 5px;margin:0 5px 2px 0;color:inherit;white-space:nowrap;vertical-align:middle";
   tag.setAttribute("aria-label",title+" "+amount);
   const glyph=element(tag,"i");glyph.className="fa-solid "+icon;glyph.setAttribute("aria-hidden","true");
   element(tag,"span",String(amount));
  }
  if(g?.weapon?.text&&text!==g.weapon.text)element(preview,"strong",g.weapon.text+" · ");
  if(text)element(preview,"span",text);
  return {text,value};
}
function removeRepeatedText(container,text){
   // Components and alchemy use this same class for location and effects. Keep those.
   for(const desc of container.querySelectorAll(".list-item-description")){
    const content=desc.cloneNode(true);
    content.querySelector("h3,h4")?.remove();
    if(content.textContent.trim()===text)desc.remove();
   }
}
async function postItem(actor,item){
 const wrapper=document.createElement("div");
 try{
  const render=foundry.applications.handlebars.renderTemplate;
  wrapper.innerHTML=await render("systems/TheWitcherTRPG/templates/chat/item/item-description.hbs",{item,type:item.type,config:CONFIG.WITCHER});
 }catch(error){console.warn(id,"Item template unavailable",error)}
 let card=wrapper.querySelector(".chat-item-description");
 if(!card){
  card=element(wrapper,"section");card.className="chat-item-description";
  const header=element(card,"header");header.className="chat-item-header";
  if(item.img)element(header,"img").src=item.img;
  element(header,"h4",item.name);
 }
 const preview=document.createElement("div");
 const {text,value}=itemSummary(item,preview);
 for(const tag of card.querySelectorAll(".item-tag")){
  if(tag.querySelector(".fa-coins,.fa-weight-hanging")||(value&&tag.querySelector(".fa-magnifying-glass")))tag.remove();
 }
 removeRepeatedText(card,text);
 if(item.type==="weapon"&&item.system.damage){
  const damage=element(preview,"strong",item.system.damage+" · ");
  damage.title="Obrażenia";preview.prepend(damage);
 }
 const header=card.querySelector(".chat-item-header");
 if(header)header.after(preview);else card.prepend(preview);
 const data={content:card.outerHTML,speaker:ChatMessage.getSpeaker({actor})};
 const mode=game.settings.get("core","rollMode");
 ChatMessage.applyRollMode(data,mode);
 await ChatMessage.create(data);
}
const chatRoots=new WeakSet();
function bindItemChat(root,actor){
 if(chatRoots.has(root))return;
 chatRoots.add(root);
 root.addEventListener("click",event=>{
  const button=event.target.closest(".item-chat");
  const itemId=button?.closest("[data-item-id]")?.dataset.itemId;
  if(!itemId)return;
  const item=actor.items.get(itemId);
  if(!item?.flags?.[id])return;
  event.preventDefault();
  event.stopImmediatePropagation();
  postItem(actor,item).catch(error=>ui.notifications.error(error.message));
 },true);
}
function weSheet(app,html){
 const root=html?.[0]??html,actor=app.actor??app.document;
 if(!root?.querySelectorAll||!actor?.items)return;
 bindItemChat(root,actor);
 if(actor.flags?.[id]&&actor.type==="character"){
  const events=actor.system.general.lifeEvents;
  // v13.0.1 falls back to all twenty fields for a zero counter.
  for(const row of root.querySelectorAll(".life-events-card[data-event]")){
   const k=row.dataset.event,entry=events?.[k];
   if((+k>actor.system.general.age||actor.flags[id].lifepath?.mode==="witcher"&&+k<=20)&&!entry?.value&&!entry?.details)row.hidden=true;
  }
 }
 if(weRace(actor)?.name==="Human"){
  for(const skill of ["persuasion","charisma","seduction"]){
   const el=root.querySelector("#"+skill+"-rollable");
   if(!el||el.querySelector(".we-perk"))continue;
   const badge=element(el,"small"," +1*");badge.className="we-perk";
   badge.title="Trustworthy · +1 przy jednym wskazanym ludzkim celu";
  }
 }
 for(const row of root.querySelectorAll("li.item[data-item-id]")){
  const item=actor.items.get(row.dataset.itemId);
  if(!item?.flags?.[id])continue;
  const info=row.querySelector(":scope > .item-info");
  const preview=row.querySelector(":scope > .we-description")??element(row,"div");
  const {text,value}=itemSummary(item,preview);
  if(info){
   row.insertBefore(preview,info);
   removeRepeatedText(info,text);
   for(const tags of info.querySelectorAll(":scope > .item-tags")){
    for(const tag of tags.querySelectorAll(":scope > .item-tag")){
     if(tag.querySelector(".fa-weight-hanging,.fa-coins")||(value&&tag.querySelector(".fa-magnifying-glass"))||(!tag.textContent.trim()&&tag.querySelector(".fa-eye-slash")))tag.remove();
    }
    if(!tags.childElementCount)tags.remove();
   }
   if(!info.childElementCount&&!info.textContent.trim())info.remove();
  }
  if(!preview.childElementCount)preview.remove();
 }
}
const weDamageBusy=new Set();
function weDamageRoll(message){
 if(!message.id||message.visible===false||message.isContentVisible===false)return;
 const total=message.rolls?.[0]?.total;
 if(!Number.isFinite(total)||total<0)return;
 const damage=message.getFlag("TheWitcherTRPG","damage");
 if(damage?.properties&&(damage.properties.damageToAllLocations||Number(damage.location?.locationFormula)>0))return {total,damage};
}
async function weApply(message,load=()=>import(foundry.utils.getRoute("systems/TheWitcherTRPG/module/scripts/combat/applyDamage.js"))){
 const targets=Array.from(game.user.targets);
 const actor=targets[0]?.actor;
 if(targets.length!==1||!actor)throw Error("Oznacz dokładnie jeden token jako cel (T).");
 if(!actor.isOwner)throw Error("Obrażenia może rozliczyć MG lub właściciel celu.");
 const roll=weDamageRoll(message);
 if(!roll)throw Error("Brak danych obrażeń.");
 const {damage,total}=roll;
 const options={newLocation:"Empty",isVulnerable:false,addOilDmg:false,
  resistNonSilver:!!actor.system.resistantNonSilver,resistNonMeteorite:!!actor.system.resistantNonMeteorite};
 if((options.resistNonSilver||options.resistNonMeteorite)&&!CONFIG.WITCHER.damageTypes.some(t=>t.value===damage.type))
  throw Error("Nieznany typ obrażeń. Sprawdź odporności celu.");
 if(weDamageBusy.has(actor.uuid))throw Error("Trwa rozliczanie obrażeń tego celu.");
 weDamageBusy.add(actor.uuid);
 try{
  const {applyDamage}=await load();
  const recent=actor.getFlag("witcher-expanded","appliedDamage")??[];
  if(recent.includes(message.id))throw Error("Ten rzut został już użyty dla tego celu.");
  // The system can modify armor or shields before the HP update completes.
  await actor.setFlag("witcher-expanded","appliedDamage",[...recent.slice(-99),message.id]);
  try{
   await applyDamage(actor,options,total,{...damage},damage.properties.isNonLethal?"sta":"hp",String(total));
  }catch(error){
   console.error(error);
   throw Error("System przerwał rozliczanie. Sprawdź pancerz, tarczę i punkty celu przed ręczną korektą.");
  }
  return actor.name;
 }finally{weDamageBusy.delete(actor.uuid)}
}
function weDamageButton(message,html){
 const body=html.querySelector(".message-content");
 if(!body||body.querySelector(".we-apply")||!weDamageRoll(message))return;
 const button=element(body,"button","Apply");
 button.type="button";button.className="we-apply";
 button.title="Rozlicz obrażenia na jednym oznaczonym celu (T)";
 button.addEventListener("click",async event=>{
  event.stopPropagation();
  button.disabled=true;
  try{ui.notifications.info("Rozliczono obrażenia · "+await weApply(message))}
  catch(error){ui.notifications.warn(error.message)}
  finally{button.disabled=false}
 });
}
function installMechanics(){
 if(!game.system||game.system.id!=="TheWitcherTRPG")return;
 Hooks.on("renderActorSheet",weSheet);
 Hooks.on("renderWitcherActorSheet",weSheet);
 if(!/^13\.0\./.test(game.system.version))return;
 Hooks.on("renderChatMessageHTML",weDamageButton);
 Hooks.on("updateChatMessage",message=>{
  if(!weDamageRoll(message))return;
  for(const html of document.querySelectorAll('[data-message-id="'+message.id+'"]'))weDamageButton(message,html);
 });
 const actor=CONFIG.Actor.documentClass.prototype;
 const item=CONFIG.Item.documentClass.prototype;
 const chat=CONFIG.ChatMessage.documentClass.prototype;
 function extend(proto,key,wrapper){
  const original=proto[key];
  if(typeof original==="function")proto[key]=wrapper(original);
 }
 extend(actor,"addSkillModifiers",base=>function(skill){
  const formula=base.call(this,skill);
  return socialBonus(this,skill)?formula+" +1[Trustworthy]":formula;
 });
 extend(actor,"getLocationArmor",base=>function(location,properties){
  const result=base.call(this,location,properties);
  const sp={Dwarf:2,Vran:4}[weRace(this)?.name];
  if(sp&&!properties.bypassesNaturalArmor&&!result.armorSet?.naturalArmor){
   result.totalSP+=sp;result.displaySP+=" + "+sp+" [SP rasy]";
  }
  return result;
 });
 extend(actor,"prepareDerivedData",base=>function(...args){
  // Old embedded mounts defaulted to carried. Correct the prepared data before
  // the system calculates encumbrance, preserving source weight and cargo.
  if(this.type==="character")for(const entry of this.items){
   if(entry.type==="mount"&&entry.flags?.[id])entry.system.isCarried=false;
  }
  const result=base.apply(this,args);
  if(this.type!=="character")return result;
  // Supply equipped foci to the system's casting dialog without saving over a player's choices.
  const slots=[1,2,3,4].map(i=>this.system["focus"+i]).filter(Boolean);
  for(const w of this.items){
   if(!w.system.equipped||w.system.isStored)continue;
   const amount=weGear(w)?.weapon?.text.match(/Focus\s*\((\d+)\)/i)?.[1];
   const slot=slots.find(f=>!Number(f.value)&&!f.name);
   if(slot&&amount&&!slots.some(f=>f.name===w.name))Object.assign(slot,{name:w.name,value:Number(amount)});
  }
  return result;
 });
 extend(actor,"handleAttackLocation",base=>function(location,damage,...args){
  const result=base.call(this,location,damage,...args);
  modifyAttack(damage);
  return result;
 });
 extend(actor,"handleDefenseResults",base=>function(roll,context,...args){
  const result=base.call(this,roll,context,...args);
  if(roll.total<context.totalAttack)stunOnHit(this,context.attackDamageObject).catch(e=>ui.notifications.error(e.message));
  return result;
 });
 extend(item,"rollDamage",base=>function(damage,...args){
  const traits=weGear(this)?.weapon;
  if(!traits&&!damage?.properties?.effects?.some(e=>e.id==="weSplitAmmo00001"))return base.call(this,damage,...args);
  // A second click on a strong attack must not double the previous roll again.
  const copy={...damage,properties:foundry.utils.deepClone(damage.properties)};
  if(copy.properties.effects?.some(e=>e.id==="weSplitAmmo00001")){
   const margin=prompt("Split · przewaga nad obroną (do 3 trafień)","1");
   if(margin===null)return;
   if(!/^\d+$/.test(margin)||+margin<=0)return ui.notifications.warn("Wymagana dodatnia przewaga.");
   return (async()=>{
    for(let i=0;i<Math.min(3,+margin);i++){
     await base.call(this,{...copy,properties:foundry.utils.deepClone(copy.properties),location:{name:"randomHuman"}},...args);
    }
   })();
  }
  if(traits?.brawling)copy.formula="("+copy.formula+")+1d6";
  if(traits?.charging){
   const meters=prompt("Szarża konna · przebyte metry (0 dla zwykłego ataku)","0");
   if(meters===null)return;
   if(!/^\d{1,3}$/.test(meters))return ui.notifications.warn("Podaj całkowitą liczbę metrów.");
   if(+meters)copy.formula="("+copy.formula+")+"+Number(meters)+"d6";
  }
  return base.call(this,copy,...args);
 });
 // Native damage resolves percentage rolls before armor, then applies statuses even on a block.
 // Defer successful wound effects on a private copy until the system confirms penetration.
 const deferred=new WeakMap();
 extend(chat,"getFlag",base=>function(scope,key){
  const damage=base.call(this,scope,key);
  if(scope!=="TheWitcherTRPG"||key!=="damage"||!damage?.properties?.effects?.length)return damage;
  if(!weGear(globalThis.fromUuidSync?.(damage.itemUuid))?.weapon)return damage;
  const properties=foundry.utils.deepClone(damage.properties);
  const pending=properties.effects.filter(e=>e.applied&&["bleed","poison","disease"].includes(e.statusEffect));
  if(!pending.length)return damage;
  for(const e of pending)e.applied=false;
  deferred.set(properties,pending);
  return {...damage,properties};
 });
 extend(actor,"applySpDamage",base=>async function(location,properties,...rest){
  const result=await base.call(this,location,properties,...rest);
  for(const e of deferred.get(properties)??[]){
   e.applied=!Array.from(this.system.statusEffectImmunities??[]).includes(e.statusEffect);
  }
  return result;
 });
}
