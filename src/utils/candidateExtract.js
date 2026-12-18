/**
 * Rule-based / regex candidate field extraction.
 * Never invents values — returns null when not confidently found.
 */

const EMAIL_RE =
  /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

const PHONE_RE =
  /(?:(?:\+|00)?\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{3,5}(?:[\s-]?\d{1,5})?/g;

const LINKEDIN_RE =
  /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9\-_%/]+/gi;

const URL_RE =
  /https?:\/\/[^\s)>\]]+/gi;

const SKILL_DICTIONARY = [
  'javascript', 'typescript', 'node.js', 'nodejs', 'react', 'angular', 'vue',
  'python', 'java', 'c#', 'c++', 'go', 'golang', 'ruby', 'php', 'swift', 'kotlin',
  'sql', 'mongodb', 'mysql', 'postgresql', 'redis', 'elasticsearch',
  'aws', 'azure', 'gcp', 'docker', 'kubernetes', 'jenkins', 'ci/cd',
  'html', 'css', 'sass', 'tailwind', 'next.js', 'express', 'nestjs',
  'graphql', 'rest', 'microservices', 'linux', 'git', 'jira',
  'machine learning', 'tensorflow', 'pytorch', 'nlp', 'data science',
  'selenium', 'cypress', 'jest', 'mocha', 'figma', 'photoshop',
  'salesforce', 'sap', 'power bi', 'tableau', 'excel',
];

const DEGREE_RE =
  /\b((?:B\.?\s?Tech|M\.?\s?Tech|B\.?\s?E\.?|M\.?\s?E\.?|B\.?\s?Sc|M\.?\s?Sc|MBA|MCA|BCA|B\.?\s?Com|M\.?\s?Com|Ph\.?\s?D|Bachelor(?:'s)?|Master(?:'s)?|Diploma)[^,\n]{0,80})/i;

const EXPERIENCE_RE =
  /(?:total\s+)?(?:experience|exp\.?)[:\s-]*([0-9]+(?:\.[0-9]+)?\s*\+?\s*(?:years?|yrs?|months?)(?:\s*(?:\+|and|&)?\s*[0-9]+\s*(?:months?|yrs?|years?))?)/i;

const RELEVANT_EXP_RE =
  /(?:relevant|rel\.?)\s*(?:experience|exp\.?)[:\s-]*([0-9]+(?:\.[0-9]+)?\s*\+?\s*(?:years?|yrs?|months?))/i;

const NOTICE_RE =
  /notice\s*period[:\s-]*([^\n,]{2,40})/i;

const CURRENT_SALARY_RE =
  /(?:current|ctc|present)\s*(?:salary|ctc|pay)?[:\s-]*([^\n,]{2,40})/i;

const EXPECTED_SALARY_RE =
  /(?:expected|desired|negotiable)?\s*(?:salary|ctc|pay|expectation)[:\s-]*([^\n,]{2,40})/i;

const LOCATION_RE =
  /(?:location|address|based\s+in|city)[:\s-]*([A-Za-z0-9 ,.-]{2,60})/i;

const COMPANY_RE =
  /(?:current\s+company|company|organization|organisation|employer)[:\s-]*([^\n]{2,80})/i;

const DESIGNATION_RE =
  /(?:current\s+)?(?:designation|title|role|position)[:\s-]*([^\n]{2,80})/i;

const UNIVERSITY_RE =
  /(?:university|college|institute|institution)[:\s-]*([^\n]{2,100})/i;

const GRAD_YEAR_RE =
  /(?:graduation|passed\s*out|year\s*of\s*(?:passing|completion))[:\s-]*((?:19|20)\d{2})/i;

const NAME_LABEL_RE =
  /(?:full\s*name|candidate\s*name|name)[:\s-]+([A-Za-z][A-Za-z .']{1,60})/i;

const CRITICAL_FIELDS = [
  'fullName',
  'email',
  'phone',
];

const IMPORTANT_FIELDS = [
  ...CRITICAL_FIELDS,
  'location',
  'currentCompany',
  'currentDesignation',
  'totalExperience',
  'technicalSkills',
];

const normalizePhone = (raw) => {
  if (!raw) return null;
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.replace(/\D/g, '').length < 10) return null;
  return digits;
};

const unique = (arr) => [...new Set(arr.filter(Boolean))];

const firstMatch = (text, regex) => {
  const m = text.match(regex);
  return m ? (m[1] || m[0]).trim() : null;
};

const extractEmails = (text) => {
  const matches = text.match(EMAIL_RE) || [];
  return unique(matches.map((e) => e.toLowerCase()));
};

const extractPhones = (text) => {
  const matches = text.match(PHONE_RE) || [];
  return unique(
    matches
      .map(normalizePhone)
      .filter(Boolean)
      .filter((p) => p.replace(/\D/g, '').length >= 10)
  );
};

const extractSkills = (text) => {
  const lower = text.toLowerCase();
  const found = [];

  for (const skill of SKILL_DICTIONARY) {
    const pattern = new RegExp(
      `\\b${skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}\\b`,
      'i'
    );
    if (pattern.test(lower)) {
      found.push(skill.replace(/\b\w/g, (c) => c.toUpperCase()));
    }
  }

  // Skills section line grab
  const skillsSection = text.match(
    /(?:technical\s*)?skills?\s*[:\-]?\s*([\s\S]{0,400}?)(?:\n\s*\n|experience|education|projects|certification|$)/i
  );
  if (skillsSection?.[1]) {
    const parts = skillsSection[1]
      .split(/[,|/•\n]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 1 && s.length < 40);
    found.push(...parts.slice(0, 30));
  }

  return unique(found).slice(0, 40);
};

const extractPreviousCompanies = (text) => {
  const companies = [];
  const section = text.match(
    /(?:experience|work\s+history|employment)([\s\S]{0,1500}?)(?:education|skills|projects|certification|$)/i
  );
  const block = section?.[1] || text;
  const lines = block.split(/\n/).map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    const atCompany = line.match(
      /(?:at|@|company[:\s]+)\s*([A-Z][A-Za-z0-9 &.,-]{1,60})/
    );
    if (atCompany) {
      companies.push(atCompany[1].trim());
    }
  }

  return unique(companies).slice(0, 10);
};

