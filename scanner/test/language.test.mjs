import assert from "node:assert/strict";
import { test } from "node:test";
import { guessLanguage, isWrittenIn } from "../src/language.mjs";

const SAMPLES = {
  en: "The people who live in this town want to know what is going on, and they have a right to be told about it by the ones who make the decisions for them.",
  nl: "De mensen die in deze stad wonen willen weten wat er aan de hand is, en ze hebben er recht op dat het ook aan hen wordt verteld door wie erover gaat.",
  de: "Die Menschen in dieser Stadt wollen wissen, was sich hier tut, und sie haben ein Recht darauf, dass es ihnen von denen gesagt wird, die für sie entscheiden.",
  fr: "Les gens qui habitent dans cette ville veulent savoir ce qui se passe, et ils ont le droit que cela leur soit dit par ceux qui prennent les décisions pour eux.",
  es: "La gente que vive en esta ciudad quiere saber lo que pasa, y tiene derecho a que se lo digan los que toman las decisiones por ellos en el ayuntamiento.",
  ru: "Люди, которые живут в этом городе, хотят знать, что происходит, и имеют право узнать об этом от тех, кто принимает решения.",
  ja: "この町に住む人々は何が起きているのかを知りたいと思っており、決定を下す人々からそれを知らされる権利があります。それはとても大切なことです。",
};

test("common languages are recognised", () => {
  for (const [lang, text] of Object.entries(SAMPLES))
    assert.ok(guessLanguage(text)?.langs.includes(lang), lang);
});

test("a declared language is only contradicted on strong evidence", () => {
  assert.equal(isWrittenIn(SAMPLES.en, "en-GB"), true);
  assert.equal(isWrittenIn(SAMPLES.en, "nl"), false);
  // Neighbours that share their commonest words.
  assert.equal(isWrittenIn(SAMPLES.ru, "uk"), true);
  // Too short, a language it does not know, and no running text at all.
  assert.equal(isWrittenIn("The cat and the dog", "nl"), null);
  assert.equal(isWrittenIn(SAMPLES.en, "eu"), null);
  const log =
    "[166a311a3c] - deps: update googletest to e882c36410197464e3429546e6a7d5e217bde5a [ab12e4f5c6] - (SEMVER-MINOR) src: v2.4.1 o/a e9d8 ".repeat(
      4,
    );
  assert.equal(guessLanguage(log), null);
  // English product names on a Chinese page.
  assert.equal(
    guessLanguage(
      `${SAMPLES.en} 在任何地方运行 是一个免费开源跨平台的运行时环境它让开发人员能够创建服务器`,
    ),
    null,
  );
});
