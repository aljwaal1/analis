'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Deliberately explicit: do not copy the checkout, any shared native runtime, or GitHub workflows.
const files = [
  "assets/icons/icon.svg",
  "explapp-base.v1.css",
  "explapp-ios.v1.css",
  "explapp-ui.v1.mjs",
  "index.html",
  "manifest.webmanifest",
  "pwa-data.js",
  "pwa-ios.css",
  "pwa-offline.js",
  "pwa-report-archive-ui.js",
  "pwa-report-archive.js",
  "pwa-workbook.js",
  "samples/sample_financial_data.csv",
  "sw.js",
  "templates/financial_analysis_template.csv",
  "vendor/sheetjs-0.20.3.min.js",
  "vendor/sheetjs-LICENSE"
];
const repository = fs.realpathSync(path.resolve(__dirname, '..'));
const source = path.join(repository, '.');
const isWithin = (parent, child) => child === parent || child.startsWith(parent + path.sep);

function stage(target) {
  if (!target) throw new Error('Usage: node ios-pages-review/stage-ios-pages.cjs <new-output-directory>');
  const requested = path.resolve(target);
  const destination = path.join(fs.realpathSync(path.dirname(requested)), path.basename(requested));
  if (isWithin(repository, destination)) throw new Error('Output must be outside the checkout.');

  // Check all inputs before creating the output. A symlinked source is never copied.
  const inputs = files.map(local => {
    const input = path.join(source, local);
    if (fs.realpathSync(input) !== input || !fs.lstatSync(input).isFile()) {
      throw new Error('Expected a regular checkout asset: ' + local);
    }
    return [local, input];
  });
  fs.mkdirSync(destination);
  try {
    for (const [local, input] of inputs) {
      const output = path.join(destination, local);
      fs.mkdirSync(path.dirname(output), { recursive: true });
      fs.copyFileSync(input, output, fs.constants.COPYFILE_EXCL);
    }
  
    const patch=(local,needle,replacement)=>{
      const output=path.join(destination,local);
      const original=fs.readFileSync(output,'utf8');
      if(original.split(needle).length!==2)throw new Error('iPhone overlay anchor missing or duplicated in '+local);
      fs.writeFileSync(output,original.replace(needle,()=>replacement));
    };
    fs.copyFileSync(path.join(__dirname,'archive-backup-import.mjs'),
      path.join(destination,'archive-backup-import.mjs'),fs.constants.COPYFILE_EXCL);
    patch('index.html','<p id="archiveStatus"',
      '<div class="row"><button id="archiveImportBackup" class="btn soft" type="button">إضافة نسخة JSON إلى الأرشيف</button><input id="archiveBackupFile" type="file" accept=".json,application/json" hidden aria-label="ملف النسخة الاحتياطية للأرشيف"></div><p id="archiveStatus"');
    patch('pwa-report-archive-ui.js','export function mountReportArchive',
      "import {prepareArchiveBackup} from './archive-backup-import.mjs';\n\nexport function mountReportArchive");
    patch('pwa-report-archive-ui.js',"  $('archiveSave').disabled=busy;",
      "  $('archiveSave').disabled=$('archiveImportBackup').disabled=busy;");
    patch('pwa-report-archive-ui.js'," $('archiveSaved').onchange=actionState;", 
      [
        " $('archiveImportBackup').onclick=()=>{if(!busy)$('archiveBackupFile').click()};",
        " $('archiveBackupFile').onchange=event=>{",
        "  const file=event.currentTarget.files?.[0];event.currentTarget.value='';",
        "  if(!file||busy)return;",
        "  guarded(async()=>{",
        "   let record;",
        "   try{record=await prepareArchiveBackup(file,decode,(name,text,count)=>makeReportSnapshot(name,text,count,Date.now(),token()));}",
        "   catch{message('تعذّرت قراءة النسخة. اختر نسخة JSON صالحة لا تتجاوز 15 ميغابايت. لم تتغيّر بيانات العمل.');return}",
        "   await saveReport(record);await reload();",
        "   $('archiveSaved').value=record.id;",
        "   message('أُضيفت النسخة إلى الأرشيف دون استبدال بيانات العمل.');",
        "  });",
        " };",
        " $('archiveSaved').onchange=actionState;"
      ].join('\n'));
    patch('sw.js','ios-dec18-foundation-v3','ios-dec19-archive-import-v1');
    patch('sw.js', "const CORE=[", "const CORE=['archive-backup-import.mjs',");
  fs.writeFileSync(path.join(destination, '.nojekyll'), '', { flag: 'wx' });
  } catch (error) {
    fs.rmSync(destination, { recursive: true, force: true });
    throw error;
  }
  return destination;
}

try { process.stdout.write(stage(process.argv[2]) + '\n'); }
catch (error) { process.stderr.write(error.message + '\n'); process.exitCode = 1; }
