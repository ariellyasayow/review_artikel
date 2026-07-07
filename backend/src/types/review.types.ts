export interface RulesConfig {
  version: string;
  aspect_weights: Record<string, number>;
  limits: {
    lead_paragraph: { min_words: number; max_words: number; ideal_rationale?: string };
    title: { max_words: number };
    h3_structure: { applies_when_word_count_gt: number; min_h3_count: number };
    fact_density: { chunk_size_words: number };
  };
  human_in_the_loop: {
    attribution_keywords: string[];
    verification_message: string;
  };
  verdict_thresholds: { min_score: number; verdict: string }[];
}

export interface ReviewLocation {
  paragraph_index?: number;
  excerpt?: string;
}

export interface ReviewIssue {
  source: "rule_engine" | "llm_semantic";
  aspect: string;
  location: ReviewLocation;
  message: string;
  recommendation: string;
  severity: "low" | "medium" | "high" | "critical";
}

export interface FactCheckFlag {
  paragraph_index: number;
  excerpt: string;
  type: "quote" | "statistic";
  message: string;
}

export interface ReviewResult {
  overall_score: number;
  verdict: string;
  scores: Record<string, number>;
  issues: ReviewIssue[];
  facts_to_verify: FactCheckFlag[];
  revised_text: string;
  extracted_title?: string;
  extracted_body?: string;
  from_cache?: boolean;
}