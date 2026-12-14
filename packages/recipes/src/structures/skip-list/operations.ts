/**
 * Skip list search, insert and delete operations (ADR 0047), recorded
 * step by step on the `skipList` kind.
 */
import { SKIP_LIST_HEAD } from '@algomotion/spec';

import type { Handle } from '../../recorder.ts';
import { MAX_SIZE } from '../../structure.ts';
import type { Steps } from '../red-black/engine.ts';
import {
  checkHeight,
  defaultHeight,
  indexOfId,
  insertNode,
  nextAt,
  nodeById,
  removeNode,
  topLevel,
  type SkipList,
} from './model.ts';

export interface SLRun {
  readonly step: Steps;
  readonly on: Handle<'skipList'>;
}

function towerLabel(list: SkipList, id: string): { en: string; zh: string } {
  const node = nodeById(list, id);
  if (node === undefined) return { en: 'the head', zh: '头节点' };
  const s = String(node.key);
  return { en: s, zh: s };
}

/**
 * Walks right and down from the head at `topLevel(list)` to level 0,
 * recording `forward` and `down` steps and collecting each level's
 * predecessor in `update`.
 */
function walk(
  list: SkipList,
  k: number,
  run: SLRun,
  namePredecessors: boolean,
): { readonly x: string; readonly update: string[] } {
  const top = topLevel(list);
  const update: string[] = Array.from(
    { length: list.maxLevel },
    () => SKIP_LIST_HEAD,
  );
  let x: string = SKIP_LIST_HEAD;

  for (let level = top; level >= 0; level--) {
    for (;;) {
      const next = nextAt(list, x, level);
      if (next === undefined || next.key >= k) break;
      run.step('forward', {
        en: `At level ${level}, ${next.key} < ${k}: move forward to ${next.key}.`,
        zh: `在第 ${level} 层，${next.key} < ${k}：向前移动到 ${next.key}。`,
      });
      run.on.pointer({ name: 'x', node: next.id }).highlight({
        links: [{ node: x, level }],
        cells: [{ node: next.id, level }],
      });
      x = next.id;
    }
    update[level] = x;
    if (level > 0) {
      const next = nextAt(list, x, level);
      const pred = towerLabel(list, x);
      const reasonEn =
        next === undefined
          ? `At level ${level}, the forward link reaches nil`
          : `At level ${level}, ${next.key} ≥ ${k}`;
      const reasonZh =
        next === undefined
          ? `在第 ${level} 层，前向指针指向空`
          : `在第 ${level} 层，${next.key} ≥ ${k}`;
      run.step('down', {
        en: namePredecessors
          ? `${reasonEn}: drop to level ${level - 1} (predecessor at level ${level} is ${pred.en}).`
          : `${reasonEn}: drop to level ${level - 1}.`,
        zh: namePredecessors
          ? `${reasonZh}：下降到第 ${level - 1} 层（第 ${level} 层的前驱是 ${pred.zh}）。`
          : `${reasonZh}：下降到第 ${level - 1} 层。`,
      });
      run.on.pointer({ name: 'x', node: x }).highlight({
        links: [{ node: x, level }],
        ...(next === undefined ? {} : { cells: [{ node: next.id, level }] }),
      });
    }
  }

  return { x, update };
}

/** Searches for `k`, settling its tower when found. */
export function search(list: SkipList, k: number, run: SLRun): boolean {
  const { x } = walk(list, k, run, false);
  const candidate = nextAt(list, x, 0);
  if (candidate !== undefined && candidate.key === k) {
    run.step('found', {
      en: `At level 0, the next key is ${k}: found.`,
      zh: `在第 0 层，下一个关键字就是 ${k}：找到。`,
    });
    run.on
      .pointer({ name: 'x', node: candidate.id })
      .settle({ node: candidate.id })
      .highlight({
        links: [{ node: x, level: 0 }],
        cells: [{ node: candidate.id, level: 0 }],
      });
    return true;
  }
  run.step('missing', {
    en:
      candidate === undefined
        ? `At level 0, the forward link reaches nil: ${k} is not in the skip list.`
        : `At level 0, the next key is ${candidate.key} ≠ ${k}: ${k} is not in the skip list.`,
    zh:
      candidate === undefined
        ? `在第 0 层，前向指针指向空：${k} 不在跳表中。`
        : `在第 0 层，下一个关键字是 ${candidate.key} ≠ ${k}：${k} 不在跳表中。`,
  });
  run.on.pointer({ name: 'x', node: x }).highlight({
    links: [{ node: x, level: 0 }],
    ...(candidate === undefined
      ? {}
      : { cells: [{ node: candidate.id, level: 0 }] }),
  });
  return false;
}

