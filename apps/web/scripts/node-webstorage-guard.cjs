function clearBrokenWebStorage(name) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  if (!descriptor) return;

  try {
    const candidate = globalThis[name];
    const hasStandardApi =
      candidate &&
      typeof candidate.getItem === "function" &&
      typeof candidate.setItem === "function" &&
      typeof candidate.removeItem === "function";

    if (!hasStandardApi) {
      globalThis[name] = undefined;
      delete globalThis[name];
    }
  } catch {
    try {
      globalThis[name] = undefined;
      delete globalThis[name];
    } catch {
      // ignore runtime cleanup failure
    }
  }
}

clearBrokenWebStorage("localStorage");
clearBrokenWebStorage("sessionStorage");
