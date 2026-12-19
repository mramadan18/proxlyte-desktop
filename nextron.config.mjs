import path from "node:path";

export default {
  webpack: (config) => ({
    ...config,
    entry: {
      ...(typeof config.entry === "object" && !Array.isArray(config.entry)
        ? config.entry
        : { main: config.entry }),
      "tunnel-worker": path.join(process.cwd(), "main", "workers", "tunnel.worker.ts"),
      "storage-worker": path.join(process.cwd(), "main", "workers", "storage.worker.ts"),
    },
  }),
};
