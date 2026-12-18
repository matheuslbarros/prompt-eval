// Draws docs/demo.svg: an animated tour of the app for the README.
// It plays three screens in a loop: writing a prompt against the technique checklist, running an eval,
// and comparing two prompt versions. The prompt, test cases and scores are written by hand.
// Run with: npm run readme:svg
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const WIDTH = 960;
const HEIGHT = 636;
const LOOP_SECONDS = 17;
const END = 16.2;

// The app's dark theme, from src/index.css, as hex.
const COLOR = {
  bg: "#0d0d10",
  card: "#16161a",
  muted: "#212126",
  border: "#2a2a30",
  text: "#f3f3f5",
  mutedText: "#a1a1aa",
  faint: "#6b6b75",
  primary: "#b6e84a",
  primaryText: "#1c2a0e",
  success: "#4ccf8f",
  warning: "#f2b84b",
  danger: "#ef5f4f",
  tag: "#b19cf5",
};

const SANS = 'Inter,ui-sans-serif,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
const MONO = '"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace';

// When each screen is on.
const PANEL_HEIGHT = 404;

const SCENES = {
  prompts: [0, 5.4],
  runs: [5.6, 11.0],
  compare: [11.2, END],
} as const;

const rules: string[] = [];
let ruleCount = 0;

function pct(seconds: number): string {
  return `${((seconds / LOOP_SECONDS) * 100).toFixed(3)}%`;
}

function escapeXml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** A class that fades an element in at `from` and out at `to` (seconds into the loop). */
function shown(from: number, to = END, fade = 0.25): string {
  const name = `v${ruleCount++}`;
  rules.push(
    `@keyframes ${name}{0%,${pct(from)}{opacity:0}${pct(from + fade)},${pct(to)}{opacity:1}${pct(to + fade)},100%{opacity:0}}`,
    `.${name}{opacity:0;animation:${name} ${LOOP_SECONDS}s linear infinite}`,
  );
  return `a ${name} ${to >= END ? "f" : "nf"}`;
}

/** A class that grows a bar from its left edge between `from` and `to`. */
function grow(from: number, to: number): string {
  const name = `g${ruleCount++}`;
  rules.push(
    `@keyframes ${name}{0%,${pct(from)}{transform:scaleX(0)}${pct(to)},${pct(END + 0.25)}{transform:scaleX(1)}100%{transform:scaleX(1)}}`,
    `.${name}{transform-box:fill-box;transform-origin:left center;transform:scaleX(0);animation:${name} ${LOOP_SECONDS}s ease-out infinite}`,
  );
  return `a ${name} gr`;
}

interface TextOptions {
  readonly size?: number;
  readonly color?: string;
  readonly mono?: boolean;
  readonly weight?: number;
  readonly anchor?: "start" | "end" | "middle";
  readonly className?: string;
}

function text(x: number, y: number, content: string, options: TextOptions = {}): string {
  const attributes = [
    `x="${x}"`,
    `y="${y}"`,
    `font-size="${options.size ?? 13}"`,
    `fill="${options.color ?? COLOR.text}"`,
    options.mono ? 'class="m"' : "",
    options.weight ? `font-weight="${options.weight}"` : "",
    options.anchor ? `text-anchor="${options.anchor}"` : "",
  ].filter(Boolean);
  const element = `<text ${attributes.join(" ")}>${escapeXml(content)}</text>`;
  return options.className ? `<g class="${options.className}">${element}</g>` : element;
}

/** A value that changes over time: each entry shows from its time until the next one. */
function staged(
  x: number,
  y: number,
  values: ReadonlyArray<readonly [number, string]>,
  options: TextOptions,
  end = END,
): string {
  return values
    .map(([from, value], index) => {
      const next = values[index + 1];
      return text(x, y, value, { ...options, className: shown(from, next ? next[0] : end, 0.05) });
    })
    .join("");
}

