// Pure, dependency-free keyword categorizer. Given a free-text transaction
// description, propose a category by matching whole-word keywords. No
// database, no req — the same contract as src/utils/analytics.js.

export const CATEGORY_KEYWORDS = {
  food: ['grocery', 'supermarket', 'restaurant', 'cafe', 'coffee', 'takeaway', 'pizza'],
  transport: ['uber', 'taxi', 'car', 'fuel', 'petrol', 'train', 'bus', 'parking'],
  rent: ['rent', 'landlord', 'mortgage'],
  utilities: ['electricity', 'gas bill', 'water', 'internet', 'broadband', 'phone'],
  entertainment: ['cinema', 'netflix', 'spotify', 'concert', 'game'],
  health: ['pharmacy', 'doctor', 'dentist', 'gym'],
  shopping: ['amazon', 'clothes', 'shoes'],
};

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function categorize(description) {
  if (!description) return null;

  const text = description.toLowerCase();

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const keyword of keywords) {
      const pattern = new RegExp(`\\b${escapeRegExp(keyword)}\\b`);
      if (pattern.test(text)) {
        return category;
      }
    }
  }

  return null;
}
