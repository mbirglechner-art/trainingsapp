// Liest einen Trainingsplan im Aufbau von Max' Pull/Push/Legs-Tabelle aus einer Excel- oder CSV-Datei.
// Ergebnis: Wochen mit Tagen und Übungen, dazu alle eingetragenen Sätze und eine Liste übersprungener Zellen.
(function(){
  function cellText(v){if(v===null||v===undefined)return '';if(typeof v==='number')return String(v);return String(v).trim();}
  function niceDay(s){return s.toLowerCase().replace(/(^|\s)(\S)/g,function(m,a,b){return a+b.toUpperCase();});}
  // "Gewicht; Wdh" (Dezimalkomma erlaubt, Text danach = Notiz) oder nur eine Zahl = Wdh ohne Zusatzgewicht
  function parseSet(raw){
    var t=cellText(raw);if(!t||t==='-')return {empty:true};
    var m=t.match(/^(\d+(?:[.,]\d+)?)\s*;\s*(\d+)\s*(.*)$/);
    if(m)return {w:parseFloat(m[1].replace(',','.')),r:parseInt(m[2],10),note:m[3].trim()};
    m=t.match(/^(\d+)(?:[.,]0+)?$/);
    if(m)return {w:0,r:parseInt(m[1],10),note:''};
    return {skip:true,text:t};
  }
  function exName(raw){var t=cellText(raw);var m=t.match(/\(([^)]+)\)/);return (m?m[1]:t).trim();}
  function parseWorkbook(wb){
    var weeks=[],skipped=[];
    wb.SheetNames.forEach(function(sn){
      var rows=XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,raw:true,defval:null});
      var week={name:/deload/i.test(sn)?'Deload':niceDay(sn.replace(/week/i,'Woche')),days:[]},day=null,cols=null;
      rows.forEach(function(r){
        var c0=cellText(r[0]);if(!c0)return;
        var dm=c0.match(/^DAY\s*(\d+)\s*[-–:]\s*(.+)$/i);
        if(dm){day={name:niceDay(dm[2].trim()),items:[]};week.days.push(day);cols=null;return;}
        if(/^EXERCISE$/i.test(c0)){cols={sets:-1,reps:-1,rest:-1,set:[]};r.forEach(function(h,i){var x=cellText(h).toUpperCase();if(x==='SETS')cols.sets=i;else if(x==='REPS')cols.reps=i;else if(x.indexOf('REST')===0)cols.rest=i;else if(/^SET\s*\d+$/.test(x))cols.set.push(i);});return;}
        if(!day||!cols)return;
        var item={raw:c0,name:exName(c0),sets:cols.sets>=0?parseInt(cellText(r[cols.sets]),10)||null:null,reps:cols.reps>=0?cellText(r[cols.reps]):'',rest:cols.rest>=0?cellText(r[cols.rest]):'',done:[]};
        cols.set.forEach(function(ci){var p=parseSet(r[ci]);if(p.skip)skipped.push({sheet:sn,ex:c0,text:p.text});else if(!p.empty)item.done.push(p);});
        day.items.push(item);
      });
      if(week.days.length)weeks.push(week);
    });
    return {weeks:weeks,skipped:skipped};
  }
  window.PlanImport={
    readFile:function(file){
      return file.arrayBuffer().then(function(buf){
        var wb=XLSX.read(buf,{type:'array'});
        return parseWorkbook(wb);
      });
    },
    parseSet:parseSet,exName:exName
  };
})();
