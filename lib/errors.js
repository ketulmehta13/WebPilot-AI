/** An error whose message is safe to show to the client. */
export class AppError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const notFound = (what) => new AppError(404, "NOT_FOUND", `${what} not found.`);
