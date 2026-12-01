/* MY KEIBA LAB v69 — テンPを使う初動先行圧の試算（純粋関数）。
 * P15/P30/P50 は「近走のテン3F順位の距離別パターン」であり、実通過順ではない。
 * P未確認・P非該当(0)を区別し、取得率が低い場合は33を試算しない。
 */
(function(root){
  'use strict';
  const valid = new Set([0,15,30,50]);
  function pattern(v){
    if(v===null || v===undefined || v==='') return null;
    const n=typeof v==='number'?v:Number(v);
    return valid.has(n)?n:null;
  }
  function rankSignal(x,n){
    const rank=Number(x.tenRank ?? x.speedRank);
    if(!Number.isFinite(rank)||rank<1) return .4;
    if(rank<=2) return 1;
    if(rank<=Math.max(3,Math.ceil(n*.25))) return .8;
    if(rank<=Math.ceil(n*.45)) return .45;
    return .15;
  }
  function score(x,n){
    const p=pattern(x.h?.tenPattern);
    if(p===null) return null;
    const prior=({0:.1,15:.78,30:.60,50:.40})[p];
    let value=prior+.22*rankSignal(x,n);
    const back=['差し','追込'].includes(x.h?.style);
    if(back) value=Math.min(value,.45);
    return Math.round(value*100)/100;
  }
  function band(base,pressure){
    if(!Number.isFinite(base)||!['高','やや高','中','低'].includes(pressure)) return null;
    const m={'高':[-.8,-.3],'やや高':[-.5,-.1],'中':[-.3,.3],'低':[.2,.7]}[pressure];
    return {min:Math.round((base+m[0])*10)/10,max:Math.round((base+m[1])*10)/10};
  }
  // v74: initial speed is not evidence that pressure continues into the last 6F.
  // Style is a memo, not verified passing order. Do not infer a sustained duel from P counts.
  function distanceOf(race){
    const m=String(race.v3Course||'').match(/([0-9]{3,4})\s*(?:m|ｍ|メートル|$)/i);
    return m?Number(m[1]):null;
  }
  function interval(race,legacy,horses,ready,pressure){
    const distance=distanceOf(race);
    const start=distance!==null&&distance>=1200&&distance%200===0?distance/200-5:null;
    const styles=horses.filter(x=>['逃げ','先行','差し','追込'].includes(x.h?.style));
    const leaders=styles.filter(x=>x.h.style==='逃げ');
    const supported=leaders.filter(x=>x.score!==null&&x.score>=.48);
    const styleCoverage=styles.length/Math.max(1,horses.length);
    let result={pressure:'判定保留',reason:'実通過順・逃げ意思・中盤の継続競合が未確認',confidence:'低',distance,start,styleCoverage,leaders,supported};
    if(!ready){result.reason='テンP取得率不足';return result;}
    if(start===null){result.reason='33区間の開始位置が未確認';return result;}
    if(styleCoverage<.6){result.reason='脚質メモ不足。実通過順・逃げ意思の照合が必要';return result;}
    if(start===1&&supported.length>=2&&['高','やや高'].includes(pressure)){
      return {...result,pressure:'やや高',reason:'1200m・脚質メモ上の逃げ候補が複数。初動を含む33区間の速い側仮説（競合継続は未確認）'};
    }
    if(leaders.length===1&&supported.length===1&&legacy.clearLeader&&['低','中'].includes(pressure)){
      return {...result,pressure:'低',reason:'脚質メモ上の単騎候補とテン1F差。隊列早期確定・緩みの仮説（実通過順未確認）'};
    }
    if(start>1){result.reason='初動は33区間外。先行争いの継続・中盤の緩みは実通過順等で別判定';}
    return result;
  }
  // v75 experimental: ranks compare acceleration profiles, not same-run split times.
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const pressureLevels=['低','中','やや高','高'];
  function positive(v){return v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>0?Number(v):null;}
  function rankBy(rows,get){
    const values=rows.map(get).filter(v=>v!==null);
    return rows.map(x=>{const v=get(x);return v===null?null:1+values.filter(y=>y<v).length;});
  }
  function surfaceOf(race){
    const v=String(race.v3Course||'').normalize('NFKC');
    return /芝/.test(v)?'芝':/ダ/.test(v)?'ダート':null;
  }
  function typeProfiles(horses,legacy,n){
    const rows=legacy.horses;
    const pRank=rankBy(rows,x=>positive(x.tenPast??x.h?.tenPast1f));
    const vRank=rankBy(rows,x=>positive(x.tenPrev??x.h?.tenPrev1f));
    const tTimes=rows.map(x=>positive(x.h?.tenTime));
    const rawRanks=rankBy(rows,x=>positive(x.h?.tenTime));
    const pastCoverage=pRank.filter(x=>x!==null).length/n,prevCoverage=vRank.filter(x=>x!==null).length/n;
    const rawCoverage=tTimes.filter(x=>x!==null).length/n;
    const top=Math.max(2,Math.ceil(n*.25)),gap=Math.max(2,Math.ceil(n*.20));
    return horses.map((x,i)=>{
      const past=pastCoverage>=.6?pRank[i]:null,prev=prevCoverage>=.6?vRank[i]:null;
      const official=positive(rows[i].tenRank??x.h?.tenRank);
      const t=official??(rawCoverage>=.9?rawRanks[i]:null);
      const initial=past!==null&&prev!==null?.4*past+.6*prev:prev??past;
      const diff=initial!==null&&t!==null?Math.round((initial-t)*10)/10:null;
      let type='判定保留', confidence='低';
      if(initial!==null&&t!==null){
        confidence=past!==null&&prev!==null&&official!==null?'中':'低';
        if(t<=top&&diff>=gap)type='二の足型';
        else if(initial<=top&&t<=top)type='両立型';
        else if(initial<=top&&diff<=-gap)type='初速型';
        else if(initial<=top)type='初速型';
        else if(t<=top)type='二の足候補';
        else type='その他';
      }else if(initial!==null&&initial<=top)type='初速候補（T未確認）';
      const style=x.h?.style||'';
      const memoFront=['逃げ','先行'].includes(style),memoBack=['差し','追込'].includes(style);
      // P alone is not intent; P50 and unverified memo receive smaller weights.
      let intent=memoFront?1:x.p===15?.9:x.p===30?.75:x.p===50?.5:0;
      if(memoBack)intent*=.35;
      if(x.p===0&&!memoFront)intent=0;
      return {...x,type,typeConfidence:confidence,pastRank:past,prevRank:prev,tRank:t,tenTime:tTimes[i],secondSignal:diff,intent,style};
    });
  }
  function competition(profiles,surface,n){
    const types=['初速型','二の足型','両立型','二の足候補'];
    const candidates=profiles.filter(x=>types.includes(x.type)&&x.intent>0&&Number.isInteger(Number(x.h.number))&&Number(x.h.number)>0).sort((a,b)=>Number(a.h.number)-Number(b.h.number));
    if(!surface)return {pairs:[],points:null,level:'判定保留',candidates};
    const potential=profiles.filter(x=>x.intent>0);
    const classified=potential.filter(x=>types.includes(x.type)||x.type==='その他');
    const typeCoverage=potential.length?classified.length/potential.length:null;
    const pairs=[];
    const family=x=>x.type==='二の足候補'?'二の足型':x.type;
    const matrix={'初速型':{'初速型':1,'二の足型':2,'両立型':2},'二の足型':{'初速型':1,'二の足型':1,'両立型':2},'両立型':{'初速型':1,'二の足型':2,'両立型':2}};
    for(let i=0;i<candidates.length;i++)for(let j=i+1;j<candidates.length;j++){
      const a=candidates[i],b=candidates[j],ai=family(a),bi=family(b);
      let base=surface==='ダート'?2:matrix[ai][bi];
      const reasons=[surface+'・内'+ai+'×外'+bi];
      if(surface==='ダート'&&Number(a.h.number)<=Math.ceil(n/2)){
        reasons.push('内の位置主張・砂被り回避の可能性（個体適性未確認）');
      }
      if(a.style==='逃げ'&&b.style==='逃げ'){base=Math.max(base,2);reasons.push('逃げ脚質メモ同士');}
      // No assumed sand aversion or verified willingness. Low-confidence type reduced.
      let w=Math.min(a.intent,b.intent);
      if(a.typeConfidence==='低'||b.typeConfidence==='低'||a.type==='二の足候補'||b.type==='二の足候補')w*=.7;
      const points=Math.round(base*w*100)/100;
      pairs.push({a,b,base,points,reason:reasons.join('／')});
    }
    pairs.sort((a,b)=>b.points-a.points);
    // Maximum disjoint-pair greedy approximation; no horse counted twice, total capped.
    const used=new Set();let sum=0;
    for(const p of pairs){const a=p.a.h.number,b=p.b.h.number;if(used.has(a)||used.has(b))continue;used.add(a);used.add(b);sum+=p.points;}
    const points=Math.round(Math.min(3,sum)*100)/100;
    return {pairs,points,level:typeCoverage!==null&&typeCoverage<.6?'判定保留（資料不足）':points>=2?'高':points>=1?'やや高':points>0?'中':'低',typeCoverage,candidates};
  }
  function distanceWeight(distance,surface){
    if(!Number.isFinite(distance)||distance<1200||!surface)return null;
    if(distance<=1400)return 1;
    if(distance<=1600)return .75;
    if(distance<=1800)return surface==='芝'?.45:.60;
    if(distance<=2000)return surface==='芝'?.25:.45;
    return surface==='芝'?.15:.35;
  }
  function v75Interval(race,legacy,ready,initial,comp){
    const distance=distanceOf(race),surface=surfaceOf(race),weight=distanceWeight(distance,surface);
    // Odd distance: first fractional segment then full 200m splits; label explicitly.
    const start=distance>=1200?Math.ceil(distance/200)-5:null;
    const startLabel=start===null?'未確認':distance%200===0?start+'F目':start+'区間目（残1200m）';
    let pressure='判定保留',reference=null;
    if(ready&&weight!==null&&pressureLevels.includes(initial)){
      const i=pressureLevels.indexOf(initial);
      pressure=pressureLevels[clamp(Math.round(1+(i-1)*weight),0,3)];
      const b=band(legacy.base,initial);
      if(b){
        const center=legacy.base+((b.min+b.max)/2-legacy.base)*weight;
        const half=Math.max((b.max-b.min)/2,weight===1?.3:weight>=.6?.4:.6);
        reference={min:Math.round((center-half)*10)/10,max:Math.round((center+half)*10)/10};
      }
    }
    const reason=weight===null?'通常33対象外または距離・芝ダ未確認':!ready?'テンP取得率不足':weight===1?'短距離：初動・枠競合を33区間の参考に反映。隊列確定・減速は別途照合': '距離別に初動の影響を減衰。中盤の緩み・途中進出・再加速・減速は未確認。先行差しの有利不利は自動断定しない';
    return {pressure,reference,start,startLabel,weight,reason,surface};
  }
  function analyze(race,legacy){
    if(!race||!legacy||!Array.isArray(legacy.horses)) return null;
    const n=Math.max(1,(race.horses||[]).length);
    const horses=legacy.horses.map(x=>{
      const p=pattern(x.h?.tenPattern), s=score(x,n), back=['差し','追込'].includes(x.h?.style);
      let kind='P未確認';
      if(s!==null){
        if(back&&p!==0) kind='脚質メモと要照合';
        else if(s>=.72) kind='先行力上位';
        else if(s>=.48) kind='先行候補';
        else if(p===0&&rankSignal(x,n)>=.8) kind='テン速い・位置要確認';
        else kind='先行根拠弱め';
      }
      return {h:x.h,p,score:s,kind,legacyPosition:x.position,
        needsReview:back&&p!==null&&p!==0};
    });
    const known=horses.filter(x=>x.p!==null);
    const strong=known.filter(x=>x.score>=.72);
    const possible=known.filter(x=>x.score>=.48&&x.score<.72);
    const effective=strong.length+.5*possible.length;
    const coverage=known.length/n;
    const ready=coverage>=.6;
    let pressure='判定保留';
    if(ready){
      if(strong.length>=3&&effective>=3.5) pressure='高';
      else if(strong.length>=2&&effective>=2.5) pressure='やや高';
      else if(effective<1.5) pressure='低';
      else pressure='中';
    }
    const initialReference33=ready?band(legacy.base,pressure):null;
    const mid=interval(race,legacy,horses,ready,pressure);
    const v74Reference33=band(legacy.base,mid.pressure);
    const types=typeProfiles(horses,legacy,n),surface=surfaceOf(race),comp=competition(types,surface,n);
    const idx=pressureLevels.indexOf(pressure);
    const adjustedPressure=ready&&idx>=0&&comp.points!==null?pressureLevels[Math.min(3,idx+(comp.points>=1.5&&!comp.level.startsWith('判定保留')?1:0))]:pressure;
    const next=v75Interval(race,legacy,ready,adjustedPressure,comp);
    const reference33=next.reference;
    return {horses:types,coverage,knownCount:known.length,total:n,
      p15:known.filter(x=>x.p===15).length,
      p30:known.filter(x=>x.p===30).length,
      p50:known.filter(x=>x.p===50).length,
      none:known.filter(x=>x.p===0).length,
      strong,possible,effective,ready,pressure,
      reference33,initialReference33,v74Reference33,adjustedPressure,competition:comp,surface:next.surface,intervalWeight:next.weight,intervalPressure:next.pressure,intervalReason:next.reason,intervalConfidence:'低（検証仮説）',intervalStart:next.start,intervalStartLabel:next.startLabel,styleCoverage:mid.styleCoverage,leaderCandidates:mid.leaders,legacyPressure:legacy.pressure,
      legacyMain:legacy.mainRange,base:legacy.base};
  }
  const api={pattern,score,band,analyze,interval,distanceOf,distanceWeight,typeProfiles,competition,v75Interval};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.MyKeibaTenPatternCoreV69=api;
})(typeof window==='undefined'?globalThis:window);
