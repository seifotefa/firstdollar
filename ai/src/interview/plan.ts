// The interview: one topic per step, asked one question at a time. Answers are stored verbatim
// under these keys in profile.interview (the first 8 match model/examples/marcus_banker_bb.json).

export type StepKey =
  | "life_story"
  | "work"
  | "skills"
  | "credibility"
  | "what_people_ask_me"
  | "challenges"
  | "platforms"
  | "audience"
  | "time"
  | "network"
  | "past_sales"
  | "goal";

export type Step = {
  key: StepKey;
  goal: string; // what we need from this answer (for the LLM)
  question: string; // default wording
  thinWords: number; // fewer words than this = ask one follow-up
  skipIfAudienceKnown?: boolean;
};

export const STEPS: Step[] = [
  {
    key: "life_story",
    goal: "their background and how they got where they are (for the story and transformation)",
    question: "Let's start with you: where did you start, and how did you get to where you are now?",
    thinWords: 12,
  },
  {
    key: "work",
    goal: "their job or main practice, where, and for how many years",
    question: "What do you do for work, and how long have you been doing it?",
    thinWords: 6,
  },
  {
    key: "skills",
    goal: "concrete things they can do that others struggle with",
    question: "What are you genuinely good at? Think of concrete things you can do that other people struggle with.",
    thinWords: 10,
  },
  {
    key: "credibility",
    goal: "results with numbers: wins, clients, deals, competitions, years, anything a buyer would trust",
    question: "What results can you point to? Numbers help: clients, deals, competitions, years of practice.",
    thinWords: 8,
  },
  {
    key: "what_people_ask_me",
    goal: "the questions people bring to them most often (demand evidence)",
    question: "What do people ask you about most, in DMs or in person?",
    thinWords: 6,
  },
  {
    key: "challenges",
    goal: "what has been hard for them, and what limits them now (time, money, confidence)",
    question: "What's been hard for you along the way, or what's in your way right now?",
    thinWords: 6,
  },
  {
    key: "platforms",
    goal: "which platforms they post on, how often, and their follower count",
    question: "Where do you post, how often, and roughly how many followers do you have?",
    thinWords: 4,
  },
  {
    key: "audience",
    goal: "how many views a typical post gets",
    question: "Roughly how many views does a typical post get?",
    thinWords: 1,
    skipIfAudienceKnown: true,
  },
  {
    key: "time",
    goal: "hours per week they can spend, and whether they are open to 1:1 calls",
    question: "How many hours a week could you put into building and selling something? And are you open to 1:1 calls?",
    thinWords: 3,
  },
  {
    key: "network",
    goal: "how many people they could message directly about a launch, and what share of their followers know them personally",
    question:
      "Roughly how many people could you message directly about a launch (friends, colleagues, DMs)? And about what share of your followers know you personally?",
    thinWords: 3,
  },
  {
    key: "past_sales",
    goal: "whether they have sold anything before: how many sales, at what price, from roughly how many viewers",
    question: "Have you sold anything to your audience before? If so, how many sales and at what price?",
    thinWords: 1,
  },
  {
    key: "goal",
    goal: "what success looks like, and any monthly income target",
    question: "Last one: what would success look like for you? Is there a monthly income you're aiming for?",
    thinWords: 4,
  },
];

export const GREETING =
  "Hi, I'm FirstDollar. I'll ask you about a dozen short questions, one at a time, then find the quickest product for you to make your first sale. ";

export function stepByKey(key: StepKey): Step {
  return STEPS.find((s) => s.key === key)!;
}
