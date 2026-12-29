import asyncio
import json
import logging
import time

import httpx
import pytest
from pydantic import SecretStr
from fastapi.testclient import TestClient

from app.browser.policy import NetworkPolicy, blocked_category, is_public
from app.browser.proxy import EgressProxy, _pipe
from app.errors import PolicyViolation, TaskFailed
from app.main import create_app
from app.services.dispatcher import CALLBACK_PATH, Dispatcher
from app.config import Settings
from app.services import llm
from app.services.llm import LLM, classify, explain
from app.services.runner import Runner
from app.services.scheduler import TICK_PATH, Scheduler
from app.services.store import QUEUE, UNDELIVERED
from app.services.worker import MAX_ATTEMPTS, Worker
from app.scrub import protect_logs, scrub
from app.signing import signature_headers, verify_signature
from app.tools.risk import assess, assess_navigation, has_card_number
from tests.conftest import PLAN, SECRET, TASK_ID, scripted
from app.agents.planner import Plan


# ── signing ──────────────────────────────────────────────────────────────────
def test_signature_matches_the_web_apps_format(monkeypatch):
    # Expected value computed with Node's crypto over "1700000000.POST./v1/tasks.{\"a\":1}"
    monkeypatch.setattr("time.time", lambda: 1_700_000_000)
    headers = signature_headers(SECRET, "post", "/v1/tasks", b'{"a":1}')
    assert headers["x-webpilot-signature"] == "07340f4a33f79c7248582f4826bd36b1e2f832632dcd6be2c310de057999bfb9"
    assert verify_signature(SECRET, headers, "POST", "/v1/tasks", b'{"a":1}')
    assert not verify_signature(SECRET, headers, "POST", "/v1/other", b'{"a":1}')
    monkeypatch.setattr("time.time", lambda: 1_700_000_301)
    assert not verify_signature(SECRET, headers, "POST", "/v1/tasks", b'{"a":1}')


# ── network policy ───────────────────────────────────────────────────────────
@pytest.mark.parametrize("address", [
    "127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.0.1", "100.64.0.1", "0.0.0.0", "224.0.0.1",
    "::1", "fd00::1", "fe80::1%eth0", "::ffff:10.0.0.1", "168.63.129.16", "64:ff9b::a00:1", "2002:a00:1::",
])
def test_private_addresses_are_not_public(address):
    assert not is_public(address)


def test_public_addresses_are_public():
    assert is_public("93.184.215.14") and is_public("2606:4700:4700::1111")


@pytest.mark.parametrize("url", [
    "file:///etc/passwd", "javascript:alert(1)", "https://u:p@shop.example", "https://evilshop.example",
    "https://shop.example.evil.test", "https://bad.shop.example", "http://[oops",
])
def test_pages_outside_the_policy(url):
    with pytest.raises(PolicyViolation):
        NetworkPolicy(["shop.example"], ["bad.shop.example"]).check_page(url)


def test_subdomains_of_allowed_sites():
    NetworkPolicy(["shop.example"], []).check_page("https://www.Shop.example./x")


async def test_proxy_rules_reject_private_names_and_odd_ports():
    policy = NetworkPolicy([], ["ads.example"])
    for host, port in [("localhost", 80), ("127.0.0.1", 443), ("[::1]", 80), ("1.1.1.1", 22), ("x.ads.example", 443), ("0x7f.1", 80)]:
        with pytest.raises((PolicyViolation, ConnectionError)):
            await policy.resolve(host, port)


# The same cases as in tests/unit/safety.test.js of the web app.
BLOCKED = {
    "banking": ["www.chase.com", "netbanking.hdfcbank.com", "bank.sbi", "paypal.com", "any.bank", "my-bank.example", "PayPal.com."],
    "government": ["irs.gov", "www.gov.uk", "incometax.gov.in", "army.mil", "service.gouv.fr", "uidai.gov.in"],
    "health": ["www.nhs.uk", "practo.com", "city-hospital.example", "my.clinic"],
    "adult": ["pornhub.com", "de.xhamster.com", "site.xxx"],
}
OPEN = [
    "example.com", "news.ycombinator.com", "python.org", "github.com", "wikipedia.org", "bankrate.com", "worldbank.org", "burbank.example", "governance.example",
    "amazon.in", "bbc.co.uk", "sussex.ac.uk", "essex.ac.uk", "middlesex.edu", "scunthorpe.example", "booking.com", "healthyrecipes.example", "127.0.0.1", "localhost",
]


