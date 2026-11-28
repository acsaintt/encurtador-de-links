# Encurtador de links

Transforme URLs enormes em links curtos e acompanhe quantas vezes cada um foi clicado.
Feito com **Node.js**, **Express**, **SQLite** (módulo nativo `node:sqlite`, sem dependências externas) e JavaScript puro no front-end.

## Funcionalidades

- Encurta qualquer link `http`/`https` com um código aleatório de 6 caracteres
- Apelido personalizado opcional (ex.: `seusite.com/meu-portfolio`)
- Contador de cliques e gráfico dos últimos 7 dias, salvos em SQLite
- Histórico de links por navegador (ninguém vê os links de outras pessoas)
- Validação de URL, bloqueio de links para o próprio encurtador e limite de criação por IP
- Tema claro/escuro automático e layout responsivo

## Como rodar

Requisitos: [Node.js](https://nodejs.org) 22.5 ou superior (recomendado: versão LTS atual).

```bash
git clone https://github.com/SEU-USUARIO/encurtador-de-links.git
cd encurtador-de-links
npm install
npm start
```

Abra http://localhost:3000.

Para desenvolvimento com reinício automático: `npm run dev`.

## Configuração

Copie `.env.example` para `.env` se quiser mudar algo (o projeto lê as variáveis do ambiente):

| Variável      | Padrão              | Descrição                                                      |
|---------------|---------------------|----------------------------------------------------------------|
| `PORT`        | `3000`              | Porta do servidor                                              |
| `BASE_URL`    | detectada           | URL pública usada nos links curtos (ex.: `https://meusite.com`) |
| `DB_PATH`     | `./data/links.db`   | Caminho do arquivo SQLite                                      |
| `TRUST_PROXY` | `0`                 | Use `1` atrás de proxy reverso, para o limite por IP funcionar |

Exemplo: `PORT=8080 BASE_URL=https://meusite.com npm start`

## API

### `POST /api/links`

```json
{ "url": "https://exemplo.com/um/caminho/enorme", "alias": "meu-link" }
```

`alias` é opcional. Resposta `201`:

```json
{
  "code": "meu-link",
  "url": "https://exemplo.com/um/caminho/enorme",
  "clicks": 0,
  "createdAt": "2026-11-28T12:00:00Z",
  "shortUrl": "http://localhost:3000/meu-link"
}
```

### `GET /api/links?codes=abc123,meu-link`

Retorna os links com os códigos informados, com a contagem de cliques.

### `GET /api/links/:code`

Retorna o link e `daily`, os cliques por dia nos últimos 7 dias.

### `GET /:code`

Redireciona (302) para a URL original e registra o clique.

## Estrutura

```
├── server.js        # Servidor Express: API e redirecionamento
├── db.js            # Conexão SQLite, tabelas e consultas
├── public/          # Front-end (HTML, CSS e JS)
│   ├── index.html
│   ├── style.css
│   └── app.js
├── data/            # Banco SQLite (criado automaticamente, fora do Git)
├── .env.example
└── package.json
```

## Banco de dados

Duas tabelas, criadas automaticamente na primeira execução:

- `links` — `id`, `code`, `url`, `clicks`, `created_at`
- `clicks` — `id`, `link_id`, `clicked_at`, `referrer` (apenas o domínio de origem)

## Publicando online

O SQLite grava em arquivo, então escolha um serviço com **disco persistente**
(Render, Railway, Fly.io ou uma VPS) e aponte `DB_PATH` para esse disco.
Em plataformas com sistema de arquivos efêmero, os dados somem a cada deploy.
Defina `BASE_URL` com o domínio final e `TRUST_PROXY=1`.

## Ideias para evoluir

- Contas de usuário para gerenciar e apagar links
- Data de expiração por link
- QR Code para cada link curto
- Testes automatizados

## Licença

[MIT](LICENSE)
