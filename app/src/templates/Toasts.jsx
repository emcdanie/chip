// Where toasts sit (BELLA's Toast draws one; the page places and stacks it). Her rule, 25 Nov: toasts are centred.
//   768 and wider: top centre, just under the page's top row, centred on the work area; when a drawer is open, centred
//     in the space beside it, never over it (F23: the Notion set-up toast sat under the drawer's edge).
//   Under 768 (a phone): bottom centre, just above the foot of the screen (safe area kept) where the thumb is; when a
//     drawer covers the screen, it sits just above the drawer's footer so its buttons stay clear.
// A toast is a manual popover, so it joins the top layer after any open Drawer (a modal dialog) and shows above it,
// its Undo still clickable (audit 21 Nov: "Chat cleared · Undo" sat behind the Work panel).
import { useLayoutEffect, useRef } from 'react';
import useNarrow from './useNarrow.js';
import './Screen.css';

const PHONE = 768;

export default function Toasts({ children }) {
  const ref = useRef(null);
  const phone = useNarrow(PHONE);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    // 16 from the top row or the foot: BELLA's spacing token, read back as pixels for the measured placement
    const gap = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--spacing-16')) || 0;
    const place = () => {
      const main = document.querySelector('[data-screen-part="main"]')?.getBoundingClientRect();
      const row = document.querySelector('[data-screen-part="head"] > :first-child')?.getBoundingClientRect();
      const drawer = [...document.querySelectorAll('dialog[open][data-bella-component="drawer"]')].pop();
      const d = drawer?.getBoundingClientRect();
      const vw = window.innerWidth;
      let left = main ? main.left : 0;
      let right = main ? main.right : vw;
      el.style.maxInlineSize = '';
      el.style.insetBlockStart = '';
      el.style.insetBlockEnd = '';
      if (!phone) {
        const covers = d && d.width >= vw * 0.9;
        if (d && !covers) {
          // the wider free side of the window beside the drawer
          if (d.left - left >= right - d.right) right = Math.min(right, d.left);
          else left = Math.max(left, d.right);
          el.style.maxInlineSize = `${Math.max(0, right - left - 2 * gap())}px`;
        }
        el.style.insetBlockStart = `${(covers ? d.top : row ? row.bottom : 0) + gap()}px`;
      } else if (d) {
        // a phone drawer covers the screen: sit above its footer (or its foot), centred on it
        const last = drawer.lastElementChild;
        const footer = last && last !== drawer.firstElementChild && last.getAttribute('role') !== 'region' ? last.getBoundingClientRect() : null;
        el.style.insetBlockEnd = `${window.innerHeight - (footer ? footer.top : d.bottom) + gap()}px`;
        left = d.left;
        right = d.right;
      }
      el.style.insetInlineStart = `${left + (right - left) / 2}px`;
    };
    place();
    window.addEventListener('resize', place);
    // a drawer opening or closing moves the free space; the menu folding moves the work area
    const mo = new MutationObserver(place);
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    const ro = new ResizeObserver(place);
    const mainEl = document.querySelector('[data-screen-part="main"]');
    if (mainEl) ro.observe(mainEl);
    try {
      el.showPopover?.();
    } catch {}
    return () => {
      window.removeEventListener('resize', place);
      mo.disconnect();
      ro.disconnect();
      try {
        el.hidePopover?.();
      } catch {}
    };
  }, [phone]);
  return (
    <div ref={ref} popover="manual" className="chip-toasts" data-place={phone ? 'phone' : 'wide'}>
      {children}
    </div>
  );
}
