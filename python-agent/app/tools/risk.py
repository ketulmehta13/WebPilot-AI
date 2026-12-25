"""Deterministic safety rules. They run on every action, whatever the model or a web page says."""

import re
from dataclasses import dataclass
from typing import Literal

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
    if submits and element["form"] == "data":
        return Risk("approval", "This submits a form that can send your data or change something.")
    if action == "click" and COMMITMENTS.search(element["label"]):
        return Risk("approval", "This looks like it commits you to something.")
    if decision["consequential"]:
        return Risk("approval", "The agent flagged this step as consequential.")
    if approval_mode == "every_action":
        return Risk("approval", "You asked to approve every click and form entry.")
    return Risk("safe")
