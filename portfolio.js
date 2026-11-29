/* Patrimônio 360 — importação local, sem enviar carteira ao servidor. */
(function(root){
 'use strict';
 const MAX_ROWS=10000;
 const arr=x=>Array.isArray(x)?x:[];
 const str=x=>String(x??'').trim();
 const ticker=x=>str(x).toUpperCase().replace(/\s+/g,'');
 const val=x=>{
   if(typeof x==='number')return Number.isFinite(x)?x:0;
   const s=str(x).replace(/[^\d,.\-]/g,'');
   const decimal=s.includes(',')?s.replace(/\./g,'').replace(',','.'):s;
   const n=Number(decimal);return Number.isFinite(n)?n:0;
 };
 const date=x=>{
   const s=str(x);
   if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
   const m=s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
   return m?m[3]+'-'+m[2]+'-'+m[1]:'';
 };
 function requireArray(d,name){
  if(!Array.isArray(d[name])||d[name].length>MAX_ROWS)throw Error('Campo '+name+' inválido ou extenso');
 }
 function validate(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('O arquivo não contém um objeto JSON');
  if(raw.app&&raw.app!=='Patrimonio360')throw Error('O arquivo pertence a outro aplicativo');
  const d=raw.data||raw;
  if(!d||typeof d!=='object'||Array.isArray(d))throw Error('O campo data está ausente');
  for(const key of ['assets','tx','incomes','goals'])requireArray(d,key);
  if(d.watchlist!==undefined)requireArray(d,'watchlist');
  const allowed=new Set();
  const assets=d.assets.map(a=>{
   const t=ticker(a?.ticker);
   if(!/^[A-Z0-9.]{2,18}$/.test(t)||allowed.has(t))throw Error('Ativo duplicado ou inválido: '+t);
   allowed.add(t);
   return {...a,id:str(a.id)||'import-'+t,ticker:t,classe:str(a.classe)||'Outros',
    moeda:str(a.moeda)==='USD'?'USD':'BRL',preco:Math.max(0,val(a.preco))};
  });
  const tx=d.tx.map((t,i)=>{
   const tkr=ticker(t?.ticker),q=val(t?.quantidade),price=val(t?.preco);
   if(!allowed.has(tkr)||!['Compra','Venda'].includes(t?.tipo)||q<=0||price<0)
    throw Error('Movimentação inválida na linha '+(i+1)+' ('+tkr+')');
   return {...t,id:str(t.id)||'op-import-'+i,ticker:tkr,tipo:t.tipo,quantidade:q,
    preco:price,cambio:val(t.cambio)||1,taxas:Math.max(0,val(t.taxas)),data:date(t.data)};
  });
  const incomes=d.incomes.map((i,n)=>({...i,id:str(i?.id)||'provento-'+n,
    data:date(i?.data),origem:str(i?.origem),tipo:str(i?.tipo)||'Dividendo',
    valor:Math.max(0,val(i?.valor))}));
  const goals=d.goals.map((g,n)=>({...g,id:str(g?.id)||'meta-'+n,
    nome:str(g?.nome),alvo:Math.max(0,val(g?.alvo)),atual:Math.max(0,val(g?.atual))}));
  const watchlist=arr(d.watchlist).map(w=>({...w,ticker:ticker(w?.ticker)}))
    .filter(w=>/^[A-Z0-9.]{2,18}$/.test(w.ticker));
  const premises=d.premissas&&typeof d.premissas==='object'&&!Array.isArray(d.premissas)?d.premissas:{};
  return {data:{assets,tx,incomes,goals,watchlist,premissas:premises,usd:val(d.usd)||5.3},
   source:str(raw.origin||'Arquivo privado'),sourceDate:str(raw.sourceDate),
   referencePricesNotLive:!!raw.referencePricesNotLive};
 }
 const fingerprint=t=>[date(t.data),ticker(t.ticker),str(t.tipo),val(t.quantidade).toFixed(8),
  val(t.preco).toFixed(8),val(t.cambio||1).toFixed(8),val(t.taxas).toFixed(8)].join('|');
 function distinct(items,key){const seen=new Set();return items.filter(item=>{
   const k=key(item);if(seen.has(k))return false;seen.add(k);return true;
 });}
 function merge(existing,validated){
  const old=existing||{},d=validated.data;
  const assetMap=new Map(arr(old.assets).map(a=>[ticker(a.ticker),a]));
  for(const a of d.assets){
   const previous=assetMap.get(a.ticker);
   assetMap.set(a.ticker,previous?{...a,...previous,id:previous.id||a.id,
      preco:val(previous.preco)>0?val(previous.preco):a.preco}:a);
  }
  const oldTx=arr(old.tx);
  const tx=distinct([...oldTx,...d.tx],fingerprint);
  const oldIncome=arr(old.incomes);
  const incomes=distinct([...oldIncome,...d.incomes],
   i=>[date(i.data),ticker(i.origem),str(i.tipo),val(i.valor).toFixed(2)].join('|'));
  const watchMap=new Map(arr(old.watchlist).map(w=>[ticker(w.ticker),w]));
  for(const w of d.watchlist)watchMap.set(w.ticker,{...watchMap.get(w.ticker),...w});
  const goals=distinct([...arr(old.goals),...d.goals],g=>str(g.id||g.nome));
  return {...old,assets:[...assetMap.values()],tx,incomes,goals,
   watchlist:[...watchMap.values()],
   premissas:{...(old.premissas||{}),...d.premissas},
   usd:val(old.usd)||d.usd,
   importInfo:{source:validated.source,sourceDate:validated.sourceDate,
    importedAt:new Date().toISOString(),referencePricesNotLive:validated.referencePricesNotLive,
    importedAssets:d.assets.length,importedTrades:d.tx.length,
    monitoredAssets:d.watchlist.length}};
 }
 function fromSheets(groups){
  const holdings=arr(groups.investments).slice(1),trades=arr(groups.operations).slice(1);
  const positions=arr(groups.portfolio).slice(1),studies=arr(groups.universe).slice(1);
  const dividends=arr(groups.dividends).slice(1),inputs=arr(groups.premises).slice(1);
  const quotes=new Map(positions.filter(r=>ticker(r[0])).map(r=>[ticker(r[0]),r]));
  const assets=holdings.filter(r=>ticker(r[0])&&val(r[3])>0).map(r=>{
   const t=ticker(r[0]),pr=quotes.get(t)||[],kind=str(r[2]).toUpperCase();
   return {id:'sheet-'+t,ticker:t,nome:str(r[1]),classe:kind.includes('FII')?'FII':
    kind.includes('ETF')?'ETF':kind.includes('BDR')?'Exterior':'Ação Brasil',
    moeda:str(pr[2]||'BRL').toUpperCase()==='USD'?'USD':'BRL',
    preco:Math.max(0,val(pr[9])),fontePreco:pr[15]||'Planilha de referência'};
  });
  const tx=trades.filter(r=>ticker(r[1])&&['Compra','Venda'].includes(str(r[2])))
   .map((r,i)=>({id:'sheet-op-'+(i+1),data:date(r[0]),ticker:ticker(r[1]),
    tipo:str(r[2]),quantidade:val(r[3]),preco:val(r[4]),cambio:val(r[5])||1,
    taxas:val(r[6]),observacao:str(r[9])}));
  const incomes=dividends.filter(r=>ticker(r[1])&&val(r[7])>0)
   .map((r,i)=>({id:'sheet-provento-'+(i+1),data:date(r[0]),origem:ticker(r[1]),
    tipo:str(r[2])==='Distribuição'?'Rendimento FII':str(r[2])||'Dividendo',
    valor:val(r[7]),observacao:str(r[8])}));
  const watchlist=studies.filter(r=>ticker(r[0])).map(r=>({
   ticker:ticker(r[0]),empresa:str(r[1]),mercado:str(r[2]),setor:str(r[3]),
   tese:str(r[4]),risco:str(r[5]),status:str(r[6])||'Monitorar'
  }));
  const k={};
  const premiseMap={'Aporte mensal':'aporteMensal','Capital inicial':'capitalInicialSimulacao',
   'Retorno adverso':'retornoAdversoAnual','Retorno base':'retornoBaseAnual',
   'Retorno otimista':'retornoOtimistaAnual','Anos':'anos',
   'Renda fixa':'rendaFixa','Brasil dividendos':'brasilDividendos',
   'ETF internacional':'etfInternacional','Brasil crescimento':'brasilCrescimento',
   'Tecnologia internacional':'tecnologiaInternacional'};
  for(const r of inputs){const name=str(r[0]),key=premiseMap[name];if(key){const raw=str(r[1]),value=val(r[1]);k[key]=raw.includes('%')?value/100:value}}
  if(!assets.length||!tx.length)throw Error('Não foram encontradas posições e compras na planilha');
  return validate({app:'Patrimonio360',origin:'Carteira de investimentos (Google Drive autorizado)',
   referencePricesNotLive:true,data:{assets,tx,incomes,goals:[],watchlist,premissas:k}});
 }
 const api={validate,merge,fromSheets,fingerprint};
 root.P360Portfolio=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
