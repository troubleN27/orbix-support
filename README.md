# Orbix Support

Система обработки обращений клиентов интернет-магазина электроники и гаджетов **Orbix**.

Обращения с сайта, почты и Telegram попадают в единый список. AI определяет тему, срочность и настроение клиента, находит данные заказа и готовит черновик ответа на языке клиента. Менеджер проверяет черновик и отправляет ответ в тот же канал, откуда пришло обращение. Срочные обращения приходят менеджеру в Telegram, все обращения дублируются в Google Таблицу, а владелец видит аналитику.

## Стек

| Задача | Решение |
|---|---|
| Фреймворк | Next.js 16 (App Router, TypeScript) |
| Интерфейс | Tailwind CSS 4, shadcn/ui, lucide-react |
| Языки | next-intl (RU / EN) |
| База данных | Neon PostgreSQL, Drizzle ORM и drizzle-kit |
| Вход в панель | Better Auth (email и пароль) |
| AI | Gemini API через Vercel AI SDK |
| Тесты | Vitest |
| Хостинг | Vercel |

## Быстрый старт

Нужны Node.js 22+ и база PostgreSQL в Neon.

```powershell
npm install
Copy-Item .env.example .env.local
```

Заполните в `.env.local` как минимум:

- `DATABASE_URL` — pooled-строка подключения Neon (Dashboard → Connect → Connection pooling);
- `BETTER_AUTH_SECRET` — случайная строка от 32 символов;
- `BETTER_AUTH_URL` и `NEXT_PUBLIC_SITE_URL` — `http://localhost:3000` для локального запуска.

Подготовьте базу и создайте пользователя панели:

```powershell
npm run db:migrate
npm run seed
npm run create-admin -- --email manager@your-store.com --password "надёжный-пароль" --name "Имя менеджера"
```

Запустите проект:

```powershell
npm run dev
```

- Страница поддержки: http://localhost:3000/ru/support и http://localhost:3000/en/support
- Панель менеджера: http://localhost:3000/admin

## Команды

| Команда | Назначение |
|---|---|
| `npm run dev` | Запуск в режиме разработки |
| `npm run build` | Сборка |
| `npm run lint` | Проверка ESLint |
| `npm test` | Тесты Vitest |
| `npm run db:generate` | Создать миграцию по изменениям схемы `src/db/schema.ts` |
| `npm run db:migrate` | Применить миграции |
| `npm run seed` | Настройки магазина и заказы (повторный запуск обновляет данные, а не дублирует) |
| `npm run create-admin -- --email … --password …` | Создать пользователя панели или сменить ему пароль |
| `npm run eval -- [--delay 4000] [--only id1,id2]` | Проверка точности AI на тестовых обращениях из `evals/messages.json` (без записи в базу) |
| `npm run simulate -- [--url http://localhost:3000] [--delay 5000] [--only id1,id2]` | Отправить тестовые обращения через форму сайта — проверка всего конвейера и наполнение панели |
| `npm run telegram:set-webhook -- [--url https://…] [--delete]` | Зарегистрировать или снять вебхук Telegram-бота |

## Панель управления

- Вход по email и паролю. Регистрации нет — пользователи создаются командой `create-admin`.
- Язык панели (RU / EN) переключается в боковом меню и на странице входа и сохраняется в профиле пользователя.
- Разделы: Входящие, Клиенты, Аналитика, Настройки.

## Переменные окружения

Полный список — в [.env.example](.env.example). Все ключи и пароли хранятся только в переменных окружения; файл `.env.local` не попадает в репозиторий.

## Каналы обращений

### Форма на сайте

Страница поддержки — `/ru/support` и `/en/support`. Обращение сразу появляется в панели, ответ клиенту приходит на email из формы. С одного IP принимается не более 5 обращений в час.

### Почта (Gmail)

