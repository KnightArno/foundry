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
        detail.textContent=[s.perk1?.name,s.perk2?.name,s.perk3?.name,s.perk4?.name,s.damage,s.range,s.effect,s.time,s.toxicity,s.substanceType,s.forage&&"Zbieranie "+s.forage,s.weight&&s.weight+" kg",s.cost&&s.cost+" kr",s.sourcebook].filter(Boolean).join(" · ");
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
  mod.api = {open};
});
