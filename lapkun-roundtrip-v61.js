(function roundtripV61(){
  if(window.__MYKEIBA_ROUNDTRIP_V61__)return;
  window.__MYKEIBA_ROUNDTRIP_V61__=true;
  const BACKUP='my-keiba-lapkun-results-v61',FACTOR_BACKUP='my-keiba-lapkun-factors-v2';
  const norm=v=>String(v||'').normalize('NFKC').replace(/[\s　・･]/g,'').trim();
  const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const num=v=>{if(v==null||String(v).trim()==='')return null;const n=Number(String(v).normalize('NFKC').replace(/[−–]/g,'-'));return Number.isFinite(n)?n:null;};
  const fmt=v=>v==null?'未設定':(v>=0?'+':'')+Math.round(v*10)/10;
  const safe=v=>String(v??'').replace(/[\r\n|]+/g,' / ').slice(0,1000).trim();
  function races(){try{return (typeof state!=='undefined'?state.races:window.state?.races)||[];}catch{return window.state?.races||[];}}
  function currentRace(){const h=document.querySelector('#v4DetailBody [data-v4-expand]')?.dataset.v4Expand;return h?races().find(r=>(r.horses||[]).some(x=>x.id===h)):null;}
  function key(r){return [r.v3DateLabel||r.date||'',r.track,r.raceNo,r.raceName].map(norm).join('|');}
  function load(r){
    const store=window.MyKeibaFactorStore;
    const value=store?.peek(r)||r.v76Factors;
    if(value?.version===2)return value;
    // Read-only emergency fallback, never write the legacy aggregate.
    if(!store?.has(r))try{const saved=JSON.parse(localStorage.getItem(FACTOR_BACKUP)||'{}');if(saved[key(r)]?.version===2)return saved[key(r)];}catch{}
    return loadLegacy(r);
  }
  function loadLegacy(r){
    if(r.v61Roundtrip?.version===1)return r.v61Roundtrip;
    try{const saved=JSON.parse(localStorage.getItem(BACKUP)||'{}');const x=saved[key(r)];return x?.version===1?x:null;}catch{return null;}
  }
  async function store(r,value){
    if(value.version===2){
      if(!window.MyKeibaFactorStore)throw Error('分析保存機能の更新が必要です。画面を再読み込みしてください');
      await window.MyKeibaFactorStore.save(r,value);
      r.v76Factors=value;
      // Dedicated storage is authoritative. Mirror in the race workspace
      // for existing export/archive features, but do not replay stale state.
      try{if(typeof state!=='undefined'&&state.races.includes(r))await persistRaceState(state);}
      catch(e){console.warn('Main state mirror failed; factor result saved in IndexedDB',e);}
      return;
    }
    r.v61Roundtrip=value;
    try{
      const all=JSON.parse(localStorage.getItem(BACKUP)||'{}')||{};
      all[key(r)]=value;localStorage.setItem(BACKUP,JSON.stringify(all));
      if(typeof state!=='undefined')persistRaceState(state);
    }catch(e){console.warn('Roundtrip save failed',e);}
  }
  function dataText(r){
    const detailed=window.MyKeibaLapkunV6?.buildConsultText?.(r);
    if(!detailed)throw Error('全馬データ生成機能が未読込');
    const raw=detailed.split('\n'),a=raw.indexOf('■全馬データ'),b=raw.indexOf('■データ上の事実メモ');
    if(a<0||b<=a)throw Error('全馬データの形式不一致');
    const header=raw[a+1].split('|'),idx=k=>header.indexOf(k);
    const wanted=['馬番','馬名','KTM','調教印','調教採点','前走比','新聞33','DB33主評価','DB分類','復活適合','コア33','DB根拠','テン1F過去','テン1F前走','テン順','上がり順'];
    if(wanted.some(k=>idx(k)<0))throw Error('全馬データの必須項目不足');
    const p=window.MyKeibaTenPatternV69?.profile?.(r);
    const pp=new Map((p?.horses||[]).map(x=>[String(x.h.number),x]));
    const db=window.MyKeibaDbResultBridgeV44?.savedFor?.(r);
    const ds=new Map((db?.horses||[]).map(x=>[norm(x.name),x]));
    const rows=raw.slice(a+2,b).filter(x=>x.trim()).map(line=>{
      const x=line.split('|');if(x.length!==header.length)throw Error('馬別データ列数不一致');
      const t=pp.get(x[idx('馬番')]),d=ds.get(norm(x[idx('馬名')]));
      return [...wanted.map(k=>x[idx(k)]),t?.p==null?'未確認':t.p===0?'非該当':'P'+t.p,t?.legacyPosition||'未確認',t?.type||'未確認',t?.tenTime??'—',d?.abilityCode==='ability'?'能力型':'—'].map(v=>safe(v)||'—').join('|');
    });
    const lines=['【MY KEIBA LAB｜コンパクト相談 v2.0・独立4評価】',
      '従来の詳細分析とv1.9の33予測手順を維持し、結論はv2.0独立4評価。馬DB・CHARANIZE LAB三偏差値・週次指数JSON・M指数（提供時）・回顧DBを照合。欠損は未確認。総合印・A/B・買い目・ペアの選定は行わず、最終判断はユーザー。',
      '開催：'+safe(r.v3DateLabel||r.date||'未設定')+' '+safe(r.track)+' '+safe(r.raceNo)+'R '+safe(r.raceName),
      ...raw.slice(0,a).filter(x=>/^(コース:|平均33ラップ:|レースレベル:|天気:|展開・馬場メモ:)/.test(x)),
      '■全馬データ',
      [...wanted,'テンP','旧想定位置','先行タイプ','テンT実数','DB能力補助'].join('|'),...rows,
      '■データ上の事実メモ',
      'DB33保存：'+(db?'あり':'未確認')+'／出走'+(r.horses||[]).length+'頭'];
    if(p){
      const rg=x=>x?fmt(x.min)+'〜'+fmt(x.max):'保留';
      lines.push('テンP確認 '+p.knownCount+'/'+p.total+'頭（P15 '+p.p15+'・P30 '+p.p30+'・P50 '+p.p50+'・非該当 '+p.none+'・未確認 '+(p.total-p.knownCount)+'）',
        'サイトv75：旧 '+p.legacyPressure+'／テンP '+p.pressure+'／枠補正 '+(p.adjustedPressure||'未確認')+'／競合 '+(p.competition?.points??'—')+'点／33区間 '+(p.intervalPressure||'未確認')+'／距離反映 '+(p.intervalWeight==null?'保留':Math.round(p.intervalWeight*100)+'%'),
        '枠競合候補：'+((p.competition?.pairs||[]).slice(0,4).map(x=>x.a.h.number+' '+x.a.h.name+'×'+x.b.h.number+' '+x.b.h.name+' '+x.points+'点').join('／')||'未確認・該当なし'),
        '参考33：旧 '+rg(p.legacyMain)+'／従来テンP '+rg(p.initialReference33)+'／独立 '+rg(p.reference33)+'（試算・独立予測の参考）');
    }else lines.push('テンP・サイト試算未確認');
    lines.push('オッズ・人気は別途最新実値で確認。','【サイトへ戻す分析結果】','全馬を馬番＋馬名で独立評価。33重視＝◎○▲注または—（DBコア一致のみで決めない。注は本線とは逆の33・展開で浮上）。能力水準＝◎○▲△または—。発揮条件＝◎○▲△または—（展開・位置・馬キャラ等）。WIN5＝★または—、最大3頭、2・3着向きは原則除外。各軸の理由を別々に記述。33適合と能力を混同しない。人気・オッズは確認時のみ。',
      'MYKEIBA_FACTORRESULT_V2',
      'RACE|'+safe(r.track)+'|'+safe(r.raceNo)+'|'+safe(r.raceName),
      'SCENARIO|MAIN|下限|上限|形成根拠（FAST/SLOWも合理的な場合に追加）',
      'HORSE|馬番|正式馬名|33印|能力印|発揮印|WIN5印|33根拠|能力根拠|発揮根拠|勝ち切り根拠（全頭、印なしは—、根拠内に縦線を使わない）',
      'NOTE|未確認事項・分岐など',
      '【結果ブロック終わり】');
    return lines.join('\n');
  }
  function parseFactors(lines,r){
    const start=lines.indexOf('MYKEIBA_FACTORRESULT_V2'),end=lines.indexOf('【結果ブロック終わり】',start+1);
    if(end<0)throw Error('結果ブロックの終端がありません。');
    const allowed=new Map((r.horses||[]).map(h=>[String(Number(h.number))+'|'+norm(h.name),h]));
    const out={version:2,scenarios:[],horses:[],pairs:[],note:'',updatedAt:new Date().toISOString()};
    const m=(v,set)=>{const s=String(v||'').trim().replace(/^[－–−-]$/,'—').replace(/^◯$/,'○');if(!set.includes(s))throw Error('評価印が不正です：'+v);return s;};
    let confirmed=false;
    for(const line of lines.slice(start+1,end)){
      const p=line.split('|'),type=p[0];
      if(type==='RACE'){
        if(confirmed||p.length!==4||norm(p[1])!==norm(r.track)||Number(p[2])!==Number(r.raceNo)||norm(p[3])!==norm(r.raceName))throw Error('開催場・R・レース名が一致しません。');
        confirmed=true;continue;
      }
      if(!confirmed)throw Error('RACE行が必要です。');
      if(type==='SCENARIO'){
        const lo=num(p[2]),hi=num(p[3]);
        if(p.length<5||!['MAIN','FAST','SLOW'].includes(p[1])||out.scenarios.some(s=>s.kind===p[1])||lo==null||hi==null||lo>hi||Math.abs(lo)>30||Math.abs(hi)>30||!safe(p.slice(4).join(' / ')))throw Error('SCENARIOが不正です。');
        out.scenarios.push({kind:p[1],lo,hi,reason:safe(p.slice(4).join(' / '))});
      }else if(type==='HORSE'){
        if(p.length!==11)throw Error('HORSEは11列です：'+(p[2]||''));
        const h=allowed.get(String(Number(p[1]))+'|'+norm(p[2]));
        if(!h||out.horses.some(x=>x.number===String(h.number)))throw Error('馬番・馬名の不一致または重複：'+p[1]+' '+p[2]);
        const marks=[m(p[3],['◎','○','▲','注','—']),m(p[4],['◎','○','▲','△','—']),m(p[5],['◎','○','▲','△','—']),m(p[6],['★','—'])];
        const reasons=p.slice(7).map(safe);if(reasons.some(x=>!x))throw Error('4評価の理由が必要です：'+h.name);
        out.horses.push({number:String(h.number),name:h.name,lapMark:marks[0],abilityMark:marks[1],conditionMark:marks[2],winMark:marks[3],lapReason:reasons[0],abilityReason:reasons[1],conditionReason:reasons[2],winReason:reasons[3]});
      }else if(type==='NOTE'){out.note=safe(p.slice(1).join(' / '));}
      else throw Error('未対応の行：'+type);
    }
    if(!confirmed||!out.scenarios.some(s=>s.kind==='MAIN'))throw Error('RACE・本線33が必要です。');
    if(out.horses.length!==allowed.size||allowed.size!==(r.horses||[]).length||!allowed.size)throw Error('全出走馬の評価が必要です：'+out.horses.length+'/'+(r.horses||[]).length+'頭');
    if(out.horses.filter(h=>h.winMark==='★').length>3)throw Error('WIN5勝ち切り印は最大3頭です。');
    out.horses.sort((a,b)=>Number(a.number)-Number(b.number));return out;
  }
  function parse(text,r){
    const lines=String(text||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(lines.includes('MYKEIBA_FACTORRESULT_V2'))return parseFactors(lines,r);
    const start=lines.indexOf('MYKEIBA_PAIRRESULT_V1');
    if(start<0)throw Error('MYKEIBA_PAIRRESULT_V1 の行が見つかりません。');
    const body=lines.slice(start+1);
    const allowed=new Map((r.horses||[]).map(h=>[norm(h.name),h]));
    const result={version:1,scenarios:[],horses:[],pairs:[],note:'',updatedAt:new Date().toISOString()};
    let confirmed=false;
    for(const line of body){
      if(line==='【結果ブロック終わり】'||/^※/.test(line))break;
      if(!/^(RACE|SCENARIO|HORSE|PAIR|NOTE)\|/.test(line))break;
      const col=line.split('|'),type=col[0];
      if(type==='RACE'){
        if(col.length<4||norm(col[1])!==norm(r.track)||String(Number(col[2]))!==String(Number(r.raceNo))||norm(col[3])!==norm(r.raceName)){
          throw Error('レース名・開催場・Rが現在開いているレースと一致しません。');
        }
        confirmed=true;
      }else if(type==='SCENARIO'){
        if(!confirmed)throw Error('RACE行を先頭に入れてください。');
        if(!['MAIN','FAST','SLOW'].includes(col[1])||col.length<5)throw Error('SCENARIO行の形式が正しくありません。');
        const lo=num(col[2]),hi=num(col[3]);if(lo==null||hi==null||lo>hi||Math.abs(lo)>30||Math.abs(hi)>30)throw Error('SCENARIOの33範囲が不正です。');
        if(result.scenarios.some(x=>x.kind===col[1]))throw Error(`SCENARIO ${col[1]} が重複しています。`);
        result.scenarios.push({kind:col[1],lo,hi,reason:safe(col.slice(4).join(' / '))});
      }else if(type==='HORSE'){
        if(col.length<6||!['A','B','X'].includes(col[3]))throw Error('HORSE行の区分はA・B・Xのいずれかにしてください。');
        const h=allowed.get(norm(col[2]));
        if(!h||String(h.number||'')!==String(col[1]))throw Error(`HORSE照合失敗：${col[1]} ${col[2]}`);
        if(result.horses.some(x=>norm(x.name)===norm(h.name)))throw Error(`HORSE重複：${h.name}`);
        result.horses.push({number:String(h.number||''),name:h.name,tier:col[3],role:safe(col[4]),reason:safe(col.slice(5).join(' / '))});
      }else if(type==='PAIR'){
        if(col.length<6||!['A+A','A+B','B+B'].includes(col[1])||!['MAIN','FAST','SLOW'].includes(col[4]))throw Error('PAIR行の形式または分岐が正しくありません。');
        const a=allowed.get(norm(col[2])),b=allowed.get(norm(col[3]));
        if(!a||!b||a===b)throw Error(`PAIR馬名照合失敗：${col[2]} ＋ ${col[3]}`);
        if(result.pairs.some(x=>x.kind===col[1]&&x.scenario===col[4]&&[norm(x.a),norm(x.b)].sort().join('|')===[norm(a.name),norm(b.name)].sort().join('|')))throw Error(`PAIR重複：${a.name} ＋ ${b.name}`);
        result.pairs.push({kind:col[1],a:a.name,b:b.name,scenario:col[4],reason:safe(col.slice(5).join(' / '))});
      }else if(type==='NOTE'){result.note=safe(col.slice(1).join(' / '));}
    }
    if(!confirmed)throw Error('RACE行がありません。');
    if(!result.scenarios.some(x=>x.kind==='MAIN'))throw Error('本線33のSCENARIO|MAIN行が必要です。');
    if(result.pairs.length>0){
      const scen=new Set(result.scenarios.map(x=>x.kind));
      for(const p of result.pairs){
        if(!scen.has(p.scenario))throw Error(`${p.a}＋${p.b}の${p.scenario}シナリオが未設定です。`);
        const a=result.horses.find(h=>norm(h.name)===norm(p.a)),b=result.horses.find(h=>norm(h.name)===norm(p.b));
        if(!a||!b)throw Error(`PAIR ${p.a}＋${p.b} は両馬のHORSE行が必要です。`);
        const actual=[a.tier,b.tier].sort().join('+');
        const declared=p.kind.split('+').sort().join('+');
        if(actual!==declared)throw Error(`${p.a}＋${p.b}のA/B区分がPAIR行と一致しません。`);
      }
    }
    return result;
  }
  function factorSummary(result){
    const names={MAIN:'本線',FAST:'速い側',SLOW:'遅い側'};
    const main=result.scenarios.find(s=>s.kind==='MAIN'),wins=result.horses.filter(h=>h.winMark==='★');
    const cols=[['lapMark','33重視','lapReason'],['abilityMark','能力','abilityReason'],['conditionMark','発揮条件','conditionReason'],['winMark','WIN5','winReason']];
    const mark=v=>'<span class="v76-sign v76-'+({'◎':'strong','○':'good','▲':'sub','△':'low','注':'reverse','★':'win'}[v]||'none')+'">'+esc(v)+'</span>';
    return `<section class="v61-analysis v64-analysis"><div class="v64-topline"><strong>ラップ君の事前分析 · 独立4評価</strong><small>${esc(result.updatedAt?.slice(0,10)||'')}</small></div><div class="v64-overview"><div class="v64-main-range"><span>本線33</span><strong>${main?esc(fmt(main.lo)+'〜'+fmt(main.hi)):'未設定'}</strong></div><p class="v64-muted">WIN5勝ち切り：${wins.map(h=>esc(h.number+' '+h.name)).join('／')||'該当なし'}（${wins.length}/3頭）</p></div><div class="v76-results-wrap"><table class="v76-results"><thead><tr><th>馬番・馬名</th>${cols.map(x=>'<th>'+x[1]+'</th>').join('')}</tr></thead><tbody>${result.horses.map(h=>'<tr><td>'+esc(h.number+' '+h.name)+'</td>'+cols.map(x=>'<td>'+mark(h[x[0]])+'</td>').join('')+'</tr>').join('')}</tbody></table></div><details class="v64-detail"><summary>33予測・展開根拠</summary><div class="v64-detail-body">${result.scenarios.map(s=>'<div class="v64-scenario-line"><strong>'+esc(names[s.kind]+' '+fmt(s.lo)+'〜'+fmt(s.hi))+'</strong><p>'+esc(s.reason)+'</p></div>').join('')}${result.note?'<p>'+esc(result.note)+'</p>':''}</div></details><details class="v64-detail"><summary>全${result.horses.length}頭の4評価根拠</summary><div class="v64-detail-body">${result.horses.map(h=>'<div class="v64-scenario-line"><strong>'+esc(h.number+' '+h.name)+'</strong>'+cols.map(x=>'<p><b>'+x[1]+' '+esc(h[x[0]])+'</b>：'+esc(h[x[2]])+'</p>').join('')+'</div>').join('')}</div></details><p class="v64-qualifier">独立した評価材料。総合印・買い目は設定しません。注＝逆シナリオで浮上。★＝勝ち切り候補。</p></section>`;
  }
  function summaryHTML(result){
    if(result?.version===2)return factorSummary(result);
    if(!result) return '<div class="v61-empty">まだ分析結果は保存されていません。「分析用データをコピー」から始めます。</div>';
    const scenarioNames={MAIN:'本線',FAST:'速い側',SLOW:'遅い側'};
    const roleNames={A:'軸・本線・相手',B:'広げる',X:'見送り'};
    const scenarios=result.scenarios||[], horses=result.horses||[], pairs=result.pairs||[];
    const main=scenarios.find(x=>x.kind==='MAIN');
    const roleRank=h=>/軸/.test(h.role||'')?0:/本線/.test(h.role||'')?1:/相手/.test(h.role||'')?2:3;
    const aHorses=horses.filter(h=>h.tier==='A').sort((a,b)=>roleRank(a)-roleRank(b));
    const circled=n=>{
      const x=Number(n);
      return Number.isInteger(x)&&x>=1&&x<=20?String.fromCodePoint(9311+x):String(n||'—');
    };
    const horseByName=new Map(horses.map(h=>[norm(h.name),h]));
    const horseTitle=name=>{
      const h=horseByName.get(norm(name));
      return h?`${circled(h.number)} ${h.name}`:String(name||'');
    };
    const selected=[];
    const add=p=>{if(p&&!selected.includes(p)&&selected.length<2)selected.push(p);};
    add(pairs.find(p=>p.kind==='A+A'&&p.scenario==='MAIN'));
    add(pairs.find(p=>p.kind==='B+B'));
    for(const p of pairs) add(p);
    const pairCompact=p=>`<div class="v64-pair-brief">
        <span class="v64-pair-meta">${esc(p.kind)} <span>${esc(scenarioNames[p.scenario]||p.scenario)}</span></span>
        <strong>${esc(horseTitle(p.a))} ＋ ${esc(horseTitle(p.b))}</strong>
      </div>`;
    const detailedPairs=pairs.length?pairs.map(p=>`<div class="v61-final-pair">
      <b>${esc(p.kind)} <small>${esc(scenarioNames[p.scenario]||p.scenario)}</small></b>
      <strong>${esc(horseTitle(p.a))} ＋ ${esc(horseTitle(p.b))}</strong>
      <p>${esc(p.reason)}</p></div>`).join(''):'<p class="v61-empty">該当する2頭セットは設定されていません。無理に組み合わせない判断です。</p>';
    const detailHorses=['A','B','X'].map(tier=>{
      const list=horses.filter(h=>h.tier===tier);
      if(!list.length)return '';
      return `<div class="v64-group-title">${esc(roleNames[tier])} <small>${list.length}頭</small></div>
      ${list.map(h=>`<div class="v61-horse-card">
        <span class="v61-horse-tier ${esc(h.tier)}">${esc(h.tier)}</span>
        <div><b>${esc(circled(h.number))} ${esc(h.name)} — ${esc(h.role)}</b><p>${esc(h.reason)}</p></div>
      </div>`).join('')}`;
    }).join('');
    const nameChips=aHorses.length?`<div class="v64-axis-list">${aHorses.slice(0,4).map(h=>`<div class="v64-axis-chip">
          <strong>${esc(circled(h.number))} ${esc(h.name)}</strong>
          <small>${esc(h.role)}</small>
        </div>`).join('')}${aHorses.length>4?`<span class="v64-more">ほか${aHorses.length-4}頭は全馬評価へ</span>`:''}</div>`:'<p class="v64-muted">A評価は未設定です。無理に軸を作りません。</p>';
    const scenarioDetail=scenarios.map(s=>`<div class="v64-scenario-line">
        <strong>${esc(scenarioNames[s.kind]||s.kind)} ${esc(fmt(s.lo))}〜${esc(fmt(s.hi))}</strong>
        <p>${esc(s.reason)}</p>
      </div>`).join('');
    return `<section class="v61-analysis v64-analysis">
      <div class="v64-topline">
        <strong>ラップ君の事前分析（旧A/B形式・保存記録）</strong>
        <small>${esc(result.updatedAt?.slice(0,10)||'')}</small>
      </div>
      <div class="v64-overview">
        <div class="v64-main-range"><span>本線33</span>
          <strong>${main?`${esc(fmt(main.lo))}〜${esc(fmt(main.hi))}`:'未設定'}</strong>
        </div>
        <div class="v64-overview-divider"></div>
        <div class="v64-overview-title">軸・本線・相手候補 <small>${aHorses.length}頭</small></div>
        ${nameChips}
      </div>
      <div class="v64-pairs-top">
        <div class="v64-overview-title">注目の同時好走2頭</div>
        ${selected.length?`<div class="v64-pairs-brief">${selected.map(pairCompact).join('')}</div>
          ${pairs.length>selected.length?`<p class="v64-muted">ほか${pairs.length-selected.length}組は「全2頭セットの詳細」で確認</p>`:''}`:'<p class="v64-muted">現時点で組み合わせ候補なし。見送りも選択肢です。</p>'}
      </div>
      <div class="v64-details-heading">詳細分析 <small>必要な項目だけ開いて確認</small></div>
      <div class="v64-accordion">
        <details class="v64-detail">
          <summary>33予測と展開根拠 <span class="v64-arrow" aria-hidden="true"></span></summary>
          <div class="v64-detail-body">
            ${scenarioDetail}
            ${result.note?`<div class="v64-checks"><strong>未確認事項・買い方の注意</strong><p>${esc(result.note)}</p></div>`:''}
          </div>
        </details>
        <details class="v64-detail">
          <summary>全${horses.length}頭の評価と理由 <span class="v64-arrow" aria-hidden="true"></span></summary>
          <div class="v64-detail-body v64-horses">${horses.length?detailHorses:'<p class="v61-empty">馬別評価は未登録です。</p>'}</div>
        </details>
        <details class="v64-detail">
          <summary>全${pairs.length}組の2頭セット詳細 <span class="v64-arrow" aria-hidden="true"></span></summary>
          <div class="v64-detail-body v61-final-pairs">${detailedPairs}</div>
        </details>
      </div>
      <p class="v64-qualifier">※各馬の適合・能力・条件を評価した保存結果です。確定買い目ではありません。</p>
    </section>`;
  }
  async function copy(text){
    try{
      if(navigator.clipboard?.writeText){
        await navigator.clipboard.writeText(text);
        return true;
      }
    }catch(e){console.warn('Clipboard API unavailable',e);}
    const t=document.createElement('textarea');
    t.value=text;t.style.position='fixed';t.style.opacity='0';
    document.body.appendChild(t);t.focus();t.select();
    let ok=false;
    try{ok=!!document.execCommand?.('copy');}catch{}
    t.remove();
    return ok;
  }
  function draw(panel,r){
    const result=load(r),body=panel.querySelector('.v61-inside');
    if(!body)return;
    body.innerHTML=`<p class="v61-help">分析・活用ルールv2.0。従来分析を維持し、33重視・能力・発揮条件・WIN5の4評価を保存。CHARANIZE LABの三偏差値と週次指数JSONは別途共有。</p>
    ${summaryHTML(result)}
    ${result?.version===2&&loadLegacy(r)?'<details class="v64-detail"><summary>旧A/B分析記録（保存済み）</summary>'+summaryHTML(loadLegacy(r))+'</details>':''}
    <div class="v61-step"><strong>① ラップ君に相談する</strong><p>全馬・DB33・調教・テンPを1頭1行でコピーします（v2.0コンパクト版）。</p>
      <div class="v65-send-actions"><button type="button" class="v61-copy">今のChatで続ける（コピー）</button><button type="button" class="v65-share">新しいChatに共有</button></div>
      <p class="v61-readiness" role="status" aria-live="polite">準備状況：待機中。ボタンを押すと全馬データの生成・照合・コピーまで自動で行います。</p>
      <details class="v61-preview" hidden><summary>生成した相談文の全文を確認する</summary>
        <textarea readonly rows="9" aria-label="生成した相談文" class="v61-preview-text"></textarea>
      </details>
      <p class="v61-help">これまでのラップ君との会話を引き継ぐ場合は左の「今のChatで続ける」を選び、ChatGPTの既存の会話を開いて貼り付けてください。「新しいChatに共有」はAndroidの共有メニューを開きますが、既存チャットは直接指定できません。CHARANIZE LABのコンパクト相談は別送です。</p></div>
    <div class="v61-step"><strong>② ラップ君の結果をサイトへ戻す</strong><p>返信中の「MYKEIBA_FACTORRESULT_V2」から「【結果ブロック終わり】」までをコピーします。旧形式も保存記録として読み込めます。</p>
      <div class="v65-receive-actions"><button type="button" class="v65-paste">クリップボードから保存</button><button type="button" class="v65-manual" aria-expanded="false">手動で貼り付け</button></div>
      <div class="v65-manual-wrap" hidden><textarea class="v61-input" rows="5" placeholder="MYKEIBA_FACTORRESULT_V2&#10;RACE|東京|11|富士S&#10;SCENARIO|MAIN|+0.3|+0.9|..."></textarea>
      <button type="button" class="v61-import">貼り付けた結果を確認・保存</button></div></div>
    <div class="v61-status" role="status" aria-live="polite"></div>
    <p class="v61-help">※スマホ共有・クリップボード読み込みは端末操作の補助です。ChatGPTへの自動送信・自動取得ではありません。レース名と馬番を照合し、保存前に確認します。</p>`;
    const status=body.querySelector('.v61-status');
    const copyButton=body.querySelector('.v61-copy');
    const shareButton=body.querySelector('.v65-share');
    const readiness=body.querySelector('.v61-readiness');
    const preview=body.querySelector('.v61-preview');
    const previewText=body.querySelector('.v61-preview-text');
    const input=body.querySelector('.v61-input');
    const setWorking=busy=>{
      copyButton.disabled=busy;shareButton.disabled=busy;
      copyButton.textContent=busy?'準備中…':'今のChatで続ける（コピー）';
      shareButton.textContent=busy?'準備中…':'新しいChatに共有';
    };
    async function prepareRequest(){
      readiness.textContent='準備中：DB33と展開シミュレーションのモジュールを確認しています。';
      await Promise.all([
        ensureModule('db-result-bridge-v44.js','MyKeibaDbResultBridgeV44'),
        ensureModule('pace-sim-v42.js','MyKeibaPaceSimV42'),
        ensureModule('ten-pattern-core-v69.js','MyKeibaTenPatternCoreV69'),
        ensureModule('ten-pattern-persist-v70.js','MyKeibaTenPatternPersistV70')
      ]);
      // The comparison module requires both the core and persistence module.
      await ensureModule('ten-pattern-sim-v69.js','MyKeibaTenPatternV69');
      if(!window.MyKeibaLapkunV6?.buildConsultText){
        throw Error('従来の全馬データ生成機能が未読み込みです。ページを再読み込みしてください。');
      }
      const data=dataText(r),start=data.indexOf('■全馬データ'),end=data.indexOf('■データ上の事実メモ',start);
      const horses=r.horses||[];
      const allHorses=start>=0&&end>start&&horses.length>0
        &&horses.every(h=>data.slice(start,end).includes('|'+h.name+'|'));
      if(!allHorses||!data.includes('【サイトへ戻す分析結果】')){
        throw Error('全馬データの照合が完了していません。コピー・共有を停止しました。');
      }
      preview.hidden=false;previewText.value=data;
      const saved=window.MyKeibaDbResultBridgeV44?.savedFor?.(r);
      const dbNote=saved?'DB33保存結果あり':'DB33評価はサイト内未保存';
      const missingTen=horses.filter(h=>!h.tenRank).length;
      const tenP=window.MyKeibaTenPatternV69?.profile?.(r);
      const tenPnote=tenP?'・テンP '+tenP.knownCount+'/'+tenP.total+'頭':'・テンP連動未確認';
      readiness.textContent='生成完了：'+horses.length+'頭分・'+dbNote+'・テン順未登録'+missingTen+'頭'+tenPnote+'。';
      return {data,horses,dbNote};
    }
    async function sendRequest(mode){
      if(copyButton.disabled||shareButton.disabled)return;
      setWorking(true);
      try{
        const {data,horses,dbNote}=await prepareRequest();
        if(mode==='share'&&typeof navigator.share==='function'){
          try{
            await navigator.share({title:'MY KEIBA LAB '+r.track+r.raceNo+'R '+r.raceName,text:data});
            readiness.textContent='共有メニューの操作が完了しました。ChatGPTでは新規チャットが開く場合があります。送信内容を確認してください。';
            return;
          }catch(e){
            if(e?.name==='AbortError'){
              readiness.textContent='共有をキャンセルしました。データは送信していません。';return;
            }
            // Unsupported or too-long native shares fall back to copy.
          }
        }
        const ok=await copy(data);
        if(ok){
          readiness.textContent='コピー完了：'+horses.length+'頭分（'+data.length.toLocaleString('ja-JP')+'文字）・'+dbNote+'。ChatGPTのこれまでの会話を開いて貼り付けてください。';
        }else{
          readiness.textContent='相談文は生成できましたが自動コピーできませんでした。「全文を確認する」を開いて長押しでコピーしてください。';
          preview.open=true;
        }
      }catch(e){
        console.warn('Lapkun request could not be prepared',e);
        readiness.textContent='未完了：'+String(e?.message||'必要なデータを読み込めませんでした。')+' 不完全な相談文は送っていません。';
        status.textContent='全馬照合が未完了のため中止しました。';
      }finally{setWorking(false);}
    }
    shareButton.addEventListener('click',()=>sendRequest('share'));
    copyButton.addEventListener('click',()=>sendRequest('copy'));
    const manual=body.querySelector('.v65-manual');
    const manualWrap=body.querySelector('.v65-manual-wrap');
    manual.addEventListener('click',()=>{
      manualWrap.hidden=!manualWrap.hidden;
      manual.setAttribute('aria-expanded',String(!manualWrap.hidden));
      if(!manualWrap.hidden)input.focus();
    });
    async function confirmAndSave(text,source){
      const value=parse(text,r);
      const main=value.scenarios.find(x=>x.kind==='MAIN');
      const message='次の内容を現在のレースへ保存します。'+
        '\n'+r.track+' '+r.raceNo+'R '+r.raceName+
        '\n本線33：'+fmt(main.lo)+'〜'+fmt(main.hi)+
        '\n馬別評価：'+value.horses.length+'頭'+(value.version===2?'／WIN5：'+value.horses.filter(h=>h.winMark==='★').length+'頭':'／旧2頭セット：'+value.pairs.length+'組')+
        (load(r)?'\n同形式の既存結果は更新されます。旧形式と新形式は別保存です。':'')+
        '\n保存してよいですか？';
      if(!window.confirm(message)){status.textContent='保存をキャンセルしました。既存データは変更していません。';return;}
      const buttons=[...body.querySelectorAll('.v65-paste,.v61-import')];
      buttons.forEach(b=>b.disabled=true);
      status.textContent='保存しています…';
      try{
        await store(r,value);
        if(currentRace()===r&&panel.isConnected){
          draw(panel,r);
          syncRaceMarks(r);
          panel.querySelector('.v61-status').textContent='保存完了：'+source+'から本線33・馬別評価'+value.horses.length+'頭'+(value.version===2?'・独立4評価／WIN5最大3頭':'・旧2頭セット'+value.pairs.length+'組')+'を保存しました。';
        }
      }finally{buttons.forEach(b=>b.disabled=false);}
    }
    body.querySelector('.v65-paste').addEventListener('click',async()=>{
      try{
        if(!navigator.clipboard?.readText)throw Error('この端末ではクリップボードの自動読み取りが利用できません。');
        const text=await navigator.clipboard.readText();
        if(!text.trim())throw Error('クリップボードが空です。');
        await confirmAndSave(text,'クリップボード');
      }catch(e){
        status.textContent='取り込めません：'+String(e?.message||e)+'「手動で貼り付け」からも読み込めます。';
      }
    });
    body.querySelector('.v61-import').addEventListener('click',async()=>{
      try{await confirmAndSave(input.value,'貼り付け');}
      catch(e){status.textContent='取り込めません：'+e.message;}
    });

  }
  function ensureModule(src,globalName){
    if(window[globalName])return Promise.resolve();
    let script=document.querySelector('script[data-v61-load="'+src+'"]')
      ||document.querySelector('script[src^="'+src+'"]');
    if(!script){
      script=document.createElement('script');
      script.src=src;script.async=true;script.dataset.v61Load=src;
      document.head.appendChild(script);
    }
    return new Promise((resolve,reject)=>{
      if(window[globalName])return resolve();
      let finished=false;
      const done=(error)=>{
        if(finished)return;
        finished=true;clearTimeout(timeout);
        script.removeEventListener('load',onload);
        script.removeEventListener('error',onerror);
        if(error&&script.dataset?.v61Load===src)script.remove?.();
        if(error)reject(error);else resolve();
      };
      const onload=()=>done(window[globalName]?null:Error(src+' の初期化が完了していません。'));
      const onerror=()=>done(Error(src+' を読み込めません。'));
      const timeout=setTimeout(()=>done(window[globalName]?null:Error(src+' の読み込みが時間切れです。')),3500);
      script.addEventListener('load',onload,{once:true});
      script.addEventListener('error',onerror,{once:true});
      if(window[globalName])done();
    });
  }
  // Read-only race-card marks derived from the existing saved roundtrip result.
  // Do not write userMark or remove table cells: older metric modules use column indices.
  function markFor(entry){
    const v=entry?.lapMark;
    if(!v||v==='—')return null;
    return {symbol:v,label:'33ラップ重視 '+v,kind:({'◎':'axis','○':'main','▲':'partner','注':'extra'})[v]};
  }
  function syncRaceMarks(r){
    const table=document.querySelector('#v4DetailBody .v4-table');if(!r||!table)return;
    const result=load(r),byHorse=new Map((result?.version===2?result.horses:[]).map(h=>[String(h.number)+'|'+norm(h.name),h]));
    const byId=new Map((r.horses||[]).map(h=>[String(h.id),h]));
    const heading='<span>能力</span><span>発揮</span><span>WIN5</span>';
    for(const th of table.querySelectorAll('thead th')){
      if(th.textContent.trim()==='自分印'||th.classList.contains('v76-factor-head')){
        th.classList.remove('v73-own-mark-hidden');th.classList.add('v76-factor-head');
        if(!th.querySelector('.v76-factor-grid'))th.innerHTML='<div class="v76-factor-grid">'+heading+'</div>';
      }
    }
    for(const tr of table.querySelectorAll('tbody > tr:not(.v4-horse-detail-row)')){
      const markCell=tr.querySelector('.v4-mark-select')?.closest('td')||tr.querySelector('.v76-factor-cell');
      const cell=tr.querySelector('.v4-name')||tr.children[1];
      const horse=byId.get(String(tr.querySelector('[data-v4-expand]')?.dataset.v4Expand||''));
      if(!cell||!horse)continue;
      const entry=byHorse.get(String(horse.number)+'|'+norm(horse.name));
      if(markCell){
        markCell.classList.remove('v73-own-mark-hidden');markCell.classList.add('v76-factor-cell');
        let g=markCell.querySelector('.v76-factor-grid');if(!g){g=document.createElement('div');g.className='v76-factor-grid';markCell.appendChild(g);}
        const html=[['abilityMark','abilityReason'],['conditionMark','conditionReason'],['winMark','winReason']].map(([k,reason])=>{const v=entry?.[k]||'—';return '<span class="v76-sign v76-'+({'◎':'strong','○':'good','▲':'sub','△':'low','★':'win'}[v]||'none')+'" title="'+esc(entry?.[reason]||'未評価')+'">'+esc(v)+'</span>';}).join('');
        if(g.innerHTML!==html)g.innerHTML=html;
      }
      const mark=markFor(entry);let span=cell.querySelector('.v73-lapkun-mark');
      if(!mark){if(span)span.remove();continue;}
      if(!span){span=document.createElement('span');span.className='v73-lapkun-mark';cell.insertBefore(span,cell.firstChild);}
      const className='v73-lapkun-mark v73-'+mark.kind;if(span.className!==className)span.className=className;
      if(span.textContent!==mark.symbol)span.textContent=mark.symbol;
      const label=mark.label+'：'+entry.lapReason;if(span.title!==label)span.title=label;
      if(span.getAttribute('aria-label')!==label)span.setAttribute('aria-label',label);
    }
  }
  function decorate(){
    const r=currentRace(),body=document.querySelector('#v4DetailBody');
    if(!r||!body)return;
    const fs=window.MyKeibaFactorStore;
    if(fs&&!fs.has(r)){
      fs.ensure(r).then(()=>{
        if(currentRace()!==r)return;
        syncRaceMarks(r);
        const panel=body.querySelector('#v61RoundtripPanel');
        // Do not erase a draft pasted while the record was being read.
        if(panel?.querySelector('.v61-root')?.open&&!panel.querySelector('.v61-input')?.value)draw(panel,r);
      }).catch(e=>console.warn('Factor read failed; existing data retained',e));
    }
    syncRaceMarks(r);
    let panel=body.querySelector('#v61RoundtripPanel');
    if(panel)return;
    panel=document.createElement('section');panel.id='v61RoundtripPanel';panel.className='v61-panel';
    panel.innerHTML='<details class="v61-root"><summary>ラップ君の分析結果 <small>本線33・独立4評価／結果の取込</small></summary><div class="v61-inside"></div></details>';
    const legacy=body.querySelector('#v60PairPanel');
    const pace=body.querySelector('#v42PaceSim');
    const table=body.querySelector('.v4-table-wrap')||body.querySelector('.v4-table');
    const ten=body.querySelector('#v69TenPattern');
    if(ten)ten.insertAdjacentElement('afterend',panel);
    else if(pace)pace.insertAdjacentElement('afterend',panel);
    else if(legacy)legacy.insertAdjacentElement('beforebegin',panel);
    else table?.insertAdjacentElement('beforebegin',panel);
    panel.querySelector('.v61-root').addEventListener('toggle',e=>{
      if(e.target.open){const race=currentRace();if(race)draw(panel,race);}
    });
  }
  function openConsult(race) {
    const detail=document.querySelector('#v4Detail');
    if(!detail||detail.hidden)return;
    decorate();
    const panel=document.querySelector('#v61RoundtripPanel');
    const root=panel?.querySelector('.v61-root');
    if(!root)return;
    root.open=true;
    const active=currentRace()||race;
    if(active)draw(panel,active);
    panel.scrollIntoView?.({behavior:'smooth',block:'start'});
  }
  let timer=0;
  function schedule(){clearTimeout(timer);timer=setTimeout(decorate,110);}
  document.addEventListener('click',e=>{if(e.target?.closest?.('[data-v4-race],.v4-race-card,[data-v4-expand],.v4-nav'))schedule();},true);
  for(const ev of ['pageshow','mykeiba:resume','mykeiba:modules-ready','mykeiba:db-result-decorated'])window.addEventListener(ev,schedule);
  // The detail table may be rebuilt after sorting, odds updates, or data imports.
  // Only schedule on insertion of a new table/row; our own span updates are ignored.
  const detailBody=document.querySelector('#v4DetailBody');
  if(detailBody&&typeof MutationObserver!=='undefined'){
    const observer=new MutationObserver(records=>{
      if(records.some(record=>Array.from(record.addedNodes).some(node=>
        node.nodeType===1&&(node.matches?.('.v4-table, .v4-table-wrap, tbody, tr')||node.querySelector?.('.v4-table')))))schedule();
    });
    observer.observe(detailBody,{childList:true,subtree:true});
  }
  const style=document.createElement('style');
  style.textContent=`
  #v4DetailBody .v4-table .v73-own-mark-hidden{display:none!important}
  #v4DetailBody #v42PaceSim{display:none!important}
  #v4DetailBody .v76-factor-cell .v4-mark-select{display:none!important}
  #v4DetailBody .v76-factor-head,#v4DetailBody .v76-factor-cell{min-width:108px;padding:4px!important}
  .v76-factor-grid{display:grid;grid-template-columns:repeat(3,minmax(29px,1fr));gap:3px;align-items:center;text-align:center;white-space:nowrap}
  .v76-factor-head .v76-factor-grid{font-size:10px;font-weight:900}
  .v76-sign{font-size:16px;font-weight:950;line-height:1.3}.v76-strong{color:#b3262d}.v76-good{color:#176444}.v76-sub{color:#245b85}.v76-low{color:#77837a}.v76-reverse{color:#9a6818}.v76-win{color:#a96813}.v76-none{color:#9ca8a0;font-size:12px}
  #v4DetailBody .v76-factor-grid .v76-sign.v76-good{display:inline-block;justify-self:center;box-sizing:border-box;width:.86em;height:.86em;border:2.5px solid currentColor;border-radius:50%;overflow:hidden;text-indent:-9999px;vertical-align:-.06em}
  .v76-results-wrap{overflow-x:auto;margin-top:10px}.v76-results{width:100%;border-collapse:collapse;font-size:12px}.v76-results th,.v76-results td{padding:7px 4px;border-bottom:1px solid #e3ece5;text-align:center;white-space:nowrap}.v76-results td:first-child,.v76-results th:first-child{text-align:left}
  #v4DetailBody .v73-lapkun-mark{display:inline-block;vertical-align:baseline;margin-right:4px;font-size:1.15em;font-weight:950;line-height:1.2;white-space:nowrap;color:#176444}
  #v4DetailBody .v73-lapkun-mark.v73-axis{color:#b3262d}
  /* Draw the main-selection circle explicitly: Android Japanese fonts render ○ unusually small. */
  #v4DetailBody .v73-lapkun-mark.v73-main{color:#176444;box-sizing:border-box;width:.86em;height:.86em;border:2.5px solid currentColor;border-radius:50%;overflow:hidden;text-indent:-9999px;vertical-align:-.06em}
  #v4DetailBody .v73-lapkun-mark.v73-partner{color:#245b85}
  #v4DetailBody .v73-lapkun-mark.v73-extra{color:#9a6818}
  #v4DetailBody .v73-lapkun-mark.v73-skip{color:#758078}
  .v61-panel{margin:11px 0;border:1px solid #bcdccc;border-radius:17px;background:#fff;padding:12px;color:#345b45}
  .v61-root>summary{font-size:14px;font-weight:950;cursor:pointer;color:#196141}
  .v61-root>summary small{display:block;color:#789588;font-size:10px;margin-top:3px}
  .v61-inside{margin-top:12px;font-size:12px}.v61-help{font-size:11px;line-height:1.6;color:#72877a}
  .v61-step{border-top:1px solid #dce9e0;padding-top:12px;margin-top:12px}
  .v61-step>strong{display:block;font-size:13px;color:#245b40}
  .v61-step p{font-size:11px;color:#6a8073;line-height:1.6;margin:6px 0}
  .v61-readiness{font-size:11px;line-height:1.7;color:#276547;font-weight:800;padding:8px 10px;margin:8px 0;border:1px solid #dceadf;border-radius:10px;background:#f5faf6}
  .v61-panel button:disabled{opacity:.5;cursor:wait}
  .v65-send-actions,.v65-receive-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:9px 0}
  .v65-send-actions button,.v65-receive-actions button{min-height:44px;min-width:0;white-space:normal;line-height:1.35}
  .v65-send-actions .v61-copy,.v65-receive-actions .v65-paste{background:#198754;color:#fff;border-color:#198754}
  .v65-manual-wrap[hidden]{display:none}
  .v61-preview{margin:9px 0;border:1px solid #dce7e0;border-radius:10px;padding:9px}
  .v61-preview summary{font-size:11px;font-weight:900;color:#286044;cursor:pointer}
  .v61-preview-text{width:100%;box-sizing:border-box;margin-top:9px;border:1px solid #dde8df;border-radius:9px;resize:vertical;font-size:10px;line-height:1.5;padding:8px}
  .v61-panel button{border:1px solid #a8cfb9;border-radius:11px;padding:10px 12px;color:#1b633f;background:#e8f6ec;font-weight:900;font-size:12px}
  .v61-input{display:block;width:100%;box-sizing:border-box;border:1px solid #d3e0d7;border-radius:10px;padding:9px;font-size:12px;line-height:1.5;margin:9px 0;min-height:100px;background:#fcfefd}
  .v61-status{font-size:11px;color:#166d44;line-height:1.6;white-space:pre-wrap;margin-top:9px}
  .v61-result-title{font-weight:950;font-size:12px;margin:13px 0 8px;color:#1d6040}
  .v61-result-title small{font-weight:500;color:#789187}
  .v61-scenarios{display:grid;gap:6px}.v61-scenarios>div{padding:9px 10px;border-radius:11px;background:#f4f8f5}
  .v61-scenarios strong{font-size:12px}.v61-scenarios p,.v61-final-pair p{font-size:11px;line-height:1.6;margin:5px 0 0;color:#506f5c}
  .v61-final-pairs{display:grid;gap:7px}.v61-final-pair{border:1px solid #d9eadf;border-radius:13px;padding:10px;display:grid;gap:4px}
  .v61-final-pair b{color:#247a4d}.v61-final-pair b small{border-radius:6px;background:#e7f3eb;padding:3px 5px}
  .v61-final-pair strong{font-size:13px;color:#184e32}
  .v61-horses{display:grid;gap:7px}.v61-horse-card{display:flex;align-items:flex-start;gap:9px;border:1px solid #e3ede6;border-radius:11px;padding:9px}.v61-horse-card>div{flex:1;min-width:0}.v61-horse-tier{background:#e6f4eb;border-radius:7px;font-size:13px;color:#176444;font-weight:900;padding:4px 8px}.v61-horse-tier.B{background:#fff2d8;color:#9a6818}.v61-horse-tier.X{background:#eee;color:#777}.v61-horses p{margin:4px 0;font-size:11px;color:#627e6b;line-height:1.6}
  .v61-final-note,.v61-empty{background:#f6f8f6;padding:9px 10px;border-radius:10px;color:#60756b;line-height:1.6;font-size:11px}
  .v61-analysis details{margin-top:12px}.v61-analysis summary,.v61-advanced summary{font-size:11px;font-weight:900;cursor:pointer}
  /* v64 compact saved-result dashboard; data format and import unchanged */
  .v64-analysis{margin:0 0 16px}
  .v64-topline{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin:8px 0 10px}
  .v64-topline strong{font-size:14px;color:#1b6040}.v64-topline small{font-size:10px;color:#789187}
  .v64-overview{background:#f2f8f4;border:1px solid #e0ece4;border-radius:15px;padding:12px}
  .v64-main-range{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .v64-main-range span{font-size:12px;font-weight:900;color:#4c7661}
  .v64-main-range strong{font-size:20px;font-weight:950;letter-spacing:.01em;color:#164f34}
  .v64-overview-divider{height:1px;background:#d8e6dc;margin:10px 0}
  .v64-overview-title{font-size:12px;font-weight:950;color:#23563c;margin:0 0 8px}
  .v64-overview-title small{font-size:10px;color:#739080;font-weight:700}
  .v64-axis-list{display:flex;flex-wrap:wrap;gap:7px}
  .v64-axis-chip{display:flex;flex-direction:column;gap:3px;padding:7px 9px;border-radius:10px;background:#fff;border:1px solid #d9e7dc;max-width:100%}
  .v64-axis-chip strong{font-size:12px;color:#24563b;line-height:1.4;overflow-wrap:anywhere}
  .v64-axis-chip small{font-size:10px;color:#708678}
  .v64-more{font-size:10px;color:#6a8372;align-self:center}
  .v64-pairs-top{padding:14px 0 3px}
  .v64-pairs-brief{display:grid;gap:7px}
  .v64-pair-brief{display:flex;align-items:flex-start;gap:7px;flex-wrap:wrap;padding:9px 10px;border:1px solid #dce8df;border-radius:11px;background:#fff}
  .v64-pair-meta{flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;font-size:10px;font-weight:900;color:#286245}
  .v64-pair-meta span{padding:2px 5px;border-radius:5px;background:#eaf4ed}
  .v64-pair-brief>strong{min-width:0;flex:1 1 155px;font-size:12px;line-height:1.55;overflow-wrap:anywhere;color:#234c34}
  .v64-muted{font-size:10px;color:#73867a;line-height:1.6;margin:7px 1px 0}
  .v64-details-heading{font-size:13px;font-weight:950;color:#245c41;margin:16px 0 8px}
  .v64-details-heading small{font-size:10px;color:#87978c;font-weight:500;display:block;margin-top:3px}
  .v64-accordion{display:grid;gap:7px}
  .v64-detail{border:1px solid #dae8dd;border-radius:12px;overflow:hidden;background:#f8faf8}
  .v64-detail>summary{display:flex!important;align-items:center;justify-content:space-between;gap:9px;padding:12px!important;font-size:12px!important;font-weight:900;line-height:1.45;color:#25583f;cursor:pointer;list-style:none}
  .v64-detail>summary::-webkit-details-marker{display:none}
  .v64-arrow{display:block;flex:0 0 8px;width:8px;height:8px;border-right:2px solid #5b7b68;border-bottom:2px solid #5b7b68;transform:rotate(45deg);transition:transform .12s ease}
  .v64-detail[open] .v64-arrow{transform:rotate(225deg)}
  .v64-detail[open]{background:#fff}
  .v64-detail-body{padding:0 10px 11px;border-top:1px solid #e9efea}
  .v64-scenario-line{padding:10px 0;border-bottom:1px solid #edf1ed}
  .v64-scenario-line:last-child{border-bottom:0}
  .v64-scenario-line strong{font-size:12px;color:#235940}
  .v64-scenario-line p,.v64-checks p{font-size:11px;line-height:1.65;margin:5px 0 0;color:#536e5d;overflow-wrap:anywhere}
  .v64-checks{background:#f5f8f5;border-radius:9px;padding:9px;margin-top:9px}
  .v64-checks strong{font-size:11px;color:#376047}
  .v64-horses{display:grid;gap:8px}
  .v64-group-title{font-size:12px;font-weight:900;color:#325f45;padding:10px 0 0}
  .v64-group-title small{font-size:10px;font-weight:600;color:#7a9481}
  .v64-horses .v61-horse-card{margin:0}
  .v64-detail-body.v61-final-pairs{display:grid;gap:8px}
  .v64-qualifier{font-size:10px;line-height:1.5;color:#829187;margin:10px 0 0}
  .v61-advanced{margin-top:12px;border-top:1px solid #e4eee7;padding-top:9px}.v61-advanced p{font-size:10px;color:#83948a}`;
  document.head.appendChild(style);
  schedule();
  window.MyKeibaRoundtripV61={dataText,parse,summaryHTML,decorate,load,openConsult,syncRaceMarks};
})();
