import type { OrderItem, orderStatuses } from "@/db/schema";

type OrderStatus = (typeof orderStatuses)[number];

export type SeedOrder = {
  number: string;
  customerEmail: string;
  customerName: string;
  status: OrderStatus;
  items: OrderItem[];
  total: string;
  currency: string;
  carrier: string | null;
  trackingNumber: string | null;
  createdAt: Date;
  estimatedDelivery: string | null;
  deliveredAt: Date | null;
};

export const storeSettings = {
  id: 1,
  storeName: "Orbix",
  signatureRu: "С уважением,\nкоманда поддержки Orbix",
  signatureEn: "Best regards,\nOrbix Support Team",
  policyDelivery:
    "Заказы отправляются со склада в течение 1–2 рабочих дней после оплаты. " +
    "Доставка службами DHL Express, UPS, FedEx и USPS. Стандартный срок доставки — 3–7 рабочих дней, " +
    "экспресс — 1–3 рабочих дня. Бесплатная стандартная доставка при заказе от 100 USD, " +
    "в остальных случаях — 9,90 USD. После отправки клиент получает трек-номер на email. " +
    "Если заказ не доставлен через 3 рабочих дня после ожидаемой даты, мы открываем расследование " +
    "со службой доставки и сообщаем результат в течение 5 рабочих дней.",
  policyPayment:
    "Принимаем банковские карты Visa, Mastercard, American Express, а также Apple Pay, Google Pay и PayPal. " +
    "Оплата списывается в момент оформления заказа. Если заказ отменён до отправки, деньги возвращаются " +
    "на тот же способ оплаты в течение 3–5 рабочих дней (срок зачисления зависит от банка). " +
    "Мы не запрашиваем данные карты по почте, в мессенджерах или по телефону.",
  policyReturns:
    "Товар надлежащего качества можно вернуть или обменять в течение 14 дней с момента получения, " +
    "если сохранены товарный вид, комплектность и упаковка, а устройство не активировано " +
    "в аккаунте производителя. Для оформления возврата нужен номер заказа. " +
    "Мы присылаем бесплатную этикетку для обратной отправки. Деньги возвращаются в течение " +
    "5 рабочих дней после получения и проверки товара на складе. " +
    "Если пришёл повреждённый, неисправный или не тот товар, мы бесплатно заменяем его или возвращаем деньги — " +
    "для этого нужны номер заказа и фото товара и упаковки.",
  policyWarranty:
    "На всю технику действует гарантия 12 месяцев с даты получения, на аксессуары — 6 месяцев. " +
    "Гарантия покрывает производственные дефекты и не распространяется на механические повреждения, " +
    "следы жидкости и самостоятельный ремонт. Для гарантийного обращения нужны номер заказа и описание неисправности; " +
    "после диагностики (до 10 рабочих дней) мы ремонтируем, заменяем товар или возвращаем деньги.",
  tone: "friendly" as const,
  responseTimeHours: 4,
  autoAckEnabled: true,
  autoAckRu:
    "Здравствуйте! Мы получили ваше обращение №{number} и ответим в течение {hours} ч. " +
    "Если захотите что-то добавить, просто ответьте на это сообщение.",
  autoAckEn:
    "Hello! We have received your request #{number} and will reply within {hours} hours. " +
    "If you'd like to add anything, simply reply to this message.",
  notifyMinUrgency: "high" as const,
  notifyNegativeReviews: true,
  sheetsEnabled: true,
  sheetsLanguage: "ru" as const,
  notifyLanguage: "ru" as const,
};

export const customers: Array<[name: string, email: string]> = [
  ["Ирина Смирнова", "irina.smirnova@example.com"],
  ["Алексей Кузнецов", "a.kuznetsov@example.com"],
  ["Мария Попова", "maria.popova@example.com"],
  ["Дмитрий Волков", "dmitry.volkov@example.com"],
  ["Екатерина Морозова", "kate.morozova@example.com"],
  ["Сергей Новиков", "s.novikov@example.com"],
  ["Анна Лебедева", "anna.lebedeva@example.com"],
  ["Павел Соколов", "pavel.sokolov@example.com"],
  ["Ольга Козлова", "olga.kozlova@example.com"],
  ["Никита Фёдоров", "nikita.fedorov@example.com"],
  ["Татьяна Егорова", "t.egorova@example.com"],
  ["Артём Васильев", "artem.vasiliev@example.com"],
  ["Юлия Павлова", "julia.pavlova@example.com"],
  ["Максим Орлов", "max.orlov@example.com"],
  ["Светлана Никитина", "svetlana.nikitina@example.com"],
  ["Иван Зайцев", "ivan.zaitsev@example.com"],
  ["Елена Соловьёва", "elena.solovieva@example.com"],
  ["Роман Белов", "roman.belov@example.com"],
  ["Наталья Королёва", "n.koroleva@example.com"],
  ["Кирилл Михайлов", "kirill.mikhailov@example.com"],
  ["Emily Carter", "emily.carter@example.com"],
  ["James Wilson", "james.wilson@example.com"],
  ["Olivia Brown", "olivia.brown@example.com"],
  ["Daniel Miller", "daniel.miller@example.com"],
  ["Sophie Taylor", "sophie.taylor@example.com"],
  ["Michael Davis", "michael.davis@example.com"],
  ["Emma Johnson", "emma.johnson@example.com"],
  ["Lucas Martin", "lucas.martin@example.com"],
  ["Hannah Moore", "hannah.moore@example.com"],
  ["Ethan Clark", "ethan.clark@example.com"],
];

