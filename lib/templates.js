/** Ready-made tasks. With DEMO_MODE=templates, these are the only ones that run on WebPilot's own AI key. */
export const TEMPLATES = [
  { id: "compare-plans", label: "Compare plans", about: "Free plans of three hosting providers", prompt: "Compare the current free plans of Vercel, Netlify and Cloudflare Pages: bandwidth, build minutes and limits on commercial use.", startUrl: null },
  { id: "top-stories", label: "Collect top stories", about: "The 10 top stories on Hacker News", prompt: "Collect the title, points and link of the 10 top stories on Hacker News right now.", startUrl: "https://news.ycombinator.com" },
  { id: "latest-release", label: "Look up a release", about: "The latest Python and what changed", prompt: "Find the latest stable Python release, its release date and the three biggest changes in it.", startUrl: "https://www.python.org" },
];

/** Compared by content, so running a finished template task again also counts. */
export const isTemplate = ({ prompt, startUrl }) => TEMPLATES.some((t) => t.prompt === prompt && (t.startUrl ?? null) === (startUrl ?? null));
