@AGENTS.md

# Orbix Support

AI-обработка обращений клиентов интернет-магазина электроники «Orbix»: сайт, email и Telegram → единый список, AI-анализ и черновик ответа, панель менеджера.

## Документы
- Требования: [docs/PRD.md](docs/PRD.md)
- Техническая спецификация: [docs/SPEC.md](docs/SPEC.md)

## Правило работы
- **Работать строго по этапам раздела 13 SPEC**, по одному. План — только для текущего этапа. Следующий этап — только по команде.
- После этапа: `npm run build`, `npm run lint`, `npm test` → сверка с «Готово, когда» → коммит `stage N: …` → отчёт.
- Не добавлять функции вне SPEC и ничего из раздела 11 PRD. Новые библиотеки — только из раздела 1 SPEC или по согласованию.
- Секреты — только в `.env.local` (в `.gitignore`), никогда в код, коммиты или чат.
- Тексты сайта, бота, панели, кода и README — как для действующего магазина (раздел 10 PRD «Тексты»).

## Стек
Next.js 16 (App Router, TS) · Tailwind 4 + shadcn/ui (Radix) · next-intl · Neon + Drizzle ORM (`drizzle-orm/neon-http`) · Better Auth · Vitest.

## Команды
| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер на http://localhost:3000 |
| `npm run build` / `npm run lint` / `npm test` | сборка, ESLint, Vitest |
| `npm run db:generate` | новая миграция из `src/db/schema.ts` → `db/migrations/` |
| `npm run db:migrate` | применить миграции к базе из `DATABASE_URL` |
| `npm run seed` | настройки магазина и 60 заказов (идемпотентно) |
| `npm run create-admin -- --email … --password … [--name …] [--locale ru\|en]` | создать пользователя панели |
| `npm run guest:create [-- --write-env]` | создать общий гостевой аккаунт (`guest@orbix.local`); с `--write-env` пишет `GUEST_EMAIL/GUEST_PASSWORD` в `.env.local`, не выводя пароль |
| `npm run guest:prepare -- [--delay ms] [--only id,…] [--fresh]` | AI-анализ гостевых переписок (`evals/messages.json` + `scripts/guest-messages.json`) → `src/lib/guest/data/inbound.json` (коммитится), ~15 мин, продолжает прерванный прогон |
| `npm run guest:reset -- --confirm` | заменить **все** обращения, клиентов и заказы гостевым набором на текущие даты |
| `npm run eval -- [--delay ms] [--only id,…]` | прогон AI-анализа по `evals/messages.json`, пороги: тема ≥ 85%, спам ≥ 95% |

## Структура
- `src/app/[locale]/support` — страница поддержки (`/ru/support`, `/en/support`).
- `src/app/admin/login`, `src/app/admin/(panel)/*` — вход и панель (`/admin/...`, без префикса языка).
- `src/app/api/auth/[...all]` — Better Auth.
- `src/proxy.ts` — замена `middleware.ts` в Next 16: i18n-роутинг для `/ru|/en` и оптимистичная проверка cookie сессии для `/admin`. Полная проверка сессии — в `src/app/admin/(panel)/layout.tsx`.
- `src/db/schema.ts` — все таблицы (раздел 3 SPEC + Better Auth), `src/db/index.ts` — клиент Drizzle.
- `src/i18n/` — локали; язык панели: `user.locale` → cookie `panel_locale` → `Accept-Language` → `ru`.
- `src/lib/auth.ts` (`getSession()` кэшируется на запрос), `src/lib/auth-client.ts`, `src/lib/validations/`.
- `messages/ru.json`, `messages/en.json` — все тексты интерфейса.
- `src/lib/pipeline/` — приём сообщений (`ingest.ts`: `ingest()` + фоновый `processInbound()` — анализ → автоподтверждение → уведомление → таблица), привязка к обращениям (`threading.ts`), заказы (`orders.ts`), AI-анализ (`analyze.ts`: `runAnalysis` без записи в БД, `analyzeMessage` с записью), промпты (`prompts.ts`), переписывание черновика (`rewrite.ts`).
- `src/lib/channels/` — Gmail IMAP/SMTP (`email.ts`), Telegram Bot API (`telegram.ts`), отправка ответа в исходный канал (`send-reply.ts`).
- `src/lib/auto-ack.ts`, `src/lib/notify.ts`, `src/lib/sheets.ts` — автоподтверждение, уведомления менеджеру, Google Таблица.
- `src/lib/panel/` — запросы панели: входящие, карточка, клиенты, счётчики, аналитика.
- `src/app/api/inbound/web|telegram`, `src/app/api/cron/email` — приём обращений; Server Actions — в `actions.ts` рядом со страницами панели (все начинаются с `requireUser()`).
- `evals/` — тестовые обращения и подсчёт метрик.
- `scripts/` — seed, create-admin, eval, simulate, telegram-set-webhook (запуск через `tsx`, env из `.env.local`).
- `tests/` — Vitest.

