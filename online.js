"use strict";
// Patrimonio360 V2: live data, explicit provenance, Google Sheets OAuth/Sync.
// Works with Node backend (/api) or attempts direct public endpoints in static hosting.
let lastBcbUsd=null, googleToken=null, googleLastSeen=null, googleSyncedRevision=null, googleBusy=false, syncTimer=null, refreshTimer=null;
const googleIdKey='p360_google_client_id',googleSheetKey='p360_sheet_id';
const spreadsheetDefault='';
const sheetLinkPrefix='#p360-sheet=';
function consumePrivateSheetLink(){
 const hash=location.hash||'';
 if(!hash.startsWith(sheetLinkPrefix))return false;
 let id;try{id=decodeURIComponent(hash.slice(sheetLinkPrefix.length)).trim()}catch{return false}
 if(!/^[A-Za-z0-9_-]{20,}$/.test(id)){show('googleStatus','O link de vinculação da planilha está inválido.','bad');return false}
 localStorage.setItem(googleSheetKey,id);
 try{history.replaceState(null,'',location.pathname+location.search)}catch{}
 return true;
}

const sheetTab='P360_Sync';
const show=(id,msg,cls='muted')=>{const e=document.getElementById(id);if(e){e.className=cls;e.textContent=msg}};
const nowBR=()=>new Date().toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'medium'});
const v2number=x=>{const n=Number(String(x??'').replace(',','.'));return Number.isFinite(n)?n:null};
const pct=v=>v==null?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
async function jsonFetch(url,options={}){const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),12000);try{let resp=await fetch(url,{...options,signal:ctl.signal,cache:'no-store'});const text=await resp.text();let obj;try{obj=JSON.parse(text)}catch{throw Error('Servidor não retornou JSON válido ('+resp.status+')')}if(!resp.ok)throw Error((typeof obj.error==='string'?obj.error:obj.error?.message)||('HTTP '+resp.status));return obj}finally{clearTimeout(timer)}}
async function macroSeries(code){const url=`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados/ultimos/5?formato=json`;const rows=await jsonFetch(url);if(!Array.isArray(rows)||!rows.length)throw Error('Sem observações');const r=rows[rows.length-1];return {value:v2number(r.valor),data:r.data,source:'api.bcb.gov.br',fetchedAt:new Date().toISOString()}}
async function refreshMacro(){show('macroStatus','Consultando dados oficiais...');const button=document.getElementById('refreshMacro');button.disabled=true;try{
  let entries;try{const all=await jsonFetch('./api/macro');entries=all.series;if(!entries)throw Error('API incompleta')}catch(e){const out=await Promise.allSettled([macroSeries(432),macroSeries(433),macroSeries(1)]);entries={selic:out[0].status==='fulfilled'?out[0].value:null,ipca:out[1].status==='fulfilled'?out[1].value:null,usd:out[2].status==='fulfilled'?out[2].value:null};if(!Object.values(entries).some(Boolean))throw Error('Fontes inacessíveis pelo navegador. Publique com o servidor Node do pacote. '+e.message)}
  for(const [key,id,did,unit] of [['selic','selicCard','selicDate','% a.a.'],['ipca','ipcaCard','ipcaDate','% mês'],['usd','usdCard','usdDate','BRL/USD']]){const d=entries[key];document.getElementById(id).textContent=d?.value!=null?(key==='usd'?money(d.value):pct(d.value)):'Indisponível';document.getElementById(did).textContent=d?.data?'Referência: '+d.data+' · Banco Central':'Dado não obtido'}lastBcbUsd=entries.usd?.value>0?entries.usd.value:null;document.getElementById('applyUsd').disabled=!lastBcbUsd;
  show('macroStatus','Consulta: '+nowBR()+' · Fonte: Banco Central do Brasil. Verifique a data de cada série.','ok');
}catch(e){show('macroStatus','Falha na consulta ao BCB: '+e.message,'bad')}finally{button.disabled=false}}
async function refreshQuotes(){const b=document.getElementById('refreshQuotes');b.disabled=true;show('quotesStatus','Consultando provedor de cotações...');const tickers=state.assets.filter(a=>a.moeda==='BRL'&&/^[A-Z]{4}[0-9]{1,2}$/.test(a.ticker)).map(a=>a.ticker);
if(!tickers.length){show('quotesStatus','Nenhuma ação brasileira cadastrada para consulta.','stale');b.disabled=false;return}
let done=0,failed=[];for(let i=0;i<tickers.length;i+=8){let group=tickers.slice(i,i+8);try{let res;try{res=await jsonFetch('./api/quotes?tickers='+encodeURIComponent(group.join(',')))}catch{res=await jsonFetch('https://brapi.dev/api/quote/'+group.join(','))}const items=res.results||[];for(const item of items){let a=state.assets.find(z=>z.ticker===item.symbol);const price=v2number(item.regularMarketPrice);if(a&&price!=null&&price>0){a.preco=price;a.priceSource='brapi.dev';a.priceUpdatedAt=item.regularMarketTime||new Date().toISOString();done++}}for(const tick of group)if(!items.some(x=>x.symbol===tick&&v2number(x.regularMarketPrice)>0))failed.push(tick)}catch(e){failed.push(...group)}}
if(done){save()}show('quotesStatus',`${done} atualizado(s). ${failed.length?'Sem dado válido: '+failed.join(', ')+'. ':''}Consulta: ${nowBR()}. Cotações podem ser atrasadas.`,failed.length?'stale':'ok');renderPricesProvenance();b.disabled=false}
function renderPricesProvenance(){const el=document.getElementById('quoteList');el.innerHTML='<table><thead><tr><th>Ativo</th><th>Preço cadastrado</th><th>Fonte</th><th>Referência</th></tr></thead><tbody>'+state.assets.map(a=>`<tr><td>${esc(a.ticker)}</td><td>${Number(a.preco).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:4})} ${esc(a.moeda)}</td><td>${esc(a.priceSource||'Manual')}</td><td>${esc(a.priceUpdatedAt||'Não informado')}</td></tr>`).join('')+'</tbody></table>';
  const pos=positions(),arr=state.assets.map(a=>({a,v:(pos[a.ticker]?.qty||0)*num(a.preco)*(a.moeda==='USD'?state.usd:1)})),total=arr.reduce((s,x)=>s+x.v,0);
  const insights=[];if(!state.assets.length)insights.push('Cadastre seus ativos e operações para receber alertas de concentração e de atualização de preços.');if(total>0){for(const o of arr.filter(x=>x.v/total>.35))insights.push(`${o.a.ticker} representa ${(o.v/total*100).toFixed(1)}% da carteira — concentração superior ao alerta configurado de 35%.`);if(state.incomes.length===0)insights.push('Não há proventos registrados. Isso não significa que sua carteira não gere renda.');}
  let stale=arr.filter(x=>x.v>0&&(!x.a.priceUpdatedAt||(Date.now()-new Date(x.a.priceUpdatedAt).getTime()>1000*60*60*24*7)));if(stale.length)insights.push(stale.length+' posição(ões) com preço manual/sem atualização comprovada na última semana.');document.getElementById('insights').innerHTML=insights.length?insights.map(x=>'<div class="info-line">'+esc(x)+'</div>').join(''):'<span class="ok">Nenhuma regra de alerta disparada nos registros atuais.</span>';
}
async function refreshCvm(){show('cvmStatus','Consultando catálogo oficial CVM...');try{const data=await jsonFetch('./api/cvm');show('cvmStatus',`Catálogo oficial consultado em ${nowBR()}. Conjunto: ${data.title||'Informe Diário de Fundos'}. Atualização do catálogo: ${data.metadataModified||'não informada'}.`, 'ok')}catch(e){show('cvmStatus','Integração automática do catálogo CVM requer o servidor Node. Consulte os links oficiais acima. '+e.message,'stale')}}
function googleConfig(){return {clientId:document.getElementById('googleClientId').value.trim(),sheetId:document.getElementById('googleSheetId').value.trim()}}
function googleSettingsSave(){const c=googleConfig();localStorage.setItem(googleIdKey,c.clientId);localStorage.setItem(googleSheetKey,c.sheetId)}
async function sheetsApi(path,opts={}){if(!googleToken)throw Error('Conecte sua conta Google primeiro');const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(googleConfig().sheetId)+path;try{return await jsonFetch(url,{...opts,headers:{Authorization:'Bearer '+googleToken,'Content-Type':'application/json',...(opts.headers||{})}})}catch(e){if(/401|UNAUTHENTICATED|invalid authentication/i.test(e.message)){googleToken=null;show('googleStatus','Autorização Google expirada. Conecte novamente.','stale')}throw e}}
function readDataRows(values){const groups={assets:[],tx:[],incomes:[],goals:[],watchlist:[]};let meta={initialized:false,updatedAt:''};for(const [kind,id,raw] of values){if(kind==='meta'){try{meta={...meta,...JSON.parse(raw)}}catch{};continue}if(!(kind in groups)||!raw)continue;let item;try{item=JSON.parse(raw)}catch{throw Error('Dado corrompido no Google Sheets (ID '+id+')')}if((item?.id&&String(item.id)===String(id))||(kind==='watchlist'&&String(item?.ticker||'')===String(id)))groups[kind].push(item)}return {meta,groups}}
async function ensureSyncSheet(create=false){
 const result=await sheetsApi('?fields=sheets(properties(sheetId,title,gridProperties))');
 const found=result.sheets?.find(x=>x.properties?.title===sheetTab)?.properties;
 if(found)return found;
 if(!create)return null;
 const resultCreate=await sheetsApi(':batchUpdate',{method:'POST',
  body:JSON.stringify({requests:[{addSheet:{properties:{title:sheetTab,
   gridProperties:{rowCount:3500,columnCount:4}}}}]})});
 return resultCreate.replies?.[0]?.addSheet?.properties;
}
async function remoteRead(){
 const target=await ensureSyncSheet(false);
 if(!target)return readDataRows([]);
 const r=await sheetsApi('/values/'+encodeURIComponent("'"+sheetTab+"'!A1:D3000"));
 return readDataRows((r.values||[]).slice(1));
}
function recordsToRows(){const updatedAt=state.updatedAt||new Date().toISOString();let rows=[['TIPO','ID','JSON','ATUALIZADO_EM'],['meta','p360_v2',JSON.stringify({schema:4,initialized:true,updatedAt,usd:state.usd,premissas:state.premissas||{},importInfo:state.importInfo||null}),(new Date()).toISOString()]];for(const type of ['assets','tx','incomes','goals','watchlist']){for(const item of (state[type]||[])){const raw=JSON.stringify(item);if(raw.length>42000)throw Error('Um registro excedeu o tamanho máximo permitido');rows.push([type,item.id||(type==='watchlist'?item.ticker:''),raw,updatedAt])}}if(rows.length>2999)throw Error('Limite de 2998 registros alcançado; é necessária paginação');return rows}
async function syncPush(force=false){if(!googleToken||googleBusy)return;googleBusy=true;show('googleStatus','Verificando alterações e enviando à planilha...');try{const remote=await remoteRead();const v=remote.meta.updatedAt||'';if(!force&&remote.meta.initialized&&googleLastSeen!==null&&v!==googleLastSeen){show('googleStatus','Conflito: outro aparelho mudou a planilha. Importe ou decida enviar manualmente.','bad');return}if(!force&&remote.meta.initialized&&googleLastSeen===null&&v&&v!==state.updatedAt){show('googleStatus','Existe conteúdo remoto diferente. Use Baixar ou Enviar manualmente para decidir.','stale');return}
const target=await ensureSyncSheet(true);if(!target)throw Error('Não foi possível criar ou abrir a aba P360_Sync');const sheetId=target.sheetId;const rows=recordsToRows();const rowCount=Math.min(3000,target.gridProperties.rowCount);if(rows.length>rowCount)throw Error('Limite de linhas da planilha excedido');const colVals=rows.map(row=>({values:row.map(value=>({userEnteredValue:{stringValue:String(value)}}))}));await sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[{updateCells:{range:{sheetId,startRowIndex:0,endRowIndex:rowCount,startColumnIndex:0,endColumnIndex:4},rows:colVals,fields:'userEnteredValue'}}]})});googleLastSeen=state.updatedAt;googleSyncedRevision=state.updatedAt;show('googleStatus','Sincronizado com a planilha às '+nowBR(),'ok');show('syncLast','Último envio confirmado: '+nowBR())}catch(e){show('googleStatus','Erro de sincronização: '+e.message,'bad')}finally{googleBusy=false}}
async function syncPull(force=false){if(!googleToken||googleBusy)return;googleBusy=true;show('googleStatus','Lendo dados da planilha...');try{const remote=await remoteRead();if(!remote.meta.initialized){show('googleStatus','A aba P360_Sync está vazia; nada a importar.','stale');googleLastSeen=remote.meta.updatedAt||'';return}if(!force&&googleSyncedRevision!==state.updatedAt&&state.updatedAt&&remote.meta.updatedAt!==state.updatedAt){show('googleStatus','Há dados locais ainda não enviados. Escolha manualmente se deseja substituí-los.','stale');return}const remoteState={...initialState(),...remote.groups,premissas:remote.meta.premissas||{},importInfo:remote.meta.importInfo||null,usd:Number(remote.meta.usd)||state.usd,updatedAt:remote.meta.updatedAt};state=remoteState;localStorage.setItem(key,JSON.stringify(state));render();applyImportedPremissas();renderPricesProvenance();googleLastSeen=remote.meta.updatedAt;googleSyncedRevision=state.updatedAt;show('googleStatus','Dados recebidos da planilha às '+nowBR(),'ok');show('syncLast','Último recebimento confirmado: '+nowBR())}catch(e){show('googleStatus','Erro ao ler a planilha: '+e.message,'bad')}finally{googleBusy=false}}
function queueSheetSync(){if(!googleToken||localStorage.getItem('p360_auto_sync')!=='true')return;clearTimeout(syncTimer);syncTimer=setTimeout(()=>{if(!googleBusy)syncPush();else queueSheetSync()},1800)}
async function importInvestmentsFromGoogle(){
 const status=(msg)=>show('investmentImportStatus',msg,'muted');
 if(!googleToken){status('Autorize a sua conta Google acima antes de importar.');return}
 const btn=document.getElementById('importInvestmentsFromGoogle');btn.disabled=true;
 status('Lendo operações e posições diretamente da sua planilha privada...');
 try{
  const ranges={
   investments:"'Meus Investimentos'!A1:E110",
   operations:"'Operações'!A1:J510",
   portfolio:"'Carteira'!A1:P110",
   universe:"'Universo 30 Ações'!A1:L110",
   dividends:"'Dividendos'!A1:I510",
   premises:"'Premissas'!A1:C110"
  };
  const query=new URLSearchParams({valueRenderOption:'FORMATTED_VALUE'});
  for(const v of Object.values(ranges))query.append('ranges',v);
  const data=await sheetsApi('/values:batchGet?'+query.toString());
  if(!Array.isArray(data.valueRanges)||data.valueRanges.length!==6)throw Error('Abas da planilha não encontradas');
  const groups={};Object.keys(ranges).forEach((k,i)=>groups[k]=data.valueRanges[i].values||[]);
  const prepared=P360Portfolio.fromSheets(groups);
  if(applyPortfolioImport(prepared))status('Carteira importada diretamente com autorização Google. Nenhum dado foi publicado.');
  else status('Importação cancelada. Seus dados anteriores permanecem no aparelho.');
 }catch(e){show('investmentImportStatus','Erro ao importar: '+e.message,'bad')}
 finally{btn.disabled=false}
}

