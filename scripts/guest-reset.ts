import "./load-env";

// Replaces ALL requests, customers and orders in the database from DATABASE_URL
// with the generated guest data. Usage: npm run guest:reset

async function main() {
  const { resetGuestData } = await import("../src/lib/guest/reset");
  const summary = await resetGuestData();
  console.log(
    `Guest data refreshed: ${summary.threads} requests, ${summary.messages} messages, ${summary.customers} customers, ${summary.orders} orders.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
