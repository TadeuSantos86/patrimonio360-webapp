# Patrimônio 360 — regras de automação e privacidade (v2.5.0)

## Fonte das posições
- Investimentos privados não são publicados no repositório público.
- A atualização do WebApp atualiza somente o **código**, não os dados privados.
- Para importar as operações, use o arquivo JSON privado na aba Dados e backup ou autorize o acesso direto via OAuth do Google na aba Google Drive.
- Importação sempre solicita confirmação, mescla registros, evita duplicatas idênticas e salva uma cópia local anterior. É possível desfazer a última importação.
- O WebApp não faz operações na corretora.

## Google Sheets
- O titular pode vincular o ID de sua planilha privada no navegador por um link com fragmento `#p360-sheet=<id>`. Esse fragmento não é enviado ao servidor HTTP e é removido do histórico após ser salvo no dispositivo.
- Depois de autorizar o Google OAuth, a primeira leitura de P360_Sync recupera a carteira automaticamente apenas quando o armazenamento local está vazio; dados locais existentes nunca são substituídos silenciosamente.
- A importação direta lê seis abas da planilha fornecida pelo usuário: Meus Investimentos, Operações, Carteira, Universo 30 Ações, Dividendos e Premissas.
- A sincronização do estado do aplicativo usa **outra aba**, P360_Sync, no arquivo escolhido pelo titular.
- A sincronização automática permanece **desligada** até o usuário autorizar Google e ativar expressamente a opção.
- Com a aba P360_Sync ausente, ela é criada somente quando o usuário solicita envio ou habilita a sincronização.
- Operações, proventos, watchlist e premissas são sincronizados. Os preços de referência podem estar desatualizados.
- Resolução de conflitos bloqueia o envio automático quando a cópia remota mudou; escolher a versão é uma ação explícita.
- A sincronização exige WebApp aberto, internet e token OAuth vigente; não é tarefa de servidor permanente.

## Atualizações PWA
- O mesmo domínio HTTPS, mesmo escopo e mesma instalação devem ser preservados.
- O service worker verifica rede primeiro e mantém cache para acesso offline; revisões incrementam versão do cache.
- A verificação de nova versão acontece com o app aberto; atualizações de arquivos não apagam localStorage.
- Dados locais podem ser perdidos se o usuário limpar dados do navegador ou trocar aparelho; manter backup privado.

## Render
- O serviço está configurado com autoDeploy=yes na branch main e foi observado acionando `new_commit` diretamente após novos commits.
- O `postinstall` executa `npm test` no build do Render. Alterações que reprovarem os testes bloqueiam a construção da versão antes de entrar em produção.
- Se novos commits não resultarem em publicação, é necessário verificar a integração do Git com Render e validar o commit implantado antes de anunciar uma versão.
- A verificação objetiva inclui GET /api/version e GET /api/health.

## Testes
- Execute npm test para testes de importação, duplicação e integridade de automação.
- Execute node --check nos arquivos JavaScript editados.
- Nenhum teste inclui dados financeiros particulares ou credenciais reais.
