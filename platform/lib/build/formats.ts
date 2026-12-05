/**
 * What the creator can build on step 4, and the structure each one starts
 * with. A structure is sections, each with a writer's note that says what
 * goes there. Notes never print; the creator's words replace them.
 */

export type FormatId = "guide" | "template" | "course" | "coaching" | "workshop" | "community";

export type Section = {
  heading: string;
  /** What this section has to do for the reader, one line. */
  purpose: string;
  /** Questions that get the creator's own material onto the page. */
  prompts: string[];
};

export type Format = {
  id: FormatId;
  label: string;
  /** What the buyer gets, for the header and the PDF. */
  deliverable: string;
  blurb: string;
  /** Model product types this format suits, best first. */
  types: string[];
  /** Rough length the finished thing should reach. */
  target_words: number;
  sections: (product: string) => Section[];
};

export const FORMATS: Format[] = [
  {
    id: "guide",
    label: "PDF guide",
    deliverable: "PDF guide",
    blurb: "A short, practical guide that gets one result. 15 to 30 pages.",
    types: ["download"],
    target_words: 5000,
    sections: (p) => [
      {
        heading: "Who this is for",
        purpose: "The reader should recognise themselves in the first paragraph.",
        prompts: ["Who did you write this for, in one sentence?", "What are they stuck on right now?", "What will they be able to do when they finish?"],
      },
      {
        heading: "Why I can help",
        purpose: "Earn trust with what happened to you, not with adjectives.",
        prompts: ["Where were you when you had this same problem?", "What changed, and what number shows it?"],
      },
      {
        heading: "The short version",
        purpose: `The whole of ${p} on one page, so a skimmer still gets value.`,
        prompts: ["If they only remember three things, what are they?"],
      },
      {
        heading: "Step 1",
        purpose: "The first thing they do. Concrete, doable today.",
        prompts: ["What exactly do they do first?", "What mistake do most people make here?", "What did this look like when you did it?"],
      },
      {
        heading: "Step 2",
        purpose: "The next move, building on step 1.",
        prompts: ["What do they do next?", "How do they know it's working?"],
      },
      {
        heading: "Step 3",
        purpose: "The step that gets the result.",
        prompts: ["What's the step that makes the difference?", "What would you tell a friend doing it for the first time?"],
      },
      {
        heading: "Mistakes to skip",
        purpose: "Save them the time you lost.",
        prompts: ["What did you get wrong at first?", "What advice out there is wrong?"],
      },
      {
        heading: "Your next 7 days",
        purpose: "A checklist they can start tonight.",
        prompts: ["What should they do on day 1? By day 7?"],
      },
    ],
  },
  {
    id: "template",
    label: "Template pack",
    deliverable: "Template pack (PDF)",
    blurb: "Fill-in-the-blank tools: trackers, scripts, checklists. Fast to use, fast to make.",
    types: ["download"],
    target_words: 2500,
    sections: () => [
      {
        heading: "How to use this pack",
        purpose: "Two minutes to get going.",
        prompts: ["Which template should they open first?", "How long does each one take to fill in?"],
      },
      {
        heading: "Template 1",
        purpose: "The one they'll use every week. Use a table or checklist.",
        prompts: ["What do you track or write every time?", "Paste the version you actually use."],
      },
      {
        heading: "Template 2",
        purpose: "The script or message they'd otherwise write from scratch.",
        prompts: ["What do you say, word for word?", "What reply does it usually get?"],
      },
      {
        heading: "Template 3",
        purpose: "The checklist for doing it right.",
        prompts: ["What do you check before you're done?"],
      },
      {
        heading: "A filled-in example",
        purpose: "Show one template completed with real numbers.",
        prompts: ["Fill one in with a real week of yours."],
      },
    ],
  },
  {
    id: "course",
    label: "Mini-course",
    deliverable: "Mini-course workbook (PDF)",
    blurb: "Three to five short lessons with an exercise each. Ship the workbook first, record later.",
    types: ["course", "download"],
    target_words: 6000,
    sections: (p) => [
      {
        heading: "Welcome",
        purpose: `What ${p} promises and how to get through it.`,
        prompts: ["What will they be able to do by the last lesson?", "How long should each lesson take?"],
      },
      {
        heading: "Lesson 1",
        purpose: "The idea everything else rests on. End with an exercise.",
        prompts: ["What do they need to understand first?", "What exercise proves they got it?"],
      },
      {
        heading: "Lesson 2",
        purpose: "The core method, step by step.",
        prompts: ["Walk through your method as you'd show a friend."],
      },
      {
        heading: "Lesson 3",
        purpose: "Doing it for real, with a worked example.",
        prompts: ["What's a real example from your own work?"],
      },
      {
        heading: "Lesson 4",
        purpose: "Keeping it going when life gets busy.",
        prompts: ["What makes people quit, and how do you get around it?"],
      },
      {
        heading: "What's next",
        purpose: "A plan for the 30 days after the course.",
        prompts: ["What should they do every week after finishing?"],
      },
    ],
  },
  {
    id: "coaching",
    label: "1:1 coaching offer",
    deliverable: "Coaching offer and session kit (PDF)",
    blurb: "The offer page, the session plan and the intake form, so every call runs the same way.",
    types: ["meeting"],
    target_words: 2500,
    sections: () => [
      {
        heading: "The offer",
        purpose: "Who it's for, what they walk away with, the price.",
        prompts: ["Who gets the most from a call with you?", "What do they leave the call with?"],
      },
      {
        heading: "Before the call",
        purpose: "The intake questions. Use a checklist.",
        prompts: ["What do you need to know before you talk to them?"],
      },
      {
        heading: "The session plan",
        purpose: "Minute by minute, so you never improvise.",
        prompts: ["How do you open?", "What do you always cover?", "How do you close?"],
      },
      {
        heading: "After the call",
        purpose: "The follow-up they get and the action plan template.",
        prompts: ["What do you send them afterwards?"],
      },
      {
        heading: "What past people said",
        purpose: "Proof from people you've already helped, in their words.",
        prompts: ["Who have you helped with this informally? What did they say?"],
      },
    ],
  },
  {
    id: "workshop",
    label: "Live workshop",
    deliverable: "Workshop run sheet and handout (PDF)",
    blurb: "A 60-minute live session: the run sheet you teach from and the handout they keep.",
    types: ["webinar"],
    target_words: 3000,
    sections: () => [
      {
        heading: "The promise",
        purpose: "One sentence on what they'll leave with.",
        prompts: ["What will they be able to do when the hour is up?"],
      },
      {
        heading: "Run sheet",
        purpose: "The hour in blocks. A table works well: minute, segment, what you say.",
        prompts: ["How do you split the 60 minutes?"],
      },
      {
        heading: "Teaching part 1",
        purpose: "The first big idea and its example.",
        prompts: ["What's the first thing you teach?"],
      },
      {
        heading: "Teaching part 2",
        purpose: "The method, live.",
        prompts: ["What will you demonstrate on screen?"],
      },
      {
        heading: "Q&A prompts",
        purpose: "Questions you'll be asked, with your answers ready.",
        prompts: ["What do people always ask you about this?"],
      },
      {
        heading: "Handout",
        purpose: "The one page they keep. Checklist or template.",
        prompts: ["What should they have in front of them the next day?"],
      },
    ],
  },
  {
    id: "community",
    label: "Community starter kit",
    deliverable: "Community welcome guide (PDF)",
    blurb: "The welcome guide, house rules and first month of prompts for a paid group.",
    types: ["community", "membership"],
    target_words: 3000,
    sections: () => [
      {
        heading: "Welcome",
        purpose: "Why this group exists and who's in it.",
        prompts: ["Why did you start this?", "Who's the person you want in here?"],
      },
      {
        heading: "How it works",
        purpose: "What happens each week and what members get.",
        prompts: ["What happens every week?", "What can members expect from you?"],
      },
      {
        heading: "House rules",
        purpose: "Short and specific. Use a list.",
        prompts: ["What's not allowed? What do you want more of?"],
      },
      {
        heading: "Month one",
        purpose: "Four weekly prompts or challenges. A checklist works.",
        prompts: ["What should week 1 be about? Week 4?"],
      },
    ],
  },
];

export const formatById = (id: string) => FORMATS.find((f) => f.id === id) ?? FORMATS[0];

/** The best format for a model product type, then the other formats. */
export function formatsFor(type: string): Format[] {
  const fits = FORMATS.filter((f) => f.types.includes(type)).sort((a, b) => a.types.indexOf(type) - b.types.indexOf(type));
  return [...fits, ...FORMATS.filter((f) => !fits.includes(f))];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One section as editor HTML: heading, the writer's note, an empty paragraph to write in. */
export function sectionHtml(s: Section): string {
  const prompts = s.prompts.length ? `<ul>${s.prompts.map((p) => `<li><p>${esc(p)}</p></li>`).join("")}</ul>` : "";
  return `<h2>${esc(s.heading)}</h2><div data-type="note"><p><strong>${esc(s.purpose)}</strong></p>${prompts}</div><p></p>`;
}

export const sectionsHtml = (sections: Section[]) => sections.map(sectionHtml).join("");
