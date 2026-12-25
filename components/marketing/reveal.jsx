"use client";

import { useEffect, useRef } from "react";

const RISE = [{ opacity: 0, translate: "0 28px", scale: "0.97" }, { opacity: 1, translate: "0 0", scale: "1" }];

function followPointer(event) {
  const card = event.target.closest(".card-glow");
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty("--x", `${event.clientX - box.left}px`);
  card.style.setProperty("--y", `${event.clientY - box.top}px`);
}

/**
 * Its children rise into place, one after another, the first time they are scrolled into view.
 * They are hidden only after the page has loaded, so they stay readable without JavaScript.
 */
export function Reveal({ as: Tag = "div", ...props }) {
  const ref = useRef(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const waiting = [...ref.current.children].filter((el) => el.getBoundingClientRect().top > window.innerHeight);
    const observer = new IntersectionObserver((entries) => {
      entries.filter((e) => e.isIntersecting).forEach(({ target }, i) => {
        observer.unobserve(target);
        target.style.opacity = "";
        target.animate(RISE, { duration: 550, delay: i * 90, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" });
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    for (const el of waiting) {
      el.style.opacity = "0";
      observer.observe(el);
    }
    return () => {
      observer.disconnect();
      for (const el of waiting) el.style.opacity = "";
    };
  }, []);

  return <Tag ref={ref} onPointerMove={followPointer} {...props} />;
}
