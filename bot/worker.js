// Ўйинлар боти + статистика — Cloudflare Workers учун (webhook + D1)
//
// Settings → Variables and Secrets:
//   BOT_TOKEN       (Secret) — @BotFather берган токен
//   WEBAPP_URL      (Text)   — ўйинлар сайти, масалан https://nurbekgit.github.io/games/
//   WEBHOOK_SECRET  (Secret) — ўзингиз ўйлаб топган калит: фақат лотин ҳарфлари ва рақамлар
//   ADMIN_ID        (Text)   — сизнинг Telegram ID'ингиз (ботга /id деб ёзиб билиб оласиз)
// Settings → Bindings:
//   D1 database, номи (Variable name) — DB
//
// Созлаш: браузерда https://<worker-номи>.<субдомен>.workers.dev/setup?key=<WEBHOOK_SECRET>
// Статистика: ботга /stats деб ёзинг (фақат ADMIN_ID эгасига жавоб беради)

const DAY = 86400;
const TZ_OFFSET = 5 * 3600;            // "Бугун" Тошкент вақти (UTC+5) бўйича ҳисобланади
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const base = (env.WEBAPP_URL || '').replace(/\/?$/, '/');

    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    // 1) Бир марталик созлаш: webhook, меню тугмаси, буйруқлар ва база жадваллари
    if (url.pathname === '/setup') {
      if (url.searchParams.get('key') !== env.WEBHOOK_SECRET) return new Response('Forbidden', { status: 403 });
      const result = {
        setWebhook: await tg(env, 'setWebhook', {
          url: `${url.origin}/webhook`,
          secret_token: env.WEBHOOK_SECRET,
          allowed_updates: ['message'],
          drop_pending_updates: true,
        }),
        setChatMenuButton: await tg(env, 'setChatMenuButton', {
          menu_button: { type: 'web_app', text: '🎮 Игры', web_app: { url: base } },
        }),
        setMyCommands: await tg(env, 'setMyCommands', {
          commands: [
            { command: 'start', description: 'Открыть игры' },
            { command: 'games', description: 'Список игр' },
          ],
        }),
        database: env.DB ? await ensureSchema(env).then(() => 'ok', e => 'хато: ' + e.message)
                         : 'уланмаган (Settings → Bindings → D1, номи DB)',
        admin: env.ADMIN_ID ? 'ok' : 'ADMIN_ID қўшилмаган',
      };
      return new Response(JSON.stringify(result, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    }

    // 2) Ўйинлар сайти очилганда Mini App шу ерга хабар юборади
    if (url.pathname === '/track' && request.method === 'POST') {
      try {
        const body = JSON.parse(await request.text());
        const user = await verifyInitData(body.initData, env.BOT_TOKEN);   // Telegram имзосини текширамиз
        if (user && user.id && env.DB) {
          const kind = body.kind === 'play' ? 'play' : 'open';
          const game = kind === 'play' ? String(body.game || '').slice(0, 32) : null;
          ctx.waitUntil(record(env, user.id, kind, game).catch(e => console.log('track:', e.message)));
        }
      } catch (e) { /* нотўғри сўровни жимгина ташлаймиз */ }
      return new Response(null, { status: 204, headers: CORS });
    }

    // 3) Telegram'дан келган хабарлар
    if (url.pathname === '/webhook' && request.method === 'POST') {
      if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.WEBHOOK_SECRET) {
        return new Response('Forbidden', { status: 403 });
      }
      const update = await request.json().catch(() => ({}));
      const msg = update.message;
      if (msg && msg.from && typeof msg.text === 'string') {
        const cmd = msg.text.split(/[\s@]/)[0];
        const chatId = msg.chat.id;
        const name = msg.from.first_name || 'друг';
        if (env.DB) ctx.waitUntil(record(env, msg.from.id, 'bot', null).catch(e => console.log('record:', e.message)));
        try {
          if (cmd === '/start') await sendStart(env, base, chatId, name);
          else if (cmd === '/games') await sendGames(env, base, chatId);
          else if (cmd === '/id') await tg(env, 'sendMessage', { chat_id: chatId, text: `Ваш Telegram ID: ${msg.from.id}` });
          else if (cmd === '/stats' && String(msg.from.id) === String(env.ADMIN_ID || '')) await sendStats(env, base, chatId);
        } catch (e) {
          console.log('Хато:', e.message);
        }
      }
      return new Response('ok');   // Telegram'га доим 200 қайтарамиз, акс ҳолда у қайта юборади
    }

    return new Response('Бот ишлаяпти ✅');
  },
};

// ---------- Telegram API ----------
async function tg(env, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

// Mini App юборган initData ҳақиқатан Telegram'дан эканини текширади (HMAC-SHA256)
async function verifyInitData(initData, token) {
  if (typeof initData !== 'string' || !initData || !token) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dataCheck = [...params.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const enc = new TextEncoder();
  const secret = await hmac(enc.encode('WebAppData'), enc.encode(token));
  const sign = await hmac(new Uint8Array(secret), enc.encode(dataCheck));
  const hex = [...new Uint8Array(sign)].map(b => b.toString(16).padStart(2, '0')).join('');
  if (hex !== hash) return null;
  const authDate = Number(params.get('auth_date'));
  if (!authDate || Date.now() / 1000 - authDate > DAY) return null;   // эскирган маълумот
  try { return JSON.parse(params.get('user')); } catch (e) { return null; }
}
async function hmac(keyBytes, data) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, data);
}

