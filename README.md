# Ўйинлар маркази — Telegram Mini App

Ботнинг ичида очиладиган ўйинлар рўйхати. Ўйинни танласангиз, дарҳол очилади;
Telegram'нинг "Орқага" тугмаси рўйхатга қайтаради. Рекордлар Telegram CloudStorage'да
сақланади (бир фойдаланувчининг ҳамма қурилмаларида бир хил).

## Тузилма

```
index.html            — ўйинлар рўйхати (Mini App шу саҳифадан очилади)
games.json            — рўйхат: id, ном, тавсиф, йўл, муқова
shared/kit.js         — умумий ёрдамчи: Telegram, рекордлар, титраш, овоз, свайп, панел
shared/game.css       — ўйин саҳифалари учун умумий услублар
games/<id>/index.html — ўйиннинг ўзи
games/<id>/cover.svg  — рўйхатдаги муқова
bot/bot.js            — бот (Node.js 18+, кутубхонасиз)
```

Ўйинлар: Тулки саргузашти, Илон, 2048, Учар ари, Ғишт синдир, Хотира.

## 1. Сайтни жойлаш (HTTPS шарт)

Ҳамма файллар оддий статик сайт — сервер коди керак эмас.

**GitHub Pages:** репозиторийга юкланг → Settings → Pages → Branch: `main`, папка `/ (root)`.
Манзил `https://<username>.github.io/<repo>/` кўринишида бўлади.

Vercel ёки Netlify ҳам бўлади: папкани шунчаки юкланг.

## 2. Ботни улаш

```bash
BOT_TOKEN=123456:ABC... WEBAPP_URL=https://<username>.github.io/<repo>/ node bot/bot.js
```

Бот ўзи қилади:
- чат пастидаги меню тугмасини "🎮 Ўйинлар" қилиб, марказга улайди;
- `/start` — марказни очадиган тугма;
- `/games` — ҳар бир ўйин учун алоҳида тугма (`games.json` дан).

Ботни доимий ишлатиш учун уни серверда (VPS, Railway, Render ва ҳ.к.) `pm2` ёки `systemd` орқали юритинг.
Фақат меню тугмаси керак бўлса, ботни юритмасдан @BotFather → /mybots → Bot Settings → Menu Button орқали ҳам URL беришингиз мумкин.

## 3. Ҳавола орқали аниқ ўйинни очиш (ихтиёрий)

@BotFather'да `/newapp` билан Mini App яратиб, URL сифатида сайт манзилини беринг.
Кейин `https://t.me/<бот>/<апп>?startapp=snake` ҳаволаси тўғридан-тўғри Илон ўйинини очади
(`startapp` қиймати — `games.json` даги `id`).

## Янги ўйин қўшиш

1. `games/<id>/index.html` яратинг. Бошига қуйидагиларни уланг:
   ```html
   <script src="https://telegram.org/js/telegram-web-app.js"></script>
   <script src="../../shared/kit.js"></script>
   <link rel="stylesheet" href="../../shared/game.css">
   ```
   ва `Kit.init({ back: Kit.HOME, onPause, onResize })` чақиринг.
   Рекорд учун: `Kit.submitBest('<id>', score)`.
2. `games/<id>/cover.svg` — 4:3 нисбатдаги муқова.
3. `games.json` га ёзув қўшинг. Бот янги рўйхатни 10 дақиқа ичида ўзи олади.

## Маҳаллий синаш

```bash
python3 -m http.server 8080
# http://localhost:8080 ни очинг
```
Telegram'дан ташқарида ҳам ишлайди: орқага қайтиш учун саҳифадаги "‹" тугмаси чиқади,
рекордлар эса браузернинг localStorage'ида сақланади.