/** A line of the prompt template, with {placeholders} and <tags> coloured like the editor does. */
function codeLine(x: number, y: number, line: string): string {
  const parts = line.split(/(\{[a-z_]+\}|<\/?[a-z_]+>)/g).filter(Boolean);
  const spans = parts
    .map((part) => {
      const color = part.startsWith("{") ? COLOR.primary : part.startsWith("<") ? COLOR.tag : COLOR.text;
      return `<tspan fill="${color}">${escapeXml(part)}</tspan>`;
    })
    .join("");
  return `<text x="${x}" y="${y}" font-size="12.5" class="m">${spans}</text>`;
}

function panel(x: number, y: number, width: number, height: number): string {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="10" fill="${COLOR.card}" stroke="${COLOR.border}"/>`;
}

function scoreTone(score: number): string {
  if (score >= 7) return COLOR.success;
  if (score >= 5) return COLOR.warning;
  return COLOR.danger;
}

/** The score pill the app shows next to every result. */
function scoreBadge(x: number, y: number, score: number, className?: string): string {
  const color = scoreTone(score);
  const badge = [
    `<rect x="${x}" y="${y}" width="44" height="22" rx="6" fill="${color}" fill-opacity="0.15"/>`,
    text(x + 22, y + 15.5, score.toFixed(1), { size: 13, weight: 600, color, anchor: "middle" }),
  ].join("");
  return className ? `<g class="${className}">${badge}</g>` : badge;
}

function header(): string {
  const tabs = ["Prompts", "Dataset", "Runs", "Compare", "Settings"];
  const active: Record<string, readonly [number, number]> = {
    Prompts: SCENES.prompts,
    Runs: SCENES.runs,
    Compare: SCENES.compare,
  };
  let tabX = 28;
  const tabParts = tabs.map((tab) => {
    const width = tab.length * 7.6 + 28;
    const x = tabX;
    tabX += width + 4;
    const window = active[tab];
    const highlight = window
      ? `<g class="${shown(window[0], window[1], 0.15)}"><rect x="${x}" y="160" width="${width}" height="28" rx="6" fill="${COLOR.card}" stroke="${COLOR.border}"/>${text(x + width / 2, 179, tab, { size: 13, weight: 500, anchor: "middle" })}</g>`
      : "";
    return text(x + width / 2, 179, tab, { size: 13, color: COLOR.mutedText, anchor: "middle" }) + highlight;
  });

  return [
    `<rect width="${WIDTH}" height="${HEIGHT}" rx="12" fill="${COLOR.bg}"/>`,
    `<rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${HEIGHT - 1}" rx="12" fill="none" stroke="${COLOR.border}"/>`,
    `<rect x="24" y="17" width="26" height="26" rx="6" fill="${COLOR.primary}"/>`,
    `<path d="M29 30 h4 l2.5 -6 l4 12 l2.5 -6 h4" fill="none" stroke="${COLOR.primaryText}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    text(60, 35, "Prompt Eval", { size: 15, weight: 600 }),
    text(WIDTH - 24, 35, "claude-haiku-4-5", { size: 12, color: COLOR.mutedText, mono: true, anchor: "end" }),
    text(WIDTH - 146, 35, "anthropic · grader", { size: 12, color: COLOR.mutedText, anchor: "end" }),
    `<line x1="0" y1="60" x2="${WIDTH}" y2="60" stroke="${COLOR.border}"/>`,
    text(24, 88, "Projects /", { size: 12, color: COLOR.mutedText }),
    text(24, 114, "Athlete meal plans", { size: 20, weight: 600 }),
    text(24, 136, "inputs: height, weight, goal, restrictions · output: JSON", {
      size: 12,
      color: COLOR.faint,
      mono: true,
    }),
    `<rect x="24" y="156" width="${tabX - 20}" height="36" rx="8" fill="${COLOR.muted}"/>`,
    ...tabParts,
  ].join("");
}

// Screen 1: the prompt editor fills in, and the technique checklist goes green.

const TEMPLATE: ReadonlyArray<readonly [number, string]> = [
  [0.5, "Generate a one-day meal plan for an athlete that meets"],
  [0.7, "their dietary restrictions."],
  [1.1, "<athlete_information>"],
  [1.3, "Height: {height}  Weight: {weight}"],
  [1.5, "Goal: {goal}  Restrictions: {restrictions}"],
  [1.7, "</athlete_information>"],
  [2.2, "Guidelines:"],
  [2.4, "1. Include daily calories and macros"],
  [2.6, "2. List each meal with exact portions"],
  [2.8, "3. Respond with JSON only"],
  [3.3, "<sample_input>...</sample_input>"],
  [3.5, "<ideal_output>...</ideal_output>"],
  [3.7, "The output is ideal because it hits the calorie target."],
];

type Check = readonly ["fail" | "warn" | "pass", number][];

const CHECKS: ReadonlyArray<{ readonly name: string; readonly states: Check }> = [
  { name: "Be clear and direct", states: [["fail", 0], ["pass", 0.8]] },
  { name: "Inputs interpolated", states: [["warn", 0], ["pass", 1.6]] },
  { name: "Structure with XML tags", states: [["warn", 0], ["pass", 1.8]] },
  { name: "Be specific (guidelines)", states: [["fail", 0], ["pass", 2.7]] },
  { name: "Output format specified", states: [["fail", 0], ["pass", 2.9]] },
  { name: "Provide examples", states: [["warn", 0], ["pass", 3.8]] },
];

function statusIcon(cx: number, cy: number, state: "fail" | "warn" | "pass"): string {
  const color = state === "pass" ? COLOR.success : state === "warn" ? COLOR.warning : COLOR.danger;
  const mark =
    state === "pass"
      ? `<path d="M${cx - 4} ${cy} l3 3 l5 -6" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
      : state === "warn"
        ? `<path d="M${cx} ${cy - 4} v4.5 M${cx} ${cy + 3.5} v0.5" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>`
        : `<path d="M${cx - 3.5} ${cy - 3.5} l7 7 m0 -7 l-7 7" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>`;
  return `<circle cx="${cx}" cy="${cy}" r="9" fill="${color}" fill-opacity="0.15"/>${mark}`;
}

