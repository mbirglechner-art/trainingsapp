// Trainingsapp – Hauptlogik. Ein einfacher Zustand (S), der in IndexedDB gespeichert wird,
// und eine render()-Funktion, die den aktuellen Bildschirm neu zeichnet.
(function(){
'use strict';
var IMG_BASE='https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
var GROUPS=['Brust','Rücken','Schultern','Beine','Arme','Rumpf','Sonstige'];
var S=null;                 // gespeicherter Zustand
var ui={tab:'plans',screen:'plans',p:{},sheet:null,scroll:{}};
var photoUrls={};           // Foto-ID -> Object-URL
var $view,$sheet,$tabs;

// ---------- Hilfsfunktionen ----------
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function f(n){return (Math.round(n*10)/10).toLocaleString('de-DE');}
function kg(n){return Math.round(n).toLocaleString('de-DE');}
function rm(w,r){return r>0?w*(1+r/30):0;}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7);}
function iso(d){var x=new Date(d);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');}
function dlabel(s){var p=s.split('-');return Number(p[2])+'.'+Number(p[1])+'.';}
function dlong(s){var p=s.split('-');return Number(p[2])+'.'+Number(p[1])+'.'+p[0];}
function dur(ms){var t=Math.max(0,Math.floor(ms/1000)),h=Math.floor(t/3600),m=Math.floor(t/60)%60,x=t%60;function p(v){return (v<10?'0':'')+v;}return (h?h+':'+p(m):m)+':'+p(x);}
function setTxt(sets){return sets.map(function(s){return (s.warm?'A ':'')+(s.w?f(s.w)+'×':'')+s.r+(s.rpe?' @'+f(s.rpe):'');}).join(' · ');}
function work(sets){return sets.filter(function(s){return !s.warm;});}
function setOne(s){return s.w?f(s.w)+' kg × '+s.r:s.r+' Wdh.';}
function ex(id){return S.exercises[id];}
function icon(name){var p={chev:'<path d="M9 6l6 6-6 6"/>',back:'<path d="M15 6l-6 6 6 6"/>',trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',up:'<path d="M6 15l6-6 6 6"/>',down:'<path d="M6 9l6 6 6-6"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>',more:'<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',check:'<path d="M5 12l5 5 9-10"/>'}[name];return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>';}

// ---------- Speichern ----------
var saveTimer=null;
function save(){clearTimeout(saveTimer);saveTimer=null;DB.set('state',S).catch(function(e){toast('Speichern fehlgeschlagen: '+e.message);});}
function saveNow(){clearTimeout(saveTimer);return DB.set('state',S);}
function freshState(){
  var exs={};CATALOG.forEach(function(c){exs[c.id]={id:c.id,name:c.n,alias:c.a.slice(),group:c.g,equip:c.q,type:c.t,img:c.img,steps:c.s.slice(),notesExec:'',notesEquip:'',photos:[],custom:false};});
  return {v:1,exercises:exs,plans:[],activePlan:null,sessions:[],active:null,settings:{lastBackup:null,created:new Date().toISOString()}};
}

// ---------- Auswertungen ----------
var histCache=null;
function history(){ // exId -> [{date, sets:[{w,r}], sid}]
  if(histCache)return histCache;
  var h={};S.sessions.slice().sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:(a.start||0)-(b.start||0);}).forEach(function(s){s.items.forEach(function(it){if(!work(it.sets).length)return;(h[it.exId]=h[it.exId]||[]).push({date:s.date,sets:it.sets,sid:s.id});});});
  histCache=h;return h;
}
function invalidate(){histCache=null;}
function bestOf(exId){var b=null;(history()[exId]||[]).forEach(function(x){work(x.sets).forEach(function(s){var v=rm(s.w,s.r);if(v>0&&(!b||v>b.v))b={w:s.w,r:s.r,v:v,date:x.date};});});return b;}
function lastOf(exId){var h=history()[exId];return h&&h.length?h[h.length-1]:null;}
function topSet(sets){sets=work(sets).length?work(sets):sets;return sets.reduce(function(a,s){return rm(s.w,s.r)>rm(a.w,a.r)?s:a;},sets[0]);}
function activePlan(){return S.plans.filter(function(p){return p.id===S.activePlan;})[0]||S.plans[0]||null;}
function plan(){var v=ui.viewPlan&&S.plans.filter(function(p){return p.id===ui.viewPlan;})[0];return v||activePlan();}
function photoUrl(id){if(photoUrls[id])return photoUrls[id];return null;}
function loadPhotos(){return DB.allPhotos().then(function(all){Object.keys(all).forEach(function(k){photoUrls[k]=URL.createObjectURL(all[k]);});});}
function imgs(e){
  var out=[];for(var i=0;i<2;i++){var pid=e.photos&&e.photos[i];if(pid&&photoUrl(pid))out.push(photoUrl(pid));else if(e.img)out.push(IMG_BASE+e.img+'/'+i+'.jpg');else out.push(null);}
  return out;
}
function imgHtml(e,big){var u=imgs(e);return '<div class="imgs'+(big?' big':'')+'">'+u.map(function(x,i){return x?'<img src="'+esc(x)+'" crossorigin="anonymous" alt="'+esc(e.name)+(i?' Endposition':' Startposition')+'" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement(\'div\'),{className:\'ph\',textContent:\'Bild nicht verfügbar\'}))">':'<div class="ph">'+(i?'Bild 2 · Ende':'Bild 1 · Start')+'<br><span>eigenes Foto unter „Bearbeiten“</span></div>';}).join('')+'</div>';}
function notesHtml(e){var h='';if(e.notesExec)h+='<div class="note"><b>Ausführung:</b> '+esc(e.notesExec)+'</div>';if(e.notesEquip)h+='<div class="note"><b>Gerät:</b> '+esc(e.notesEquip)+'</div>';return h;}

// ---------- Rendering ----------
function render(){
  var sc=$view.querySelector('.scroll');if(sc)ui.scroll[ui.screenKey]=sc.scrollTop;
  var fn=screens[ui.screen]||screens.plans;
  ui.screenKey=ui.screen+(ui.p.key||'');
  $view.innerHTML=fn();
  var sc2=$view.querySelector('.scroll');if(sc2&&ui.keepScroll)sc2.scrollTop=ui.scroll[ui.screenKey]||0;
  ui.keepScroll=true;
  Array.prototype.forEach.call($tabs.querySelectorAll('[data-tab]'),function(b){b.classList.toggle('on',b.dataset.tab===ui.tab);b.setAttribute('aria-current',b.dataset.tab===ui.tab?'page':'false');});
  renderSheet();if(S)tick();
}
function go(screen,p,tab){ui.screen=screen;ui.p=p||{};if(tab)ui.tab=tab;ui.keepScroll=false;ui.sheet=null;render();}
function header(title,opts){opts=opts||{};return '<header class="hd">'+(opts.back?'<button class="link" data-a="'+opts.back+'"'+(opts.backArg!=null?' data-arg="'+esc(opts.backArg)+'"':'')+'>'+icon('back')+' '+esc(opts.backLabel||'Zurück')+'</button>':'')+'<div class="hrow"><h1>'+esc(title)+'</h1>'+(opts.right||'')+'</div>'+(opts.sub?'<div class="sub">'+opts.sub+'</div>':'')+'</header>';}
function toast(msg){var t=document.createElement('div');t.className='toast';t.textContent=msg;document.body.appendChild(t);setTimeout(function(){t.remove();},2600);}

var screens={};

