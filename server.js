'use strict';

const crypto = require('crypto');
const path = require('path');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { createLink, getLink, getLinks, registerClick, getDailyClicks } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const CODE_LENGTH = 6;
const MAX_URL_LENGTH = 2048;
const RESERVED = new Set(['api', 'admin', 'static', 'public', 'assets', 'favicon', 'robots']);
const ALIAS_REGEX = /^[A-Za-z0-9_-]{3,30}$/;
const CODE_REGEX = /^[A-Za-z0-9_-]{1,30}$/;

const app = express();
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

// ---------- utilidades ----------

function baseUrl(req) {
  const fixed = (process.env.BASE_URL || '').trim().replace(/\/+$/, '');
  return fixed || `${req.protocol}://${req.get('host')}`;
}

function generateCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return code;
}

function serialize(link, req) {
  return {
    code: link.code,
    url: link.url,
    clicks: link.clicks,
    createdAt: `${link.created_at.replace(' ', 'T')}Z`,
    shortUrl: `${baseUrl(req)}/${link.code}`,
  };
}

// Aceita apenas http/https e impede que o link aponte para o próprio encurtador.
function validateUrl(raw, req) {
  if (typeof raw !== 'string' || !raw.trim()) return { error: 'Cole um link para encurtar.' };
  let value = raw.trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = `https://${value}`;
  if (value.length > MAX_URL_LENGTH) return { error: `O link passa de ${MAX_URL_LENGTH} caracteres.` };

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { error: 'Esse link não parece válido. Confira se está completo.' };
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { error: 'Só é possível encurtar links http ou https.' };
  }
  if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
    return { error: 'O endereço precisa ter um domínio, como exemplo.com.' };
  }
  if (parsed.host === req.get('host')) {
    return { error: 'Esse link já é do encurtador.' };
  }
  return { url: parsed.toString() };
}

// ---------- API ----------

const createLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitos links em pouco tempo. Aguarde um minuto e tente de novo.' },
});

app.post('/api/links', createLimiter, (req, res) => {
  const checked = validateUrl(req.body && req.body.url, req);
  if (checked.error) return res.status(400).json({ error: checked.error });

  const alias = req.body.alias ? String(req.body.alias).trim() : '';
  try {
    if (alias) {
      if (!ALIAS_REGEX.test(alias)) {
        return res.status(400).json({
          error: 'O apelido deve ter de 3 a 30 caracteres: letras, números, hífen ou underline.',
        });
      }
      if (RESERVED.has(alias.toLowerCase())) {
        return res.status(400).json({ error: 'Esse apelido é reservado. Escolha outro.' });
      }
      if (getLink(alias)) {
        return res.status(409).json({ error: 'Esse apelido já está em uso. Escolha outro.' });
      }
      return res.status(201).json(serialize(createLink(alias, checked.url), req));
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateCode();
      if (!getLink(code)) return res.status(201).json(serialize(createLink(code, checked.url), req));
    }
    return res.status(500).json({ error: 'Não foi possível gerar um código. Tente novamente.' });
  } catch (err) {
    if (err && err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Esse código já existe. Tente novamente.' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Erro interno ao salvar o link.' });
  }
});

// Lista só os links pedidos (o navegador guarda os códigos dele), então ninguém vê links de outras pessoas.
app.get('/api/links', (req, res) => {
  const codes = String(req.query.codes || '')
    .split(',')
    .map((c) => c.trim())
    .filter((c) => CODE_REGEX.test(c))
    .slice(0, 50);
  res.json(getLinks(codes).map((l) => serialize(l, req)));
});

app.get('/api/links/:code', (req, res) => {
  const link = CODE_REGEX.test(req.params.code) ? getLink(req.params.code) : null;
  if (!link) return res.status(404).json({ error: 'Link não encontrado.' });
  res.json({ ...serialize(link, req), daily: getDailyClicks(link.id) });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

// ---------- redirecionamento ----------

app.get('/:code', (req, res, next) => {
  const { code } = req.params;
  if (!CODE_REGEX.test(code)) return next();
  const link = getLink(code);
  if (!link) return next();

  let referrer = null;
  try {
    if (req.get('referer')) referrer = new URL(req.get('referer')).host.slice(0, 100);
  } catch {
    /* referrer inválido: ignora */
  }
  registerClick(link.id, referrer);

  // 302 (temporário) para que todo clique passe pelo servidor e seja contado.
  res.set('Cache-Control', 'no-store');
  res.redirect(302, link.url);
});

app.use((req, res) => {
  res
    .status(404)
    .type('html')
    .send(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>Link não encontrado</title>' +
        '<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:20vh auto;padding:0 1.5rem">' +
        '<h1>Link não encontrado</h1><p>Esse link curto não existe ou foi digitado errado.</p>' +
        '<p><a href="/">Criar um novo link curto</a></p></body>'
    );
});

app.listen(PORT, () => {
  console.log(`Encurtador rodando em http://localhost:${PORT}`);
});
