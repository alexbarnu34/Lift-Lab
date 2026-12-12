import { NextResponse } from "next/server";
import { InvalidCredentialsError, NotLoggedInError } from "@/lib/auth";

export class NotFoundError extends Error {}

/** A request body that breaks a business rule; the message is shown to the user. */
export class InvalidRequestError extends Error {}

/** The request is valid but clashes with what is already stored. */
export class ConflictError extends Error {}

/** Maps the domain errors to HTTP answers; anything unexpected is rethrown so it shows up as a 500 in the logs. */
export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof NotLoggedInError || error instanceof InvalidCredentialsError) {
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
  if (error instanceof NotFoundError) return NextResponse.json({ error: error.message }, { status: 404 });
  if (error instanceof InvalidRequestError) return NextResponse.json({ error: error.message }, { status: 400 });
  if (error instanceof ConflictError) return NextResponse.json({ error: error.message }, { status: 409 });
  throw error;
}
