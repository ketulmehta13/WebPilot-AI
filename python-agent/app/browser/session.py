"""One isolated Chromium per task: own process, own profile, own egress proxy."""

import asyncio
import base64
import builtins
import logging
import re
import uuid
from contextlib import asynccontextmanager, contextmanager
from dataclasses import dataclass, field
from pathlib import Path

from playwright.async_api import Browser, Error, Page, Playwright, Route, TimeoutError, async_playwright

from app.browser.policy import NetworkPolicy
from app.browser.proxy import BLOCKED_HEADER, EgressProxy
from app.config import Settings
from app.errors import ActionError, BrowserCrashed, PolicyViolation, TaskFailed

log = logging.getLogger("webpilot.browser")

OBSERVE_JS = (Path(__file__).parent / "observe.js").read_text(encoding="utf-8")
MAX_ELEMENTS = 120
ACTION_TIMEOUT = 8_000
NAVIGATION_TIMEOUT = 20_000
# Playwright has no timeout for evaluate() or shutdown, so a frozen page could otherwise hold a worker forever.
START_SECONDS = 60
READ_SECONDS = 30
STOP_SECONDS = 10


@asynccontextmanager
async def limit(seconds: float, what: str):
    try:
        async with asyncio.timeout(seconds):
            yield
    except builtins.TimeoutError as error:
        raise ActionError(f"{what} took too long.") from error


@dataclass
class Observation:
    url: str
    title: str = ""
    text: str = ""
    elements: list[dict] = field(default_factory=list)
    hidden_elements: int = 0
    filled: list[list[str]] = field(default_factory=list)
    links: list[list[str]] = field(default_factory=list)
    scroll: dict = field(default_factory=lambda: {"y": 0, "max": 0})

    def element(self, ref: int | None) -> dict:
        if ref is None or not 0 <= ref < len(self.elements):
            raise ActionError(f"There is no element [{ref}] on the page.")
        return self.elements[ref]


