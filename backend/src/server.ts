import dotenv from "dotenv";
dotenv.config(); // WAJIB berada di baris paling atas!

import { buildApp } from "./app.js";

const app = buildApp();
const PORT = Number(process.env.PORT) || 3000;

const start = async () => {
  try {
    await app.listen({ port: PORT, host: "0.0.0.0" });
    console.log(`🚀 Server berjalan di http://localhost:${PORT}`);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
};

start();