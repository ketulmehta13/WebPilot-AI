"""Carries out a single decided action in the browser."""

from playwright.async_api import Error, TimeoutError

from app.browser.session import BrowserSession, limit
from app.errors import ActionError


ACTION_SECONDS = 45


async def perform(browser: BrowserSession, decision: dict, element: dict | None) -> None:
    async with limit(ACTION_SECONDS, "This step"):
        await _perform(browser, decision, element)


async def _perform(browser: BrowserSession, decision: dict, element: dict | None) -> None:
    action, page = decision["action"], browser.page
    try:
        if action == "navigate":
            if not decision["url"]:
                raise ActionError("The navigate action needs a URL.")
            await browser.goto(decision["url"])
        elif action == "go_back":
            if await page.go_back(wait_until="domcontentloaded") is None:
                raise ActionError("There is no previous page.")
        elif action == "scroll_down":
            await page.evaluate("window.scrollBy(0, innerHeight * 0.85)")
        elif action == "scroll_up":
            await page.evaluate("window.scrollBy(0, -innerHeight * 0.85)")
        elif action == "wait":
            await page.wait_for_timeout(2_000)
        else:
            await _on_element(page, decision, element)
    except TimeoutError as error:
        raise ActionError("The element did not respond in time. It may be covered, hidden or gone.") from error
    except Error as error:
        raise ActionError(error.message.split("\n")[0][:300]) from error


async def _on_element(page, decision: dict, element: dict | None) -> None:
    if element is None:
        raise ActionError(f"The {decision['action']} action needs an element number.")
    target = page.locator(f'[data-wp-ref="{element["ref"]}"]')
    # The page may have re-rendered, for example while waiting for approval. Never act on a different element.
    if await target.count() != 1 or not await _same(target, element):
        raise ActionError("The page changed and that element is no longer there.")

    action = decision["action"]
    if action == "click":
        await target.click()
    elif action == "press_enter":
        await target.press("Enter")
    elif action == "type":
        await target.fill(decision["text"] or "")
        if decision["submit"]:
            await target.press("Enter")
    elif action == "select":
        if element["tag"] != "select":
            raise ActionError("That element is not a dropdown list. Click it instead.")
        await target.select_option(label=decision["text"] or "")
    else:
        raise ActionError(f"Unknown action {action}.")


async def _same(target, element: dict) -> bool:
    return await target.evaluate(
        """(e, was) => {
          const text = [e.getAttribute("aria-label"), e.innerText, e.value, e.placeholder, e.title, e.name,
                        e.labels?.[0]?.innerText, e.querySelector("img[alt]")?.alt]
            .map((s) => (s || "").replace(/\\s+/g, " ").trim().slice(0, 120));
          return e.tagName.toLowerCase() === was.tag && (e.hasAttribute("aria-labelledby") || !was.label || text.includes(was.label));
        }""",
        element,
    )
