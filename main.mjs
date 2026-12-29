const id = "witcher-expanded";

function element(parent, tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function sourceControls(parent,doc,close){
  const sources=doc?.flags?.[id]?.sources;
  if(!sources?.length||parent.querySelector(".witcher-expanded-sources"))return;
  const box=document.createElement("details");
  box.className="witcher-expanded-sources";
  box.open=true;
  box.style.cssText="flex:0 0 auto;max-height:14rem;overflow:auto;padding:6px";
  element(box,"summary","Opis EN · źródła").style.cursor="pointer";
  const text=doc.system.description;
  if(text)element(box,"p",text);
  for(const uuid of sources){
    const match=/^Compendium\.witcher-expanded\.(lands|journal|tales|chaos|core)\.JournalEntry\.book\d(\d{11})$/.exec(uuid);
    if(!match)continue;
    const label=game.packs.get(id+"."+match[1])?.metadata?.label??match[1];
    const b=element(box,"button",label+" · PDF "+Number(match[2]));
    b.type="button";
    b.style.cssText="width:100%;height:auto;white-space:normal";
    b.onclick=async event=>{
      event.stopPropagation();
      try{
        const entry=await fromUuid(uuid);
        if(!entry)throw Error("Nie odnaleziono strony "+uuid);
        close?.();
        await entry.sheet.render(true);
      }catch(e){ui.notifications.error(e.message)}
    };
  }
  parent.prepend(box);
  return box;
}
function sheetSources(app,html){
  const root=html?.querySelector?html:html?.[0];
  const parent=root?.querySelector(".window-content")??root;
  if(parent)sourceControls(parent,app.document??app.item??app.object);
}
for(const hook of ["renderItemSheet","renderItemSheetV2","renderWitcherItemSheet"])Hooks.on?.(hook,sheetSources);

Hooks.once("ready", () => {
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
 #we-creator input[type=number]{width:62px}#we-creator input[type=checkbox]{width:18px;height:18px;flex-shrink:0;accent-color:#c49a5e}
 #we-creator button{background:#353f40;color:white;padding:6px 12px;height:auto;width:auto;border:1px solid #75654e;border-radius:5px}
 #we-creator button:hover{border-color:#f8cc85}#we-creator footer button:last-child{background:#c59b63;color:#161c1d;font-weight:bold}
 #we-creator output{flex:1;color:#ffdea9}#we-creator pre{white-space:pre-wrap;color:inherit;font:inherit;background:transparent}
 #we-creator [hidden]{display:none}
 `;
 const head=element(dialog,"header"),title=element(head,"strong"),counter=element(head,"span");
 const close=element(head,"button","Zamknij"),body=element(dialog,"section"),foot=element(dialog,"footer");
 const back=element(foot,"button","Wstecz"),msg=element(foot,"output"),next=element(foot,"button","Dalej");
 const steps=["Pochodzenie","Cechy","Umiejętności","Wyposażenie i magia","Podsumowanie"];
 let step=0,busy=false;
 const s={name:"",race:"Human",job:"Bard",home:"Redania",mode:"60",stats:spread(statKeys,60,1,10),choices:{},school:"Wolf",coins:"Średnia",history:"",take:1,training:-1,trial:2,extraDiagram:"Witcher’s Medallion",points:{},pickup:{},stock:{},faith:"",age:0};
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
  select(p,"Szkoła",Object.keys(schools),s.school,k=>s.school=k,k=>k+" · "+schools[k]);
  select(p,"Wiek przy przyjęciu",[0,1,2],s.take,k=>s.take=+k,k=>childhood[k]);
  select(p,"Szkolenie",[-1,...events.keys()],s.training,k=>s.training=+k,k=>events[k]??"Rozliczę później");
  select(p,"Próba Traw",[0,1,2,3],s.trial,k=>s.trial=+k,k=>outcomes[k]);
  const button=element(p,"button","Losuj szkolenie i próbę");
  button.onclick=async()=>{
    button.disabled=true;
    try{
      const event=await die()-1;
      const result=await die()+2*(s.take-1)+(event===3?2:event===6?-2:0);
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
 const budget=()=>Number(picked("gear").find(x=>x.startsWith("Components "))?.split(" ")[1]??0);
 const combatCount=()=>s.job==="Man at Arms"?5:s.job==="Noble"?1:0;
 const langCount=()=>s.job==="Bard"?1:s.job==="Merchant"?2:0;
 function reset(){s.choices={};s.points={};s.pickup={};s.stock={};s.branch="Preacher";s.cash=null;s.faith=""}
 reset();
 function start(){
  const f=box("Tożsamość");
  input(f,"Imię",s,"name");input(f,"Wiek · 0 pomija",s,"age",999);
  select(f,"Profesja",Object.keys(profiles),s.job,j=>{
    s.job=j;reset();if(witch())s.race="Witcher";else if(s.race==="Witcher"||((divine()||j==="Mage")&&!["Human","Elf"].includes(s.race)))s.race="Human";
  });
  const races=catalog.races.map(x=>x.name).filter(r=>witch()?r==="Witcher":divine()||s.job==="Mage"?["Elf","Human"].includes(r):r!=="Witcher");
  select(f,"Rasa",races,s.race,r=>{s.race=r;s.choices.gnome=[]});
  select(f,"Ojczyzna",originsList.map(o=>o.key),s.home,k=>{s.home=k;s.choices.language=[];s.points={};s.pickup={}});
  element(body,"p",languages[home().lang]+" 8 · +1 "+skillTitle(home().bonus)+" · Vigor "+vigor());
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
  input(box("Historia"),"Ścieżka życia, rodzina i wydarzenia",s,"history");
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
 function gear(){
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
  const notes=[s.name+" · "+s.race+" · "+s.job,s.home+" · "+languages[home().lang]+" 8",s.faith,witch()?[s.school,schools[s.school],childhood[s.take],events[s.training],outcomes[s.trial]].filter(Boolean).join(" · "):"",s.history,
   statKeys.map(k=>k.toUpperCase()+" "+s.stats[k]).join("   "),"Vigor "+vigor()+" · "+(s.coins==="Średnia"?average()+" kr":"2k6 × "+profiles[s.job][0]+" kr"),
   ...[s.points,s.pickup].map(o=>Object.entries(o).filter(([,v])=>v).map(([k,v])=>(k==="defining"?profession().definingSkill.skillName:skillTitle(k))+" "+v).join(" · ")),
   ...Object.values(s.choices).map(x=>x.join(", ")),...Object.entries(s.stock).filter(([,v])=>v&&limit()).map(([k,v])=>k.split("/")[1]+" × "+v)];
  element(body,"pre",notes.filter(Boolean).join("\n\n"));
  element(body,"p","Powstanie nowa postać. Istniejące karty pozostaną bez zmian.");
 }
 function meter(){
  msg.textContent=["Wybierz profesję i rasę","Cechy "+total(s.stats,()=>1)+" / "+(s.mode==="Losowanie"?(s.rolled??[]).reduce((a,b)=>a+b,0):s.mode),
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
   ensure(Object.values(s.stats).every(v=>Number.isInteger(v)&&v>=1&&v<=10),"Cechy muszą mieć od 1 do 10 punktów.");
   if(s.mode==="Losowanie")ensure(s.rolled&&[...s.rolled].sort().join()===Object.values(s.stats).sort().join(),"Rozdziel dokładnie wylosowane wartości.");
   else ensure(total(s.stats,()=>1)===Number(s.mode),"Rozdziel całą pulę cech.");
  }
  if(i===2){
   ensure(required().every(k=>Number.isInteger(s.points[k])&&s.points[k]>=1&&s.points[k]<=6)&&total(s.points)===44,"Wydaj 44 pkt profesji, poziomy 1–6.");
   ensure(Object.values(s.pickup).every(v=>Number.isInteger(v)&&v>=0&&v<=6)&&total(s.pickup)===pool(),"Rozdziel "+pool()+" pkt dodatkowych, poziomy 0–6.");
  }
  if(i===3){
   count("gear",gearCount(),"wyposażenie");
   for(const [k,n] of magic())count(k,n,k);
   if(limit())ensure(spent()>0&&spent()<=limit()&&Object.values(s.stock).every(v=>Number.isInteger(v)&&v>=0),"Wybierz towary za maks. "+limit()+" kr.");
  }
 }
 async function save(){
  for(let i=0;i<4;i++)validate(i);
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
  const stats=Object.fromEntries(statKeys.map(k=>{
   let value=s.stats[k];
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
  const region=home().region;
  const social=s.job==="Druid"?(region==="skellige"?"equal":"tolerated"):s.job==="Mage"?{north:"hatedFeared",nilfgaard:"tolerated",skellige:"tolerated",dolBlathanna:"equal",mahakam:"tolerated"}[region]:race.system.socialStanding[region];
  const hp=Math.floor((stats.body.max+stats.will.max)/2)*5;
  const derivedStats=Object.fromEntries(Object.entries({hp,sta:hp,vigor:vigor()}).map(([k,v])=>[k,{value:v,unmodifiedMax:v,max:v}]));
  if(s.coins==="2k6"&&!s.cash)s.cash=(await new Roll("2d6").evaluate()).total*profiles[s.job][0];
  const notes=[s.history,s.faith,witch()?[s.school,schools[s.school],childhood[s.take],events[s.training],outcomes[s.trial]].filter(Boolean).join(" • "):"",divine()?(s.job==="Druid"?"Druid":s.branch):""].filter(Boolean).map(details=>({title:"Kreator • "+s.job,details}));
  const system={stats,skills,derivedStats,notes,currency:{crown:s.coins==="2k6"?s.cash:average()},general:{name:s.name.trim(),age:s.age,race:s.race,homeland:{value:s.home.toLowerCase()},socialStanding:social}};
  const created=await (CONFIG.Actor?.documentClass??Actor).create({name:s.name.trim(),type:"character",system,items,ownership:{[game.user.id]:3},flags:{[id]:{region,school:witch()?s.school:"",faith:s.faith}}},{renderSheet:false});
  ensure(created,"Foundry nie utworzyło postaci.");
  dialog.close();ui.notifications.info("Utworzono "+created.name);
  await created.sheet.render(true);
 }
 function render(){
  const scroll=body.scrollTop;body.replaceChildren();title.textContent=steps[step];counter.textContent=(step+1)+" / "+steps.length;
  back.hidden=!step;next.textContent=step===4?"Utwórz postać":"Dalej";

  [start,stats,skills,gear,summary][step]();
  body.scrollTop=scroll;meter();
 }
 next.onclick=async()=>{
  if(busy)return;
  busy=next.disabled=back.disabled=close.disabled=true;
  try{validate(step);if(step===4)await save();else{step++;render();body.scrollTop=0}}
  catch(e){msg.textContent=e.message;console.error(id,e)}
  finally{busy=next.disabled=back.disabled=close.disabled=false}
 };
 back.onclick=()=>{step--;render();body.scrollTop=0};
 close.onclick=()=>dialog.close();
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 dialog.onclose=()=>dialog.remove();
 render();dialog.showModal();
}