// ----- Pläne -----
screens.plans=function(){
  var banners='';
  if(!navigator.standalone&&!window.matchMedia('(display-mode: standalone)').matches)banners+='<div class="card hint"><b>Tipp:</b> In Safari auf „Teilen“ und „Zum Home-Bildschirm“ tippen. Dann läuft die App im Vollbild und offline.</div>';
  var lb=S.settings.lastBackup;if(S.sessions.length&&(!lb||Date.now()-new Date(lb).getTime()>14*864e5))banners+='<button class="card hint warn" data-a="backup"><b>Backup fällig:</b> Letzte Sicherung '+(lb?'am '+dlong(iso(lb)):'noch nie')+'. Jetzt sichern ›</button>';
  var P=ui.viewPlan&&S.plans.filter(function(x){return x.id===ui.viewPlan;})[0];
  if(!P){
    var h=header('Pläne',{right:'<button class="btn ghost sm" data-a="openMore" aria-label="Mehr">'+icon('more')+'</button>'});
    if(!S.plans.length)return h+'<div class="scroll">'+banners+'<div class="card empty"><div class="big">Noch kein Plan</div><p>Lege einen Plan an oder importiere deine Excel-Tabelle oder einen PDF-Plan.</p><button class="btn primary full" data-a="newPlan">Neuen Plan anlegen</button><button class="btn ghost full" data-a="go" data-arg="import">Plan importieren (Excel oder PDF)</button></div></div>';
    var act=activePlan();
    var list=S.plans.slice().sort(function(a,b){return (b===act)-(a===act)||a.name.localeCompare(b.name,'de');}).map(function(x){var w=x.weeks[x.currentWeek]||x.weeks[0]||{days:[]},n=S.sessions.filter(function(se){return se.planId===x.id;}).length;
      return '<button class="card row item" data-a="viewPlan" data-arg="'+x.id+'"><div class="grow"><div class="row g8">'+'<div class="t">'+esc(x.name)+'</div>'+(x===act?'<span class="badge">Aktiv</span>':'')+'</div><div class="s">'+x.weeks.length+' Woche'+(x.weeks.length===1?'':'n')+' · '+w.days.length+' Tage pro Woche'+(x.weeks.length>1?' · dran: '+esc(w.name||''):'')+(n?' · '+n+' Trainings':'')+'</div></div>'+icon('chev')+'</button>';}).join('');
    return h+'<div class="scroll">'+banners+'<div class="lbl mt">Plankatalog · '+S.plans.length+' Plän'+(S.plans.length===1?'':'e')+'</div><div class="list">'+list+'</div><div class="grid2 mt8"><button class="btn ghost" data-a="newPlan">+ Neuer Plan</button><button class="btn ghost" data-a="go" data-arg="import">Importieren</button></div></div>';
  }
  var isAct=P===activePlan();
  var w=P.weeks[P.currentWeek]||P.weeks[0];
  var weekNav=P.weeks.length>1?'<div class="weeknav"><button class="btn ghost sm" data-a="week" data-arg="-1" aria-label="Vorherige Woche">'+icon('back')+'</button><span>'+esc(w.name)+' von '+P.weeks.length+'</span><button class="btn ghost sm" data-a="week" data-arg="1" aria-label="Nächste Woche">'+icon('chev')+'</button></div>':'';
  var days=w.days.map(function(d,i){return '<button class="card row item" data-a="openDay" data-arg="'+i+'"><div class="num">'+(i+1)+'</div><div class="grow"><div class="t">'+esc(d.name)+'</div><div class="s">'+d.items.length+' Übungen · '+esc(d.items.slice(0,3).map(function(it){return ex(it.exId)?ex(it.exId).name:'?';}).join(', '))+'</div></div>'+icon('chev')+'</button>';}).join('');
  return header(P.name,{back:'planList',backLabel:'Pläne'})+'<div class="scroll"><div class="card"><div class="row between"><div class="lbl">'+(isAct?'Aktiver Plan':'Nicht aktiv')+'</div><button class="btn ghost sm" data-a="go" data-arg="planEdit">Bearbeiten</button></div>'+(isAct?'':'<button class="btn primary full mt8" data-a="activatePlan" data-arg="'+P.id+'">Als aktiven Plan setzen</button><div class="s mt8">Der aktive Plan bestimmt, welches Training im Reiter „Training“ als Nächstes vorgeschlagen wird.</div>')+weekNav+'</div><div class="list">'+days+'</div></div>';
};
screens.day=function(){
  var P=plan(),w=P.weeks[P.currentWeek],d=w.days[ui.p.day];if(!d)return screens.plans();
  var modes=ui.p.modes||(ui.p.modes={});
  var allMax=d.items.length&&d.items.every(function(it){return modes[it.exId]==='max';});
  var G=ssGroups(d.items);
  var items=d.items.map(function(it,i){var e=ex(it.exId);if(!e)return '';var g=G[i];var m=modes[it.exId]||'last',b=bestOf(it.exId),l=lastOf(it.exId),val='Noch keine Werte',sub='',cls='muted';
    if(m==='max'&&b){val=setOne(b);sub='1RM '+f(b.v)+' kg · '+dlabel(b.date);cls='acc';}
    if(m==='last'&&l){val=setOne(topSet(l.sets));sub=setTxt(work(l.sets))+' · '+dlabel(l.date);cls='';}var ph=progressHint(it);if(ph)sub+='<br><b class="acc">'+esc(ph.short)+'</b>';
    return '<div class="card'+(g?' ss'+(g.pos<g.size-1?' ssnext':''):'')+'"><div class="row top"><div class="grow">'+(g?'<div class="sslbl">Supersatz '+g.tag+'</div>':'')+'<div class="t">'+esc(e.name)+'</div><div class="s">'+target(it)+'</div>'+noteHtml(it)+'</div><div class="seg"><button class="'+(m==='last'?'on':'')+'" data-a="mode" data-arg="'+it.exId+'|last">Letztes</button><button class="'+(m==='max'?'on':'')+'" data-a="mode" data-arg="'+it.exId+'|max">Max</button></div></div><div class="row between mt8"><div class="val '+cls+'">'+val+'</div><div class="s right">'+sub+'</div></div></div>';}).join('');
  return header(d.name,{back:'go',backArg:'plans',backLabel:'Pläne',sub:esc(P.name)+' · '+esc(w.name)+' · '+d.items.length+' Übungen'})+
    '<div class="bar"><span class="s">Alle zeigen:</span><div class="seg"><button class="'+(allMax?'':'on')+'" data-a="modeAll" data-arg="last">Letztes</button><button class="'+(allMax?'on':'')+'" data-a="modeAll" data-arg="max">Max</button></div><button class="btn ghost sm" data-a="go" data-arg="dayEdit" data-arg2="'+ui.p.day+'">Bearbeiten</button></div>'+
    '<div class="scroll list">'+(items||'<div class="card empty">Noch keine Übungen. Tippe auf „Bearbeiten“.</div>')+'</div><div class="foot"><button class="btn primary full" data-a="startDay" data-arg="'+ui.p.day+'">Training starten</button></div>';
};
function ssGroups(items){var res=[],gid=0,i=0;while(i<items.length){var j=i;while(j<items.length-1&&items[j].ss)j++;if(j>i){var L=String.fromCharCode(65+gid++);for(var k=i;k<=j;k++)res[k]={start:i,end:j,pos:k-i,size:j-i+1,tag:L+(k-i+1)};}else res[i]=null;i=j+1;}return res;}
function noteHtml(it){return it.note?'<div class="pnote">'+esc(it.note)+'</div>':'';}
function rmsHtml(b){if(!b)return '';return '<div class="rms">'+[8,12,20].map(function(r){var w=Math.floor(b.v/(1+r/30)*2)/2;return '<div><b>'+f(w)+' kg</b><span>für '+r+' Wdh.</span></div>';}).join('')+'</div>';}
function upperReps(t){var m=String(t||'').match(/(\d+)\s*[-–]\s*(\d+)/);if(m)return Number(m[2]);m=String(t||'').match(/^\s*(\d+)/);return m?Number(m[1]):0;}
function rpeRm(x){return rm(x.w,x.r+(10-x.rpe));}
// Vorschlag fürs heutige Training: mit RPE-Angaben aus dem letzten Training (Ziel RPE 8), sonst nach Wdh.-Regel
function progressHint(it){
  var h=history()[it.exId]||[],l=h[h.length-1];if(!l)return null;
  var rated=work(l.sets).filter(function(x){return x.rpe&&x.r;});
  if(rated.length){
    var e1=Math.max.apply(null,rated.map(rpeRm)),tr=upperReps(it.reps)||work(l.sets)[0].r||8,top=topSet(l.sets);
    var w=Math.floor(e1/(1+(tr+2)/30)/2.5)*2.5;if(!w||!top)return null;var avg=rated.reduce(function(a,x){return a+x.rpe;},0)/rated.length;
    var d=Math.round((w-top.w)*2)/2;if(Math.abs(d)<2.5)return null;
    return {kind:d>0?'up':'down',w:w,reps:tr,short:(d>0?'Steigern':'Leichter')+': '+f(w)+' kg',text:'Letztes Mal Ø RPE '+f(Math.round(avg*2)/2)+' bei '+setOne(top)+'. Für '+tr+' Wdh. mit RPE 8 (2 Wdh. Reserve) passen heute etwa <b>'+f(w)+' kg</b>.'};
  }
  var up=upperReps(it.reps);if(!up||h.length<2)return null;var ok=h.slice(-2).every(function(x){var w=work(x.sets);return w.length&&w.every(function(s){return s.r>=up;});});
  return ok?{kind:'up',inc:2.5,short:'Steigern: +2,5 kg',text:'Die letzten 2 Trainings hast du in allen Sätzen mindestens '+up+' Wdh. geschafft. Vorschlag: +2,5 kg.'}:null;
}
function hintHtml(it,btn){var ph=progressHint(it);if(!ph)return '';return '<div class="hint2"><div class="grow"><b>'+(ph.kind==='up'?'Steigern':'Gewicht anpassen')+':</b> '+ph.text+'</div>'+(btn?'<button class="btn primary sm" data-a="applyInc">Übernehmen</button>':'')+'</div>';}
function media(e){var u=e.video&&photoUrl(e.video);if(u)return '<video class="vid" src="'+esc(u)+'" controls playsinline loop muted preload="metadata"></video>';return imgHtml(e,true);}
function restSecs(it){var m=String(it.rest||'').match(/(\d+(?:[.,]\d+)?)/);var v=m?parseFloat(m[1].replace(',','.')):2;return Math.round((v>15?v:v*60));}
function target(it){var a=[],n=typeof it.sets==='number'?it.sets:it.ps;if(n)a.push(n+' Sätze');if(it.reps)a.push(esc(it.reps)+(/^\d/.test(it.reps)?' Wdh.':''));if(it.rest)a.push(esc(it.rest)+' min Pause');return a.join(' · ')||'&nbsp;';}
screens.dayEdit=function(){
  var P=plan(),w=P.weeks[P.currentWeek],d=w.days[ui.p.day];
  var items=d.items.map(function(it,i){var e=ex(it.exId)||{name:'?'};return '<div class="card"><div class="row"><div class="grow t">'+esc(e.name)+'</div><button class="icon" data-a="itemMove" data-arg="'+i+'|-1" aria-label="Nach oben">'+icon('up')+'</button><button class="icon" data-a="itemMove" data-arg="'+i+'|1" aria-label="Nach unten">'+icon('down')+'</button><button class="icon" data-a="itemDel" data-arg="'+i+'" aria-label="Entfernen">'+icon('trash')+'</button></div><div class="grid3 mt8"><label>Sätze<input inputmode="numeric" data-in="item" data-arg="'+i+'|sets" value="'+esc(it.sets||'')+'"></label><label>Wdh.<input data-in="item" data-arg="'+i+'|reps" value="'+esc(it.reps||'')+'" placeholder="z. B. 8–10"></label><label>Pause (min)<input data-in="item" data-arg="'+i+'|rest" value="'+esc(it.rest||'')+'"></label></div><label class="field mt8">Hinweis<input data-in="item" data-arg="'+i+'|note" value="'+esc(it.note||'')+'" placeholder="optional"></label>'+(i<d.items.length-1?'<button class="btn ghost sm full mt8 ssbtn'+(it.ss?' on':'')+'" data-a="ssToggle" data-arg="'+i+'">'+(it.ss?'✓ Supersatz mit der nächsten Übung':'+ Supersatz mit der nächsten Übung')+'</button>':'')+'</div>';}).join('');
  return header('Tag bearbeiten',{back:'dayDone',backLabel:'Fertig',sub:esc(w.name)+(P.weeks.length>1?' · Bei „Fertig“ wählst du, ob die Änderungen auch für andere Wochen gelten.':'')})+'<div class="scroll list"><label class="field">Name des Tages<input data-in="dayName" value="'+esc(d.name)+'"></label>'+items+'<button class="btn ghost full" data-a="pickEx" data-arg="addToDay">+ Übung hinzufügen</button><button class="btn danger full" data-a="delDay">Tag löschen</button></div>';
};
screens.planEdit=function(){
  var P=plan(),w=P.weeks[P.currentWeek];
  var days=w.days.map(function(d,i){return '<div class="card row"><div class="grow"><div class="t">'+esc(d.name)+'</div><div class="s">'+d.items.length+' Übungen</div></div><button class="btn ghost sm" data-a="go" data-arg="dayEdit" data-arg2="'+i+'">Bearbeiten</button></div>';}).join('');
  return header('Plan bearbeiten',{back:'go',backArg:'plans',backLabel:'Fertig'})+'<div class="scroll list"><label class="field">Name des Plans<input data-in="planName" value="'+esc(P.name)+'"></label><div class="lbl">Tage in '+esc(w.name)+'</div>'+days+'<button class="btn ghost full" data-a="addDay">+ Tag hinzufügen</button><div class="lbl mt">Wochen</div><div class="card s">Der Plan hat '+P.weeks.length+' Woche(n). Eine neue Woche übernimmt alle Tage der aktuellen Woche.</div><button class="btn ghost full" data-a="dupPlan">Ganzen Plan duplizieren</button><button class="btn ghost full" data-a="addWeek">+ Woche hinzufügen (Kopie von '+esc(w.name)+')</button><button class="btn danger full" data-a="delPlan">Plan löschen</button></div>';
};
var APP_VERSION='2.6';
screens.more=function(){
  var n=S.sessions.length;
  return header('Einstellungen',{back:'go',backArg:'plans',backLabel:'Pläne'})+'<div class="scroll list">'+
  '<button class="card row item" data-a="newPlan"><div class="grow"><div class="t">Neuen Plan anlegen</div></div>'+icon('chev')+'</button>'+
  '<button class="card row item" data-a="go" data-arg="import"><div class="grow"><div class="t">Plan importieren</div><div class="s">Aus deiner Excel-Tabelle (mit Trainingswerten) oder aus einem PDF-Plan</div></div>'+icon('chev')+'</button>'+
  '<button class="card row item" data-a="backup"><div class="grow"><div class="t">Backup exportieren</div><div class="s">Letzte Sicherung: '+(S.settings.lastBackup?dlong(iso(S.settings.lastBackup)):'noch nie')+'. Im Teilen-Menü „In Dateien sichern“ → iCloud Drive wählen.</div></div>'+icon('chev')+'</button>'+
  '<label class="card row item"><div class="grow"><div class="t">Backup laden</div><div class="s">Backup-Datei aus iCloud Drive wählen. Ersetzt alle Daten in der App.</div></div><input type="file" accept=".json,application/json" data-file="restore" hidden>'+icon('chev')+'</label>'+
  '<button class="card row item" data-a="cacheImages"><div class="grow"><div class="t">Übungsbilder offline speichern</div><div class="s" id="imgStatus">Einmal im WLAN ausführen, dann sind alle Bilder im Gym verfügbar</div></div>'+icon('chev')+'</button>'+
  '<div class="card"><div class="lbl">Darstellung</div><div class="seg mt8" style="width:max-content">'+[['light','Hell'],['dark','Dunkel'],['auto','Automatisch']].map(function(t){return '<button class="'+((S.settings.theme||'light')===t[0]?'on':'')+'" data-a="theme" data-arg="'+t[0]+'">'+t[1]+'</button>';}).join('')+'</div></div>'+
  '<div class="card"><div class="lbl">Pausen-Timer</div><label class="toggle mt8"><span>Nach jedem Satz starten</span><input type="checkbox" data-a="toggleSet" data-arg="rest"'+(S.settings.rest!==false?' checked':'')+'></label><label class="toggle mt8"><span>Ton am Ende der Pause</span><input type="checkbox" data-a="toggleSet" data-arg="sound"'+(S.settings.sound!==false?' checked':'')+'></label><div class="s mt8">Die Dauer kommt aus der Pausenangabe im Plan (z. B. „3 - 4“ = 3 Minuten), sonst 2 Minuten. Bei gesperrtem Bildschirm kann iOS den Ton nicht abspielen.</div></div>'+
  '<div class="card"><label class="toggle"><span>Eigene Videos ins Backup aufnehmen</span><input type="checkbox" data-a="bkToggle"'+(S.settings.bkVideo!==false?' checked':'')+'></label><div class="s mt8">Ohne Videos ist die Datei viel kleiner. Fotos und alle Trainingsdaten sind immer dabei.</div></div>'+
  '<div class="card s" id="storeInfo">'+n+' Trainings gespeichert.</div>'+
  '<div class="card s">App-Version '+APP_VERSION+'</div>'+
  '<div class="card s">Übungsbilder: <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener">free-exercise-db</a>, nur für die private Nutzung. Excel-Import mit SheetJS, PDF-Import mit pdf.js (beide Apache-2.0).</div></div>';
};

