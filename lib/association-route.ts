const collections = new Set([
  "membership-fee-inbox",
  "membership-fees",
  "membership-fee-payments",
  "membership-fee-dues",
  "partners",
  "contributions",
  "members",
  "registrations",
  "news",
  "events",
  "member-visits",
  "notifications",
  "banners",
  "settings",
  "registration-inbox",
  "event-inbox",
  "event-participations",
  "event-files",
  "introduction-videos",
]);

type RouteResult =
  { path: string; status?: never } | { status: 404 | 405; path?: never };

// Explicit routing keeps the shared proxy limited to the admin APIs in use.
export function resolveAssociationRoute(
  method: string,
  segments: string[],
): RouteResult {
  if (segments[0] === "finance") {
    if (segments.some((part) => !/^[a-zA-Z0-9_-]{1,100}$/.test(part)))
      return { status: 404 };
    const [, resource, id, action] = segments;
    const length = segments.length;
    const date = /^\d{4}-\d{2}-\d{2}$/;
    let allowed: string;
    if (
      length === 2 &&
      ["settings", "summary", "daily", "export", "pending-receipts"].includes(
        resource,
      )
    )
      allowed = "GET";
    else if (length === 2 && resource === "transactions") allowed = "POST";
    else if (length === 3 && resource === "settings" && id === "opening")
      allowed = "POST";
    else if (length === 3 && resource === "daily" && date.test(id))
      allowed = "GET";
    else if (
      length === 4 &&
      resource === "daily" &&
      date.test(id) &&
      action === "close"
    )
      allowed = "POST";
    else if (length === 3 && resource === "transactions")
      allowed = id === "preview" ? "POST" : "PATCH";
    else if (
      length === 4 &&
      resource === "transactions" &&
      id !== "preview" &&
      ["void", "reverse", "audit"].includes(action)
    )
      allowed = action === "audit" ? "GET" : "POST";
    else if (
      length === 5 &&
      resource === "transactions" &&
      id !== "preview" &&
      action === "attachments"
    )
      allowed = "GET";
    else if (
      length === 4 &&
      resource === "sponsorships" &&
      action === "receive"
    )
      allowed = "POST";
    else return { status: 404 };
    return method === allowed
      ? { path: "/admin/" + segments.map(encodeURIComponent).join("/") }
      : { status: 405 };
  }
  if (segments[0] === "notification-feed") {
    if (segments.length !== 1) return { status: 404 };
    return method === "GET"
      ? { path: "/public/notification-feed" }
      : { status: 405 };
  }
  // LocalGo uses admin reads and shared authenticated writes in Backend.
  if (segments[0] === "localgo") {
    if (segments.some((part) => !/^[a-zA-Z0-9_-]{1,100}$/.test(part)))
      return { status: 404 };
    const [, resource, id, action] = segments;
    let methods: string[];
    let prefix = "/localgo/";
    if (resource === "resolve-map" && segments.length === 2) {
      methods = ["POST"];
      prefix = "/admin/localgo/";
    } else if (resource === "categories" && segments.length === 2) {
      methods = ["GET", "POST"];
      if (method === "POST") prefix = "/admin/localgo/";
    } else if (resource === "categories" && id && segments.length === 3) {
      methods = ["PATCH", "DELETE"];
      prefix = "/admin/localgo/";
    } else if (resource === "places" && segments.length === 2) {
      methods = ["GET", "POST"];
      if (method === "GET") prefix = "/admin/localgo/";
    } else if (resource === "places" && id && segments.length === 3) {
      methods = ["GET", "PATCH", "DELETE"];
      if (method === "GET") prefix = "/admin/localgo/";
    } else if (
      resource === "places" &&
      id &&
      segments.length === 4 &&
      ["hide", "visibility"].includes(action)
    ) {
      methods = ["PATCH"];
      if (action === "hide") prefix = "/admin/localgo/";
    } else return { status: 404 };
    if (!methods.includes(method)) return { status: 405 };
    return {
      path: prefix + segments.slice(1).map(encodeURIComponent).join("/"),
    };
  }
  const [collection, id, action, index] = segments;
  if (
    !collections.has(collection) ||
    segments.some((part) => !/^[a-zA-Z0-9_-]{1,100}$/.test(part)) ||
    segments.length > (collection === "introduction-videos" ? 4 : 3)
  )
    return { status: 404 };

  let allowed: string[];
  if (collection === "partners") {
    if (segments.length === 1) allowed = ["GET", "POST"];
    else if (segments.length === 2 && id === "statistics") allowed = ["GET"];
    else if (segments.length === 2) allowed = ["GET", "PATCH", "DELETE"];
    else if (action === "contributions") allowed = ["POST"];
    else return { status: 404 };
  } else if (collection === "contributions") {
    if (segments.length !== 2) return { status: 404 };
    allowed = ["PATCH", "DELETE"];
  } else if (collection === "membership-fees") {
    if (segments.length === 1) allowed = ["GET", "POST"];
    else if (segments.length === 2) allowed = ["PATCH"];
    else if (action === "publish") allowed = ["POST"];
    else if (action === "dues") allowed = ["GET"];
    else return { status: 404 };
  } else if (collection === "membership-fee-payments") {
    if (
      segments.length !== 3 ||
      !["confirm", "reject", "proof"].includes(action)
    )
      return { status: 404 };
    allowed = action === "proof" ? ["GET"] : ["POST"];
  } else if (collection === "membership-fee-dues") {
    if (segments.length !== 3 || action !== "manual-payment")
      return { status: 404 };
    allowed = ["POST"];
  } else if (collection === "introduction-videos") {
    if (segments.length === 1) allowed = ["POST"];
    else if (segments.length === 2 && id === "upload") allowed = ["POST"];
    else if (segments.length === 2) allowed = ["DELETE"];
    else if (segments.length === 3 && action === "complete") allowed = ["POST"];
    else if (
      segments.length === 4 &&
      action === "chunks" &&
      /^\d+$/.test(index)
    )
      allowed = ["PUT"];
    else return { status: 404 };
  } else if (collection === "event-files") {
    if (segments.length !== 1) return { status: 404 };
    allowed = ["POST"];
  } else if (
    [
      "registration-inbox",
      "event-inbox",
      "event-participations",
      "membership-fee-inbox",
    ].includes(collection)
  ) {
    if (segments.length !== 1) return { status: 404 };
    allowed = ["GET"];
  } else if (collection === "settings") {
    if (segments.length !== 1) return { status: 404 };
    allowed = ["GET", "PUT"];
  } else if (
    collection === "events" &&
    action === "attendance" &&
    segments.length === 3
  ) {
    allowed = ["GET"];
  } else if (
    ["members", "registrations"].includes(collection) &&
    action === "business-license" &&
    segments.length === 3
  ) {
    allowed = ["GET"];
  } else if (segments.length === 3) {
    if (
      collection !== "registrations" ||
      !["approve", "reject"].includes(action)
    )
      return { status: 404 };
    allowed = ["POST"];
  } else if (
    id === "import" &&
    ["members", "registrations"].includes(collection)
  ) {
    allowed = ["POST"];
  } else {
    allowed = id ? ["GET", "PUT", "DELETE"] : ["GET", "POST"];
  }
  if (!allowed.includes(method)) return { status: 405 };
  return { path: "/admin/" + segments.map(encodeURIComponent).join("/") };
}
