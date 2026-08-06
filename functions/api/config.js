import { json, errorResponse } from "../_lib/respond.js";
import { squareEnvironment } from "../_lib/square.js";

// Public, non-secret config the frontend needs to boot the Square Web
// Payments SDK and know which environment it's talking to. The access
// token never leaves the Worker.
export async function onRequestGet({ env }) {
  if (!env.SQUARE_APPLICATION_ID || !env.SQUARE_LOCATION_ID) {
    return errorResponse("Square is not configured on this deployment yet.", 503);
  }

  const environment = squareEnvironment(env);
  return json({
    environment,
    applicationId: env.SQUARE_APPLICATION_ID,
    locationId: env.SQUARE_LOCATION_ID,
    webPaymentsSdkUrl:
      environment === "production"
        ? "https://web.squarecdn.com/v1/square.js"
        : "https://sandbox.web.squarecdn.com/v1/square.js",
  });
}