// ----- Übungsauswahl (für Plan, Training, Tausch) -----
screens.pickEx=function(){
  var q=(ui.p.q||'').toLowerCase(),g=ui.p.g||'Alle',cur=ui.p.from?ex(ui.p.from):null;
  var list=Object.keys(S.exercises).map(ex).filter(function(e){return (g==='Alle'||e.group===g)&&(!q||(e.name+' '+e.alias.join(' ')).toLowerCase().indexOf(q)>=0);});
  list.sort(function(a,b){if(cur){var x=(a.group===cur.group?0:1)-(b.group===cur.group?0:1);if(x)return x;}return a.name.localeCompare(b.name,'de');});
  var title={addToDay:'Übung hinzufügen',addToTraining:'Übung hinzufügen',swap:'Übung tauschen'}[ui.p.mode]||'Übung wählen';
  return header(title,{back:'pickCancel',backLabel:'Abbrechen',sub:cur?'statt '+esc(cur.name)+' · gleiche Muskelgruppe zuerst':''})+chipsHtml(g,'pickGroup')+'<div class="pad"><input class="search" type="search" placeholder="Suchen" data-in="pickQ" value="'+esc(ui.p.q||'')+'"></div><div class="scroll list">'+list.map(function(e){var b=bestOf(e.id);return '<button class="card row item" data-a="picked" data-arg="'+e.id+'"><div class="grow"><div class="t">'+esc(e.name)+'</div><div class="s">'+esc(e.group)+' · '+esc(e.equip)+'</div></div><div class="s right">'+(b?'1RM '+f(b.v):'')+'</div></button>';}).join('')+'</div>';
};
function chipsHtml(g,action){return '<div class="chips">'+['Alle'].concat(GROUPS).map(function(x){return '<button class="chip'+(x===g?' on':'')+'" data-a="'+action+'" data-arg="'+x+'">'+x+'</button>';}).join('')+'</div>';}

// ----- Training -----
screens.train=function(){
  var A=S.active;
  if(!A){
    var P=activePlan(),nx=nextDay();
    var body=P&&nx?'<div class="card"><div class="lbl">Als Nächstes</div><div class="t big">'+esc(nx.day.name)+'</div><div class="s mb">'+esc(P.name)+' · '+esc(nx.week.name)+' · '+nx.day.items.length+' Übungen</div><button class="btn primary full" data-a="startNext" data-arg="'+nx.idx+'">Training starten</button></div>':'';
    return header('Training')+'<div class="scroll list">'+body+'<button class="btn ghost full" data-a="startFree">Freies Training ohne Plan</button></div>';
  }
  var oi=Math.min(A.openIdx||0,A.items.length-1),cur=A.items[oi];
  var top='<header class="hd"><div class="hrow"><div><div class="lbl acc">Training läuft</div><h1 class="h2">'+esc(A.title)+'</h1></div><div class="row g8"><div class="timer"><div id="timer">'+dur(Date.now()-A.start)+'</div><span>Dauer</span></div><button class="btn primary" data-a="finishAsk">Beenden</button></div></div></header>';
  if(!cur)return top+'<div class="scroll list"><div class="card empty">Noch keine Übung.</div><button class="btn ghost full" data-a="pickEx" data-arg="addToTraining">+ Übung hinzufügen</button></div>';
  var e=ex(cur.exId),l=lastOf(cur.exId),b=bestOf(cur.exId),G=ssGroups(A.items),g=G[oi];
  var ssInfo=g?'<div class="sslbl mt8">Supersatz '+g.tag+' · abwechselnd mit '+A.items.slice(g.start,g.end+1).filter(function(x,k){return k!==g.pos;}).map(function(x){return esc(ex(x.exId).name);}).join(', ')+'</div>':'';
  var wi=0;var sets=cur.sets.map(function(s,j){if(!s.warm)wi++;return '<div class="setrow'+(s.warm?' warmrow':'')+'"><button class="nbtn'+(s.warm?' warm':'')+'" data-a="setWarm" data-arg="'+j+'" aria-label="Als Aufwärmsatz markieren">'+(s.warm?'A':wi)+'</button><button class="valbtn" data-a="wheel" data-arg="'+j+'">'+f(s.w)+'</button><button class="valbtn sm" data-a="wheel" data-arg="'+j+'">'+s.r+'</button><div class="rm">'+(s.r?f(rm(s.w,s.r)):'–')+(s.rpe?'<small class="rpe">@'+f(s.rpe)+'</small>':'')+'</div><button class="icon'+(s.done?' done':'')+'" data-a="setDone" data-arg="'+j+'" aria-label="Satz erledigt">'+icon('check')+'</button><button class="icon" data-a="setDel" data-arg="'+j+'" aria-label="Satz löschen">'+icon('trash')+'</button></div>';}).join('');
  var curCard='<div class="card curex"><div class="row top between"><div class="grow"><div class="lbl acc">Übung '+(oi+1)+' von '+A.items.length+'</div><div class="t big">'+esc(e.name)+'</div><div class="s">'+(cur.from?'getauscht statt '+esc(ex(cur.from).name)+' · ':'')+target(cur)+'</div>'+ssInfo+noteHtml(cur)+'</div><button class="btn primary sm" data-a="nextEx">'+(oi===A.items.length-1?'Zur 1. Übung':'Nächste ›')+'</button></div>'+media(e)+notesHtml(e)+
    '<div class="grid2 mt8"><div class="stat tap" data-a="exHist"><div class="lbl">Letztes '+(l?dlabel(l.date):'')+'</div><div class="v">'+(l?setTxt(work(l.sets)):'noch keine Werte')+'</div></div><div class="stat"><div class="lbl">Max · 1RM</div><div class="v acc">'+(b?f(b.v)+' kg':'–')+'</div><div class="s">'+(b?'aus '+setOne(b)+' · '+dlabel(b.date):'')+'</div></div></div>'+
    rmsHtml(b)+hintHtml(cur,true)+'<div class="sethead"><div class="n">Satz</div><div class="c">'+(e.type==='bw'?'+kg':'kg')+'</div><div class="c sm">Wdh.</div><div class="rm">1RM</div><div class="pad2"></div></div>'+sets+
    '<div class="grid4 mt8"><button class="btn ghost" data-a="addSet">+ Satz</button><button class="btn ghost" data-a="exHist">Verlauf</button><button class="btn ghost" data-a="notes">Notizen</button><button class="btn ghost" data-a="swap">Tauschen</button></div></div>';
  var others=A.items.map(function(it,i){if(i===oi)return '';var dn=it.sets.filter(function(s){return s.done;}).length;return '<button class="card row item'+(G[i]?' ss':'')+'" data-a="openEx" data-arg="'+i+'"><div class="num sm">'+(G[i]?G[i].tag:(i+1))+'</div><div class="grow"><div class="t">'+esc(ex(it.exId).name)+'</div><div class="s">'+(it.from?'getauscht · ':'')+target(it)+'</div></div><div class="cnt'+(dn&&dn===it.sets.length?' acc':'')+'">'+dn+'/'+it.sets.length+'</div></button>';}).join('');
  return top+'<div class="scroll list withrest">'+curCard+'<div class="lbl mt">Weitere Übungen</div>'+others+'<button class="btn ghost full" data-a="pickEx" data-arg="addToTraining">+ Übung hinzufügen</button><button class="btn danger full" data-a="discard">Training verwerfen</button></div>';
};
screens.summary=function(){
  var R=ui.p.res;
  var prs=R.prs.length?'<div class="lbl acc">Neue Bestwerte (1RM)</div>'+R.prs.map(function(p){return '<div class="card pr"><div class="t">'+esc(p.name)+'</div><div class="s">'+setOne(p.set)+' · 1RM '+f(p.v)+' kg'+(p.before?' (vorher '+f(p.before)+')':' (erster Wert)')+'</div></div>';}).join(''):'<div class="card s">Diesmal kein neuer 1RM-Bestwert.</div>';
  return '<header class="hd center"><div class="okmark">'+icon('check')+'</div><h1>Training gespeichert</h1><div class="sub">'+esc(R.title)+'</div></header><div class="scroll list"><div class="grid3"><div class="card stat"><div class="lbl">Dauer</div><div class="v big">'+R.dur+'</div></div><div class="card stat"><div class="lbl">Sätze</div><div class="v big">'+R.sets+'</div></div><div class="card stat"><div class="lbl">Bewegt</div><div class="v big">'+kg(R.vol)+'</div><div class="s">kg gesamt</div></div></div>'+prs+'<div class="card s">Bei Körpergewichtsübungen zählt beim Gesamtgewicht nur das Zusatzgewicht.</div><button class="btn ghost full" data-a="go" data-arg="plans">Zu den Plänen</button></div>';
};
function nextDay(){
  var P=activePlan();if(!P)return null;var w=P.weeks[P.currentWeek];if(!w||!w.days.length)return null;
  var last=S.sessions.filter(function(s){return s.planId===P.id&&s.week===P.currentWeek;}).sort(function(a,b){return (b.start||0)-(a.start||0)||(b.date>a.date?1:-1);})[0];
  var idx=last?(last.dayIdx+1)%w.days.length:0;return {idx:idx,day:w.days[idx],week:w};
}

