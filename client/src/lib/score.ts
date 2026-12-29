import type { FlowerTone } from "../bloom/Plant";

// Score bands for the model output (0..1). Mirrors LOW_SCORE / FOCUS_THRESHOLD / GOOD_SCORE in server/app/config.py.
export const LOW_SCORE = 0.4; // below: not focused -> red, thirsty plant
export const FOCUS_THRESHOLD = 0.5; // at or above: counts as focused time, the plant grows
export const GOOD_SCORE = 0.7; // at or above: well focused -> green

export const scoreColor = (s: number) => (s < LOW_SCORE ? "var(--terra)" : s < GOOD_SCORE ? "var(--sun)" : "var(--leaf)");

export const scoreLabel = (s: number) =>
  s < 0.15 ? "לא מול המסך" : s < LOW_SCORE ? "לא מרוכז/ת" : s < 0.6 ? "ריכוז נמוך" : s < 0.85 ? "מרוכז/ת" : "מרוכז/ת מאוד";

/** petal shade in the garden by the session's average score: the better the focus, the richer the color */
export function flowerColor(avg: number | null | undefined): FlowerTone {
  if (avg == null || avg < FOCUS_THRESHOLD) return "lemon";
  return avg >= GOOD_SCORE ? "gold" : "sun";
}
