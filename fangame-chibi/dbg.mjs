// node dbg.mjs "<js expression evaluated in the page>"
import { readFileSync, writeFileSync } from 'node:fs';
const head = readFileSync('capturar.mjs', 'utf8').split('const [mode, ...rest]')[0];
writeFileSync('.dbg_run.mjs', head + `\nconst out = await page.evaluate(() => { ${process.argv[2]} });\nconsole.log(JSON.stringify(out, null, 1));\nawait browser.close(); server.close();\n`);
await import('./.dbg_run.mjs');
