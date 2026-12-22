// Ўйинлар маркази — Telegram бот (Node.js 18+, ташқи кутубхонасиз)
//
// Ишга тушириш:
//   BOT_TOKEN=123456:ABC... WEBAPP_URL=https://username.github.io/game-hub/ node bot/bot.js
//
// Бот нима қилади:
//   • Чат пастидаги меню тугмасини ўйинлар марказига улайди ("🎮 Игры")
//   • /start — салом ва марказни очадиган тугма
//   • /games — ҳар бир ўйин учун алоҳида тугма (рўйхат games.json дан олинади)

const TOKEN = process.env.BOT_TOKEN;
const RAW_URL = process.env.WEBAPP_URL;
if (!TOKEN || !RAW_URL || !RAW_URL.startsWith('https://')) {
  console.error('BOT_TOKEN ва WEBAPP_URL ни кўрсатинг (WEBAPP_URL https:// билан бошланиши керак).');
  process.exit(1);
}
const BASE = RAW_URL.endsWith('/') ? RAW_URL : RAW_URL + '/';
const API = `https://api.telegram.org/bot${TOKEN}`;

async function call(method, body = {}) {
  const res = await fetch(`${API}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`${method}: ${data.description}`);
  return data.result;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Ўйинлар рўйхати сайтдаги games.json дан олинади ва 10 дақиқада бир янгиланади
let games = [], gamesAt = 0;
async function getGames() {
  if (Date.now() - gamesAt < 10 * 60 * 1000 && games.length) return games;
  try {
    const r = await fetch(BASE + 'games.json', { cache: 'no-store' });
    games = await r.json(); gamesAt = Date.now();
  } catch (e) { console.error('games.json юкланмади:', e.message); }
  return games;
}

// Русча кўплик: 1 игра, 2 игры, 5 игр
function plural(n, forms) {
  const a = n % 10, b = n % 100;
  return forms[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2];
}

async function sendStart(chatId, name) {
  const list = await getGames();
  const count = list.length ? `${list.length} ${plural(list.length, ['игра', 'игры', 'игр'])}` : 'несколько игр';
  await call('sendMessage', {
    chat_id: chatId,
    text: `Привет, ${name}! 🎮\nЗдесь ${count}. Нажмите кнопку ниже и выберите, во что сыграть.\n\nЧтобы сразу открыть нужную игру — /games`,
    reply_markup: { inline_keyboard: [[{ text: '🎮 Открыть игры', web_app: { url: BASE } }]] },
  });
}

async function sendGames(chatId) {
  const list = await getGames();
  if (!list.length) return call('sendMessage', { chat_id: chatId, text: 'Не удалось загрузить список игр. Попробуйте чуть позже.' });
  const rows = [];
  for (let i = 0; i < list.length; i += 2) {
    rows.push(list.slice(i, i + 2).map(g => ({ text: `${g.emoji || '🎮'} ${g.title}`, web_app: { url: BASE + g.path } })));
  }
  await call('sendMessage', { chat_id: chatId, text: 'Во что сыграем? 👇', reply_markup: { inline_keyboard: rows } });
}

async function main() {
  await call('deleteWebhook');            // long polling ишлаши учун
  await call('setChatMenuButton', { menu_button: { type: 'web_app', text: '🎮 Игры', web_app: { url: BASE } } });
  await call('setMyCommands', {
    commands: [
      { command: 'start', description: 'Открыть игры' },
      { command: 'games', description: 'Список игр' },
    ],
  });
  const me = await call('getMe');
  console.log(`@${me.username} ишга тушди. Mini App: ${BASE}`);

  let offset = 0;
  for (;;) {
    try {
      const updates = await call('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] });
      for (const u of updates) {
        offset = u.update_id + 1;
        const msg = u.message;
        if (!msg || !msg.text) continue;
        const cmd = msg.text.split(/[\s@]/)[0];
        const name = (msg.from && msg.from.first_name) || 'друг';
        try {
          if (cmd === '/start') await sendStart(msg.chat.id, name);
          else if (cmd === '/games') await sendGames(msg.chat.id);
        } catch (e) { console.error(e.message); }
      }
    } catch (e) {
      console.error(e.message);
      await sleep(3000);
    }
  }
}

main().catch(e => { console.error(e); process.exit(1); });
