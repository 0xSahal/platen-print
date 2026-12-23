/** An error that is safe to show to the person using the site. */
export class AppError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) { super(message); }
}
export const notFound = (what = "That page") => new AppError(404, `${what} could not be found`);
