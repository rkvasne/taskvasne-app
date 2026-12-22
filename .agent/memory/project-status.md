# 📊 Status do Projeto - Taskvasne

> **Última Atualização:** 22/12/2026  
> **Fase Atual:** Estável / Produção (v0.3.4)

---

## 🏗️ Arquitetura Atual

- **Frontend:** HTML5, CSS3 vanilla (design Windows 11 Fluent 2), Vanilla JavaScript ([renderer.js](file:///d:/Taskvasne/taskvasne-app/ui/renderer.js), [process-utils.js](file:///d:/Taskvasne/taskvasne-app/ui/process-utils.js), [qrcode.js](file:///d:/Taskvasne/taskvasne-app/ui/qrcode.js), [i18n.js](file:///d:/Taskvasne/taskvasne-app/ui/i18n.js))
- **Backend:** Rust + Tauri v2 modularizado ([lib.rs](file:///d:/Taskvasne/taskvasne-app/src-tauri/src/lib.rs), [models.rs](file:///d:/Taskvasne/taskvasne-app/src-tauri/src/models.rs), [classifier.rs](file:///d:/Taskvasne/taskvasne-app/src-tauri/src/classifier.rs), [processes.rs](file:///d:/Taskvasne/taskvasne-app/src-tauri/src/processes.rs), [unlocker.rs](file:///d:/Taskvasne/taskvasne-app/src-tauri/src/unlocker.rs), `win32/`)
- **Testes:** Jest ([tests/i18n.test.js](file:///d:/Taskvasne/taskvasne-app/tests/i18n.test.js), [tests/qrcode.test.js](file:///d:/Taskvasne/taskvasne-app/tests/qrcode.test.js), [tests/process-utils.test.js](file:///d:/Taskvasne/taskvasne-app/tests/process-utils.test.js)), Cargo tests ([src-tauri/src/lib.rs](file:///d:/Taskvasne/taskvasne-app/src-tauri/src/lib.rs))
- **Documentação & Landing:** [docs/](file:///d:/Taskvasne/taskvasne-app/docs/) (servido via Vercel)

---

## 📝 Histórico de Sessões

### 2026-12-22 — Release v0.3.4: Seletor PT/EN, Atalhos no Sobre, CPU Real Compartilhada, Refresh da Bandeja e IP Offline LAN

- **Versão v0.3.4:** Bump patch com `npm test` 29/29, `eslint` 0 erros, `cargo test` 18/18, `cargo clippy` 0 warnings, `audit:quality` e `verify:full` 100% conformes.
- **Melhorias #4 e #5 + Atalho 136:** adicionados seletor PT/EN e legenda de atalhos no modal Sobre, `SHARED_SYS` (`OnceLock<Mutex<System>>`) aquecido no startup para CPU % real, refresh instantâneo ao reabrir pela bandeja (`window-shown`) e fallback RFC1918 (sem link-local) para IP local offline no QR Code.
- **Aprendizado da release (fato):** a revisão independente (Atalho 136) identificou um race de timing entre `window-shown` e `document.hidden` no throttle do refresh da bandeja e um refresh duplicado dentro de `SHARED_SYS.get_or_init`, ambos corrigidos antes do commit.

### 2026-12-22 — Release v0.3.3: Landing Mobile, Alinhamento de Docs, Teclado na Lista e Drag & Drop no Unlocker

- **Versão v0.3.3:** Bump patch com `npm test` 29/29, `eslint` 0 erros, `cargo test` 16/16, `cargo clippy` 0 warnings, `audit:quality` e `verify:full` 100% conformes.
- **Melhorias 1, 2 e 3 (pós-Prompts 02 + 43):** corrigido header/demo mobile em `docs/styles.css`, alinhados `README.md`/`CONTRIBUTING.md`/`SECURITY.md`/`docs/index.html`, adicionada navegação completa por teclado (`↑`/`↓`/`→`/`←`/`Delete`) em `#port-list` e drag & drop nativo (`tauri://drag-drop`) no Unlocker.
- **Aprendizado da release (fato):** o diagnóstico paralelo read-only (Prompts 02 + 43) identificou bugs reais na landing mobile (`docs/styles.css` sem regra de exibição do `.mobile-menu-btn` em `≤768px`) e divergências acumuladas em `README.md`/`SECURITY.md`/`CONTRIBUTING.md` que não eram capturados por testes unitários.

### 2026-12-22 — Release v0.3.2: Redesign UI/UX (Atalho 105) e Janela Redimensionável 540×620

- **Versão v0.3.2:** Bump patch com `npm test` 29/29, `npm run lint` 0 erros, `cargo test` 16/16, `cargo clippy` 0 warnings, `audit:quality` e `verify:full` 100% conformes.
- **Janela & Layout:** ampliada para `540×620` redimensionável (`minWidth: 480`, `minHeight: 460`), topo enxugado e grid estrito de 1 linha (`Processo | Porta | Consumo | Tipo | Ações`) com ícones SVG monocromáticos.
- **Feedback, A11y & Performance:** substituição de 100% dos `alert()`/`window.confirm()` por toasts inline e modal de confirmação acessível, WCAG AA ≥ 4.5:1, focus trap + `Escape`, cache único de grupos, TTL nos probes HTTP e revisão independente Atalho 136 concluída.
- **Aprendizado da release (fato):** o verificador independente do Atalho 105 e o code review do Atalho 136 pegaram regressões sutis antes da publicação (`.action-btn.secondary` fixo em 32px, scroll do `#context-menu`, checagem de `KillResult.success` no Unlocker e confirmação para processos `system` no menu de contexto).

### 2026-12-22 — Release v0.3.1: Modularização do Backend Rust (Prompt 05) e Higiene de BOM

- **Versão v0.3.1:** Bump patch com `cargo test` 16/16, `cargo clippy` 0 warnings, `npm test` 29/29, `npm run lint` 0 erros, `audit:quality` 0 erros e `verify:full` 100% conforme.
- **Modularização (`src-tauri/src/`):** `lib.rs` reduzido de 2.697 para 476 linhas com separação em `models.rs`, `classifier.rs`, `processes.rs`, `unlocker.rs` e `win32/`.
- **Aprendizado da release (fato):** o `audit:quality` após o commit da `v0.3.0` revelou que edições manuais de Markdown sem restauração explícita de BOM deixam `AGENTS.md`/`README.md`/`CHANGELOG.md` sem BOM; rodar `validator-encoding.js --profile full --fix <arquivos>` antes do commit elimina a regressão.

### 2026-12-22 — Release v0.3.0: Gerenciador Unificado de Processos/Portas (Onda 1 + Onda 2), Sync Hub v0.14.3 e Atalho 136

- **Versão v0.3.0:** Bump minor com suíte completa verde (Jest 29/29, Cargo test 16/16, Clippy 0 warnings, ESLint 0 erros, `doctor:satellite` 37/37, `verify:full` 100% conforme).
- **Escopo Unificado (`get_processes`):** listagem de todos os processos/apps ativos com ou sem porta, filtros combináveis (`Todos` / `Com porta` / `Sem porta` + categorias), agrupamento expansível por aplicativo, ordenação por coluna, heatmap discreto, favoritos fixados (`localStorage`), encerramento graceful (`WM_CLOSE` assíncrono) e menu de contexto do Explorer (`--unlock`).
- **Correções de Busca e Segurança:** busca padrão livre de falso positivo em `C:\Users\<usuário>`, `FileDescription` via `version.dll`, CSP ajustada para ícones nativos e probes HTTP, sanitização de `innerHTML` e argumentos seguros em `open_in_vscode`.
- **Sincronização Hub v0.14.3 (Prompt 23) + Code Review Paralelo (Atalho 136):** `doctor:satellite` 37/37 OK, `AGENTS.md`/`GEMINI.md`/`README.md`/`CHANGELOG.md`/`docs/` alinhados.
- **Aprendizado da release (fato):** a revisão independente em paralelo (Atalho 136) capturou 3 achados críticos (CSP bloqueando `data:`/`localhost`, `innerHTML` sem escape e seção legada de Electron no `README.md`) e bugs sutis (race no `WM_CLOSE`, sort `port desc` com sem-porta no topo e `D:\"` no Explorer) que não haviam aparecido nos testes iniciais.

### 2026-10-10 — Release v0.2.4: Tipografia Encorpada Plus Jakarta Sans 800, Expansão do Hero e Higiene Janitor

- **Versão v0.2.4:** Bump patch com suíte de testes 100% verde (Jest 17/17, Cargo test 11/11, Clippy 0 warnings, ESLint 0 erros, Impeccable detect 0 anti-patterns, verify:full 100% conforme).
- **Refinamento Tipográfico de Alta Personalidade:** Adoção de `Plus Jakarta Sans` nos títulos com peso `800 ExtraBold` e tracking `-0.04em`, eliminando a fragilidade visual de fontes esguias em dark mode e unificando o design system com o corpo de texto.
- **Equilíbrio Espacial do Hero:** Expansão da largura do bloco textual do hero para `max-width: 700px` com gap adaptativo `clamp(32px, 4vw, 56px)`, preenchendo o vazio central e harmonizando a composição visual.
- **Auditoria de Qualidade Impeccable & UX (Prompt 40):** Navegação com rolagem suave e `scroll-padding-top: 72px`, anel `:focus-visible` de alto contraste, Skip Link para teclado, contraste WCAG AA >= 5.3:1 e triggers semânticos com atributos ARIA.
- **Auditoria de Alinhamento e Dívida Técnica (Prompts 20, 25, 43, 91):** Sincronização da versão no modal Sobre do app (`ui/index.html`), alinhamento de manifests (`package.json`, `Cargo.toml`, `tauri.conf.json`) e documentação (`README.md`, `docs/README.md`, `CHANGELOG.md`).

### 2026-10-10 — Release v0.2.3: Reformulação Profissional da Landing Page, Comparativo, Specs e FAQ

- **Versão v0.2.3:** Bump patch com suíte de testes 100% verde (Jest 17/17, Impeccable detect 0 anti-patterns, verify:full 100% conforme).
- **Reformulação Profissional da Landing Page (`docs/`):** Implementada nova arquitetura de informação no padrão Raycast/DevToys. Seção Comparativa visual (terminal manual arcaico vs 1 clique na bandeja), 6 pilares de funcionalidades detalhados, painel de especificações de engenharia e performance (RAM ~20MB vs Electron, cold start <300ms, instalador ~2.0MB, zero telemetria), central estruturada de download hub (instalador, MSI corporativo e standalone) e FAQ técnico com 4 perguntas essenciais de desenvolvedor.
- **Refinamento do Card de Autor e Apoio:** Atualização da imagem oficial do desenvolvedor com foto em alta resolução (`raphael-workspace-monitores3-nobg.png`), atualização da bio de portfólio para _Criador do Kvaslator, Printvasne e Taskvasne_ e ajuste de espaçamento harmônico com botão toggle para QR Codes Pix e PayPal.
- **Auditoria de Qualidade Impeccable & Acessibilidade:** 0 anti-patterns no `impeccable detect docs` (eliminação de halos fluorescentes, contraste WCAG AA > 5.5:1 e tipografia balanceada). Dicionário de tradução 100% bilíngue (`pt-BR` e `en`) cobrindo 128 tags sem chaves órfãs.

### 2026-10-09 — Release v0.2.2: Contraste Impeccable, Governança Hub v0.13.1 e Novos Executáveis

- **Versão v0.2.2:** Bump patch com suíte de testes 100% verde (Jest 17/17, Cargo test 11/11, Clippy 0 warnings, ESLint 0 erros, Prettier 100%, verify:full conforme).
- **Refinamento Impeccable de Contraste (`docs/`):** Contraste do rodapé legal (`.footer-bottom p`) ajustado para WCAG AA (> 5.5:1), mantendo 0 anti-patterns e 0 avisos consultivos no `impeccable detect`.
- **Sincronização de Governança Hub v0.13.1:** `AGENTS.md` e `GEMINI.md` sincronizados com a versão mais recente do Agents Hub.
- **Compilação e Disponibilização de Executáveis:** Gerados novos binários (`Taskvasne_0.2.2_x64-setup.exe`, `.msi` e binário autônomo) e publicados no GitHub Releases para download direto.

### 2026-10-09 — Release v0.2.1: Footer Status Bar, Refinamento Impeccable e Higiene Clippy

- **Versão v0.2.1:** Bump patch com suíte de testes 100% verde (Jest 17/17, Cargo test 11/11, Clippy 0 warnings, ESLint 0 erros, Prettier 100%, verify:full conforme).
- **Footer Status Bar no Desktop App:** Implementada barra de rodapé com dot de conexão em tempo real, resumo dinâmico (`Monitorando X portas` / `Monitoring X ports`) e pílulas dedicadas para contagem instantânea de sockets TCP e UDP. Ajustado grid para `82px 1fr 76px 54px 44px` evitando truncamento de badges de protocolo.
- **Refinamento Impeccable na Landing Page (`docs/`):** 0 anti-patterns e 0 avisos consultivos no `impeccable detect`. Paleta roxa preservada com contraste WCAG AA (> 5.5:1), eliminação de halos/glows fluorescentes e side-tabs de IA, correção de hierarquia de headings (`h3`) e copyright 2026.
- **Auditoria de Dívida Técnica e Alinhamento (Prompts 43+91):** Resolução integral de 8 warnings do `cargo clippy` no Rust, alinhamento rigoroso de versões nos manifestos e documentação.
- **Auditoria de Distribuição / Executáveis:** Identificado que executáveis locais estão prontos (`Taskvasne_0.2.0_x64-setup.exe` de 2.0MB), necessitando publicação de GitHub Release oficial para atender os links de download.
- **Auditoria Prompts 20+25 (Janitor):** Higiene de código sem dependências circulares, sem logs de debug, sem código morto e com documentação sincronizada.

### 2026-10-07 — Release v0.2.0: Ícones Oficiais Win32, Elevação UAC e Suporte UDP

- **Versão v0.2.0:** Bump minor com persistência e suíte completa de testes verdes (Jest 17/17, Cargo test 11/11, ESLint 0 erros, Prettier 100%, verify:full conforme).
- **Extração Nativa de Ícones Win32 (`win_icon`):** Módulo FFI em Rust com Shell API (`SHGetFileInfoW`, `GetIconInfo`, `GetDIBits`) gerando imagens Base64 BMP 32-bit com transparência e normalização de canal alpha para executáveis legados, exibidas diretamente na tabela.
- **Encerramento Elevado de Processos (UAC):** Comando `kill_process_elevated` com elevação sob demanda no Windows via PowerShell RunAs, oferecendo ação manual no menu de contexto e prompt de fallback para processos protegidos.
- **Suporte a Sockets UDP:** Detecção e listagem de conexões em escuta tanto em `TCP` quanto em `UDP`, com badges de protocolo estilizados.
- **Notificações Toast de Novas Portas Dev:** Alerta nativo do sistema operacional disparado em segundo plano quando novas portas de desenvolvimento são abertas.
- **Aprendizado da Release:** Ícones extraídos via Win32 Shell API com canal alpha nulo requerem normalização (preenchimento com 0xFF) para evitar transparência total no WebView2.

### 2026-09-29 — Release v0.1.6: Tabela Contínua Windows 11 e Code/Docs Janitor

- **Versão v0.1.6:** Bump de patch com persistência e suíte completa de testes verdes (Jest 17/17, Cargo test 9/9, Clippy 0 warnings, ESLint 0 erros, Impeccable detect 0 anti-patterns, verify:full 100% conforme).
- **Tabela Contínua de Alta Densidade (Estilo Windows 11 Task Manager):** Lista de portas reestruturada como tabela contínua com divisórias de 1px e altura de 31px, dobrando os processos visíveis sem rolagem (12-14 itens simultâneos).
- **Higiene Visual & Tipografia Impeccable:** Eliminação de caixas retangulares pesadas na porta (`:PORTA` limpo com health-dot de 4px), alinhamento geométrico de badges de categoria em Title Case (`Dev`, `Banco`, `App`, `Sistema`), botões de ação com realce no hover.
- **Auditoria Code & Docs Janitor (Prompts 20+25):** Limpeza de CSS órfão (`.meta-item`), sincronização de versões documentais (`docs/README.md`) e 100% de conformidade no `verify:full`.
- **Aprendizado da Release:** Grids contínuos com colunas de largura estrita reduzem fadiga visual e duplicam o espaço útil em relação a cartões empilhados (box-in-box).

### 2026-09-29 — Release v0.1.5: Menu de Contexto, Health Probes, QR Code Wi-Fi e Delta Watcher

- **Versão v0.1.5:** Bump de patch com suíte completa de testes verdes (Jest 18/18, Cargo test 9/9, Clippy 0 warnings, ESLint 0 erros, Impeccable detect 0 anti-patterns).
- **Menu de Contexto Rápido:** Abrir projeto diretamente no VS Code, Terminal (Windows Terminal ou PowerShell) ou Explorer via botão direito.
- **Health Probes com Sparklines:** Sondagem HTTP em background medindo latência RTT em milissegundos com sparklines inline dinâmicos.
- **Compartilhamento Wi-Fi / QR Code:** Descoberta de IP local e geração nativa em SVG de QR Code para teste imediato em dispositivos móveis.
- **Exportadores:** Exportação para tabela Markdown e gerador de arquivo de ambiente `.env.local`.
- **Delta Watcher de Sockets:** Reatividade instantânea com detecção em tempo real via Tauri IPC (`ports-changed`).
- **Limpeza de Zumbis / Órfãos:** Detecção e eliminação de processos Dev desvinculados de árvores ativas.
- **Auditoria Code & Docs Janitor (Prompts 20+25):** Limpeza de CSS órfão (`.meta-item`), sincronização de versões documentais (`docs/README.md`) e 100% de conformidade no `verify:full`.

### 2026-09-29 — Release v0.1.4: Desbloqueador de Pastas, Data Grid e Impeccable Polish

- **Versão v0.1.4:** Bump de patch com suite completa de testes verdes (Jest 14/14, Cargo test 7/7, Clippy 0 warnings, ESLint 0 erros, Impeccable detect 0 anti-patterns).
- **Desbloqueador de Pastas Presas:** Win32 Restart Manager API FFI + scanner de CWD para liberar diretórios e arquivos bloqueados.
- **Data Grid Alinhado:** Lista de processos reestruturada em 5 colunas estritas (`PORTA`, `PROCESSO`, `TIPO`, `PID`, `AÇÃO`) com cabeçalho de tabela e sub-linha de metadados.
- **Impeccable Design Polish:** Eliminação de 100% dos 13 anti-patterns detectados (remoção de glows artificiais, tipografia com piso mínimo de 11px/12px, tabular-nums e empty-states).
- **Ações em lote & Atalhos:** Botão `Parar Dev` (kill-all-dev com atalho `Ctrl+Shift+K`), `Ctrl+F` e `F5`.

### 2026-09-28 — Release v0.1.3: Sincronização, Higiene e Checkpoint

- Versão v0.1.3: Bump de patch com suite completa de testes verdes (Jest 14/14, Cargo test 5/5, Clippy 0 warnings).
- Sincronização com Hub v0.12.5 (canal repinado para 2da70f1f, 30/30 checks no `doctor:satellite`).
- Higiene no Rust (`src-tauri/src/lib.rs`), proteção de `*.exe` e `coverage/` no `.gitignore`.
- Remoção de artefato binário obsoleto da raiz e alinhamento de documentação.

### 2026-09-07 — Migração para Rust + Tauri v2

- Versão v0.1.2: Migração do app para Tauri v2 e Rust nativo.
- Sistema de internacionalização (pt-BR / en).
- Gerenciamento de portas e processos com baixo consumo de memória.

---

_Última atualização: 22/12/2026 • v0.3.4_
_Editado via: Antigravity | Modelo: Gemini Neon (Medium) | OS: Windows 11_
