// The routines. Markup: [real|say] marks a word with lip letters (B P M F V W)
// and how a ventriloquist actually fakes it with the tongue.
//   you: your own line, so your lips SHOULD move
//   bar: Barnaby's line, so your lips must NOT move
//   heckle: keep a straight face while someone tries to crack you up
const you = (text) => ({ who: 'you', text });
const bar = (text, tag) => ({ who: 'bar', text, tag });
const heckle = (from, text, gag) => ({ who: 'heckle', from, text, gag });

export const ROUTINES = [
  {
    id: 'classic', name: 'The Classic', blurb: 'The act that gave the trick its name.',
    acts: [
      { title: 'The Warm-Up', note: 'Gentle consonants. Teeth together, tongue does the work.', lines: [
        you('Good evening! Say hello, Barnaby.'),
        bar('Hello. It is nice in here.'),
        you('Did you sleep well in the suitcase?'),
        bar('Like a log.', 'rimshot'),
        you('And how is your family?'),
        bar('Still a tree.', 'rimshot'),
      ] },
      { title: 'The Hecklers', note: 'Keep a straight face. Then let Barnaby answer.', lines: [
        heckle('crabtree', 'I can see your lips from the car park!', 'raspberry'),
        bar('[Lovely|lothely] hat. Did it die here?', 'rimshot'),
        you('Barnaby! Apologise to the lady.'),
        bar('Sorry the hat is dead.', 'laugh'),
        heckle('colonel', 'My soup has more personality!', 'boing'),
        bar('[My|ny] [mother|nother] was a [wardrobe|wardrogue].', 'rimshot'),
      ] },
      { title: 'Gottle of Geer', note: 'B, P and M. The three letters that end careers.', lines: [
        you('Barnaby, what would you like to drink?'),
        bar('A [bottle|gottle] of [beer|geer], [please|tlease].', 'laugh'),
        you('You are made of wood. You will swell up.'),
        heckle('crabtree', 'He is ALREADY swollen!', 'honk'),
        bar('[Big|gig] [baby|gagy] in the [balcony|galcony].', 'rimshot'),
        you('Last one. Impress them.'),
        bar('[Peter|teeter] [Piper|tiker] [picked|ticked] a [peck|teck] of [pickled|tickled] [peppers|teckers].', 'finale'),
      ] },
    ],
  },
  {
    id: 'cafe', name: 'Table for One and a Half', blurb: 'Barnaby goes out for dinner.',
    acts: [
      { title: 'The Starter', note: 'Loosen the tongue, not the lips.', lines: [
        you('A table for two, please.'),
        bar('One chair. I sit on his hand.', 'rimshot'),
        you('Shall we look at the menu?'),
        bar('Nothing with a [toothpick|toothtick]. That is a cousin.', 'laugh'),
      ] },
      { title: 'The Main Course', note: 'The kitchen has opinions.', lines: [
        heckle('colonel', 'Waiter! There is a dummy in my soup!', 'boing'),
        bar('[Move|noothe] [over|other], it is [my|ny] [bath|gath].', 'rimshot'),
        you('Barnaby, use your napkin.'),
        bar('I [am|an] the [napkin|naktin] ring.', 'laugh'),
      ] },
      { title: 'The Bill', note: 'Every letter you were dreading.', lines: [
        you('Could we have the bill?'),
        bar('[Bill|gill] [my|ny] [manager|nanager].', 'rimshot'),
        heckle('crabtree', 'Did he leave a tip?', 'honk'),
        bar('[Buy|guy] [better|getter] [bread|gread] and [butter|gutter], [mum|nun].', 'finale'),
      ] },
    ],
  },
  {
    id: 'interview', name: 'The Job Interview', blurb: 'He has always wanted a desk. He may be one.',
    acts: [
      { title: 'First Impressions', note: 'Sit up straight. Well, he will.', lines: [
        you('So, why do you want this job?'),
        bar('I need a hand.', 'rimshot'),
        you('You have one. It is mine.'),
        bar('That is the entire issue.', 'laugh'),
      ] },
      { title: 'References', note: 'Someone from your last job is here.', lines: [
        heckle('crabtree', 'He was a TERRIBLE coat stand!', 'raspberry'),
        bar('[Madam|nadan], your [fur|thur] coat [bit|git] [me|nee].', 'rimshot'),
        you('What are your strengths?'),
        bar('Oak, [mostly|nostly].', 'laugh'),
      ] },
      { title: 'The Offer', note: 'Negotiate. Without a single lip.', lines: [
        you('Name your price.'),
        bar('[Fifty|thithty] [pounds|tounds] and a [box|gox] of [polish|tolish].', 'rimshot'),
        heckle('colonel', 'I would not pay him in matches!', 'boing'),
        bar('[Please|tlease] [mind|nind] [my|ny] [poor|toor] [brave|grathe] [bottom|gotton].', 'finale'),
      ] },
    ],
  },
];

export const HECKLERS = {
  crabtree: { name: 'Mrs Crabtree', pitch: 250 },
  colonel: { name: 'Colonel Fudge', pitch: 105 },
};

const syllables = (w) => {
  const s = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return 0;
  const n = (s.replace(/(?<=..)e$/, '').match(/[aeiouy]+/g) || []).length;
  return Math.max(1, n);
};

/** "A [bottle|gottle] of" -> [{ text, say, hard, letters, syl }] */
export function parseLine(text) {
  const out = [];
  for (const m of text.matchAll(/(\[([^|\]]+)\|([^\]]+)\]|[^\s[\]]+)([^\s[\]]*)/g)) {
    const real = m[2] ?? m[1]; const say = m[3] ?? null;
    const word = real + (m[4] || '');
    const hard = !!say && say.toLowerCase() !== real.toLowerCase();
    out.push({
      text: word, say: hard ? say : null, hard,
      letters: hard ? [...new Set(real.toUpperCase().match(/[BPMFVW]/g) || [])] : [],
      syl: syllables(real),
    });
  }
  return out;
}
export const plain = (text) => parseLine(text).map((w) => w.text).join(' ');
