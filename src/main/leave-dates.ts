import type {Rules} from '../shared/leave';
export const stamp=()=>new Date().toISOString();
export const shift=(date:string,amount:number)=>new Date(Date.parse(date)+amount*86400000).toISOString().slice(0,10);
export const distance=(from:string,to:string)=>Math.round((Date.parse(to)-Date.parse(from))/86400000);
export function boundedDates(start:string,end:string,limit=366){
  const count=distance(start,end)+1;
  if(count<1||count>limit)throw new Error('Date range exceeds limit');
  return Array.from({length:count},(_,index)=>shift(start,index));
}
export function monthAnchor(anchor:string,months:number){
  const initial=new Date(anchor);const year=initial.getUTCFullYear(),month=initial.getUTCMonth()+months;
  const last=new Date(Date.UTC(year,month+1,0)).getUTCDate();
  return new Date(Date.UTC(year,month,Math.min(initial.getUTCDate(),last))).toISOString().slice(0,10);
}
export function periodFor(date:string,commencement:string,rules:Rules){
  const anchor=rules.cycle==='Anniversary'?commencement:date.slice(0,4)+'-01-01';
  const delta=(Number(date.slice(0,4))-Number(anchor.slice(0,4)))*12+Number(date.slice(5,7))-Number(anchor.slice(5,7));
  const month=monthAnchor(anchor,delta)>date?delta-1:delta;
  const cycleMonth=Math.floor(month/12)*12,step=rules.method==='Monthly'?1:12;
  const offset=step===1?month:cycleMonth;
  return {start:monthAnchor(anchor,offset),end:shift(monthAnchor(anchor,offset+step),-1),cycle:monthAnchor(anchor,cycleMonth)};
}
export function rounded(numerator:bigint,denominator:bigint,increment:number,mode:Rules['rounding']){
  const step=BigInt(increment),divisor=denominator*step;
  const bias=mode==='Up'?divisor-1n:mode==='Nearest'?divisor/2n:0n;
  return Number((numerator+bias)/divisor*step);
}
