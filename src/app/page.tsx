import { StudyApp } from "@/components/StudyApp";
import { sampleCards } from "@/lib/practice/deck";

export default function HomePage() {
  return <StudyApp cards={sampleCards} />;
}
