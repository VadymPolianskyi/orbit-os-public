// Who is who. ORBIT_PEOPLE lists each person as
//   id|Display Name|login1,login2|lang
// separated by ";". `lang` (en or pt) is optional: the language that person's apps start
// in until they pick one themselves (then GET /me returns their own choice). A login is a tinyauth username or a Google address; both are compared
// case-insensitively with the Remote-User and Remote-Email headers tinyauth sets.
const ID = /^[a-z][a-z0-9-]{0,30}$/;
const LANGS = ['en', 'pt'];

function parsePeople(spec) {
  const people = [];
  for (const chunk of String(spec || '').split(';')) {
    if (!chunk.trim()) continue;
    const [id, name, logins, lang] = chunk.split('|').map((s) => (s ?? '').trim());
    if (!ID.test(id || '')) throw new Error(`ORBIT_PEOPLE: bad person id "${id}"`);
    if (!name) throw new Error(`ORBIT_PEOPLE: person "${id}" has no name`);
    if (people.some((p) => p.id === id)) throw new Error(`ORBIT_PEOPLE: "${id}" listed twice`);
    const set = new Set(
      String(logins || '')
        .split(',')
        .map((l) => l.trim().toLowerCase())
        .filter(Boolean)
    );
    set.add(id);
    if (lang && !LANGS.includes(lang)) throw new Error(`ORBIT_PEOPLE: person "${id}" has unknown language "${lang}" (en or pt)`);
    people.push(lang ? { id, name, logins: [...set], lang } : { id, name, logins: [...set] });
  }
  for (const p of people) {
    for (const login of p.logins) {
      const other = people.find((q) => q !== p && q.logins.includes(login));
      if (other) throw new Error(`ORBIT_PEOPLE: login "${login}" belongs to both ${p.id} and ${other.id}`);
    }
  }
  return people;
}

function findPerson(people, ...candidates) {
  for (const c of candidates) {
    const login = String(c || '').trim().toLowerCase();
    if (!login) continue;
    const person = people.find((p) => p.logins.includes(login));
    if (person) return person;
  }
  return null;
}

module.exports = { parsePeople, findPerson, LANGS };
