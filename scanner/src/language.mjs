// A small language guesser. It only speaks up when the evidence is strong: a
// wrong "this page is in Dutch" is worse than no answer.
const WORDS = {
  en: "the and of to in is that for it with as was on are be this by have from or not you which at an they we can your",
  nl: "de het een van en in is dat op te voor met zijn niet aan er om ook als bij maar dit uit naar wordt worden je wij onze deze",
  de: "der die das und in den von zu mit sich des auf für ist im dem nicht ein eine als auch es an werden aus er hat dass sie nach wird bei oder wir",
  fr: "le la les de des et en un une du est que pour dans qui sur par pas au avec ce il plus sont ne se vous nous cette aux ou",
  es: "el la los las de que y en un una por con para es se del al lo como más su sus pero este esta son no o le ya",
  it: "il lo la gli le di che e un una per con del della dei delle è non in si da al come più sono alla nel anche questo ma",
  pt: "o a os as de que e do da em um uma para com não por mais dos das se na no ao como é foi são ou pela seu sua",
  sv: "och att det som en på är av för med den till inte om ett har de jag var vi kan så från men eller ska",
  da: "og at det som en på er af for med den til ikke om et har de jeg var vi kan så fra men eller skal",
  fi: "ja on ei että se oli hän mutta ovat kun niin myös tai jos joka sen ole mukaan voi vain kuin sekä ovat tämä",
  pl: "i w na z do się nie że to jest o od po jak za dla ale są przez oraz tym jego lub które może być",
  cs: "a v se na je že s z do o k i jsou to pro ale jako za po by nebo také podle který která které jeho",
  tr: "ve bir bu da de için ile olarak çok daha olan gibi en ne var kadar sonra ama ya her olan değil veya",
  hu: "a az és hogy nem is egy ez meg de van volt csak már el mint vagy azt kell lehet minden ha",
  ro: "și de la în a cu pe că nu un o din care mai este pentru să au sunt prin sau se fi ce dar",
};
const TABLE = Object.entries(WORDS).map(([lang, words]) => [
  lang,
  new Set(words.split(" ")),
]);

const SCRIPTS = [
  ["ja", /[\p{Script=Hiragana}\p{Script=Katakana}]/gu],
  ["ko", /\p{Script=Hangul}/gu],
  ["zh", /\p{Script=Han}/gu],
  ["th", /\p{Script=Thai}/gu],
  ["el", /\p{Script=Greek}/gu],
  ["he", /\p{Script=Hebrew}/gu],
];
// One script, several languages: only good for ruling others out.
const SHARED = [
  [/\p{Script=Arabic}/gu, "ar fa ur ps sd ug ckb"],
  [/\p{Script=Cyrillic}/gu, "ru uk bg sr mk be kk ky mn tg"],
  [/\p{Script=Devanagari}/gu, "hi mr ne sa"],
];

// Too close to tell apart by their commonest words.
const SAME = { nb: "da", nn: "da", no: "da", gl: "pt", ca: "es", sk: "cs" };
const base = (tag) => {
  const primary = String(tag).toLowerCase().split(/[-_]/)[0];
  return SAME[primary] ?? primary;
};

/** → { lang, words } where lang may be several codes, or null when unsure. */
export function guessLanguage(text, minimum = 25) {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 40) return null;
  const share = (re) => (text.match(re)?.length ?? 0) / letters;
  const kana = share(SCRIPTS[0][1]);
  if (kana > 0.1) return { langs: ["ja"], words: letters };
  for (const [lang, re] of SCRIPTS.slice(1))
    if (share(re) > 0.6) return { langs: [lang], words: letters };
  for (const [re, langs] of SHARED)
    if (share(re) > 0.6) return { langs: langs.split(" "), words: letters };
  // English names and code samples are common on pages in other scripts.
  if (
    [...SCRIPTS, ...SHARED.map(([re]) => [0, re])].some(
      ([, re]) => share(re) > 0.05,
    )
  )
    return null;
  // Whole words only: the letters inside a hash, path or version are not words.
  const all = text.toLowerCase().split(/\s+/).filter(Boolean);
  const tokens = all
    .map((t) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .flatMap((t) => t.split(/['’-]/))
    .filter((t) => /^\p{L}+$/u.test(t));
  if (tokens.length < all.length * 0.6) return null;
  if (tokens.length < minimum) return null;
  const scores = TABLE.map(([lang, set]) => [
    lang,
    tokens.filter((t) => set.has(t)).length / tokens.length,
  ]).sort((a, b) => b[1] - a[1]);
  const [[lang, top], [, next]] = scores;
  return top >= 0.2 && top >= next * 1.5
    ? { langs: [lang], words: tokens.length }
    : null;
}

const KNOWN = new Set([
  ...Object.keys(WORDS),
  ...SCRIPTS.map(([l]) => l),
  ...SHARED.flatMap(([, l]) => l.split(" ")),
]);

/** Does a guess fit a declared tag? null when there is nothing to compare. */
export const matchesGuess = (guess, tag) =>
  guess && KNOWN.has(base(tag)) ? guess.langs.includes(base(tag)) : null;

/** true, false, or null when the text or the language is beyond the guesser. */
export function isWrittenIn(text, tag, minimum) {
  return matchesGuess(guessLanguage(text, minimum), tag);
}

export const languageName = (codes) => {
  const names = new Intl.DisplayNames(["en"], { type: "language" });
  return codes.map((c) => names.of(c)).join(" or ");
};

/** Running text of a document, without code and page furniture. */
export function proseOf($, root = "body") {
  const body = $(root).first().clone();
  body.find("script,style,noscript,template,pre,code,svg,[lang]").remove();
  // Joined with spaces, or the last word of one block runs into the next.
  const texts = (node) =>
    node.type === "text"
      ? [node.data]
      : (node.children ?? []).flatMap((child) => texts(child));
  return body.toArray().flatMap(texts).join(" ").replace(/\s+/g, " ").trim();
}