class BrowserSession:
    def __init__(self, settings: Settings, policy: NetworkPolicy):
        self.settings, self.policy = settings, policy
        self.id = uuid.uuid4().hex
        self.proxy = EgressProxy(policy)
        self._playwright: Playwright | None = None
        self._browser: Browser | None = None
        self.page: Page | None = None
        self._crashed = False

    async def start(self) -> None:
        try:
            async with limit(START_SECONDS, "Starting the browser"):
                await self._start()
        except ActionError as error:
            raise TaskFailed("BROWSER_UNAVAILABLE", "The browser could not be started.") from error

    async def _start(self) -> None:
        proxy_url = await self.proxy.start()
        self._playwright = await async_playwright().start()
        self._browser = await self._launch(proxy_url)
        context = await self._browser.new_context(
            viewport={"width": 1280, "height": 800}, accept_downloads=False, service_workers="block", permissions=[],
        )
        context.set_default_timeout(ACTION_TIMEOUT)
        context.set_default_navigation_timeout(NAVIGATION_TIMEOUT)
        await context.route("**/*", self._guard)
        # WebRTC could open connections that do not pass through the proxy.
        await context.add_init_script("delete window.RTCPeerConnection; delete window.webkitRTCPeerConnection;")
        self._browser.on("disconnected", self._crash)
        self.page = await context.new_page()
        self.page.on("crash", self._crash)
        context.on("page", self._adopt)  # follow links that open a new tab

    async def _launch(self, proxy_url: str) -> Browser:
        options = {
            "headless": self.settings.browser_headless,
            # "<-loopback>" sends localhost through the proxy too, where the policy rejects it.
            "proxy": {"server": proxy_url, "bypass": "<-loopback>"},
            "args": ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--disable-dev-shm-usage"],
        }
        mode = self.settings.browser_sandbox
        try:
            return await self._playwright.chromium.launch(chromium_sandbox=mode != "false", **options)
        except Error as error:
            if mode != "auto":
                raise TaskFailed("BROWSER_UNAVAILABLE", "The browser could not be started.") from error
            log.warning("Chromium's sandbox is unavailable on this host; launching without it. (%s)", str(error).split("\n")[0])
        try:
            return await self._playwright.chromium.launch(chromium_sandbox=False, **options)
        except Error as error:
            log.error("Browser launch failed: %s", error)
            raise TaskFailed("BROWSER_UNAVAILABLE", "The browser could not be started.") from error

    async def stop(self) -> None:
        for close in (self._browser and self._browser.close, self._playwright and self._playwright.stop, self.proxy.stop):
            try:
                if close:
                    async with asyncio.timeout(STOP_SECONDS):
                        await close()
            except Exception as error:  # keep closing the rest
                log.warning("Browser cleanup: %s %s", type(error).__name__, error)

    async def _adopt(self, page: Page) -> None:
        self.page = page
        page.on("crash", self._crash)

    def _crash(self, _) -> None:
        self._crashed = True

    @contextmanager
    def watch(self):
        """Turns whatever a crash looks like from the inside into BrowserCrashed."""
        try:
            yield
        except (Error, ActionError) as error:
            if self._crashed or re.search(r"(Target|Page) crashed|browser has been closed", str(error)):
                raise BrowserCrashed from error
            raise
        if self._crashed:
            raise BrowserCrashed

    async def _guard(self, route: Route) -> None:
        """Stop page loads outside the policy early. The proxy enforces the network rules regardless."""
        request = route.request
        try:
            if request.is_navigation_request() and not _is_subframe(request):
                self.policy.check_page(request.url)
            await route.continue_()
        except PolicyViolation:
            await route.abort("blockedbyclient")
        except Error:
            pass  # the page went away while we were deciding

    async def goto(self, url: str) -> None:
        self.policy.check_page(url)
        try:
            response = await self.page.goto(url, wait_until="domcontentloaded")
        except TimeoutError as error:
            await self._stop_loading()
            raise ActionError("The page took too long to load.") from error
        except Error as error:
            raise ActionError(f"The page could not be opened ({_reason(error)}).") from error
        if response and (reason := response.headers.get(BLOCKED_HEADER)):
            raise PolicyViolation(f"The page could not be opened: {reason}.")

    async def _stop_loading(self) -> None:
        """An unanswered request would otherwise keep blocking the tab, and with it every later step."""
        try:
            async with asyncio.timeout(5):
                session = await self.page.context.new_cdp_session(self.page)
                await session.send("Page.stopLoading")
                await session.detach()
        except (Error, builtins.TimeoutError) as error:
            log.warning("Could not stop a page load: %s", type(error).__name__)

    async def observe(self) -> Observation:
        """Read the current page. Leaves it, and raises, if a redirect led outside the policy."""
        async with limit(READ_SECONDS, "Reading the page"):
            return await self._observe()

    async def _observe(self) -> Observation:
        if self.page.is_closed():
            open_pages = [p for p in self.page.context.pages if not p.is_closed()]
            self.page = open_pages[-1] if open_pages else await self.page.context.new_page()
        for state, timeout in (("domcontentloaded", 10_000), ("networkidle", 2_500)):
            try:
                await self.page.wait_for_load_state(state, timeout=timeout)
            except TimeoutError:  # some pages never go idle, which is fine
                if state == "domcontentloaded":
                    await self._stop_loading()
        url = self.page.url
        if url.startswith("chrome-error:"):
            return Observation(url="about:blank", text="The browser is showing an error page: nothing was loaded.")
        try:
            self.policy.check_page(url)
        except PolicyViolation:
            await self.page.goto("about:blank")
            raise
        for attempt in range(3):
            try:
                data = await self.page.evaluate(OBSERVE_JS, MAX_ELEMENTS)
                break
            except Error as error:  # typically a navigation replaced the page mid-read
                if attempt == 2:
                    raise ActionError(f"The page could not be read ({_reason(error)}).") from error
                await self.page.wait_for_timeout(500)
        return Observation(
            url=self.page.url, title=data["title"], text=data["text"], elements=data["elements"],
            hidden_elements=data["hiddenElements"], filled=data["filled"], links=data["links"], scroll=data["scroll"],
        )

    async def screenshot(self) -> str:
        image = await self.page.screenshot(type="jpeg", quality=55, timeout=10_000, animations="disabled")
        return base64.b64encode(image).decode()


def _is_subframe(request) -> bool:
    try:
        return request.frame.parent_frame is not None
    except Error:  # a new tab's first request has no frame yet
        return False


def _reason(error: Error) -> str:
    return error.message.split("\n")[0][:200]
