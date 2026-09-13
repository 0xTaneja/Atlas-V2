// Storage constants must be imported only after the production environment exists.
export {};
process.env.NODE_ENV = "production";
const { validateProduction, prepareStorage, supervise } =
  await import("../server/production");
try {
  validateProduction(process.env);
  await prepareStorage();
  const services = [
    {
      name: "API",
      command: process.execPath,
      args: ["--import", "tsx", "server/index.ts"],
    },
  ];
  if (
    process.env.ATLAS_WORKER_ENABLED === "true" &&
    process.env.ATLAS_SETUP_MODE !== "true"
  )
    services.push({
      name: "worker",
      command: process.execPath,
      args: ["--import", "tsx", "scripts/worker.ts"],
    });
  else
    console.log(
      "Atlas sync worker is disabled during setup or by configuration.",
    );
  process.exitCode = await supervise(services);
} catch (error) {
  // Configuration errors contain variable names only; never log environment values.
  console.error(
    error instanceof Error ? error.message : "Production startup failed.",
  );
  process.exitCode = 1;
}
