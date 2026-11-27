import "./load-env";

import { sql } from "drizzle-orm";

import { db } from "../src/db";
import { orders, settings } from "../src/db/schema";
import { generateOrders, storeSettings } from "./seed-data";

async function main() {
  const { id: _id, ...settingsValues } = storeSettings;
  void _id;
  await db
    .insert(settings)
    .values(storeSettings)
    .onConflictDoUpdate({ target: settings.id, set: settingsValues });

  const rows = generateOrders();
  const excluded = (column: string) => sql.raw(`excluded."${column}"`);
  await db
    .insert(orders)
    .values(rows)
    .onConflictDoUpdate({
      target: orders.number,
      set: {
        customerEmail: excluded("customer_email"),
        customerName: excluded("customer_name"),
        status: excluded("status"),
        items: excluded("items"),
        total: excluded("total"),
        currency: excluded("currency"),
        carrier: excluded("carrier"),
        trackingNumber: excluded("tracking_number"),
        createdAt: excluded("created_at"),
        estimatedDelivery: excluded("estimated_delivery"),
        deliveredAt: excluded("delivered_at"),
      },
    });

  console.log(`Seed complete: settings updated, ${rows.length} orders upserted.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
