// A worksheet is always imported independently; never silently concatenate statement sheets.
const MAX_COLUMNS=128, MAX_ROWS=50001, MAX_CELLS=1000000;
export function listSheets(book){
 return Array.from(book.SheetNames||[]).filter((name,index)=>!book.Workbook?.Sheets?.[index]?.Hidden&&Object.hasOwn(book.Sheets||{},name));
}
export function readSheet(library,book,name){
 if(!listSheets(book).includes(name))throw new Error('unavailable');
 const sheet=book.Sheets[name];
 if(!sheet['!ref'])throw new Error('empty');
 const range=library.utils.decode_range(sheet['!ref']);
 const rows=range.e.r-range.s.r+1,columns=range.e.c-range.s.c+1;
 if(!Number.isSafeInteger(rows)||!Number.isSafeInteger(columns)||rows<1||columns<1||rows>MAX_ROWS||columns>MAX_COLUMNS||rows*columns>MAX_CELLS)throw new Error('size');
 const [headers,...records]=library.utils.sheet_to_json(sheet,{header:1,defval:'',blankrows:false,raw:true});
 if(!headers?.length||!records.length)throw new Error('empty');
 return {headers,records};
}
