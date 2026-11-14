const KEY = "cullinos.organization_suspended";

export const ORGANIZATION_SUSPENDED_CODE = "organization_suspended";

export function noteOrganizationSuspended() {
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    // Private mode can block storage; the login screen still reads an in-memory flag.
  }
}

export function organizationSuspendedNoted() {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function clearOrganizationSuspended() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
