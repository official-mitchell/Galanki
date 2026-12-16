import { z } from "zod";
import { nodeSchema, studyDeckSchema, type StudyDeck } from "@/lib/shared/entities";

// A lesson can exist before its first card. Populated decks use the shared contract.
const practiceDeck = z.object({
  title: nodeSchema.shape.title.trim(),
  cards: z.union([z.tuple([]), studyDeckSchema])
});

export type PracticeDeck = z.infer<typeof practiceDeck>;
export type PracticeSource = (lessonId: string) => Promise<unknown>;

export async function loadPracticeDeck(source: PracticeSource, lessonId: string): Promise<PracticeDeck> {
  return practiceDeck.parse(await source(lessonId));
}

export const sampleCards = studyDeckSchema.parse([
  {
    topic: "Progressive web apps",
    question: "What can a service worker help a web app do?",
    answer: "It can intercept network requests and make key parts of the app available offline.",
    source: "Sample notes · Service workers"
  },
  {
    topic: "The water cycle",
    question: "What happens during evaporation?",
    answer: "Liquid water changes into water vapor and moves into the air.",
    source: "Sample notes · Water cycle"
  },
  {
    topic: "TypeScript",
    question: "What does a type checker help catch?",
    answer: "It can catch mismatches between the values your code uses and the shapes it expects.",
    source: "Sample notes · Static types"
  }
]);

export const sampleLessonId = "sample";

export function samplePracticeSource(cards: StudyDeck): PracticeSource {
  return async (lessonId) => {
    if (lessonId !== sampleLessonId) throw new Error("Unknown practice lesson");
    return { title: "The web, at work", cards } satisfies PracticeDeck;
  };
}
