/* Which labs have a running machine: every src/live/labs/<slug>/lab.js. Loaded one by one, so that a mistake in one lab
   stays on the page of that lab. */
const found = import.meta.glob<{ lab: any }>('../../live/labs/*/lab.js');
const slugOf = (file: string) => file.split('/').at(-2)!;
export const isLive = new Set(Object.keys(found).map(slugOf));
export const loadLab = async (slug: string) => (await Object.entries(found).find(([file]) => slugOf(file) === slug)![1]()).lab;

export const categoryName: Record<string, string> = {
  storage: 'Storage & Data', distributed: 'Distributed Systems', messaging: 'Messaging & Streaming', networking: 'Networking & Web', platform: 'Platform & Infra',
  runtimes: 'Compilers & Runtimes', security: 'Security & Identity', 'ai-foundations': 'AI Foundations', 'local-genai': 'Local GenAI',
};
export const languageName: Record<string, string> = { rust: 'Rust', go: 'Go', python: 'Python', c: 'C', zig: 'Zig', java: 'Java', mixed: 'Go and Java' };
