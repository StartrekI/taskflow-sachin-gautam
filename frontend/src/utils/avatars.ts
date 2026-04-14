export const AVATAR_GRADIENTS = [
  'from-violet-500 to-pink-500',
  'from-cyan-500 to-violet-500',
  'from-emerald-500 to-cyan-500',
  'from-amber-500 to-pink-500',
  'from-fuchsia-500 to-violet-500',
  'from-rose-500 to-amber-500',
];

export function gradientFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_GRADIENTS[h % AVATAR_GRADIENTS.length];
}

export function initialsOf(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}
