/**
 * The success criteria of WCAG 2.2, transcribed from W3C's own data file
 * (https://www.w3.org/WAI/WCAG22/wcag.json). `id` is the slug W3C uses for the
 * criterion's Understanding page. 4.1.1 Parsing is absent: WCAG 2.2 removed it.
 *
 * Spec pages point at these numbers through the `wcag` front-matter field, and
 * /wcag-coverage/ is derived from the two together. The schema rejects a number
 * that is not listed here, so a typo fails the build.
 */
export type WcagLevel = "A" | "AA" | "AAA";

export interface WcagCriterion {
  num: string;
  title: string;
  level: WcagLevel;
  id: string;
}

export interface WcagPrinciple {
  num: string;
  title: string;
  criteria: WcagCriterion[];
}

export const wcagPrinciples: WcagPrinciple[] = [
  {
    num: "1",
    title: "Perceivable",
    criteria: [
      {
        num: "1.1.1",
        title: "Non-text Content",
        level: "A",
        id: "non-text-content",
      },
      {
        num: "1.2.1",
        title: "Audio-only and Video-only (Prerecorded)",
        level: "A",
        id: "audio-only-and-video-only-prerecorded",
      },
      {
        num: "1.2.2",
        title: "Captions (Prerecorded)",
        level: "A",
        id: "captions-prerecorded",
      },
      {
        num: "1.2.3",
        title: "Audio Description or Media Alternative (Prerecorded)",
        level: "A",
        id: "audio-description-or-media-alternative-prerecorded",
      },
      {
        num: "1.2.4",
        title: "Captions (Live)",
        level: "AA",
        id: "captions-live",
      },
      {
        num: "1.2.5",
        title: "Audio Description (Prerecorded)",
        level: "AA",
        id: "audio-description-prerecorded",
      },
      {
        num: "1.2.6",
        title: "Sign Language (Prerecorded)",
        level: "AAA",
        id: "sign-language-prerecorded",
      },
      {
        num: "1.2.7",
        title: "Extended Audio Description (Prerecorded)",
        level: "AAA",
        id: "extended-audio-description-prerecorded",
      },
      {
        num: "1.2.8",
        title: "Media Alternative (Prerecorded)",
        level: "AAA",
        id: "media-alternative-prerecorded",
      },
      {
        num: "1.2.9",
        title: "Audio-only (Live)",
        level: "AAA",
        id: "audio-only-live",
      },
      {
        num: "1.3.1",
        title: "Info and Relationships",
        level: "A",
        id: "info-and-relationships",
      },
      {
        num: "1.3.2",
        title: "Meaningful Sequence",
        level: "A",
        id: "meaningful-sequence",
      },
      {
        num: "1.3.3",
        title: "Sensory Characteristics",
        level: "A",
        id: "sensory-characteristics",
      },
      { num: "1.3.4", title: "Orientation", level: "AA", id: "orientation" },
      {
        num: "1.3.5",
        title: "Identify Input Purpose",
        level: "AA",
        id: "identify-input-purpose",
      },
      {
        num: "1.3.6",
        title: "Identify Purpose",
        level: "AAA",
        id: "identify-purpose",
      },
      { num: "1.4.1", title: "Use of Color", level: "A", id: "use-of-color" },
      { num: "1.4.2", title: "Audio Control", level: "A", id: "audio-control" },
      {
        num: "1.4.3",
        title: "Contrast (Minimum)",
        level: "AA",
        id: "contrast-minimum",
      },
      { num: "1.4.4", title: "Resize Text", level: "AA", id: "resize-text" },
      {
        num: "1.4.5",
        title: "Images of Text",
        level: "AA",
        id: "images-of-text",
      },
      {
        num: "1.4.6",
        title: "Contrast (Enhanced)",
        level: "AAA",
        id: "contrast-enhanced",
      },
      {
        num: "1.4.7",
        title: "Low or No Background Audio",
        level: "AAA",
        id: "low-or-no-background-audio",
      },
      {
        num: "1.4.8",
        title: "Visual Presentation",
        level: "AAA",
        id: "visual-presentation",
      },
      {
        num: "1.4.9",
        title: "Images of Text (No Exception)",
        level: "AAA",
        id: "images-of-text-no-exception",
      },
      { num: "1.4.10", title: "Reflow", level: "AA", id: "reflow" },
      {
        num: "1.4.11",
        title: "Non-text Contrast",
        level: "AA",
        id: "non-text-contrast",
      },
      { num: "1.4.12", title: "Text Spacing", level: "AA", id: "text-spacing" },
      {
        num: "1.4.13",
        title: "Content on Hover or Focus",
        level: "AA",
        id: "content-on-hover-or-focus",
      },
    ],
  },
  {
    num: "2",
    title: "Operable",
    criteria: [
      { num: "2.1.1", title: "Keyboard", level: "A", id: "keyboard" },
      {
        num: "2.1.2",
        title: "No Keyboard Trap",
        level: "A",
        id: "no-keyboard-trap",
      },
      {
        num: "2.1.3",
        title: "Keyboard (No Exception)",
        level: "AAA",
        id: "keyboard-no-exception",
      },
      {
        num: "2.1.4",
        title: "Character Key Shortcuts",
        level: "A",
        id: "character-key-shortcuts",
      },
      {
        num: "2.2.1",
        title: "Timing Adjustable",
        level: "A",
        id: "timing-adjustable",
      },
      {
        num: "2.2.2",
        title: "Pause, Stop, Hide",
        level: "A",
        id: "pause-stop-hide",
      },
      { num: "2.2.3", title: "No Timing", level: "AAA", id: "no-timing" },
      {
        num: "2.2.4",
        title: "Interruptions",
        level: "AAA",
        id: "interruptions",
      },
      {
        num: "2.2.5",
        title: "Re-authenticating",
        level: "AAA",
        id: "re-authenticating",
      },
      { num: "2.2.6", title: "Timeouts", level: "AAA", id: "timeouts" },
      {
        num: "2.3.1",
        title: "Three Flashes or Below Threshold",
        level: "A",
        id: "three-flashes-or-below-threshold",
      },
      {
        num: "2.3.2",
        title: "Three Flashes",
        level: "AAA",
        id: "three-flashes",
      },
      {
        num: "2.3.3",
        title: "Animation from Interactions",
        level: "AAA",
        id: "animation-from-interactions",
      },
      { num: "2.4.1", title: "Bypass Blocks", level: "A", id: "bypass-blocks" },
      { num: "2.4.2", title: "Page Titled", level: "A", id: "page-titled" },
      { num: "2.4.3", title: "Focus Order", level: "A", id: "focus-order" },
      {
        num: "2.4.4",
        title: "Link Purpose (In Context)",
        level: "A",
        id: "link-purpose-in-context",
      },
      {
        num: "2.4.5",
        title: "Multiple Ways",
        level: "AA",
        id: "multiple-ways",
      },
      {
        num: "2.4.6",
        title: "Headings and Labels",
        level: "AA",
        id: "headings-and-labels",
      },
      {
        num: "2.4.7",
        title: "Focus Visible",
        level: "AA",
        id: "focus-visible",
      },
      { num: "2.4.8", title: "Location", level: "AAA", id: "location" },
      {
        num: "2.4.9",
        title: "Link Purpose (Link Only)",
        level: "AAA",
        id: "link-purpose-link-only",
      },
      {
        num: "2.4.10",
        title: "Section Headings",
        level: "AAA",
        id: "section-headings",
      },
      {
        num: "2.4.11",
        title: "Focus Not Obscured (Minimum)",
        level: "AA",
        id: "focus-not-obscured-minimum",
      },
      {
        num: "2.4.12",
        title: "Focus Not Obscured (Enhanced)",
        level: "AAA",
        id: "focus-not-obscured-enhanced",
      },
      {
        num: "2.4.13",
        title: "Focus Appearance",
        level: "AAA",
        id: "focus-appearance",
      },
      {
        num: "2.5.1",
        title: "Pointer Gestures",
        level: "A",
        id: "pointer-gestures",
      },
      {
        num: "2.5.2",
        title: "Pointer Cancellation",
        level: "A",
        id: "pointer-cancellation",
      },
      { num: "2.5.3", title: "Label in Name", level: "A", id: "label-in-name" },
      {
        num: "2.5.4",
        title: "Motion Actuation",
        level: "A",
        id: "motion-actuation",
      },
      {
        num: "2.5.5",
        title: "Target Size (Enhanced)",
        level: "AAA",
        id: "target-size-enhanced",
      },
      {
        num: "2.5.6",
        title: "Concurrent Input Mechanisms",
        level: "AAA",
        id: "concurrent-input-mechanisms",
      },
      {
        num: "2.5.7",
        title: "Dragging Movements",
        level: "AA",
        id: "dragging-movements",
      },
      {
        num: "2.5.8",
        title: "Target Size (Minimum)",
        level: "AA",
        id: "target-size-minimum",
      },
    ],
  },
  {
    num: "3",
    title: "Understandable",
    criteria: [
      {
        num: "3.1.1",
        title: "Language of Page",
        level: "A",
        id: "language-of-page",
      },
      {
        num: "3.1.2",
        title: "Language of Parts",
        level: "AA",
        id: "language-of-parts",
      },
      {
        num: "3.1.3",
        title: "Unusual Words",
        level: "AAA",
        id: "unusual-words",
      },
      {
        num: "3.1.4",
        title: "Abbreviations",
        level: "AAA",
        id: "abbreviations",
      },
      {
        num: "3.1.5",
        title: "Reading Level",
        level: "AAA",
        id: "reading-level",
      },
      {
        num: "3.1.6",
        title: "Pronunciation",
        level: "AAA",
        id: "pronunciation",
      },
      { num: "3.2.1", title: "On Focus", level: "A", id: "on-focus" },
      { num: "3.2.2", title: "On Input", level: "A", id: "on-input" },
      {
        num: "3.2.3",
        title: "Consistent Navigation",
        level: "AA",
        id: "consistent-navigation",
      },
      {
        num: "3.2.4",
        title: "Consistent Identification",
        level: "AA",
        id: "consistent-identification",
      },
      {
        num: "3.2.5",
        title: "Change on Request",
        level: "AAA",
        id: "change-on-request",
      },
      {
        num: "3.2.6",
        title: "Consistent Help",
        level: "A",
        id: "consistent-help",
      },
      {
        num: "3.3.1",
        title: "Error Identification",
        level: "A",
        id: "error-identification",
      },
      {
        num: "3.3.2",
        title: "Labels or Instructions",
        level: "A",
        id: "labels-or-instructions",
      },
      {
        num: "3.3.3",
        title: "Error Suggestion",
        level: "AA",
        id: "error-suggestion",
      },
      {
        num: "3.3.4",
        title: "Error Prevention (Legal, Financial, Data)",
        level: "AA",
        id: "error-prevention-legal-financial-data",
      },
      { num: "3.3.5", title: "Help", level: "AAA", id: "help" },
      {
        num: "3.3.6",
        title: "Error Prevention (All)",
        level: "AAA",
        id: "error-prevention-all",
      },
      {
        num: "3.3.7",
        title: "Redundant Entry",
        level: "A",
        id: "redundant-entry",
      },
      {
        num: "3.3.8",
        title: "Accessible Authentication (Minimum)",
        level: "AA",
        id: "accessible-authentication-minimum",
      },
      {
        num: "3.3.9",
        title: "Accessible Authentication (Enhanced)",
        level: "AAA",
        id: "accessible-authentication-enhanced",
      },
    ],
  },
  {
    num: "4",
    title: "Robust",
    criteria: [
      {
        num: "4.1.2",
        title: "Name, Role, Value",
        level: "A",
        id: "name-role-value",
      },
      {
        num: "4.1.3",
        title: "Status Messages",
        level: "AA",
        id: "status-messages",
      },
    ],
  },
];

export const wcagNumbers = wcagPrinciples.flatMap((p) =>
  p.criteria.map((c) => c.num),
);

export const wcagUnderstandingUrl = (c: WcagCriterion) =>
  `https://www.w3.org/WAI/WCAG22/Understanding/${c.id}.html`;
