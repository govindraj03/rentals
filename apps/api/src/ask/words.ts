import { today } from '../common/validate';
import { CITIES, cityOf } from '../properties/cities';
import type { Wish } from './wish';

/** Other names and spellings people use, without spaces. An empty name means "not one city". */
const CITY_NAMES: Record<string, string> = {
  bangalore: 'Bengaluru', blr: 'Bengaluru', bglr: 'Bengaluru', blore: 'Bengaluru', bangluru: 'Bengaluru', hyd: 'Hyderabad', bombay: 'Mumbai', navimumbai: 'Mumbai', mumbi: 'Mumbai', madras: 'Chennai', chenai: 'Chennai', poona: 'Pune',
  gurgaon: 'Gurugram', ggn: 'Gurugram', cochin: 'Kochi', kochin: 'Kochi', calcutta: 'Kolkata', amdavad: 'Ahmedabad', newdelhi: 'Delhi', dilli: 'Delhi', dehli: 'Delhi', nodia: 'Noida', jaypur: 'Jaipur', jaipure: 'Jaipur', delhincr: '', ncr: '',
};
const AREA_NAMES: Record<string, string> = {
  btm: 'BTM Layout', hsr: 'HSR Layout', hbr: 'HBR Layout', ecity: 'Electronic City', hitech: 'HITEC City', hitechcity: 'HITEC City', hitec: 'HITEC City', hinjewadi: 'Hinjawadi', hinjwadi: 'Hinjawadi', hinjewdi: 'Hinjawadi', cyberhub: 'Cyber City',
  indranagar: 'Indiranagar', kothnur: 'Kothanur', hebal: 'Hebbal', hebbala: 'Hebbal', lakshminagar: 'Laxmi Nagar', andherie: 'Andheri East', andheriw: 'Andheri West', grnoida: 'Greater Noida', graternoida: 'Greater Noida',
  dlfphase2: 'DLF Phase 2', dlfphase3: 'DLF Phase 3', dlf2: 'DLF Phase 2', dlf3: 'DLF Phase 3', vytila: 'Vyttila', edapally: 'Edappally', pawai: 'Powai',
};
/** One letter from a name on our list, but somewhere else. */
const ELSEWHERE = /^(?:sitapur|gopalpur|balapur|mirapur|madhavpur)$/;
/** Names that more than one city has. Without a city they are searched as words, which hides none of them. */
const SHARED = /^(?:MG Road|Malviya Nagar|Shivajinagar|Sector (?:\d\d?|10\d|11[0-5]))$/;
const NAME_END = /(?:nagar|layout|city|road|park|vihar)$/;

type Name = { said: string; name: string; type: 'city' | 'area' };
const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const NAMES: Name[] = [
  ...Object.keys(CITIES).map((c) => ({ said: squash(c), name: c, type: 'city' as const })), ...Object.entries(CITY_NAMES).map(([said, name]) => ({ said, name, type: 'city' as const })),
  ...Object.values(CITIES).flatMap(({ areas }) => areas.map((a) => ({ said: squash(a), name: a, type: 'area' as const }))), ...Object.entries(AREA_NAMES).map(([said, name]) => ({ said, name, type: 'area' as const })),
];
const EXACT = new Map(NAMES.map((n) => [n.said, n]));

/** How many letters differ: changed, missing, extra, or two swapped. */
function apart(a: string, b: string) {
  const row = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) row[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    row[i][j] = Math.min(row[i - 1][j] + 1, row[i][j - 1] + 1, row[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[i][j] = Math.min(row[i][j], row[i - 2][j - 2] + 1);
  }
  return row[a.length][b.length];
}
/** Long names only. In a short one, a letter's difference is often another word. */
function nearly(said: string) {
  const end = NAME_END.exec(said)?.[0] ?? '', stem = said.slice(0, said.length - end.length);
  if (stem.length < 6 || ELSEWHERE.test(said)) return undefined;
  return NAMES.find((n) => {
    if (!n.name || /\d/.test(n.said) || n.said[0] !== said[0] || (NAME_END.exec(n.said)?.[0] ?? '') !== end) return false;
    const real = n.said.slice(0, n.said.length - end.length), far = real.length >= 11 ? 2 : 1;
    return real.length >= 7 && Math.abs(real.length - stem.length) <= far && apart(real, stem) <= far;
  });
}

type Place = Name & { at: number; to: number };
function findPlaces(s: string): Place[] {
  const words = [...s.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ word: m[0], at: m.index, to: m.index + m[0].length }));
  const used = new Set<number>(), found: Place[] = [];
  const look = (size: number, match: (said: string) => Name | undefined) => {
    for (let i = 0; i + size <= words.length; i++) {
      const part = words.slice(i, i + size);
      if (part.some((_, j) => used.has(i + j) || (j > 0 && !/^[ .-]+$/.test(s.slice(part[j - 1].to, part[j].at))))) continue;
      const place = match(part.map((p) => p.word).join('').replace(/^(?:sec|sect)(?=\d)/, 'sector'));
      if (!place) continue;
      part.forEach((_, j) => used.add(i + j));
      found.push({ ...place, at: part[0].at, to: part[size - 1].to });
    }
  };
  // The longest name first, so "Greater Noida" isn't read as Noida.
  for (const size of [3, 2, 1]) look(size, (said) => EXACT.get(said) ?? (/^sector\d{1,3}$/.test(said) ? { said, name: said.replace('sector', 'sector '), type: 'area' } : said === 'andheri' ? { said, name: said, type: 'area' } : undefined));
  for (const size of [2, 1]) look(size, nearly);
  return found.sort((a, b) => a.at - b.at);
}