function promptsScene(): string {
  const [start, end] = SCENES.prompts;
  const top = 208;
  const editorWidth = 560;
  const parts = [
    panel(24, top, editorWidth, PANEL_HEIGHT),
    text(44, top + 30, "Prompt v2", { size: 15, weight: 600 }),
    text(4 + editorWidth, top + 30, "the checklist updates as you type", { size: 12, color: COLOR.faint, anchor: "end" }),
    `<line x1="24" y1="${top + 46}" x2="${24 + editorWidth}" y2="${top + 46}" stroke="${COLOR.border}"/>`,
  ];

  // One row per template line; blank lines between the blocks are left as gaps.
  const gapsBefore = new Set([2, 6, 10]);
  let y = top + 72;
  TEMPLATE.forEach(([at, line], index) => {
    if (gapsBefore.has(index)) y += 8;
    parts.push(
      `<g class="${shown(at)}">${text(44, y, String(index + 1).padStart(2, " "), { size: 12, color: COLOR.faint, mono: true })}${codeLine(72, y, line)}</g>`,
    );
    y += 19;
  });

  // Save button turns into a saved note.
  const buttonY = top + PANEL_HEIGHT - 48;
  parts.push(
    `<g class="${shown(0, 4.3, 0.1)}"><rect x="44" y="${buttonY}" width="96" height="30" rx="7" fill="${COLOR.primary}"/>${text(92, buttonY + 20, "Save as v2", { size: 13, weight: 600, color: COLOR.primaryText, anchor: "middle" })}</g>`,
    `<g class="${shown(4.3)}"><rect x="44" y="${buttonY}" width="150" height="30" rx="7" fill="${COLOR.success}" fill-opacity="0.15"/>${text(119, buttonY + 20, "✓ Saved prompt v2", { size: 13, weight: 600, color: COLOR.success, anchor: "middle" })}</g>`,
    `<rect x="206" y="${buttonY}" width="96" height="30" rx="7" fill="none" stroke="${COLOR.border}"/>`,
    text(254, buttonY + 20, "AI review", { size: 13, anchor: "middle" }),
  );

  // Technique checklist.
  const listX = 24 + editorWidth + 16;
  const listWidth = WIDTH - 24 - listX;
  parts.push(
    panel(listX, top, listWidth, PANEL_HEIGHT),
    text(listX + 20, top + 30, "Technique checklist", { size: 15, weight: 600 }),
    staged(
      listX + listWidth - 20,
      top + 30,
      [
        [0, "0 / 6"],
        [0.8, "1 / 6"],
        [1.6, "2 / 6"],
        [1.8, "3 / 6"],
        [2.7, "4 / 6"],
        [2.9, "5 / 6"],
        [3.8, "6 / 6"],
      ],
      { size: 13, color: COLOR.mutedText, mono: true, anchor: "end" },
    ),
    `<line x1="${listX}" y1="${top + 46}" x2="${listX + listWidth}" y2="${top + 46}" stroke="${COLOR.border}"/>`,
  );
  CHECKS.forEach((check, index) => {
    const rowY = top + 84 + index * 52;
    check.states.forEach(([state, from], stateIndex) => {
      const next = check.states[stateIndex + 1];
      parts.push(`<g class="${shown(from, next ? next[1] : END, 0.1)}">${statusIcon(listX + 32, rowY - 4, state)}</g>`);
    });
    parts.push(text(listX + 52, rowY + 1, check.name, { size: 13 }));
    if (index < CHECKS.length - 1) {
      parts.push(
        `<line x1="${listX + 20}" y1="${rowY + 22}" x2="${listX + listWidth - 20}" y2="${rowY + 22}" stroke="${COLOR.border}" stroke-opacity="0.6"/>`,
      );
    }
  });

  return `<g class="${shown(start, end, 0.2)}">${parts.join("")}</g>`;
}

