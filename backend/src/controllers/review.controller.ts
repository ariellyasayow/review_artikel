import { FastifyRequest, FastifyReply } from "fastify";
import { createHash } from "crypto";
import { loadRulesConfig } from "../services/ruleLoader.service";
import { extractArticle } from "../services/contentExtractor.service";
import { runRuleEngine } from "../services/ruleEngine.service";
import { evaluateSemanticAspects } from "../services/gemini.service";
import { combineResults } from "../services/scoreCombiner.service";
import { getCachedReview, saveCachedReview } from "../services/reviewCache.service";

interface ReviewRequestBody {
  input: string; // teks langsung ATAU link URL
}

function hashContent(title: string, body: string): string {
  return createHash("sha256").update(`${title}|${body}`).digest("hex");
}

export async function reviewArticleController(
  req: FastifyRequest<{ Body: ReviewRequestBody }>,
  reply: FastifyReply
) {
  const { input } = req.body;
  if (!input || !input.trim()) {
    return reply.status(400).send({ error: "input wajib diisi (teks atau link URL)" });
  }

  try {
    const { title, body } = await extractArticle(input);
    if (!title || !body) {
      return reply.status(422).send({ error: "Gagal mengekstrak judul/isi artikel dari input" });
    }

    const contentHash = hashContent(title, body);
    const cached = await getCachedReview(contentHash);
    if (cached) return reply.status(200).send({ ...cached, from_cache: true });

    const config = loadRulesConfig();
    const ruleResult = runRuleEngine(config, title, body);
    const llmResult = await evaluateSemanticAspects(title, body);
    const result = combineResults(config, ruleResult, llmResult);

    const responseData = { ...result, extracted_title: title, extracted_body: body, from_cache: false };
    await saveCachedReview(contentHash, responseData);
    return reply.status(200).send(responseData);
  } catch (err) {
    req.log.error(err);
    const message = err instanceof Error ? err.message : "Gagal mengevaluasi artikel";
    const isGeminiError = message.startsWith("GEMINI_");
    return reply.status(isGeminiError ? 503 : 500).send({ error: message });
  }
}