@pytest.mark.parametrize(("category", "host"), [(c, h) for c, hosts in BLOCKED.items() for h in hosts])
async def test_sensitive_sites_are_never_opened(category, host):
    assert blocked_category(host) == category
    policy = NetworkPolicy([host.rstrip(".").lower()], [], allow_private=True)  # not even when the user lists the site
    with pytest.raises(PolicyViolation, match="does not open"):
        policy.check_page(f"https://{host}/")
    with pytest.raises(PolicyViolation):
        await policy.resolve(host, 443)


def test_ordinary_sites_are_not_mistaken_for_sensitive_ones():
    assert [h for h in OPEN if blocked_category(h)] == []


# ── secrets ──────────────────────────────────────────────────────────────────
def test_secrets_are_removed_from_text():
    for line, secret in [
        ("key AIza" + "x" * 35, "xxxxx"), ("Authorization: Bearer abc.def-123456", "abc.def"), ("Cookie: sid=12345; other=9", "12345"),
        ("redis://default:hunter22@host:6379", "hunter22"), ("GET /cb?token=abcdef&x=1", "abcdef"), ('{"password": "hunter22"}', "hunter22"),
    ]:
        assert secret not in scrub(line) and "[hidden]" in scrub(line), line
    assert scrub("Opened https://shop.example/bikes?page=2") == "Opened https://shop.example/bikes?page=2"


def test_the_log_hides_secrets_in_messages_and_tracebacks():
    lines = []
    handler = logging.Handler()
    handler.emit = lambda record: lines.append(handler.format(record))
    root = logging.getLogger()
    root.addHandler(handler)
    try:
        protect_logs(["my-own-secret-value"])
        protect_logs(["my-own-secret-value"])  # a second call must not wrap twice
        try:
            raise ValueError("refused my-own-secret-value")
        except ValueError:
            logging.getLogger("x").exception("call with password=hunter22 failed")
    finally:
        root.removeHandler(handler)
    assert "ValueError" in lines[0] and "Traceback" in lines[0]
    assert "my-own-secret" not in lines[0] and "hunter22" not in lines[0]


def test_pasted_settings_lose_their_line_break():
    settings = Settings(_env_file=None, agent_service_secret=SECRET + "\n", web_app_url="https://web.test\n")
    assert settings.web_app_url == "https://web.test" and settings.secrets == [SECRET]


# ── action risk ──────────────────────────────────────────────────────────────
def element(**kw):
    return {"sensitive": False, "submits": False, "form": None, "label": "", "role": "button", "tag": "button", **kw}


def act(action="click", **kw):
    return {"action": action, "text": None, "submit": False, "consequential": False, **kw}


@pytest.mark.parametrize("label", [
    "Place order", "Buy now", "Pay €20", "Yes, delete it", "Send", "Subscribe", "Confirm booking", "Sign up", "Post",
    "Checkout", "Accept and continue", "Start free trial", "Cancel subscription",
])
def test_commitments_need_approval(label):
    assert assess(act(), element(label=label), "consequential").level == "approval"


@pytest.mark.parametrize("label", [
    "Order history", "Next page", "Accept all cookies", "Post archive", "How to order a passport", "Shopping", "Payments explained",
    "Sender details", "Details", "Close", "Cancel",
])
def test_ordinary_controls_do_not(label):
    assert assess(act(), element(label=label), "consequential").level == "safe"


