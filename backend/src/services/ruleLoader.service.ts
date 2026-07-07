import { readFileSync } from "fs";
import path from "path";
import { RulesConfig } from "../types/review.types"; // atau .js jika error saat run

let cachedConfig: RulesConfig | null = null;

export function loadRulesConfig(): RulesConfig {
  if (cachedConfig) return cachedConfig;

  // PERBAIKAN: Menggunakan process.cwd() sebagai pengganti __dirname di ESM
  const configPath = path.join(process.cwd(), "src", "config", "rules_config.json");
  const raw = readFileSync(configPath, "utf-8");
  const config: RulesConfig = JSON.parse(raw);

  const totalWeight = Object.values(config.aspect_weights).reduce((sum: number, w: number) => sum + w, 0);
  if (Math.abs(totalWeight - 1) > 0.001) {
    throw new Error(`rules_config.json invalid: total aspect_weights = ${totalWeight}, harus 1.0`);
  }

  cachedConfig = config;
  return config;
}