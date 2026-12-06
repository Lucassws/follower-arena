import { createRng } from "./random";

const FIRST = [
  "lucas", "ana", "pedro", "maria", "carlos", "fernanda", "joao", "julia", "gabriel", "beatriz",
  "rafael", "larissa", "mateus", "camila", "bruno", "amanda", "felipe", "leticia", "gustavo", "mariana",
  "thiago", "isabela", "diego", "carol", "vinicius", "bianca", "rodrigo", "aline", "leo", "nath",
  "henrique", "luana", "caio", "sofia", "igor", "yasmin", "renan", "duda", "otavio", "manu",
];
const LAST = [
  "silva", "santos", "oliveira", "souza", "lima", "costa", "rocha", "alves", "ribeiro", "gomes",
  "martins", "araujo", "melo", "barbosa", "cardoso", "teixeira", "dias", "moreira", "nunes", "pires",
];
const STYLES: Array<(f: string, l: string, n: number) => string> = [
  (f, l) => `${f}.${l}`,
  (f, l, n) => `${f}_${l}${n % 100}`,
  (f, _l, n) => `${f}${n}`,
  (f, l) => `${f}${l}`,
  (f, l, n) => `_${f}.${l[0]}${n % 10}`,
  (f, _l, n) => `${f}.oficial${n % 50}`,
];

export interface FakePerson {
  platform_user_id: string;
  username: string;
  display_name: string;
}

/** Pessoas fictícias reproduzíveis (mesma seed → mesmas pessoas). IDs com prefixo "seed_". */
export function fakePeople(count: number, seed = 20261205): FakePerson[] {
  const rng = createRng(seed);
  const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)]!;
  const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
  const used = new Set<string>();
  const people: FakePerson[] = [];
  for (let i = 0; people.length < count; i++) {
    const f = pick(FIRST);
    const l = pick(LAST);
    let username = pick(STYLES)(f, l, Math.floor(rng() * 1000));
    if (used.has(username)) username = `${username}${i}`;
    if (used.has(username)) continue;
    used.add(username);
    people.push({ platform_user_id: `seed_${i + 1}`, username, display_name: `${cap(f)} ${cap(l)}` });
  }
  return people;
}