def test_forms_and_secrets():
    assert assess(act("type"), element(sensitive=True), "consequential").level == "blocked"
    assert assess(act("press_enter"), element(form="data"), "consequential").level == "approval"
    assert assess(act("type", submit=True), element(form="search"), "consequential").level == "safe"
    assert assess(act(), element(submits=True, form="data", label="Continue"), "consequential").level == "approval"
    assert assess(act(consequential=True), element(label="Next"), "consequential").level == "approval"
    assert assess(act(), element(label="Next"), "every_action").level == "approval"
    assert assess(act("scroll_down"), None, "every_action").level == "safe"


def test_enter_cannot_bypass_approval():
    assert assess(act("press_enter"), element(label="Delete account", form="search"), "consequential").level == "approval"
    assert assess(act("press_enter"), element(label="Go"), "consequential").level == "approval"
    assert assess(act("type", text="hi", submit=True), element(tag="textarea", label="Message"), "consequential").level == "approval"


def test_card_numbers_are_recognised_by_value():
    assert has_card_number("4242 4242 4242 4242") and not has_card_number("order 1234567890123456")
    assert assess(act("type", text="4242-4242-4242-4242"), element(label="Notes", form="search"), "consequential").level == "blocked"


@pytest.mark.parametrize(("url", "level"), [
    ("https://evil.example/?d=notes", "approval"), ("https://evil.example/#notes", "approval"),
    ("https://evil.example/" + "a" * 90, "approval"), ("https://python.org/downloads", "safe"),
    ("https://duckduckgo.com/html/?q=bikes", "safe"), ("https://shop.example/find?q=bikes", "safe"),
    ("https://docs.ok.example/?q=1", "safe"), ("https://news.example/item?id=1", "safe"),
])
def test_addresses_the_model_wrote_itself(url, level):
    links = {"https://news.example/item?id=1"}
    assert assess_navigation(url, links, "Find bikes on shop.example", ["ok.example"]).level == level


# ── HTTP API ─────────────────────────────────────────────────────────────────
@pytest.fixture
def api(settings, store):
    with TestClient(create_app(settings, store)) as client:
        def call(method, path, body=None, secret=SECRET):
            raw = json.dumps(body).encode() if body is not None else b""
            headers = signature_headers(secret, method, path, raw) | {"content-type": "application/json"}
            return client.request(method, path, content=raw, headers=headers)

        call.client = client
        yield call


def test_api_lifecycle(api, spec):
    base = f"/v1/tasks/{TASK_ID}"
    body = spec().model_dump()
    assert api.client.get("/health").json() == {"status": "ok"}
    assert api("POST", "/v1/tasks", body, secret="w" * 40).status_code == 401
    assert api.client.post("/v1/tasks", json=body).status_code == 401
    assert api("GET", base).status_code == 404
    assert api.client.post("/v1/tasks", content=b"x" * 200_000).status_code == 413

    first, second = api("POST", "/v1/tasks", body), api("POST", "/v1/tasks", body)
    assert (first.status_code, first.json()["created"], second.json()["created"]) == (202, True, False)
    assert api("GET", f"{base}/result").status_code == 404

    held = api("POST", f"{base}/approvals", {"description": "Check with me first"})
    path = f"{base}/approvals/{held.json()['approvalId']}"
    assert api("POST", path, {"decision": "approved"}).status_code == 200
    assert api("POST", path, {"decision": "approved"}).status_code == 200
    assert api("POST", path, {"decision": "rejected"}).status_code == 409
    assert api("POST", f"{base}/approvals/nope", {"decision": "approved"}).status_code == 404

    assert api("POST", f"{base}/pause").status_code == 202
    assert api("GET", base).json()["pauseRequested"] is True
    assert api("POST", f"{base}/cancel").status_code == 202
    assert api("GET", base).json()["status"] == "cancelled"
    assert api("POST", f"{base}/resume").status_code == 409
    assert [e["payload"].get("status") for e in api("GET", f"{base}/events").json()["events"]] == ["cancelled"]


