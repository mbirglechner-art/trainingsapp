// Liest Trainingspläne aus textbasierten PDFs (z. B. ATHLEAN-X): "WEEK n WORKOUT", "DAY n …",
// darunter eine Tabelle "EXERCISE | SETS | REPS | COMMENTS". Tage ohne solche Tabelle (Cardio) werden ausgelassen.
(function(){
  // Textstücke einer Seite zu Zeilen zusammenfassen (gleiche Höhe = gleiche Zeile)
  function toLines(items){
    var rows=[];
    items.filter(function(t){return t.str&&t.str.trim();}).forEach(function(t){
      var r=null;for(var i=0;i<rows.length;i++){if(Math.abs(rows[i].y-t.y)<3){r=rows[i];break;}}
      if(!r){r={y:t.y,items:[]};rows.push(r);}r.items.push(t);
    });
    rows.sort(function(a,b){return b.y-a.y;});
    rows.forEach(function(r){r.items.sort(function(a,b){return a.x-b.x;});r.text=r.items.map(function(t){return t.str;}).join(' ').replace(/\s+/g,' ').trim();});
    return rows;
  }
  function clean(s){return String(s||'').replace(/[“”"„]/g,'').replace(/\s+/g,' ').trim();}
  function parseSets(s){var m=clean(s).match(/\d+/);return m?parseInt(m[0],10):null;}
  function parseReps(s){
    var t=clean(s).replace(/\(F\)/i,'').replace(/RM/i,'').replace(/\bsec(onds?)?\b/i,'s').replace(/-/g,'–').trim();
    if(/^F$/i.test(t))return 'bis Versagen';if(t==='?')return '';return t;
  }
  // Teile einer Zeile, die durch große Lücken getrennt sind (z. B. Übung links, Hinweis rechts)
  function segments(L){var out=[],cur=null,end=-1e9;L.items.forEach(function(t){if(!cur||t.x-end>25){cur=[];out.push(cur);}cur.push(t.str);end=Math.max(end,t.x+(t.w||0));});return out.map(function(a){return clean(a.join(' '));}).filter(Boolean);}
  // Bindestrich außerhalb von Klammern: "Name - Rest"
  function splitDash(t){var d=0;for(var i=0;i<t.length;i++){var c=t[i];if(c==='(')d++;else if(c===')')d=Math.max(0,d-1);else if(d===0&&(c==='-'||c==='–')&&(t[i-1]===' '||t[i+1]===' ')&&i>2){return [t.slice(0,i).trim(),t.slice(i+1).trim()];}}return null;}
  function restOf(t){var m=String(t).match(/rest\s+(\d+)\s*sec/i);return m?String(Math.round(parseInt(m[1],10)/60*100)/100).replace('.',','):'';}
  // Zeilenformat ohne Tabelle, z. B. "Barbell Squats - 4 x 10-12 RM*" oder "1. Box Jumps - 3 sets of 30 seconds"
  function lineItem(L){
    var seg=segments(L);if(!seg.length)return null;var t=seg[0],rest=seg.slice(1).join(' ');
    if(/^[*•]/.test(t)||/^(choose|after|rest |no rest|power ladder)/i.test(t))return null;
    var num=t.match(/^(\d+)([A-Z])?\.\s+/),grp=num&&num[2]?num[1]:null;if(num)t=t.slice(num[0].length);
    var m=t.match(/^(.+?)\s*[-–]?\s*(\d+)\s*(?:x|sets? of)\s*(\d+(?:\s*[-–]\s*\d+)?)\s*(seconds?|secs?|s\b)?\s*(?:RM|reps?)?\*?\s*(.*)$/i);
    var it=null;
    if(m&&m[1].length<70){it={name:clean(m[1].replace(/[-–]\s*$/,'')),sets:parseInt(m[2],10),reps:m[3].replace(/\s+/g,'').replace(/-/g,'–')+(m[4]?' s':''),note:clean((m[5]||'')+' '+rest)};}
    else{var sp=splitDash(t);if(sp&&sp[0].length<70&&sp[0].length>2)it={name:sp[0],sets:null,reps:'',note:clean(sp[1]+' '+rest)};
      else if(num&&t.length<70)it={name:t,sets:null,reps:'',note:clean(rest)};}
    if(!it||!/[a-z]/i.test(it.name))return null;
    it.note=it.note.replace(/^[*\s]+/,'');it.raw=it.name;it.rest=restOf(it.note);it.done=[];it.grp=grp;return it;
  }
  function titleCase(t){return /[a-z]/.test(t)?t:t.toLowerCase().replace(/(^|[\s\/(-])(\S)/g,function(m,a,b){return a+b.toUpperCase();}).replace(/\b(Ii|Iii|Iv|Vi)\b/g,function(x){return x.toUpperCase();}).replace(/\bI\b/g,'I');}
  function dayName(raw,n){
    var t=titleCase(clean(raw).replace(/^[-–:]\s*/,'').replace(/\.$/,''));var i=t.indexOf(':');if(i>=0&&i<t.length-1)t=t.slice(i+1).trim();
    t=t.replace(/\bcha\s*l\s*leng\s*e\b/i,'Challenge').replace(/Ath\s*leaN/gi,'AthleanX');
    return 'Tag '+n+(t?' · '+t:'');
  }
  // pages: Liste von Seiten, jede eine Liste {str,x,y,w}
  function parsePages(pages){
    var weeks=[],week=null,day=null,cols=null,last=null,restMin='',all=[];
    var hasTable=pages.some(function(items){return toLines(items).some(function(L){var c=L.text.replace(/\s/g,'').toUpperCase();return c.indexOf('EXERCISE')>=0&&c.indexOf('SETS')>=0&&c.indexOf('REPS')>=0;});});
    pages.forEach(function(items){
      var lines=toLines(items);cols=null;last=null;if(!hasTable)day=null;
      lines.forEach(function(L){
        all.push(L.text);
        var wm=L.text.match(/^WEEK\s+(\d+)\b/i);if(wm&&hasTable&&!/WORKOUT/i.test(L.text))wm=null;
        if(wm){var nm='Woche '+wm[1];week=null;for(var k=0;k<weeks.length;k++)if(weeks[k].name===nm)week=weeks[k];if(!week){week={name:nm,days:[]};weeks.push(week);}day=null;cols=null;return;}
        var dm=L.text.match(/^DAY\s+(\d+)\s*(.*)$/i);
        if(dm&&!hasTable)dm=[0,dm[1],segments(L)[0].replace(/^DAY\s+\d+\s*/i,'')];
        if(dm){if(!week){week={name:'Woche 1',days:[]};weeks.push(week);}day={raw:dm[2],items:[]};week.days.push(day);cols=null;last=null;return;}
        var compact=L.text.replace(/\s/g,'').toUpperCase();
        if(day&&compact.indexOf('EXERCISE')>=0&&compact.indexOf('SETS')>=0&&compact.indexOf('REPS')>=0){
          cols={};L.items.forEach(function(t){var w=t.str.replace(/\s/g,'').toUpperCase();if(!w)return;
            // Überschriften können gesperrt ("S E T S") oder in einem Textstück zusammen stehen
            ['EXERCISE','SETS','REPS','COMMENTS'].forEach(function(h){var p=w.indexOf(h);if(p>=0){var cw=(t.w||0)/Math.max(1,w.length);cols[h]={x:t.x+p*cw,c:t.x+(p+h.length/2)*cw};}});
          });
          if(!cols.SETS||!cols.REPS)cols=null;return;
        }
        if(/@|&[a-z]+;|powered by/i.test(L.text))return; // Fußzeilen
        if(day&&!hasTable){var li=lineItem(L);
          if(li){var pg=day.items[day.items.length-1];if(li.grp&&pg&&pg.grp===li.grp)pg.ss=true;day.items.push(li);last=li;}
          else if(last&&/^[a-z]/.test(L.text))last.note=clean(last.note+' '+L.text);
          return;}
        if(!day||!cols)return;
        var name=[],sets=[],reps=[],com=[];
        L.items.forEach(function(t){
          var end=t.x+(t.w||0),c=t.x+(t.w||0)/2;
          if(end<cols.SETS.x-4){name.push(t.str);return;}
          var best='SETS',bd=Math.abs(c-cols.SETS.c);
          ['REPS','COMMENTS'].forEach(function(h){if(cols[h]){var d=Math.abs(c-cols[h].c);if(h==='COMMENTS'&&t.x>=cols.COMMENTS.x-6)d=-1;if(d<bd){bd=d;best=h;}}});
          (best==='SETS'?sets:best==='REPS'?reps:com).push(t.str);
        });
        var nm=clean(name.join(' '));
        if(nm&&(sets.length||reps.length)){
          var it={raw:nm,name:nm,sets:parseSets(sets.join(' ')),reps:parseReps(reps.join(' ')),rest:'',note:clean(com.join(' ')),done:[]};
          if(/side/i.test(sets.join(' ')))it.note=('Sätze pro Seite. '+it.note).trim();
          day.items.push(it);last=it;
        } else if(!nm&&com.length&&last&&!/^\d+$/.test(clean(com.join(' ')))){last.note=clean(last.note+' '+com.join(' '));}
      });
    });
    var txt=all.join(' '),rm=txt.match(/rest time between (?:all )?sets[^.]*?(\d+)\s*sec/i);
    if(rm){var sec=parseInt(rm[1],10);restMin=String(Math.round(sec/60*100)/100).replace('.',',');}
    weeks.forEach(function(w){w.days=w.days.filter(function(d){return d.items.length;});w.days.forEach(function(d,i){d.name=dayName(d.raw,i+1);delete d.raw;d.items.forEach(function(it){if(!it.rest)it.rest=restMin;delete it.grp;});});});
    weeks=weeks.filter(function(w){return w.days.length;});
    return {weeks:weeks,skipped:[],restMin:restMin};
  }
  var lib=null;
  function load(){
    if(lib)return Promise.resolve(lib);
    return import(new URL('vendor/pdf.min.mjs',document.baseURI).href).then(function(m){m.GlobalWorkerOptions.workerSrc=new URL('vendor/pdf.worker.min.mjs',document.baseURI).href;lib=m;return m;});
  }
  window.PdfImport={
    parsePages:parsePages,
    readFile:function(file){
      return Promise.all([load(),file.arrayBuffer()]).then(function(r){
        var pdfjs=r[0];
        return pdfjs.getDocument({data:new Uint8Array(r[1]),isEvalSupported:false}).promise.then(function(doc){
          var ps=[];for(var i=1;i<=doc.numPages;i++)ps.push(doc.getPage(i).then(function(p){return p.getTextContent();}));
          return Promise.all(ps);
        }).then(function(contents){
          return parsePages(contents.map(function(tc){return tc.items.map(function(t){return {str:t.str,x:t.transform[4],y:t.transform[5],w:t.width};});}));
        });
      });
    }
  };
})();
