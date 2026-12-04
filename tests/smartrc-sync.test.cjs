const assert = require('node:assert/strict');
const {merge} = require('../smartrc-sync-core-v1.js');
const now = Date.parse('2026-10-29T00:00:00Z');
const packet = {date:'2026-10-25',track:'新潟',raceNo:1,revision:1,source:'https://www.smartrc.jp/v3/',observedAt:'2026-10-29T00:00:00Z',horses:[{number:1,name:'テスト馬',tenRank:2,agariRank:1,tenPast1f:12.4},{number:2,name:'テスト二',tenRank:null,agariRank:3}]};
const feed = {schema:'MYKEIBA_SMARTRC_SYNC_V1',races:[packet]};
const input = {races:[{id:'keep',v3DateLabel:'10/25(日)',track:'新潟',raceNo:'1',horses:[{id:'a',number:1,name:'テスト馬',userMark:'◎',trainingScore:66,tenRank:8},{id:'b',number:2,name:'テスト二',tenRank:4}]}]};
let r = merge(input,feed,now);
assert.equal(r.changed,2); assert.equal(r.state.races[0].horses[0].tenRank,2);
assert.equal(input.races[0].horses[0].tenRank,8); // Pure, no live mutation
assert.equal(r.state.races[0].horses[0].userMark,'◎');
assert.equal(r.state.races[0].horses[0].trainingScore,66);
assert.equal(r.state.races[0].horses[1].tenRank,4); // Missing does not erase
assert.equal(merge(r.state,feed,now).changed,0); // Idempotence
r.state.races[0].horses[0].tenRank=9;
assert.equal(merge(r.state,feed,now).state.races[0].horses[0].tenRank,9); // Manual edit remains
for (const [patch,issue] of [
  [{date:'2025-10-25'},'date'],
  [{v3DateLabel:'10/24(土)'},'date'],
  [{track:'東京'},'race'],
  [{raceNo:2},'race'],
  [{horses:[{number:1,name:'違う馬'}]},'roster'],
  [{horses:[{number:2,name:'テスト馬'},{number:1,name:'テスト二'}]},'roster']
]) {
  const bad=structuredClone(input); Object.assign(bad.races[0],patch);
  const result=merge(bad,feed,now);
  assert.equal(result.changed,0);
  assert.equal(result.raceReports[0].issue,issue);
  assert.deepEqual(result.state,bad);
}
assert.equal(r.raceReports[0].issue,null);
assert.equal(merge(input,feed,now+400*86400000).changed,0);
assert.equal(merge({races:[]},feed,now).changed,0);
const duplicate=merge({races:[...input.races,...input.races]},feed,now);
assert.equal(duplicate.changed,0);
assert.equal(duplicate.raceReports[0].issue,'duplicate');
for (const patch of [{tenRank:0},{agariRank:19},{tenPast1f:'124'},{tenRank:2.5}]) {
 const bad=structuredClone(feed); Object.assign(bad.races[0].horses[0],patch); assert.throws(()=>merge(input,bad,now));
}
const newer=structuredClone(feed); newer.races[0].revision=2; newer.races[0].horses[0].tenRank=3;
assert.equal(merge(r.state,newer,now).state.races[0].horses[0].tenRank,3);
const withP=structuredClone(feed);withP.races[0].revision=3;
withP.races[0].horses[0].tenPattern=15;
withP.races[0].horses[1].tenPattern=0;
const pResult=merge(r.state,withP,now);
assert.equal(pResult.state.races[0].horses[0].tenPattern,15);
assert.equal(pResult.state.races[0].horses[1].tenPattern,0);
const missingP=structuredClone(feed);missingP.races[0].revision=4;
assert.equal(merge(pResult.state,missingP,now).state.races[0].horses[0].tenPattern,15);
for(const invalid of [-1,14,51,'15',1.5]){const bad=structuredClone(withP);bad.races[0].horses[0].tenPattern=invalid;assert.throws(()=>merge(input,bad,now));}
// From 2026-11-21 15:15 JST onward, new packets declare ten-P capture completeness.
const future=structuredClone(feed);
future.races[0].observedAt='2026-11-22T01:00:00Z';
assert.throws(()=>merge(input,future,now),/テンP確認状態/);
future.races[0].tenPatternChecked=true;
assert.throws(()=>merge(input,future,now),/テンP値/);
future.races[0].horses[0].tenPattern=15;
future.races[0].horses[1].tenPattern=null;
const futureResult=merge(input,future,now);
assert.equal(futureResult.patternReports[0].present,1);
assert.equal(futureResult.patternReports[0].total,2);
assert.equal(futureResult.state.races[0].horses[0].tenPattern,15);
assert.equal(futureResult.state.races[0].horses[1].tenPattern,undefined);
future.races[0].tenPatternChecked=false;
assert.throws(()=>merge(input,future,now),/未確認/);
delete future.races[0].horses[0].tenPattern;
assert.equal(merge(input,future,now).patternReports[0].checked,false);
assert.throws(()=>merge(input,{...feed,races:[packet,packet]},now));
console.log('PASS: merge, identity/date/roster guards, missing values, replay/manual edits, revisions, tenPattern, invalid data');
