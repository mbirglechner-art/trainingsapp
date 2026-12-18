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
  function dayName(raw,n){
    var t=clean(raw).replace(/\.$/,'');var i=t.indexOf(':');if(i>=0&&i<t.length-1)t=t.slice(i+1).trim();
    t=t.replace(/\bcha\s*l\s*leng\s*e\b/i,'Challenge').replace(/Ath\s*leaN/gi,'AthleanX');
    return 'Tag '+n+(t?' · '+t:'');
  }
  // pages: Liste von Seiten, jede eine Liste {str,x,y,w}
  function parsePages(pages){
    var weeks=[],week=null,day=null,cols=null,last=null,restMin='',all=[];
    pages.forEach(function(items){
      var lines=toLines(items);cols=null;last=null;
      lines.forEach(function(L){
        all.push(L.text);
        var wm=L.text.match(/\bWEEK\s+(\d+)\s+WORKOUT\b/i);
        if(wm){var nm='Woche '+wm[1];week=null;for(var k=0;k<weeks.length;k++)if(weeks[k].name===nm)week=weeks[k];if(!week){week={name:nm,days:[]};weeks.push(week);}day=null;cols=null;return;}
        var dm=L.text.match(/^DAY\s+(\d+)\s*(.*)$/i);
        if(dm){if(!week){week={name:'Woche 1',days:[]};weeks.push(week);}day={raw:dm[2],items:[]};week.days.push(day);cols=null;last=null;return;}
        var compact=L.text.replace(/\s/g,'').toUpperCase();
        if(day&&compact.indexOf('EXERCISE')>=0&&compact.indexOf('SETS')>=0&&compact.indexOf('REPS')>=0){
          cols={};L.items.forEach(function(t){var w=t.str.replace(/\s/g,'').toUpperCase();if(!w)return;
            // Überschriften können gesperrt ("S E T S") oder in einem Textstück zusammen stehen
            ['EXERCISE','SETS','REPS','COMMENTS'].forEach(function(h){var p=w.indexOf(h);if(p>=0){var cw=(t.w||0)/Math.max(1,w.length);cols[h]={x:t.x+p*cw,c:t.x+(p+h.length/2)*cw};}});
          });
          if(!cols.SETS||!cols.REPS)cols=null;return;
        }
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
    weeks.forEach(function(w){w.days=w.days.filter(function(d){return d.items.length;});w.days.forEach(function(d,i){d.name=dayName(d.raw,i+1);delete d.raw;d.items.forEach(function(it){it.rest=restMin;});});});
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