// ---------- База (D1) ----------
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS events (user_id INTEGER NOT NULL, kind TEXT NOT NULL, game TEXT, ts INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_events_ts ON events (ts)'),
  ]);
  schemaReady = true;
}

// Фойдаланувчини (биринчи марта бўлса) ва ҳодисани ёзади. kind: bot | open | play
async function record(env, userId, kind, game) {
  await ensureSchema(env);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO users (id, first_seen, last_seen) VALUES (?1, ?2, ?2) ON CONFLICT(id) DO UPDATE SET last_seen = ?2').bind(userId, now),
    env.DB.prepare('INSERT INTO events (user_id, kind, game, ts) VALUES (?1, ?2, ?3, ?4)').bind(userId, kind, game, now),
  ]);
}

async function sendStats(env, base, chatId) {
  if (!env.DB) return tg(env, 'sendMessage', { chat_id: chatId, text: 'База не подключена: Settings → Bindings → D1 database, имя DB.' });
  await ensureSchema(env);
  const now = Math.floor(Date.now() / 1000);
  const today = now - ((now + TZ_OFFSET) % DAY);
  const d7 = now - 7 * DAY, d30 = now - 30 * DAY;
  const q = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  const [total, newToday, new7, actToday, act7, act30, games] = await env.DB.batch([
    q('SELECT COUNT(*) AS n FROM users'),
    q('SELECT COUNT(*) AS n FROM users WHERE first_seen >= ?1', today),
    q('SELECT COUNT(*) AS n FROM users WHERE first_seen >= ?1', d7),
    q('SELECT COUNT(DISTINCT user_id) AS n FROM events WHERE ts >= ?1', today),
    q('SELECT COUNT(DISTINCT user_id) AS n FROM events WHERE ts >= ?1', d7),
    q('SELECT COUNT(DISTINCT user_id) AS n FROM events WHERE ts >= ?1', d30),
    q("SELECT game, COUNT(*) AS plays, COUNT(DISTINCT user_id) AS players FROM events WHERE kind = 'play' AND ts >= ?1 GROUP BY game ORDER BY plays DESC", d30),
  ]);
  const n = r => (r.results && r.results[0] && r.results[0].n) || 0;
  const titles = Object.fromEntries((await getGames(base)).map(g => [g.id, `${g.emoji || '🎮'} ${g.title}`]));
  const rows = (games.results || []).map((g, i) => `${i + 1}. ${titles[g.game] || g.game} — ${g.plays} · ${g.players}`);
  const text = [
    '📊 Статистика бота',
    '',
    `👥 Всего пользователей: ${n(total)}`,
    `🆕 Новых: сегодня ${n(newToday)} · за 7 дней ${n(new7)}`,
    `🔥 Активных: сегодня ${n(actToday)} · за 7 дней ${n(act7)} · за 30 дней ${n(act30)}`,
    '',
    '🎮 Игры за 30 дней (запуски · игроки):',
    rows.length ? rows.join('\n') : 'Пока никто не играл.',
  ].join('\n');
  return tg(env, 'sendMessage', { chat_id: chatId, text });
}

// ---------- Ўйинлар рўйхати ----------
async function getGames(base) {
  try {
    const r = await fetch(base + 'games.json', { cf: { cacheTtl: 300, cacheEverything: true } });
    return r.ok ? await r.json() : [];
  } catch (e) {
    return [];
  }
}

// Русча кўплик: 1 игра, 2 игры, 5 игр
function plural(n, forms) {
  const a = n % 10, b = n % 100;
  return forms[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2];
}

async function sendStart(env, base, chatId, name) {
  const list = await getGames(base);
  const count = list.length ? `${list.length} ${plural(list.length, ['игра', 'игры', 'игр'])}` : 'несколько игр';
  return tg(env, 'sendMessage', {
    chat_id: chatId,
    text: `Привет, ${name}! 🎮\nЗдесь ${count}. Нажмите кнопку ниже и выберите, во что сыграть.\n\nЧтобы сразу открыть нужную игру — /games`,
    reply_markup: { inline_keyboard: [[{ text: '🎮 Открыть игры', web_app: { url: base } }]] },
  });
}

async function sendGames(env, base, chatId) {
  const list = await getGames(base);
  if (!list.length) return tg(env, 'sendMessage', { chat_id: chatId, text: 'Не удалось загрузить список игр. Попробуйте чуть позже.' });
  const rows = [];
  for (let i = 0; i < list.length; i += 2) {
    rows.push(list.slice(i, i + 2).map(g => ({ text: `${g.emoji || '🎮'} ${g.title}`, web_app: { url: base + g.path } })));
  }
  return tg(env, 'sendMessage', { chat_id: chatId, text: 'Во что сыграем? 👇', reply_markup: { inline_keyboard: rows } });
}
