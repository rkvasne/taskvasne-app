<div align="center">

<h1>💀 Taskvasne</h1>

<img src="icon.svg" width="256" height="256" alt="Taskvasne Icon">

**O gerenciador unificado de processos, portas e pastas presas para Windows 11.**  
_Controle rápido sobre apps abertos, servidores locais (Node.js, Docker, etc.) e pastas bloqueadas com design moderno._

[![Version](https://img.shields.io/badge/version-0.3.3-blue.svg?style=for-the-badge)](https://github.com/rkvasne/taskvasne/releases)
[![Rust](https://img.shields.io/badge/rust-1.77%2B-red.svg?style=for-the-badge)](https://www.rust-lang.org/)
[![Tauri](https://img.shields.io/badge/tauri-v2-yellow.svg?style=for-the-badge)](https://tauri.app/)
[![License](https://img.shields.io/badge/license-MIT-orange.svg?style=for-the-badge)](https://choosealicense.com/licenses/mit/)
[![Tests](https://img.shields.io/badge/tests-automated-brightgreen.svg?style=for-the-badge)](CONTRIBUTING.md#-testes)
[![Architecture](https://img.shields.io/badge/architecture-documented-brightblue.svg?style=for-the-badge)](#-arquitetura-e-boas-praticas)

[Sobre](#-sobre) • [Funcionalidades](#-funcionalidades) • [Instalação](#-instalação) • [Como Usar](#-como-usar) • [Documentação](#-documentação) • [Apoie o Projeto](#-apoie-o-projeto-opcional) • [Contribuição](CONTRIBUTING.md) • [Segurança](SECURITY.md) • [Changelog](CHANGELOG.md)

</div>

## 📖 Sobre

Taskvasne é um utilitário de bandeja ultra-leve para Windows 11 construído em **Rust** e **Tauri v2**, unificando gerenciamento de **processos/apps abertos**, **portas TCP/UDP locais** e **desbloqueador de pastas presas** em um binário nativo de alto desempenho (~8.6 MB, ~25 MB de RAM).

## ✨ Funcionalidades

- **Gerenciador Unificado de Processos e Portas (`get_processes`)**: Lista todos os aplicativos e processos ativos no Windows (com ou sem porta aberta), anexando portas TCP/UDP quando presentes.
- **Filtros Combináveis (`Todos` / `Com porta` / `Sem porta`)**: Combine recorte de rede com categorias (`Apps`, `Dev`, `Bancos`, `Sistema`), mantendo apps do usuário claramente separados de processos do Windows.
- **Agrupamento Expansível por Aplicativo**: Subprocessos do mesmo app (ex.: VS Code, Chrome, Antigravity IDE) são agrupados em uma linha com soma de RAM/CPU, contagem e expansão de filhos.
- **Busca Precisa com Prefixos**: Busca padrão apenas em nome amigável (`FileDescription`), executável, projeto, `:porta` e PID (evitando falsos positivos em `C:\Users\<usuário>`), com prefixos explícitos `path:`, `cmd:`, `pid:` e `:`.
- **Ordenação, Heatmap e Favoritos Fixados**: Cabeçalhos ordenáveis (`Processo`, `Porta`, `Consumo`, `Tipo`), destaque discreto para consumo alto de RAM/CPU e fixação de apps favoritos no topo (`localStorage`).
- **Encerramento Graceful → Force (`WM_CLOSE`)**: Tenta fechar janelas suavemente antes de forçar o encerramento (`TerminateProcess`), suportando encerramento de grupo ou processo individual.
- **Menu de Contexto no Windows Explorer**: Ative em 1 clique a opção _"Desbloquear com Taskvasne"_ no menu de contexto de pastas do Explorer (`HKCU`, sem exigir Admin) para inspecionar bloqueios diretamente via `--unlock`.

- **Ícones Oficiais dos Executáveis (Novo v0.2.0)**: Extração nativa de ícones 32-bit via Win32 Shell API em Base64 com cache de alta performance e exibição inline na tabela.
- **Encerramento Elevado via UAC (Novo v0.2.0)**: Suporte para encerrar processos protegidos ou do sistema com elevação sob demanda de privilégios de Administrador.
- **Suporte a Sockets UDP (Novo v0.2.0)**: Monitoramento completo de conexões em escuta tanto em `TCP` quanto em `UDP` com badges dedicados.
- **Notificação Toast de Novas Portas Dev (Novo v0.2.0)**: Alerta nativo instantâneo no Windows quando um novo servidor de desenvolvimento abre uma porta.
- **Menu de Contexto Rápido**: Botão direito para abrir projeto no VS Code, Terminal (Windows Terminal ou PowerShell) ou Explorer, além de copiar URL e comando cURL.
- **Monitoramento de Status e Latência**: Sondagem de conexões HTTP com medição de tempo de resposta (RTT) em tempo real.
- **Compartilhamento Wi-Fi / Rede Local com QR Code (Novo)**: Geração instantânea de URL com IP local e QR Code SVG autocontido para testar em smartphones ou outros dispositivos da LAN.
- **Exportação de Portas (Novo)**: Exporte rapidamente a tabela de portas ativas em Markdown ou gere variáveis de ambiente `.env.local` com um clique.
- **Delta Watcher de Sockets (Novo)**: Thread em background em Rust que detecta abertura/fechamento de portas instantaneamente sem depender exclusivamente de polling.
- **Encerramento de Processos Zumbis (Novo)**: Detecção e eliminação de processos Dev órfãos cujos processos-pai (VS Code, terminal) foram encerrados.
- **Desbloqueador de Pastas Presas**: Descubra e encerre processos que estão segurando pastas e impedindo renomear ou excluir, via Win32 Restart Manager API e scanner de CWD.
- **Data Grid Alinhado em 1 Linha**: Colunas estritas (`Processo`, `Porta`, `Consumo`, `Tipo` e ações) em janela redimensionável (`640×640`, mín. `560×480`) com linhas filhas na mesma ordem.
- **Botão Parar Dev**: Encerramento de todos os servidores de desenvolvimento ativos com um clique ou atalho `Ctrl+Shift+K`.
- **Motor Nativo Rust**: Varredura direta de sockets TCP em memória via APIs de sistema, sem processos externos lentos.
- **Ultra Leve**: Consumo mínimo de memória (~20-30 MB de RAM) e binário executável otimizado.
- **Busca Rápida**: Campo de pesquisa compacto para filtrar instantaneamente por porta (`:3000`), nome de processo ou pasta/caminho (`Ctrl+F`).
- **Categorização Automática**: Classificação inteligente em **Dev**, **Bancos de Dados**, **Apps** e **Sistema Windows**, com badges visuais e filtros rápidos por pílula.
- **Identificação Aprofundada**: Exibe o nome do projeto, pasta de trabalho (`cwd`), script em execução e métricas de consumo de memória/CPU.
- **Segurança Operacional**: Trava de confirmação de segurança para processos críticos do sistema operacional.
- **Design Impeccable Windows 11 & WCAG AA**: Interface frameless redimensionável, ícones SVG monocromáticos uniformes, contraste WCAG AA, toasts inline, modal de confirmação acessível, foco por teclado e `tabular-nums` nativo.
- **System Tray**: Vive silenciosamente na bandeja do sistema. Um clique para abrir, um clique para fechar.
- **Internacionalização**: Suporte completo a PT-BR e EN com troca em tempo real.
- **Modal Sobre**: Janela "Sobre" embutida com informações do aplicativo, links para GitHub, LinkedIn e site oficial.
- **Kill Process**: Encerre processos travados ou indesejados com um único clique e feedback visual suave.
- **Atualização Automática**: A lista de portas se atualiza automaticamente a cada 5 segundos com botão de refresh manual.
- **Click-to-Copy & Open**: Clique no número da porta para copiar `http://localhost:<porta>`, ou clique no nome do processo com porta para abrir no navegador padrão.
- **Instância Única**: Previne múltiplas janelas, focando a instância existente caso seja aberta novamente.

## 🔒 Segurança e Privacidade

- Resumo público: https://taskvasne.vercel.app/#security
- Detalhes técnicos e mudanças: [CHANGELOG.md](CHANGELOG.md)

## 👨‍💻 Desenvolvimento

### Pré-requisitos

- Rust 1.77+ (com `cargo` e `rustc`)
- Node.js 22+ instalado
- Windows 10 ou 11

### Configuração do Ambiente

Para setup completo, scripts, testes e fluxo de PR, veja [CONTRIBUTING.md](CONTRIBUTING.md).

### Scripts Disponíveis

```bash
npm run dev            # Inicia o app em modo desenvolvimento (Tauri Dev)
npm run build          # Gera os instaladores NSIS e MSI de release (Tauri Build)
npm test               # Executa testes unitários do Frontend (Jest)
cargo test --manifest-path src-tauri/Cargo.toml # Executa testes unitários do Rust
npm run lint           # Verifica qualidade do código JS
npm run format         # Formata código com Prettier
```

## 🚀 Instalação

### Pré-requisitos para Uso

- Windows 10 ou 11

### Download

Baixe a versão mais recente em [taskvasne.vercel.app](https://taskvasne.vercel.app) ou diretamente do GitHub:

**Opção 1: Via Site Oficial (Recomendado)**

Acesse [taskvasne.vercel.app](https://taskvasne.vercel.app) para baixar o instalador oficial.

**Opção 2: Direto das Releases do GitHub**

Acesse [GitHub Releases](https://github.com/rkvasne/taskvasne/releases/latest) e baixe o formato desejado:

- `Taskvasne_0.3.3_x64-setup.exe` (Instalador NSIS, ~2.0 MB)
- `Taskvasne_0.3.3_x64_en-US.msi` (Instalador MSI, ~3.1 MB)
- `taskvasne.exe` (Binário standalone portátil, ~9.0 MB)

**Instalação:**

1. Baixe o instalador (`.exe` ou `.msi`) ou utilize a versão portátil standalone.
2. Execute o Taskvasne. O aplicativo abre posicionado próximo à bandeja do sistema (System Tray) e permanece residente ao perder o foco.

## 🚀 Como Usar

1. Abra o `Taskvasne.exe`.
2. Aguarde a lista carregar ou pressione **F5** / clique em **Atualizar**.
3. Clique na porta para copiar `http://localhost:<porta>` ou no nome do processo para abrir no navegador.
4. Use **↑/↓** para navegar pela lista e **Delete** ou o botão **Parar** para encerrar processos.

## 🌐 Site (Documentação Web)

O site publicado em [taskvasne.vercel.app](https://taskvasne.vercel.app) é servido a partir da pasta `docs/`.

- A configuração de deploy/rotas está em `vercel.json`.
- Para pré-visualizar localmente, basta servir a pasta `docs/` via qualquer servidor estático.
    - Exemplo: `npx serve docs`

## 📚 Documentação

Consulte o índice central em [docs/README.md](docs/README.md).

### 📦 Distribuição e Arquitetura

#### Geração do Executável (Tauri v2 + Rust)

O projeto utiliza o motor nativo do **Tauri v2** acoplado ao compilador **Rust** para gerar binários otimizados, protegidos e compactos para Windows 10/11.

1. **Comando de Build:**

    ```bash
    npm run build
    ```

    Este comando compila o código Rust em modo release (`cargo build --release`) e empacota o executável e instaladores oficiais.

2. **Resultado:**
   Os artefatos finais são gerados em `src-tauri/target/release/`:
    - `taskvasne.exe`: Executável nativo standalone (~9.0 MB).
    - `bundle/nsis/Taskvasne_0.3.3_x64-setup.exe`: Instalador moderno NSIS (~2.0 MB).
    - `bundle/msi/Taskvasne_0.3.3_x64_en-US.msi`: Instalador MSI para ambientes corporativos (~3.1 MB).

#### Vantagens da Arquitetura Rust + Tauri v2 vs Electron:

- **Tamanho Reduzido:** O download caiu de ~114 MB (Electron ZIP) para apenas ~1.9 MB (instalador) e ~8.6 MB (standalone).
- **Consumo de Memória:** Queda drástica de ~180 MB para ~20-30 MB de RAM.
- **Segurança e Desempenho:** Inspeção nativa em memória via `sysinfo` e `netstat2`, sem criação de processos shell paralelos.
- **Distribuição Direta:** Releases distribuídas diretamente via GitHub Releases, eliminando dependência de Git LFS no repositório de código.

## ☕ Apoie o Projeto (Opcional)

Se o Taskvasne te ajuda no dia a dia e você quiser apoiar o desenvolvimento, você tem várias formas de contribuir financeiramente:

### 💳 Métodos de Doação

- **GitHub Sponsors** → https://github.com/sponsors/rkvasne
- **Mercado Pago** (Brasil) → https://link.mercadopago.com.br/kvasne
- **PayPal** (Internacional) → https://www.paypal.com/donate/?hosted_button_id=JJFQZK647286S
- **Pix** (Brasil) → `fa550c5d-fdaf-4484-b52b-760071fe524d`

### 📱 QR Codes (Pix / PayPal)

Escaneie para doação rápida via **Pix** ou **PayPal**:

<div align="center">

|                                       Pix                                        |                                         PayPal                                         |
| :------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------: |
| <img src="docs/landing/images/qr_pix.png" alt="QR Pix" width="150" height="150"> | <img src="docs/landing/images/qr_paypal.png" alt="QR PayPal" width="150" height="150"> |

</div>

### 🤝 Outras Formas de Apoio

Não tem condições financeiras? Sem problema! Você também pode ajudar:

- Contribuindo com **issues, PRs e sugestões** de melhoria
- Divulgando o projeto com amigos e na comunidade
- Reportando bugs e sugestões de features

> **Nota:** O Taskvasne permanece **100% open-source e gratuito**. Doações são completamente opcionais e ajudam a manter o ritmo de desenvolvimento e novas features.

## 🛠️ Tecnologias

- **Rust + Tauri v2**: Core nativo de baixa latência e consumo mínimo de RAM.
- **Win32 APIs (FFI)**: `sysinfo`, `netstat2`, Restart Manager (`Rstrtmgr.dll`), `version.dll` (`FileDescription`) e Shell API (`SHGetFileInfoW`).
- **Vanilla JS / HTML5 / CSS3**: Frontend leve no padrão Fluent Windows 11 sem overhead de framework pesado.
- **Jest + Cargo Test**: Suítes unitárias para lógica frontend e backend Rust.

## 🏛️ Arquitetura e Boas Práticas

### Estrutura do Projeto

```text
taskvasne/
├── src-tauri/               # Backend nativo Rust (Tauri v2)
│   ├── Cargo.toml           # Dependências Rust e metadados
│   ├── tauri.conf.json      # Configuração da janela, tray e empacotamento
│   └── src/
│       ├── main.rs          # Entrypoint Windows sem console
│       ├── lib.rs           # Tauri setup, tray, delta watcher, IPC e testes
│       ├── models.rs        # Structs IPC (ProcessInfo, PortInfo, LockedProcessInfo)
│       ├── classifier.rs    # Classificação, nomes amigáveis e detecção de órfãos
│       ├── processes.rs     # Listagem de processos/portas e encerramento graceful/force
│       ├── unlocker.rs      # Desbloqueador de pastas e menu de contexto Explorer
│       └── win32/           # FFI isolado (privilege, process, icon, version, restart_manager)
├── ui/                      # Frontend do App Desktop (HTML/CSS/JS)
│   ├── index.html           # Layout flyout, filtros, menu de contexto e modais
│   ├── styles.css           # Estilos Fluent Windows 11
│   ├── process-utils.js     # Busca, filtros, agrupamento, ordenação e heatmap (funções puras)
│   ├── renderer.js          # IPC bridge e renderizador reativo
│   ├── qrcode.js            # Gerador SVG de QR Code para compartilhamento LAN
│   └── i18n.js              # Internacionalização runtime (PT-BR/EN)
├── tests/                   # Testes unitários do frontend (Jest)
├── docs/                    # Landing page pública (Vercel)
└── package.json             # Scripts Tauri CLI e linters
```

### Princípios Implementados

- **Separação de Responsabilidades**: Módulos dedicados para cada funcionalidade
- **Constantes Nomeadas**: Todos os magic numbers substituídos por constantes
- **Logging Estruturado**: Sistema de logs com níveis (debug, info, error)
- **Funções Testáveis**: Lógica extraída em funções puras
- **Documentação JSDoc**: Todas as funções públicas documentadas
- **Segurança por Design**: Context isolation, input sanitization, CSP headers

## 📋 Processo de Release

Para criar uma nova versão do Taskvasne:

1. **Atualizar versão** em `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `ui/index.html` e `README.md`.
2. **Atualizar `CHANGELOG.md`** movendo os itens de `[Unreleased]` para `[X.Y.Z]`.
3. **Validar gates:**
    ```bash
    npm test
    npm run lint
    cargo test --manifest-path src-tauri/Cargo.toml
    cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
    npm run verify:full
    ```
4. **Gerar build de release Tauri (NSIS + MSI + standalone):**
    ```bash
    npm run build
    ```
    Os instaladores ficam em `src-tauri/target/release/bundle/`.
5. **Publicar tag e anexar binários no GitHub Releases:**
    ```bash
    git tag -a vX.Y.Z -m "Release vX.Y.Z"
    git push origin main --follow-tags
    ```

## 🤝 Contribuindo

Contribuições são bem-vindas! Veja o [CONTRIBUTING.md](CONTRIBUTING.md) para orientações completas.

Veja o [CHANGELOG.md](CHANGELOG.md) para histórico completo de mudanças.

### 📚 Documentação Adicional

- [CHANGELOG.md](CHANGELOG.md) - Histórico de mudanças
- [ISSUES.md](ISSUES.md) - Diagnósticos pendentes
- [CONTRIBUTING.md](CONTRIBUTING.md) - Guia de contribuição

## 👨‍💻 Autor

Desenvolvido por **Raphael Kvasne**.

- 🌐 **Projeto**: [taskvasne.vercel.app](https://taskvasne.vercel.app)
- 👨‍💻 **Portfolio**: [kvasne.com](https://kvasne.com)
- 📧 **Email**: [raphael@kvasne.com](mailto:raphael@kvasne.com)
- 💼 **LinkedIn**: [Raphael Kvasne](https://www.linkedin.com/in/rkvasne/)

## 📄 Licença

Este projeto está licenciado sob a licença MIT - veja o arquivo [LICENSE.md](LICENSE.md) para detalhes.