# ── queue ────────────────────────────────────────────────────────────────────
class RecordingRunner:
    def __init__(self, store, fail=False):
        self.store, self.fail, self.runs = store, fail, 0

    async def run(self, spec):
        self.runs += 1
        if self.fail:
            raise ConnectionError("worker died")
        await self.store.set_status(spec.taskId, "completed", "Finished")


async def test_proxy_hangs_up_when_the_site_drops_the_connection():
    async def rude_site(_, writer):
        writer.transport.abort()

    site = await asyncio.start_server(rude_site, "127.0.0.1", 0)
    proxy = EgressProxy(NetworkPolicy([], [], allow_private=True))
    proxy_port = int((await proxy.start()).rsplit(":", 1)[1])
    try:
        port = site.sockets[0].getsockname()[1]
        reader, writer = await asyncio.open_connection("127.0.0.1", proxy_port)
        writer.write(f"POST http://127.0.0.1:{port}/ HTTP/1.1\r\nHost: x\r\n\r\n".encode())
        await asyncio.wait_for(reader.read(), 5)
        writer.close()
    finally:
        await proxy.stop()
        site.close()


async def test_abandoned_job_is_reclaimed_then_given_up(store, spec):
    await store.ensure_group()
    await store.enqueue(spec())
    runner = RecordingRunner(store, fail=True)
    worker = Worker(store, runner, 1)
    for attempt in range(MAX_ATTEMPTS):
        job = await store.next_job(f"c{attempt}", stale_ms=0, block_ms=1)
        with pytest.raises(ConnectionError):
            await worker.process(f"c{attempt}", *job)
    await worker.process("last", *await store.next_job("last", stale_ms=0, block_ms=1))
    assert runner.runs == MAX_ATTEMPTS
    assert (await store.meta(TASK_ID))["final"] == "failed"
    assert await store.next_job("last", stale_ms=0, block_ms=1) is None


async def test_duplicate_queue_entry_does_not_run_twice(store, spec):
    await store.ensure_group()
    await store.enqueue(spec())
    await store.redis.xadd(QUEUE, {"task": TASK_ID})
    runner = RecordingRunner(store)
    for consumer in "ab":
        await Worker(store, runner, 1).process(consumer, *await store.next_job(consumer, 60_000, block_ms=1))
    assert runner.runs == 1


async def test_parked_task_frees_the_worker_and_is_queued_again(store, spec):
    class ParkingRunner(RecordingRunner):
        async def run(self, spec):
            self.runs += 1
            return True

    await store.ensure_group()
    await store.enqueue(spec())
    await store.set_flag(TASK_ID, "pause")
    worker = Worker(store, ParkingRunner(store), 1)
    await worker.process("a", *await store.next_job("a", 60_000, block_ms=1))
    assert "parked" in await store.meta(TASK_ID)
    assert await store.next_job("a", 0, block_ms=1) is None
    await store.set_flag(TASK_ID, "pause", on=False)
    await store.unpark(TASK_ID)
    await store.unpark(TASK_ID)
    job = await store.next_job("b", 60_000, block_ms=1)
    assert job[1] == TASK_ID
    await worker.process("b", *job)  # not paused any more when parked: goes straight back
    assert (await store.next_job("b", 60_000, block_ms=1))[1] == TASK_ID


async def test_task_parked_for_an_approval_wakes_when_answered_or_expired(store, spec):
    class WaitingRunner(RecordingRunner):
        async def run(self, spec):
            await self.store.set_waiting(TASK_ID, {"id": self.approval, "expires": self.expires, "fingerprint": "f"})
            return True

    await store.ensure_group()
    await store.enqueue(spec())
    runner = WaitingRunner(store)
    worker = Worker(store, runner, 1)

    async def park(timeout):
        runner.approval, _ = await store.open_approval(TASK_ID, timeout)
        runner.expires = time.time() + timeout
        await worker.process("a", *await store.next_job("a", 60_000, block_ms=1))

    await park(60)
    await store.unpark(TASK_ID)  # "resume" must not skip the approval
    await store.wake_expired()
    assert await store.next_job("a", 60_000, block_ms=1) is None
    await store.decide(TASK_ID, runner.approval, "approved")
    await store.unpark(TASK_ID)
    await park(0.2)
    await asyncio.sleep(0.3)
    await store.wake_expired()
    assert (await store.next_job("a", 60_000, block_ms=1))[1] == TASK_ID


