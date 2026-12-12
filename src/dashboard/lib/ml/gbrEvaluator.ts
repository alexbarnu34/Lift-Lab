/**
 * Cloud evaluator for the scikit-learn GradientBoostingRegressor trained in Python
 * on consecutive Spotify chart days.
 * Runs directly inside Next.js / Vercel Serverless with zero Python runtime required.
 */
import modelArtifact from "./trained_chart_gbr.json";

export interface ExportedTree {
  feature: number[];
  threshold: number[];
  left: number[];
  right: number[];
  value: number[];
}

export interface ExportedGbrModel {
  method: string;
  trainedThrough: string;
  countries: string[];
  countryNames: Record<string, string>;
  initPrediction: number;
  learningRate: number;
  residualStd: number;
  anomalyZThreshold: number;
  trees: ExportedTree[];
}

const MODEL = modelArtifact as ExportedGbrModel;

export const TRAINED_THROUGH = MODEL.trainedThrough;
export const COUNTRY_CODES = MODEL.countries;
export const COUNTRY_NAMES = MODEL.countryNames;
export const ML_METHOD = MODEL.method;

export function predictDailyLogDelta(features: readonly number[]): number {
  let sum = MODEL.initPrediction;
  const lr = MODEL.learningRate;
  for (const tree of MODEL.trees) {
    let node = 0;
    while (tree.left[node] !== -1) {
      const featIdx = tree.feature[node];
      node = features[featIdx] <= tree.threshold[node] ? tree.left[node] : tree.right[node];
    }
    sum += lr * tree.value[node];
  }
  return sum;
}

/** Python-compatible Monday=0 .. Sunday=6 weekday from UTC Date. */
export function pythonWeekday(date: Date): number {
  return (date.getUTCDay() + 6) % 7;
}

export function buildChartFeatures(
  prevLogStreams: number,
  momentum3d: number,
  momentum7d: number,
  prevRank: number | null,
  date: Date,
  countryCode: string,
): number[] {
  const wd = pythonWeekday(date);
  const angle = (2 * Math.PI * wd) / 7;
  const ccIdx = Math.max(0, MODEL.countries.indexOf(countryCode));
  return [
    prevLogStreams,
    momentum3d,
    momentum7d,
    prevRank !== null ? prevRank / 200 : 0.5,
    Math.sin(angle),
    Math.cos(angle),
    ccIdx,
  ];
}

export function isAnomalyLogJump(actualDelta: number, predictedDelta: number): boolean {
  return actualDelta - predictedDelta > MODEL.anomalyZThreshold * MODEL.residualStd;
}
