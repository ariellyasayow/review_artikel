import { FastifyInstance } from "fastify";
import { reviewArticleController } from "../controllers/review.controller";

export async function reviewRoutes(app: FastifyInstance) {
  app.post("/api/review", reviewArticleController);
}