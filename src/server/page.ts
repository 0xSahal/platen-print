import { notFound } from "next/navigation";
import { AppError } from "./errors";

/** Shows the 404 page when a service reports something missing. */
export const orNotFound = <T>(p: Promise<T>): Promise<T> => p.catch((e) => { if (e instanceof AppError && e.status === 404) notFound(); throw e; });
