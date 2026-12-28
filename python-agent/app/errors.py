class TaskFailed(Exception):
    """Ends the task. The message is shown to the user."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


class TaskCancelled(Exception):
    """The user, or the web app, asked for the task to stop."""


class TaskParked(Exception):
    """The task waits for the user, paused or for an approval, without holding a browser and a worker slot."""


class BrowserCrashed(Exception):
    """The browser, or the tab in it, is gone. The task can go on from its last checkpoint in a new one."""


class ActionError(Exception):
    """A browser action did not work. The agents can react to it."""


class PolicyViolation(ActionError):
    """The action or page is outside what the task may touch."""
