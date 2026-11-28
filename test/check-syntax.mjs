// 所有前後端腳本都要能通過語法檢查（瀏覽器端的模組壞掉時整頁會沒反應，單元測試測不到）
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== 'vendor' && f !== 'assets') walk(p); } else if (/\.m?js$/.test(f)) files.push(p); } };
walk('public'); walk('server');
for (const f of files) execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' });
console.log(`✓ 語法檢查 ${files.length} 個檔案`);
