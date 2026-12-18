// Kleiner Speicher-Helfer für IndexedDB: ein Schlüssel-Wert-Speicher und ein Speicher für eigene Fotos.
(function(){
  var dbp=null;
  function open(){
    if(dbp)return dbp;
    dbp=new Promise(function(res,rej){
      var r=indexedDB.open('trainingsapp',1);
      r.onupgradeneeded=function(){var db=r.result;if(!db.objectStoreNames.contains('kv'))db.createObjectStore('kv');if(!db.objectStoreNames.contains('photos'))db.createObjectStore('photos');};
      r.onsuccess=function(){res(r.result);};r.onerror=function(){rej(r.error);};
    });
    return dbp;
  }
  function tx(store,mode,fn){return open().then(function(db){return new Promise(function(res,rej){var t=db.transaction(store,mode);var s=t.objectStore(store);var out=fn(s);t.oncomplete=function(){res(out instanceof IDBRequest?out.result:out);};t.onerror=function(){rej(t.error);};t.onabort=function(){rej(t.error);};});});}
  window.DB={
    get:function(k){return tx('kv','readonly',function(s){return s.get(k);});},
    set:function(k,v){return tx('kv','readwrite',function(s){s.put(v,k);});},
    getPhoto:function(id){return tx('photos','readonly',function(s){return s.get(id);});},
    setPhoto:function(id,blob){return tx('photos','readwrite',function(s){s.put(blob,id);});},
    delPhoto:function(id){return tx('photos','readwrite',function(s){s.delete(id);});},
    allPhotos:function(){return open().then(function(db){return new Promise(function(res,rej){var t=db.transaction('photos','readonly');var s=t.objectStore('photos');var out={};var c=s.openCursor();c.onsuccess=function(){var cur=c.result;if(cur){out[cur.key]=cur.value;cur.continue();}else res(out);};c.onerror=function(){rej(c.error);};});});},
    clearPhotos:function(){return tx('photos','readwrite',function(s){s.clear();});}
  };
})();