1. Заведите отдельный ящик Gmail для поддержки: система превращает в обращения все непрочитанные письма во «Входящих», поэтому личный ящик не подходит.
2. В аккаунте ящика включите двухэтапную аутентификацию: [myaccount.google.com/security](https://myaccount.google.com/security) → «Двухэтапная аутентификация» (подойдёт приложение Google Authenticator).
3. Создайте пароль приложения: [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) → название `Orbix Support` → скопируйте 16 символов без пробелов.
4. В `.env.local`: `SUPPORT_EMAIL` — адрес ящика, `EMAIL_APP_PASSWORD` — пароль приложения. Серверы и порты уже указаны в `.env.example` (`imap.gmail.com:993`, `smtp.gmail.com:465`); для другого почтового сервиса с IMAP/SMTP поменяйте `IMAP_*` и `SMTP_*`.
5. Если Google пришлёт уведомление о входе с нового устройства (сервер Vercel), подтвердите, что это вы.

Новые письма забирает эндпоинт `POST /api/cron/email` с заголовком `Authorization: Bearer {CRON_SECRET}`. За один вызов обрабатывается до 20 непрочитанных писем; автоответы, рассылки и письма самого ящика пропускаются. Ответ клиента на письмо поддержки попадает в то же обращение. Проверить вручную:

```powershell
$headers = @{ Authorization = "Bearer $env:CRON_SECRET" }
Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/cron/email -Headers $headers
```

### Расписание проверки почты (cron-job.org)

Бесплатный тариф Vercel запускает плановые задачи не чаще раза в сутки, поэтому почту проверяет внешний сервис.

1. Зарегистрируйтесь на [cron-job.org](https://cron-job.org) и создайте задание.
2. URL: `https://ваш-сайт/api/cron/email`, метод `POST`, расписание — каждые 5 минут.
3. В разделе заголовков добавьте `Authorization` со значением `Bearer {CRON_SECRET}`.

Пока новых писем нет, эндпоинт не обращается к базе данных, и Neon может «засыпать» между проверками.

### Telegram-бот

1. Создайте бота у [@BotFather](https://t.me/BotFather) командой `/newbot`, токен — в `TELEGRAM_BOT_TOKEN`.
2. `TELEGRAM_WEBHOOK_SECRET` — случайная строка (латиница, цифры, `_` и `-`), ей подписываются запросы Telegram.
3. Chat ID менеджера для уведомлений: напишите боту [@userinfobot](https://t.me/userinfobot) и скопируйте свой ID в `TELEGRAM_MANAGER_CHAT_ID`. Менеджер должен один раз нажать «Старт» в боте магазина, иначе бот не сможет ему писать.
4. После деплоя зарегистрируйте вебхук: `npm run telegram:set-webhook` (адрес берётся из `NEXT_PUBLIC_SITE_URL`).

Клиент отправляет `/start`, выбирает язык и пишет вопрос — сообщение становится обращением. Следующие сообщения добавляются в открытое обращение, после закрытия обращения создаётся новое.

#### Проверка бота на локальном компьютере

Telegram отправляет сообщения только на публичный https-адрес, поэтому нужен туннель, например [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/):

```powershell
winget install --id Cloudflare.cloudflared
```

```powershell
cloudflared tunnel --url http://localhost:3000
```

Скопируйте выданный адрес `https://….trycloudflare.com` и зарегистрируйте вебхук на него:

```powershell
npm run telegram:set-webhook -- --url https://адрес.trycloudflare.com
```

После проверки снимите вебхук с временного адреса: `npm run telegram:set-webhook -- --delete`.

### Автоподтверждение и уведомления менеджеру

- После нового обращения клиенту в тот же канал приходит короткое подтверждение с номером обращения (для спама не отправляется). Тексты и обещанное время ответа — в настройках магазина.
- Срочные обращения и негативные отзывы приходят менеджеру в Telegram (`TELEGRAM_MANAGER_CHAT_ID`) с каналом, клиентом, темой, заказом, кратким содержанием и ссылкой на обращение. Порог срочности и язык уведомлений задаются в настройках.

## Google Таблица и деплой

Инструкции по подключению Google Таблицы и деплою на Vercel дополняются по мере подключения соответствующих модулей.
