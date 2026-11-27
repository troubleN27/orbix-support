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

## Панель управления

- Вход по email и паролю. Регистрации нет — пользователи создаются командой `create-admin`.
- Язык панели (RU / EN) переключается в боковом меню и на странице входа и сохраняется в профиле пользователя.
- Разделы: Входящие, Клиенты, Аналитика, Настройки.

## Переменные окружения

Полный список — в [.env.example](.env.example). Все ключи и пароли хранятся только в переменных окружения; файл `.env.local` не попадает в репозиторий.

## Подключение каналов, Google Таблицы и деплой

Инструкции по подключению почты, Telegram-бота, Google Таблицы, расписания проверки почты и деплою на Vercel дополняются по мере подключения соответствующих модулей.
