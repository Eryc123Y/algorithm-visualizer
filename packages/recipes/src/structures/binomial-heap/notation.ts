/**
 * Forest notation for binomial heaps, consistent with `fibonacci-heap`:
 * trees left to right, each a key with its children in parentheses, such as
 * `10 7(25) 1(18(37) 28)`. Trees and siblings are separated by spaces or
 * commas.
 */
import { NotationError, quoted } from '../../notation/error.ts';
import { numberAt } from '../../notation/list.ts';
import { MAX_SIZE } from '../../structure.ts';
import type { Entry } from './model.ts';

export const FOREST_FORM =
  'trees separated by spaces, each a key with its children in brackets, e.g. "10 7(25) 1(18(37) 28)"';

const SEPARATOR = /[\s,]/;
const KEY_END = /[\s,()]/;
const MAX_TEXT = 4096;

/** Parses a forest notation string; throws a NotationError at a bad token. */
export function parseForest(text: string): Entry[] {
  if (text.length > MAX_TEXT)
    throw new NotationError(
      `Heap notation must be at most ${MAX_TEXT} characters`,
      MAX_TEXT,
    );
  let at = 0;
  let count = 0;
  const skip = () => {
    while (at < text.length && SEPARATOR.test(text[at]!)) at++;
  };
  let depth = 0;
  const forest = (closing: boolean): Entry[] => {
    const trees: Entry[] = [];
    for (;;) {
      skip();
      if (at >= text.length) {
        if (closing) throw new NotationError('A bracket is not closed', at);
        return trees;
      }
      if (text[at] === ')') {
        if (!closing) throw new NotationError(`Unexpected ${quoted(')')}`, at);
        at++;
        return trees;
      }
      trees.push(tree());
    }
  };
  const tree = (): Entry => {
    if (++count > MAX_SIZE)
      throw new NotationError(`A heap holds at most ${MAX_SIZE} keys`, at);
    const start = at;
    while (at < text.length && !KEY_END.test(text[at]!)) at++;
    if (at === start)
      throw new NotationError(`Expected a key, not ${quoted(text[at]!)}`, at);
    const key = numberAt(text.slice(start, at), start, 'a key');
    if (text[at] !== '(') return { key };
    if (++depth >= MAX_SIZE)
      throw new NotationError('Brackets nest too deep', at);
    at++;
    const children = forest(true);
    depth--;
    if (children.length === 0)
      throw new NotationError(`${quoted('()')} has no children`, at - 1);
    return { key, children };
  };
  return forest(false);
}
