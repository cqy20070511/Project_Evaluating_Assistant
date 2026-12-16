// Keep the problem, novelty claim, method, validation, and fallback visible.
const sectionBudgets = {
  'problem statement': 650,
  motivation: 800,
  'proposed method': 1500,
  'step-by-step experiment plan': 1200,
  'test case examples': 200,
  'fallback plan': 450
};

export function compactProposal(text) {
  const sections = text.trim().split(/\r?\n(?=\d+\.\s+[A-Za-z][^\r\n:]+:)/);
  return sections.map(section => {
    const name = section.match(/^\d+\.\s+([^:\r\n]+):/)?.[1].toLowerCase();
    const budget = sectionBudgets[name];
    if (!budget || section.length <= budget) return section.trim();
    const headLength = Math.floor(budget * 0.7);
    const head = section.slice(0, headLength).replace(/\s+\S*$/, '');
    const tail = section.slice(-(budget - headLength)).replace(/^\S*\s+/, '');
    return head + '\n[section shortened]\n' + tail.trim();
  }).join('\n\n');
}
