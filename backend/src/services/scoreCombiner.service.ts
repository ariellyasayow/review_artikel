import { RulesConfig, ReviewResult, ReviewIssue, FactCheckFlag } from "../types/review.types";
import { RuleEngineOutput } from "./ruleEngine.service";
import { LlmSemanticResult } from "./gemini.service";

export function combineResults(
  config: RulesConfig,
  ruleResult: RuleEngineOutput,
  llmResult: LlmSemanticResult
): ReviewResult {
  // lead_paragraph, h3_structure, title_consistency = gabungan cek rule (pasti) + cek LLM (semantik)
  // fact_density = murni rule-based, spelling_puebi & journalistic_ethics = murni LLM
  const rawScores: Record<string, number> = {
    lead_paragraph: average(ruleResult.scores.lead_paragraph, llmResult.scores.lead_5w1h),
    fact_density: ruleResult.scores.fact_density,
    h3_structure: average(ruleResult.scores.h3_structure, llmResult.scores.h3_relevance),
    title_consistency: average(ruleResult.scores.title_consistency, llmResult.scores.title_lead_match),
    spelling_puebi: llmResult.scores.spelling_puebi,
    journalistic_ethics: llmResult.scores.journalistic_ethics,
  };
  const finalScores: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawScores)) finalScores[k] = round2(v);

  const overallScore = Object.entries(finalScores).reduce((sum, [aspect, score]) => {
    const weight = config.aspect_weights[aspect] ?? 0;
    return sum + score * weight;
  }, 0);

  const verdict =
    config.verdict_thresholds
      .slice()
      .sort((a, b) => b.min_score - a.min_score)
      .find((t) => overallScore >= t.min_score)?.verdict ?? "tolak";

  const issues: ReviewIssue[] = [...ruleResult.issues, ...llmResult.issues];
  const factsToVerify: FactCheckFlag[] = ruleResult.facts_to_verify;

  return {
    overall_score: Math.round(overallScore),
    verdict,
    scores: finalScores,
    issues,
    facts_to_verify: factsToVerify,
    revised_text: llmResult.revised_text,
  };
}

function average(a: number, b: number): number {
  return (a + b) / 2;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}