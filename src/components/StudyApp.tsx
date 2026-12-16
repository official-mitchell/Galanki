"use client";

import { useEffect, useMemo, useState } from "react";
import type { StudyDeck } from "@/lib/shared/entities";
import { loadPracticeDeck, sampleCards, sampleLessonId, samplePracticeSource, type PracticeDeck, type PracticeSource } from "../lib/practice/deck";

type LoadState = { status: "loading" | "error" } | { status: "ready"; deck: PracticeDeck };
type Screen = "home" | "practice" | "complete";
type AnswerFeedback = "got_it" | "again" | null;

function playNotes(notes: number[]) {
  if (typeof window === "undefined") return;
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) return;

  const context = new AudioContextClass();
  const now = context.currentTime;
  notes.forEach((frequency, index) => {
    const start = now + index * 0.13;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.07, start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.22);
  });
  window.setTimeout(() => void context.close(), notes.length * 150 + 500);
}

export function StudyApp({ cards = sampleCards, source, lessonId = sampleLessonId }: {
  cards?: StudyDeck;
  source?: PracticeSource;
  lessonId?: string;
}) {
  const sample = useMemo(() => samplePracticeSource(cards), [cards]);
  return <StudySession key={lessonId} sample={sample} source={source ?? sample} lessonId={lessonId} />;
}

