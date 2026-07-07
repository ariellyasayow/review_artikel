import Fastify from "fastify";
import cors from "@fastify/cors";
import { reviewRoutes } from "./routes/review.route.js"; 

export function buildApp() {
  const app = Fastify({ logger: true });

  // Konfigurasi CORS yang lebih kuat
  app.register(cors, {
    origin: true, // Mengizinkan otomatis dari asal mana pun (localhost:5173)
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type']
  });

  app.get("/health", async () => ({
    status: "OK",
    message: "Backend Hybrid Review Artikel Manado Post Siap!",
  }));

  app.register(reviewRoutes);

  return app;
}