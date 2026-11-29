'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../portfolio.js');
const incoming={app:'Patrimonio360',origin:'Teste local',data:{
 assets:[{id:'a',ticker:'TEST3',classe:'Ação Brasil',moeda:'BRL',preco:12}],
 tx:[{id:'t1',ticker:'TEST3',tipo:'Compra',quantidade:2,preco:10,cambio:1,taxas:0,data:'2026-11-10'}],
 incomes:[{id:'i',origem:'TEST3',tipo:'Dividendo',valor:1.5,data:''}],goals:[],
 watchlist:[{ticker:'TEST3',empresa:'Teste',mercado:'Brasil',setor:'Industrial',tese:'Monitorar',risco:'Médio'}],
 premissas:{aporteMensal:500}
}};
test('importação local valida os tipos e preserva a carteira',()=>{
 const x=P.validate(incoming),y=P.merge({assets:[],tx:[],incomes:[],goals:[],watchlist:[]},x);
 assert.equal(y.assets.length,1);assert.equal(y.tx.length,1);assert.equal(y.watchlist.length,1);
 assert.equal(y.premissas.aporteMensal,500);assert.equal(y.incomes[0].valor,1.5);
});
test('reimportações não duplicam compras nem dividendos',()=>{
 const x=P.validate(incoming),y=P.merge({assets:[],tx:[],incomes:[],goals:[]},x);
 const z=P.merge(y,x);assert.equal(z.tx.length,1);assert.equal(z.incomes.length,1);
});
test('estado local já existente é preservado',()=>{
 const x=P.validate(incoming);const orig={assets:[{id:'keep',ticker:'OUTR4',classe:'FII',moeda:'BRL',preco:5}],tx:[],incomes:[],goals:[]};
 const r=P.merge(orig,x);assert.equal(r.assets.length,2);assert.equal(r.assets[0].ticker,'OUTR4');
});
test('importação inválida não modifica a carteira',()=>{
 assert.throws(()=>P.validate({app:'Patrimonio360',data:{assets:[{ticker:'BAD'}],tx:[{ticker:'NONE',quantidade:1,tipo:'Compra',preco:5}],incomes:[],goals:[]}}),/Movimentação inválida/);
});
test('leitura de planilha converte valores brasileiros e identifica posições',()=>{
 const g={investments:[['Código','Empresa','Tipo','Qtd'],['TEST3','Teste','Ação',1]],
 operations:[['Data','Ticker','Tipo','Quantidade','Preço'],['10/11/2026','TEST3','Compra','1','10,50']],
 portfolio:[['Ticker','Empresa','Moeda'],['TEST3','Teste','BRL',1,0,1,10.5,0,10.5,'12,35']],
 universe:[['Ticker','Empresa'],['TEST3','Teste','BR','Industrial','Crescimento','Médio']],
 dividends:[['Data','Ticker','Tipo'],['','TEST3','Dividendo',1,1,1,0,'0,55']],
 premises:[['Parâmetro','Valor'],['Aporte mensal','500']]};
 const x=P.fromSheets(g),s=P.merge({},x);
 assert.equal(s.assets[0].preco,12.35);assert.equal(s.tx[0].data,'2026-11-10');
 assert.equal(s.incomes[0].valor,.55);assert.equal(s.premissas.aporteMensal,500);
});