// ----- Übungen -----
screens.catalog=function(){
  var q=(ui.p.q||'').toLowerCase(),g=ui.p.g||'Alle';
  var list=Object.keys(S.exercises).map(ex).filter(function(e){return (g==='Alle'||e.group===g)&&(!q||(e.name+' '+e.alias.join(' ')).toLowerCase().indexOf(q)>=0);}).sort(function(a,b){return a.name.localeCompare(b.name,'de');});
  var sel=ui.p.sel,ns=sel?Object.keys(sel).length:0;
  var right=sel?'<button class="btn ghost sm" data-a="selEnd">Abbrechen</button>':'<div class="row g8"><button class="btn ghost sm" data-a="selStart">Auswählen</button><button class="btn ghost sm" data-a="newEx">+ Neu</button></div>';
  var foot=sel?'<div class="foot selbar"><button class="btn ghost sm" data-a="selAll">'+(list.length&&list.every(function(e){return sel[e.id];})?'Keine':'Alle')+'</button><span class="s grow center">'+(ns?ns+' ausgewählt':'Übungen antippen')+'</span><button class="btn danger sm" data-a="selDelete"'+(ns?'':' disabled')+'>Löschen</button></div>':'';
  return header('Übungen',{right:right})+chipsHtml(g,'catGroup')+'<div class="pad"><input class="search" type="search" placeholder="Suchen, z. B. Rudern" data-in="catQ" value="'+esc(ui.p.q||'')+'"></div><div class="scroll list">'+list.map(function(e){var b=bestOf(e.id);return '<button class="card row item'+(sel&&sel[e.id]?' picked':'')+'" data-a="'+(sel?'selToggle':'openExDetail')+'" data-arg="'+e.id+'">'+(sel?'<span class="selc'+(sel[e.id]?' on':'')+'">'+(sel[e.id]?icon('check'):'')+'</span>':'')+'<div class="grow"><div class="t">'+esc(e.name)+'</div><div class="s">'+esc(e.group)+' · '+esc(e.equip)+'</div></div><div class="right"><div class="t sm">'+(b?f(b.v):'–')+'</div><div class="s">1RM</div></div></button>';}).join('')+'<div class="s center">'+list.length+' Übungen</div></div>'+foot;
};
screens.exDetail=function(){
  var e=ex(ui.p.id);if(!e)return screens.catalog();var b=bestOf(e.id),l=lastOf(e.id),h=(history()[e.id]||[]).slice().reverse();
  return header(e.name,{back:'go',backArg:'catalog',backLabel:'Übungen',sub:esc(e.group)+' · '+esc(e.equip)+(e.alias.length?' · engl. '+esc(e.alias[0]):''),right:'<button class="btn ghost sm" data-a="editEx" data-arg="'+e.id+'">Bearbeiten</button>'})+'<div class="scroll list">'+media(e)+notesHtml(e)+
    '<div class="grid2"><div class="card stat"><div class="lbl">Max · 1RM</div><div class="v big acc">'+(b?f(b.v)+' kg':'–')+'</div><div class="s">'+(b?setOne(b)+' · '+dlabel(b.date):'noch keine Werte')+'</div></div><div class="card stat"><div class="lbl">Letztes</div><div class="v">'+(l?setTxt(l.sets):'–')+'</div><div class="s">'+(l?dlong(l.date):'noch keine Werte')+'</div></div></div>'+
    (b?'<div class="card"><div class="lbl">Richtgewichte aus deinem 1RM</div>'+rmsHtml(b)+'</div>':'')+(b?'<div class="card"><div class="lbl">Verlauf des errechneten 1RM</div>'+lineChart(e.id)+'</div>':'')+
    '<div class="card"><div class="lbl">Ausführung</div><ol class="steps">'+e.steps.map(function(s){return '<li>'+esc(s)+'</li>';}).join('')+'</ol></div>'+
    '<div class="card"><div class="lbl">Verlauf</div>'+(h.length?h.map(function(x){return '<div class="hist"><span>'+dlong(x.date)+'</span><span>'+setTxt(x.sets)+'</span></div>';}).join(''):'<div class="s">Noch nicht trainiert.</div>')+'</div></div>';
};
screens.exEdit=function(){
  var e=ui.p.draft;
  var ph=[0,1].map(function(i){var pid=e.photos[i],u=pid&&photoUrl(pid);return '<div class="photo">'+(u?'<img src="'+esc(u)+'" alt="Foto '+(i+1)+'">':'<div class="ph">'+(i?'Bild 2 · Ende':'Bild 1 · Start')+'</div>')+'<label class="btn ghost sm">Foto wählen<input type="file" accept="image/*" data-file="photo" data-arg="'+i+'" hidden></label>'+(pid?'<button class="btn ghost sm" data-a="photoDel" data-arg="'+i+'">Entfernen</button>':'')+'</div>';}).join('');
  return header(ui.p.isNew?'Neue Übung':'Übung bearbeiten',{back:'exEditCancel',backLabel:'Abbrechen',right:'<button class="btn primary sm" data-a="exEditSave">Speichern</button>'})+'<div class="scroll list">'+
  '<label class="field">Name<input data-in="draft" data-arg="name" value="'+esc(e.name)+'"></label>'+
  '<div class="grid2"><label class="field">Muskelgruppe<select data-in="draft" data-arg="group">'+GROUPS.map(function(g){return '<option'+(g===e.group?' selected':'')+'>'+g+'</option>';}).join('')+'</select></label><label class="field">Gerät<input data-in="draft" data-arg="equip" value="'+esc(e.equip)+'"></label></div>'+
  '<label class="field">Art<select data-in="draft" data-arg="type"><option value="w"'+(e.type==='w'?' selected':'')+'>Mit Gewicht</option><option value="bw"'+(e.type==='bw'?' selected':'')+'>Körpergewicht (Gewicht = Zusatzgewicht)</option></select></label>'+
  '<div class="lbl">Bilder</div><div class="grid2">'+ph+'</div><div class="s">Eigene Fotos ersetzen die Bilder aus der Datenbank.</div>'+
  '<div class="lbl">Video</div>'+(e.video&&photoUrl(e.video)?'<video class="vid" src="'+esc(photoUrl(e.video))+'" controls playsinline muted preload="metadata"></video><button class="btn ghost full" data-a="videoDel">Video entfernen</button>':'<label class="btn ghost full">Video aufnehmen oder wählen<input type="file" accept="video/*" data-file="video" hidden></label>')+'<div class="s">Ein eigenes Video wird statt der Bilder angezeigt. Kurz halten (10 bis 20 Sekunden), Videos brauchen viel Speicher und machen das Backup größer.</div>'+
  '<label class="field">Ausführung (ein Schritt pro Zeile)<textarea rows="5" data-in="draft" data-arg="stepsText">'+esc(e.stepsText)+'</textarea></label>'+
  '<label class="field">Ausführungsnotiz<textarea rows="2" data-in="draft" data-arg="notesExec" placeholder="z. B. Schultern zurück">'+esc(e.notesExec)+'</textarea></label>'+
  '<label class="field">Gerätenotiz<textarea rows="2" data-in="draft" data-arg="notesEquip" placeholder="z. B. Sitz auf Stufe 5">'+esc(e.notesEquip)+'</textarea></label>'+
  '<label class="field">Englische Namen für den Import (Komma getrennt)<input data-in="draft" data-arg="aliasText" value="'+esc(e.aliasText)+'"></label>'+
  (!ui.p.isNew&&e.custom?'<button class="btn danger full" data-a="exDelete">Übung löschen</button>':'')+'</div>';
};

// ----- Fortschritt -----
function lineChart(exId){
  var h=history()[exId]||[];var pts=h.map(function(x){return {d:x.date,v:Math.max.apply(null,x.sets.map(function(s){return rm(s.w,s.r);}))};}).filter(function(p){return p.v>0;});
  if(!pts.length)return '<div class="s">Noch keine Werte.</div>';
  var W=326,H=170,vs=pts.map(function(p){return p.v;}),lo=Math.floor(Math.min.apply(null,vs)*0.9/5)*5,hi=Math.ceil(Math.max.apply(null,vs)*1.05/5)*5;if(hi<=lo)hi=lo+5;
  var t0=Date.parse(pts[0].d),t1=Date.parse(pts[pts.length-1].d);
  function X(d){return t1===t0?(40+W-8)/2:44+(Date.parse(d)-t0)/(t1-t0)*(W-60);}function Y(v){return 140-(v-lo)/(hi-lo)*124;}
  var g=[lo,(lo+hi)/2,hi].map(function(v){return '<line x1="38" x2="'+(W-4)+'" y1="'+Y(v)+'" y2="'+Y(v)+'" class="gl"/><text x="32" y="'+(Y(v)+4)+'" text-anchor="end" class="ax">'+f(v)+'</text>';}).join('');
  var path=pts.map(function(p,i){return (i?'L':'M')+X(p.d).toFixed(1)+' '+Y(p.v).toFixed(1);}).join(' ');
  var step=Math.max(1,Math.ceil(pts.length/5));
  var dots=pts.map(function(p,i){var lab=(i%step===0||i===pts.length-1)?'<text x="'+X(p.d)+'" y="'+(H-6)+'" text-anchor="middle" class="ax">'+dlabel(p.d)+'</text>':'';return '<g class="pt" tabindex="0"><circle cx="'+X(p.d)+'" cy="'+Y(p.v)+'" r="14" fill="transparent"/><circle cx="'+X(p.d)+'" cy="'+Y(p.v)+'" r="5" class="dot"/><title>'+dlong(p.d)+': 1RM '+f(p.v)+' kg</title></g>'+lab;}).join('');
  var last=pts[pts.length-1],first=pts[0],dl=last.v-first.v;
  return '<div class="row between mt8"><div><div class="v big">'+f(last.v)+' kg</div><div class="s">zuletzt '+dlong(last.d)+'</div></div><div class="s right">'+(pts.length>1?(dl>=0?'+':'−')+f(Math.abs(dl))+' kg seit '+dlabel(first.d):'')+'</div></div><svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Verlauf des errechneten 1RM">'+g+'<path d="'+path+'" class="ln"/>'+dots+'</svg><div class="s">Punkt antippen für Datum und Wert.</div>';
}
function weekKey(d){var x=new Date(d+'T12:00:00');var day=(x.getDay()+6)%7;x.setDate(x.getDate()-day);return iso(x);}
function calHtml(){
  var cm=ui.p.cal||iso(new Date()).slice(0,7),y=Number(cm.slice(0,4)),m=Number(cm.slice(5,7)),first=new Date(y,m-1,1),days=new Date(y,m,0).getDate(),off=(first.getDay()+6)%7,today=iso(new Date());
  var by={};S.sessions.forEach(function(x){by[x.date]=(by[x.date]||0)+1;});
  var cells='';for(var i=0;i<off;i++)cells+='<div></div>';var cnt=0;
  for(var d=1;d<=days;d++){var k=cm+'-'+('0'+d).slice(-2),has=by[k];if(has)cnt+=has;cells+='<button class="cd'+(has?' on':'')+(k===today?' today':'')+'"'+(has?' data-a="calDay" data-arg="'+k+'"':' tabindex="-1"')+' aria-label="'+d+'.'+m+'.'+(has?' Training':'')+'">'+d+'</button>';}
  // Serie: Wochen in Folge mit mindestens einem Training (laufende Woche zählt mit, wenn schon trainiert)
  var wk={};S.sessions.forEach(function(x){wk[weekKey(x.date)]=1;});var cur=new Date(weekKey(today)+'T12:00:00'),streak=0;if(!wk[iso(cur)])cur.setDate(cur.getDate()-7);while(wk[iso(cur)]){streak++;cur.setDate(cur.getDate()-7);}
  var mn=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'][m-1];
  return '<div class="card"><div class="row between"><button class="btn ghost sm" data-a="calMove" data-arg="-1" aria-label="Vorheriger Monat">'+icon('back')+'</button><div class="t">'+mn+' '+y+'</div><button class="btn ghost sm" data-a="calMove" data-arg="1" aria-label="Nächster Monat">'+icon('chev')+'</button></div><div class="cal mt8">'+['Mo','Di','Mi','Do','Fr','Sa','So'].map(function(x){return '<div class="cw">'+x+'</div>';}).join('')+cells+'</div><div class="row between mt8"><span class="s"><b>'+cnt+'</b> Training'+(cnt===1?'':'s')+' in diesem Monat</span><span class="s">Serie: <b class="acc">'+streak+' Woche'+(streak===1?'':'n')+'</b> in Folge</span></div></div>';
}
screens.stats=function(){
  var sess=S.sessions,sets=0,vol=0;sess.forEach(function(s){s.items.forEach(function(it){work(it.sets).forEach(function(x){sets++;vol+=x.w*x.r;});});});
  var withData=Object.keys(history()).filter(function(k){return ex(k)&&bestOf(k);}).map(ex).sort(function(a,b){return a.name.localeCompare(b.name,'de');});
  var most=withData.slice().sort(function(a,b){return history()[b.id].length-history()[a.id].length;})[0];var sel=ui.p.ex&&bestOf(ui.p.ex)?ui.p.ex:(most&&most.id);
  // Gesamtgewicht der letzten 8 Wochen
  var now=weekKey(iso(new Date())),weeks=[];for(var i=7;i>=0;i--){var d=new Date(now+'T12:00:00');d.setDate(d.getDate()-7*i);weeks.push({k:iso(d),v:0});}
  sess.forEach(function(s){var k=weekKey(s.date);weeks.forEach(function(w){if(w.k===k)s.items.forEach(function(it){work(it.sets).forEach(function(x){w.v+=x.w*x.r;});});});});
  var wmax=Math.max.apply(null,weeks.map(function(w){return w.v;}).concat([1]));
  var bars='<svg class="chart" viewBox="0 0 326 160" role="img" aria-label="Bewegtes Gewicht pro Woche"><line x1="0" x2="326" y1="128" y2="128" class="base"/>'+weeks.map(function(w,i){var hh=w.v/wmax*100,x=4+i*40.5;return '<g class="pt" tabindex="0">'+(w.v?'<rect x="'+x+'" y="'+(128-hh)+'" width="32" height="'+hh+'" rx="4" class="bar'+(i===7?' cur':'')+'"/>':'')+'<title>Woche ab '+dlong(w.k)+': '+kg(w.v)+' kg</title></g><text x="'+(x+16)+'" y="146" text-anchor="middle" class="ax">'+dlabel(w.k)+'</text>';}).join('')+'</svg><div class="s">Wochen ab Montag. Balken antippen für den Wert. Höchste Woche: '+kg(wmax)+' kg.</div>';
  var thisW=now,prevD=new Date(now+'T12:00:00');prevD.setDate(prevD.getDate()-7);var prevW=iso(prevD),gc={};GROUPS.forEach(function(g){gc[g]=[0,0];});
  sess.forEach(function(s){var k=weekKey(s.date),col=k===thisW?0:k===prevW?1:-1;if(col<0)return;s.items.forEach(function(it){var e=ex(it.exId);if(e)gc[e.group][col]+=work(it.sets).length;});});
  var gmax=Math.max.apply(null,GROUPS.map(function(g){return Math.max(gc[g][0],gc[g][1]);}).concat([1]));
  var grp=GROUPS.filter(function(g){return gc[g][0]||gc[g][1];}).map(function(g){return '<div class="grp"><span>'+g+'</span><div class="tr"><div class="fl" style="width:'+(gc[g][0]/gmax*100)+'%"></div></div><span class="nr"><b>'+gc[g][0]+'</b> (Vorw. '+gc[g][1]+')</span></div>';}).join('')||'<div class="s">Diese und letzte Woche noch keine Sätze.</div>';
  // Bestwerte
  var prl=[];Object.keys(history()).forEach(function(k){var run=0,first=true;history()[k].forEach(function(x){var v=Math.max.apply(null,work(x.sets).map(function(s){return rm(s.w,s.r);}).concat([0]));if(v>run+0.01){if(!first)prl.push({k:k,d:x.date,v:v});run=v;}first=false;});});
  prl.sort(function(a,b){return a.d<b.d?1:-1;});
  var recent=sess.slice().sort(function(a,b){return a.date<b.date?1:a.date>b.date?-1:(b.start||0)-(a.start||0);}).slice(0,15);
  return header('Fortschritt')+'<div class="scroll list">'+calHtml()+'<div class="grid3"><div class="card stat"><div class="lbl">Trainings</div><div class="v big">'+sess.length+'</div></div><div class="card stat"><div class="lbl">Sätze</div><div class="v big">'+sets+'</div></div><div class="card stat"><div class="lbl">Bewegt</div><div class="v big">'+kg(vol)+'</div><div class="s">kg gesamt</div></div></div>'+
   (sel?'<div class="card"><div class="lbl">Max-1RM pro Übung</div><select class="sel mt8" data-in="statEx" aria-label="Übung wählen">'+withData.map(function(e){return '<option value="'+e.id+'"'+(e.id===sel?' selected':'')+'>'+esc(e.name)+'</option>';}).join('')+'</select>'+lineChart(sel)+'</div>':'<div class="card s">Sobald du trainiert hast, erscheinen hier deine Kurven.</div>')+
   '<div class="card"><div class="lbl">Sätze pro Muskelgruppe · diese Woche</div><div class="mt8">'+grp+'</div><div class="s mt8">Nur Arbeitssätze, ohne Aufwärmsätze. In Klammern die Vorwoche.</div></div>'+
   '<div class="card"><div class="lbl">Gesamtgewicht pro Woche (kg)</div>'+bars+'</div>'+
   '<div class="card"><div class="lbl">Letzte Bestwerte (1RM)</div>'+(prl.length?prl.slice(0,8).map(function(p){return '<div class="hist"><span>'+esc(ex(p.k).name)+'</span><span>'+f(p.v)+' kg · '+dlabel(p.d)+'</span></div>';}).join(''):'<div class="s">Noch keine.</div>')+'</div>'+
   '<div class="card"><div class="lbl">Trainingsverlauf</div>'+(recent.length?recent.map(function(s){var n=0;s.items.forEach(function(it){n+=it.sets.length;});return '<button class="hist btnrow" data-a="openSession" data-arg="'+s.id+'"><span>'+dlong(s.date)+' · '+esc(s.title)+'</span><span>'+n+' Sätze ›</span></button>';}).join(''):'<div class="s">Noch keine Trainings.</div>')+'</div></div>';
};
screens.session=function(){
  var s=S.sessions.filter(function(x){return x.id===ui.p.id;})[0];if(!s)return screens.stats();
  return header(s.title,{back:'go',backArg:'stats',backLabel:'Fortschritt',sub:dlong(s.date)+(s.end&&s.start?' · '+dur(s.end-s.start):'')+(s.source==='import'?' · importiert':'')})+'<div class="scroll list">'+s.items.map(function(it){var e=ex(it.exId);return '<div class="card"><div class="t">'+esc(e?e.name:'?')+'</div><div class="s">'+(it.sets.length?it.sets.map(function(x){return (x.warm?'A ':'')+setOne(x)+(x.rpe?' @'+f(x.rpe):'')+(x.note?' ('+esc(x.note)+')':'');}).join(' · '):'keine Sätze')+'</div></div>';}).join('')+'<button class="btn danger full" data-a="delSession" data-arg="'+s.id+'">Training löschen</button></div>';
};