/** Inserts `k` with explicit `givenHeight` or its deterministic default height. */
export function insert(
  list: SkipList,
  k: number,
  givenHeight: number | undefined,
  run: SLRun,
): SkipList {
  if (givenHeight !== undefined) checkHeight(givenHeight, list.maxLevel, k);
  const alreadyPresent = list.nodes.some((n) => n.key === k);
  if (!alreadyPresent && list.nodes.length >= MAX_SIZE) {
    throw new RangeError(
      `The skip list is full: it holds at most ${MAX_SIZE} keys`,
    );
  }
  const height = givenHeight ?? defaultHeight(k, list.maxLevel);
  const { x, update } = walk(list, k, run, true);
  const candidate = nextAt(list, x, 0);
  if (candidate !== undefined && candidate.key === k) {
    run.step('present', {
      en: `${k} is already in the skip list: nothing changes.`,
      zh: `${k} 已在跳表中：不作修改。`,
    });
    run.on.pointer({ name: 'x', node: candidate.id }).highlight({
      links: [{ node: x, level: 0 }],
      cells: [{ node: candidate.id, level: 0 }],
    });
    return list;
  }

  const index = x === SKIP_LIST_HEAD ? 0 : indexOfId(list, x) + 1;
  const { list: nextList, node } = insertNode(list, index, k, height);
  const pred0 = towerLabel(list, x);
  const heightNoteEn =
    givenHeight === undefined
      ? `default height ${height}`
      : `given height ${height}`;
  const heightNoteZh =
    givenHeight === undefined ? `默认高度 ${height}` : `指定高度 ${height}`;
  run.step('link', {
    en: `Insert ${k} after ${pred0.en} with ${heightNoteEn}, linking levels 0 to ${height - 1}.`,
    zh: `在 ${pred0.zh} 之后以${heightNoteZh}插入 ${k}，连接第 0 到 ${height - 1} 层的前向指针。`,
  });
  const changedLinks = [
    ...Array.from({ length: height }, (_, level) => ({
      node: update[level]!,
      level,
    })),
    ...Array.from({ length: height }, (_, level) => ({
      node: node.id,
      level,
    })),
  ];
  run.on
    .insert({ index, element: { id: node.id, value: node.key }, height })
    .pointer({ name: 'x', node: node.id })
    .highlight({ nodes: [node.id], links: changedLinks });
  return nextList;
}

/** Deletes `k` if present, unlinking its tower from every level it reached. */
export function remove(list: SkipList, k: number, run: SLRun): SkipList {
  const { x, update } = walk(list, k, run, true);
  const target = nextAt(list, x, 0);
  if (target === undefined || target.key !== k) {
    run.step('missing', {
      en:
        target === undefined
          ? `At level 0, the forward link reaches nil: ${k} is not in the skip list.`
          : `At level 0, the next key is ${target.key} ≠ ${k}: ${k} is not in the skip list.`,
      zh:
        target === undefined
          ? `在第 0 层，前向指针指向空：${k} 不在跳表中。`
          : `在第 0 层，下一个关键字是 ${target.key} ≠ ${k}：${k} 不在跳表中。`,
    });
    run.on.pointer({ name: 'x', node: x }).highlight({
      links: [{ node: x, level: 0 }],
      ...(target === undefined
        ? {}
        : { cells: [{ node: target.id, level: 0 }] }),
    });
    return list;
  }

  const nextList = removeNode(list, target.id);
  run.step('unlink', {
    en: `Remove ${k} (height ${target.height}) and bypass it across levels 0 to ${target.height - 1}.`,
    zh: `删除 ${k}（高度 ${target.height}），在第 0 到 ${target.height - 1} 层绕过它重新连接前向指针。`,
  });
  run.on
    .remove({ node: target.id })
    .pointer({ name: 'x', node: x })
    .highlight({
      links: Array.from({ length: target.height }, (_, level) => ({
        node: update[level]!,
        level,
      })),
    });
  return nextList;
}