function connectGoogle(){const cfg=googleConfig();if(!cfg.clientId.endsWith('.apps.googleusercontent.com')||!cfg.sheetId){show('googleStatus','Informe Client ID OAuth válido e ID da planilha.','bad');return}if(!window.google?.accounts?.oauth2){show('googleStatus','Biblioteca de autenticação Google indisponível. Verifique a conexão e recarregue.','bad');return}googleSettingsSave();const client=google.accounts.oauth2.initTokenClient({client_id:cfg.clientId,scope:'https://www.googleapis.com/auth/spreadsheets',callback:async r=>{if(r.error){show('googleStatus','Google não autorizou: '+r.error,'bad');return}googleToken=r.access_token;
googleLastSeen=null;
show('googleStatus','Google autorizado. Verificando a carteira privada, sem enviar alterações…','ok');
try{
 const remote=await remoteRead();
 const emptyLocal=state.assets.length===0&&state.tx.length===0&&state.incomes.length===0&&state.goals.length===0&&(!state.watchlist||state.watchlist.length===0);
 if(emptyLocal&&remote.meta.initialized){
   await syncPull(true);
   show('googleStatus','Carteira privada recebida do Google Drive. Dados salvos neste aparelho.','ok');
 }else if(remote.meta.initialized){
   show('googleStatus','Google autorizado. A planilha possui registros; seus dados locais foram preservados. Use Baixar/Enviar para reconciliar manualmente ou Importar investimentos para mesclar.','ok');
 }else{
   show('googleStatus','Google autorizado. A aba P360_Sync está vazia; você pode importar a carteira original.','stale');
 }
}catch(e){show('googleStatus','Google autorizado, mas não foi possível ler a planilha privada: '+e.message,'stale')}}});client.requestAccessToken({prompt:'consent'})}
function initP360Online(){const privateSheetLinked=consumePrivateSheetLink();const autoSync=document.getElementById('autoSyncEnabled');autoSync.checked=localStorage.getItem('p360_auto_sync')==='true';autoSync.onchange=()=>{localStorage.setItem('p360_auto_sync',autoSync.checked?'true':'false');show('googleStatus',autoSync.checked?'Automação ativada. Envio apenas quando o Google estiver autorizado.':'Sincronização automática desativada.','muted');if(autoSync.checked)queueSheetSync()};document.getElementById('importInvestmentsFromGoogle').onclick=importInvestmentsFromGoogle;document.getElementById('googleClientId').value=localStorage.getItem(googleIdKey)||'';document.getElementById('googleSheetId').value=localStorage.getItem(googleSheetKey)||spreadsheetDefault;if(privateSheetLinked)show('googleStatus','Planilha privada vinculada neste dispositivo. Falta autorizar sua conta Google com um Client ID OAuth.','ok');document.getElementById('refreshMacro').onclick=refreshMacro;document.getElementById('refreshQuotes').onclick=refreshQuotes;document.getElementById('refreshCvm').onclick=refreshCvm;document.getElementById('applyUsd').onclick=()=>{if(!lastBcbUsd)return;if(confirm('Usar '+lastBcbUsd.toFixed(4)+' BRL/USD como taxa de referência? Isto não representa seu câmbio efetivo.')){state.usd=lastBcbUsd;save()}};document.getElementById('connectGoogle').onclick=connectGoogle;document.getElementById('disconnectGoogle').onclick=()=>{if(googleToken&&window.google?.accounts?.oauth2)google.accounts.oauth2.revoke(googleToken,()=>{});googleToken=null;googleLastSeen=null;show('googleStatus','Sessão Google desconectada. Seus dados locais permanecem aqui.','muted')};document.getElementById('pullGoogle').onclick=async()=>{if(!googleToken)return show('googleStatus','Conecte sua conta Google primeiro.','stale');if(confirm('Substituir todos os registros locais pelos dados do Google Sheets? Faça backup antes.')){await syncPull(true)}};document.getElementById('pushGoogle').onclick=async()=>{if(!googleToken)return show('googleStatus','Conecte sua conta Google primeiro.','stale');if(confirm('Substituir os dados da aba P360_Sync pelo conteúdo deste dispositivo?')){googleLastSeen=(await remoteRead()).meta.updatedAt||'';await syncPush(true)}};renderPricesProvenance();refreshMacro();refreshTimer=setInterval(()=>{refreshMacro();refreshQuotes();if(googleToken&&!googleBusy)checkRemoteChanges()},15*60*1000);setInterval(()=>{if(googleToken&&!googleBusy)checkRemoteChanges()},2*60*1000)}
async function checkRemoteChanges(){try{const remote=await remoteRead();if(!remote.meta.initialized||remote.meta.updatedAt===googleLastSeen)return;if(googleSyncedRevision===state.updatedAt){googleLastSeen=remote.meta.updatedAt;await syncPull(true)}else show('googleStatus','Alteração detectada em outro dispositivo. Seus dados locais estão diferentes; escolha uma versão.','stale')}catch(e){show('googleStatus','Falha ao conferir atualizações remotas: '+e.message,'stale')}}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initP360Online);else initP360Online();
