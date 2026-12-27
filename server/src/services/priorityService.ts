import { ComplaintPriority } from '@prisma/client';

export interface PriorityResult {
  priority: ComplaintPriority;
  score: number; // 0-100 transparent weighted score
  severity: number; // 1-10
  reasons: string[];
  hazardTags: string[];
}

const CATEGORY_BASE_SCORE: Record<number, number> = {
  1: 55, // Potholes
  2: 40, // Garbage overflow
  3: 60, // Water leakage & drainage
  4: 42, // Streetlight failures
  5: 40, // Traffic & parking
  6: 35, // Broken footpaths
  7: 50, // Public sanitation
  8: 75, // Drinking water supply
  9: 52, // Illegal dumping
  10: 25, // Other
};

// Transparent bilingual + Kanglish hazard keyword rules
const HAZARD_RULES: Array<{
  pattern: RegExp;
  points: number;
  tag: string;
  reason: string;
}> = [
  {
    pattern: /live wire|electrocute|short circuit|spark|high voltage|ವಿದ್ಯುತ್|ಶಾಕ್|current/i,
    points: 35,
    tag: 'Electrical Hazard',
    reason: 'Potential live electrical hazard detected (+35)',
  },
  {
    pattern: /open drain|manhole|open pit|deep crater|falling|accident|skid|ಅಪಘಾತ|ಗುಂಡಿ|gundi|ಮ್ಯಾನ್.?ಹೋಲ್/i,
    points: 25,
    tag: 'Immediate Safety Risk',
    reason: 'Active fall/accident hazard mentioned (+25)',
  },
  {
    pattern: /no water|zero water|drinking water|potable|contaminat|sewage mix|ಕುಡಿಯುವ ನೀರು|ನೀರು ಇಲ್ಲ|neeru illa/i,
    points: 22,
    tag: 'Essential Service Disruption',
    reason: 'Potable water disruption or contamination (+22)',
  },
  {
    pattern: /school|hospital|clinic|metro|bus stop|elderly|senior|children|women safety|ಶಾಲೆ|ಆಸ್ಪತ್ರೆ|ಮಕ್ಕಳು/i,
    points: 18,
    tag: 'Sensitive Location / Vulnerable Group',
    reason: 'Affects school, hospital, transit, or vulnerable pedestrians (+18)',
  },
  {
    pattern: /flood|submerg|main line|burst|overflow|gushing|ಪ್ರವಾಹ|ಸೋರಿಕೆ|sewage|ಕೊಳಚೆ/i,
    points: 16,
    tag: 'Severe Overflow / Flooding',
    reason: 'Flooding, main pipe burst, or severe overflow (+16)',
  },
  {
    pattern: /dark|pitch dark|night|broken lock|ಕತ್ತಲೆ|ರಾತ್ರಿ|kattale/i,
    points: 12,
    tag: 'Night Visibility / Safety',
    reason: 'Night-time visibility or safety concern (+12)',
  },
  {
    pattern: /lake|buffer zone|illegal dump|construction debris|rubble|ಕೆರೆ|ಅಕ್ರಮ|kasa|ಕಸ/i,
    points: 12,
    tag: 'Environmental Risk',
    reason: 'Environmental or lake-buffer encroachment risk (+12)',
  },
];

/**
 * Transparent, explainable rule-based priority calculation.
 * Upvote boost is deliberately capped so less-active wards are never neglected.
 */
export function calculateRuleBasedPriority(params: {
  categoryId: number;
  title: string;
  description: string;
  upvoteCount?: number;
}): PriorityResult {
  const base = CATEGORY_BASE_SCORE[params.categoryId] ?? 35;
  let score = base;
  const reasons: string[] = [`Base risk score for category #${params.categoryId} (+${base})`];
  const hazardTags: string[] = [];

  const text = `${params.title} ${params.description}`;
  for (const rule of HAZARD_RULES) {
    if (rule.pattern.test(text)) {
      score += rule.points;
      hazardTags.push(rule.tag);
      reasons.push(rule.reason);
    }
  }

  // Fair capped community boost (max +10 pts)
  const upvotes = params.upvoteCount ?? 0;
  const upvoteBoost = upvotes >= 50 ? 10 : upvotes >= 20 ? 6 : upvotes >= 10 ? 3 : 0;
  if (upvoteBoost > 0) {
    score += upvoteBoost;
    reasons.push(`Community support boost for ${upvotes} upvotes (+${upvoteBoost}, capped at +10)`);
  }

  const clampedScore = Math.min(100, Math.max(0, score));
  const severity = Math.min(10, Math.max(1, Math.round(clampedScore / 10)));

  let priority: ComplaintPriority = 'low';
  if (clampedScore >= 82) {
    priority = 'critical';
  } else if (clampedScore >= 60) {
    priority = 'high';
  } else if (clampedScore >= 40) {
    priority = 'medium';
  }

  return { priority, score: clampedScore, severity, reasons, hazardTags };
}

const KANGLISH_MARKERS =
  /\b(neeru|kasa|kassa|gundi|raste|charandi|deepa|kattale|agide|ide|illa|maadi|madi|beedi|hakidare|tumba|samasye|niru)\b/i;

export function detectTextLanguage(text: string): 'en' | 'kn' | 'kn-en' | 'other' {
  const hasKannada = /[\u0C80-\u0CFF]/.test(text);
  const hasLatin = /[a-zA-Z]/.test(text);
  if (hasKannada && hasLatin) return 'kn-en';
  if (hasKannada) return 'kn';
  if (hasLatin && KANGLISH_MARKERS.test(text)) return 'kn-en';
  if (hasLatin) return 'en';
  return 'other';
}
