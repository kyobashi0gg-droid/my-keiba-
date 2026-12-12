/* Load all classic app modules only after the definitive race record is open. */
(async () => {
  'use strict';
  const status=document.querySelector('#raceBootStatus');
  try{
    await window.MyKeibaRaceStore.init();
    // A factor migration error must not prevent reading the rest of the workspace.
    try{await window.MyKeibaFactorStore.preload(window.MyKeibaRaceStore.read().races);}catch(error){console.warn("Factor storage init failed; existing data retained",error); }
    const tags=document.querySelector('#raceAppScripts').content.querySelectorAll('[data-src]');
    const loads=[...tags].map(tag=>new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.async=false;
      script.src=tag.dataset.src;
      script.onload=resolve;
      script.onerror=()=>reject(Error('画面の読み込みに失敗しました'));
      document.body.appendChild(script);
    }));
    await Promise.all(loads);
    status.hidden=true;
  }catch(error){
    status.textContent='MY KEIBA LABを開けませんでした：'+error.message+'。既存データは保持しています。サイトの保存データは削除せず、再読み込みしてください。';
    status.setAttribute('role','alert');
  }
})();