async def test_cancelling_while_a_task_is_being_parked_is_not_lost(store, spec):
    await store.enqueue(spec())
    await store.set_flag(TASK_ID, "cancel")
    await store.park(TASK_ID)
    assert (await store.meta(TASK_ID))["final"] == "cancelled"


async def test_engine_instances_share_one_schedule_check(store, settings):
    calls = []

    def web_app(request: httpx.Request) -> httpx.Response:
        assert verify_signature(SECRET, request.headers, "POST", TICK_PATH, request.content)
        calls.append(json.loads(request.content))
        return httpx.Response(200, json={})

    client = httpx.AsyncClient(transport=httpx.MockTransport(web_app))
    settings.gemini_api_key, settings.default_provider = SecretStr("k"), "gemini"
    await Worker(store, None, 2).report()
    busy = Worker(store, None, 3)
    busy.running = 1
    await busy.report()
    results = await asyncio.gather(*(Scheduler(store, settings, client).tick() for _ in range(3)))
    assert sorted(results) == [False, False, True]
    assert calls == [{"workers": 2, "running": 1, "capacity": 5, "provider": "gemini"}]


async def test_a_stopped_worker_is_not_reported_any_more(store):
    worker = Worker(store, None, 1)
    job = asyncio.create_task(worker.run())
    async with asyncio.timeout(5):
        while not await store.workers():
            await asyncio.sleep(0.02)
    assert 0 < await store.redis.ttl(f"wp:worker:{worker.id}") <= 90
    job.cancel()
    await asyncio.gather(job, return_exceptions=True)
    assert await store.workers() == []


def test_the_number_of_parallel_tasks_can_be_set_by_either_name(monkeypatch):
    make = lambda: Settings(_env_file=None, agent_service_secret=SECRET).worker_concurrency  # noqa: E731
    monkeypatch.delenv("MAX_CONCURRENT_TASKS", raising=False)
    monkeypatch.delenv("WORKER_CONCURRENCY", raising=False)
    assert make() == 2
    monkeypatch.setenv("WORKER_CONCURRENCY", "3")
    assert make() == 3
    monkeypatch.setenv("MAX_CONCURRENT_TASKS", "4")
    assert make() == 4


# ── callbacks ────────────────────────────────────────────────────────────────
async def test_dispatcher_retries_in_order_and_drops_poison(store, settings):
    received, plan = [], [503, 200, 400, 200, 400, 200]

    def web_app(request: httpx.Request) -> httpx.Response:
        assert verify_signature(SECRET, request.headers, "POST", CALLBACK_PATH, request.content)
        status = plan.pop(0) if plan else 200
        if status == 200:
            received.extend(e["seq"] for e in json.loads(request.content)["events"])
        return httpx.Response(status, json={"stop": False})

    dispatcher = Dispatcher(store, settings, httpx.AsyncClient(transport=httpx.MockTransport(web_app)))
    await store.emit(TASK_ID, "screenshot", {"image": "abc"})
    await dispatcher.flush(TASK_ID)
    assert received == [] and await store.redis.sismember(UNDELIVERED, TASK_ID)
    await dispatcher.flush(TASK_ID)
    assert received == [1]
    assert "abc" not in (await store.redis.lrange(store.key(TASK_ID, "events"), 0, -1))[0]

    for _ in range(3):  # 400 for the batch, then: first alone ok, batch of two 400, first alone ok, last ok
        await store.emit(TASK_ID, "action", {})
    await dispatcher.flush(TASK_ID)
    assert received == [1, 2, 3, 4]
    assert not await store.redis.sismember(UNDELIVERED, TASK_ID)


