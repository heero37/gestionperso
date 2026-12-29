'use strict';
const $ = id => document.getElementById(id);
const KEY = 'gestionperso.genealogie.v1';
const emptyData = () => ({version:2, people:[], links:[], partners:[], siblings:[], selected:null, reference:null});
let data = emptyData(), zoom = 1, layout = new Map(), formMode = 'first', anchor = null;
let viewMode='all', foldedUp=new Set(), foldedDown=new Set(), formPhoto='', photoPending=false, photoToken=0;
const extras={sex:1,occupation:160,birthPlace:160,deathPlace:160,notes:5000,photo:200000};
const photoValid=value=>!value||/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
const pair=(a,b)=>a<b?{a,b}:{a:b,b:a};
const hasPair=(pairs,a,b)=>pairs.some(p=>(p.a===a&&p.b===b)||(p.a===b&&p.b===a));
const neighbors=(pairs,id)=>pairs.filter(p=>p.a===id||p.b===id).map(p=>p.a===id?p.b:p.a);
const parentsOf=(state,id)=>state.links.filter(l=>l.child===id).map(l=>l.parent);
const childrenOf=(state,id)=>state.links.filter(l=>l.parent===id).map(l=>l.child);
function siblingsOf(state,id) {
  const parentIds=new Set(parentsOf(state,id));
  return [...new Set([...neighbors(state.siblings,id),...state.links.filter(l=>parentIds.has(l.parent)&&l.child!==id).map(l=>l.child)])];
}
function walk(map,start,folded=new Set()) {
  const seen=new Set(),todo=[start];
  while(todo.length){const id=todo.pop();if(seen.has(id))continue;seen.add(id);if(!folded.has(id))for(const n of map.get(id)||[])todo.push(n);}
  return seen;
}
const dateValid = value => {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0,10) === value;
};
function validate(raw) {
  if (!raw || ![1,2].includes(raw.version) || !Array.isArray(raw.people) || !Array.isArray(raw.links)) throw Error('Format de sauvegarde non reconnu.');
  const ids = new Set();
  const people = raw.people.map(p => {
    if (!p || typeof p.id !== 'string' || !p.id || ids.has(p.id)) throw Error('Identifiant de personne invalide ou en double.');
    ids.add(p.id);
    for (const k of ['first','last','birth','death']) if (typeof p[k] !== 'string') throw Error('Fiche incomplète.');
    if ((!p.first.trim() && !p.last.trim()) || p.first.length > 100 || p.last.length > 100 || !dateValid(p.birth) || !dateValid(p.death) || (p.birth && p.death && p.death < p.birth)) throw Error('Nom ou dates invalides.');
    const result={id:p.id,first:p.first.trim(),last:p.last.trim(),birth:p.birth,death:p.death};
    for(const [k,max] of Object.entries(extras)){const value=p[k]??'';if(typeof value!=='string'||value.length>max)throw Error('Champ de fiche invalide : '+k);result[k]=value;}
    if(!['','F','M','X'].includes(result.sex)||!photoValid(result.photo))throw Error('Sexe ou photo invalide.');
    return result;
  });
  const links = [], seen = new Map();
  for (const l of raw.links) {
    if (!l || !ids.has(l.parent) || !ids.has(l.child) || l.parent === l.child) throw Error('Lien de parenté invalide.');
    if (!seen.has(l.parent)) seen.set(l.parent,new Set());
    if (seen.get(l.parent).has(l.child)) throw Error('Lien de parenté en double.');
    seen.get(l.parent).add(l.child);
    links.push({parent:l.parent,child:l.child});
  }
  function validatePairs(values) {
    if(!Array.isArray(values))throw Error('Liste de relations invalide.');
    const result=[];
    for(const p of values){if(!p||!ids.has(p.a)||!ids.has(p.b)||p.a===p.b||hasPair(result,p.a,p.b))throw Error('Relation invalide ou en double.');result.push(pair(p.a,p.b));}
    return result;
  }
  const partners=validatePairs(raw.partners??[]),siblings=validatePairs(raw.siblings??[]);
  const selected=ids.has(raw.selected)?raw.selected:(people[0]?.id??null);
  const normalized={version:2,people,links,partners,siblings,selected,reference:ids.has(raw.reference)?raw.reference:selected};
  const {next}=generations(normalized);
  for(const p of siblings)if(walk(next,p.a).has(p.b)||walk(next,p.b).has(p.a))throw Error('Une personne ne peut pas être à la fois un frère ou une sœur et un ascendant ou descendant.');
  return normalized;
}
function generations(state) {
  const rank = new Map(), indegree = new Map(), next = new Map(), incoming = new Map();
  for (const p of state.people) {rank.set(p.id,0);indegree.set(p.id,0);next.set(p.id,[]);incoming.set(p.id,[]);}
  for (const l of state.links) {next.get(l.parent).push(l.child);incoming.get(l.child).push(l.parent);indegree.set(l.child,indegree.get(l.child)+1);}
  const queue = state.people.filter(p=>indegree.get(p.id)===0).map(p=>p.id);
  for (let i=0;i<queue.length;i++) {
    const id=queue[i];
    for (const child of next.get(id)) {
      rank.set(child,Math.max(rank.get(child),rank.get(id)+1));
      indegree.set(child,indegree.get(child)-1);
      if (indegree.get(child)===0) queue.push(child);
    }
  }
  if (queue.length !== state.people.length) throw Error('Ce lien formerait une boucle dans l’arbre.');
  return {rank,next,incoming};
}
function notice(message, error=false) {
  $('status').textContent=message;
  $('status').classList.toggle('error',error);
}
function save(message='Sauvegarde automatique effectuée.') {
  try {localStorage.setItem(KEY,JSON.stringify(data));notice(message);}
  catch {notice('Enregistrement local impossible. Exportez votre arbre pour ne pas perdre vos données.',true);}
}
function uid() {
  let id;
  do {id=globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);}
  while(data.people.some(p=>p.id===id));
  return id;
}
const person = id => data.people.find(p=>p.id===id);
const fullName = p => [p.first,p.last].filter(Boolean).join(' ');
const initials = p => (Array.from(p.first)[0] || '')+(Array.from(p.last)[0] || '') || '?';
const dateText = value => value ? value.split('-').reverse().join('/') : '';
const shortDates = p => [p.birth?'N. '+dateText(p.birth):'',p.death?'D. '+dateText(p.death):''].filter(Boolean).join('\n') || 'Dates non renseignées';
const longDates = p => 'Naissance : '+(dateText(p.birth)||'non renseignée')+(p.birthPlace?' · '+p.birthPlace:'')+'\nDécès : '+(dateText(p.death)||'non renseigné')+(p.deathPlace?' · '+p.deathPlace:'');
function ageOf(p,now=new Date()) {
  if(!p.birth)return null;
  const [y,m,d]=p.birth.split('-').map(Number),end=p.death?p.death.split('-').map(Number):[now.getFullYear(),now.getMonth()+1,now.getDate()];
  const age=end[0]-y-(end[1]<m||(end[1]===m&&end[2]<d)?1:0);
  return age<0?null:age;
}
function avatar(node,p) {
  node.replaceChildren();if(p?.photo){const img=el('img');img.src=p.photo;img.alt='';node.append(img);}else node.textContent=p?initials(p).toUpperCase():'?';
}
const normalize = str => str.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function el(tag,cls,content) {const node=document.createElement(tag);if(cls)node.className=cls;if(content!==undefined)node.textContent=content;return node;}
function makeLink(p,kind) {
  const row=el('div','relation-row'),b=el('button','person-link',fullName(p)),unlink=el('button','unlink','×');
  const current=data.selected,shared=kind==='siblings'&&parentsOf(data,current).some(id=>parentsOf(data,p.id).includes(id));
  if(shared){b.title='Parent commun renseigné';b.type='button';b.addEventListener('click',()=>selectPerson(p.id,true));row.append(b);return row;}
  b.type='button';b.addEventListener('click',()=>selectPerson(p.id,true));
  unlink.type='button';unlink.title='Retirer ce lien';unlink.setAttribute('aria-label','Retirer le lien avec '+fullName(p));
  unlink.addEventListener('click',()=>{
    if(!confirm('Retirer le lien avec '+fullName(p)+' ? Les deux personnes seront conservées.'))return;
    if(kind==='partners'||kind==='siblings')data[kind]=data[kind].filter(q=>!((q.a===current&&q.b===p.id)||(q.b===current&&q.a===p.id)));
    else {const parent=kind==='parents'?p.id:current,child=kind==='parents'?current:p.id;data.links=data.links.filter(l=>l.parent!==parent||l.child!==child);}
    save('Lien retiré.');render();
  });
  row.append(b,unlink);return row;
}
function selectPerson(id,center=false) {
  if(!person(id))return;
  data.selected=id;
  if(!layout.has(id)){viewMode='all';foldedUp.clear();foldedDown.clear();drawGraph();}
  save();renderSelection();if(center)centerSelection();
}
function renderSelection() {
  const p=person(data.selected);if(!p)return;
  for (const [id,pos] of layout) {pos.node.classList.toggle('selected',id===p.id);pos.node.setAttribute('aria-pressed',String(id===p.id));}
  avatar($('avatar'),p);
  $('selected-name').textContent=fullName(p);$('selected-dates').textContent=longDates(p);
  const bio=$('bio');bio.replaceChildren();
  const age=ageOf(p);
  for(const [name,value] of [['Sexe',({F:'Féminin',M:'Masculin',X:'Autre'})[p.sex]],['Profession',p.occupation],[p.death?'Âge au décès':'Âge aujourd’hui (si en vie)',age===null?'':age+' ans'],['Notes',p.notes]])if(value){const line=el('p');line.append(el('strong','',name+' : '),document.createTextNode(value));bio.append(line);}
  $('fold-up').disabled=!parentsOf(data,p.id).length||viewMode==='descendants';
  $('fold-down').disabled=!childrenOf(data,p.id).length||viewMode==='ancestors';
  $('fold-up').textContent=foldedUp.has(p.id)?'Déplier les ascendants':'Replier les ascendants';
  $('fold-down').textContent=foldedDown.has(p.id)?'Déplier les descendants':'Replier les descendants';
  $('set-reference').disabled=data.reference===p.id;
  for (const [key,related] of [['parents',parentsOf(data,p.id)],['children',childrenOf(data,p.id)],['partners',neighbors(data.partners,p.id)],['siblings',siblingsOf(data,p.id)]].map(([key,ids])=>[key,ids.map(person).filter(Boolean)])) {
    $(key+'-count').textContent='('+related.length+')';
    $(key).replaceChildren(...(related.length?related.map(q=>makeLink(q,key)):[el('p','none','Aucun renseigné')]));
  }
}
function visibleState(state,mode,up,down) {
  const {next,incoming}=generations(state),ref=state.reference||state.selected;
  let ids;
  if(mode==='ancestors')ids=walk(incoming,ref,up);
  else if(mode==='descendants')ids=walk(next,ref,down);
  else{
    ids=new Set(state.people.map(p=>p.id));
    for(const [folded,map] of [[up,incoming],[down,next]])for(const id of folded)for(const relative of walk(map,id))if(relative!==id&&relative!==ref&&relative!==state.selected)ids.delete(relative);
  }
  return {...state,people:state.people.filter(p=>ids.has(p.id)),links:state.links.filter(l=>ids.has(l.parent)&&ids.has(l.child)),partners:state.partners.filter(p=>ids.has(p.a)&&ids.has(p.b)),siblings:state.siblings.filter(p=>ids.has(p.a)&&ids.has(p.b))};
}
function groupedRanks(state) {
  // Put partners / explicit siblings beside each other when contracting their groups preserves a DAG.
  let group=new Map(state.people.map(p=>[p.id,p.id]));
  function rankGroups(mapping) {
    const ids=[...new Set(mapping.values())];
    const g={people:ids.map(id=>({id})),links:[]};const keys=new Set();
    for(const l of state.links){const parent=mapping.get(l.parent),child=mapping.get(l.child);if(parent===child)throw Error('same generation');const key=JSON.stringify([parent,child]);if(!keys.has(key)){keys.add(key);g.links.push({parent,child});}}
    return generations(g).rank;
  }
  for(const p of [...state.partners,...state.siblings]){
    const a=group.get(p.a),b=group.get(p.b);if(a===b)continue;
    const proposal=new Map([...group].map(([id,g])=>[id,g===b?a:g]));
    try{rankGroups(proposal);group=proposal;}catch{}
  }
  const r=rankGroups(group);
  return {group,rank:new Map([...group].map(([id,g])=>[id,r.get(g)]))};
}
function drawGraph() {
  const visible=visibleState(data,viewMode,foldedUp,foldedDown),{incoming}=generations(visible),{group,rank}=groupedRanks(visible),rows=[];
  for(const p of visible.people){const r=rank.get(p.id);(rows[r]??=[]).push(p);}
  $('view').value=viewMode;
  $('reference').replaceChildren(...[...data.people].sort((a,b)=>fullName(a).localeCompare(fullName(b),'fr')).map(p=>new Option(fullName(p)+(p.birth?' ('+dateText(p.birth)+')':''),p.id)));
  $('reference').value=data.reference;
  $('unfold').disabled=!foldedUp.size&&!foldedDown.size;
  const cellW=236,cellH=188,w=196,h=104,pad=30;
  const width=Math.max($('viewport').clientWidth/zoom,Math.max(...rows.map(r=>r.length))*cellW+pad*2);
  const height=Math.max($('viewport').clientHeight/zoom,rows.length*cellH+pad*2);
  $('graph').style.width=width+'px';$('graph').style.height=height+'px';$('graph').style.transform='scale('+zoom+')';
  $('sizer').style.width=Math.ceil(width*zoom)+'px';$('sizer').style.height=Math.ceil(height*zoom)+'px';
  $('nodes').replaceChildren();$('links').replaceChildren();layout=new Map();
  rows.forEach((row,r)=>{
    const grouped=new Map();
    for(const p of row){const key=group.get(p.id);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(p);}
    const avg=ps=>{const xs=ps.flatMap(p=>incoming.get(p.id).map(id=>layout.get(id)?.x).filter(x=>x!==undefined));return xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:width/2;};
    row=[...grouped.values()].sort((a,b)=>avg(a)-avg(b)).flat();
    const left=(width-(row.length*cellW))/2+(cellW-w)/2;
    const top=pad+(height-rows.length*cellH-pad*2)/2+(cellH-h)/2+r*cellH;
    row.forEach((p,i)=>{
      const x=left+i*cellW,y=top;
      const b=el('button','node');b.type='button';b.style.left=x+'px';b.style.top=y+'px';b.setAttribute('aria-label',fullName(p));b.title=fullName(p);
      const info=el('div','node-info');info.append(el('span','node-name',fullName(p)),el('span','node-dates',shortDates(p)));
      const av=el('span','node-avatar');avatar(av,p);b.append(av,info);b.classList.toggle('reference',p.id===data.reference);
      b.addEventListener('click',()=>{selectPerson(p.id);if(matchMedia('(max-width:850px)').matches)document.querySelector('.details').scrollIntoView({block:'nearest',behavior:'smooth'});});
      $('nodes').append(b);layout.set(p.id,{x,y,node:b});
    });
  });
  function segment(x1,y1,x2,y2,kind='') {
    const dx=x2-x1,dy=y2-y1,length=Math.hypot(dx,dy);if(length<.1)return;
    const line=el('div','link-line '+kind);line.style.left=x1+'px';line.style.top=y1+'px';line.style.width=length+'px';line.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';$('links').append(line);
  }
  for(const l of visible.links) {
    const a=layout.get(l.parent),b=layout.get(l.child),ax=a.x+w/2,bx=b.x+w/2,ay=a.y+h,by=b.y;
    if(by-ay>cellH) {
      // Long connections bypass intermediate cards through the adjacent lane.
      const lane=b.x-12,lower=by-20;
      segment(ax,ay,ax,ay+20);segment(ax,ay+20,lane,ay+20);segment(lane,ay+20,lane,lower);segment(lane,lower,bx,lower);segment(bx,lower,bx,by);
    } else {
      const mid=(ay+by)/2;segment(ax,ay,ax,mid);segment(ax,mid,bx,mid);segment(bx,mid,bx,by);
    }
  }
  for(const [kind,pairs] of [['partner',visible.partners],['sibling',visible.siblings.filter(p=>!parentsOf(data,p.a).some(id=>parentsOf(data,p.b).includes(id)))]])for(const p of pairs){
    let a=layout.get(p.a),b=layout.get(p.b);if(a.x>b.x)[a,b]=[b,a];
    if(a.y===b.y&&b.x-a.x<=cellW+1)segment(a.x+w,a.y+h/2,b.x,b.y+h/2,kind);
    else {const lane=Math.min(a.y,b.y)-13;segment(a.x+w/2,a.y,a.x+w/2,lane,kind);segment(a.x+w/2,lane,b.x+w/2,lane,kind);segment(b.x+w/2,lane,b.x+w/2,b.y,kind);}
  }
  $('count').textContent=visible.people.length+' / '+data.people.length+' personne'+(data.people.length>1?'s':'')+' · '+visible.links.length+' lien'+(visible.links.length>1?'s':'')+' de filiation';
  renderSelection();
}
function centerSelection() {
  const p=layout.get(data.selected);if(!p)return;
  const v=$('viewport');v.scrollLeft=(p.x+98)*zoom-v.clientWidth/2;v.scrollTop=(p.y+52)*zoom-v.clientHeight/2;
}
function render(center=true) {
  const empty=!data.people.length;$('empty').hidden=!empty;$('workspace').hidden=empty;$('export').disabled=empty;
  if(!empty){if(!person(data.selected))data.selected=data.people[0].id;if(!person(data.reference))data.reference=data.selected;drawGraph();if(!layout.has(data.selected)){data.selected=data.reference;renderSelection();}if(center)centerSelection();}
  $('search').value='';$('results').hidden=true;
}
function setZoom(next) {
  zoom=Math.min(1.75,Math.max(.35,Math.round(next*100)/100));
  $('reset').textContent=Math.round(zoom*100)+' %';$('minus').disabled=zoom<=.35;$('plus').disabled=zoom>=1.75;
  if(data.people.length){drawGraph();centerSelection();}
}
function addRelations(state,mode,anchor,id,coParent='',sharedParents=[]) {
  const next={...state,links:[...state.links],partners:[...state.partners],siblings:[...state.siblings]};
  const add=(parent,child)=>{if(!next.links.some(l=>l.parent===parent&&l.child===child))next.links.push({parent,child});};
  if(mode==='parent')add(id,anchor);
  if(mode==='child'){add(anchor,id);if(coParent)add(coParent,id);}
  if(mode==='partner'&&!hasPair(next.partners,anchor,id))next.partners.push(pair(anchor,id));
  if(mode==='sibling'){
    for(const parent of sharedParents)add(parent,id);
    if(!parentsOf(next,anchor).some(p=>parentsOf(next,id).includes(p))&&!hasPair(next.siblings,anchor,id))next.siblings.push(pair(anchor,id));
  }
  return next;
}
function candidates(mode,id) {
  return data.people.filter(p=>{
    if(p.id===id)return false;
    if(mode==='parent'&&parentsOf(data,id).includes(p.id))return false;
    if(mode==='child'&&childrenOf(data,id).includes(p.id))return false;
    if(mode==='partner'&&hasPair(data.partners,id,p.id))return false;
    if(mode==='sibling'&&siblingsOf(data,id).includes(p.id))return false;
    try{validate(addRelations(data,mode,id,p.id));return true;}catch{return false;}
  }).sort((a,b)=>fullName(a).localeCompare(fullName(b),'fr'));
}
function updateMode() {
  const existing=$('mode').value==='existing';$('fields').hidden=existing;$('existing-wrap').hidden=!existing;$('error').textContent='';
  const co=$('co-parent').value,child=existing?$('existing').value:null;
  if(formMode==='child') {
    const partners=new Set(neighbors(data.partners,anchor));
    const options=data.people.filter(p=>p.id!==anchor&&p.id!==child).filter(p=>{
      if(!child)return true;
      try{validate(addRelations(data,'child',anchor,child,p.id));return true;}catch{return false;}
    }).sort((a,b)=>Number(partners.has(b.id))-Number(partners.has(a.id))||fullName(a).localeCompare(fullName(b),'fr'));
    $('co-parent').replaceChildren(new Option('Aucun / inconnu',''),...options.map(p=>new Option(fullName(p)+(partners.has(p.id)?' (conjoint)':''),p.id)));
    if(options.some(p=>p.id===co))$('co-parent').value=co;
  }
}
function refreshPhoto() {
  avatar($('photo-preview'),{first:$('first-name').value,last:$('last-name').value,photo:formPhoto});
  $('photo-remove').disabled=!formPhoto;
}
async function loadPhoto(event) {
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  const token=++photoToken;photoPending=true;$('submit').disabled=true;$('photo-status').textContent='Préparation de la photo…';
  let url;
  try {
    if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)||file.size>15*1024*1024)throw Error('Choisissez une image JPEG, PNG, WebP ou GIF de moins de 15 Mo.');
    url=URL.createObjectURL(file);const img=new Image();
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Image illisible.'));img.src=url;});
    if(token!==photoToken)return;
    const canvas=el('canvas'),scale=Math.min(1,320/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    let value=canvas.toDataURL('image/jpeg',.78);
    if(value.length>extras.photo)value=canvas.toDataURL('image/jpeg',.45);
    if(value.length>extras.photo||!photoValid(value))throw Error('Photo trop volumineuse.');
    formPhoto=value;refreshPhoto();$('photo-status').textContent='Photo prête, stockée localement.';
  }catch(e){if(token===photoToken)$('photo-status').textContent=e.message;}
  finally{if(url)URL.revokeObjectURL(url);if(token===photoToken){photoPending=false;$('submit').disabled=false;}}
}
const fields={first:'first-name',last:'last-name',birth:'birth',death:'death',sex:'sex',occupation:'occupation',birthPlace:'birth-place',deathPlace:'death-place',notes:'notes'};
function openForm(mode) {
  formMode=mode;anchor=data.selected;const edit=mode==='edit',related=['parent','child','partner','sibling'].includes(mode),p=edit?person(anchor):null;
  $('person-form').reset();$('error').textContent='';++photoToken;photoPending=false;$('submit').disabled=false;$('photo-status').textContent='';
  const labels={parent:'Ajouter un parent à ',child:'Ajouter un enfant à ',partner:'Ajouter un conjoint à ',sibling:'Ajouter un frère ou une sœur à '};
  $('dialog-title').textContent=edit?'Modifier la fiche':related?labels[mode]+fullName(person(anchor)):'Ajouter la première personne';
  $('mode-wrap').hidden=!related;$('mode').value='new';
  for(const [key,id] of Object.entries(fields))$(id).value=p?.[key]||'';
  formPhoto=p?.photo||'';refreshPhoto();
  const options=related?candidates(mode,anchor):[];$('existing').replaceChildren(...options.map(p=>new Option(fullName(p)+(p.birth?' ('+dateText(p.birth)+')':''),p.id)));
  $('mode').querySelector('[value=existing]').disabled=!options.length;
  $('co-parent-wrap').hidden=mode!=='child';$('co-parent').replaceChildren();
  $('shared-parents-wrap').hidden=mode!=='sibling';$('shared-parents').replaceChildren();
  if(mode==='sibling'){
    const parents=parentsOf(data,anchor).map(person).filter(Boolean);
    for(const p of parents){const label=el('label'),check=el('input');check.type='checkbox';check.value=p.id;check.checked=true;label.append(check,document.createTextNode(fullName(p)));$('shared-parents').append(label);}
    if(!parents.length)$('shared-parents').append(el('p','none','Aucun parent renseigné : le lien de fratrie sera enregistré directement.'));
  }
  updateMode();$('person-dialog').showModal();$('first-name').focus();
}
function submitForm(event) {
  event.preventDefault();if(photoPending)return;
  try {
    let next={...data,people:[...data.people]},id;
    const related=['parent','child','partner','sibling'].includes(formMode);
    if(related&&$('mode').value==='existing') {
      id=$('existing').value;if(!candidates(formMode,anchor).some(p=>p.id===id))throw Error('Cette personne ne peut pas être reliée.');
    } else {
      const p={id:formMode==='edit'?anchor:uid(),photo:formPhoto};
      for(const [key,field] of Object.entries(fields))p[key]=$(field).value.trim();
      if(!p.first&&!p.last)throw Error('Indiquez au moins un prénom ou un nom.');
      if(p.birth&&p.death&&p.death<p.birth)throw Error('La date de décès doit être postérieure ou égale à la naissance.');
      id=p.id;if(formMode==='edit')next.people=next.people.map(old=>old.id===id?p:old);else next.people.push(p);
    }
    if(related)next=addRelations(next,formMode,anchor,id,formMode==='child'?$('co-parent').value:'',formMode==='sibling'?[...$('shared-parents').querySelectorAll('input:checked')].map(e=>e.value):[]);
    next.selected=id;if(!next.reference)next.reference=id;
    data=validate(next);
    if(!visibleState(data,viewMode,foldedUp,foldedDown).people.some(p=>p.id===id)){viewMode='all';foldedUp.clear();foldedDown.clear();}
    $('person-dialog').close();save();render();
  } catch(e){$('error').textContent=e.message;}
}
function deletePerson() {
  const p=person(data.selected);if(!p)return;
  if(!confirm('Supprimer '+fullName(p)+' et ses liens de parenté ? Les autres personnes seront conservées.'))return;
  const neighbor=data.links.find(l=>l.parent===p.id||l.child===p.id);
  data.people=data.people.filter(q=>q.id!==p.id);data.links=data.links.filter(l=>l.parent!==p.id&&l.child!==p.id);
  for(const kind of ['partners','siblings'])data[kind]=data[kind].filter(q=>q.a!==p.id&&q.b!==p.id);
  foldedUp.delete(p.id);foldedDown.delete(p.id);
  data.selected=neighbor?(neighbor.parent===p.id?neighbor.child:neighbor.parent):(data.people[0]?.id??null);
  if(data.reference===p.id)data.reference=data.selected;save('Personne supprimée.');render();
}
function download() {
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='genealogie-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  notice('Export de votre arbre préparé.');
}
async function importFile(event) {
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  try {
    const next=validate(JSON.parse(await file.text()));
    if(data.people.length&&!confirm('Remplacer votre arbre actuel par les '+next.people.length+' personnes du fichier ? Exportez votre arbre actuel avant si vous souhaitez le conserver.'))return;
    data=next;viewMode='all';foldedUp.clear();foldedDown.clear();save('Arbre importé.');render();
  } catch(e){notice('Import impossible : '+e.message,true);}
}
function search() {
  const query=normalize($('search').value.trim()),results=$('results');
  results.replaceChildren();if(!query){results.hidden=true;return;}
  const matches=data.people.filter(p=>normalize(fullName(p)).includes(query)||normalize(p.last+' '+p.first).includes(query)).sort((a,b)=>fullName(a).localeCompare(fullName(b),'fr'));
  if(!matches.length)results.append(el('p','','Aucun résultat.'));
  for(const p of matches) {
    const b=el('button','',fullName(p)+(p.birth?' · '+dateText(p.birth):''));b.type='button';b.addEventListener('click',()=>{selectPerson(p.id,true);results.hidden=true;$('search').value='';});results.append(b);
  }
  results.hidden=false;
}
$('first').addEventListener('click',()=>openForm('first'));
$('add-parent').addEventListener('click',()=>openForm('parent'));
$('add-child').addEventListener('click',()=>openForm('child'));
$('add-partner').addEventListener('click',()=>openForm('partner'));
$('add-sibling').addEventListener('click',()=>openForm('sibling'));
$('photo-file').addEventListener('change',loadPhoto);
$('photo-remove').addEventListener('click',()=>{++photoToken;photoPending=false;$('submit').disabled=false;formPhoto='';$('photo-status').textContent='';refreshPhoto();});
$('person-dialog').addEventListener('close',()=>{++photoToken;photoPending=false;});
$('existing').addEventListener('change',updateMode);
function setReference(id){data.reference=id;data.selected=id;foldedUp.clear();foldedDown.clear();save();render();}
$('reference').addEventListener('change',()=>setReference($('reference').value));
$('set-reference').addEventListener('click',()=>setReference(data.selected));
$('view').addEventListener('change',()=>{viewMode=$('view').value;data.selected=data.reference;foldedUp.clear();foldedDown.clear();save();render();});
$('unfold').addEventListener('click',()=>{foldedUp.clear();foldedDown.clear();render();});
for(const [id,set] of [['fold-up',foldedUp],['fold-down',foldedDown]])$(id).addEventListener('click',()=>{const p=data.selected;if(set.has(p))set.delete(p);else set.add(p);render();});
$('edit').addEventListener('click',()=>openForm('edit'));
$('delete').addEventListener('click',deletePerson);
$('person-form').addEventListener('submit',submitForm);
$('mode').addEventListener('change',updateMode);
for(const id of ['cancel','close'])$(id).addEventListener('click',()=>$('person-dialog').close());
$('center').addEventListener('click',centerSelection);
$('minus').addEventListener('click',()=>setZoom(zoom-.15));
$('plus').addEventListener('click',()=>setZoom(zoom+.15));
$('reset').addEventListener('click',()=>setZoom(1));
$('search').addEventListener('input',search);
$('search').addEventListener('keydown',e=>{if(e.key==='Escape')$('results').hidden=true;if(e.key==='Enter')$('results').querySelector('button')?.click();});
document.addEventListener('click',e=>{if(!e.target.closest('.search-wrap'))$('results').hidden=true;});
$('export').addEventListener('click',download);
$('import').addEventListener('click',()=>$('import-file').click());
$('import-file').addEventListener('change',importFile);
let resizeTimer;
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(data.people.length){drawGraph();centerSelection();}},100);});
try {const saved=localStorage.getItem(KEY);if(saved){data=validate(JSON.parse(saved));notice('Arbre enregistré sur cet appareil.');}}
catch {notice('Impossible de lire la sauvegarde locale. Importez une sauvegarde ou créez un nouvel arbre.',true);}
render();
