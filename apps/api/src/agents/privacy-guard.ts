const DIGIT = '(?:\\d|zero|one|two|three|four|five|six|seven|eight|nine)';
const GAP = '(?:[\\s.\\-–—_/()*]|,(?!\\s))*';
const MAIL = '(?:gmail|yahoo|hotmail|outlook|rediffmail|icloud)';
const AT = '[([]\\s*at\\s*[)\\]]';
/** Dates, prices such as 1,20,000 and ranges such as 60000-70000. They come first, so their digits are never read as a phone number. */
const ORDINARY = '(?<!\\d)(?:0?[1-9]|[12]\\d|3[01])[-/.](?:0?[1-9]|1[0-2])[-/.]20[2-4]\\d(?!\\d)|(?<![\\d,])\\d{1,2}(?:,\\d{2})*,\\d{3}(?!,?\\d)|(?<!\\d)\\d{1,2}[05]00\\s*(?:-|–|to)\\s*\\d{1,2}[05]00(?!\\d)';
const FOUND = new RegExp(`(${ORDINARY})|${[
  // An Indian mobile number, however it is spaced or spelled
  `(?<!\\d)(?:(?:(?:\\+|00)?91|0)${GAP})?(?:[6-9]|six|seven|eight|nine)(?:${GAP}${DIGIT}){9}(?!\\d)`,
  '[^\\s@]+@[^\\s@]+\\.[a-z]{2,}', `[^\\s@]+\\s*@\\s*${MAIL}\\b`, `[^\\s@]+\\s*${AT}\\s*\\S*`, '[^\\s@]+\\s+at\\s+gmail\\b(?:\\s*(?:\\.|dot)\\s*com\\b)?',
  `(?:[^\\s@]+\\s+at\\s+)?(?:${MAIL}\\s*\\.\\s?com?\\b|[\\w-]+\\s*[([]?\\s*\\bdot\\b\\s*[)\\]]?\\s*com\\b)`,
  '\\b(?:wa|t|telegram|fb)\\.me\\b\\S*|\\b(?:wa\\.link|whatsapp\\.com|instagram\\.com|facebook\\.com)\\b\\S*',
].join('|')}`, 'gi');

/** Longer than any field we accept. Looking through more would only keep the server busy. */
const MOST = 2000;
/** The same text without invisible characters, and with digits from every script (९८७, ９８７) as 0-9. */
const plain = (s: string) => s.slice(0, MOST).normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/(?!\d)\p{Nd}/gu, (d) => {
  let n = 0;
  while (/\p{Nd}/u.test(String.fromCodePoint(d.codePointAt(0)! - n - 1))) n++;
  return String(n % 10);
});

/**
 * True if the text has a phone number, an email address or a link to a messaging app.
 * It stops the easy ways of sharing them early. Someone determined can still get round it.
 */
export const hasContact = (s: string) => [...plain(s).matchAll(FOUND)].some(([, ordinary]) => ordinary === undefined);
const RUN = new RegExp(`(?<![a-z\\d])${DIGIT}(?:${GAP}${DIGIT})*(?![a-z\\d])`, 'gi');
/** The digits in a short message that could be part of a number. Round prices, and a lone digit among words, are left out. */
const pieces = (s: string) => {
  const text = plain(s), runs = text.match(RUN) ?? [], words = text.replace(RUN, ' ').match(/\p{L}+/gu) ?? [];
  if (words.length > 6) return [];
  return runs.filter((r) => !/^\d{1,3}[05]00$/.test(r) && (!words.length || !new RegExp(`^${DIGIT}$`, 'i').test(r)));
};
/** True if this message finishes a phone number that was started in the person's own earlier messages, oldest first. */
export function finishesContact(earlier: string[], now: string) {
  const last = pieces(now);
  return last.length > 0 && hasContact([...earlier.flatMap(pieces), ...last].join(' '));
}
export const withoutContacts = (s: string) => plain(s).replace(FOUND, (_all, ordinary?: string) => ordinary ?? ' ').replace(/\s+/g, ' ').trim();
