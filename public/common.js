// 共用：WebSocket 自動重連
export function connect(onMessage, onOpen) {
  let ws, closed = false, timer;
  const api = {
    send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); },
    close() { closed = true; clearTimeout(timer); ws?.close(); },
    get open() { return ws?.readyState === 1; },
  };
  function open() {
    ws = new WebSocket(new URL('./ws', import.meta.url).href.replace(/^http/, 'ws')) // 相對於網站根目錄，放在子路徑（例如 /game/）下也能連;
    ws.onopen = () => onOpen?.(api);
    ws.onmessage = (e) => { try { onMessage(JSON.parse(e.data), api); } catch (err) { console.error(err); } };
    ws.onclose = () => { if (!closed) timer = setTimeout(open, 1000); };
    ws.onerror = () => ws.close();
  }
  open();
  return api;
}

export function qs(name, def = null) {
  return new URLSearchParams(location.search).get(name) ?? def;
}

// 載入美術資源；缺檔時回傳 null，由程式畫佔位圖
export async function loadAssets(manifestUrl = new URL('./assets/manifest.json', import.meta.url).href) {
  const out = {};
  let manifest = {};
  try { manifest = await (await fetch(manifestUrl)).json(); } catch { return out; }
  await Promise.all(Object.entries(manifest.images || {}).map(([key, file]) => new Promise((res) => {
    const img = new Image();
    img.onload = () => { out[key] = img; res(); };
    img.onerror = () => { out[key] = null; res(); };
    img.src = new URL(`./assets/${file}`, import.meta.url).href;
  })));
  out.__manifest = manifest;
  return out;
}