const extractCertifications = (text) => {
  const section = text.match(
    /certifications?\s*[:\-]?\s*([\s\S]{0,500}?)(?:\n\s*\n|education|experience|skills|$)/i
  );
  if (!section?.[1]) return [];

  return unique(
    section[1]
      .split(/[,|\n•]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 2 && s.length < 80)
  ).slice(0, 15);
};

const extractName = (text, senderName) => {
  const labeled = firstMatch(text, NAME_LABEL_RE);
  if (labeled && labeled.split(/\s+/).length <= 5) {
    return labeled.replace(/\s+/g, ' ');
  }

  // First non-empty line that looks like a person name
  const lines = text
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 8);

  for (const line of lines) {
    if (
      line.length > 2 &&
      line.length < 60 &&
      !line.includes('@') &&
      !/\d{3,}/.test(line) &&
      !/resume|curriculum|cv\b|profile|objective/i.test(line) &&
      /^[A-Za-z][A-Za-z .']+$/.test(line) &&
      line.split(/\s+/).length <= 5
    ) {
      return line;
    }
  }

  if (senderName && /^[A-Za-z][A-Za-z .']+$/.test(senderName.trim())) {
    return senderName.trim();
  }

  return null;
};

const extractPortfolio = (text, linkedin) => {
  const urls = text.match(URL_RE) || [];
  const portfolio = urls.find(
    (u) =>
      !/linkedin\.com/i.test(u) &&
      /(github\.com|gitlab\.com|behance\.net|dribbble\.com|portfolio|vercel\.app|netlify\.app)/i.test(
        u
      )
  );
  return portfolio || null;
};

/**
 * @param {string} text
 * @param {{ senderName?: string, senderEmail?: string }} hints
 */
const extractCandidateFields = (text, hints = {}) => {
  const clean = (text || '').replace(/\r/g, '\n');
  const emails = extractEmails(clean);
  const phones = extractPhones(clean);
  const linkedinMatch = clean.match(LINKEDIN_RE);

  const fields = {
    fullName: extractName(clean, hints.senderName),
    email: emails[0] || hints.senderEmail || null,
    phone: phones[0] || null,
    alternatePhone: phones[1] || null,
    location: firstMatch(clean, LOCATION_RE),
    currentCompany: firstMatch(clean, COMPANY_RE),
    currentDesignation: firstMatch(clean, DESIGNATION_RE),
    totalExperience: firstMatch(clean, EXPERIENCE_RE),
    relevantExperience: firstMatch(clean, RELEVANT_EXP_RE),
    technicalSkills: extractSkills(clean),
    previousCompanies: extractPreviousCompanies(clean),
    education: firstMatch(clean, DEGREE_RE),
    degree: firstMatch(clean, DEGREE_RE),
    university: firstMatch(clean, UNIVERSITY_RE),
    graduationYear: firstMatch(clean, GRAD_YEAR_RE),
    certifications: extractCertifications(clean),
    linkedinUrl: linkedinMatch ? linkedinMatch[0] : null,
    portfolioUrl: null,
    currentSalary: firstMatch(clean, CURRENT_SALARY_RE),
    expectedSalary: firstMatch(clean, EXPECTED_SALARY_RE),
    noticePeriod: firstMatch(clean, NOTICE_RE),
  };

  fields.portfolioUrl = extractPortfolio(clean, fields.linkedinUrl);

  const missingFields = IMPORTANT_FIELDS.filter((key) => {
    const value = fields[key];
    if (Array.isArray(value)) return value.length === 0;
    return value === null || value === undefined || value === '';
  });

  const criticalMissing = CRITICAL_FIELDS.filter((key) => !fields[key]);
  const needsManualReview =
    criticalMissing.length > 0 || missingFields.length >= 4;

  let extractionStatus = 'completed';
  if (criticalMissing.length === CRITICAL_FIELDS.length) {
    extractionStatus = 'failed';
  } else if (needsManualReview || missingFields.length > 0) {
    extractionStatus = 'partial';
  }

  return {
    fields,
    missingFields,
    needsManualReview,
    extractionStatus,
  };
};

module.exports = {
  extractCandidateFields,
  IMPORTANT_FIELDS,
  CRITICAL_FIELDS,
};