// Screen 2: the eval runs, every test case is graded, and the totals add up.

const CASES: ReadonlyArray<{ readonly name: string; readonly v1: number; readonly v2: number; readonly at: number }> = [
  { name: "Vegan marathon runner, 3,200 kcal", v1: 6, v2: 9, at: 6.6 },
  { name: "Powerlifter cutting weight, no dairy", v1: 5, v2: 8, at: 7.1 },
  { name: "Teen swimmer with a nut allergy", v1: 7, v2: 9, at: 7.6 },
  { name: "Cyclist on a low-FODMAP diet", v1: 4, v2: 6, at: 8.1 },
  { name: "Gluten-free sprinter gaining mass", v1: 6, v2: 9, at: 8.6 },
  { name: "Halal rower, four meals a day", v1: 7, v2: 9, at: 9.1 },
];

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function runsScene(): string {
  const [start, end] = SCENES.runs;
  const top = 208;
  const parts: string[] = [];

  parts.push(
    text(24, top + 18, "Run #4", { size: 17, weight: 600 }),
    text(104, top + 18, "prompt v2 · 6 test cases · model + JSON syntax grader", { size: 13, color: COLOR.mutedText }),
    `<g class="${shown(start, 9.4, 0.1)}"><rect x="${WIDTH - 124}" y="${top}" width="100" height="26" rx="13" fill="${COLOR.warning}" fill-opacity="0.15"/><circle class="pulse" cx="${WIDTH - 106}" cy="${top + 13}" r="4" fill="${COLOR.warning}"/>${text(WIDTH - 94, top + 18, "Running", { size: 12, color: COLOR.warning })}</g>`,
    `<g class="${shown(9.4)}"><rect x="${WIDTH - 124}" y="${top}" width="100" height="26" rx="13" fill="${COLOR.success}" fill-opacity="0.15"/>${text(WIDTH - 74, top + 18, "Completed", { size: 12, color: COLOR.success, anchor: "middle" })}</g>`,
  );

  // Stat tiles, as on the run page.
  const done = CASES.map((item, index) => {
    const scores = CASES.slice(0, index + 1).map((c) => c.v2);
    return {
      at: item.at + 0.5,
      average: `${average(scores).toFixed(1)} / 10`,
      pass: `${Math.round((scores.filter((score) => score >= 7).length / scores.length) * 100)}%`,
      count: `${index + 1}/6`,
    };
  });
  const tiles: ReadonlyArray<{ readonly label: string; readonly values: ReadonlyArray<readonly [number, string]> }> = [
    { label: "Average score", values: [[0, "– / 10"], ...done.map((d) => [d.at, d.average] as const)] },
    { label: "Pass rate (≥ 7)", values: [[0, "–"], ...done.map((d) => [d.at, d.pass] as const)] },
    { label: "Test cases", values: [[0, "0/6"], ...done.map((d) => [d.at, d.count] as const)] },
    { label: "Errors", values: [[0, "0"]] },
  ];
  const gap = 12;
  const tileWidth = (WIDTH - 48 - gap * 3) / 4;
  tiles.forEach((tile, index) => {
    const x = 24 + index * (tileWidth + gap);
    parts.push(
      `<rect x="${x}" y="${top + 40}" width="${tileWidth}" height="70" rx="10" fill="${COLOR.card}" stroke="${COLOR.border}"/>`,
      text(x + 16, top + 62, tile.label, { size: 12, color: COLOR.mutedText }),
      staged(x + 16, top + 94, tile.values, { size: 22, weight: 600, mono: true }),
    );
  });

  // Results.
  const listTop = top + 126;
  parts.push(
    panel(24, listTop, WIDTH - 48, 270),
    text(44, listTop + 28, "Results", { size: 14, weight: 600 }),
    `<line x1="24" y1="${listTop + 42}" x2="${WIDTH - 24}" y2="${listTop + 42}" stroke="${COLOR.border}"/>`,
  );
  const barLeft = 520;
  const barWidth = 240;
  CASES.forEach((item, index) => {
    const y = listTop + 42 + index * 36;
    const middle = y + 18;
    const finished = item.at + 0.5;
    const row = [
      text(44, middle + 4.5, item.name, { size: 13 }),
      `<g class="${shown(item.at, finished, 0.1)}">${text(barLeft - 20, middle + 4.5, "grading…", { size: 12, color: COLOR.faint, anchor: "end" })}</g>`,
      `<g class="${shown(finished)}">${text(barLeft - 20, middle + 4.5, "JSON ✓", { size: 12, color: COLOR.faint, mono: true, anchor: "end" })}</g>`,
      `<rect x="${barLeft}" y="${middle - 3}" width="${barWidth}" height="6" rx="3" fill="${COLOR.muted}"/>`,
      `<rect class="${grow(item.at + 0.1, finished)}" x="${barLeft}" y="${middle - 3}" width="${(item.v2 / 10) * barWidth}" height="6" rx="3" fill="${scoreTone(item.v2)}"/>`,
      scoreBadge(WIDTH - 92, middle - 11, item.v2, shown(finished)),
    ];
    if (index < CASES.length - 1) {
      row.push(
        `<line x1="25" y1="${y + 34}" x2="${WIDTH - 25}" y2="${y + 36}" stroke="${COLOR.border}" stroke-opacity="0.6"/>`,
      );
    }
    parts.push(`<g class="${shown(item.at - 0.3)}">${row.join("")}</g>`);
  });

  return `<g class="${shown(start, end, 0.2)}">${parts.join("")}</g>`;
}

