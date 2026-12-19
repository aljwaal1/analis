const maxBytes=15*1024*1024;

function backupLabel(filename){
 const base=String(filename??'').trim().replace(/\.json$/i,'')
   .replace(/[\u0000-\u001f\u007f]/g,' ').trim().replace(/^[.\s]+|[.\s]+$/g,'');
 let label=base.slice(0,80).replace(/[\uD800-\uDBFF]$/u,'').trim();
 return label||'نسخة مستوردة';
}

export async function prepareArchiveBackup(file,decode,makeSnapshot){
 if(!file||!Number.isSafeInteger(file.size)||file.size<=0||file.size>maxBytes){
  throw new Error('Invalid backup size');
 }
 const text=await file.text();
 if(typeof text!=='string'||new Blob([text]).size>maxBytes)throw new Error('Invalid backup size');
 const decoded=decode(text);
 if(!Array.isArray(decoded?.rows)||!decoded.rows.length)throw new Error('Empty backup');
 return makeSnapshot(backupLabel(file.name),text,decoded.rows.length);
}