// ----- Import -----
screens.import=function(){
  var R=ui.p.res;
  if(!R)return header('Plan importieren',{back:'go',backArg:'plans',backLabel:'Abbrechen'})+'<div class="scroll list"><div class="card"><p><b>Excel:</b> Wähle deine Tabelle (Excel .xlsx oder CSV). Aus Numbers exportierst du sie über „Teilen“ → „Exportieren“ → „Excel“.</p><p class="s">Erwarteter Aufbau: ein Blatt pro Woche, Zeilen „DAY 1 - PULL #1“, darunter „EXERCISE | SETS | REPS | REST | … | SET 1 | SET 2“ und Satz-Zellen „Gewicht; Wdh.“.</p><p><b>PDF:</b> Trainingspläne als PDF mit echtem Text (z. B. ATHLEAN-X): Wochen „WEEK 1 …“, Tage „DAY 1 …“, darunter eine Tabelle „EXERCISE | SETS | REPS | COMMENTS“ oder Zeilen wie „Barbell Squats - 4 x 10-12 RM“. Cardio-Tage ohne Tabelle werden ausgelassen, die Kommentare landen als Hinweis bei der Übung.</p><label class="btn primary full">Datei wählen<input type="file" accept=".xlsx,.xls,.csv,.pdf,application/pdf" data-file="excel" hidden></label></div></div>';
  var sets=0,sessions=0;R.weeks.forEach(function(w){w.days.forEach(function(d){var has=false;d.items.forEach(function(it){sets+=it.done.length;if(it.done.length)has=true;});if(has)sessions++;});});
  var names={};R.weeks.forEach(function(w){w.days.forEach(function(d){d.items.forEach(function(it){names[it.name]=1;});});});
  var opts=Object.keys(S.exercises).map(ex).sort(function(a,b){return a.name.localeCompare(b.name,'de');});
  var rows=Object.keys(names).sort().map(function(n){var m=R.map[n];return '<div class="maprow"><div class="s">'+esc(n)+'</div><select data-in="impMap" data-arg="'+esc(n)+'"><option value="__new"'+(m==='__new'?' selected':'')+'>+ Neu anlegen</option>'+opts.map(function(e){return '<option value="'+e.id+'"'+(m===e.id?' selected':'')+'>'+esc(e.name)+'</option>';}).join('')+'</select></div>';}).join('');
  return header('Import-Vorschau',{back:'go',backArg:'import',backLabel:'Andere Datei',sub:esc(R.file)})+'<div class="scroll list">'+
    (R.kind==='pdf'?'<div class="card"><div class="lbl">Erkannt</div><p>'+R.weeks.length+' Wochen: '+esc(R.weeks.map(function(w){return w.name+' ('+w.days.length+' Tage)';}).join(', '))+'<br>'+Object.keys(names).length+' verschiedene Übungen'+(R.restMin?'<br>Pause laut Plan: '+esc(R.restMin)+' min':'')+'</p><p class="s">Ein PDF enthält nur den Plan, keine eigenen Werte. Es werden also keine Trainings angelegt.</p></div>':'<div class="card"><div class="lbl">Erkannt</div><p>'+R.weeks.length+' Blätter: '+esc(R.weeks.map(function(w){return w.name;}).join(', '))+'<br>'+sessions+' Trainings mit '+sets+' Sätzen<br>'+Object.keys(names).length+' verschiedene Übungen</p></div>')+
    '<label class="field">Name des Plans<input data-in="impName" value="'+esc(R.name)+'"></label>'+
    (R.kind==='pdf'?'':'<label class="field">Woche 1 begann am<input type="date" data-in="impStart" value="'+esc(R.start)+'"></label><div class="s">Die Tabelle hat keine Daten. Tag 1 von Woche 1 bekommt dieses Datum, jeder weitere Tag einen Tag später, jede Woche 7 Tage später.</div>')+
    '<div class="card"><div class="lbl">Übungen zuordnen</div>'+rows+'</div>'+
    (R.skipped.length?'<div class="card"><div class="lbl">Übersprungen ('+R.skipped.length+')</div>'+R.skipped.map(function(x){return '<div class="s">„'+esc(x.text)+'“ · '+esc(x.ex)+' · '+esc(x.sheet)+'</div>';}).join('')+'</div>':'')+
    '<button class="btn primary full" data-a="impDo">Importieren</button></div>';
};

// ---------- Sheets (Drehrad, Notizen, Bestätigungen) ----------
function renderSheet(){
  if(!ui.sheet){$sheet.hidden=true;$sheet.innerHTML='';return;}
  $sheet.hidden=false;var sh=ui.sheet,A=S.active;
  if(sh.type==='wheel'){
    var it=A.items[A.openIdx],s=it.sets[sh.j];
    var kgs='',reps='';for(var i=0;i<=600;i++)kgs+='<div class="wi" data-v="'+(i/2)+'">'+f(i/2)+'</div>';for(var r=0;r<=60;r++)reps+='<div class="wi" data-v="'+r+'">'+r+'</div>';
    $sheet.innerHTML='<div class="sheet" role="dialog" aria-label="Satz einstellen"><div class="row between"><div><div class="t big">Satz '+(sh.j+1)+'</div><div class="s" id="wheelInfo"></div></div><button class="btn primary" data-a="sheetClose">Fertig</button></div><div class="wheels"><div class="wcol"><div class="band"></div><div class="wheel" id="wKg">'+kgs+'</div><div class="s center">'+(ex(it.exId).type==='bw'?'Zusatzgewicht kg':'kg')+' (0,5er-Schritte)</div></div><div class="wcol sm"><div class="band"></div><div class="wheel" id="wRep">'+reps+'</div><div class="s center">Wiederholungen</div></div></div><div class="lbl mt">Wie schwer war der Satz? (RPE, optional)</div><div class="rpes">'+[0,6,7,7.5,8,8.5,9,9.5,10].map(function(v){return '<button class="'+((s.rpe||0)===v?'on':'')+'" data-a="setRpe" data-arg="'+v+'">'+(v?f(v):'–')+'</button>';}).join('')+'</div><div class="s mt8">10 = nichts mehr drin · 9 = noch 1 Wdh. · 8 = noch 2 Wdh. · 7 = noch 3 Wdh. Damit berechnet die App beim nächsten Mal das passende Gewicht.</div></div>';
    var wk=document.getElementById('wKg'),wr=document.getElementById('wRep');
    function mark(col,v){Array.prototype.forEach.call(col.children,function(c){c.classList.toggle('on',Number(c.dataset.v)===v);});}
    function info(){document.getElementById('wheelInfo').textContent=ex(it.exId).name+' · 1RM '+(s.r?f(rm(s.w,s.r))+' kg':'–');}
    requestAnimationFrame(function(){wk.scrollTop=Math.round(s.w*2)*44;wr.scrollTop=s.r*44;mark(wk,s.w);mark(wr,s.r);info();});
    function bind(col,key,list){var t=null;col.addEventListener('scroll',function(){var idx=Math.round(col.scrollTop/44);var v=Number(col.children[Math.max(0,Math.min(col.children.length-1,idx))].dataset.v);if(s[key]!==v){s[key]=v;mark(col,v);info();save();}});col.addEventListener('click',function(e){var c=e.target.closest('.wi');if(c){col.scrollTo({top:Array.prototype.indexOf.call(col.children,c)*44,behavior:'smooth'});}});}
    bind(wk,'w');bind(wr,'r');
  } else if(sh.type==='notes'){
    var e=ex(A.items[A.openIdx].exId);
    $sheet.innerHTML='<div class="sheet" role="dialog" aria-label="Notizen"><div class="row between"><div class="t big">Notizen · '+esc(e.name)+'</div><button class="btn ghost sm" data-a="sheetClose">Abbrechen</button></div><label class="field">Ausführung<textarea id="nExec" rows="3" placeholder="z. B. Schultern zurück">'+esc(e.notesExec)+'</textarea></label><label class="field">Gerät<textarea id="nEquip" rows="3" placeholder="z. B. Sitz auf Stufe 5">'+esc(e.notesEquip)+'</textarea></label><button class="btn primary full" data-a="notesSave">Speichern</button></div>';
  } else if(sh.type==='swapMode'){
    $sheet.innerHTML='<div class="sheet" role="dialog"><div class="t big">'+esc(ex(sh.from).name)+' → '+esc(ex(sh.to).name)+'</div><p class="s">Die Werte werden bei der neuen Übung gespeichert.</p><button class="btn primary full" data-a="swapDo" data-arg="0">Nur heute tauschen</button><button class="btn ghost full" data-a="swapDo" data-arg="1">Im Plan dauerhaft ersetzen</button><button class="btn ghost full" data-a="sheetClose">Abbrechen</button></div>';
  } else if(sh.type==='hist'){
    var he=ex(sh.exId),hh=(history()[sh.exId]||[]).slice().reverse(),hb=bestOf(sh.exId);
    $sheet.innerHTML='<div class="sheet tall" role="dialog" aria-label="Verlauf"><div class="row between"><div><div class="t big">'+esc(he.name)+'</div><div class="s">'+hh.length+' Trainings'+(hb?' · Max 1RM '+f(hb.v)+' kg':'')+'</div></div><button class="btn primary" data-a="sheetClose">Fertig</button></div><div class="histlist">'+(hh.length?hh.map(function(x){var v=Math.max.apply(null,work(x.sets).map(function(z){return rm(z.w,z.r);}).concat([0]));return '<div class="hrow2"><div class="row between"><b>'+dlong(x.date)+'</b><span class="s">1RM '+f(v)+' kg'+(hb&&Math.abs(v-hb.v)<0.01?' · <b class="acc">Bestwert</b>':'')+'</span></div><div class="s">'+setTxt(x.sets)+'</div></div>';}).join(''):'<div class="s mt">Noch keine Trainings mit dieser Übung.</div>')+'</div></div>';
  } else if(sh.type==='scope'){
    var P=plan(),cw=P.currentWeek,dn=P.weeks[cw].days[sh.day]?P.weeks[cw].days[sh.day].name:'';
    if(sh.pick){$sheet.innerHTML='<div class="sheet" role="dialog" aria-label="Wochen wählen"><div class="t big">Welche Wochen?</div><p class="s">„'+esc(dn)+'“ wird in den gewählten Wochen genauso geändert.</p><div class="wklist">'+P.weeks.map(function(w,wi){return '<label class="toggle"><span>'+esc(w.name)+(wi===cw?' (diese)':'')+'</span><input type="checkbox" '+(wi===cw?'checked disabled':'data-wk="'+wi+'"'+(wi>cw?' checked':''))+'></label>';}).join('')+'</div><button class="btn primary full" data-a="scopeApply" data-arg="sel">Übernehmen</button></div>';}
    else $sheet.innerHTML='<div class="sheet" role="dialog" aria-label="Änderung übernehmen"><div class="t big">Wo soll die Änderung gelten?</div><p class="s">Du hast „'+esc(dn)+'“ in '+esc(P.weeks[cw].name)+' geändert.</p><button class="btn ghost full" data-a="scopeApply" data-arg="one">Nur in '+esc(P.weeks[cw].name)+'</button>'+(cw<P.weeks.length-1?'<button class="btn ghost full" data-a="scopeApply" data-arg="after">In dieser und allen folgenden Wochen</button>':'')+'<button class="btn primary full" data-a="scopeApply" data-arg="all">In allen Wochen</button><button class="btn ghost full" data-a="scopeApply" data-arg="pick">Wochen auswählen …</button></div>';
  } else if(sh.type==='confirm'){
    $sheet.innerHTML='<div class="sheet" role="dialog"><div class="t big">'+esc(sh.title)+'</div><p class="s">'+esc(sh.text)+'</p><button class="btn '+(sh.danger?'danger':'primary')+' full" data-a="confirmYes">'+esc(sh.yes)+'</button><button class="btn ghost full" data-a="sheetClose">Abbrechen</button></div>';
  }
}
function confirmSheet(title,text,yes,fn,danger){ui.sheet={type:'confirm',title:title,text:text,yes:yes,fn:fn,danger:danger};renderSheet();}