// Screen 3: prompt v1 against v2, per test case, with the change.

function compareScene(): string {
  const [start] = SCENES.compare;
  const top = 208;
  const v1 = average(CASES.map((c) => c.v1));
  const v2 = average(CASES.map((c) => c.v2));
  const parts: string[] = [];

  const cardWidth = (WIDTH - 48 - 24) / 3;
  const cards: ReadonlyArray<{ readonly label: string; readonly value: string; readonly sub: string; readonly color: string; readonly at: number }> = [
    { label: "Prompt v1 · run #3", value: v1.toFixed(1), sub: "pass rate 33%", color: COLOR.text, at: start + 0.2 },
    { label: "Prompt v2 · run #4", value: v2.toFixed(1), sub: "pass rate 83%", color: COLOR.text, at: start + 0.5 },
    { label: "Change", value: `+${(v2 - v1).toFixed(1)}`, sub: "better on 6 of 6 test cases", color: COLOR.success, at: start + 3.4 },
  ];
  cards.forEach((card, index) => {
    const x = 24 + index * (cardWidth + 12);
    parts.push(
      `<g class="${shown(card.at)}">`,
      `<rect x="${x}" y="${top}" width="${cardWidth}" height="84" rx="10" fill="${COLOR.card}" stroke="${index === 2 ? COLOR.success : COLOR.border}" stroke-opacity="${index === 2 ? 0.5 : 1}"/>`,
      text(x + 16, top + 24, card.label, { size: 12, color: COLOR.mutedText }),
      text(x + 16, top + 58, card.value, { size: 28, weight: 600, mono: true, color: card.color }),
      text(x + 16, top + 75, card.sub, { size: 11, color: COLOR.faint }),
      "</g>",
    );
  });

  const listTop = top + 100;
  const columns = { v1: 640, v2: 740, delta: 860 };
  parts.push(
    panel(24, listTop, WIDTH - 48, 296),
    text(44, listTop + 28, "Test case", { size: 12, color: COLOR.mutedText }),
    text(columns.v1 + 22, listTop + 28, "v1", { size: 12, color: COLOR.mutedText, anchor: "middle" }),
    text(columns.v2 + 22, listTop + 28, "v2", { size: 12, color: COLOR.mutedText, anchor: "middle" }),
    text(columns.delta + 22, listTop + 28, "Change", { size: 12, color: COLOR.mutedText, anchor: "middle" }),
    `<line x1="24" y1="${listTop + 42}" x2="${WIDTH - 24}" y2="${listTop + 42}" stroke="${COLOR.border}"/>`,
  );
  CASES.forEach((item, index) => {
    const y = listTop + 42 + index * 40;
    const middle = y + 20;
    const at = start + 0.9 + index * 0.4;
    const row = [
      text(44, middle + 4.5, item.name, { size: 13 }),
      scoreBadge(columns.v1, middle - 11, item.v1),
      scoreBadge(columns.v2, middle - 11, item.v2),
      text(columns.delta + 22, middle + 5, `+${item.v2 - item.v1}`, {
        size: 14,
        weight: 600,
        mono: true,
        color: COLOR.success,
        anchor: "middle",
      }),
    ];
    if (index < CASES.length - 1) {
      row.push(
        `<line x1="25" y1="${y + 38}" x2="${WIDTH - 25}" y2="${y + 40}" stroke="${COLOR.border}" stroke-opacity="0.6"/>`,
      );
    }
    parts.push(`<g class="${shown(at)}">${row.join("")}</g>`);
  });

  return `<g class="${shown(start, END, 0.2)}">${parts.join("")}</g>`;
}

const LABEL =
  "Prompt Eval in three steps: a meal-plan prompt is written while the technique checklist turns green, an eval run grades six test cases and the average score climbs to 8.3, and a side-by-side comparison shows prompt v2 beating v1 by 2.5 points on every test case.";

function build(): string {
  const body = [header(), promptsScene(), runsScene(), compareScene()].join("\n");
  const style = [
    `text{font-family:${SANS};white-space:pre}`,
    `.m{font-family:${MONO}}`,
    "@keyframes pulse{0%,100%{opacity:1}50%{opacity:.25}}",
    ".pulse{animation:pulse 1.2s ease-in-out infinite}",
    ...rules,
    "@media (prefers-reduced-motion:reduce){.a,.pulse{animation:none!important}.f{opacity:1!important}.nf{opacity:0!important}.gr{transform:none!important}}",
  ].join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${LABEL}">`,
    `<style>${style}</style>`,
    body,
    "</svg>",
    "",
  ].join("\n");
}

async function main(): Promise<void> {
  try {
    const directory = join(import.meta.dirname, "..", "..", "docs");
    await mkdir(directory, { recursive: true });
    const file = join(directory, "demo.svg");
    await writeFile(file, build());
    console.log(`Wrote ${file}`);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

await main();