## Заметки
- Гостевой доступ (`docs/guest-access/`): роль `user.role = 'guest'`, вход кнопкой «Войти как гость» (Server Action `signInAsGuest`, пароль только на сервере, 30 входов/час с IP). `requireAdmin()` закрывает настройки, Google Таблицу и «Повторить анализ»; хук Better Auth запрещает гостю смену email/пароля и сессий. «Отправка» гостем сохраняет ответ с `messages.simulated = true` без SMTP/Telegram и без синхронизации с таблицей; обращения с `threads.is_guest_seed` в таблицу не попадают. Язык гостя — только из cookie (аккаунт общий). Переписывание черновика гостем — 30 в сутки. Гостевые данные: `src/lib/guest/seed.ts` (`generateGuestData` — чистая функция, зерно — дата по Москве) раскладывает `data/inbound.json` на даты; метки `{{ORDER}}`, `{{TRACKING}}`, `{{PLACED}}`, `{{ESTIMATED}}`, `{{DELIVERED}}` подставляются из сгенерированных заказов. Сброс — `src/lib/guest/reset.ts` (один `db.batch`), Vercel Cron `GET /api/cron/guest-reset` в 22:00 UTC — срабатывает только при заданных `GUEST_EMAIL`/`GUEST_PASSWORD`, иначе 404.
- Продакшен: https://orbix-support-ruby.vercel.app (Vercel, команда `trouble-n`, проект `orbix-support`, функции в `fra1`; GitHub `troubleN27/orbix-support`, ветка `main` деплоится автоматически). База — та же Neon `orbix-support`, что и локально. Переменные окружения — в Vercel (секреты sensitive); `vercel link` уже сделан (`.vercel/`).
- Вебхук Telegram смотрит на продакшен. Для локальной проверки через туннель потом верните: `npm run telegram:set-webhook -- --url https://orbix-support-ruby.vercel.app`.
- Дизайн: одна тёмная тема (класс `dark` на `<html>`, токены в `src/app/globals.css`: `elevated`, `highlight`, `glow`, `ice`, `spam`). Белых фонов нет. Sora без кириллицы — русские буквы в заголовках из Inter; в `--font-heading` семейство `"Sora"` указано напрямую, потому что Turbopack игнорирует `adjustFontFallback: false` и подставляет в `--font-sora` запасной Arial. Цвета статусов — `src/components/panel/badges.tsx`, графиков — `--chart-1…4`.
- `cacheComponents` в `next.config.ts` выключен намеренно: панель целиком зависит от сессии и языка пользователя.
- Публичная регистрация отключена (`disableSignUp`); `create-admin` пишет пользователя напрямую с тем же хешированием пароля, что и Better Auth.
- npm 12 блокирует install-скрипты пакетов (esbuild, swc и др.) — сборка и тесты работают без них.
- Почта поддержки — Gmail (IMAP/SMTP с паролем приложения), не Mail.ru.
- Почта проверена вживую (28.11.2026): письмо → обращение с анализом, автоподтверждение, ответ клиента в ту же цепочку, повторный запуск без дублей, 401 без `CRON_SECRET`. Служебные отправители (`no-reply@` и т. п.) пропускаются. Gmail может класть первые письма в «Спам» — сбор читает только «Входящие» и только непрочитанные.
- Локальная проверка Telegram: `cloudflared tunnel --url http://localhost:3000` → `npm run telegram:set-webhook -- --url …`; после проверки — `--delete`.
- Язык со страницы входа сохраняется в профиль только если его выбрали там (cookie `panel_locale_picked`); язык, оставшийся после чужого выхода, профиль не меняет.
- Даты в панели и таблице — в часовом поясе магазина `STORE_TIME_ZONE` (`src/i18n/config.ts`, Europe/Moscow); «сейчас» для относительного времени передаётся с сервера, чтобы не было расхождений при гидратации.
- Названия языков: `common.languages` — самоназвания (переключатель, кнопки бота), `labels.language` — на языке интерфейса (подписи в панели).
- Google Sheets: значения пишутся как RAW (без формул), строка ищется по номеру обращения в колонке A; массовая выгрузка читает лист один раз на пачку (лимит 60 чтений/мин).