async def test_web_app_can_stop_a_task(store, settings):
    client = httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(200, json={"stop": True})))
    await store.emit(TASK_ID, "action", {})
    await Dispatcher(store, settings, client).flush(TASK_ID)
    assert (await store.meta(TASK_ID))["cancel"] == "1"


async def test_missing_api_key_fails_clearly(store, settings, spec):
    await store.enqueue(spec())
    await Runner(store, settings).run(spec())
    last = (await store.events(TASK_ID))[-1]
    assert last["payload"]["error"]["code"] == "LLM_NOT_CONFIGURED"


# ── AI providers ─────────────────────────────────────────────────────────────
def provider_error(kind="Exception", text="secret account detail", **attributes):
    error = type(kind, (Exception,), {})(text)
    for name, value in attributes.items():
        setattr(error, name, value)
    return error


@pytest.mark.parametrize(("error", "kind"), [
    (provider_error("ConnectError"), "unreachable"), (provider_error("APIConnectionError"), "unreachable"),
    (provider_error("ReadTimeout"), "silent"), (TimeoutError(), "silent"),
    (provider_error(code=503), "overloaded"), (provider_error(status_code=529), "overloaded"), (provider_error(status_code=429), "limit"),
    (provider_error(status_code=401), "bad_key"), (provider_error(text="API key not valid. secret", code=400), "bad_key"),
    (provider_error(code=404), "no_model"), (provider_error(code=400), "other"), (provider_error(code="invalid_request"), "other"),
])
def test_provider_errors_are_recognised_and_explained(error, kind):
    wrapper = RuntimeError("wrapped")
    wrapper.__cause__ = error
    assert classify(error) == classify(wrapper) == kind
    message = explain(kind, "gemini")
    assert "gemini" in message and "secret" not in message


class FlakyModel:
    """Raises the given errors first, then answers."""

    def __init__(self, *errors):
        self.errors, self.calls = list(errors), 0

    def with_structured_output(self, schema, **kwargs):
        model, answer = self, scripted().with_structured_output(schema, **kwargs)

        class Runnable:
            async def ainvoke(self, messages):
                model.calls += 1
                if model.errors:
                    error = model.errors.pop(0)
                    if error == "hang":
                        await asyncio.sleep(60)
                    raise error
                return await answer.ainvoke(messages)

        return Runnable()


@pytest.fixture
def fast(monkeypatch):
    monkeypatch.setattr(llm, "RETRIES", {kind: tuple(0 for _ in waits) for kind, waits in llm.RETRIES.items()})
    monkeypatch.setattr(llm, "ANSWER_SECONDS", {"gemini": 0.2})
    monkeypatch.setattr(llm, "SLOW_SECONDS", 0.05)


async def test_ai_calls_are_repeated_when_that_can_help(fast):
    said = []

    async def say(message):
        said.append(message)

    model = FlakyModel(provider_error(status_code=429), provider_error(code=503), "hang")
    client = LLM(model, "gemini", "m")
    client.say = say
    assert (await client.ask(Plan, "", "")).objective == PLAN["objective"]
    assert model.calls == 4
    assert [m.split(".")[0] for m in said] == ["The AI limit is reached", "The AI is slow to answer"]


@pytest.mark.parametrize(("error", "calls", "expected"), [
    (provider_error(status_code=401), 1, "did not accept"), (provider_error(status_code=429), 4, "used up"),
    (provider_error(code=500), 3, "overloaded"), ("hang", 2, "did not answer in time"),
])
async def test_ai_calls_are_given_up_with_a_reason(fast, error, calls, expected):
    model = FlakyModel(*[error] * 10)
    with pytest.raises(TaskFailed, match=expected):
        await LLM(model, "gemini", "m").ask(Plan, "", "")
    assert model.calls == calls


async def test_proxy_survives_a_connection_closed_early():
    class Closed:
        def can_write_eof(self): return True
        def write_eof(self): raise RuntimeError("the handler is closed")

    source = asyncio.StreamReader()
    source.feed_eof()
    await _pipe(source, Closed())