export const products: Array<[name: string, price: number]> = [
  ["Смартфон Orbix Nova 12, 256 ГБ", 649],
  ["Смартфон Galaxy S25, 128 ГБ", 799],
  ["Смартфон Pixel 9a, 128 ГБ", 499],
  ["Смартфон iPhone 16, 128 ГБ", 829],
  ["Наушники Sony WH-1000XM5", 349],
  ["Наушники AirPods Pro 2", 249],
  ["Наушники Orbix Pulse Buds", 89],
  ["Колонка JBL Flip 6", 129],
  ["Ноутбук MacBook Air 13 M3, 16 ГБ", 1199],
  ["Ноутбук ASUS Zenbook 14 OLED", 999],
  ["Ноутбук Lenovo IdeaPad Slim 5", 749],
  ["Умные часы Apple Watch Series 10", 429],
  ["Умные часы Galaxy Watch 7", 299],
  ["Фитнес-браслет Xiaomi Smart Band 9", 59],
  ["Планшет iPad Air 11, 128 ГБ", 599],
  ["Зарядное устройство Anker 65 Вт GaN", 49],
  ["Внешний аккумулятор Orbix Power 20000 мА·ч", 45],
  ["Кабель USB-C — USB-C 2 м", 15],
  ["Чехол силиконовый для смартфона", 19],
  ["Защитное стекло для смартфона", 12],
  ["Беспроводная зарядка Orbix Pad 15 Вт", 35],
  ["Мышь Logitech MX Master 3S", 99],
];

export const carriers = ["DHL Express", "UPS", "FedEx", "USPS"] as const;

/** Deterministic PRNG (mulberry32) so the seed always produces the same orders. */
export function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function trackingNumber(carrier: (typeof carriers)[number], rand: () => number) {
  const digits = (n: number) =>
    Array.from({ length: n }, () => Math.floor(rand() * 10)).join("");
  switch (carrier) {
    case "DHL Express":
      return digits(10);
    case "UPS":
      return `1Z${digits(6)}03${digits(8)}`;
    case "FedEx":
      return digits(12);
    case "USPS":
      return `9400${digits(18)}`;
  }
}

const DAY = 24 * 60 * 60 * 1000;

function toDateString(d: Date) {
  return d.toISOString().slice(0, 10);
}

function pickStatus(ageDays: number, rand: () => number): OrderStatus {
  const r = rand();
  if (ageDays < 2) return r < 0.8 ? "processing" : "cancelled";
  if (ageDays < 5) return r < 0.4 ? "shipped" : r < 0.95 ? "in_transit" : "cancelled";
  if (ageDays < 12) return r < 0.45 ? "in_transit" : r < 0.9 ? "delivered" : "cancelled";
  return r < 0.8 ? "delivered" : r < 0.92 ? "returned" : "cancelled";
}

export function generateOrders(count = 60, now = new Date(), seed = 20261127): SeedOrder[] {
  const rand = createRandom(seed);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
  const orders: SeedOrder[] = [];

  for (let i = 0; i < count; i++) {
    // Spread orders evenly over the last ~60 days, newest last.
    const ageDays = Math.max(0, 60 - i - rand() * 0.9);
    const createdAt = new Date(now.getTime() - ageDays * DAY);
    const status = pickStatus(ageDays, rand);
    const [customerName, customerEmail] = pick(customers);

    const itemCount = 1 + Math.floor(rand() * 3);
    const items: OrderItem[] = [];
    for (let j = 0; j < itemCount; j++) {
      const [name, price] = pick(products);
      if (items.some((item) => item.name === name)) continue;
      items.push({ name, qty: price < 60 && rand() < 0.4 ? 2 : 1, price });
    }
    const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
    const total = subtotal >= 100 ? subtotal : subtotal + 9.9;

    const shipped = status !== "processing" && status !== "cancelled";
    const carrier = shipped ? pick(carriers) : null;
    const transitDays = carrier === "DHL Express" ? 3 : 5 + Math.floor(rand() * 3);
    const estimated = new Date(createdAt.getTime() + (transitDays + 1) * DAY);
    const deliveredAt =
      status === "delivered" || status === "returned"
        ? new Date(createdAt.getTime() + (transitDays - 1 + rand() * 2) * DAY)
        : null;

    orders.push({
      number: `OB-${104100 + i * 97 + Math.floor(rand() * 90)}`,
      customerEmail,
      customerName,
      status,
      items,
      total: total.toFixed(2),
      currency: "USD",
      carrier,
      trackingNumber: carrier ? trackingNumber(carrier, rand) : null,
      createdAt,
      estimatedDelivery: status === "cancelled" ? null : toDateString(estimated),
      deliveredAt,
    });
  }

  return orders;
}
