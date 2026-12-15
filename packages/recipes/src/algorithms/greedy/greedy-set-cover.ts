/**
 * GREEDY-SET-COVER (CLRS 35.3): to cover a finite set X with as few as
 * possible of a family F of its subsets, repeatedly choose the subset that
 * covers the most elements not yet covered. The cover found is at most
 * H(d) times the smallest, where d is the size of the largest subset and
 * H(d) = 1 + 1/2 + … + 1/d.
 *
 * A table has a row per subset and a column per element of X, a dot where
 * the element belongs to the subset. At each choice the column "new"
 * counts what every subset would still cover, |S ∩ U|; each element is
 * settled where the subset that covered it chose it, and the chosen subsets
 * ticked. Ties go to the subset given first.
 */
import { z } from 'zod';

import { defineAlgorithm } from '../../algorithm.ts';
import { parseIn } from '../../notation/error.ts';
import { parsePreferences } from '../graphs/gale-shapley.ts';

/** Most subsets, and most elements in all. */
export const MAX_SUBSETS = 10;
export const MAX_ELEMENTS = 16;

const NAME = /^[A-Za-z0-9_.-]{1,8}$/;

/**
 * Natural order: runs of digits compare as numbers, so 2 comes before 10.
 * Written out rather than with Intl, which the Typst plugin's JavaScript
 * engine lacks.
 */
function natural(a: string, b: string): number {
  const [x, y] = [a.match(/\d+|\D+/g) ?? [], b.match(/\d+|\D+/g) ?? []];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const [p, q] = [x[i]!, y[i]!];
    if (p === q) continue;
    if (/^\d/.test(p) && /^\d/.test(q))
      return Number(p) - Number(q) || p.length - q.length;
    return p < q ? -1 : 1;
  }
  return x.length - y.length;
}

const FORM =
  'each subset with a colon and then its elements, e.g. "S1: 1 2 3, S2: 2 4, S3: 3 4 5"';

const Name = z
  .string()
  .regex(NAME, 'A name is 1 to 8 letters, digits, "_", "." or "-"');

const Subsets = z
  .union([
    z
      .string()
      .transform((s, ctx) =>
        parseIn(s, ctx, parsePreferences, `Write ${FORM}.`),
      ),
    z.array(z.tuple([z.string(), z.array(z.string())])),
  ])
  .pipe(
    z
      .array(z.tuple([Name, z.array(Name)]))
      .min(1, 'Give at least one subset')
      .max(MAX_SUBSETS)
      .superRefine((sets, ctx) => {
        const names = new Set<string>();
        sets.forEach(([name, members], k) => {
          if (names.has(name))
            ctx.addIssue({
              code: 'custom',
              path: [k, 0],
              message: `${JSON.stringify(name)} names two subsets`,
            });
          names.add(name);
          // An empty subset covers nothing; in the notation it is most
          // likely a slip, such as "A: 1:2" for "A: 1, B: 2".
          if (members.length === 0)
            ctx.addIssue({
              code: 'custom',
              path: [k, 1],
              message: `${name} has no elements; every subset has at least one`,
            });
          const twice = members.find((x, i) => members.indexOf(x) !== i);
          if (twice !== undefined)
            ctx.addIssue({
              code: 'custom',
              path: [k, 1],
              message: `${name} lists ${JSON.stringify(twice)} twice`,
            });
        });
        const all = new Set(sets.flatMap(([, members]) => members));
        if (all.size > MAX_ELEMENTS)
          ctx.addIssue({
            code: 'custom',
            message: `The subsets hold ${all.size} elements in all; at most ${MAX_ELEMENTS}`,
          });
        if (all.size === 0)
          ctx.addIssue({
            code: 'custom',
            message: 'The subsets hold no elements',
          });
      }),
  )
  .describe(
    `The family F: ${FORM}, or pairs such as [["S1", ["1", "2"]]]. X is every element named; at most ${MAX_SUBSETS} subsets and ${MAX_ELEMENTS} elements.`,
  );