function StudySession({ source, lessonId, sample }: { sample: PracticeSource; source: PracticeSource; lessonId: string }) {
  const [activeLesson, setActiveLesson] = useState(lessonId);
  const activeSource = activeLesson === lessonId ? source : sample;
  const [load, setLoad] = useState<LoadState>({ status: "loading" });
  const [screen, setScreen] = useState<Screen>(lessonId === sampleLessonId ? "home" : "practice");
  const [cardIndex, setCardIndex] = useState(0);
  const [answerVisible, setAnswerVisible] = useState(false);
  const [feedback, setFeedback] = useState<AnswerFeedback>(null);
  const [soundOn, setSoundOn] = useState(true);

  useEffect(() => {
    setSoundOn(window.localStorage.getItem("galanki-sound") !== "off");
  }, []);

  useEffect(() => {
    if (screen !== "practice") return;
    let active = true;
    setLoad({ status: "loading" });
    setCardIndex(0);
    setAnswerVisible(false);
    setFeedback(null);
    loadPracticeDeck(activeSource, activeLesson).then(
      (deck) => { if (active) setLoad({ status: "ready", deck }); },
      () => { if (active) setLoad({ status: "error" }); }
    );
    return () => { active = false; };
  }, [screen, activeSource, activeLesson]);

  const cards = load.status === "ready" ? load.deck.cards : [];
  const card = cards[cardIndex];
  const cardsSeen = Math.min(cardIndex + (answerVisible ? 1 : 0), cards.length);

  const ideaLabel = activeLesson === sampleLessonId ? "sample idea" : "idea";

  function setSound(enabled: boolean) {
    setSoundOn(enabled);
    window.localStorage.setItem("galanki-sound", enabled ? "on" : "off");
  }

  function startSession() {
    setActiveLesson(sampleLessonId);
    setLoad({ status: "loading" });
    setScreen("practice");
  }

  function chooseAgain() {
    if (soundOn) playNotes([330]);
    setFeedback("again");
    setAnswerVisible(true);
  }

  function chooseGotIt() {
    if (soundOn) playNotes([587, 784]);
    setFeedback("got_it");
    setAnswerVisible(true);
  }

  function continueSession() {
    if (cardIndex === cards.length - 1) {
      if (soundOn) playNotes([523, 659, 784]);
      setScreen("complete");
      return;
    }
    setCardIndex((value) => value + 1);
    setAnswerVisible(false);
    setFeedback(null);
  }

  return (
    <main className="app-frame">
      <header className="topbar">
        <a className="wordmark" href="#home" onClick={(event) => { event.preventDefault(); setScreen("home"); }} aria-label="Galanki home">
          <span className="brand-mark" aria-hidden="true"><span /></span>
          <span>galanki</span>
        </a>
        <div className="topbar-actions">
          <span className="streak-pill"><span aria-hidden="true">✦</span> Practice preview</span>
          <button className="sound-toggle" type="button" onClick={() => setSound(!soundOn)} aria-pressed={soundOn} aria-label={soundOn ? "Turn sounds off" : "Turn sounds on"}>
            <span aria-hidden="true">{soundOn ? "♫" : "♩"}</span>
            <span className="sound-toggle-label">Sound {soundOn ? "on" : "off"}</span>
          </button>
          <span className="avatar" aria-label="Sample profile">S</span>
        </div>
      </header>

      <div className="app-content">
        {screen === "home" && (
          <section className="home-screen page-enter" id="home" aria-labelledby="welcome-title">
            <div className="welcome-copy">
              <p className="eyebrow"><span className="eyebrow-line" /> A GOOD DAY TO LEARN</p>
              <h1 id="welcome-title">A little more<br /><em>clicked</em> today.</h1>
              <p className="welcome-subtitle">Small steps make a strong foundation. Pick up right where you left off.</p>
            </div>

            <section className="daily-card" aria-label="Today's learning progress">
              <div className="daily-card-heading">
                <div>
                  <p className="eyebrow">SAMPLE PROGRESS</p>
                  <h2>A first step<br />starts here.</h2>
                </div>
                <div className="progress-ring" aria-label="No saved progress yet">
                  <svg viewBox="0 0 96 96" role="img" aria-hidden="true">
                    <circle className="ring-track" cx="48" cy="48" r="39" />
                    <circle className="ring-value" cx="48" cy="48" r="39" />
                  </svg>
                  <span><strong>—</strong></span>
                </div>
              </div>
              <div className="progress-divider" />
              <div className="progress-stats">
                <div><strong>3</strong><span>sample ideas</span></div>
                <div><strong>1</strong><span>sample module</span></div>
                <div><strong>0</strong><span>saved sessions</span></div>
              </div>
            </section>

            <div className="section-heading">
              <div><p className="eyebrow">PICK UP A THREAD</p><h2>Your learning modules</h2></div>
              <span className="text-button">ONE SAMPLE MODULE</span>
            </div>

            <article className="module-card">
              <div className="module-art module-art-blue" aria-hidden="true">
                <span className="orbit orbit-one" /><span className="orbit orbit-two" /><span className="orbit orbit-three" />
                <span className="orbit-core">01</span>
              </div>
              <div className="module-info">
                <span className="module-kicker">SAMPLE MODULE <span>·</span> 3 IDEAS</span>
                <h3>The web, at work</h3>
                <p>Service workers, caching &amp; a more resilient web.</p>
                <div className="module-bottom">
                  <div className="mini-progress"><span /></div>
                  <span className="module-percent">PREVIEW</span>
                  <button className="round-arrow" type="button" onClick={startSession} aria-label="Continue studying this module">↗</button>
                </div>
              </div>
            </article>

            <button className="session-cta" type="button" onClick={startSession}>
              <span className="cta-icon" aria-hidden="true">✦</span>
              <span><strong>Start a quick review</strong><small>Three ideas · about 2 minutes</small></span>
              <span className="cta-arrow" aria-hidden="true">→</span>
            </button>

            <div className="home-note"><span aria-hidden="true">✦</span> A little practice today makes tomorrow feel easier.</div>
          </section>
        )}

        {screen === "practice" && !card && (
          <section className="practice-screen">
            <p role={load.status === "error" ? "alert" : "status"}>
              {load.status === "loading" ? "Loading practice…" :
                load.status === "error" ? "Unable to load this lesson." : "This lesson has no practice cards yet."}
            </p>
            <button type="button" onClick={() => setScreen("home")}>Back to home</button>
          </section>
        )}

        {screen === "practice" && load.status === "ready" && card && (
          <section className="practice-screen page-enter" aria-labelledby="practice-title">
            <div className="practice-topline">
              <button className="back-button" type="button" onClick={() => setScreen("home")} aria-label="Back to home">←</button>
              <div className="session-progress-label"><span>{load.deck.title}</span><strong>{cardIndex + 1} <i>/</i> {cards.length}</strong></div>
              <div className="session-dots" aria-label={"Question " + (cardIndex + 1) + " of " + cards.length}>
                {cards.map((_, index) => <span key={index} className={index <= cardIndex ? "is-active" : ""} />)}
              </div>
            </div>
            <div className="practice-heading">
              <p className="eyebrow">A MOMENT TO RECALL</p>
              <h1 id="practice-title">Give it a try.</h1>
              <p>Take your best guess. You can always reveal the answer.</p>
            </div>
            <article className={"question-card " + (answerVisible ? "answer-visible" : "")} aria-live="polite">
              <div className="question-card-top"><span className="question-topic">{card.topic}</span><span className="card-sparkle" aria-hidden="true">✳</span></div>
              <p className="question-label">YOUR QUESTION</p>
              <h2>{card.question}</h2>
              {!answerVisible ? (
                <button className="reveal-button" type="button" onClick={() => setAnswerVisible(true)}>Reveal the answer <span aria-hidden="true">↓</span></button>
              ) : (
                <div className="answer-block page-enter">
                  <span className="answer-rule" />
                  <p className="question-label">A HELPFUL REMINDER</p>
                  <p className="answer-copy">{card.answer}</p>
                  <p className="source-note"><span aria-hidden="true">↳</span> {card.source}</p>
                </div>
              )}
            </article>
            {answerVisible && feedback === null && (
              <div className="self-grade page-enter" aria-label="How did that feel?">
                <p>How did that feel?</p>
                <div>
                  <button className="grade-button grade-again" type="button" onClick={chooseAgain}><span aria-hidden="true">↻</span><strong>Need another pass</strong></button>
                  <button className="grade-button grade-got-it" type="button" onClick={chooseGotIt}><span aria-hidden="true">✓</span><strong>Got it</strong></button>
                </div>
              </div>
            )}
            {feedback === "again" && (
              <div className="feedback-note feedback-kind page-enter" role="status"><span aria-hidden="true">✦</span><p><strong>Not yet is part of learning.</strong> Take another look, then see if it clicks.</p><button type="button" onClick={() => setFeedback(null)}>Try again</button></div>
            )}
            {feedback === "got_it" && (
              <div className="feedback-note feedback-success page-enter" role="status"><span aria-hidden="true">✳</span><p><strong>Self-rating saved for this preview.</strong> You marked this idea as known.</p><button type="button" onClick={continueSession}>{cardIndex === cards.length - 1 ? "Finish session" : "Next idea"} <span aria-hidden="true">→</span></button></div>
            )}
            <button className="exit-session" type="button" onClick={() => { if (soundOn) playNotes([523, 659, 784]); setScreen("complete"); }}>Finish session</button>
          </section>
        )}

        {screen === "complete" && (
          <section className="complete-screen page-enter" aria-labelledby="complete-title">
            <div className="complete-burst" aria-hidden="true"><span>✦</span><i>✳</i><b>·</b></div>
            <p className="eyebrow">SESSION COMPLETE</p>
            <h1 id="complete-title">Good work.<br /><em>It adds up.</em></h1>
            <p className="complete-copy">You opened {cardsSeen} of {cards.length} {ideaLabel}{cards.length === 1 ? "" : "s"}. This preview does not save progress.</p>
            <div className="complete-stats"><div><strong>{cardsSeen}</strong><span>{ideaLabel}{cardsSeen === 1 ? "" : "s"} opened</span></div></div>
            <button className="primary-button" type="button" onClick={() => setScreen("home")}>Back to home <span aria-hidden="true">→</span></button>
          </section>
        )}
      </div>

      <footer className="app-footer"><span className="footer-mark" aria-hidden="true">✳</span><span>Powered by Galactos</span></footer>
    </main>
  );
}
