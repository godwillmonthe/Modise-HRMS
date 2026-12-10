import {extname} from 'node:path';
import {fromBuffer,type Entry} from 'yauzl';
import {readSheet} from 'read-excel-file/node';
import writeXlsx from 'write-excel-file/node';
import {z} from 'zod';
import * as model from '../shared/personnel';
import {Personnel,PersonnelError,reject} from './personnel';
import {readSelected} from './personnel-files';

const rowsLimit=1000,columnsLimit=32;
export function safeCell(value:string){return /^[\s]*[=+@-]|^[\t\r\n]/.test(value)?"'"+value:value;}
export function csvRows(source:string){
  const rows:string[][]=[];let row:string[]=[],field='',quoted=false,closed=false;
  function cell(){if(row.length>=columnsLimit||field.length>512)reject('Spreadsheet cell limit exceeded.');row.push(field);field='';closed=false;}
  function finish(){cell();if(row.some(Boolean))rows.push(row);row=[];if(rows.length>rowsLimit+1)reject('Too many import rows.');}
  source=source.replace(/^\uFEFF/,'');
  for(let index=0;index<source.length;index++){
    const char=source[index];
    if(quoted){if(char==='"'){if(source[index+1]==='"'){field+='"';index++;}else{quoted=false;closed=true;}}else field+=char;}
    else if(char===',')cell();else if(char==='\r'||char==='\n'){if(char==='\r'&&source[index+1]==='\n')index++;finish();}
    else if(char==='"'&&!field&&!closed)quoted=true;else if(closed||char==='"')reject('Malformed CSV quoting.');else field+=char;
  }
  if(quoted)reject('Unclosed CSV field.');if(field||row.length||closed)finish();return rows;
}
async function inspectArchive(buffer:Buffer){
  return new Promise<void>((done,fail)=>fromBuffer(buffer,{lazyEntries:true,validateEntrySizes:true},(error,zip)=>{
    if(error||!zip){fail(new PersonnelError('Malformed workbook.'));return;}
    let total=0,worksheets=0;const names=new Set<string>();
    const bad=()=>{zip.close();fail(new PersonnelError('Workbook exceeds limits or contains unsupported content.'));};
    zip.on('error',bad);zip.on('end',()=>worksheets===1?done():bad());
    zip.on('entry',(entry:Entry)=>{
      const name=entry.fileName.toLowerCase();
      if(names.has(name)||names.size>=128||!/^([\w.\-[\]]+\/)*[\w.\-[\]]+\/?$/.test(name)||name.split('/').includes('..')||
        /vba|externallink|embedding|activex|macrosheet/.test(name)||entry.generalPurposeBitFlag&1||entry.uncompressedSize>8*1024*1024)return bad();
      names.add(name);if(name.endsWith('/')){zip.readEntry();return;}
      if(!/\.(xml|rels)$/.test(name))return bad();
      if(/^xl\/worksheets\/sheet\d+\.xml$/.test(name))worksheets++;
      zip.openReadStream(entry,(streamError,stream)=>{
        if(streamError||!stream)return bad();const chunks:Buffer[]=[];
        stream.on('error',bad);stream.on('data',(chunk:Buffer)=>{total+=chunk.length;if(total>8*1024*1024){stream.destroy();bad();}else chunks.push(chunk);});
        stream.on('end',()=>{
          const xml=Buffer.concat(chunks).toString('utf8');
          if(/\x00|<!DOCTYPE|<!ENTITY|<(?:[\w.-]+:)?f(?:\s|\/?>)|macroEnabled|TargetMode\s*=\s*["']External/i.test(xml))return bad();
          if(name.startsWith('xl/worksheets/')){
            if((xml.match(/<(?:\w+:)?row\b/g)||[]).length>rowsLimit+1||(xml.match(/<(?:\w+:)?c\b/g)||[]).length>(rowsLimit+1)*columnsLimit)return bad();
            for(const match of xml.matchAll(/\s(?:r|ref)\s*=\s*["']([^"']+)["']/g)){
              for(const ref of match[1].split(':')){
                const parsed=/^([A-Z]{0,2})([0-9]{1,4})$/.exec(ref);
                if(!parsed||Number(parsed[2])>rowsLimit+1||[...parsed[1]].reduce((col,ch)=>col*26+ch.charCodeAt(0)-64,0)>columnsLimit)return bad();
              }
            }
          }
          zip.readEntry();
        });
      });
    });zip.readEntry();
  }));
}
export async function readRows(path:string){
  const data=readSelected(path,2*1024*1024);let rows:string[][];
  if(extname(path).toLowerCase()==='.csv')rows=csvRows(new TextDecoder('utf-8',{fatal:true}).decode(data));
  else if(extname(path).toLowerCase()==='.xlsx'){await inspectArchive(data);
    rows=(await readSheet(data,{parseNumber:value=>value})).map(row=>row.map(cell=>cell instanceof Date?cell.toISOString().slice(0,10):String(cell??'')));
  }else return reject('Select XLSX or UTF-8 CSV.');
  if(rows.length<2||rows.length>rowsLimit+1||rows.some(row=>row.length>columnsLimit||row.some(cell=>cell.length>512)))reject('Expected a header and 1–1,000 data rows.');
  return rows;
}
export async function workbook(rows:string[][]){return writeXlsx(rows.map(row=>row.map(value=>({type:String,value:safeCell(value)})))).toBuffer();}
export function exportRows(store:Personnel,input:z.output<typeof model.sheetExport>){
  if(!input.confirmed||(!input.sensitive&&input.columns.some(key=>['identityType','identityNumber','basic','currency'].includes(key))))reject('Confirm the selected export fields.');
  const data:string[][]=[[...input.columns]];const query={...input.query,page:0,size:100 as const};
  do{
    const {rows,total}=store.search(query);if(total>10000)reject('Narrow the export to 10,000 employees.');
    for(const row of rows){
      const identity=input.columns.some(k=>k==='identityType'||k==='identityNumber')?store.raw.prepare('SELECT identityType,identityNumber FROM personnel WHERE employee=?').get(row.id) as Record<string,string>:{};
      const pay=input.columns.includes('basic')||input.columns.includes('currency')?store.asOf(row.id,store.today()):null;
      data.push(input.columns.map(key=>key==='identityNumber'||key==='identityType'?(identity[key]??''):key==='basic'?(pay?String(pay.basic):''):key==='currency'?pay?.currency??'':String(row[key])));
    }
    if(data.length-1>=total)break;query.page++;
  }while(true);return data;
}
export function validateRows(store:Personnel,rows:string[][],mapping:z.output<typeof model.mapping>){
  const records:model.Register[]=[],errors:{row:number;message:string}[]=[],numbers=new Set<string>(),ids=new Set<string>();
  const units=store.masters().units;
  for(const [index,row] of rows.slice(1).entries()){
    const value=(key:typeof model.mappingFields[number])=>(row[mapping[key]??-1]??'').trim();
    try{
      const assignment:Record<string,number>={};
      for(const kind of model.kinds)if(value(kind)){
        const unit=units.find(unit=>unit.kind===kind&&unit.active&&unit.name.toLowerCase()===value(kind).toLowerCase());
        if(!unit)reject('Unknown or inactive '+kind+'.');assignment[kind]=unit.id;
      }
      const result=model.registration.safeParse({employeeNo:value('employeeNo'),commencement:value('commencement'),assignment,
        personal:{firstName:value('firstName'),middleNames:value('middleNames'),surname:value('surname'),identityType:value('identityType'),identityNumber:value('identityNumber')}});
      if(!result.success)reject('Check '+result.error.issues.map(issue=>issue.path.join('.')).join(', ')+'.');
      const record=result.data;store.identity(record.personal);
      if(record.commencement>store.today())reject('Commencement is in the future.');
      const no=record.employeeNo.toLowerCase(),identity=record.personal.identityNumber&&record.personal.identityType+'|'+record.personal.identityNumber.toLowerCase();
      if(no&&(numbers.has(no)||store.duplicate(no)))reject('Duplicate employee number.');
      if(identity&&ids.has(identity))reject('Duplicate identification.');
      numbers.add(no);ids.add(identity);records.push(record);
    }catch(error){errors.push({row:index+2,message:error instanceof PersonnelError?error.message:'Invalid row.'});}
  }return {records,errors};
}

export function commitRows(store:Personnel,rows:string[][],mapping:z.output<typeof model.mapping>){
  return store.raw.transaction(()=>{
    const result=validateRows(store,rows,mapping);
    if(result.errors.length)reject('Records changed. Preview again.');
    for(const row of result.records.filter(row=>row.employeeNo))store.create(row);
    for(const row of result.records.filter(row=>!row.employeeNo))store.create(row);
    store.auth.log('employee.import','register');
    return result.records.length;
  }).immediate();
}
