import { family } from './family.ts';
export const tokenizeCpp = family(
  'cpp',
  'alignas alignof and auto bool char constexpr delete double enum explicit extern float friend inline int long namespace noexcept not nullptr operator or private protected public short signed sizeof static static_cast struct template typename unsigned using virtual volatile',
  'vector size_t string pair map set queue stack swap min max sort cout cin',
);
