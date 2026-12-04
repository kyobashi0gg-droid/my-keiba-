/* Only downloads public rank data. Never uploads the user's saved races. */
(() => {
  'use strict';
  if (typeof state === 'undefined' || !window.MyKeibaSmartrcCore) return;
  let busy = false, feed = null, timer;
  const box = document.createElement('section');
  box.style.cssText = 'margin:12px;padding:12px;border:1px solid #48796a;border-radius:12px;background:#10261f;color:#fff;font:14px/1.6 sans-serif';
  const title = document.createElement('strong'); title.textContent = 'テン・上がり・テンP配信';
  const status = document.createElement('p'); status.setAttribute('role','status'); status.textContent = '配信を確認しています…';
  const patternStatus = document.createElement('p');
  patternStatus.style.cssText = 'font-size:12px;color:#d8ece0;margin:4px 0 10px';
  patternStatus.textContent = 'テンP：配信データを確認中';
  const button = document.createElement('button'); button.textContent = '最新データを確認'; button.type = 'button';
  button.style.cssText = 'padding:8px 12px;border-radius:8px;border:1px solid #648f80;background:#fff;color:#123b2b;min-height:44px';
  const details = document.createElement('details');
  details.hidden = true;
  const summary = document.createElement('summary'); summary.textContent = '最新開催の未一致レース';
  const issues = document.createElement('ul');
  details.append(summary,issues);
  box.append(title,status,patternStatus,button,details);
  const issueLabels = {
    race: '端末にこの開催場・Rがありません',
    date: '端末の開催日が未設定、または配信日と不一致',
    roster: '馬番・馬名、または頭数が不一致',
    duplicate: '同じ条件のレースが端末に複数あります'
  };
  function reportLatest(result) {
    const date = feed.races.reduce((latest,r) => r.date > latest ? r.date : latest, '');
    const latest = feed.races.filter(r => r.date === date);
    const relevant = result.raceReports.filter(x => x.date === date);
    const missed = relevant.filter(x => x.issue);
    issues.replaceChildren(...missed.map(x => {
      const li = document.createElement('li');
      li.textContent = x.track + x.raceNo + 'R：' + issueLabels[x.issue];
      return li;
    }));
    details.hidden = !missed.length;
    const checked = latest.filter(r => r.tenPatternChecked === true);
    const applied = result.patternReports.filter(x => x.date === date && x.checked);
    const known = applied.reduce((sum,x) => sum+x.present,0);
    const total = applied.reduce((sum,x) => sum+x.total,0);
    if (!date) patternStatus.textContent = 'テンP：配信待ち';
    else if (checked.length) patternStatus.textContent = 'テンP：最新配信 ' + checked.length + '/' + latest.length + 'レースでP列確認済み' +
      (applied.length ? '／照合先で ' + known + '/' + total + '頭確認' : '／端末側の一致なし');
    else if (latest.every(r => r.tenPatternChecked == null && !r.horses.some(h => h.tenPattern != null))) {
      patternStatus.textContent = 'テンP：最新配信は旧形式（P列未取得）';
    } else patternStatus.textContent = 'テンP：最新配信のP列は未確認';
    return date ? date + '：照合済み ' + (relevant.length - missed.length) + '/' + relevant.length + 'レース' +
      (missed.length ? '／未一致 ' + missed.length + 'レース（変更なし）' : '') : '';
  }
  const host = document.querySelector('#v4App');
  if (host) host.insertBefore(box, host.children[1] || null); else document.body.append(box);
  async function apply() {
    if (!feed || busy) return;
    clearTimeout(timer);
    // Do not re-render over an open race editor or an import dialog.
    if (document.querySelector('dialog[open]')) return;
    busy = true;
    try {
      const result = window.MyKeibaSmartrcCore.merge(state, feed);
      const latestStatus = reportLatest(result);
      if (result.changed) {
        const before = JSON.stringify(state);
        const savedBefore = localStorage.getItem(STORAGE_KEY);
        const after = JSON.stringify(result.state);
        button.disabled = true;
        status.textContent = latestStatus + '。反映前のバックアップを保存しています…';
        try {
          await window.MyKeibaSmartrcBackup.save(before);
        } catch (error) {
          console.warn('SmartRc backup write',error);
          throw Error('反映前バックアップを保存できませんでした。レースデータは変更していません。');
        }
        // The user or another tab may have saved while IndexedDB was committing.
        if (document.querySelector('dialog[open]') || JSON.stringify(state) !== before ||
            localStorage.getItem(STORAGE_KEY) !== savedBefore) {
          throw Error('バックアップ中にレースデータが変更されたため停止しました。編集を保存してから再確認してください。');
        }
        try {
          localStorage.setItem(STORAGE_KEY, after);
        } catch (error) {
          if (error.name === 'QuotaExceededError') {
            throw Error('レース本体の保存領域が不足しています。反映前バックアップと既存データは保持しています。');
          }
          throw error;
        }
        state = result.state;
        if (typeof render === 'function') render();
        window.dispatchEvent(new CustomEvent('mykeiba:smartrc-synced', {detail:{changed:result.changed,patternReports:result.patternReports}}));
        status.textContent = latestStatus + '。今回 ' + result.changed + '頭に反映しました（過去開催の照合分を含む）。';
      } else if (!feed.races.length) status.textContent = '配信待ちです。チャットで対象の日付・開催・Rを指定してください。';
      else status.textContent = latestStatus + '。' + (result.matched ? '追加の更新はありません。' : '端末の保存済みレースだけが照合対象です。');
    } catch (error) { status.textContent = '反映できませんでした：' + error.message; }
    finally { busy = false; button.disabled = false; }
  }
  async function refresh() {
    if (busy) return;
    clearTimeout(timer);
    busy = true; button.disabled = true;
    status.textContent = '最新の配信を確認しています…';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('./smartrc-ranks-v1.json?check=' + Date.now(), {cache:'no-store', signal:controller.signal});
      if (!response.ok) throw Error('通信エラー ' + response.status);
      const candidate = await response.json();
      window.MyKeibaSmartrcCore.validate(candidate);
      feed = candidate;
      busy = false; await apply();
    } catch (_) { status.textContent = '配信を取得できませんでした。通信を確認して再試行してください。既存データは保持しています。'; }
    finally { clearTimeout(timeout); busy = false; button.disabled = false; }
  }
  button.onclick = refresh;
  // Reapply cached feed after PDF imports / race edits, without another request.
  const originalRender = render;
  render = function (...args) {
    const value = originalRender.apply(this,args);
    if (!busy) { clearTimeout(timer); timer = setTimeout(apply, 250); }
    return value;
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('online', refresh);
  window.MyKeibaSmartrcSync = {refresh};
  refresh();
})();
