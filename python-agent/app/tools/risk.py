"""Deterministic safety rules. They run on every action, whatever the model or a web page says."""

import re
from dataclasses import dataclass
from typing import Literal
from urllib.parse import urlsplit

# Labels of controls that commit the user to something. Matched as whole words at the start of the label or
# after a short lead-in, so "Place order" and "Yes, delete" match while "How to order a passport" does not.
COMMITMENTS = re.compile(
    r"^(?:\W*(?:yes|ok|please|now|securely|i)\W+){0,2}"
    r"(?:buy|purchase|pay|place (?:your |my |an? )?(?:order|bid)|order(?: now| and pay)?$|check ?out|subscribe|unsubscribe|"
    r"donate|delete|remove|erase|deactivate|close (?:my |your )?account|send|submit|post$|post (?:comment|reply|review)|"
    r"publish|share|confirm|book|reserve|transfer|withdraw|sign ?up|register|create (?:an? |my |your )?account|"
    r"agree|authori[sz]e|allow|apply(?: now)?$|cancel (?:my |your )?(?:order|booking|subscription|plan)|"
    r"complete|finali[sz]e|accept (?:and|&|offer|terms)|start (?:free )?trial)\b",
    re.IGNORECASE,
)
ELEMENT_ACTIONS = {"click", "type", "select", "press_enter"}
SEARCH_HOSTS = {"duckduckgo.com", "html.duckduckgo.com", "www.google.com", "www.bing.com"}


@dataclass
class Risk:
    level: Literal["safe", "approval", "blocked"]
    reason: str = ""


def assess(decision: dict, element: dict | None, approval_mode: str) -> Risk:
    action = decision["action"]
    if action not in ELEMENT_ACTIONS or element is None:
        return Risk("safe")
    if element["sensitive"]:
        if action in ("type", "select"):
            return Risk("blocked", "The agent never fills in passwords, payment details or files.")
        if action == "click" and element["role"] == "file":
            return Risk("blocked", "The agent never uploads files.")

    submits = action == "press_enter" or (action == "type" and decision["submit"]) or (action == "click" and element["submits"])
    if action in ("type", "select") and has_card_number(decision["text"] or ""):
        return Risk("blocked", "The agent never fills in payment details.")
    # Enter outside a form can send a chat message or press a button, so only a search is taken as harmless.
    enters = action == "press_enter" or (action == "type" and decision["submit"])
    if enters and element["form"] is None and element["tag"] != "a":
        return Risk("approval", "Pressing Enter here may send something.")
    if submits and element["form"] == "data":
        return Risk("approval", "This submits a form that can send your data or change something.")
    if action in ("click", "press_enter") and COMMITMENTS.search(element["label"]):
        return Risk("approval", "This looks like it commits you to something.")
    if decision["consequential"]:
        return Risk("approval", "The agent flagged this step as consequential.")
    if approval_mode == "every_action":
        return Risk("approval", "You asked to approve every click and form entry.")
    return Risk("safe")


def assess_navigation(url: str, page_links: set[str], user_text: str, trusted_domains: list[str]) -> Risk:
    """A hostile page may talk the model into packing the user's data into a URL. Ask before opening such an address."""
    if url in page_links:
        return Risk("safe")  # the page's own link: nothing was added to it
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
    except ValueError:
        return Risk("safe")  # refused later as an invalid URL
    if host in SEARCH_HOSTS or any(host == d or host.endswith(f".{d}") for d in trusted_domains):
        return Risk("safe")
    if host.removeprefix("www.") in user_text.lower():
        return Risk("safe")
    if parts.query or parts.fragment or len(parts.path) > 80 or len(host) > 60:
        return Risk("approval", "The agent wrote this address itself, and it could pass information to the site.")
    return Risk("safe")


def has_card_number(text: str) -> bool:
    for match in re.finditer(r"(?:\d[ -]?){12,18}\d", text):
        digits = [int(c) for c in match.group() if c.isdigit()]
        doubled = [d if i % 2 == 0 else sum(divmod(2 * d, 10)) for i, d in enumerate(reversed(digits))]
        if sum(doubled) % 10 == 0:
            return True
    return False
