/* MY KEIBA LAB v69 — テンP連動の比較表示と入力（既存v42は変更しない）。 */
(() => {
  'use strict';
  if (window.__MYKEIBA_TEN_PATTERN_V69__) return;
  window.__MYKEIBA_TEN_PATTERN_V69__ = true;
  const core=window.MyKeibaTenPatternCoreV69;
  if(!core) return;
  const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const signed=v=>v==null?'—':(v>=0?'+':'')+v;
  const range=v=>v?signed(v.min)+'〜'+signed(v.max):'算出保留';
  const count=v=>Math.round(v*100)+'%';
  function races(){try{return (typeof state!=='undefined'?state.races:window.state?.races)||[];}catch{return window.state?.races||[];}}
  function currentRace(){
    const id=document.querySelector('#v4DetailBody [data-v4-expand]')?.dataset.v4Expand;
    return id?races().find(r=>(r.horses||[]).some(h=>h.id===id)):null;
  }
  function profile(r){
    // Other legacy modules may replace the main state during initial loading/sync.
    // Restore only the exact matching race and horse from the dedicated ten-P store.
    const persistence=window.MyKeibaTenPatternPersistV70;
    if(persistence){
      try{
        const live=typeof state!=='undefined'?state:window.state;
        persistence.restore(localStorage,r,live,true,persistRaceState);
      }catch(error){console.warn('ten-P restore',error);}
    }
    const old=window.MyKeibaPaceSimV42?.paceProfile?.(r);
    const p=old?core.analyze(r,old):null;if(p){p.ch=chBenchmark(r,p);p.ch33=ch33(r,p);}return p;
  }

  // v76: same-class, exact-distance second-speed benchmark; read-only local DB.
  let chPack=null,chStatus='読込中',chLoading=false;
  const chNorm=v=>String(v??'').normalize('NFKC').replace(/[\s　]/g,'');
  const chClass=v=>{const s=chNorm(v);if(/障|ジャンプ/i.test(s))return null;
    if(/G3|GIII/i.test(s))return 'G3';if(/G2|GII/i.test(s))return 'G2';if(/G1|GI/i.test(s))return 'G1';
    if(/^コールド(?:ム(?:ーン)?)?(?:S|ステークス)?H?$/.test(s))return 'OP/L';
    if(/^(?:タンザナ(?:イト)?|ギャラク(?:シー)?|コールド(?:ム(?:ーン)?)?)(?:S|ステークス)?H?$/.test(s))return 'OP/L';
    if(/OP|オープン|\(L\)/i.test(s))return 'OP/L';return ['3勝','2勝','1勝','未勝利','新馬'].find(c=>s.includes(c))||null;};
  const chVenue=v=>({東:'東京',新:'新潟',京:'京都',阪:'阪神',中:'中山',小:'小倉',札:'札幌',函:'函館',名:'中京',福:'福島'})[v]||v;
  function chDay(v){const s=String(v??'').normalize('NFKC');const m=s.match(/(20\d\d)[年/.-](\d{1,2})[月/.-](\d{1,2})/);if(m)return m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');const d=s.match(/^(20\d{6}|\d{6})$/);if(d){const a=d[0].length===6?'20'+d[0]:d[0];return a.slice(0,4)+'-'+a.slice(4,6)+'-'+a.slice(6);}return null;}
  function chLoad(){if(chLoading)return;chLoading=true;try{
    const q=indexedDB.open('CHARANIZE_DB_LAB_PRIVATE_V1',1);
    q.onupgradeneeded=()=>{try{q.transaction.abort();}catch(_){}};
    q.onerror=()=>{chLoading=false;chStatus='端末DB未取得';schedule(100);};
    q.onsuccess=()=>{const db=q.result;try{const g=db.transaction('settings','readonly').objectStore('settings').get('private-pack');
      g.onsuccess=()=>{chPack=g.result?.horses?g.result:null;chStatus=chPack?'取得済':'端末DB未登録';chLoading=false;db.close();schedule(100);};
      g.onerror=()=>{chLoading=false;chStatus='読込失敗';db.close();schedule(100);};
    }catch(_){chLoading=false;chStatus='端末DB未登録';db.close();schedule(100);}};
  }catch(_){chLoading=false;chStatus='DB読込不可';}}
  const chCache=new Map();
  function chBenchmark(r,p){
    const sf=String(r.v3Course||'').normalize('NFKC').trim()[0], dist=core.distanceOf(r);
    let day=chDay(r.date)||chDay(r.raceDate)||chDay(r.v3DateLabel), cls=chClass(r.raceName);
    const md=String(r.v3DateLabel||'').normalize('NFKC').match(/^(\d{1,2})\/(\d{1,2})/);
    const no=v=>Number(String(v??'').normalize('NFKC').replace(/R$/i,''));
    const cards=Object.entries(chPack?.races||{}).filter(([k,c])=>{
      const [d,t,n]=k.split('|');
      if(chVenue(t)!==chVenue(r.track)||no(n)!==no(r.raceNo))return false;
      if(day?d!==day:!md||d.slice(5)!==md[1].padStart(2,'0')+'-'+md[2].padStart(2,'0'))return false;
      if(!Array.isArray(c)||c[1]!==sf||Number(c[2])!==dist)return false;
      const names=new Set((r.horses||[]).map(h=>chNorm(h.name)));
      const runners=Array.isArray(c[3])?c[3]:[];
      const matched=runners.filter(x=>Array.isArray(x)&&names.has(chNorm(x[1]))).length;
      return day||matched>=Math.max(2,Math.ceil(names.size*.8));
    });
    if(cards.length===1){day=day||cards[0][0].split('|')[0];cls=cls||chClass(cards[0][1][0]);}
    // A named stakes race may omit class in the main newspaper title.
    if(day&&!cls&&cards.length===1)cls=chClass(cards[0][1][0]);
    if(!chPack||!day||!cls||!['芝','ダ'].includes(sf)||!dist)return {reason:!chPack?chStatus:[!day?'開催日':null,!cls?'クラス':null,!['芝','ダ'].includes(sf)||!dist?'距離・芝ダ':null].filter(Boolean).join('・')+'未確定（照合カード '+cards.length+'件）'};
    const key=[day,sf,dist,cls].join('|');let b=chCache.get(key);
    if(!b){const vals=[],seen=new Set();for(const [name,h] of Object.entries(chPack.horses)){
      for(const z of h?.[2]||[]){if(!z[0]||z[0]>=day||z[3]!==sf||Number(z[4])!==dist||!Number.isFinite(z[9]?.[1]))continue;
        let c=chClass(z[10]);if(!c){const ls=chPack.lapRuns?.byHorse?.[name]||[];const m=ls.filter(x=>x[0]===z[0]&&chVenue(x[1])===chVenue(z[1])&&x[2]===sf&&Number(x[3])===dist);if(m.length===1)c=chClass(m[0][10])||chClass(m[0][7]);}
        if(!c){const x=chPack.races?.[[z[0],chVenue(z[1]),z[2]].join('|')];c=chClass(Array.isArray(x)?x[0]:x?.name||x?.race_name||x?.class_name);}
        if(c!==cls)continue;const id=[name,z[0],chVenue(z[1]),z[2],sf,dist].join('|');if(seen.has(id))continue;seen.add(id);vals.push(z[9][1]);
      }}const n=vals.length,mu=n?vals.reduce((a,x)=>a+x,0)/n:0,sd=n?Math.sqrt(vals.reduce((a,x)=>a+(x-mu)**2,0)/n):0;b={n,mu,sd};chCache.set(key,b);}
    if(b.n<20||b.sd<.001)return {reason:'同距離先指数標本不足 '+b.n+'走',n:b.n};
    const candidates=p.horses.filter(x=>x.p===15||x.p===30);
    const rows=candidates.map(x=>{const h=chPack.horses[x.h.name]||chPack.horses[chNorm(x.h.name)];const rr=(h?.[2]||[]).filter(z=>z[0]&&z[0]<day).slice().sort((a,b)=>b[0].localeCompare(a[0])).slice(0,5);
      const v=rr.map((z,i)=>({v:z[9]?.[1],w:5-i,sf:z[3]})).filter(z=>z.sf===sf&&Number.isFinite(z.v));const raw=v.length?v.reduce((a,z)=>a+z.v*z.w,0)/v.reduce((a,z)=>a+z.w,0):null;
      return {name:x.h.number+' '+x.h.name,score:raw===null?null:50+10*(raw-b.mu)/b.sd,n:v.length};});
    const ok=rows.filter(x=>Number.isFinite(x.score));const coverage=rows.length?ok.length/rows.length:0;const partial=coverage<.8&&coverage>=.75&&ok.length>=3;if(!p.ready||!rows.length||(coverage<.8&&!partial))return {reason:'テンPまたは候補指数不足 '+ok.length+'/'+rows.length,n:b.n,rows};
    const mean=ok.reduce((a,x)=>a+x.score,0)/ok.length;
    return {mean,n:b.n,rows,partial,known:ok.length,total:rows.length,level:mean>=56?'高':mean>50?'やや高':mean>=44?'中':'低'};
  }

  // v77 exploratory reference, not a fitted or validated regression.
  // Base = newspaper average only; avoid double-counting v75 density/competition.
  function ch33(r,p){
    const c=p.ch, raw=r.v3Avg33;
    const base=raw===null||raw===undefined||String(raw).trim()===''?null:Number(raw);
    if(!Number.isFinite(base))return {reason:'新聞平均33未確認'};
    if(!Number.isFinite(c?.mean))return {base,reason:'同級先偏差値算出保留：'+(c?.reason||'資料不足')};
    if(!Number.isFinite(p.intervalWeight))return {base,reason:'距離・芝ダ未確認'};
    const coverage=c.known/c.total;
    const reliability=coverage*(c.n<30?.5:c.n<50?.75:1);
    const weight=p.intervalWeight;
    const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
    // Same-class mean 50 is the neutral reference. 0.06 sec/point, cap +/-0.8 sec.
    // Distance attenuation is inherited as an unvalidated v75 hypothesis.
    const shift=clamp((50-c.mean)*.06,-.8,.8)*weight*reliability;
    const center=base+shift;
    const half=.5+(1-weight)*.35+(1-reliability)*.4;
    const round=x=>Math.round(x*10)/10;
    return {base,center:round(center),shift:round(shift),weight,reliability,
      min:Math.floor((center-half)*10+1e-9)/10,max:Math.ceil((center+half)*10-1e-9)/10,
      reason:'新聞平均33を基準／先偏差値50との差×0.06秒（±0.8秒上限）×距離反映率×指数取得率・標本補正。仮係数・未検証。枠競合・逃げ意思・中盤は別判定。'};
  }
  function ch33text(v){return Number.isFinite(v?.center)?range(v)+'（中心 '+signed(v.center)+'／新聞平均 '+signed(v.base)+'／補正 '+signed(v.shift)+'秒）':'算出保留：'+(v?.reason||'資料不足')+(Number.isFinite(v?.base)?'／新聞平均 '+signed(v.base):'');}

  function chText(c){const missing=(c.rows||[]).filter(x=>!Number.isFinite(x.score)).map(x=>x.name);return (c.mean==null?'算出保留：'+c.reason:'先偏差値平均 '+c.mean.toFixed(1)+'／'+c.known+'/'+c.total+'頭／同距離標本 '+c.n+'走／性能水準 '+c.level+'（暫定境界）'+(c.partial?'／参考値（取得率75%以上・3頭以上）':''))+(missing.length?'／指数未取得：'+missing.join('、'):'');}

  function desc(p){
    if(!p.ready) return 'テンP取得率60%未満。初動・33区間とも保留。旧方式は比較用。';
    return '初速・二の足は順位差による仮分類。芝ダ別の枠競合を反映し距離別に33への影響を減衰。砂被り適性・実通過順・中盤の緩みは別途確認。';
  }
  function options(p){
    return [['','未確認'],['15','P15'],['30','P30'],['50','P50'],['0','非該当（表示なし）']]
      .map(([v,name])=>'<option value="'+v+'"'+(p!==null&&String(p)===v?' selected':'')+'>'+name+'</option>').join('');
  }
  function savedNote(){
    const api=window.MyKeibaTenPatternPersistV70,r=currentRace();
    if(!api||!r)return '保存状態：専用バックアップを確認できません';
    try{
      const count=Object.keys(api.take(localStorage,r)).length;
      return count ? 'テンP専用バックアップ：'+count+'頭分を保存済み（再読込時に復元）'
        : 'テンP専用バックアップ：手入力なし（新規の選択から保存）';
    }catch{return 'テンP専用バックアップを確認できません';}
  }
  const syncBackups=()=>window.MyKeibaSmartrcBackup?.getSnapshots()||[];
  function recoveryButton(){
    const api=window.MyKeibaTenPatternPersistV70,r=currentRace();
    if(!api||!r)return '';
    try{
      const count=api.backupPreview(localStorage,r,syncBackups()).length;
      if(!count)return '';
      return '<button type="button" class="v70-recover" data-v70-recover="1">以前の同期バックアップからテンPを復元（'+count+'頭）</button>';
    }catch{return '';}
  }
  function item(x){
    const name=(x.h.number||'—')+' '+x.h.name;
    return '<label class="v69-item"><span><strong>'+esc(name)+'</strong><small>旧位置 '+esc(x.legacyPosition||'不明')+' ／ '+esc(x.kind)+'</small></span>'+
      '<select data-v69-horse="'+esc(x.h.id)+'" aria-label="'+esc(name)+' のテンP">'+options(x.p)+'</select></label>';
  }
  function card(p){
    const rivals=p.strong.map(x=>(x.h.number||'—')+' '+x.h.name).join(' / ')||'該当なし';
    const alerts=p.horses.filter(x=>x.needsReview).map(x=>(x.h.number||'—')+' '+x.h.name).join(' / ')||'なし';
    return '<div class="v69-title"><div><small>PACE SIM / TEN PATTERN</small><strong>テンP連動・展開シミュレーション <em>v77 CHARANIZE連動試験版</em></strong></div></div>'+
      '<div class="v69-cols"><div><small>旧方式の先行圧</small><b>'+esc(p.legacyPressure)+'</b></div><div><small>旧v75初動先行圧（比較）</small><b>'+esc(p.adjustedPressure??p.pressure)+'</b></div></div>'+
      '<div class="v76-benchmark"><div class="v76-heading">v76 先行性能水準（P15/P30・同級同距離）</div>'+
      '<div class="v76-metrics"><div><small>性能水準'+(p.ch.partial?'（参考）':'')+'</small><strong>'+esc(p.ch.mean==null?'保留':p.ch.level)+'</strong></div><div><small>先偏差値平均</small><strong>'+esc(p.ch.mean==null?'—':p.ch.mean.toFixed(1))+'</strong></div></div>'+
      '<div class="v76-detail">'+esc(p.ch.mean==null?p.ch.reason:p.ch.known+'/'+p.ch.total+'頭 ／ 同距離標本 '+p.ch.n+'走'+(p.ch.partial?' ／ 取得率75%以上・3頭以上の参考値':''))+'</div>'+
      ((p.ch.rows||[]).some(x=>!Number.isFinite(x.score))?'<div class="v76-detail">指数未取得：'+esc(p.ch.rows.filter(x=>!Number.isFinite(x.score)).map(x=>x.name).join('、'))+'</div>':'')+
      '<div class="v76-detail">暫定境界。競合の強さとは別。</div></div>'+
      '<div class="v76-benchmark"><div class="v76-heading">v77 CHARANIZE連動・参考33（試験）</div>'+
      '<div class="v76-metrics"><div><small>新聞平均33</small><strong>'+esc(Number.isFinite(p.ch33.base)?signed(p.ch33.base):'—')+'</strong></div><div><small>補正後33（中心）</small><strong>'+esc(Number.isFinite(p.ch33.center)?signed(p.ch33.center):'—')+'</strong><small class="v77-shift">'+esc(Number.isFinite(p.ch33.shift)?'（補正 '+signed(p.ch33.shift)+'秒）':'（補正保留）')+'</small></div></div>'+
      '<div class="v76-metrics" style="grid-template-columns:1fr"><div><small>v77参考33レンジ</small><strong>'+esc(Number.isFinite(p.ch33.center)?range(p.ch33):'算出保留')+'</strong></div></div>'+
      '<div class="v76-detail">'+esc(Number.isFinite(p.ch33.center)?'中心 '+signed(p.ch33.center)+' ／ 距離反映 '+count(p.ch33.weight)+' ／ 資料補正 '+count(p.ch33.reliability):p.ch33.reason)+'</div>'+
      '<div class="v76-detail">'+esc(Number.isFinite(p.ch33.center)?p.ch33.reason:'v75は比較用として維持。')+'</div></div>'+
      '<div class="v69-count">テンP確認 '+p.knownCount+'/'+p.total+'頭（'+count(p.coverage)+'） ／ P15：'+p.p15+'頭・P30：'+p.p30+'頭・P50：'+p.p50+'頭・非該当：'+p.none+'頭</div>'+
      '<div class="v69-cols"><div><small>33区間先行圧（独立仮説）</small><b>'+esc(p.intervalPressure)+'</b></div><div><small>33区間開始</small><b>'+esc(p.intervalStartLabel||'未確認')+'</b></div></div>'+
      '<div class="v69-range"><div>旧方式の本線33（比較）：<b>'+esc(range(p.legacyMain))+'</b></div><div>従来テンP参考33（比較）：<b>'+esc(range(p.initialReference33))+'</b></div><div>距離・枠補正33参考帯：<b>'+esc(range(p.reference33))+'</b></div><div>'+esc(p.intervalReason)+'</div></div>'+
      '<div class="v69-cols"><div><small>枠競合度（'+esc(p.surface||'芝ダ未確認')+'）</small><b>'+esc(p.competition?.level||'保留')+'</b></div><div><small>33への初動反映率（仮）</small><b>'+esc(p.intervalWeight==null?'保留':count(p.intervalWeight))+'</b></div></div>'+
      '<p class="v69-lines">テンPのみ '+esc(p.pressure)+' → 枠補正後 '+esc(p.adjustedPressure)+' ／ 競合点 '+esc(p.competition?.points??'—')+'（上限3・重複抑制）</p>'+
      '<details><summary>先行タイプ・枠競合の内訳</summary><p>過去1F順位／前走1F順位／テンT順位。欠損は—。実通過順・砂被り適性は未確認。</p>'+
      '<div class="v69-list">'+p.horses.map(x=>'<div class="v69-item"><span><strong>'+esc((x.h.number||'—')+' '+x.h.name)+'</strong><small>'+esc(x.type)+' ／ '+esc([x.pastRank??'—',x.prevRank??'—',x.tRank??'—'].join('/'))+' ／ T '+esc(x.tenTime??'—')+'</small></span></div>').join('')+'</div>'+
      '<p><b>競合候補（上位6組）：</b></p>'+((p.competition?.pairs||[]).slice(0,6).map(x=>'<p class="v69-lines">'+esc(x.a.h.number+' '+x.a.h.name+' × '+x.b.h.number+' '+x.b.h.name+'：'+x.points+'点／'+x.reason)+'</p>').join('')||'<p>確認できる競合なし（欠損に注意）</p>')+'</details>'+
      '<p class="v69-note">'+esc(desc(p))+'</p>'+
      '<p class="v69-lines"><b>先行力上位候補：</b>'+esc(rivals)+'</p>'+
      (alerts!=='なし'?'<p class="v69-alert">脚質メモとテンPの照合が必要：'+esc(alerts)+'</p>':'')+
      '<details class="v69-input"><summary>各馬のテンPを入力・確認する（未取得の馬は未確認）</summary>'+
      '<p>smartrcの「テンP」欄をそのまま選択。空欄を画面で確認した場合だけ「非該当」を選択してください。入力はこの端末のレースデータに保存されます。</p>'+
      '<div class="v69-list">'+p.horses.map(item).join('')+'</div>'+
      '<p class="v70-saved">'+savedNote()+'</p>'+
      recoveryButton()+'</details>';
  }
  function decorate(){
    const r=currentRace();
    if(!r) return;
    if(!window.MyKeibaPaceSimV42){
      let script=[...document.scripts].find(x=>/pace-sim-v42\.js/.test(x.src||''));
      if(!script){
        script=document.createElement('script');
        script.src='./pace-sim-v42.js';
        script.async=true;
        document.head.appendChild(script);
      }
      if(!script.dataset.v69Wake){
        script.dataset.v69Wake='1';
        script.addEventListener('load',()=>schedule(600),{once:true});
      }
      return;
    }
    const pace=document.querySelector('#v42PaceSim');
    if(!pace)return;
    const p=profile(r);if(!p)return;
    let el=document.querySelector('#v69TenPattern');
    if(!el){
      el=document.createElement('section');el.id='v69TenPattern';
      el.className='v69-card';pace.insertAdjacentElement('afterend',el);
    }
    el.innerHTML=card(p);
  }
  function consultSection(r){
    const p=profile(r);
    if(!p)return '';
    const front=p.strong.map(x=>(x.h.number||'—')+' '+x.h.name+'（P'+x.p+'）');
    const changed=p.horses.filter(x=>x.p!==null&&['逃げ候補','先行'].includes(x.legacyPosition)&&x.score<.48)
      .map(x=>(x.h.number||'—')+' '+x.h.name+'（'+(x.p===0?'非該当':'P'+x.p)+'、旧位置'+x.legacyPosition+'）');
    return [
      '■テンP連動・展開シミュレーション v77（試験版）',
      '同級同距離・P15/P30先行性能：'+chText(p.ch),
      'v77 CHARANIZE参考33：'+ch33text(p.ch33),
      'v77根拠：'+p.ch33.reason,
      '候補別：'+(p.ch.rows||[]).map(x=>x.name+' '+(x.score==null?'—':x.score.toFixed(1))+'（'+x.n+'走）').join('／'),
      'テンP確認：'+p.knownCount+'/'+p.total+'頭、P15 '+p.p15+'頭 / P30 '+p.p30+'頭 / P50 '+p.p50+'頭 / 非該当 '+p.none+'頭 / 未確認 '+(p.total-p.knownCount)+'頭',
      '先行圧比較：旧 '+p.legacyPressure+'／テンP '+p.pressure+'／枠補正 '+p.adjustedPressure+'／競合 '+p.competition.level+' '+p.competition.points+'点／距離反映 '+(p.intervalWeight==null?'保留':count(p.intervalWeight)),
      '33比較：旧本線 '+range(p.legacyMain)+'／従来テンP参考 '+range(p.initialReference33)+'／独立33参考 '+range(p.reference33),
      '33区間先行圧：'+p.intervalPressure+'／開始 '+(p.intervalStart==null?'未確認':p.intervalStart+'F目')+'／'+p.intervalReason,
      '【全出走馬テンP・実際の判断に使う素材（全馬）】',
      '馬番|馬名|テンP|テン順位|旧方式の想定位置|テンP＋テン順の仮分類|初速タイプ|過去1F順位|前走1F順位|T実数',
      ...p.horses.map(x=>[
        x.h.number||'—',
        x.h.name,
        x.p===null?'未確認':x.p===0?'非該当':'P'+x.p,
        x.h.tenRank??'未確認',
        x.legacyPosition||'不明',
        x.kind,x.type,x.pastRank??'—',x.prevRank??'—',x.tenTime??'—'
      ].map(v=>String(v??'—').replace(/[\r\n|]+/g,' / ')).join('|')),
      '先行力上位候補：'+(front.join(' / ')||'なし'),
      '旧方式で先行扱いだがテンP先行根拠の弱い馬：'+(changed.join(' / ')||'なし'),
      '脚質メモと不一致：'+(p.horses.filter(x=>x.needsReview).map(x=>(x.h.number||'—')+' '+x.h.name).join(' / ')||'なし'),
      '※'+desc(p),
      '※テンPは過去の相対的先行力であり実通過順や逃げの意思とは異なる。実通過順・枠・距離替わりで初動先行圧を再確認。33区間の先行圧・緩み・途中進出は独立して予測する。',
      '※P15/P30/P50＝smartrcの先行力パターン、非該当＝P列空欄を確認済み、未確認＝未取得または確認不可。P非該当を後方脚質と決めつけない。',
      '※全馬のテンPと実通過順の矛盾、P15でも控える馬、P非該当でも前に行ける馬を個別に記述。新方式の先行圧や参考33をそのまま採用せず、隊列の形成・緩み・途中進出・再加速から独立してMAIN/FAST/SLOWを予測。'
    ].join('\n');
  }
  let timer=0;
  function schedule(ms=200){clearTimeout(timer);timer=setTimeout(()=>{try{decorate();}catch(e){console.warn('ten pattern simulation',e);}},ms);}
  document.addEventListener('change',async e=>{
    const sel=e.target?.closest?.('select[data-v69-horse]');
    if(!sel)return;
    const r=currentRace();
    const h=r?.horses?.find(x=>x.id===sel.dataset.v69Horse);
    if(!h)return;
    const api=window.MyKeibaTenPatternPersistV70;
    const before=h.tenPattern;
    const target=sel.value===''?null:Number(sel.value);
    let sidecarSaved=false;
    try{
      if(!api)throw Error('テンP専用保存モジュールを読み込めません');
      api.record(localStorage,r,h,target);
      sidecarSaved=true;
      if(target===null)delete h.tenPattern;
      else h.tenPattern=target;
      const live=typeof state!=='undefined'?state:window.state;
      await persistRaceState(live);
      const parsed=window.MyKeibaRaceStore.read();
      const savedRace=parsed?.races?.find(x=>x.id===r.id);
      const savedHorse=savedRace?.horses?.find(x=>x.id===h.id);
      if(target===null? savedHorse?.tenPattern!=null : savedHorse?.tenPattern!==target){
        throw Error('保存したテンPの読み戻しに失敗');
      }
      const wasOpen=document.querySelector('#v69TenPattern .v69-input')?.open;
      decorate();
      const now=document.querySelector('#v69TenPattern .v69-input');
      if(now)now.open=wasOpen;
    }catch(error){
      if(!sidecarSaved){
        if(before===undefined)delete h.tenPattern;else h.tenPattern=before;
      }
      console.warn('ten-P save',error);
      alert(sidecarSaved
        ? 'メインの保存でエラーが発生しました。テンP専用バックアップには保存されています。空き容量をご確認ください。'
        : 'テンPを保存できませんでした。端末の保存領域を確認してください。');
      schedule(40);
    }
  });
  document.addEventListener('click',async e=>{
    const recover=e.target?.closest?.('[data-v70-recover]');
    if(recover){
      const r=currentRace(),api=window.MyKeibaTenPatternPersistV70;
      if(!api||!r)return;
      const preview=api.backupPreview(localStorage,r,syncBackups());
      if(!preview.length)return;
      if(!confirm('以前の同期バックアップから、同じレース・同じ馬のテンP '+preview.length+'頭分を復元しますか？'))return;
      try{
        const live=typeof state!=='undefined'?state:window.state;
        let pending;
        const n=api.restoreBackup(localStorage,r,live,syncBackups(),snapshot=>{pending=persistRaceState(snapshot);});
        await pending;
        decorate();
        alert('以前のバックアップからテンPを'+n+'頭分復元しました。');
      }catch(error){alert('復元できませんでした：'+error.message);}
      return;
    }
    if(e.target?.closest?.('.v4-race-card,[data-v4-race],[data-v4-expand]')){schedule(180);setTimeout(()=>schedule(100),450);}
  },true);
  ['pageshow','mykeiba:resume','mykeiba:modules-ready','mykeiba:smartrc-synced','mykeiba:smartrc-backup-ready'].forEach(name=>window.addEventListener(name,()=>schedule(200)));
  const css=document.createElement('style');
  css.textContent='.v69-card{margin:10px 0 15px;padding:13px;border:1px solid #bcd7c7;border-radius:16px;background:#fff}.v69-title small{display:block;font-size:9px;color:#367253;letter-spacing:.1em}.v69-title strong{display:block;font-size:14px;color:#174e33}.v69-title em{font-size:9px;font-style:normal;color:#607b6b}.v69-cols{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:10px}.v69-cols>div{background:#edf6f0;padding:8px;border-radius:10px}.v69-cols small{display:block;font-size:10px;color:#6a8272}.v69-cols b{display:block;font-size:16px;color:#235d3b}.v69-count,.v69-note,.v69-lines,.v69-alert{font-size:11px;line-height:1.55;margin:8px 0}.v69-note{color:#65796a}.v69-alert{color:#94533e}.v69-range{padding:8px 9px;background:#f8f6f1;border-radius:10px;font-size:11px;line-height:1.65}.v69-range b{color:#244e35}.v69-input>summary{font-size:12px;font-weight:900;color:#235940;cursor:pointer;padding:9px 0}.v69-input>p{font-size:10px;color:#697b70}.v69-list{display:grid;gap:5px;margin-top:7px}.v69-item{display:flex;justify-content:space-between;align-items:center;gap:9px;padding:7px;border-bottom:1px solid #e7efea}.v69-item span{min-width:0}.v69-item strong{display:block;font-size:11px}.v69-item small{font-size:10px;color:#728577}.v69-item select{width:138px;max-width:45%;min-height:40px;font-size:12px;background:#fff;color:#234a36;border:1px solid #cadbd0;border-radius:7px;padding:3px}';
  css.textContent += '.v70-saved{color:#286646!important;font-size:11px!important;margin:10px 0!important}.v70-recover{border:1px solid #4b9473;border-radius:9px;color:#195a3a;background:#eaf7ef;padding:10px 12px;font-size:12px;font-weight:800;min-height:44px}';
  css.textContent += '.v76-benchmark{margin-top:10px;padding:12px;background:#edf6f0;border:1px solid #bcd7c7;border-radius:12px}.v76-heading{font-size:13px;font-weight:800;color:#235d3b;line-height:1.5}.v76-metrics{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}.v76-metrics>div{min-width:0;padding:8px;background:#fff;border-radius:9px}.v76-metrics small{display:block;font-size:11px;color:#526e5e}.v76-metrics strong{display:block;font-size:26px;line-height:1.35;color:#235d3b;font-weight:800;font-variant-numeric:tabular-nums}.v76-detail{font-size:11px;line-height:1.6;color:#405b4b;overflow-wrap:anywhere}';
  css.textContent += '.v77-shift{font-size:12px!important;line-height:1.5;font-weight:600}';
  document.head.appendChild(css);
  window.MyKeibaTenPatternV69={profile,consultSection,decorate};
  window.addEventListener('focus',()=>{chCache.clear();chLoad();});
  chLoad();schedule(700);
})();