const NOT = "(?:no|non|not|never|without|don'?t|doesn'?t|isn'?t|avoid|except|excluding|bina|other than|anything but)";
/** The words just before: "no ", "not in ", "don't want a ", "without a lift or ". */
const NOT_BEFORE = new RegExp(`(?<![\\p{L}\\p{N}])${NOT}[ -]+(?:(?:need(?:ed)?|want|require|like|to|live|stay|be|for|a|an|any|the|in|near|at|on|of|have|looking|really) ){0,5}(?:[\\p{L}-]{1,15} (?:or|nor|ya) (?:(?:a|an|any|the|in) )?)?$`, 'u');
/** The words just after: "not needed", "nahi chahiye", "optional". */
const NOT_AFTER = /^ ?(?:(?:is|are|ki|ka|ke|mein|me|main|se|bhi|zarurat|jarurat) ){0,3}(?:nahi|nahin|nhi|nai|mat|not (?:needed|required|necessary|important|compulsory|mandatory|allowed|must)|isn'?t (?:needed|required)|optional|not)(?![\p{L}\p{N}])(?! toh?(?!\p{L}))/u;

const plain = (input: string) => input.slice(0, 400).toLowerCase().replace(/[’‘`]/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ');
const word = (words: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, 'gu');
const refusedIn = (s: string, at: number, to: number) => NOT_BEFORE.test(s.slice(Math.max(0, at - 60), at)) || NOT_AFTER.test(s.slice(to, to + 60));
/** Where it is first said, or -1 if it never is, or is said as "no gym", "gym not needed" or "without AC". */
const wantedAt = (s: string, words: string) => { const all = [...s.matchAll(word(words))]; return all.length > 0 && all.every((m) => !refusedIn(s, m.index, m.index + m[0].length)) ? all[0].index : -1; };

const FACILITIES: [string, string][] = [
  ['Wi-Fi', 'wi[ -]?fi|internet|broadband'], ['Washing machine', 'washing machine|laundry'], ['Power backup', 'power back[ -]?up|generator|inverter'], ['Housekeeping', 'house ?keeping|cleaning'], ['Lift', 'lift|elevator'],
  ['Two-wheeler parking', '(?<!car |four[ -]wheeler |4[ -]wheeler )parking'], ['Common kitchen', '(?<!private |own |separate |attached |personal |veg )kitchen'], ['Fridge', 'fridge|refrigerator'], ['Drinking water', 'drinking water|ro|water (?:purifier|filter)'], ['CCTV at entrance', 'cctv'], ['Study room', 'study room'], ['Gym corner', 'gym'],
];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const COUNT: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', eighteen: '18', twenty: '20', thirty: '30',
  ek: '1', teen: '3', char: '4', chaar: '4', panch: '5', paanch: '5', chhe: '6', saat: '7', aath: '8', nau: '9', das: '10', gyarah: '11', barah: '12', terah: '13', chaudah: '14', pandrah: '15', bees: '20', pachees: '25', tees: '30',
};
const THOUSAND = 'k|thousands?|ha[zj]a{1,2}r|hzar';

/** Where a landmark's name ends. */
const STOP = new Set(`under below within with for in and or budget max maximum upto up less more at from by which that on is are am hai hain rent rs inr ke ki ka ko mein me main room rooms pg bed beds berth single double triple sharing shared seater boys girls ladies gents ac non veg food wifi
  chahiye chaiye need needed want looking find show available vacant khali now today immediate immediately urgent urgently abhi price only but no not without ok please pls mujhe koi ek liye se tak aur ya hostel flat home house homes bhk near ${MONTHS.join(' ')}`.split(/\s+/));
/** Places with no name: "near my office" or "near the metro". */
const NAMELESS = new Set(`the a an my our mere meri mera his her to of good any some nice big main office offices college colleges school university work workplace job company campus station metro bus stop stand depot railway rail train airport hospital market mall park gym temple road street highway
  city center centre area side place here there everything me us it tech location junction circle signal flyover lake gate bridge line`.split(/\s+/));

/**
 * Reads the most common ways of saying things, with no AI and no cost.
 * Used when AI isn't set up, is busy, or has reached its limit for the day.
 * Each part it understands is covered up, so a date or a sector number isn't read again as a price.
 * What it isn't sure of it leaves out, because a wrong filter hides homes.
 */
export function readWords(input: string): Wish {
  let s = plain(input);
  const wish: Wish = {};
  const cover = (at: number, to: number) => { s = `${s.slice(0, at)}${';'.repeat(to - at)}${s.slice(to)}`; };
  const refused = (at: number, to: number) => refusedIn(s, at, to);
  const has = (words: string) => word(words).test(s);
  const wants = (words: string) => wantedAt(s, words) >= 0;

  s = s.replace(new RegExp(`(?<!\\p{L})(${Object.keys(COUNT).join('|')})(?= (?:${THOUSAND}|bhk)(?!\\p{L}))`, 'gu'), (w) => COUNT[w]);
  // Mobile numbers, then landlines.
  for (const m of s.matchAll(/(?<!\d)(?:\+?91[ -]?|0)?(?:[6-9]\d{4}[ -]?\d{5}|[6-9]\d{2}[ -]\d{3}[ -]\d{4})(?!\d)|(?<!\d)0\d{2,4}[ -]?\d{6,8}(?!\d)/g)) cover(m.index, m.index + m[0].length);

  readDate();
  for (const m of s.matchAll(/(?<![\p{L}\d₹,.-])([1-9]\d{2}) ?(\d{3})(?![\d,]|\.\d| ?(?:rs|rupees|\/-|k(?!\p{L})))/gu)) {
    const before = s.slice(Math.max(0, m.index - 30), m.index), at = m.index, to = at + m[0].length;
    const called = /pin ?(?:code)?[ :.-]{0,3}$/.test(before) || /^ ?pin/.test(s.slice(to, to + 5));
    // A bare 560045 is a PIN code. A round number such as 100000, or one after "deposit", is money.
    if (!called && (m[0].includes(' ') || m[2] === '000' || /(?:rs|inr|deposit|advance|budget|under|below|max|rent|upto|up to)[ .:]*$/.test(before))) continue;
    if (!refused(at, to)) wish.q ??= m[1] + m[2];
    cover(at, to);
  }
  readPlaces();
  readSharing();
  const flats = readFlats();
  readPrices();

  const women = "(?:girl|lad(?:y|ies|ki|kiy?on?)|wom[ae]n|female|mahila)", men = "(?:boy|gent|m[ae]n|male|ladk(?:a|e|o|on))";
  const place = "(?:only|pg|hostels?|homes?|accommodation|paying guest|rooms?|flats?|stay|bhk)";
  /** "Girls' PG" or "for girls". "I am a woman" doesn't say that only a women's home will do, and nor does wanting a female roommate. */
  const only = (who: string) => wants(`${who}(?:'?s?'?)[ -](?:(?:single|double|triple|ac|shared|private)[ ;]+)?${place}|(?<!safe )for (?:an? |working |college |only ){0,2}${who}s?(?! (?:room ?mate|flat ?mate|friend|safety))|${who} (?:ke liye|k liye|ka|ki|ke) ?${place}?|only ${who}s`);
  if (has(`(?:${women}s?|${men}s?) ?(?:and|&|aur|\\+) ?(?:${women}s?|${men}s?)(?! roommate)`) && has(`${women}s?`) && has(`${men}s?`)) wish.gender = 'COLIVING';
  else if (wants('co-? ?living|co-?ed|unisex|mixed (?:gender|pg|hostel)')) wish.gender = 'COLIVING';
  else {
    const w = only(women), m = only(men);
    if (w !== m) wish.gender = w ? 'WOMEN' : 'MEN';
  }

  const NON_VEG = 'non[ -]?veg(?:etarian)?', VEG = '(?<!non[ -]?)veg(?:etarian|gie)?';
  // "I am vegetarian" can suit a home that cooks both, so it isn't read as a veg-only kitchen.
  const pureVeg = wants('(?:only|pure) veg(?:etarian)?(?! (?:and|aur|&))');
  const veg = pureVeg || wants(`(?<!(?:am|i'm|im|we are) (?:an? )?(?:pure |strict )?)${VEG}`);
  if (wants('(?:without|no|bina)(?: any)? (?:food|meals?|khan[ae])(?! (?:needed|required|necessary|restriction|timing|issue|problem|limit|poison|waste))') || has("(?:food|meals?|khana) nahi chahiye|don'?t (?:want|need) (?:any )?(?:food|meals?)")) wish.food = 'NONE';
  else if (has(NON_VEG)) {
    if (!wants(NON_VEG) || pureVeg) wish.food = 'VEG';
    else if (!has(VEG) || has(`${VEG} ?(?:and|&|aur|\\+) ?${NON_VEG}|${NON_VEG} ?(?:and|&|aur|\\+) ?${VEG}|both|dono`)) wish.food = 'BOTH';
  } else if (veg) wish.food = 'VEG';

  if (wants('a/?c|a\\.c\\.?|air[ -]?condition(?:ed|ing|er)?')) wish.ac = '1';
  const kinds = new Set([...(wants('hostels?') ? ['HOSTEL'] : []), ...(wants('independent house|villa') ? ['HOUSE'] : []), ...flats]);
  // "PG or hostel" and "flat or hostel" ask for more than one kind, and only one can be chosen.
  const choice = /(?<!\p{L})(?:pg|flat|apartment|studio) ?(?:\/|(?:or|ya)(?!\p{L}))|(?:\/|(?<!\p{L})(?:or|ya) )(?:an? )?(?:pg|flat|apartment|studio)(?!\p{L})/u.test(s);
  if (kinds.size === 1 && !choice) wish.kind = [...kinds][0];
  const furnishing = [...(wants('semi[ -]?furnished') ? ['SEMI'] : []), ...(has('un[ -]?furnished|non[ -]?furnished') ? ['NONE'] : []), ...(wants('(?<!(?:semi|un|non)[ -]?)(?:fully[ -]?|full )?furnished') ? ['FULL'] : [])];
  if (furnishing.length === 1) wish.furnishing = furnishing[0];
  const facilities = FACILITIES.filter(([, w]) => wants(w)).map(([name]) => name);
  if (facilities.length) wish.has = facilities.join(',');

  const bed = '(?:beds?|berths?|rooms?|seats?|pgs?|hostels?|flats?|homes?|place|sharing|accommodation|anything|something)';
  const ready = wants("(?<!(?:visit|call|see|come|living|staying|living here|stay|live) )(?:right now|now|today)|abhi|aaj(?: se)?|turant|immediate(?:ly)?|right away|asap|urgent(?:ly)?|ready to move");
  const vacant = wants(`vacc?an(?:t|cy|cies)|vacent|kha{1,2}li|empty|(?<!rent[ -])free ${bed}|${bed} (?:is |are |hai )?free|${bed} (?:is |are |still |currently |right now )?(?:available|avail|avl)|(?:available|avl) ${bed}|availability`);
  // "Available from 15 January" is about that day, not today.
  if (ready || (vacant && !wish.by)) wish.available = '1';
  return wish;

  function readDate() {
    const now = today(), year = Number(now.slice(0, 4)), month = Number(now.slice(5, 7));
    const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const lastOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const coming = (m: number, d: number) => (iso(year, m, d) >= now ? iso(year, m, d) : iso(year + 1, m, d));
    const dates: string[] = [];
    const add = (m: RegExpMatchArray, date: string) => {
      const at = m.index!, to = at + m[0].length, before = s.slice(Math.max(0, at - 20), at);
      // "Till 30 June" is when they leave, and a visit isn't a move. "Between 10 and 15 April" is still a start.
      const leaving = /(?:till|until|untill|visit(?:ing)?(?: on)?|born(?: on)?) $/.test(before) || (dates.length > 0 && /(?:to|se|-) ?$/.test(before)) || /^ tak(?!\p{L})/u.test(s.slice(to));
      if (!leaving && date >= now && !refused(at, to)) dates.push(date);
      const lead = /(?:\d{1,2}(?:st|nd|rd|th)? ?(?:to|and|or|-) ?)$/.exec(before)?.[0].length ?? 0;
      cover(at - lead, to);
    };
    for (const m of s.matchAll(/(?<![\d/.-])(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2}|\d{2})(?![\d/])/g)) add(m, iso(Number(m[3]) % 100 + 2000, Number(m[2]), Number(m[1])));
    for (const m of s.matchAll(word(`(\\d{1,2})(?:st|nd|rd|th)? ?(?:of )?(${MONTH})(?! be(?!\\p{L}))(?:,? (20\\d{2}))?|(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?(?! ?(?:${THOUSAND}|sharing|seater|bhk))(?:,? (20\\d{2}))?`))) {
      const on = [MONTHS.indexOf((m[2] ?? m[4]).slice(0, 3)) + 1, Number(m[1] ?? m[5])] as const, y = m[3] ?? m[6];
      add(m, y ? iso(Number(y), ...on) : coming(...on));
    }
    // "1/2" alone could be anything. "From 1/2" is 1 February.
    for (const m of s.matchAll(/(?<=(?<!\p{L})(?:from|on|by|date)[ :]+)(\d{1,2})\/(\d{1,2})(?![\d/]| ?(?:sharing|seater|bhk))/gu)) if (Number(m[2]) >= 1 && Number(m[2]) <= 12) add(m, coming(Number(m[2]), Number(m[1])));
    // Only a month: any day in it will do.
    for (const m of s.matchAll(word(`(?:from|in|by|around|mid|early|end of|start of|starting|this|coming|for) (${MONTH})(?: (20\\d{2}))?|(${MONTH}) (?:end|onwards)`))) {
      const on = MONTHS.indexOf((m[1] ?? m[3]).slice(0, 3)) + 1;
      add(m, lastOf(m[2] ? Number(m[2]) : on < month ? year + 1 : year, on));
    }
    const sunday = (7 - new Date(now).getUTCDay()) % 7;
    const soon: [string, string][] = [
      ['next month(?: end)?|agle mahin[ae]', lastOf(year, month + 1)], ['this month(?: end)?|month end|end of (?:this|the) month|is mahin[ae]', lastOf(year, month)],
      ['next week|agle haft[ae]', today(sunday + 7)], ['this week(?:end)?|is haft[ae]', today(sunday)], ['day after tomorrow|parso', today(2)], ['tomorrow|kal se', today(1)],
    ];
    for (const [said, date] of soon) for (const m of s.matchAll(word(said))) add(m, date);
    for (const m of s.matchAll(word('(?:in|within|after) (\\d{1,2}) (day|week)s?'))) add(m, today(Number(m[1]) * (m[2] === 'week' ? 7 : 1)));
    for (const m of s.matchAll(/(?<!\p{L})(?:from|by|before) (?:the )?(\d{1,2})(?:st|nd|rd|th)(?! (?:cross|main|block|floor|phase|street|stage|sector|road|avenue))(?!\p{L})/gu)) {
      if (Number(m[1]) >= 1) add(m, [iso(year, month, Number(m[1])), ...(month === 12 ? [iso(year + 1, 1, Number(m[1]))] : [iso(year, month + 1, Number(m[1]))])].find((d) => d >= now)!);
    }
    // The latest day they gave keeps the most homes.
    if (dates.length) wish.by = dates.sort().at(-1);
  }

  function readPlaces() {
    const places = findPlaces(s).map((p) => {
      const before = s.slice(Math.max(0, p.at - 45), p.at), after = s.slice(p.to, p.to + 30);
      const from = / from $|^from $/.test(before) && !/(?:\d ?(?:kms?|m|mins?|minutes?|met(?:er|re)s?|hrs?|hours?)|distance|walk|walking|close|not (?:too |very |so )?far)(?: away| drive| walk| distance)? from $/.test(before);
      const leaving = from || /^ se (?!\d|paas|pass|kareeb|karib|near|close|door nahi)\p{L}/u.test(after)
        || /(?:(?:currently|presently|right now) (?:\p{L}{1,12} )?|(?<!\p{L})(?:i|we|am|i'm|im|are) (?:live|stay|living|staying|residing|reside) )(?:in|at|near) $|(?<!\p{L})native (?:of|to) $/u.test(before);
      const role = refused(p.at, p.to) ? 'no' : leaving ? 'left'
        // Someone who works there may want to live a little further out.
        : p.type === 'area' && /(?:office|job|work|working|company|college|studying|study|internship)(?: is| hai)?(?: in| at)? $/.test(before) && !/(?:near|close to|next to) (?:my |the |our )?\p{L}+ (?:in|at) $/u.test(before) ? 'work' : 'yes';
      return { ...p, role, saidIn: /(?<!\p{L})(?:in|to|at) $/u.test(before) || /^ (?:mein|me|main)(?!\p{L})/u.test(after) };
    });
    // "In Bangalore or Pune" and "Bangalore ya Pune mein" say "in" about both.
    places.forEach((p, i) => {
      const q = places[i + 1], join = q && s.slice(p.to, q.at);
      if (!join || p.type !== q.type) return;
      if (/^ ?(?:[,/&]|(?:or|ya|and|aur)(?= )) ?(?:(?:or|and|in) )?$/.test(join)) p.saidIn = q.saidIn = p.saidIn || q.saidIn;
      // "Not Wakad, Baner" could mean either, so only the city is sure.
      if (p.role === 'no' && q.role === 'yes' && /^ ?, ?$/.test(join)) q.role = 'work';
    });
    const pick = <T extends { name: string; saidIn: boolean }>(list: T[]) => {
      const one = (l: T[]) => (new Set(l.map((p) => p.name)).size === 1 ? l[0].name : undefined);
      return one(list) ?? one(list.filter((p) => p.saidIn));
    };
    const cities = places.filter((p) => p.type === 'city' && p.role === 'yes'), wanted = places.filter((p) => p.type === 'area' && p.role === 'yes');
    // In "Rohini Sector 7", the sector is part of Rohini.
    const exact = wanted.filter((p) => cityOf(p.name) && !SHARED.test(p.name)), areas = exact.length ? exact : wanted;
    const homeOf = (name: string) => (SHARED.test(name) ? undefined : name === 'andheri' ? 'Mumbai' : cityOf(name));
    // An area they won't live in, or only work in, still says which city.
    const about = areas.length ? areas : places.filter((p) => p.type === 'area' && p.role !== 'left');
    const areaCities = [...new Set(about.map((p) => homeOf(p.name)))];
    const city = cities.length ? pick(cities) : areaCities.length === 1 ? areaCities[0] : undefined;
    if (city) wish.city = city;
    const area = pick(city ? areas.filter((a) => !cityOf(a.name) || CITIES[city].areas.includes(a.name) || SHARED.test(a.name)) : areas);
    if (area && cityOf(area) && (city ? CITIES[city].areas.includes(area) : !cities.length && homeOf(area))) wish.locality = area;
    else if (area && (city || !cities.length)) wish.q ??= area.toLowerCase();

    for (const p of places) cover(p.at, p.to);
    const name = (words: string[], placed: boolean) => {
      const named = words.filter((w) => !['the', 'a', 'an', 'my', 'our', 'to', 'of', 'mere', 'meri'].includes(w));
      const said = placed ? named.filter((w) => !NAMELESS.has(w) || ['university', 'mall', 'college', 'hospital', 'tech', 'park', 'school'].includes(w)) : named;
      // The listing may say only "Infosys", and every word has to match.
      while (said.length > 1 && ['campus', 'office', 'road', 'side', 'area', 'gate', 'metro', 'station', 'branch'].includes(said.at(-1)!)) said.pop();
      return said.some((w) => w.length > 2 && !NAMELESS.has(w)) ? said.join(' ').slice(0, 60) : undefined;
    };
    for (const m of s.matchAll(/(?<!\p{L})(?:near(?: to)?|nr\.?|close to|next to|opposite(?: to)?|opp\.?|beside|behind|around|walking distance (?:to|from)|\d ?(?:kms?|m|mins?|minutes?)(?: away| walk| drive)? (?:of|from)) /gu)) {
      const words: string[] = [];
      let placed = false;
      for (const [part] of s.slice(m.index + m[0].length).matchAll(/[\p{L}\p{N}'&]+|;+|[^\p{L}\p{N}'&; ]/gu)) {
        if (part[0] === ';') { placed = true; continue; }
        if (!/^\p{L}/u.test(part) || STOP.has(part) || words.length >= 6) break;
        words.push(part);
      }
      if (!refused(m.index, m.index + m[0].length)) wish.q ??= name(words, placed);
      if (words.length && wish.q) cover(m.index, m.index + m[0].length);
    }
    for (const m of s.matchAll(/ (?:ke|k) (?:aas )?(?:paas|pass|nazdeek|najdeek|kareeb|karib|bagal|samne|near)(?!\p{L})/gu)) {
      const words: string[] = [];
      for (const part of s.slice(Math.max(0, m.index - 80), m.index).split(' ').reverse()) {
        if (!/^\p{L}+$/u.test(part) || STOP.has(part) || words.length >= 4) break;
        words.unshift(part);
      }
      wish.q ??= name(words, false);
    }
    if (!wish.q) delete wish.q;
    // The name of a landmark isn't also a wish: "near Boys Hostel" or "near Gold's Gym".
    if (wish.q && s.includes(wish.q)) cover(s.indexOf(wish.q), s.indexOf(wish.q) + wish.q.length);
  }

  function readSharing() {
    const digit = '([1-9]|one|two|three|four|five|six)', found = new Set<string>();
    const n = (w: string) => COUNT[w] ?? w;
    for (const m of s.matchAll(word(`${digit}(?: ?(?:/|-|or|to|and|,|ya|&) ?${digit})?[ -]?(?:sharing|shr|shar|share|seater|occupancy|persons? sharing|people sharing)`))) {
      if (!refused(m.index, m.index + m[0].length)) for (const w of [m[1], m[2]]) if (w) found.add(n(w));
      cover(m.index, m.index + m[0].length);
    }
    for (const m of s.matchAll(/(?<!\p{L})sharing ?[:=] ?([1-9])(?!\d)/gu)) { found.add(m[1]); cover(m.index, m.index + m[0].length); }
    // "I am single" and "single bed" say nothing about how many share a room.
    if (wants("(?<!(?:am|i'm|im|every) (?:an? )?)(?:single|sngl)(?! (?:bed|cot|person|girl|boy|lady|man|woman|male|female|mother|parent|working|day|bathroom|and))|(?:private|own|separate) room")) found.add('1');
    if (has('(?:no|non|without)[ -](?:room )?sharing')) found.add('1');
    if (wants('(?:double|twin)(?! (?:bed|cot|door|decker))')) found.add('2');
    if (wants('triple')) found.add('3');
    const [only] = found;
    if (found.size === 1 && Number(only) <= 4) wish.sharing = only;
  }

  function readFlats() {
    const found = new Set<string>();
    for (const m of s.matchAll(/(?<![\p{L}\d])(\d)(?: ?(?:\/|or|and|,|ya|-|to) ?(\d))? ?(bhk|rk)(?!\p{L})/gu)) {
      if (!refused(m.index, m.index + m[0].length)) for (const n of [m[1], m[2]]) if (n) found.add(`${m[3].toUpperCase()}${n}`);
      cover(m.index, m.index + m[0].length);
    }
    return found;
  }

  function readPrices() {
    const CUR = '(?:(?:₹|rs\\.?|inr) ?)?', NUM = '(\\d{1,3}(?:,\\d{2,3})+|\\d+(?:\\.\\d{1,2})?)', UNIT = `(?: ?(${THOUSAND}|lakhs?|lacs?)(?!\\p{L}))?`, END = '(?![\\d%]|\\p{L}|[.,]\\d)';
    const MONEY = `${CUR}${NUM}${UNIT}(?: ?(?:/-|rs|rupees|inr|bucks)(?!\\p{L}))?${END}`;
    const START = '(?<![\\p{L}\\d.,/:#])';
    const NOT_MONEY = /^ ?-?(?:kms?|kilomet\p{L}*|m|mtrs?|met(?:er|re)s?|mins?|minutes?|hrs?|hours?|days?|weeks?|months|years?|yrs?|people|persons?|sq|sqft|ft|feet|steps|star|floor|mbps|gb|wheeler|homes|rooms|beds|batch|girls|boys)(?!\p{L})/u;
    const TALK = '(?:of|is|are|be|should|hai|=|:|-|about|the|my|rent|price|budget|only|upto|up to|under|below|within|max|maximum|around|approx|monthly|per month|less than|more than|not|no|amount|money|to|rs|inr)';
    const OTHER = 'deposits?|advance|security|brokerage|token|refundable|salary|stipend|income|ctc|lpa|package|earn(?:ing)?|maintenance|currently paying|already paying|paying now|booking';
    const otherBefore = new RegExp(`(?<!\\p{L})(${OTHER})(?:[ .]+${TALK}){0,5}[ .:=-]*$`, 'u'), none = new RegExp(`(?<!\\p{L})(?:no|zero|without|0|nil) (?:security |refundable )?(?:deposits?|advance|brokerage|maintenance)[ .:-]*$`, 'u');
    const otherAfter = new RegExp(`^ ?(?:(?:is|as|ka|ki|for|of|the|refundable|security) ){0,2}(?:${OTHER})(?!\\p{L})(?![ :.=-]*(?:(?:of|is|rs\\.?|₹|upto) ?)*\\d)`, 'u');
    const UPPER = /(?<!\p{L})(?:under|below|within|less than|lesser than|lower than|upto|up to|max(?:imum)?|budget|rent|price|at most|(?:stretch|extend|go|increase)(?: up)? (?:to|till))[ .:=-]*(?:(?:of|is|rs|about|around|the|only|rent|price|budget|upto|max|can be|should be|hai|not|to)[ .:=-]+){0,3}$/u;
    const LOWER = /(?<!\p{L})(?:above|over|more than|at ?least|min(?:imum)?|(?:starting|starts|start) (?:from|at)|from|not less than|no less than)[ .:=-]*(?:(?:of|is|rs|about|the|rent|price|budget)[ .:=-]+){0,2}$/u;
    const NEVER_OVER = /(?:(?<!\p{L})(?:not|no|never|nothing|cannot|cant|dont)|n't)(?: [^,.; ]{1,12}){0,4} (?:more than|above|over|beyond|exceed(?:ing)?)[ .]*(?:rs[ .]*)?$/u;
    const ABOUT = /(?<!\p{L})(?:around|approx(?:imately)?|about|roughly|near(?:ly)?|close to|lagbhag|karib|kareeb)[ .]*(?:rs[ .]*)?$/u;

    const unit = (u?: string) => (!u ? 1 : u[0] === 'l' ? 100_000 : 1000);
    const digits = (n: string) => Number(n.replace(/,/g, ''));
    const fair = (n: number) => (n >= 1000 && n <= 500_000 ? Math.round(n) : undefined);
    /** People say "10" for ten thousand, but only next to a word about price. */
    const short = (n: number) => n >= 3 && n <= 60;
    const plainEnd = (after: string) => /^ ?(?:$|[;,.!?)/]|(?:per|a|pm|monthly|only|for|in|near|with|ac|and|or|but|single|tak|max|budget|ke|rs|range|month|me|mein|se)(?!\p{L}))/u.test(after);
    const skip = (at: number, to: number) => {
      const before = s.slice(Math.max(0, at - 60), at), after = s.slice(to, to + 40);
      return NOT_MONEY.test(after) || (/^ ?[ap]m(?!\p{L})/u.test(after) && /(?<!\d)\d{1,2}$/.test(s.slice(at, to))) || otherAfter.test(after) || (otherBefore.test(before) && !none.test(before)) || /(?<!\p{L})(?:no\.|number|call(?: me)?(?: at| on)?|phone|mobile|contact|whatsapp|age|flat no|room no|house no|currently pay)[ :]*$/u.test(before);
    };

    for (const m of s.matchAll(new RegExp(`${START}${MONEY} ?(-|to|se|and)(?= |\\d|₹|rs) ?${MONEY}`, 'gu'))) {
      const at = m.index, to = at + m[0].length, before = s.slice(Math.max(0, at - 40), at), after = s.slice(to, to + 20);
      if (skip(at, to) || (m[3] === 'and' && !/between[ .]*(?:rs[ .]*)?$/.test(before))) continue;
      let [a, b] = [digits(m[1]) * unit(m[2]), digits(m[4]) * unit(m[5])];
      if (!m[2] && a < 100) a *= m[5] ? unit(m[5]) : b >= 1000 ? 1000 : 1;
      if (!m[5] && b < 100 && m[2]) b *= unit(m[2]);
      if (short(a) && short(b) && (UPPER.test(before) || /between $/.test(before) || /^ ?(?:budget|range|rent|tak)/.test(after)) && plainEnd(after)) { a *= 1000; b *= 1000; }
      const low = fair(Math.min(a, b)), high = fair(Math.max(a, b));
      if (!low || !high || low === high) continue;
      wish.min = String(low); wish.max = String(high);
      return;
    }

    const least: number[] = [], most: number[] = [], bare: number[] = [];
    for (const m of s.matchAll(new RegExp(`${START}${MONEY}`, 'gu'))) {
      const at = m.index, to = at + m[0].length, before = s.slice(Math.max(0, at - 60), at), after = s.slice(to, to + 30);
      if (skip(at, to)) continue;
      const over = NEVER_OVER.test(before), under = !over && /(?:not|no) less than[ .]*$/.test(before);
      const capped = /^ ?se (?:upar|zyada|jyada) (?:nahi|nahin|nhi|na|mat)(?!\p{L})/u.test(after), floor = /^ ?se (?:kam|neeche|niche) (?:nahi|nahin|nhi|na|mat)(?!\p{L})/u.test(after);
      const low = !over && !capped && (under || floor || LOWER.test(before) || /^ ?(?:se (?:upar|zyada|jyada)|or (?:more|above)|and above|onwards|min(?!\p{L})|\+(?= ?$| ?[,;]))/u.test(after));
      const high = over || capped || (!low && (UPPER.test(before) || /^ ?(?:tak|max|ke (?:andar|under|neeche|niche)|andar|se kam|or (?:less|below|under)|budget)(?!\p{L})/u.test(after)));
      const about = !low && (ABOUT.test(before) || /^ ?-?(?:ish|approx|ke (?:aas ?paas|karib|kareeb))(?!\p{L})/u.test(after));
      let n = digits(m[1]) * unit(m[2]);
      const marked = !!m[2] || /[₹,]|rs|inr|rupees|bucks|\/-/.test(m[0]);
      if (!marked && short(n) && (high || low || about) && !/(?<!\p{L})from $/u.test(before) && plainEnd(after)) n *= 1000;
      else if (!marked && ((/^20[2-4]\d$/.test(m[1]) && !high) || (n < 3000 && !high && !low) || /^0/.test(m[1]))) continue; // A year, or a number of something else.
      const price = fair(n);
      if (!price) continue;
      // Someone who says "around 9k" would look at a home that costs a little more.
      if (low) least.push(price); else (high ? most : bare).push(about ? Math.round(price * 1.1) : price);
    }
    // Where they named more than one, the widest hides the fewest homes.
    const top = most.length ? most : bare;
    if (top.length) wish.max = String(Math.max(...top));
    if (least.length) wish.min = String(Math.min(...least));
  }
}

const NEAR = '(?:near(?:by)?(?: to)?|close to|next to|walking distance (?:to|from)|walk (?:to|from)|minutes? (?:to|from)) (?:the |a |an |any )?';
/** Wishes people often have that no filter covers. `own` marks wording that has its own "no", such as "no curfew". */
const OTHER_WISHES: [label: string, words: string, own?: true][] = [
  ['Balcony', 'balcony|balconies'], ['Attached bathroom', '(?:attached|private|own|separate|personal) (?:bath ?rooms?|wash ?rooms?|toilets?|baths?)|(?:bath ?room|wash ?room|toilet) attached'],
  ['Near the metro', `${NEAR}(?:metro|subway)(?: station)?|metro (?:station )?(?:ke |k )?(?:paas|pass|near(?:by)?|nazdeek)`], ['Near a bus stop', `${NEAR}bus (?:stop|stand|depot)|bus (?:stop|stand) (?:ke |k )?(?:paas|pass|near(?:by)?)`], ['Near a railway station', `${NEAR}(?:railway|train|local)(?: station)?`],
  ['Pets allowed', "pets?(?:[ -]?friendly| allowed| ok(?:ay)?| welcome)?|(?:with|have) (?:my |a )?(?:dog|cat)|dog"], ['Quiet place', 'quiet|peaceful|calm|shaant|shant|noise[ -]?free|silent'], ['No curfew', '(?:no|without|bina)(?: any)? (?:curfew|time (?:limit|restrictions?)|gate (?:timing|closing)s?|timing restrictions?)|24 ?(?:x|/|\\*) ?7 (?:entry|access)|late (?:night )?entry', true],
  ['Couples allowed', '(?:un)?married couples?|couples?(?:[ -]?friendly| allowed)?'], ['Suits a family', '(?:for|with) (?:a |my |small )?family|family[ -]friendly'], ['Visitors allowed', '(?:visitors?|guests?|friends|parents) (?:are )?allowed'],
  ['Car parking', '(?:car|four[ -]wheeler|4[ -]wheeler) parking|parking for (?:my |a )?car'], ['No smoking', '(?:no|non)[ -]smok(?:ing|ers?)', true], ['Smoking allowed', 'smoking (?:is )?(?:allowed|ok(?:ay)?)|smoker[ -]friendly'],
  ['No deposit', '(?:no|zero|without|bina) (?:security )?(?:deposit|advance)', true], ['Low deposit', '(?:low|less|small|kam) (?:security )?(?:deposit|advance)'], ['No brokerage', '(?:no|zero|without|bina) (?:brokerage|brokers?)', true],
  ['Food included', '(?:with|includ(?:ing|es)|incl\\.?) (?:good |home |homely |tasty )?(?:food|meals?)|(?:food|meals?|khana) (?:is |are |bhi )?included|(?:good|homely|home[ -]?(?:cooked|made)|tasty) (?:food|meals?)|(?:khan[ae]|food) (?:ke |k )?sa(?:a)?th'], ['Jain food', 'jain food|jain'], ['Cooking allowed', 'cooking (?:is )?allowed|self[ -]cooking'],
  ['Hot water', 'hot water|geyser|gizer|geezer'], ['Water all day', '24 ?(?:x ?7|/7|hours?|hrs?) water'], ['Sunlight', 'sun ?light|sunny|natural light|airy|ventilat(?:ed|ion)'], ['Desk', 'desk|study table|work table'], ['Wardrobe', 'wardrobe|cupboard|almirah|almari'], ['TV', 'tv|television'],
  ['Security guard', '(?:security )?guards?|watchman|24 ?(?:x ?7|/7) security'], ['Safe area', 'safe|safety'], ['Clean place', 'clean|neat|hygien(?:e|ic)|saaf'], ['Swimming pool', '(?:swimming )?pool'], ['Garden or terrace', 'garden|terrace'], ['Ground floor', 'ground floor'],
  ['Short stay', 'short[ -]?(?:term|stay)|temporary'], ['Studio', 'studio|1 ?rk'], ['Four or more bedrooms', '[4-9] ?bhk'], ['Wheelchair access', 'wheel ?chair'],
];

/**
 * What someone asked for that no filter covers, so the page can say so plainly.
 * Only labels from the list above, never the person's own words.
 */
export function readMissed(input: string): string[] {
  const s = plain(input);
  const found = OTHER_WISHES.flatMap(([label, words, own]) => {
    const at = own ? s.search(word(words)) : wantedAt(s, words);
    return at < 0 || (label === 'Food included' && readWords(input).food) ? [] : [{ label, at }];
  });
  return found.sort((a, b) => a.at - b.at).slice(0, 4).map((f) => f.label);
}
