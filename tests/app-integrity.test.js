'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const read=x=>fs.readFileSync(require('node:path').join(__dirname,'..',x),'utf8');
test('versões PWA, servidor e pacote estão alinhadas',()=>{
 const html=read('index.html'),sw=read('sw.js'),server=read('server.js'),pkg=JSON.parse(read('package.json'));
 assert.equal(pkg.version,'2.5.0');
 assert.equal(pkg.scripts.postinstall,'npm test');
 for(const x of [html,sw,server])assert.match(x,/2\.5\.0/);
 assert.match(sw,/'\.\/portfolio\.js'/);
 assert.match(html,/src="portfolio\.js"/);
});
test('importação é privada, não destrutiva e com restauração',()=>{
 const s=read('index.html');
 assert.match(s,/applyPortfolioImport/);
 assert.match(s,/p360_before_private_import/);
 assert.match(s,/restorePreviousPortfolio/);
 assert.match(s,/P360Portfolio\.merge/);
 assert.doesNotMatch(s,/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{20,}/);
});
test('envio Google exige consentimento explícito e inclui ativos acompanhados',()=>{
 const s=read('online.js');
 assert.match(s,/p360_auto_sync'\)!=='true'/);
 assert.match(s,/watchlist/);
 assert.match(s,/schema:4/);
 assert.match(s,/ensureSyncSheet\(true\)/);
 assert.match(s,/importInvestmentsFromGoogle/);
 assert.match(s,/consumePrivateSheetLink/);
 assert.match(s,/const emptyLocal=state\.assets\.length===0/);
 assert.match(s,/Google autorizado/);
});
