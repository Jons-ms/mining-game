"use strict";
/* A short, safe label for an unexpected server error: the gRPC status name or the error's own code, never its message. */
const GRPC_CODES = ["OK", "CANCELLED", "UNKNOWN", "INVALID_ARGUMENT", "DEADLINE_EXCEEDED", "NOT_FOUND", "ALREADY_EXISTS",
  "PERMISSION_DENIED", "RESOURCE_EXHAUSTED", "FAILED_PRECONDITION", "ABORTED", "OUT_OF_RANGE", "UNIMPLEMENTED", "INTERNAL",
  "UNAVAILABLE", "DATA_LOSS", "UNAUTHENTICATED"];
function errorCode(error) {
  const raw = error && error.code;
  if (Number.isInteger(raw) && GRPC_CODES[raw]) return GRPC_CODES[raw];
  if (typeof raw === "string" && /^[A-Za-z0-9/_.-]{1,60}$/.test(raw)) return raw;
  return error && typeof error.name === "string" && /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : "";
}

module.exports = { errorCode };
