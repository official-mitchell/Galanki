import { studyDeckSchema } from "@/lib/shared/entities";
import { StudyApp } from "@/components/StudyApp";

const cards = studyDeckSchema.parse([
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

export default function HomePage() {
  return <StudyApp cards={cards} />;
}
