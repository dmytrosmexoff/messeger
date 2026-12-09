const express = require('express');
const dns = require('dns').promises;
const net = require('net');
const { wrap } = require('../async');
const { requireLogin } = require('../middleware');

const router = express.Router();
router.use(requireLogin);

const TTL_MS = 60 * 60 * 1000;
const MAX_BYTES = 300 * 1024;
const MAX_REDIRECTS = 3;
const cache = new Map();

// Внутренние адреса не открываем, чтобы сервер нельзя было использовать для обращения к своей сети
function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168);
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80');
  }
  return true;
}

async function assertPublicHost(hostname) {
  const addresses = await dns.lookup(hostname, { all: true });
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new Error('Адрес недоступен');
  }
}

async function fetchPage(url) {
  let current = url;
  for (let i = 0; i <= MAX_REDIRECTS; i += 1) {
    const parsed = new URL(current);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Протокол не поддерживается');
    await assertPublicHost(parsed.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let res;
    try {
      res = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'MessengerLinkPreview/1.0', Accept: 'text/html' }
      });
    } finally {
      clearTimeout(timer);
    }

    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      current = new URL(location, current).toString();
      continue;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return { res, finalUrl: current };
  }
  throw new Error('Слишком много перенаправлений');
}

async function readLimited(res) {
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    chunks.push(Buffer.from(value));
    if (total > MAX_BYTES) {
      await reader.cancel();
      break;
    }
  }
  return Buffer.concat(chunks).toString('utf8');
}

function decode(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function metaContent(html, names) {
  for (const name of names) {
    const tag = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i'));
    if (tag) {
      const content = tag[0].match(/content=["']([^"']*)["']/i);
      if (content) return decode(content[1]);
    }
  }
  return '';
}

router.get('/preview', wrap(async (req, res) => {
  let url;
  try {
    url = new URL(String(req.query.url || ''));
  } catch (error) {
    return res.status(400).json({ error: 'Неверная ссылка' });
  }

  const key = url.toString();
  const cached = cache.get(key);
  if (cached && Date.now() - cached.time < TTL_MS) return res.json(cached.data);

  let data = { title: '', description: '', image: '', site: url.hostname };
  try {
    const { res: page, finalUrl } = await fetchPage(key);
    const type = page.headers.get('content-type') || '';
    if (type.includes('text/html')) {
      const html = await readLimited(page);
      const titleTag = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
      const title = metaContent(html, ['og:title', 'twitter:title']) || decode(titleTag);
      const description = metaContent(html, ['og:description', 'description', 'twitter:description']);
      const image = metaContent(html, ['og:image', 'twitter:image']);
      data = {
        title: title.slice(0, 200),
        description: description.slice(0, 300),
        image: image ? new URL(image, finalUrl).toString() : '',
        site: new URL(finalUrl).hostname
      };
    }
  } catch (error) {
    // Не удалось открыть страницу: показываем только адрес
  }

  if (cache.size > 500) cache.clear();
  cache.set(key, { data, time: Date.now() });
  res.json(data);
}));

module.exports = router;
