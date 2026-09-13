const { app } = await import("../../server/index");
const { closeDatabase } = await import("../../server/database");
const server = app.listen(0, "127.0.0.1", () =>
  process.send?.(server.address()),
);
process.on("SIGTERM", () => {
  server.close(() => void closeDatabase().finally(() => process.exit(0)));
  server.closeIdleConnections();
});
export {};
