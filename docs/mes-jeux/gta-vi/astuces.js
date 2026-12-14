"use strict";
const missions=[["Y a quoi dans le sac ?","Examine le sac, la statue, le mot et le disque dur dans la chambre du motel.","Le disque dur sert plus tard ; inutile de chercher un ordinateur maintenant.","Carte Vicki : au sol près des toilettes du bureau du motel."],["Traque ambulance","Poursuis l’ambulance en quad puis termine l’objectif indiqué par le jeu.","Garde le quad sous contrôle : l’ambulance s’arrête seule. Commandes indiquées : R1/RB pour verser, Triangle/Y pour allumer."],["Nouvelle adresse","Achète huit articles à la station Alpha : soda, barres, fruits, soupe, gaze, bandanas, tondeuse et trousse de maquillage.","Les articles sont payés automatiquement à la prise."],["Virées entre filles","Achète des antidouleurs à Vicki (chambre 10), puis suis l’histoire jusqu’à Dunk et au lavage.","Choisis Désamorcer deux fois au lavage pour éviter le combat.","","50 $ remboursés par Vicki."],["Moses","Scanne les voitures, force une serrure et fais immatriculer une voiture dans le jeu.","Scanne avant : les voitures avec traceur sont invendables.","","En général 1 000 $ ou plus par voiture."],["Véhicule quotidien","Livre un Crawler blanc de 1982 à Moses.","Évite les chocs.","","1 250 $ + 500 $ si intact."],["Et moi Dunk !","Retrouve Dunk, suis le Dr Bill et survis au combat sur la piste.","Prends des soins, reste à couvert et utilise le mode Focus.","","1 700 $ le lendemain ; Dunk devient receleur."],["Course matinale","Avec Jason, termine les trois braquages de Hank’s Waffles, du magasin d’alcool et de la friperie.","Le guide indique environ une minute par objectif.","","Jason redevient jouable."],["Pause café","Offre un café à 2 $ à Lucia.","Changement de personnage : flèche droite + R1/RB.","","Changement libre de personnage."],["Délits et délices","Avec Vicki, termine le braquage du club Delights puis sème les bikers.","Code du coffre indiqué : 2008.","","10 000 $ le lendemain."],["Heurts de départ","Fuis l’attaque du motel en moto puis rejoins la voiture de Jason.","Carré/X pour sauter sur la voiture ; vise les pneus de la police dans le jeu.","","","Au moins 15 000 $ et les dix autres missions terminées. Point de non-retour du motel."]];
const side=[["Hit Kingpin Bowling","Braquage du bowling.","","Montre de luxe, fusil sur le billard et coffre du bureau."],["Hit Avery Pawn","Braquage de bijouterie.","Prépare le véhicule de fuite dans le jeu."],["Veteran Hunted","Chasse dans le comté de Lummox avec Jason seul.","","","500 $ et une arme."],["Les produits de Kyle","Objectif associé à un van.","Évite de dépenser 5 000 $ pendant l’épargne.","","1 000 $ indiqués."]];
const collectibles=[["Carte Vicki","Au sol près des toilettes du bureau du motel."],["Carte Victor Maravilla","Dans le frigo de la cuisine du motel."]];
const revenues=[["Délits et délices","10 000 $"],["Course Thrillbillies (1re place)","jusqu’à 2 500 $"],["Twist Wrist, Smash, Grab","2 000 $"],["Et moi Dunk !","1 700 $"],["Véhicule quotidien (intact)","1 750 $"],["Voiture vendue à Moses","1 000 $ et +"],["Veteran Hunted","500 $"],["Ferme McKittrick","400 $"]];
const $=id=>document.getElementById(id);
const key="gestionperso.gta-vi.progress.v1";
let state={done:{},money:0,chapter:2};
try{const saved=JSON.parse(localStorage.getItem(key));if(saved&&typeof saved==="object"){state.done=saved.done&&typeof saved.done==="object"?saved.done:{};state.money=Math.max(0,Number(saved.money)||0);state.chapter=[1,2,3,4,5].includes(saved.chapter)?saved.chapter:2;}}catch(e){$("storage-status").textContent="Progression enregistrée illisible.";}
function save(){try{localStorage.setItem(key,JSON.stringify(state));}catch(e){$("storage-status").textContent="Impossible de sauvegarder sur cet appareil.";}}
function update(){const n=missions.filter((_,i)=>state.done["m"+i]).length;$("progress").value=n;$("progress-label").textContent=n+" / 11 missions terminées · "+Math.round(n/11*100)+" %";$("money-progress").value=Math.min(15000,state.money);$("money-status").textContent=state.money>=15000?"Objectif atteint !":"Il reste "+(15000-state.money).toLocaleString("fr-FR")+" $ à économiser.";updateFinale();}
function element(tag,text){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;}
function entries(id,rows,prefix){rows.forEach((row,i)=>{const [name,desc,tip,take,gain,warn]=row;const item=element("article");item.className="entry";const label=element("label");const cb=element("input");cb.type="checkbox";const k=prefix+i;cb.dataset.doneKey=k;cb.checked=!!state.done[k];cb.addEventListener("change",()=>{state.done[k]=cb.checked;save();update();});label.append(cb,element("span",(prefix==="m"?String(i+1).padStart(2,"0")+" · ":"")+name));item.append(label);const details=element("details");details.append(element("summary","Solution et détails"),element("p",desc));for(const [title,value,cls] of [["Astuce",tip,"tip"],["À prendre",take,""],["Gain",gain,""],["Attention",warn,"warn"]]){if(!value)continue;const p=element("p");const t=element("span",title+" · ");t.className="tag "+cls;p.append(t,document.createTextNode(value));details.append(p);}item.append(details);$(id).append(item);});}
entries("missions",missions,"m");entries("side",side,"s");entries("collectibles",collectibles,"c");
for(const [name,value] of revenues)$("revenues").append(element("dt",name),element("dd",value));
$("money").value=state.money;$("money").addEventListener("input",()=>{state.money=Math.max(0,Math.floor($("money").valueAsNumber||0));save();update();});
function select(n){state.chapter=n;$("chapter2").hidden=n!==2;$("pending").hidden=n===2;$("pending-title").textContent="Chapitre "+n;for(const b of $("chapters").children)b.setAttribute("aria-pressed",String(Number(b.dataset.chapter)===n));save();}
for(let i=1;i<=5;i++){const b=element("button","Chapitre "+i);b.type="button";b.dataset.chapter=i;b.addEventListener("click",()=>select(i));$("chapters").append(b);}
const finaleRows=[
["La carte Vicki","Bureau du motel","c0"],
["La carte Victor Maravilla","Frigo du motel","c1"],
["15 000 $ minimum","Obligatoire",null,()=>state.money>=15000],
["Toutes les autres missions finies","Obligatoire",null,()=>missions.slice(0,10).every((_,i)=>!!state.done["m"+i])],
["Ton argent mis à la banque","BuckMe","finale-bank"],
["Munitions et soins","Plein","finale-supplies"],
["Les braquages annexes","Facultatif","finale-side"],
["Une sauvegarde à part","Juste avant","finale-save"]
];
const finaleChecks=finaleRows.map(([name,hint,k,computed],i)=>{
 const row=element("div");row.className="finale-row";
 const label=element("label");const cb=element("input");cb.type="checkbox";
 if(computed){cb.disabled=true;}else{cb.addEventListener("change",()=>{state.done[k]=cb.checked;save();update();});}
 label.append(cb,element("span",name));row.append(label,element("small",hint));$("finale-list").append(row);
 return {cb,k,computed,optional:i===6};
});
function updateFinale(){
 for(const {cb,k,computed} of finaleChecks){cb.checked=computed?computed():!!state.done[k];}
 for(const cb of document.querySelectorAll("[data-done-key]"))cb.checked=!!state.done[cb.dataset.doneKey];
 const count=finaleChecks.filter(r=>!r.optional&&r.cb.checked).length;
 $("finale-progress").value=count;
 const required=finaleChecks[2].cb.checked&&finaleChecks[3].cb.checked;
 $("finale-status").textContent=count+" / 7 préparatifs (hors option) · "+(required?"Prérequis obligatoires remplis.":"Prérequis obligatoires incomplets.");
}
select(state.chapter);update();
