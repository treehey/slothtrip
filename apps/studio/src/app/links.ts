// Query routes work directly on a static host. Never forward arbitrary input.
export function studioLink(view: "demo" | "guide" | "home") {
  const params = new URLSearchParams();
  if (view !== "home") params.set(view, "1");
  const test = new URLSearchParams(window.location.search).get("studio-test");
  if (test && /^e2e-m4-[a-z0-9-]{1,64}$/.test(test)) params.set("studio-test", test);
  return params.size ? "./?" + params.toString() : "./";
}
