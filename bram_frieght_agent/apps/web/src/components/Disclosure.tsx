import { useId, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { collapse } from "../motion.ts";
import { Icon } from "./Icon.tsx";

/** Progressive disclosure: a section header that reveals its details on demand. */
export function Disclosure({ title, summary, defaultOpen = false, children, badge }: { title: string; summary?: ReactNode; defaultOpen?: boolean; children: ReactNode; badge?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="disclosure" data-open={open}>
      <button aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className="t">{title}</span>{badge}{summary && <span className="s">{summary}</span>}
        <span className="chev"><Icon name="chevron" size={16} /></span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id={id} className="disclosure-body" variants={collapse} initial="closed" animate="open" exit="closed">
            <div className="disclosure-inner">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