// ---------- Aktionen ----------
function dayOp(o){var ops=ui.p.ops||(ui.p.ops=[]),l=ops[ops.length-1];if(l&&o.t==='set'&&l.t==='set'&&l.exId===o.exId&&l.key===o.key){l.val=o.val;return;}if(l&&o.t==='name'&&l.t==='name'){l.val=o.val;return;}ops.push(o);}
function dayLeave(next){var P=plan(),ops=ui.p.ops||[];if(!ops.length||P.weeks.length<2){ui.p.ops=[];next();return;}ui.sheet={type:'scope',day:ui.p.day,ops:ops,next:next};renderSheet();}
function applyDayOps(P,di,ops,weeks){var n=0;weeks.forEach(function(wi){var d=P.weeks[wi]&&P.weeks[wi].days[di];if(!d)return;n++;
  ops.forEach(function(o){var idx=-1;if(o.exId)d.items.forEach(function(x,k){if(idx<0&&x.exId===o.exId)idx=k;});
    if(o.t==='add')d.items.push(JSON.parse(JSON.stringify(o.item)));
    else if(o.t==='name')d.name=o.val;
    else if(idx<0)return;
    else if(o.t==='del')d.items.splice(idx,1);
    else if(o.t==='move'){var j=idx+o.dir;if(j>=0&&j<d.items.length){var t=d.items[idx];d.items[idx]=d.items[j];d.items[j]=t;}}
    else if(o.t==='set')d.items[idx][o.key]=o.val;});});return n;}
