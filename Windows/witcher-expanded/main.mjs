const id = "witcher-expanded";

function element(parent, tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

Hooks.once("ready", () => {
  const mod = game.modules.get(id);
  const launch = element(document.body, "button", "⚔ Witcher Expanded");
  launch.style.cssText = "position:fixed;bottom:12px;left:12px;width:auto;z-index:9999;background:#241d19;color:white;padding:5px 12px;pointer-events:auto";
  const panel = element(document.body, "dialog");
  panel.style.cssText = "width:min(440px,92vw);max-height:85vh;overflow:auto;background:#241d19;color:#fff4db;padding:20px;border:1px solid #bc995d;border-radius:8px;pointer-events:auto";
  const button = (parent, title, action) => {
    const b = element(parent, "button", title);
    b.style.cssText = "width:100%;margin:4px 0;color:white;background:#59412b;white-space:normal;height:auto;min-height:32px";
    b.onclick = async () => {
      try { await action(); }
      catch (error) {
        console.error(id, error);
        status.textContent = "Błąd: " + error.message;
        if (!panel.open) panel.showModal();
      }
    };
    return b;
  };
  element(panel, "strong", "Witcher Expanded " + mod.version);
  element(panel, "p", "Foundry " + game.version + " · " + game.system.id + " " + game.system.version);
  const status = element(panel, "p");
  status.setAttribute("role","status");
  function select(label) {
    const field = element(panel,"label",label);
    const input = element(field,"select");
    input.style.cssText = "display:block;width:100%;background:#fff;color:#222;margin:4px 0 10px";
    return input;
  }
  const actors = select("Postać lub potwór");
  const skills = select("Umiejętność · poziom");
  const actor = () => game.actors.get(actors.value);
  const sheet = button(panel,"Otwórz kartę", () => {
    panel.close();
    return actor().sheet.render(true);
  });
  const roll = button(panel,"Test umiejętności", () => {
    const a = actor();
    if (!a?.isOwner) throw Error("Odśwież listę postaci.");
    panel.close();
    return a.rollSkillCheck(CONFIG.WITCHER.skillMap[skills.value]);
  });
  function refreshSkills() {
    const a = actor();
    refreshMagic();
    skills.replaceChildren();
    for (const [key, skill] of Object.entries(globalThis.CONFIG?.WITCHER?.skillMap ?? {})) {
      const attr = skill?.attribute?.name;
      const level = a?.system.skills?.[attr]?.[skill?.name]?.value;
      if (level == null || a.system.stats?.[attr]?.current == null) continue;
      skills.add(new Option(game.i18n.localize(skill.label) + " · " + level, key));
    }
    sheet.disabled = !a;
    roll.disabled = !skills.length || typeof a?.rollSkillCheck !== "function";
    status.textContent = !a ? game.user?.isGM ? "Możesz przeglądać wpisy. Utwórz lub zaimportuj postać, aby dodać je do karty." : "Utwórz postać lub poproś MG o prawa właściciela." :
      roll.disabled ? "System nie udostępnia testów dla tej karty." : "";
  }
  const isMagic=item=>["spell","ritual","hex"].includes(item.type);
  const known=select("Magia na karcie");
  const cast=button(panel,"Użyj magii z karty",async()=>{
    const a=actor();
    const item=a?.items.get(known.value);
    if(!a?.isOwner || !item || !isMagic(item)) throw Error("Odśwież kartę postaci.");
    if(!item.system.stamina && !item.system.staminaIsVar){
      const skill=globalThis.CONFIG?.WITCHER?.skillMap?.ritcraft;
      if(item.type!=="ritual" || !skill || typeof a.rollSkillCheck!=="function")throw Error("Koszt wynosi 0 STA. Rozlicz tę zdolność ręcznie.");
      if(!confirm(item.name+" · DC "+item.system.difficultyCheck+" · 0 STA. Wykonać test rytuału bez pobierania STA? Warunki i skutki rozlicza MG."))return;
      panel.close();
      return a.rollSkillCheck(skill);
    }
    if(typeof a.useItem!=="function") throw Error("System nie udostępnia useItem.");
    panel.close();
    return a.useItem(item.id);
  });
  function refreshMagic(){
    known.replaceChildren();
    for(const item of actor()?.items??[]){
      if(isMagic(item))known.add(new Option(item.name+" · STA "+(item.system.staminaIsVar?"?":item.system.stamina),item.id));
    }
    cast.disabled=!known.length;
    if(!known.length)known.add(new Option("Brak magii na karcie",""));
    refreshExtras();
  }
  // Additional dice use only validated formulas, never arbitrary document text.
  const extra=element(panel,"details");
  element(extra,"summary","Zdolności i dodatkowe rzuty");
  const extraBody=element(extra,"div");
  function refreshExtras(){
    extraBody.replaceChildren();
    const a=actor();
    extra.hidden=true;
    if(!a?.isOwner)return;
    const action=(title,formulas)=>{
      const valid=[...new Set(formulas.filter(s=>/^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/.test(s)))];
      element(extraBody,"p",title);
      for(const f of valid)button(extraBody,f,async()=>{
        if(actor()!==a||!a.isOwner)throw Error("Odśwież listę postaci.");
        await new Roll(f).evaluate().then(r=>r.toMessage({speaker:ChatMessage.getSpeaker({actor:a}),flavor:String(title).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")}));
      });
    };
    for(const entry of a.flags?.[id]?.actions??[])action([entry.name,...entry.dc].join(" · "),entry.rolls);
    const spell=a.items?.get?.(known.value);
    if(spell&&isMagic(spell)){
      const s=spell.system;
      for(const description of [s.effect,s.sideEffect,s.duration,s.liftRequirement]){
        const formulas=String(description??"").match(/\b\d{1,2}[dk]\d{1,3}(?:[+-]\d+)?\b/gi);
        if(formulas)action(spell.name+" · "+description,formulas.map(f=>f.replace(/[kD]/gi,"d")));
      }
      if(spell.name==="Cenlly Graig")button(extraBody,"Rzuć za przewagę",async()=>{
        const v=Number(prompt("O ile punktów atak przekroczył obronę?"));
        if(!Number.isSafeInteger(v)||v<1)return;
        for(let i=0;i<Math.min(v,10);i++)await new Roll("1d6").evaluate().then(r=>r.toMessage({speaker:ChatMessage.getSpeaker({actor:a}),flavor:"Cenlly Graig · "+(i+1)}));
      });
    }
    extra.hidden=!extraBody.childElementCount;
    if(!extra.hidden)element(extraBody,"p","Rzuty pomocnicze. Nie pobierają STA i nie zmieniają celu. Użyj tylko po spełnieniu warunku, jeśli system nie wykonał już rzutu.");
  }
  known.onchange=refreshExtras;
  if(game.user?.isGM && game.packs.get(id+".bestiary")){
    const list=element(panel,"details");
    element(list,"summary","Bestiariusz MG");
    const results=element(list,"div");
    list.ontoggle=async()=>{
      if(!list.open)return;
      const pack=game.packs.get(id+".bestiary");
      try{
        const index=await pack.getIndex();
        results.replaceChildren();
        for(const row of Array.from(index.contents??index).sort((a,b)=>a.name.localeCompare(b.name))){
          button(results,row.name,async()=>{
            const entry=await pack.getDocument(row._id);
            panel.close();
            return entry.sheet.render(true);
          });
        }
      }catch(e){results.textContent=e.message}
    };
  }
  const category=select("Kompendium");
  for (const [key,label] of [["weapons","Broń"],["armor","Pancerze"],["professions","Profesje"],["spells","Zaklęcia"],["invocations","Inwokacje"],["signs","Znaki"],["rituals","Rytuały"],["hexes","Klątwy"],["gifts","Dary magiczne"],["ammo", "Amunicja"], ["relics", "Relikty"], ["enhancements", "Ulepszenia i runy"], ["enchantments", "Zaklinanie"], ["transport", "Transport"], ["gear", "Ekwipunek"], ["artifacts", "Artefakty"], ["trophies", "Trofea"], ["components", "Składniki"], ["mutagens", "Mutageny"], ["alchemy", "Alchemia"], ["explosives", "Bomby i pułapki"], ["diagrams", "Schematy"], ["formulae", "Receptury"], ["services", "Usługi"],["races","Rasy"]]) category.add(new Option(label,key));
  const search=element(panel,"input");
  search.type="search";
  search.placeholder="Filtruj wpisy w kompendium";
  search.style.cssText="width:100%;background:white;color:#222";
  const choice=select("Wpis z podręcznika");
  const info=element(panel,"p");
  const currentPack=()=>game.packs.get(id+"."+category.value);
  const preview=button(panel,"Pokaż wpis",async()=>{
    const doc=await currentPack().getDocument(choice.value);
    panel.close();
    return doc.sheet.render(true);
  });
  const add=button(panel,"Dodaj do wybranej postaci",async()=>{
    const target=actor();
    if (!target?.isOwner) throw Error("Wybierz własną postać.");
    const doc=await currentPack().getDocument(choice.value);
    if (!["weapon","armor","profession","spell","ritual","hex","component","mutagen","valuable","diagrams","alchemical","mount","enhancement","race"].includes(doc?.type)) throw Error("Nieprawidłowy typ wpisu.");
    if (["profession","race"].includes(doc.type) && target.type!=="character") throw Error("Wybierz postać typu character.");
    if (target.items.some(i=>i.type===doc.type && (["profession","race"].includes(doc.type) || i.name===doc.name))) {
      throw Error("Na karcie jest już ten przedmiot lub przypisana rasa bądź profesja. Niczego nie zmieniono.");
    }
    if (!confirm("Dodać "+doc.name+" do karty "+target.name+"?")) return;
    add.disabled=true;
    try {
      const [created]=await target.createEmbeddedDocuments("Item",[{name:doc.name,type:doc.type,system:doc.toObject().system,effects:doc.toObject().effects??[]}]);
      if (!created) throw Error("System nie zapisał wpisu.");
      showDetails();
      if(isMagic(created)){
        refreshMagic();
        known.value=created.id;
        refreshExtras();
        info.textContent="Dodano "+created.name+" · "+target.name;
        return;
      }
      info.textContent="Dodano "+created.name+" · "+target.name+(doc.type==="profession"?" · Ustaw poziomy na karcie.":"");
    } finally {add.disabled=false}
  });
  async function loadItems(){
    const pack=currentPack();
    choice.replaceChildren();
    showDetails();
    preview.disabled=add.disabled=true;
    info.textContent="Wczytywanie…";
    try {
      if(!pack) throw Error("Brak kompendium "+category.value);
      const rows=await pack.getIndex();
      if(pack!==currentPack())return;
      for(const row of rows.contents??rows)if(row.name.toLowerCase().includes(search.value.trim().toLowerCase()))choice.add(new Option(row.name,row._id));
      preview.disabled=!choice.length;
      add.disabled=!choice.length || !actor()?.isOwner;
      info.textContent="Wpisów: "+choice.length;
      showDetails();
    } catch(e){info.textContent=e.message}
  }
  const detail=element(panel,"p");
  panel.insertBefore(detail,preview);
  const craft=button(panel,"Otwórz test wytwarzania",async()=>{
    const a=actor();
    if(!a?.isOwner || a.type!=="character")throw Error("Wybierz postać.");
    const doc=await currentPack().getDocument(choice.value);
    const owned=a.items.find(x=>x.type==="diagrams" && x.name===doc.name && x.system.associatedItemUuid===doc.system.associatedItemUuid);
    if(!owned)throw Error("Najpierw dodaj schemat lub recepturę do karty.");
    if(needsGM(owned))throw Error("Ten wpis wymaga rozliczenia z MG.");
    const handler=owned.system.isFormulae?"_alchemyCraft":"_craftingCraft";
    const sheet=a.sheet;
    if(typeof sheet?.[handler]!=="function")throw Error("Użyj zakładki wytwarzania na karcie.");
    // TheWitcherTRPG 13.0.1 resolves the owned Item from the nearest .item row.
    const row=document.createElement("div");
    row.className="item";
    row.dataset.itemId=owned.id;
    panel.close();
    return sheet[handler]({currentTarget:row});
  });
  const needsGM=doc=>doc.name==="Witcher’s Medallion" || doc.system.craftingComponents?.some(c=>!c.uuid?.includes(".components."));
  panel.insertBefore(craft,preview);
  const settle=button(panel,"MG · Rozlicz po udanym teście",async()=>{
    if(settle.disabled)return;
    settle.disabled=true;
    try{
      const a=actor(),pack=currentPack(),key=choice.value;
      if(!game.user?.isGM||!a?.isOwner||a.type!=="character"||category.value!=="diagrams")throw Error("Wybierz postać i schemat.");
      const doc=await pack.getDocument(key);
      if(!needsGM(doc)||doc.name==="Witcher’s Medallion")throw Error("Sprawdź wymagania specjalne.");
      const s=doc.system;
      const product=await fromUuid(s.associatedItemUuid);
      const parts=await Promise.all(s.craftingComponents.map(async c=>[c,await fromUuid(c.uuid)]));
      if(!product || a!==actor() || key!==choice.value || pack!==currentPack())throw Error("Odśwież wybór.");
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
        info.textContent="Wytworzono "+product.name;
      }catch(error){
        const restore=undo.filter((u,i)=>String(a.items.get(u._id)?.system.quantity)===updates[i]["system.quantity"]);
        if(restore.length)await a.updateEmbeddedDocuments("Item",restore);
        throw error;
      }
    }finally{settle.disabled=false;showDetails()}
  });
  panel.insertBefore(settle,preview);
  let detailSeq=0;
  async function showDetails(){
    const seq=++detailSeq;
    detail.textContent="";
    craft.hidden=true;
    settle.hidden=true;
    if(!choice.value)return;
    try{
      const doc=await currentPack().getDocument(choice.value);
      if(seq!==detailSeq)return;
      const s=doc.system;
      if(doc.type==="diagrams"){
        const inventory=Array.from(actor()?.items??[]);
        const parts=s.isFormulae?Object.entries(s.alchemyComponents).filter(([,q])=>q>0).map(([name,quantity])=>({name,quantity})):s.craftingComponents;
        const stock=parts.map(c=>{
          const matches=inventory.filter(x=>!x.system.isStored && !x.system.applied && (s.isFormulae?x.type==="component" && x.system.substanceType===c.name:x.name===c.name && x.type=== ({"enhancements":"enhancement","enchantments":"enhancement","weapons":"weapon","alchemy":"alchemical"}[c.uuid?.split(".")[2]]??"component")));
          const count=matches.reduce((v,x)=>v+Number(x.system.quantity??1),0);
          return c.name+" "+count+"/"+c.quantity+(count<c.quantity?" (brak "+(c.quantity-count)+")":"");
        });
        const manual=needsGM(doc);
        craft.hidden=!!manual || actor()?.type!=="character";
        settle.hidden=!manual||!game.user?.isGM||actor()?.type!=="character"||doc.name==="Witcher’s Medallion";
        detail.textContent=[doc.name==="Cerebral Elixir"?"Alchemia":s.isFormulae?"Alchemia":"Rzemiosło","DC "+(s.alchemyDC||s.craftingDC),s.craftingTime,"Wynik ×"+s.resultQuantity,"Masz / potrzeba",...stock,manual?"Wymagane rozliczenie z MG.":"Po dodaniu wykonaj test z karty postaci.",s.sourcebook].join(" · ");
        return;
      }
      if(!["spells","invocations","signs","rituals","hexes","gifts"].includes(category.value)){
        detail.textContent=[doc.type==="race"&&Object.entries(regions).map(([k,v])=>v+" — "+standings[s.socialStanding[k]]).join(" · "),s.perk1?.name,s.perk2?.name,s.perk3?.name,s.perk4?.name,s.damage,s.range,s.effect,s.time,s.toxicity,s.substanceType,s.forage&&"Zbieranie "+s.forage,s.weight&&s.weight+" kg",s.cost&&s.cost+" kr",s.sourcebook].filter(Boolean).join(" · ");
        return;
      }
      detail.textContent=[s.level||s.danger,"STA "+(s.staminaIsVar?"zmienna":s.stamina),s.range,s.duration,s.defence,s.difficultyCheck&&"DC "+s.difficultyCheck,s.preparationTime,s.effect,s.sideEffect,s.liftRequirement,s.sourcebook].filter(Boolean).join(" · ");
    }catch(error){if(seq===detailSeq)detail.textContent=error.message}
  }
  choice.onchange=showDetails;
  category.onchange=()=>{search.value="";loadItems()};
  search.oninput=loadItems;
  actors.onchange=()=>{refreshSkills();showDetails();add.disabled=!choice.length || !actor()?.isOwner};
  if (game.user?.isGM) {
    const library=["lands","journal","tales","chaos","core"].map(key=>game.packs.get("witcher-library."+key)).filter(Boolean);
    if(library.length){
      const section=element(panel,"details");
      element(section,"summary","Biblioteka prywatna · szukaj w podręcznikach");
      const query=element(section,"input");
      query.placeholder="Szukaj po angielsku, np. Armored Buffer";
      query.style.cssText="width:100%;background:white;color:black";
      const normalize=text=>text.toLowerCase().replace(/\s+/g," ").trim();
      const cache=new Map();
      const start=button(section,"Szukaj",async()=>{
        const term=normalize(query.value);
        if(!term)return;
        start.disabled=true;
        results.textContent="Ładowanie…";
        try{
          const matches=[];
          for(const pack of library){
            if(!cache.has(pack.collection)){
              const docs=await pack.getDocuments();
              cache.set(pack.collection,docs.map(doc=>[doc,normalize(doc.pages.contents.map(p=>p.text.content).join(" "))]));
            }
            for(const [doc,text] of cache.get(pack.collection)){
              if(text.includes(term))matches.push([pack,doc]);
            }
          }
          results.textContent="Znalezione strony: "+matches.length;
          for(const [pack,doc] of matches)button(results,pack.metadata.label+" · "+doc.name.slice(0,3),()=>{
            panel.close();
            return doc.sheet.render(true);
          });
        }catch(e){results.textContent=e.message;throw e}
        finally{start.disabled=false}
      });
      const results=element(section,"div");
      query.onkeydown=e=>{if(e.key==="Enter")start.click()};
    }
  }
  const index = element(panel,"details");
  element(index,"summary","Indeks źródeł").style.cursor = "pointer";
  const entries = element(index,"div");
  index.ontoggle = async () => {
    if (!index.open) return;
    entries.textContent = "Wczytywanie…";
    try {
      const pack = game.packs.get(id + ".sources");
      if (!pack) throw Error("Nie znaleziono kompendium.");
      const docs = await pack.getDocuments();
      entries.textContent = docs.length ? "" : "Brak dostępnych wpisów.";
      for (const doc of docs) button(entries, doc.name, () => {
        panel.close();
        return doc.sheet.render(true);
      });
    } catch (error) { entries.textContent = "Indeks: " + error.message; }
  };
  button(panel,"Zamknij", () => panel.close());
  function open() {
    actors.replaceChildren();
    for (const a of game.actors) {
      if (a.isOwner && ["character","monster"].includes(a.type)) actors.add(new Option(a.name,a.id));
    }
    refreshSkills();
    loadItems();
    if (!panel.open) panel.showModal();
  }
  launch.onclick = open;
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
    if(job==="Priest"||job==="Druid"){
      const j=choose("Status społeczny",["Według rasy",job==="Priest"?"Szacunek dla bóstwa":"Skellige lub wieś","Pozostałe społeczności","Wrogość wobec magii i wiary"]);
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
    panel.close();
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
      if(needsGM(item)){
        open();
        actors.value=a.id;actors.onchange();
        category.value=g;search.value="";await loadItems();choice.value=row._id;await showDetails();
        return;
      }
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
    if(!locked.length){status.textContent="Kompendia modułu są odblokowane.";return}
    if(!confirm("Odblokować "+locked.length+" kompendiów Witcher Expanded dla MG? Aktualizacja modułu może zastąpić lokalne edycje. Zachowaj własne kopie w świecie."))return;
    for(const p of locked){
      await p.configure({locked:false});
      if(p.locked)throw Error("Nie udało się odblokować "+p.collection);
    }
    status.textContent="Odblokowano "+locked.length+" kompendiów modułu.";
  }
  async function fromLibrary(){
    const path="modules/"+id+"/english-index.json";
    const response=await fetch(globalThis.foundry?.utils?.getRoute?.(path)??path);
    if(!response.ok)throw Error("Brak indeksu opisów. Wczytaj plik EN.");
    const {pages,records}=await response.json();
    const cache={};
    for(const [key,count] of Object.entries(pages)){
      const [i,n]=key.split("-");
      const pack=game.packs.get("witcher-library."+["lands","journal","tales","chaos","core"][i]);
      if(!pack)throw Error("Włącz Witcher • Biblioteka prywatna lub wczytaj plik EN.");
      const journal=await pack.getDocument("book"+i+n.padStart(11,"0"));
      const html=journal?.pages.contents[0]?.text.content??"";
      const tpl=document.createElement("template");tpl.innerHTML=html;
      const words=tpl.content.querySelector("pre")?.textContent.trim().split(/\s+/);
      if(words?.length!==count)throw Error("Niezgodna strona PDF "+key+". Użyj pliku EN.");
      cache[key]=words;
      status.textContent="Odczyt stron "+Object.keys(cache).length+" / "+Object.keys(pages).length;
    }
    for(const docs of Object.values(records))for(const record of Object.values(docs)){
      const [key,fields]=record;
      for(const [k,words] of Object.entries(fields))fields[k]=words.map(w=>typeof w==="number"?cache[key][w]:w).join(" ");
      record.splice(0,1,...key.split("-").map(Number));
    }
    return records;
  }
  let importing=false;
  async function english(file){
    if(importing||!game.user.isGM)return;
    importing=true;
    let done=0;
    try{
      const data=file?JSON.parse(await file.text()):await fromLibrary();
      const plan=[],backup={};
      for(const pack of ownPacks()){
        if(!["Actor","Item"].includes(pack.documentName))continue;
        const key=pack.collection.split(".")[1],docs=data[key];
        if(!docs)continue;
        status.textContent="Porównuję "+pack.title;
        const changes=[];
        for(const doc of await pack.getDocuments()){
          if(!Object.hasOwn(docs,doc.name))continue;
          const fields=docs[doc.name][2],before={_id:doc.id},after={_id:doc.id};
          for(const [k,text] of Object.entries(fields)){
            if(!/^(description|effect|sideEffect|liftRequirement|monsterLore|perk[1-4]\.description|definingSkill\.definition|skillPath[1-3]\.skill[1-3]\.definition)$/.test(k)||typeof text!=="string"||text.length>30000||/[<>]/.test(text))throw Error("Nieprawidłowe dane "+doc.name);
            const old=k.split(".").reduce((o,x)=>o?.[x],doc.system)??"";
            const suffix=k==="description"?old.match(/@UUID\[Compendium\.witcher-library[^\]]+\]\{[^}]+\}/)?.[0]:"";
            const value=k==="monsterLore"?old.split("<!--witcher-en-->")[0]+"<!--witcher-en--><p>"+escape(text)+"</p>":text+(suffix?" "+suffix:"");
            if(value===old)continue;
            before["system."+k]=old;
            after["system."+k]=value;
          }
          if(Object.keys(after).length>1){
            (backup[pack.collection]??=[]).push(before);
            changes.push(after);
          }
        }
        if(changes.length)plan.push({pack,changes});
      }
      const total=plan.reduce((n,x)=>n+x.changes.length,0);
      if(!total){status.textContent="Brak różnic lub brak dopasowanych kart.";return}
      if(!confirm("Zastąpić teksty na "+total+" kartach modułu angielskimi opisami? Nadpisze to również własne edycje opisów tych kart. Pobiorę kopię poprzednich pól. Postacie w świecie pozostaną bez zmian."))return;
      const link=document.createElement("a");
      link.download="Witcher-backup-"+Date.now()+".json";
      link.href=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:"application/json"}));
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      for(const {pack,changes}of plan){
        if(pack.locked)await pack.configure({locked:false});
        for(let i=0;i<changes.length;i+=40){
          const batch=changes.slice(i,i+40);
          const saved=await pack.documentClass.updateDocuments(batch,{pack:pack.collection});
          if(saved.length!==batch.length)throw Error("Sprawdź "+pack.collection);
          done+=saved.length;
          status.textContent="Zapisano "+done+" / "+total;
        }
      }
      status.textContent="Angielskie opisy zapisane • "+done;
    }catch(error){status.textContent="Zapisano "+done+". "+error.message;console.error(id,error)}
    finally{importing=false}
  }
  if(game.user?.isGM){
    const settings=element(panel,"details");
    element(settings,"summary","MG • Kompendia i opisy EN");
    button(settings,"Odblokuj kompendia modułu",unlock);
    button(settings,"Wczytaj opisy z Biblioteki",()=>english());
    const upload=element(settings,"input");
    upload.type="file";upload.accept=".json";upload.hidden=true;
    upload.onchange=async()=>{if(upload.files[0])await english(upload.files[0]);upload.value=""};
    button(settings,"Wczytaj prywatny plik EN",()=>upload.click());
  }
  const regionButton=button(panel,"Ustaw region postaci",async()=>{
    const a=actor(),race=a?.items?.find(x=>x.type==="race");
    if(!a?.isOwner||a.type!=="character"||!race)throw Error("Wybierz postać z przypisaną rasą.");
    const pack=game.packs.get(id+".races");
    const row=(await pack.getIndex()).find(x=>x.name===race.name);
    if(!row)throw Error("Brak tabeli dla tej rasy.");
    return standing(a,await pack.getDocument(row._id));
  });
  panel.insertBefore(regionButton,sheet);
  mod.api = {open,run};
});
