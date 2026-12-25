// Tags the visible interactive elements with data-wp-ref and describes them for the agents.
(maxElements) => {
  const clean = (s, n = 120) => (s || "").replace(/\s+/g, " ").trim().slice(0, n);
  document.querySelectorAll("[data-wp-ref]").forEach((e) => e.removeAttribute("data-wp-ref"));

  const selector =
    "a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab]," +
    "[role=menuitem],[role=option],[role=checkbox],[role=radio],[role=switch],[role=combobox],[contenteditable=true],[onclick]";

  const label = (e) => {
    const by = e.getAttribute("aria-labelledby");
    const labelled = by && by.split(/\s+/).map((id) => document.getElementById(id)?.innerText).join(" ");
    const isButton = e.tagName === "INPUT" && ["submit", "button", "reset"].includes(e.type);
    const field = ["INPUT", "SELECT", "TEXTAREA"].includes(e.tagName);
    return clean(
      e.getAttribute("aria-label") || labelled || (isButton && e.value) || (e.labels?.[0]?.innerText) ||
        (!field && e.innerText) || e.placeholder || e.title || e.querySelector("img[alt]")?.alt || e.name || "",
    );
  };

  // What submitting the surrounding form would do: "search" is harmless, "data" sends the user's input somewhere.
  const formKind = (e) => {
    const form = e.form || e.closest("form");
    if (!form) return e.type === "search" || e.getAttribute("role") === "searchbox" || /^search\b/i.test(label(e)) ? "search" : null;
    if ((e.getAttribute("formmethod") || "").toLowerCase() === "post") return "data";
    const fields = [...form.elements].filter((f) => f.type !== "hidden");
    const personal = fields.some((f) => f.tagName === "TEXTAREA" && !/search|query|^q$/i.test(f.name) || ["email", "tel", "password", "file"].includes(f.type));
    if (personal) return "data";
    if (form.getAttribute("role") === "search" || form.method === "get") return "search";
    return "data";
  };

  const sensitive = (e) =>
    e.type === "password" || e.type === "file" ||
    /cc-|one-time-code|password/.test(e.autocomplete || "") ||
    /card.?(number|num|no(?![a-z]))|cc.?num|cvv|cvc|security.?code|\bssn|passw|\bpwd|\bpin\b|(^|[^a-z])otp([^a-z]|$)|one.?time.?(code|pass)/i
      .test([e.name, e.id, e.placeholder, label(e)].join(" ").replace(/([a-z])([A-Z])/g, "$1 $2"));

  const found = [];
  for (const e of document.querySelectorAll(selector)) {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || e.disabled || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const inView = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    found.push({ e, inView });
  }
  // On long pages, what is on screen matters most.
  const kept = found.length > maxElements
    ? [...found.filter((f) => f.inView), ...found.filter((f) => !f.inView)].slice(0, maxElements)
    : found;

  const elements = kept.map(({ e, inView }, ref) => {
    e.setAttribute("data-wp-ref", ref);
    const tag = e.tagName.toLowerCase();
    const secret = sensitive(e);
    return {
      ref, tag, inView,
      role: clean(e.getAttribute("role") || (tag === "input" ? e.type : tag), 30),
      label: label(e),
      value: secret ? "" : clean(tag === "select" ? e.selectedOptions[0]?.text : ["checkbox", "radio"].includes(e.type) ? (e.checked ? "checked" : "unchecked") : e.value ?? "", 80),
      href: tag === "a" ? e.href.slice(0, 300) : null,
      options: tag === "select" ? [...e.options].slice(0, 30).map((o) => clean(o.text, 60)) : null,
      submits: (tag === "button" && e.type === "submit" && !!e.form) || (tag === "input" && ["submit", "image"].includes(e.type)),
      form: formKind(e),
      formAction: clean(e.getAttribute("formaction") || (e.form || e.closest("form"))?.getAttribute("action"), 300),
      sensitive: secret,
    };
  });

  // Everything filled in so far, in full: a parked approval only counts if this is unchanged.
  const filled = [...document.querySelectorAll("input:not([type=hidden]),select,textarea,[contenteditable=true]")]
    .filter((e) => !sensitive(e))
    .map((e) => [e.name || e.id || "", ["checkbox", "radio"].includes(e.type) ? String(e.checked) : e.value ?? e.innerText]);

  return {
    filled,
    title: clean(document.title, 300),
    text: (document.body?.innerText || "").replace(/\n{3,}/g, "\n\n").slice(0, 60000),
    elements,
    hiddenElements: found.length - kept.length,
    links: [...document.querySelectorAll("a[href^=http],a[href^='/'],a[href^='.']")]
      .map((a) => [clean(a.innerText, 100), a.href.slice(0, 500)]).filter(([t]) => t).slice(0, 300),
    scroll: { y: Math.round(scrollY), max: Math.max(0, document.documentElement.scrollHeight - innerHeight) },
  };
}