function curWeek(){var P=plan();return P.weeks[P.currentWeek];}
function makeItems(day){return day.items.map(function(it){var l=lastOf(it.exId),src=l?l.sets:[],n=it.sets?it.sets+src.filter(function(x){return x.warm;}).length:(src.length||2);var sets=[];for(var i=0;i<n;i++){var b=src[Math.min(i,src.length-1)]||{w:ex(it.exId).type==='bw'?0:20,r:10};sets.push({w:b.w,r:b.r,done:false,warm:!!b.warm});}return {exId:it.exId,sets:sets,from:null,ps:it.sets,reps:it.reps,rest:it.rest,note:it.note||'',ss:!!it.ss};});}
var A_={
  go:function(a,el){var p={};if(el.dataset.arg2!=null)p.day=Number(el.dataset.arg2);var tabOf={plans:'plans',planEdit:'plans',dayEdit:'plans',import:'plans',more:'plans',catalog:'catalog',stats:'stats',train:'train'};go(a,p,tabOf[a]);},
  tab:function(a){if(ui.screen==='dayEdit'&&(ui.p.ops||[]).length){dayLeave(function(){A_.tab(a);});return;}if(a==='plans'){ui.viewPlan=null;}if(a==='plans')go('plans',{},'plans');else if(a==='train')go('train',{},'train');else if(a==='catalog')go('catalog',{},'catalog');else go('stats',{},'stats');},
  openMore:function(){go('more',{},'plans');},
  week:function(a){var P=plan();P.currentWeek=Math.max(0,Math.min(P.weeks.length-1,P.currentWeek+Number(a)));save();render();},
  openDay:function(a){go('day',{day:Number(a),key:a},'plans');},
  activatePlan:function(a){S.activePlan=a;save();render();toast('Aktiver Plan geändert');},
  viewPlan:function(a){ui.viewPlan=a;go('plans',{},'plans');},
  planList:function(){ui.viewPlan=null;go('plans',{},'plans');},
  startNext:function(a){ui.viewPlan=null;A_.startDay(a);},
  dupPlan:function(){var c=JSON.parse(JSON.stringify(plan()));c.id=uid();c.name=c.name+' (Kopie)';c.currentWeek=0;S.plans.push(c);ui.viewPlan=c.id;save();go('planEdit',{},'plans');toast('Kopie angelegt');},
  dayDone:function(){dayLeave(function(){A_.openDay(String(ui.p.day));});},
  scopeApply:function(a){var P=plan(),cur=P.currentWeek,sel=[];
    if(a==='pick'){ui.sheet.pick=true;renderSheet();return;}
    P.weeks.forEach(function(w,wi){if(wi===cur)return;if(a==='all'||(a==='after'&&wi>cur))sel.push(wi);});
    if(a==='sel')Array.prototype.forEach.call(document.querySelectorAll('[data-wk]'),function(c){if(c.checked)sel.push(Number(c.dataset.wk));});
    var n=applyDayOps(P,ui.sheet.day,ui.sheet.ops,sel),next=ui.sheet.next;ui.p.ops=[];ui.sheet=null;save();next();
    if(a!=='one')toast(n?'Auch in '+n+' weiteren Woche'+(n===1?'':'n')+' geändert':'In keiner anderen Woche gab es diesen Tag');},
  mode:function(a){var p=a.split('|');ui.p.modes[p[0]]=p[1];render();},
  modeAll:function(a){var d=curWeek().days[ui.p.day];d.items.forEach(function(it){ui.p.modes[it.exId]=a;});render();},
  newPlan:function(){var P={id:uid(),name:'Neuer Plan',currentWeek:0,weeks:[{name:'Woche 1',days:[{name:'Tag 1',items:[]}]}]};S.plans.push(P);if(!S.activePlan)S.activePlan=P.id;ui.viewPlan=P.id;save();go('planEdit',{},'plans');},
  addDay:function(){var w=curWeek();w.days.push({name:'Tag '+(w.days.length+1),items:[]});save();render();},
  addWeek:function(){var P=plan(),w=curWeek();var c=JSON.parse(JSON.stringify(w));c.name='Woche '+(P.weeks.length+1);P.weeks.push(c);P.currentWeek=P.weeks.length-1;save();render();toast(c.name+' angelegt');},
  delDay:function(){confirmSheet('Tag löschen?','Der Tag wird aus dieser Woche entfernt. Bisherige Trainings bleiben gespeichert.','Löschen',function(){curWeek().days.splice(ui.p.day,1);save();go('planEdit',{},'plans');},true);},
  delPlan:function(){confirmSheet('Plan löschen?','Der Plan wird gelöscht. Deine Trainings und Bestwerte bleiben erhalten.','Plan löschen',function(){var P=plan();S.plans=S.plans.filter(function(x){return x!==P;});if(S.activePlan===P.id)S.activePlan=S.plans[0]?S.plans[0].id:null;ui.viewPlan=null;save();go('plans',{},'plans');},true);},
  itemMove:function(a){var p=a.split('|'),i=Number(p[0]),j=i+Number(p[1]),items=curWeek().days[ui.p.day].items;if(j<0||j>=items.length)return;dayOp({t:'move',exId:items[i].exId,dir:Number(p[1])});var t=items[i];items[i]=items[j];items[j]=t;save();render();},
  itemDel:function(a){var items=curWeek().days[ui.p.day].items;dayOp({t:'del',exId:items[Number(a)].exId});items.splice(Number(a),1);save();render();},
  pickEx:function(a){var back={screen:ui.screen,p:ui.p,tab:ui.tab};go('pickEx',{mode:a,back:back,from:a==='swap'?S.active.items[S.active.openIdx].exId:null},ui.tab);},
  pickCancel:function(){var b=ui.p.back;ui.screen=b.screen;ui.p=b.p;ui.tab=b.tab;render();},
  pickGroup:function(a){ui.p.g=a;render();},
  picked:function(id){var mode=ui.p.mode,b=ui.p.back;ui.screen=b.screen;ui.p=b.p;ui.tab=b.tab;
    if(mode==='addToDay'){var nit={exId:id,sets:2,reps:'8–12',rest:'2'};curWeek().days[ui.p.day].items.push(nit);dayOp({t:'add',item:JSON.parse(JSON.stringify(nit))});save();render();}
    else if(mode==='addToTraining'){var l=lastOf(id),src=l?l.sets:[{w:ex(id).type==='bw'?0:20,r:10},{w:ex(id).type==='bw'?0:20,r:10}];S.active.items.push({exId:id,sets:src.map(function(s){return {w:s.w,r:s.r,done:false};}),from:null});S.active.openIdx=S.active.items.length-1;save();render();}
    else if(mode==='swap'){render();ui.sheet={type:'swapMode',from:S.active.items[S.active.openIdx].exId,to:id};renderSheet();}},
  startDay:function(a){if(S.active){toast('Es läuft schon ein Training');go('train',{},'train');return;}var P=plan();S.activePlan=P.id;var w=curWeek(),d=w.days[Number(a)];S.active={planId:P.id,week:P.currentWeek,dayIdx:Number(a),title:d.name,start:Date.now(),date:iso(new Date()),openIdx:0,items:makeItems(d)};save();go('train',{},'train');},
  startFree:function(){if(S.active)return;S.active={planId:null,week:null,dayIdx:null,title:'Freies Training',start:Date.now(),date:iso(new Date()),openIdx:0,items:[]};save();go('train',{},'train');},
  openEx:function(a){S.active.openIdx=Number(a);save();ui.keepScroll=false;render();$view.querySelector('.scroll').scrollTop=0;},
  nextEx:function(){var A=S.active;A.openIdx=(A.openIdx+1)%A.items.length;save();ui.keepScroll=false;render();$view.querySelector('.scroll').scrollTop=0;},
  wheel:function(a){ui.sheet={type:'wheel',j:Number(a)};renderSheet();},
  sheetClose:function(){ui.sheet=null;render();},
  setDone:function(a){var A=S.active,oi=A.openIdx,it=A.items[oi],s=it.sets[Number(a)];s.done=!s.done;
    var g=ssGroups(A.items)[oi],open=function(k){return A.items[k].sets.some(function(x){return !x.done;});};
    if(s.done&&g&&g.pos<g.size-1){for(var k=oi+1;k<=g.end;k++)if(open(k)){A.openIdx=k;save();ui.keepScroll=false;render();$view.querySelector('.scroll').scrollTop=0;toast('Supersatz: weiter mit '+ex(A.items[k].exId).name);return;}}
    if(s.done&&S.settings.rest!==false){var sec=restSecs(it);A.restEnd=Date.now()+sec*1000;A.restTotal=sec;A.restRang=false;}
    if(s.done&&g&&g.pos===g.size-1){for(var k2=g.start;k2<g.end;k2++)if(open(k2)){A.openIdx=k2;save();ui.keepScroll=false;render();$view.querySelector('.scroll').scrollTop=0;toast('Pause, dann wieder '+ex(A.items[k2].exId).name);return;}}
    save();render();},
  ssToggle:function(a){var it=curWeek().days[ui.p.day].items[Number(a)];it.ss=!it.ss;dayOp({t:'set',exId:it.exId,key:'ss',val:it.ss});save();render();},
  setRpe:function(a){var s=S.active.items[S.active.openIdx].sets[ui.sheet.j];s.rpe=Number(a)||undefined;if(!s.rpe)delete s.rpe;save();renderSheet();},
  exHist:function(){ui.sheet={type:'hist',exId:S.active.items[S.active.openIdx].exId};renderSheet();},
  histOf:function(a){ui.sheet={type:'hist',exId:a};renderSheet();},
  calMove:function(a){var c=(ui.p.cal||iso(new Date()).slice(0,7)).split('-').map(Number),d=new Date(c[0],c[1]-1+Number(a),1);ui.p.cal=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2);ui.keepScroll=true;render();},
  calDay:function(a){var ss=S.sessions.filter(function(x){return x.date===a;});if(ss.length)A_.openSession(ss[ss.length-1].id);},
  bkToggle:function(){S.settings.bkVideo=S.settings.bkVideo===false;save();render();},
  setWarm:function(a){var s=S.active.items[S.active.openIdx].sets[Number(a)];s.warm=!s.warm;save();render();},
  applyInc:function(){var it=S.active.items[S.active.openIdx],ph=progressHint(it);if(!ph)return;it.sets.forEach(function(s){if(!s.done&&!s.warm){s.w=ph.w!=null?ph.w:s.w+ph.inc;if(ph.reps)s.r=ph.reps;}});save();render();toast(ph.w!=null?f(ph.w)+' kg auf die offenen Sätze':'+2,5 kg auf die offenen Sätze');},
  restAdd:function(a){var A=S.active;if(!A||!A.restEnd)return;A.restEnd+=Number(a)*1000;A.restRang=false;save();tick();},
  restStop:function(){if(S.active){S.active.restEnd=null;save();}tick();},
  theme:function(a){S.settings.theme=a;applyTheme();save();render();},
  toggleSet:function(a){S.settings[a]=S.settings[a]===false;save();render();},
  videoDel:function(){var e=ui.p.draft;if(e.video){DB.delPhoto(e.video);e.video=null;}render();},
  setDel:function(a){S.active.items[S.active.openIdx].sets.splice(Number(a),1);save();render();},
  addSet:function(){var it=S.active.items[S.active.openIdx],l=it.sets[it.sets.length-1]||{w:ex(it.exId).type==='bw'?0:20,r:10};it.sets.push({w:l.w,r:l.r,done:false});save();render();},
  notes:function(){ui.sheet={type:'notes'};renderSheet();},
  notesSave:function(){var e=ex(S.active.items[S.active.openIdx].exId);e.notesExec=document.getElementById('nExec').value.trim();e.notesEquip=document.getElementById('nEquip').value.trim();ui.sheet=null;save();render();toast('Notizen gespeichert');},
  swap:function(){A_.pickEx('swap');},
  swapDo:function(a){var A=S.active,i=A.openIdx,old=A.items[i],to=ui.sheet.to,l=lastOf(to);
    A.items[i]={exId:to,from:old.exId,ps:old.ps,reps:old.reps,rest:old.rest,sets:(l?l.sets:old.sets).map(function(s){return {w:s.w,r:s.r,done:false};})};
    if(a==='1'&&A.planId){var P=S.plans.filter(function(p){return p.id===A.planId;})[0];if(P)P.weeks.forEach(function(w,wi){if(wi<A.week)return;var d=w.days[A.dayIdx];if(d)d.items.forEach(function(it){if(it.exId===old.exId)it.exId=to;});});toast('Im Plan ersetzt (ab dieser Woche)');}
    ui.sheet=null;save();render();},
  finishAsk:function(){var A=S.active,open=0;A.items.forEach(function(it){it.sets.forEach(function(s){if(!s.done)open++;});});confirmSheet('Training beenden?',open?open+' Sätze sind nicht abgehakt und werden nicht gespeichert.':'Alle Sätze sind abgehakt.','Beenden und speichern',finish);},
  discard:function(){confirmSheet('Training verwerfen?','Alle Eingaben dieses Trainings gehen verloren.','Verwerfen',function(){S.active=null;save();go('train',{},'train');},true);},
  confirmYes:function(){var fn=ui.sheet.fn;ui.sheet=null;fn();},
  // Übungen
  catGroup:function(a){ui.p.g=a;render();},
  openExDetail:function(id){go('exDetail',{id:id,key:id,back:ui.p},'catalog');},
  newEx:function(){go('exEdit',{isNew:true,draft:{id:'u_'+uid(),name:'',alias:[],aliasText:'',group:'Brust',equip:'',type:'w',img:null,steps:[],stepsText:'',notesExec:'',notesEquip:'',photos:[],custom:true}},'catalog');},
  editEx:function(id){var e=JSON.parse(JSON.stringify(ex(id)));e.stepsText=e.steps.join('\n');e.aliasText=e.alias.join(', ');go('exEdit',{id:id,draft:e},'catalog');},
  exEditCancel:function(){if(ui.p.isNew)go('catalog',{},'catalog');else go('exDetail',{id:ui.p.id,key:ui.p.id},'catalog');},
  exEditSave:function(){var e=ui.p.draft;if(!e.name.trim()){toast('Bitte einen Namen eingeben');return;}e.name=e.name.trim();e.steps=e.stepsText.split('\n').map(function(s){return s.trim();}).filter(Boolean);e.alias=e.aliasText.split(',').map(function(s){return s.trim();}).filter(Boolean);delete e.stepsText;delete e.aliasText;S.exercises[e.id]=e;save();invalidate();go('exDetail',{id:e.id,key:e.id},'catalog');toast('Gespeichert');},
  photoDel:function(a){var e=ui.p.draft,pid=e.photos[Number(a)];if(pid){DB.delPhoto(pid);e.photos[Number(a)]=null;}render();},
  selStart:function(){ui.p.sel={};render();},
  selEnd:function(){delete ui.p.sel;render();},
  selToggle:function(id){var s=ui.p.sel;if(s[id])delete s[id];else s[id]=1;ui.keepScroll=true;render();},
  selAll:function(){var s=ui.p.sel,vis=Array.prototype.map.call($view.querySelectorAll('[data-a="selToggle"]'),function(b){return b.dataset.arg;});var all=vis.every(function(id){return s[id];});vis.forEach(function(id){if(all)delete s[id];else s[id]=1;});ui.keepScroll=true;render();},
  selDelete:function(){var ids=Object.keys(ui.p.sel||{});if(!ids.length)return;
    if(S.active&&S.active.items.some(function(it){return ids.indexOf(it.exId)>=0;})){toast('Eine der Übungen ist im laufenden Training. Bitte erst das Training beenden.');return;}
    var used=ids.filter(function(id){return (history()[id]||[]).length;}).length;
    confirmSheet(ids.length+' Übung'+(ids.length===1?'':'en')+' löschen?','Sie verschwinden aus dem Katalog und aus allen Plänen.'+(used?' '+used+' davon '+(used===1?'hat':'haben')+' gespeicherte Trainings. Diese Trainings bleiben erhalten, zählen aber nicht mehr zu einer Übung.':' Keine davon hat gespeicherte Trainings.'),'Löschen',function(){
      S.plans.forEach(function(P){P.weeks.forEach(function(w){w.days.forEach(function(d){d.items=d.items.filter(function(it){return ids.indexOf(it.exId)<0;});});});});
      S.deleted=S.deleted||{};ids.forEach(function(id){S.deleted[id]=1;delete S.exercises[id];});delete ui.p.sel;save();invalidate();render();toast(ids.length+' gelöscht');},true);},
  exDelete:function(){var id=ui.p.id;confirmSheet('Übung löschen?','Die Übung verschwindet aus dem Katalog und aus Plänen. Gespeicherte Trainings bleiben erhalten.','Löschen',function(){S.plans.forEach(function(P){P.weeks.forEach(function(w){w.days.forEach(function(d){d.items=d.items.filter(function(it){return it.exId!==id;});});});});S.deleted=S.deleted||{};S.deleted[id]=1;delete S.exercises[id];save();invalidate();go('catalog',{},'catalog');},true);},
  // Fortschritt
  openSession:function(id){go('session',{id:id,key:id},'stats');},
  delSession:function(id){confirmSheet('Training löschen?','Das Training und seine Sätze werden entfernt. Max- und Letztwerte werden neu berechnet.','Löschen',function(){S.sessions=S.sessions.filter(function(s){return s.id!==id;});invalidate();save();go('stats',{},'stats');},true);},
  // Daten
  backup:backup,
  cacheImages:cacheImages,
  impDo:impDo
};
function finish(){
  var A=S.active,before={};A.items.forEach(function(it){if(!(it.exId in before)){var b=bestOf(it.exId);before[it.exId]=b?b.v:0;}});
  var items=A.items.map(function(it){return {exId:it.exId,from:it.from,sets:it.sets.filter(function(s){return s.done;}).map(function(s){var o=s.warm?{w:s.w,r:s.r,warm:true}:{w:s.w,r:s.r};if(s.rpe)o.rpe=s.rpe;return o;})};}).filter(function(it){return it.sets.length;});
  var sess={id:uid(),date:A.date,start:A.start,end:Date.now(),planId:A.planId,week:A.week,dayIdx:A.dayIdx,title:A.title,items:items,source:'app'};
  S.sessions.push(sess);S.active=null;invalidate();
  var prs=[],nsets=0,vol=0;items.forEach(function(it){work(it.sets).forEach(function(s){nsets++;vol+=s.w*s.r;});if(!work(it.sets).length)return;var t=topSet(it.sets),v=rm(t.w,t.r);if(v>before[it.exId]+0.01&&!prs.some(function(p){return p.exId===it.exId;}))prs.push({exId:it.exId,name:ex(it.exId).name,set:t,v:v,before:before[it.exId]});});
  if(A.planId){var P=S.plans.filter(function(p){return p.id===A.planId;})[0];if(P&&P.weeks[A.week]&&A.dayIdx===P.weeks[A.week].days.length-1&&A.week<P.weeks.length-1&&P.currentWeek===A.week){P.currentWeek=A.week+1;}}
  saveNow();go('summary',{res:{title:A.title,dur:dur(sess.end-sess.start),sets:nsets,vol:vol,prs:prs}},'train');
}
function backup(){
  DB.allPhotos().then(function(all){
    var ids=Object.keys(all).filter(function(k){return S.settings.bkVideo!==false||k.indexOf('v_')!==0;});return Promise.all(ids.map(function(k){return new Promise(function(res){var r=new FileReader();r.onload=function(){res([k,r.result]);};r.readAsDataURL(all[k]);});}));
  }).then(function(pairs){
    var photos={};pairs.forEach(function(p){photos[p[0]]=p[1];});
    var data=JSON.stringify({app:'trainingsapp',v:1,exported:new Date().toISOString(),state:S,photos:photos});
    var name='trainingsapp-backup-'+iso(new Date())+'.json';var file=new File([data],name,{type:'application/json'});
    function done(){S.settings.lastBackup=new Date().toISOString();save();render();toast('Backup erstellt');}
    if(navigator.canShare&&navigator.canShare({files:[file]})){navigator.share({files:[file],title:name}).then(done).catch(function(e){if(e.name!=='AbortError')download();});}
    else download();
    function download(){var a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;document.body.appendChild(a);a.click();a.remove();done();}
  });
}
function restore(file){
  file.text().then(function(t){var d=JSON.parse(t);if(d.app!=='trainingsapp'||!d.state)throw new Error('Keine Backup-Datei dieser App');
    var np=Object.keys(d.photos||{}).length;confirmSheet('Backup laden?','Backup vom '+dlong(iso(d.exported))+': '+(d.state.sessions||[]).length+' Trainings, '+(d.state.plans||[]).length+' Pläne, '+np+' Fotos/Videos. Alle Daten in der App werden dadurch ersetzt.','Backup laden',function(){
      S=d.state;invalidate();DB.clearPhotos().then(function(){return Promise.all(Object.keys(d.photos||{}).map(function(k){return fetch(d.photos[k]).then(function(r){return r.blob();}).then(function(b){return DB.setPhoto(k,b);});}));}).then(loadPhotos).then(function(){saveNow();go('plans',{},'plans');toast('Backup geladen');});
    },true);
  }).catch(function(e){toast('Fehler: '+e.message);});
}
function cacheImages(){
  var el=document.getElementById('imgStatus');var urls=[];Object.keys(S.exercises).forEach(function(k){var e=ex(k);if(e.img){urls.push(IMG_BASE+e.img+'/0.jpg',IMG_BASE+e.img+'/1.jpg');}});
  urls=urls.filter(function(u,i){return urls.indexOf(u)===i;});
  caches.open('ex-images-v1').then(function(c){var done=0,fail=0;
    function one(i){if(i>=urls.length){el.textContent=(done)+' Bilder gespeichert'+(fail?', '+fail+' fehlgeschlagen':'')+'.';return;}
      c.match(urls[i]).then(function(hit){if(hit){done++;return;}return fetch(urls[i],{mode:'cors'}).then(function(r){if(!r.ok)throw 0;return c.put(urls[i],r);}).then(function(){done++;});}).catch(function(){fail++;}).then(function(){el.textContent='Lade Bilder … '+(i+1)+' von '+urls.length;one(i+1);});}
    one(0);});
}
function nameKey(x){return String(x).toLowerCase().replace(/\balt\b\.?/g,'alternating').replace(/\bohp\b/g,'overhead press').replace(/\bez bar\b/g,'ez').replace(/\bdb\b/g,'dumbbell').replace(/\bbb\b/g,'barbell').replace(/-/g,' ').split(/\s+/).map(function(w){w=w.replace(/[^a-z0-9äöüß]/g,'');return w.length>3?w.replace(/(es|s)$/,''):w;}).join('');}
function matchName(n){var ks=[function(x){return String(x).toLowerCase().replace(/[^a-z0-9äöüß]/g,'');},nameKey,function(x){return nameKey(String(x).replace(/\b(weighted|barbell|bb)\b/gi,' '));}];for(var q=0;q<ks.length;q++){var k=ks[q](n),hit=null;Object.keys(S.exercises).forEach(function(id){var e=ex(id);[e.name].concat(e.alias).forEach(function(x){if(ks[q](x)===k)hit=hit||id;});});if(hit)return hit;}return '__new';}
function readPlan(file){
  if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){toast('Lese PDF …');
    PdfImport.readFile(file).then(function(R){
      if(!R.weeks.length){toast('Keine Tabelle „EXERCISE | SETS | REPS“ unter „DAY …“ gefunden');return;}
      R.kind='pdf';R.map={};R.weeks.forEach(function(w){w.days.forEach(function(d){d.items.forEach(function(it){R.map[it.name]=matchName(it.name);});});});
      R.file=file.name;R.name=file.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ');R.start=iso(new Date());go('import',{res:R},'plans');
    }).catch(function(e){toast('PDF konnte nicht gelesen werden: '+e.message);});return;}
  readExcel(file);
}
function readExcel(file){
  toast('Lese Datei …');
  PlanImport.readFile(file).then(function(R){
    if(!R.weeks.length){toast('Keine Wochen mit „DAY …“ und „EXERCISE“ gefunden');return;}
    var map={};R.weeks.forEach(function(w){w.days.forEach(function(d){d.items.forEach(function(it){map[it.name]=matchName(it.name);});});});
    var st=new Date();st.setDate(st.getDate()-14);
    R.map=map;R.file=file.name;R.name=file.name.replace(/\.[^.]+$/,'').replace(/_/g,' ');R.start=iso(st);
    go('import',{res:R},'plans');
  }).catch(function(e){toast('Datei konnte nicht gelesen werden: '+e.message);});
}
function impDo(){
  var R=ui.p.res,idFor={};
  var newByKey={};Object.keys(R.map).forEach(function(n){var id=R.map[n];if(id==='__new'&&newByKey[nameKey(n)]){id=newByKey[nameKey(n)];if(ex(id).alias.indexOf(n)<0)ex(id).alias.push(n);}else if(id==='__new'){id='u_'+uid();newByKey[nameKey(n)]=id;S.exercises[id]={id:id,name:n,alias:[n],group:'Sonstige',equip:'',type:'w',img:null,steps:[],notesExec:'',notesEquip:'',photos:[],custom:true};}else if(ex(id).alias.indexOf(n)<0&&ex(id).name!==n)ex(id).alias.push(n);idFor[n]=id;});
  var P={id:uid(),name:R.name||'Importierter Plan',currentWeek:0,weeks:[]},start=new Date(R.start+'T12:00:00'),lastW=-1,nS=0;
  R.weeks.forEach(function(w,wi){var W={name:w.name,days:[]};w.days.forEach(function(d,di){W.days.push({name:d.name,items:d.items.map(function(it){var o={exId:idFor[it.name],sets:it.sets,reps:it.reps,rest:it.rest};if(it.note)o.note=it.note;return o;})});
    var items=d.items.filter(function(it){return it.done.length;}).map(function(it){return {exId:idFor[it.name],from:null,sets:it.done.map(function(s){return s.note?{w:s.w,r:s.r,note:s.note}:{w:s.w,r:s.r};})};});
    if(items.length){var dt=new Date(start);dt.setDate(dt.getDate()+wi*7+di);S.sessions.push({id:uid(),date:iso(dt),start:dt.getTime(),end:null,planId:P.id,week:wi,dayIdx:di,title:d.name,items:items,source:'import'});lastW=wi;nS++;}});P.weeks.push(W);});
  P.currentWeek=Math.min(P.weeks.length-1,lastW+1);S.plans.push(P);S.activePlan=P.id;ui.viewPlan=P.id;invalidate();saveNow();
  go('plans',{},'plans');toast(R.kind==='pdf'?'Plan importiert':'Importiert: '+nS+' Trainings');
}