export const greedySetCover = defineAlgorithm({
  id: 'greedy-set-cover',
  title: { en: 'Greedy set cover', zh: '贪心集合覆盖' },
  topic: 'greedy',
  summary: {
    en: 'Covers a set with few of a family of its subsets by always choosing the subset that covers the most elements not yet covered, within a factor H(d) of the fewest.',
    zh: '用一族子集中尽量少的几个覆盖一个集合：每次选覆盖最多尚未覆盖元素的子集，所用子集数不超过最少数目的 H(d) 倍。',
  },
  input: z.strictObject({ subsets: Subsets }),
  main: 'subsets',
  examples: [
    {
      subsets: [
        ['S1', ['1', '2', '3', '4', '5', '6']],
        ['S2', ['5', '6', '8', '9']],
        ['S3', ['1', '4', '7', '10']],
        ['S4', ['2', '5', '7', '8', '11']],
        ['S5', ['3', '6', '9', '12']],
        ['S6', ['10', '11']],
      ],
    },
  ],
  code: {
    pseudocode: `
      GREEDY-SET-COVER(X, F)
          U = X  // @start
          C = an empty set
          while U is not empty
              select S in F that maximizes |S ∩ U|  // @pick
              U = U - S  // @cover
              C = C ∪ {S}
          return C  // @done
    `,
    python: `
      def greedy_set_cover(x, family):
          left = set(x)  # @start
          chosen = []
          while left:
              s = max(family, key=lambda s: len(family[s] & left))  # @pick
              left -= family[s]  # @cover
              chosen.append(s)
          return chosen  # @done
    `,
    cpp: `
      // Traverse the family in input order. Each subset has a name and a set of members.
      vector<string> greedySetCover(const set<string>& x, const vector<Subset>& family) {
          auto left = x;  // @start
          vector<string> chosen;
          while (!left.empty()) {
              const Subset* best = nullptr;
              int gain = 0;
              for (const auto& s : family) {
                  int count = 0;
                  for (const auto& e : s.members) {
                      if (left.count(e)) {
                          count++;
                      }
                  }
                  if (count > gain) {
                      best = &s;  // @pick
                      gain = count;
                  }
              }
              for (const auto& e : best->members) {
                  left.erase(e);  // @cover
              }
              chosen.push_back(best->name);
          }
          return chosen;  // @done
      }
    `,
    java: `
      // Traverse the family in input order. Each subset has a name and a set of members.
      static List<String> greedySetCover(Set<String> x, List<Subset> family) {
          Set<String> left = new HashSet<>(x);  // @start
          List<String> chosen = new ArrayList<>();
          while (!left.isEmpty()) {
              Subset best = null;
              int gain = 0;
              for (Subset s : family) {
                  int count = 0;
                  for (String e : s.members) {
                      if (left.contains(e)) {
                          count++;
                      }
                  }
                  if (count > gain) {
                      best = s;  // @pick
                      gain = count;
                  }
              }
              left.removeAll(best.members);  // @cover
              chosen.add(best.name);
          }
          return chosen;  // @done
      }
    `,
    javascript: `
      // Traverse the family in input order. Each subset has a name and a set of members.
      function greedySetCover(x, family) {
          const left = new Set(x);  // @start
          const chosen = [];
          while (left.size > 0) {
              let best = null;
              let gain = 0;
              for (const s of family) {
                  let count = 0;
                  for (const e of s.members) {
                      if (left.has(e)) {
                          count++;
                      }
                  }
                  if (count > gain) {
                      best = s;  // @pick
                      gain = count;
                  }
              }
              for (const e of best.members) {
                  left.delete(e);  // @cover
              }
              chosen.push(best.name);
          }
          return chosen;  // @done
      }
    `,
  },
  run(input, trace) {
    const sets = input.subsets;
    // In natural order, so 2 comes before 10.
    const elements = [...new Set(sets.flatMap(([, members]) => members))].sort(
      natural,
    );
    const count = elements.length;
    const table = trace.add('F', {
      kind: 'table',
      label: 'F',
      initial: sets.map(([, members]) => [
        ...elements.map((x) => (members.includes(x) ? '•' : '')),
        '',
      ]),
      rowLabels: sets.map(([name]) => name),
      columnLabels: [...elements, trace.say({ en: 'new', zh: '新增' })],
    });
    trace.step('start', {
      en: `U, the elements still to cover, is all of X: ${count} element${count === 1 ? '' : 's'}. No subset is chosen yet.`,
      zh: `U 是还需要覆盖的元素，开始时是整个 X：共 ${count} 个元素。还没有选任何子集。`,
    });

    const left = new Set(elements);
    const chosen: string[] = [];
    while (left.size > 0) {
      const gains = sets.map(
        ([, members]) => members.filter((x) => left.has(x)).length,
      );
      const best = gains.indexOf(Math.max(...gains));
      const [name, members] = sets[best]!;
      const tied = gains.filter(
        (g, k) => g === gains[best] && k !== best,
      ).length;
      trace.step('pick', {
        en: `${name} covers the most elements still in U, ${gains[best]}${tied === 0 ? '' : `, tied with ${tied} other${tied === 1 ? '' : 's'} given after it`}: choose it.`,
        zh: `${name} 覆盖 U 中剩余元素最多，共 ${gains[best]} 个${tied === 0 ? '' : `，与排在它后面的 ${tied} 个子集并列`}：选它。`,
      });
      gains.forEach((g, k) =>
        table.set({
          cell: [k, count],
          value: chosen.includes(sets[k]![0]) ? '✓' : g,
        }),
      );
      // The members it would cover, the ones still in U.
      const fresh = members.filter((x) => left.has(x));
      table.highlight({
        cells: fresh.map(
          (x) => [best, elements.indexOf(x)] as [number, number],
        ),
      });
      for (const x of fresh) left.delete(x);
      chosen.push(name);
      trace.step('cover', {
        en: `Remove ${fresh.join(', ')} from U: ${left.size === 0 ? 'nothing is left' : `${left.size} element${left.size === 1 ? '' : 's'} left`}.`,
        zh: `从 U 中删去 ${fresh.join(', ')}：${left.size === 0 ? '什么都不剩了' : `还剩 ${left.size} 个元素`}。`,
      });
      // Each element is settled once, in the row of the subset that
      // covered it.
      table.set({ cell: [best, count], value: '✓' }).settle({
        cells: fresh.map(
          (x) => [best, elements.indexOf(x)] as [number, number],
        ),
      });
    }
    const d = Math.max(...sets.map(([, members]) => members.length));
    const h = Array.from({ length: d }, (_, k) => 1 / (k + 1)).reduce(
      (a, b) => a + b,
      0,
    );
    trace.step('done', {
      en: `U is empty: ${chosen.length === 1 ? `the chosen subset, ${chosen[0]}, covers` : `the ${chosen.length} chosen subsets, ${chosen.join(', ')}, cover`} X. The largest subset has ${d} element${d === 1 ? '' : 's'}, so this cover is at most H(${d}) ≈ ${h.toFixed(2)} times the smallest.`,
      zh: `U 空了：${chosen.length === 1 ? `选中的子集 ${chosen[0]}` : `选中的 ${chosen.length} 个子集 ${chosen.join(', ')}`} 覆盖了 X。最大的子集有 ${d} 个元素，所以这个覆盖不超过最小覆盖的 H(${d}) ≈ ${h.toFixed(2)} 倍。`,
    });
    return { results: [chosen.length] };
  },
});
