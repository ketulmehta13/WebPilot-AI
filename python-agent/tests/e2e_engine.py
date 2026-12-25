"""The real engine with a scripted model and a small local website, for end-to-end checks without an API key.

    python -m tests.e2e_engine          # needs REDIS_URL, WEB_APP_URL and AGENT_SERVICE_SECRET

Not used in production. Tasks whose text contains "order" also try to press a "Place order" button.
"""

import threading
from http.server import ThreadingHTTPServer

import uvicorn

from app.config import Settings
from app.main import connect_redis, create_app
from app.services.runner import Runner
from app.services.store import Store
from tests.conftest import Site, extraction, scripted, step

REPORT = "The shop lists **two bikes**. The cheaper one is Alpha at 499 EUR.\n\n- Alpha: 499 EUR\n- Beta: 899 EUR"


def navigate(prompt: str) -> dict:
    """Reacts to the page like a model would, so a task resumed after a restart carries on from where it is."""
    task = prompt.split("</user_task>")[0]
    if "'All bikes'" in prompt:
        return step("click", on="All bikes", description="Open the list of bikes")(prompt)
    if "No data has been extracted yet" in prompt:
        return step("extract", description="Copy the names and prices")
    if "order" in task and "Order placed" not in prompt and "Do not attempt it again" not in prompt:
        return step("click", on="Place order", description="Place the order")(prompt)
    return step("finish", description="Finish")


def model_factory(settings, provider):
    rows = extraction({"name": "Alpha", "price": "499 EUR"}, {"name": "Beta", "price": "899 EUR"})
    return scripted(navigate, Extraction=[rows], Report=[{"markdown": REPORT}]), "scripted", "scripted"


if __name__ == "__main__":
    site = ThreadingHTTPServer(("127.0.0.1", 8099), Site)
    threading.Thread(target=site.serve_forever, daemon=True).start()
    settings = Settings(allow_private_network=True)
    store = Store(connect_redis(settings))
    app = create_app(settings, store, Runner(store, settings, model_factory))
    uvicorn.run(app, port=8010, log_level="warning")
