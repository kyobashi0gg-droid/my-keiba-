const {test}=require('node:test'),assert=require('node:assert/strict');
require('../charanize/db-preview-v1.js');
const P=globalThis.CharaDBPreview;
const target='2026-12-26',now=Date.parse('2026-12-24T03:00:00Z');
function row(date,values=[60,65,null,70,72]){return [date,'中山',9,'芝',1600,'良',3,'3-3',35,values,'1勝',1,null];}
const card={id:'main',track:'中山',raceNo:'9',v3DateLabel:'12/26(土)',v3Course:'芝1600',raceName:'1勝クラス',horses:[{number:'1',name:'テスト一'},{number:'2',name:'テスト二'}]};
const pack={horses:{'テスト一':['牡',4,[row('2026-12-13'),row('2026-11-30'),row('2026-11-16'),row('2026-11-01'),row('2026-10-25'),row('2026-10-15'),row('2026-12-26'),row('2026-12-27')]]}};
const history=new Map([['テスト一',{runs:[{date:'2026-12-19',venue:'中山',surface:'芝',distance:1600}]}]]);
test('as-of, known newer gaps, exact names, no guessed ranks, max 5',()=>{
 const r=P.compile({races:[card]},pack,target,history,now).races[0];
 assert.equal(r.horses.length,2);const [a,b]=r.horses;
 assert.equal(a.runs.length,5);assert.equal(a.runs[0].fullDate,'2026-12-19');assert.equal(a.runs[0].indices.sen.value,null);
 assert.equal(a.runs[1].seq,2);assert.equal(a.runs[1].indices.sen.value,65);assert.equal(a.runs[1].indices.sen.rank,null);assert.equal(a.runs[1].indices.tsui.value,null);
 assert.equal(a.previewInfo.latestIndex,'2026-12-13');assert.equal(b.runs.length,0);assert.equal(b.previewInfo.latestIndex,null);
 assert.equal(P.visible([{date:target,venue:'中山',raceNo:9}], [r]).length,1);
 assert.equal(P.compile({races:[card]},pack,'2026-12-27',history,now).races.length,0);
 assert.throws(()=>P.compile({races:[card,card]},pack,target,history,now),/重複/);
 const ambiguous=P.compile({races:[card]},pack,target,new Map([['テスト一',{ambiguous:true}]]),now).races[0];assert.equal(ambiguous.horses[0].runs.length,0);
 const conflict=P.makeRuns([row('2026-12-13')],[{date:'2026-12-13',venue:'阪神',surface:'芝',distance:1600}],target);
 assert.equal(conflict[0].previewConflict,true);assert.equal(conflict[0].indices.sen.value,null);
});
