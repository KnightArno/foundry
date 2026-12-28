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
    skills.replaceChildren();
    for (const [key, skill] of Object.entries(globalThis.CONFIG?.WITCHER?.skillMap ?? {})) {
      const attr = skill?.attribute?.name;
      const level = a?.system.skills?.[attr]?.[skill?.name]?.value;
      if (level == null || a.system.stats?.[attr]?.current == null) continue;
      skills.add(new Option(game.i18n.localize(skill.label) + " · " + level, key));
    }
    sheet.disabled = !a;
    roll.disabled = !skills.length || typeof a?.rollSkillCheck !== "function";
    status.textContent = !a ? game.user?.isGM ? "Wybierz Importuj BN do świata, żeby zacząć." : "Utwórz postać lub poproś MG o prawa właściciela." :
      roll.disabled ? "System nie udostępnia testów dla tej karty." : "";
  }
  actors.onchange = refreshSkills;
  if (game.user?.isGM) {
    button(panel,"Importuj BN do świata",async () => {
      const pack=game.packs.get(id+".people");
      if (!pack) throw Error("Brak kompendium BN. Sprawdź aktywną wersję modułu.");
      const index=await pack.getIndex();
      const list=element(panel,"div");
      panel.insertBefore(list,importButton.nextSibling);
      importButton.disabled=true;
      const done=()=>{list.remove();importButton.disabled=false};
      button(list,"Anuluj",done);
      for(const row of index) button(list,row.name,async()=>{
        if(!confirm("Utworzyć nową postać w świecie: "+row.name+"?"))return;
        done();
        const created=await game.actors.importFromCompendium(pack,row._id);
        open();
        actors.value=created.id;
        refreshSkills();
      });
    });
    const importButton=panel.lastElementChild;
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
    if (!panel.open) panel.showModal();
  }
  launch.onclick = open;
  mod.api = {open};
});
