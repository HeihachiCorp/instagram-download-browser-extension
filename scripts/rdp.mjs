// Minimal Firefox remote debugging client for driving a test window started by web-ext (see docs/HANDOVER.md).
// Needs the port from the Firefox command line: -start-debugger-server <port>.
// node scripts/rdp.mjs <port> tabs
// node scripts/rdp.mjs <port> aeval <urlPart> -e "return 1+1"      run async JS in the page, print its JSON
// node scripts/rdp.mjs <port> aeval <urlPart> file.js               same, from a file (body of an async function)
// node scripts/rdp.mjs <port> aexpr <urlPart> scripts/diagnose.js   run a script that is one async expression
// node scripts/rdp.mjs <port> nav <urlPart> <url>                   navigate the tab (also moz-extension:// pages)
// node scripts/rdp.mjs <port> aeval moz-extension -e "..."           run code in an extension page (chrome.storage etc.)
import net from 'node:net';
import { readFileSync } from 'node:fs';

let [port, cmd, ...rest] = process.argv.slice(2);
const sock = net.connect(Number(port), '127.0.0.1');
let buf = Buffer.alloc(0);
const inbox = [];
let notify = () => {};

sock.on('data', (d) => {
   buf = Buffer.concat([buf, d]);
   for (;;) {
      const i = buf.indexOf(':');
      if (i < 0) break;
      const len = parseInt(buf.subarray(0, i).toString(), 10);
      if (buf.length < i + 1 + len) break;
      inbox.push(JSON.parse(buf.subarray(i + 1, i + 1 + len).toString('utf8')));
      buf = buf.subarray(i + 1 + len);
      notify();
   }
});

const send = (obj) => {
   const s = Buffer.from(JSON.stringify(obj), 'utf8');
   sock.write(`${s.length}:`);
   sock.write(s);
};
const next = (pred, ms = 60000) =>
   new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout waiting for message')), ms);
      const check = () => {
         const idx = inbox.findIndex(pred);
         if (idx >= 0) {
            clearTimeout(t);
            resolve(inbox.splice(idx, 1)[0]);
            return true;
         }
         return false;
      };
      if (!check()) notify = () => check() && (notify = () => {});
   });
const call = async (to, type, extra = {}) => {
   send({ to, type, ...extra });
   const reply = await next((m) => m.from === to && m.type !== 'tabNavigated' && m.type !== 'frameUpdate' && m.type !== 'evaluationResult');
   if (reply.error) throw new Error(`${reply.error}: ${reply.message}`);
   return reply;
};

await next((m) => m.from === 'root');
const { tabs } = await call('root', 'listTabs');

if (cmd === 'tabs') {
   for (const t of tabs) console.log(t.actor, '|', t.url, '|', (t.title || '').slice(0, 60));
   sock.end();
   process.exit(0);
}

let consoleActor, navActor;
if (cmd.startsWith('bg') || cmd === 'uninstall') {
   send({ to: 'root', type: 'listAddons' });
   const r = await next((m) => m.from === 'root' && m.addons);
   const addon = r.addons.find((x) => x.name.includes(rest[0]));
   if (!addon) throw new Error('no addon ' + rest[0]);
   if (cmd === 'uninstall') {
      console.log(JSON.stringify(await call(addon.actor, 'uninstall')));
      process.exit(0);
   }
   const t = await call(addon.actor, 'getTarget');
   consoleActor = (t.form || t.frame || t).consoleActor;
   if (!consoleActor) throw new Error('no console actor: ' + JSON.stringify(Object.keys(t)));
   cmd = cmd.slice(2);
} else {
   const tab = tabs.find((t) => t.url.includes(rest[0]));
   if (!tab) throw new Error(`no tab matching ${rest[0]}`);
   const target = await call(tab.actor, 'getTarget');
   consoleActor = (target.frame || target).consoleActor;
   navActor = (target.frame || target).actor;
}
if (cmd === 'nav') {
   send({ to: navActor, type: 'navigateTo', url: rest[1] });
   await new Promise((r) => setTimeout(r, 3500));
   console.log('navigated');
   process.exit(0);
}
let text = rest[1] === '-e' ? rest[2] : readFileSync(rest[1], 'utf8');
if (cmd === 'aexpr') text = 'return ' + text.replace(/^\s*\/\/.*$/gm, '').trim();
const evalText = async (code) => {
   send({ to: consoleActor, type: 'evaluateJSAsync', text: code });
   const result = await next((m) => m.from === consoleActor && m.type === 'evaluationResult');
   if (result.exception) throw new Error('EXCEPTION ' + JSON.stringify(result.exceptionMessage || result.exception).slice(0, 500));
   let r = result.result;
   if (r && r.type === 'longString') r = (await call(r.actor, 'substring', { start: 0, end: r.length })).substring;
   return typeof r === 'string' ? r : JSON.stringify(r);
};
if (cmd === 'console') {
   const r = await call(consoleActor, 'getCachedMessages', { messageTypes: ['PageError', 'ConsoleAPI'] });
   const fmt = (m) => (m.errorMessage ? 'ERR ' + m.errorMessage + ' @' + (m.sourceName || '').split('/').pop() + ':' + m.lineNumber : 'LOG ' + (m.arguments || []).map((a) => (typeof a === 'object' && a ? (a.preview ? JSON.stringify(a.preview.ownProperties ? Object.keys(a.preview.ownProperties) : a.preview.kind) : a.class || a.type) : String(a))).join(' ').slice(0, 200));
   console.log(r.messages.slice(-Number(rest[3] || 15)).map(fmt).join('\n'));
   process.exit(0);
}
let out;
if (cmd === 'aeval' || cmd === 'aexpr') {
   await evalText('window.__out = undefined; (async () => { try { window.__out = JSON.stringify(await (async () => { ' + text + ' })()); } catch (e) { window.__out = "ERR " + e; } })(); "started"');
   for (let i = 0; i < 120; i++) {
      const done = await evalText('typeof window.__out');
      if (done === 'string') break;
      await new Promise((r) => setTimeout(r, 500));
   }
   const len = Number(await evalText('window.__out.length'));
   out = '';
   for (let i = 0; i < len; i += 100000) out += await evalText('window.__out.slice(' + i + ',' + (i + 100000) + ')');
} else {
   out = await evalText(text);
}
console.log(out);
sock.end();
process.exit(0);
