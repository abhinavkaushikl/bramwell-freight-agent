// Central motion system. Every animated component takes its timing from here, so motion stays coordinated.
import type { Transition, Variants } from "motion/react";

export const ease = { out: [0.22, 1, 0.36, 1] as const, inOut: [0.65, 0, 0.35, 1] as const };
export const dur = { fast: 0.14, base: 0.22, slow: 0.38 };
export const spring: Transition = { type: "spring", stiffness: 420, damping: 36, mass: 0.8 };
export const softSpring: Transition = { type: "spring", stiffness: 260, damping: 30 };

export const page: Variants = {
  initial: { opacity: 0, y: 8 },
  enter: { opacity: 1, y: 0, transition: { duration: dur.slow, ease: ease.out, when: "beforeChildren", staggerChildren: 0.04 } },
  exit: { opacity: 0, y: -4, transition: { duration: dur.fast, ease: ease.inOut } },
};
export const item: Variants = {
  initial: { opacity: 0, y: 8 },
  enter: { opacity: 1, y: 0, transition: { duration: dur.slow, ease: ease.out } },
};
export const pop: Variants = {
  initial: { opacity: 0, scale: 0.97, y: 6 },
  enter: { opacity: 1, scale: 1, y: 0, transition: spring },
  exit: { opacity: 0, scale: 0.98, y: 4, transition: { duration: dur.fast } },
};
export const fade: Variants = { initial: { opacity: 0 }, enter: { opacity: 1, transition: { duration: dur.base } }, exit: { opacity: 0, transition: { duration: dur.fast } } };
export const collapse: Variants = {
  closed: { height: 0, opacity: 0, transition: { duration: dur.base, ease: ease.inOut } },
  open: { height: "auto", opacity: 1, transition: { duration: dur.slow, ease: ease.out } },
};
