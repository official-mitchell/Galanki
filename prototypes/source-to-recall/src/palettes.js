/**
 * Colours read (not edited) from Galanki on 2026-12-24.
 * One accent per palette. Everything else is a neutral.
 */

/** Figma "Galanki tokens key", Light mode (node 8:7). Alternative. */
export const figmaLight = {
  background: '#F7FAFE', // color/bg/page, paper/50
  surface: '#FFFFFF', // color/bg/surface, white
  tray: '#DEE7F3', // color/border/default, mist/100. PROVISIONAL use as a fill
  line: '#DEE7F3', // color/border/default, mist/100. PROVISIONAL use as a fill
  evidence: '#AEBBD6', // color/text/disabled, slate/200. PROVISIONAL use as a fill
  ink: '#071A3C', // color/text/primary, navy/950
  accent: '#2855D9', // color/text/link and color/action/primary, blue/600
  shadow: '#071A3C', // PROVISIONAL: navy/950 at low opacity; Figma shadow not sampled
};

/** Colours the app ships today: src/app/globals.css at c7d948d. Default. */
export const repoCurrent = {
  background: '#F4F1E8', // --paper
  surface: '#FCFBF7', // --paper-white
  tray: '#DEDED4', // --line. PROVISIONAL use as a fill
  line: '#DEDED4', // --line. PROVISIONAL use as a fill
  evidence: '#9DB2A1', // one-off colour in globals.css. PROVISIONAL use as a fill
  ink: '#24493D', // --forest-deep
  accent: '#DC795C', // --coral
  shadow: '#24493D', // PROVISIONAL
};
