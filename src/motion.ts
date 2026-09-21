/** One animation feel for the Activity workspace. Adjust here to dial it up or down. */
export const ease = [0.2, 0.7, 0.3, 1] as const;
export const spring = { type: "spring", stiffness: 260, damping: 26 } as const;
export const bouncy = { type: "spring", stiffness: 320, damping: 17 } as const;
export const glide = { type: "spring", stiffness: 190, damping: 24 } as const;

/** Only the first screenful staggers, so long lists never feel slow. */
export const stagger = (index: number, step = 0.06, cap = 0.48) =>
  Math.min(index * step, cap);

export const enter = (index = 0) => ({
  initial: { opacity: 0, y: 14 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.42, ease, delay: stagger(index) },
  },
  exit: { opacity: 0, scale: 0.97, transition: { duration: 0.18 } },
});