// ---------- Eingaben ----------
function onInput(el){
  var k=el.dataset.in,a=el.dataset.arg;
  if(k==='item'){var p=a.split('|'),it=curWeek().days[ui.p.day].items[Number(p[0])];it[p[1]]=p[1]==='sets'?(parseInt(el.value,10)||null):el.value;dayOp({t:'set',exId:it.exId,key:p[1],val:it[p[1]]});save();}
  else if(k==='dayName'){curWeek().days[ui.p.day].name=el.value;dayOp({t:'name',val:el.value});save();}
  else if(k==='planName'){plan().name=el.value;save();}
  else if(k==='pickQ'||k==='catQ'){ui.p.q=el.value;var pos=el.selectionStart;render();var n=$view.querySelector('[data-in="'+k+'"]');n.focus();try{n.setSelectionRange(pos,pos);}catch(e){}}
  else if(k==='draft'){ui.p.draft[a]=el.value;}
  else if(k==='statEx'){ui.p.ex=el.value;render();}
  else if(k==='impMap'){ui.p.res.map[a]=el.value;}
  else if(k==='impName'){ui.p.res.name=el.value;}
  else if(k==='impStart'){ui.p.res.start=el.value;}
}
function onFile(el){
  var file=el.files&&el.files[0];if(!file)return;var k=el.dataset.file;
  if(k==='excel')readPlan(file);
  else if(k==='restore')restore(file);
  else if(k==='video'){if(file.size>80*1048576){toast('Video ist zu groß (über 80 MB). Bitte kürzer aufnehmen.');el.value='';return;}var vid='v_'+uid();DB.setPhoto(vid,file).then(function(){photoUrls[vid]=URL.createObjectURL(file);var old=ui.p.draft.video;if(old)DB.delPhoto(old);ui.p.draft.video=vid;render();});}
  else if(k==='photo'){var i=Number(el.dataset.arg);shrink(file).then(function(blob){var pid='p_'+uid();return DB.setPhoto(pid,blob).then(function(){photoUrls[pid]=URL.createObjectURL(blob);var old=ui.p.draft.photos[i];if(old)DB.delPhoto(old);ui.p.draft.photos[i]=pid;render();});}).catch(function(e){toast('Foto-Fehler: '+e.message);});}
  el.value='';
}
function shrink(file){return new Promise(function(res,rej){var img=new Image();img.onload=function(){var m=1200,s=Math.min(1,m/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*s);c.height=Math.round(img.height*s);c.getContext('2d').drawImage(img,0,0,c.width,c.height);c.toBlob(function(b){b?res(b):rej(new Error('Bild nicht lesbar'));},'image/jpeg',0.85);};img.onerror=function(){rej(new Error('Bild nicht lesbar'));};img.src=URL.createObjectURL(file);});}

// ---------- Start ----------
var actx=null;
function beep(){if(S.settings.sound===false)return;try{if(!actx)return;[0,0.25,0.5].forEach(function(t){var o=actx.createOscillator(),g=actx.createGain();o.frequency.value=880;g.gain.setValueAtTime(0.0001,actx.currentTime+t);g.gain.exponentialRampToValueAtTime(0.4,actx.currentTime+t+0.02);g.gain.exponentialRampToValueAtTime(0.0001,actx.currentTime+t+0.18);o.connect(g);g.connect(actx.destination);o.start(actx.currentTime+t);o.stop(actx.currentTime+t+0.2);});}catch(e){}if(navigator.vibrate)navigator.vibrate([200,100,200]);}
function tick(){
  var t=document.getElementById('timer');if(t&&S&&S.active)t.textContent=dur(Date.now()-S.active.start);
  var el=document.getElementById('rest'),A=S&&S.active;
  if(!A||!A.restEnd||ui.screen!=='train'){el.hidden=true;return;}
  var left=A.restEnd-Date.now();
  if(left<=0&&!A.restRang){A.restRang=true;save();beep();}
  if(left<-30000){A.restEnd=null;save();el.hidden=true;return;}
  el.hidden=false;el.className='rest'+(left<=0?' over':'');
  el.innerHTML='<div class="tm"><small>'+(left>0?'Pause':'Pause vorbei')+'</small>'+(left>0?dur(left+999):'Weiter geht’s')+'</div>'+(left>0?'<button data-a="restAdd" data-arg="-15">−15 s</button><button data-a="restAdd" data-arg="15">+15 s</button>':'')+'<button data-a="restStop" aria-label="Pause beenden">'+icon('x')+'</button>';
}
function applyTheme(){var t=(S&&S.settings.theme)||'light';document.documentElement.dataset.theme=t;try{localStorage.setItem('theme',t);}catch(e){}var m=document.querySelector('meta[name=theme-color]');if(m)m.content=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()||'#F2F3F5';}
function boot(){
  $view=document.getElementById('view');$sheet=document.getElementById('sheet');$tabs=document.getElementById('tabs');
  document.addEventListener('click',function(e){var t=e.target.closest('[data-a],[data-tab]');if(!t)return;if(t.dataset.tab){A_.tab(t.dataset.tab);return;}var fn=A_[t.dataset.a];if(fn){e.preventDefault();fn(t.dataset.arg,t);}});
  document.addEventListener('input',function(e){if(e.target.dataset&&e.target.dataset.in&&e.target.tagName!=='SELECT')onInput(e.target);});
  document.addEventListener('change',function(e){if(e.target.dataset&&e.target.dataset.in&&e.target.tagName==='SELECT')onInput(e.target);if(e.target.dataset&&e.target.dataset.file)onFile(e.target);});
  $sheet.addEventListener('click',function(e){if(e.target===$sheet){ui.sheet=null;render();}});
  setInterval(tick,500);
  document.addEventListener('click',function(){try{if(!actx){var AC=window.AudioContext||window.webkitAudioContext;if(AC)actx=new AC();}if(actx&&actx.state==='suspended')actx.resume();}catch(e){}},true);
  DB.get('state').then(function(st){
    S=st||freshState();
    // neue Katalogübungen aus späteren App-Versionen ergänzen
    CATALOG.forEach(function(c){var e0=S.exercises[c.id];if(e0)c.a.forEach(function(x){if(e0.alias.indexOf(x)<0)e0.alias.push(x);});if(!S.exercises[c.id]&&!(S.deleted&&S.deleted[c.id]))S.exercises[c.id]={id:c.id,name:c.n,alias:c.a.slice(),group:c.g,equip:c.q,type:c.t,img:c.img,steps:c.s.slice(),notesExec:'',notesEquip:'',photos:[],custom:false};});
    if(!st)saveNow();
    return loadPhotos();
  }).then(function(){
    if(S.active){ui.tab='train';ui.screen='train';}
    applyTheme();render();tick();
    if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();
  }).catch(function(e){$view.innerHTML='<div class="card">Speicher konnte nicht geöffnet werden: '+esc(e.message)+'</div>';});
  if('serviceWorker' in navigator){var hadCtl=!!navigator.serviceWorker.controller,reloaded=false;navigator.serviceWorker.addEventListener('controllerchange',function(){if(hadCtl&&!reloaded){reloaded=true;location.reload();}});navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(function(reg){reg.update();document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')reg.update();});});}
}
window.TA={state:function(){return S;}};
document.addEventListener('DOMContentLoaded',boot);
})();
