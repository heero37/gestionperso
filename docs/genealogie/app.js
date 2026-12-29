'use strict';
const $ = id => document.getElementById(id);
const KEY = 'gestionperso.genealogie.v1';
const emptyData = () => ({version:1, people:[], links:[], selected:null});
let data = emptyData(), zoom = 1, layout = new Map(), formMode = 'first', anchor = null;
const dateValid = value => {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0,10) === value;
};
function validate(raw) {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.people) || !Array.isArray(raw.links)) throw Error('Format de sauvegarde non reconnu.');
  const ids = new Set();
  const people = raw.people.map(p => {
    if (!p || typeof p.id !== 'string' || !p.id || ids.has(p.id)) throw Error('Identifiant de personne invalide ou en double.');
    ids.add(p.id);
    for (const k of ['first','last','birth','death']) if (typeof p[k] !== 'string') throw Error('Fiche incomplète.');
    if ((!p.first.trim() && !p.last.trim()) || p.first.length > 100 || p.last.length > 100 || !dateValid(p.birth) || !dateValid(p.death) || (p.birth && p.death && p.death < p.birth)) throw Error('Nom ou dates invalides.');
    return {id:p.id,first:p.first.trim(),last:p.last.trim(),birth:p.birth,death:p.death};
  });
  const links = [], seen = new Map();
  for (const l of raw.links) {
    if (!l || !ids.has(l.parent) || !ids.has(l.child) || l.parent === l.child) throw Error('Lien de parenté invalide.');
    if (!seen.has(l.parent)) seen.set(l.parent,new Set());
    if (seen.get(l.parent).has(l.child)) throw Error('Lien de parenté en double.');
    seen.get(l.parent).add(l.child);
    links.push({parent:l.parent,child:l.child});
  }
  const normalized = {version:1,people,links,selected:ids.has(raw.selected)?raw.selected:(people[0]?.id ?? null)};
  generations(normalized);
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
const longDates = p => 'Naissance : '+(dateText(p.birth)||'non renseignée')+'\nDécès : '+(dateText(p.death)||'non renseigné');
const normalize = str => str.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function el(tag,cls,content) {const node=document.createElement(tag);if(cls)node.className=cls;if(content!==undefined)node.textContent=content;return node;}
function makeLink(p,kind) {
  const row=el('div','relation-row'),b=el('button','person-link',fullName(p)),unlink=el('button','unlink','×');
  b.type='button';b.addEventListener('click',()=>selectPerson(p.id,true));
  unlink.type='button';unlink.title='Retirer ce lien';unlink.setAttribute('aria-label','Retirer le lien avec '+fullName(p));
  unlink.addEventListener('click',()=>{
    if(!confirm('Retirer le lien avec '+fullName(p)+' ? Les deux personnes seront conservées.'))return;
    const parent=kind==='parents'?p.id:data.selected,child=kind==='parents'?data.selected:p.id;
    data.links=data.links.filter(l=>l.parent!==parent||l.child!==child);
    save('Lien retiré.');render();
  });
  row.append(b,unlink);return row;
}
function selectPerson(id,center=false) {
  if(!person(id))return;
  data.selected=id; save(); renderSelection();
  if(center)centerSelection();
}
function renderSelection() {
  const p=person(data.selected);if(!p)return;
  for (const [id,pos] of layout) {pos.node.classList.toggle('selected',id===p.id);pos.node.setAttribute('aria-pressed',String(id===p.id));}
  $('avatar').textContent=initials(p).toUpperCase();
  $('selected-name').textContent=fullName(p);$('selected-dates').textContent=longDates(p);
  for (const [key,related] of [['parents',data.links.filter(l=>l.child===p.id).map(l=>person(l.parent))],['children',data.links.filter(l=>l.parent===p.id).map(l=>person(l.child))]]) {
    $(key+'-count').textContent='('+related.length+')';
    $(key).replaceChildren(...(related.length?related.map(q=>makeLink(q,key)):[el('p','none','Aucun renseigné')]));
  }
}
function drawGraph() {
  const {rank,incoming}=generations(data),rows=[];
  for(const p of data.people){const r=rank.get(p.id);(rows[r]??=[]).push(p);}
  const cellW=236,cellH=188,w=196,h=104,pad=30;
  const width=Math.max($('viewport').clientWidth/zoom,Math.max(...rows.map(r=>r.length))*cellW+pad*2);
  const height=Math.max($('viewport').clientHeight/zoom,rows.length*cellH+pad*2);
  $('graph').style.width=width+'px';$('graph').style.height=height+'px';$('graph').style.transform='scale('+zoom+')';
  $('sizer').style.width=Math.ceil(width*zoom)+'px';$('sizer').style.height=Math.ceil(height*zoom)+'px';
  $('nodes').replaceChildren();$('links').replaceChildren();layout=new Map();
  rows.forEach((row,r)=>{
    if(r>0) {
      const avg=p=>{const xs=incoming.get(p.id).map(id=>layout.get(id)?.x).filter(x=>x!==undefined);return xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:width/2;};
      row.sort((a,b)=>avg(a)-avg(b));
    }
    const left=(width-(row.length*cellW))/2+(cellW-w)/2;
    const top=pad+(height-rows.length*cellH-pad*2)/2+(cellH-h)/2+r*cellH;
    row.forEach((p,i)=>{
      const x=left+i*cellW,y=top;
      const b=el('button','node');b.type='button';b.style.left=x+'px';b.style.top=y+'px';b.setAttribute('aria-label',fullName(p));b.title=fullName(p);
      const info=el('div','node-info');info.append(el('span','node-name',fullName(p)),el('span','node-dates',shortDates(p)));
      b.append(el('span','node-avatar',initials(p).toUpperCase()),info);
      b.addEventListener('click',()=>{selectPerson(p.id);if(matchMedia('(max-width:850px)').matches)document.querySelector('.details').scrollIntoView({block:'nearest',behavior:'smooth'});});
      $('nodes').append(b);layout.set(p.id,{x,y,node:b});
    });
  });
  function segment(x1,y1,x2,y2) {
    const dx=x2-x1,dy=y2-y1,length=Math.hypot(dx,dy);if(length<.1)return;
    const line=el('div','link-line');line.style.left=x1+'px';line.style.top=y1+'px';line.style.width=length+'px';line.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';$('links').append(line);
  }
  for(const l of data.links) {
    const a=layout.get(l.parent),b=layout.get(l.child),ax=a.x+w/2,bx=b.x+w/2,ay=a.y+h,by=b.y;
    if(by-ay>cellH) {
      // Long connections bypass intermediate cards through the adjacent lane.
      const lane=b.x-12,lower=by-20;
      segment(ax,ay,ax,ay+20);segment(ax,ay+20,lane,ay+20);segment(lane,ay+20,lane,lower);segment(lane,lower,bx,lower);segment(bx,lower,bx,by);
    } else {
      const mid=(ay+by)/2;segment(ax,ay,ax,mid);segment(ax,mid,bx,mid);segment(bx,mid,bx,by);
    }
  }
  $('count').textContent=data.people.length+' personne'+(data.people.length>1?'s':'')+' · '+data.links.length+' lien'+(data.links.length>1?'s':'');
  renderSelection();
}
function centerSelection() {
  const p=layout.get(data.selected);if(!p)return;
  const v=$('viewport');v.scrollLeft=(p.x+98)*zoom-v.clientWidth/2;v.scrollTop=(p.y+52)*zoom-v.clientHeight/2;
}
function render(center=true) {
  const empty=!data.people.length;$('empty').hidden=!empty;$('workspace').hidden=empty;$('export').disabled=empty;
  if(!empty){if(!person(data.selected))data.selected=data.people[0].id;drawGraph();if(center)centerSelection();}
  $('search').value='';$('results').hidden=true;
}
function setZoom(next) {
  zoom=Math.min(1.75,Math.max(.35,Math.round(next*100)/100));
  $('reset').textContent=Math.round(zoom*100)+' %';$('minus').disabled=zoom<=.35;$('plus').disabled=zoom>=1.75;
  if(data.people.length){drawGraph();centerSelection();}
}
function candidates(mode,id) {
  return data.people.filter(p=>{
    if(p.id===id)return false;
    const link=mode==='parent'?{parent:p.id,child:id}:{parent:id,child:p.id};
    if(data.links.some(l=>l.parent===link.parent&&l.child===link.child))return false;
    try{generations({...data,links:[...data.links,link]});return true;}catch{return false;}
  }).sort((a,b)=>fullName(a).localeCompare(fullName(b),'fr'));
}
function updateMode() {
  const existing=$('mode').value==='existing';$('fields').hidden=existing;$('existing-wrap').hidden=!existing;$('error').textContent='';
}
function openForm(mode) {
  formMode=mode;anchor=data.selected;const edit=mode==='edit',related=mode==='parent'||mode==='child',p=edit?person(anchor):null;
  $('person-form').reset();$('error').textContent='';
  $('dialog-title').textContent=edit?'Modifier la fiche':mode==='parent'?'Ajouter un parent à '+fullName(person(anchor)):mode==='child'?'Ajouter un enfant à '+fullName(person(anchor)):'Ajouter la première personne';
  $('mode-wrap').hidden=!related;$('mode').value='new';
  $('first-name').value=p?.first||'';$('last-name').value=p?.last||'';$('birth').value=p?.birth||'';$('death').value=p?.death||'';
  const options=related?candidates(mode,anchor):[];$('existing').replaceChildren(...options.map(p=>new Option(fullName(p)+(p.birth?' ('+dateText(p.birth)+')':''),p.id)));
  $('mode').querySelector('[value=existing]').disabled=!options.length;
  updateMode();$('person-dialog').showModal();$('first-name').focus();
}
function submitForm(event) {
  event.preventDefault();
  try {
    let next={...data,people:[...data.people],links:[...data.links]},id;
    const related=formMode==='parent'||formMode==='child';
    if(related&&$('mode').value==='existing') {
      id=$('existing').value;if(!candidates(formMode,anchor).some(p=>p.id===id))throw Error('Cette personne ne peut pas être reliée.');
    } else {
      const p={id:formMode==='edit'?anchor:uid(),first:$('first-name').value.trim(),last:$('last-name').value.trim(),birth:$('birth').value,death:$('death').value};
      if(!p.first&&!p.last)throw Error('Indiquez au moins un prénom ou un nom.');
      if(p.birth&&p.death&&p.death<p.birth)throw Error('La date de décès doit être postérieure ou égale à la naissance.');
      id=p.id;
      if(formMode==='edit')next.people=next.people.map(old=>old.id===id?p:old);else next.people.push(p);
    }
    if(related)next.links.push(formMode==='parent'?{parent:id,child:anchor}:{parent:anchor,child:id});
    next.selected=id;data=validate(next);$('person-dialog').close();save();render();
  } catch(e){$('error').textContent=e.message;}
}
function deletePerson() {
  const p=person(data.selected);if(!p)return;
  if(!confirm('Supprimer '+fullName(p)+' et ses liens de parenté ? Les autres personnes seront conservées.'))return;
  const neighbor=data.links.find(l=>l.parent===p.id||l.child===p.id);
  data.people=data.people.filter(q=>q.id!==p.id);data.links=data.links.filter(l=>l.parent!==p.id&&l.child!==p.id);
  data.selected=neighbor?(neighbor.parent===p.id?neighbor.child:neighbor.parent):(data.people[0]?.id??null);
  save('Personne supprimée.');render();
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
    data=next;save('Arbre importé.');render();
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
