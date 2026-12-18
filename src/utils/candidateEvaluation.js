/**
 * Rule-based candidate evaluation against optional job requirements.
 * Returns null overallMatchPercentage when requirements are missing.
 */

const normalizeSkill = (skill) =>
  String(skill || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const uniqueNormalized = (list = []) => {
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const raw = String(item || '').trim();
    if (!raw) continue;
    const key = normalizeSkill(raw);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(raw);
  }
  return result;
};

const parseExperienceYears = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && !Number.isNaN(value)) return value;

  const text = String(value).toLowerCase();
  const yearMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:\+)?\s*(?:years?|yrs?)/);
  if (yearMatch) return Number(yearMatch[1]);

  const monthMatch = text.match(/(\d+)\s*(?:months?|mos?)/);
  if (monthMatch) return Number(monthMatch[1]) / 12;

  const bare = text.match(/^(\d+(?:\.\d+)?)$/);
  if (bare) return Number(bare[1]);

  return null;
};

const matchSkills = (candidateSkills = [], required = []) => {
  const candidateKeys = new Set(
    candidateSkills.map(normalizeSkill).filter(Boolean)
  );
  const matched = [];
  const missing = [];

  for (const skill of uniqueNormalized(required)) {
    const key = normalizeSkill(skill);
    if (candidateKeys.has(key)) {
      matched.push(skill);
    } else {
      // soft contains match (e.g. "Node" vs "Node.js")
      const soft = [...candidateKeys].some(
        (c) => c.includes(key) || key.includes(c)
      );
      if (soft) matched.push(skill);
      else missing.push(skill);
    }
  }

  return { matched, missing };
};

/**
 * @param {object} candidate
 * @param {{ requiredSkills?: string[], preferredSkills?: string[], minExperienceYears?: number|null }} requirements
 */
const evaluateCandidate = (candidate, requirements = {}) => {
  const requiredSkills = uniqueNormalized(requirements.requiredSkills || []);
  const preferredSkills = uniqueNormalized(requirements.preferredSkills || []);
  const minExperienceYears =
    requirements.minExperienceYears === undefined ||
    requirements.minExperienceYears === null ||
    requirements.minExperienceYears === ''
      ? null
      : Number(requirements.minExperienceYears);

  const hasRequirements =
    requiredSkills.length > 0 ||
    preferredSkills.length > 0 ||
    (minExperienceYears !== null && !Number.isNaN(minExperienceYears));

  if (!hasRequirements) {
    return {
      evaluated: false,
      requiredSkillsMatched: [],
      missingRequiredSkills: [],
      preferredSkillsMatched: [],
      experienceMatch: null,
      overallMatchPercentage: null,
      label: 'Not Evaluated',
      jobRequirements: {
        requiredSkills: [],
        preferredSkills: [],
        minExperienceYears: null,
      },
    };
  }

  const candidateSkills = candidate.technicalSkills || [];
  const required = matchSkills(candidateSkills, requiredSkills);
  const preferred = matchSkills(candidateSkills, preferredSkills);

  const candidateYears = parseExperienceYears(
    candidate.relevantExperience || candidate.totalExperience
  );

  let experienceMatch = null;
  let experienceScore = null;

  if (minExperienceYears !== null && !Number.isNaN(minExperienceYears)) {
    if (candidateYears === null) {
      experienceMatch = 'unknown';
      experienceScore = 50;
    } else if (candidateYears >= minExperienceYears) {
      experienceMatch = 'matched';
      experienceScore = 100;
    } else if (candidateYears >= minExperienceYears * 0.75) {
      experienceMatch = 'partial';
      experienceScore = 60;
    } else {
      experienceMatch = 'below';
      experienceScore = 20;
    }
  }

  const requiredWeight = 0.6;
  const preferredWeight = 0.25;
  const experienceWeight = 0.15;

  let score = 0;
  let weightTotal = 0;

  if (requiredSkills.length > 0) {
    const requiredScore =
      (required.matched.length / requiredSkills.length) * 100;
    score += requiredScore * requiredWeight;
    weightTotal += requiredWeight;
  }

  if (preferredSkills.length > 0) {
    const preferredScore =
      (preferred.matched.length / preferredSkills.length) * 100;
    score += preferredScore * preferredWeight;
    weightTotal += preferredWeight;
  }

  if (experienceScore !== null) {
    score += experienceScore * experienceWeight;
    weightTotal += experienceWeight;
  }

  const overallMatchPercentage =
    weightTotal > 0 ? Math.round(score / weightTotal) : null;

  return {
    evaluated: true,
    requiredSkillsMatched: required.matched,
    missingRequiredSkills: required.missing,
    preferredSkillsMatched: preferred.matched,
    experienceMatch,
    overallMatchPercentage,
    label: `${overallMatchPercentage}%`,
    jobRequirements: {
      requiredSkills,
      preferredSkills,
      minExperienceYears:
        minExperienceYears !== null && !Number.isNaN(minExperienceYears)
          ? minExperienceYears
          : null,
    },
  };
};

module.exports = {
  evaluateCandidate,
  parseExperienceYears,
  REJECTION_REASON_SUGGESTIONS: [
    'Skills Mismatch',
    'Insufficient Experience',
    'Salary Mismatch',
    'Technical Interview Failed',
    'Communication Issues',
    'Position Filled',
    'Candidate Not Responsive',
    'Other',
  ],
};
